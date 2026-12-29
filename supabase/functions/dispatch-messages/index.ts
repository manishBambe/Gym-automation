// Sends queued messages through the official WhatsApp Cloud API. Called by pg_cron.
import { rpc, safeEqual } from "../_shared/db.ts";

type Queued = {
  id: string;
  to_phone: string;
  params: string[];
  wa_name: string;
  wa_lang: string;
};

const RATE_LIMIT_CODES = new Set([4, 80007, 130429, 131048, 131056]);

async function send(msg: Queued, token: string, phoneId: string) {
  const version = Deno.env.get("WHATSAPP_API_VERSION") || "v26.0";
  const template: Record<string, unknown> = { name: msg.wa_name, language: { code: msg.wa_lang } };
  if (msg.params.length) {
    template.components = [
      { type: "body", parameters: msg.params.map((text) => ({ type: "text", text: String(text) || "-" })) },
    ];
  }

  let res: Response;
  try {
    res = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: msg.to_phone, type: "template", template }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    // The request may or may not have arrived, so it is not repeated automatically.
    return { ok: false, retry: false, error: `delivery_unknown: ${(e as Error).message}` };
  }

  const body = await res.json().catch(() => ({}));
  const providerId: string | undefined = body?.messages?.[0]?.id;
  if (res.ok && providerId) return { ok: true, providerId };

  const code = Number(body?.error?.code);
  const detail = body?.error?.error_data?.details || body?.error?.message || `HTTP ${res.status}`;
  return {
    ok: false,
    retry: res.status === 429 || res.status >= 500 || RATE_LIMIT_CODES.has(code),
    error: code ? `${code}: ${detail}` : detail,
  };
}

Deno.serve(async (req) => {
  const secret = Deno.env.get("DISPATCH_SECRET");
  if (!secret || !safeEqual(req.headers.get("x-dispatch-secret") ?? "", secret)) {
    return new Response("unauthorized", { status: 401 });
  }

  const token = Deno.env.get("WHATSAPP_TOKEN");
  const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  const queued = await rpc<Queued[]>("claim_messages", { p_limit: 20 });
  const result = { claimed: queued.length, sent: 0, failed: 0, manual: 0 };

  for (const msg of queued) {
    if (!token || !phoneId) {
      await rpc("release_to_manual", { p_id: msg.id });
      result.manual++;
      continue;
    }
    const outcome = await send(msg, token, phoneId);
    await rpc("finish_message", {
      p_id: msg.id,
      p_ok: outcome.ok,
      p_provider_id: outcome.providerId ?? null,
      p_error: outcome.error ?? null,
      p_retry: outcome.retry ?? false,
    });
    outcome.ok ? result.sent++ : result.failed++;
  }

  return Response.json(result);
});
