// Receives delivery receipts and opt-out replies from Meta.
import { rpc, safeEqual } from "../_shared/db.ts";

const STOP_WORDS = new Set(["stop", "unsubscribe", "बंद"]);

async function signatureValid(raw: string, header: string, appSecret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return safeEqual(header, `sha256=${hex}`);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  if (req.method === "GET") {
    const verify = Deno.env.get("WHATSAPP_VERIFY_TOKEN");
    if (
      verify &&
      url.searchParams.get("hub.mode") === "subscribe" &&
      safeEqual(url.searchParams.get("hub.verify_token") ?? "", verify)
    ) {
      return new Response(url.searchParams.get("hub.challenge") ?? "");
    }
    return new Response("forbidden", { status: 403 });
  }

  const appSecret = Deno.env.get("WHATSAPP_APP_SECRET");
  if (!appSecret) return new Response("not configured", { status: 503 });
  const raw = await req.text();
  if (!(await signatureValid(raw, req.headers.get("x-hub-signature-256") ?? "", appSecret))) {
    return new Response("bad signature", { status: 401 });
  }

  const payload = JSON.parse(raw);
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const status of change.value?.statuses ?? []) {
        const error = status.errors?.[0];
        await rpc("apply_delivery_status", {
          p_provider_id: status.id,
          p_status: status.status,
          p_error: error ? `${error.code}: ${error.title}` : null,
        });
      }
      for (const message of change.value?.messages ?? []) {
        if (STOP_WORDS.has(message.text?.body?.trim().toLowerCase())) {
          await rpc("opt_out_phone", { p_phone: message.from });
        }
      }
    }
  }
  return new Response("ok");
});
