import { isNative } from "../lib/app-mode";

/**
 * Writes down what this person says, for the report. Each browser only listens to its own microphone, so the report
 * knows who said what.
 *
 * - Chrome and Edge on a computer: their own recognition, free, and the best one for Darija.
 * - Elsewhere, and for each sentence that it misses: the sound of the sentence is sent to the free AI (Whisper) through the room.
 * Nothing is heard while the microphone is off.
 */
export type Spoken = "ar" | "fr" | "en";
export type NotesProblem = "quota" | "failed";
type Options = { track: MediaStreamTrack; lang: Spoken; url: string; key: string; say: (text: string) => void; onProblem: (p: NotesProblem) => void };
export type Notes = {
  /** The microphone was turned on or off. */
  hear: (on: boolean) => void;
  /** Stops, once the last words are sent. */
  finish: () => Promise<void>;
};

type Rec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: (track?: MediaStreamTrack) => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
const LOCALE: Record<Spoken, string> = { ar: "ar-MA", fr: "fr-FR", en: "en-US" };

/** On phones and in Safari, the recognition takes the microphone away from the call. */
function recognition(): (new () => Rec) | null {
  if (isNative || /Android|iPhone|iPad/i.test(navigator.userAgent) || !/Chrome\//.test(navigator.userAgent)) return null;
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function takeNotes(o: Options): Notes {
  const C = recognition();
  if (!C) return record(o);
  /** Several sentences missed: this recognition does not work here. */
  let given = false;
  let heard = 0;
  let missed = 0;
  const net = record(o, async (from) => {
    if (given) return true;
    // It answers a moment after the end of the sentence.
    for (let i = 0; i < 10 && heard < from; i++) await new Promise((r) => window.setTimeout(r, 400));
    if (heard >= from) {
      missed = 0;
      return false;
    }
    if (++missed >= 3) giveUp();
    return true;
  });
  const giveUp = () => {
    given = true;
    rec?.stop();
  };
  let on = o.track.enabled;
  let done = false;
  let rec: Rec | null = null;
  let ended: (() => void) | null = null;
  let quick = 0;

  const start = () => {
    if (done || given || rec || !on) return;
    const r = new C();
    const began = Date.now();
    rec = r;
    r.lang = LOCALE[o.lang];
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      quick = 0;
      heard = Date.now();
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) o.say(e.results[i][0].transcript.trim());
    };
    r.onerror = (e) => {
      if (["network", "service-not-allowed", "not-allowed", "language-not-supported", "audio-capture"].includes(e.error)) quick = 9;
    };
    r.onend = () => {
      rec = null;
      ended?.();
      if (done) return;
      // It stops by itself after a silence. Stopping at once, several times, means that it does not work here.
      quick = Date.now() - began < 1500 ? quick + 1 : Math.min(quick, 9);
      if (quick >= 5) giveUp();
      else window.setTimeout(start, 250);
    };
    try {
      // The sound of the call, without its echo. Not the default microphone, which would hear the others in the loudspeaker.
      r.start(o.track);
    } catch {
      rec = null;
      giveUp();
    }
  };
  start();
  return {
    hear(value) {
      on = value;
      net.hear(value);
      if (value) start();
      else rec?.stop();
    },
    async finish() {
      done = true;
      if (!rec) return net.finish();
      const end = new Promise<void>((r) => (ended = r));
      rec.stop();
      await Promise.race([end, new Promise((r) => window.setTimeout(r, 1500))]);
      await net.finish();
    },
  };
}

/* ---------------------------------------------------------------- recording, sentence by sentence */

const RATE = 16_000;
const SILENCE = 900; // ms that end a sentence
const LONGEST = 25_000;
const SHORTEST = 450; // ms of voice: less is a cough
const BEFORE = 300; // ms kept before the voice is noticed

/** Sends the sound to the page in pieces of 2048 samples. */
const WORKLET = `registerProcessor("psi-notes", class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(2048); this.n = 0; }
  process([[c]]) {
    if (c) for (const v of c) { this.b[this.n++] = v; if (this.n === 2048) { this.port.postMessage(this.b.slice()); this.n = 0; } }
    return true;
  }
});`;

/** `missed`: asked before a sentence that began at `from` is sent. Without it, every sentence is. */
function record(o: Options, missed?: (from: number) => Promise<boolean>): Notes {
  const ctx = new AudioContext();
  let node: AudioWorkletNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let on = o.track.enabled;
  let stopped = false;
  let parts: Float32Array[] = [];
  let voiced = 0;
  let silent = 0;
  let floor = 0.004;
  let queue = Promise.resolve();
  let waiting = 0;
  const lasts = (list: Float32Array[]) => (list.reduce((n, p) => n + p.length, 0) / ctx.sampleRate) * 1000;

  const cut = () => {
    const speech = parts;
    // A sentence that the recognition did not hear is often no sentence at all.
    const enough = voiced >= (missed ? 1200 : SHORTEST);
    const from = Date.now() - lasts(speech);
    parts = [];
    voiced = silent = 0;
    // On a very slow connection, old sentences are dropped rather than the call slowed down.
    if (!enough || waiting > 6) return;
    waiting++;
    const asked = missed?.(from) ?? Promise.resolve(true);
    queue = queue.then(() => asked).then((send) => (send ? post(o, speech, ctx.sampleRate) : null)).then((problem) => {
      waiting--;
      if (problem) o.onProblem(problem);
      if (problem === "quota") stopped = true;
    });
  };
  const hear = (piece: Float32Array) => {
    if (stopped || !on) return;
    const ms = (piece.length / ctx.sampleRate) * 1000;
    let sum = 0;
    for (const v of piece) sum += v * v;
    const level = Math.sqrt(sum / piece.length);
    const voice = level > Math.max(0.008, floor * 3);
    // The noise of the room, followed slowly.
    floor = voice ? floor * 1.002 : floor * 0.95 + level * 0.05;
    parts.push(piece);
    if (voice) {
      voiced += ms;
      silent = 0;
    } else silent += ms;
    if (!voiced) {
      while (lasts(parts) > BEFORE) parts.shift();
      return;
    }
    if (silent >= SILENCE || lasts(parts) >= LONGEST) cut();
  };
  void (async () => {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    try {
      await ctx.audioWorklet.addModule(url);
      if (stopped) return;
      node = new AudioWorkletNode(ctx, "psi-notes", { numberOfOutputs: 0 });
      node.port.onmessage = (e) => hear(e.data as Float32Array);
      source = ctx.createMediaStreamSource(new MediaStream([o.track]));
      source.connect(node);
      await ctx.resume();
    } catch (e) {
      console.warn("PSIPROD Meet: notes", String(e));
      if (!stopped) o.onProblem("failed");
    } finally {
      URL.revokeObjectURL(url);
    }
  })();
  return {
    hear(value) {
      if (on && !value) cut();
      on = value;
    },
    async finish() {
      if (ctx.state === "closed") return;
      cut();
      stopped = true;
      source?.disconnect();
      void ctx.close();
      await Promise.race([queue, new Promise((r) => window.setTimeout(r, 4000))]);
    },
  };
}

async function post(o: Options, parts: Float32Array[], rate: number): Promise<NotesProblem | null> {
  try {
    const res = await fetch(`${o.url}?lang=${o.lang}`, { method: "POST", headers: { authorization: `Bearer ${o.key}`, "content-type": "text/plain" }, body: wav(parts, rate) });
    // 403: the notes were just turned off.
    return res.ok || res.status === 403 ? null : res.status === 429 ? "quota" : "failed";
  } catch {
    return "failed";
  }
}

/** Mono 16 kHz WAV, base64. */
function wav(parts: Float32Array[], rate: number) {
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  const step = rate / RATE;
  const n = Math.floor(all.length / step);
  const bytes = new Uint8Array(44 + n * 2);
  const d = new DataView(bytes.buffer);
  const word = (i: number, s: string) => [...s].forEach((c, k) => d.setUint8(i + k, c.charCodeAt(0)));
  word(0, "RIFF");
  d.setUint32(4, 36 + n * 2, true);
  word(8, "WAVEfmt ");
  d.setUint32(16, 16, true);
  d.setUint16(20, 1, true);
  d.setUint16(22, 1, true);
  d.setUint32(24, RATE, true);
  d.setUint32(28, RATE * 2, true);
  d.setUint16(32, 2, true);
  d.setUint16(34, 16, true);
  word(36, "data");
  d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    // Mean of the samples that become one: it removes the high sounds that would fold back.
    const from = Math.floor(i * step);
    const to = Math.max(from + 1, Math.floor((i + 1) * step));
    let sum = 0;
    for (let k = from; k < to; k++) sum += all[k];
    d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sum / (to - from))) * 0x7fff, true);
  }
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
