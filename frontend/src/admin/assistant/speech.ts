import { useCallback, useEffect, useRef, useState } from "react";
import type { UiLang } from "../i18n";

/**
 * Dictation with the browser's Web Speech API (Chrome, Edge, Safari; not Firefox). The transcript is shown live
 * (interim results) and stays in the input for review: nothing is sent automatically.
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
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
};

export const speechSupported = () => !!ctor();

const LOCALES: Record<UiLang, string[]> = { fr: ["fr-FR"], en: ["en-US"], ar: ["ar-MA", "ar-SA"] };

export type SpeechError = "not-allowed" | "no-speech" | "network" | "unsupported" | "failed";

/**
 * @param onText  called with the text recognised so far (final + interim) while listening
 */
export function useSpeech(lang: UiLang, onText: (text: string, final: boolean) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<SpeechError | null>(null);
  const rec = useRef<Rec | null>(null);
  const cb = useRef(onText);
  cb.current = onText;

  const stop = useCallback(() => rec.current?.stop(), []);

  const start = useCallback(
    (localeIndex = 0) => {
      const C = ctor();
      if (!C) {
        setError("unsupported");
        return;
      }
      rec.current?.abort();
      const r = new C();
      const locale = LOCALES[lang][localeIndex] ?? LOCALES[lang][0];
      r.lang = locale;
      r.interimResults = true;
      r.continuous = true;
      r.maxAlternatives = 1;
      let finalText = "";
      let retried = false;
      r.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          if (res.isFinal) finalText += res[0].transcript;
          else interim += res[0].transcript;
        }
        cb.current((finalText + interim).replace(/\s+/g, " ").trimStart(), !interim);
      };
      r.onerror = (e) => {
        if (e.error === "language-not-supported" && localeIndex + 1 < LOCALES[lang].length) {
          retried = true;
          start(localeIndex + 1);
          return;
        }
        if (e.error === "aborted") return;
        setError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "not-allowed" : e.error === "no-speech" ? "no-speech" : e.error === "network" ? "network" : "failed");
      };
      r.onend = () => {
        if (retried) return;
        if (rec.current === r) rec.current = null;
        setListening(false);
      };
      rec.current = r;
      setError(null);
      try {
        r.start();
        setListening(true);
      } catch {
        setError("failed");
        setListening(false);
      }
    },
    [lang],
  );

  useEffect(() => () => rec.current?.abort(), []);

  return { supported: speechSupported(), listening, error, start: () => start(0), stop, clearError: () => setError(null) };
}
