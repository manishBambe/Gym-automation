"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, CheckCircle2, Search, XCircle } from "lucide-react";
import { checkIn, findMembers, type CheckInResult } from "@/app/actions/gym";
import { date, money } from "@/lib/format";
import { fill } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";

type Scanner = import("html5-qrcode").Html5Qrcode;
type Found = { id: string; full_name: string; member_code: string };

export function CheckIn() {
  const { t, locale } = useI18n();
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [result, setResult] = useState<CheckInResult | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found[]>([]);
  const scanner = useRef<Scanner | null>(null);
  const last = useRef({ token: "", at: 0 });
  const busy = useRef(false);

  const mark = useCallback(async (input: { token?: string; memberId?: string }) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await checkIn(input);
      setResult(r);
      navigator.vibrate?.(r.ok ? 120 : [80, 60, 80]);
    } catch {
      setResult({ ok: false, code: "error" });
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    if (!scanning) return;
    // stop() throws synchronously (not a rejected promise) when the camera never started.
    const halt = (s: Scanner | null) => {
      try {
        s?.stop().catch(() => {});
      } catch {}
    };
    let stopped = false;
    (async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (stopped) return;
        const s = new Html5Qrcode("qr-reader");
        scanner.current = s;
        await s.start({ facingMode: "environment" }, { fps: 8, qrbox: { width: 220, height: 220 } }, (token) => {
          // The camera reports the same code many times a second.
          if (token === last.current.token && Date.now() - last.current.at < 5000) return;
          last.current = { token, at: Date.now() };
          void mark({ token });
        }, undefined);
        if (stopped) halt(s);
      } catch {
        if (stopped) return;
        setCameraError(true);
        setScanning(false);
      }
    })();
    return () => {
      stopped = true;
      halt(scanner.current);
      scanner.current = null;
    };
  }, [scanning, mark]);

  useEffect(() => {
    if (query.trim().length < 2) return setFound([]);
    const timer = setTimeout(async () => setFound(await findMembers(query)), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const label = result ? (t.checkin.results[result.code as keyof typeof t.checkin.results] ?? t.errors.generic) : "";

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card">
        <h2 className="mb-3 text-lg font-semibold uppercase">{t.checkin.scan}</h2>
        <div id="qr-reader" className={`overflow-hidden rounded-xl bg-black ${scanning ? "" : "hidden"}`} />
        <button className={`btn mt-3 w-full ${scanning ? "" : "btn-primary"}`} onClick={() => { setCameraError(false); setScanning((x) => !x); }}>
          {scanning ? <><CameraOff className="size-4" />{t.checkin.stop}</> : <><Camera className="size-4" />{t.checkin.start}</>}
        </button>
        {cameraError && <p role="alert" className="tone-warn mt-3 rounded-xl p-3 text-sm">{t.checkin.cameraError}</p>}

        <p className="label mt-5">{t.checkin.or}</p>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input className="input !pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.members.searchPlaceholder} aria-label={t.common.search} />
        </div>
        <ul className="mt-2 divide-y divide-line">
          {found.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0 truncate text-sm"><b>{m.full_name}</b> <span className="text-muted">{m.member_code}</span></span>
              <button className="btn btn-sm btn-primary" onClick={async () => { await mark({ memberId: m.id }); setQuery(""); }}>{t.checkin.mark}</button>
            </li>
          ))}
        </ul>
      </div>

      <div aria-live="assertive">
        {result && (
          <div className={`card !border-2 text-center ${result.ok ? "!border-good" : "!border-bad"}`}>
            {result.ok ? <CheckCircle2 className="mx-auto size-16 text-good" /> : <XCircle className="mx-auto size-16 text-bad" />}
            <p className={`font-display mt-2 text-3xl font-bold uppercase ${result.ok ? "text-good" : "text-bad"}`}>{label}</p>
            {result.name && (
              <>
                <p className="mt-3 text-xl font-semibold">{result.name}</p>
                <p className="text-sm text-muted">{result.member_code}</p>
                {result.end_date && (
                  <p className="mt-2 text-sm">
                    {t.members.expiresOn}: <b>{date(result.end_date, locale)}</b>
                    {result.days_left != null && result.days_left >= 0 && ` · ${fill(t.checkin.daysLeft, { days: result.days_left })}`}
                  </p>
                )}
                {Number(result.due) > 0 && (
                  <p className="tone-warn mt-3 rounded-xl p-3 font-semibold">{fill(t.checkin.dueWarning, { amount: money(result.due, locale) })}</p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
