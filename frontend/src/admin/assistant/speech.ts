import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { isNative } from "../../lib/app-mode";

/**
 * Voice commands. Three ways, chosen by itself:
 * - the browser's own recognition (Chrome, Edge, Safari), free and live, with Moroccan Arabic for Darija;
 * - the phone's recognition in the installed app, from the version that has the SpeechRecognition plugin;
 * - a recording written down by the free AI on the server, where there is no other way or it does not work. Whisper is
 *   weaker in Darija, so it comes last.
 * Listening stops after a short silence, or when the user touches the microphone.
 */

type Rec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecCtor = new () => Rec;

const ctor = (): RecCtor | null => {
  // The web view of the installed app may expose the recognition without a service behind it.
  if (typeof window === "undefined" || isNative) return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
};
/** What is used of the plugin @capacitor-community/speech-recognition. Only its name is needed on this side. */
type NativeSpeech = {
  available: () => Promise<{ available: boolean }>;
  requestPermissions: () => Promise<{ speechRecognition: string }>;
  start: (o: { language: string; maxResults: number; partialResults: boolean; popup: boolean }) => Promise<unknown>;
  stop: () => Promise<void>;
  addListener: (event: "partialResults" | "listeningState", f: (e: { matches?: string[]; status?: string }) => void) => Promise<{ remove: () => Promise<void> }>;
};
let nativeSpeech: Promise<{ plugin: NativeSpeech } | null> | null = null;
/** The phone's recognition, or null. Wrapped in an object: a plugin must not be returned from a promise by itself. */
const phoneSpeech = () =>
  (nativeSpeech ||= import("@capacitor/core").then(async ({ Capacitor, registerPlugin }) => {
    if (!Capacitor.isPluginAvailable("SpeechRecognition")) return null;
    const plugin = registerPlugin<NativeSpeech>("SpeechRecognition");
    return (await plugin.available()).available ? { plugin } : null;
  }).catch(() => null));

const canRecord = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

export type VoiceLang = "darija" | "fr" | "ar" | "en";
export const VOICE_LANGS: [VoiceLang, string][] = [
  ["darija", "الدارجة · Darija"],
  ["fr", "Français"],
  ["ar", "العربية"],
  ["en", "English"],
];
const LOCALES: Record<VoiceLang, string[]> = { darija: ["ar-MA", "ar-DZ", "ar-SA"], ar: ["ar-MA", "ar-SA"], fr: ["fr-FR"], en: ["en-US"] };

const LANG_KEY = "psi_assistant_voice";
export function readVoiceLang(): VoiceLang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (VOICE_LANGS.some(([k]) => k === v)) return v as VoiceLang;
  } catch {
    /* private mode */
  }
  return "darija";
}
export function saveVoiceLang(v: VoiceLang) {
  try {
    localStorage.setItem(LANG_KEY, v);
  } catch {
    /* private mode */
  }
}

export type SpeechError = "not-allowed" | "no-speech" | "network" | "unsupported" | "failed";

const SILENCE = 2600; // ms without speech that end a command: long enough to think of a name or a price
const PATIENCE = 8000; // ms to start speaking
const MAX = 60_000;
const QUIET = 0.02; // peak level (0 to 1) under which nothing was said
const RATE = 16_000;

const VERSIONS = 4; // what the recognition hesitated between: the AI chooses with the meaning
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * The sentence of a list of results, and its other possible versions. Chrome on Android and some versions of Safari repeat
 * the sentence from its beginning in each new result ("make", "make an", "make an invoice"): a result that continues the
 * one before replaces it.
 */
export function readResults(results: ArrayLike<ArrayLike<{ transcript: string }>>): { text: string; others: string[] } {
  const parts: string[][] = [];
  for (let i = 0; i < results.length; i++) {
    const versions = Array.from(results[i], (a) => tidy(a.transcript)).filter(Boolean);
    if (!versions.length) continue;
    const before = parts[parts.length - 1];
    if (before && continues(before[0], versions[0])) parts[parts.length - 1] = versions;
    else if (!before || !before[0].startsWith(`${versions[0]} `)) parts.push(versions);
  }
  const join = (n: number) => tidy(parts.map((v) => v[n] ?? v[0]).join(" "));
  const text = join(0);
  const others = Array.from({ length: VERSIONS - 1 }, (_, n) => join(n + 1));
  return { text, others: [...new Set(others)].filter((o) => o && o !== text) };
}

/** True when `next` is the sentence `prev` said again and continued, maybe with a word corrected. */
function continues(prev: string, next: string) {
  if (next.startsWith(prev)) return true;
  const a = prev.split(" ");
  const b = next.split(" ");
  return a.length > 2 && b.length >= a.length && a[0] === b[0] && a.filter((w) => b.includes(w)).length / a.length >= 0.7;
}

/** Mono 16 kHz WAV, base64: small, and read by every speech service. Null when the recording is silent. */
async function toWav(blob: Blob): Promise<string | null> {
  const ctx = new AudioContext();
  let audio: AudioBuffer;
  try {
    audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    void ctx.close();
  }
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(Math.min(audio.duration, MAX / 1000) * RATE)), RATE);
  const src = off.createBufferSource();
  src.buffer = audio;
  src.connect(off.destination);
  src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  let peak = 0;
  for (const v of pcm) peak = Math.max(peak, Math.abs(v));
  if (peak < QUIET) return null;
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const d = new DataView(buf);
  const text = (o: number, s: string) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
  text(0, "RIFF");
  d.setUint32(4, 36 + pcm.length * 2, true);
  text(8, "WAVEfmt ");
  d.setUint32(16, 16, true);
  d.setUint16(20, 1, true);
  d.setUint16(22, 1, true);
  d.setUint32(24, RATE, true);
  d.setUint32(28, RATE * 2, true);
  d.setUint16(32, 2, true);
  d.setUint16(34, 16, true);
  text(36, "data");
  d.setUint32(40, pcm.length * 2, true);
  pcm.forEach((v, i) => d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(new Blob([buf]));
  });
}

type Handlers = {
  /** Text recognised so far, while listening. */
  onText: (text: string) => void;
  /** The whole command, once the user has finished speaking, and the other versions that were heard. */
  onDone: (text: string, others: string[]) => void;
  /** How loud the voice is, 0 to 1, for the animation. With the recognition of the browser or phone: a pulse at each word. */
  onLevel: (level: number) => void;
  /** The recording could not be written down (API error). */
  onFail: (e: unknown) => void;
};

/** @param record  the server can write down recordings */
export function useSpeech(lang: VoiceLang, record: boolean, handlers: Handlers) {
  const [state, setState] = useState<"idle" | "listening" | "writing">("idle");
  const [error, setError] = useState<SpeechError | null>(null);
  const cb = useRef(handlers);
  cb.current = handlers;
  /** Ends the current listening: `keep` uses what was said, otherwise it is dropped. */
  const end = useRef<((keep: boolean) => void) | null>(null);
  const forceRecord = useRef(false);

  const startRecording = useCallback(async () => {
    let dropped = false;
    let stopNow = false;
    end.current = (keep) => (keep ? (stopNow = true) : (dropped = true));
    setState("listening");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      end.current = null;
      setState("idle");
      if (!dropped) setError((e as Error)?.name === "NotAllowedError" ? "not-allowed" : "failed");
      return;
    }
    const release = () => stream.getTracks().forEach((t) => t.stop());
    if (dropped || stopNow) {
      release();
      setState("idle");
      return;
    }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream);
    const ctx = new AudioContext();
    const meter = ctx.createAnalyser();
    ctx.createMediaStreamSource(stream).connect(meter);
    const wave = new Float32Array(meter.fftSize);
    const began = Date.now();
    let spoke = 0;
    const timer = window.setInterval(() => {
      meter.getFloatTimeDomainData(wave);
      const now = Date.now();
      let peak = 0;
      for (const v of wave) peak = Math.max(peak, Math.abs(v));
      if (peak > QUIET * 2) spoke = now;
      cb.current.onLevel(Math.min(1, peak * 2.5));
      if (now - began > MAX || (spoke ? now - spoke > SILENCE : now - began > PATIENCE)) end.current?.(true);
    }, 100);
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      window.clearInterval(timer);
      void ctx.close();
      release();
      end.current = null;
      if (dropped) return;
      setState("writing");
      let cancelled = false;
      end.current = () => (cancelled = true);
      try {
        const audio = await toWav(new Blob(chunks, { type: rec.mimeType }));
        const text = audio ? (await api<{ text: string }>("admin/assistant/transcribe", { method: "POST", json: { audio, lang } })).text : "";
        if (cancelled) return;
        if (text) cb.current.onDone(text, []);
        else setError("no-speech");
      } catch (e) {
        if (!cancelled) cb.current.onFail(e);
      } finally {
        if (!cancelled) {
          end.current = null;
          setState("idle");
        }
      }
    };
    end.current = (keep) => {
      if (!keep) {
        dropped = true;
        setState("idle");
      }
      if (rec.state !== "inactive") rec.stop();
    };
    rec.start();
  }, [lang]);

  const startBrowser = useCallback(
    (C: RecCtor, localeIndex = 0) => {
      const r = new C();
      r.lang = LOCALES[lang][localeIndex];
      r.interimResults = true;
      r.continuous = true;
      r.maxAlternatives = VERSIONS;
      let text = "";
      let others: string[] = [];
      let dropped = false;
      let failed = false;
      let timer = 0;
      let closed = false;
      let unheard = false;
      const finish = () => {
        window.clearTimeout(timer);
        if (closed || dropped) return;
        closed = true;
        end.current = null;
        setState("idle");
        if (text) cb.current.onDone(text, others);
        else if (!failed) {
          // Seconds of listening without even a "no-speech": this browser has no working service, record from now on.
          if (unheard) forceRecord.current = true;
          setError("no-speech");
        }
      };
      const stop = () => {
        window.clearTimeout(timer);
        r.stop();
        // Some browsers offer the recognition but never answer: finish anyway, and record from the next time on.
        timer = window.setTimeout(() => {
          unheard = true;
          finish();
          r.abort();
        }, 3000);
      };
      timer = window.setTimeout(() => {
        unheard = true;
        stop();
      }, PATIENCE);
      r.onresult = (e) => {
        if (dropped || closed) return;
        ({ text, others } = readResults(e.results));
        window.clearTimeout(timer);
        timer = window.setTimeout(stop, SILENCE);
        cb.current.onLevel(0.9);
        cb.current.onText(text);
      };
      r.onerror = (e) => {
        if (dropped || closed || e.error === "aborted") return;
        const next = e.error === "language-not-supported" && localeIndex + 1 < LOCALES[lang].length;
        const useServer = !next && record && canRecord() && ["language-not-supported", "service-not-allowed", "network", "audio-capture"].includes(e.error);
        if (next || useServer) {
          dropped = true;
          window.clearTimeout(timer);
          if (next) startBrowser(C, localeIndex + 1);
          else {
            forceRecord.current = true;
            void startRecording();
          }
          return;
        }
        failed = true;
        setError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "not-allowed" : e.error === "no-speech" ? "no-speech" : e.error === "network" ? "network" : "failed");
      };
      r.onend = finish;
      end.current = (keep) => {
        if (keep) return stop();
        dropped = true;
        window.clearTimeout(timer);
        end.current = null;
        setState("idle");
        r.abort();
      };
      try {
        r.start();
        setState("listening");
      } catch {
        dropped = true;
        window.clearTimeout(timer);
        end.current = null;
        setState("idle");
        setError("failed");
      }
    },
    [lang, record, startRecording],
  );

  const startPhone = useCallback(async () => {
    let dropped = false;
    let closed = false;
    let text = "";
    let others: string[] = [];
    let timer = 0;
    const listeners: { remove: () => Promise<void> }[] = [];
    end.current = () => (dropped = true);
    setState("listening");
    const found = await phoneSpeech();
    if (dropped) return;
    const instead = () => {
      if (record && canRecord()) return void startRecording();
      end.current = null;
      setState("idle");
      setError("unsupported");
    };
    if (!found) return instead();
    const { plugin } = found;
    const clean = () => {
      closed = true;
      window.clearTimeout(timer);
      listeners.forEach((l) => void l.remove());
      void plugin.stop().catch(() => undefined);
    };
    const finish = () => {
      if (closed) return;
      clean();
      end.current = null;
      setState("idle");
      if (text) cb.current.onDone(text, others);
      else setError("no-speech");
    };
    end.current = (keep) => {
      if (keep) return finish();
      if (!closed) clean();
      end.current = null;
      setState("idle");
    };
    try {
      if ((await plugin.requestPermissions()).speechRecognition !== "granted") {
        if (closed) return;
        clean();
        end.current = null;
        setState("idle");
        return setError("not-allowed");
      }
      listeners.push(
        await plugin.addListener("partialResults", ({ matches }) => {
          if (closed || !matches?.[0]) return;
          text = tidy(matches[0]);
          others = [...new Set(matches.slice(1).map(tidy))].filter((m) => m && m !== text);
          cb.current.onLevel(0.9);
          cb.current.onText(text);
          window.clearTimeout(timer);
          timer = window.setTimeout(finish, SILENCE);
        }),
        // The phone stops at a pause; the last words can arrive just after.
        await plugin.addListener("listeningState", ({ status }) => {
          if (closed || status !== "stopped") return;
          window.clearTimeout(timer);
          timer = window.setTimeout(finish, 600);
        }),
      );
      if (closed) return listeners.forEach((l) => void l.remove());
      timer = window.setTimeout(finish, PATIENCE);
      await plugin.start({ language: LOCALES[lang][0], maxResults: VERSIONS, partialResults: true, popup: false });
    } catch {
      if (closed) return;
      if (text) return finish();
      clean();
      instead();
    }
  }, [lang, record, startRecording]);

  const start = useCallback(() => {
    end.current?.(false);
    setError(null);
    if (isNative) return void startPhone();
    const C = ctor();
    const server = record && canRecord();
    if (C && !(forceRecord.current && server)) startBrowser(C);
    else if (server) void startRecording();
    else setError("unsupported");
  }, [record, startBrowser, startPhone, startRecording]);

  useEffect(() => () => end.current?.(false), []);

  return {
    listening: state === "listening",
    writing: state === "writing",
    error,
    start,
    /** Finish and use what was said. */
    stop: () => end.current?.(true),
    /** Stop and drop what was said. */
    cancel: () => {
      end.current?.(false);
      end.current = null;
      setState("idle");
    },
    clearError: () => setError(null),
  };
}
