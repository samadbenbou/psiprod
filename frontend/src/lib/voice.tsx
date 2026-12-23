import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "./utils";

/** Voice messages of the live chat, on the website (components/LiveChat.tsx) and in the admin (admin/chat). */
export type Voice = { mime: string; data: string; seconds: number };

/** Same limit as api/_lib/chat.js. */
const MAX_SECONDS = 180;
/** AAC first: every phone and browser plays it. */
const FORMATS = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];

export const canRecord = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
export const voiceTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

type Session = { rec: MediaRecorder; chunks: Blob[]; began: number; seconds: number; stopped: Promise<void> };

/**
 * Records with the microphone. `finish` stops and returns the recording, which is kept ("ready") until `cancel`,
 * so that a failed upload can be sent again.
 */
export function useRecorder(onError: (denied: boolean) => void) {
  const [status, setStatus] = useState<"idle" | "recording" | "ready">("idle");
  const [seconds, setSeconds] = useState(0);
  const session = useRef<Session | null>(null);
  /** Changes on every start and cancel: a late answer to the permission request is ignored. */
  const turn = useRef(0);

  const stop = () => {
    const s = session.current;
    if (!s || s.rec.state === "inactive") return;
    s.seconds = Math.min(MAX_SECONDS, (Date.now() - s.began) / 1000);
    s.rec.stop();
    s.rec.stream.getTracks().forEach((t) => t.stop());
  };

  const cancel = useCallback(() => {
    turn.current++;
    stop();
    session.current = null;
    setStatus("idle");
    setSeconds(0);
  }, []);
  useEffect(() => cancel, [cancel]);

  const start = async () => {
    if (session.current) return;
    const mine = ++turn.current;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (mine !== turn.current) return stream.getTracks().forEach((t) => t.stop());
      const rec = new MediaRecorder(stream, { mimeType: FORMATS.find((f) => MediaRecorder.isTypeSupported(f)), audioBitsPerSecond: 32_000 });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => void (e.data.size && chunks.push(e.data));
      const stopped = new Promise<void>((resolve) => (rec.onstop = () => resolve()));
      rec.start();
      session.current = { rec, chunks, began: Date.now(), seconds: 0, stopped };
      setSeconds(0);
      setStatus("recording");
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      if (mine === turn.current) onError((e as Error)?.name === "NotAllowedError");
    }
  };

  useEffect(() => {
    if (status !== "recording") return;
    const timer = window.setInterval(() => {
      const s = session.current;
      if (!s) return;
      const now = (Date.now() - s.began) / 1000;
      setSeconds(Math.min(MAX_SECONDS, now));
      // The limit, or the microphone was taken away (unplugged, phone call): what was said can still be sent.
      if (now >= MAX_SECONDS || s.rec.state === "inactive") {
        stop();
        if (!s.seconds) s.seconds = now;
        setStatus("ready");
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [status]);

  /** null: nothing was recorded (the button was pressed twice). */
  const finish = async (): Promise<Voice | null> => {
    const s = session.current;
    if (!s) return null;
    stop();
    setStatus("ready");
    await s.stopped;
    const blob = new Blob(s.chunks, { type: s.rec.mimeType });
    if (s.seconds < 0.6 || !blob.size) {
      cancel();
      return null;
    }
    return { mime: s.rec.mimeType, data: await toBase64(blob), seconds: Math.max(1, Math.round(s.seconds)) };
  };

  return { status, seconds, start, finish, cancel };
}

/** Only one message plays at a time. */
let playing: HTMLAudioElement | null = null;

/** The recording is private: it is fetched with the chat token (or the admin session), never opened by its address. */
export function VoicePlayer({ path, headers, seconds, play, pause }: { path: string; headers?: Record<string, string>; seconds: number; play: string; pause: string }) {
  const [src, setSrc] = useState("");
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const token = headers?.["X-Chat-Token"] ?? "";

  // Loaded before the press on play: Safari refuses a sound that starts after a wait.
  useEffect(() => {
    let url = "";
    let alive = true;
    fetch(`/api/${path}`, { credentials: "same-origin", headers: { "X-Requested-With": "psiprod", ...(token ? { "X-Chat-Token": token } : {}) } })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => {
        if (!alive) return;
        url = URL.createObjectURL(b);
        setSrc(url);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, token, failed]);

  const toggle = () => {
    const a = audio.current;
    if (!a || !src) return setFailed((n) => n + 1);
    if (!a.paused) return a.pause();
    playing?.pause();
    playing = a;
    a.play().catch(() => setOn(false));
  };

  return (
    <span dir="ltr" className="flex items-center gap-2.5 whitespace-nowrap py-0.5">
      <button type="button" onClick={toggle} aria-label={on ? pause : play} title={on ? pause : play} className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full bg-current/15 transition-opacity", !src && "opacity-50")}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
          <path d={on ? "M6 5h4v14H6zM14 5h4v14h-4z" : "M8 5v14l11-7z"} />
        </svg>
      </button>
      <span className="h-1 w-24 overflow-hidden rounded-full bg-current/25 sm:w-32">
        <span className="block h-full rounded-full bg-current" style={{ width: `${Math.min(100, (at / Math.max(1, seconds)) * 100)}%` }} />
      </span>
      <span className="text-xs tabular-nums">{voiceTime(on || at ? at : seconds)}</span>
      <audio
        ref={audio}
        src={src || undefined}
        onPlay={() => setOn(true)}
        onPause={() => setOn(false)}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onEnded={() => {
          setOn(false);
          setAt(0);
        }}
      />
    </span>
  );
}
