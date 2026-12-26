import { useCallback, useEffect, useRef, useState } from "react";
import type { Engine } from "./engine";

/** Sharing of the screen, with its sound when the browser gives it. */
export function useScreen(engine: Engine | null) {
  const stream = useRef<MediaStream | null>(null);
  const [on, setOn] = useState(false);
  const stop = useCallback(() => {
    if (!stream.current) return;
    stream.current.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setOn(false);
    engine?.give("screen", null);
    engine?.give("screenAudio", null);
    engine?.tell({ screen: false });
  }, [engine]);
  const start = useCallback(async () => {
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 30 } }, audio: true });
      const [picture] = s.getVideoTracks();
      // Letters stay sharp when the connection is slow.
      picture.contentHint = "detail";
      // "Stop sharing" of the browser.
      picture.onended = stop;
      stream.current = s;
      setOn(true);
      engine?.give("screen", picture);
      engine?.give("screenAudio", s.getAudioTracks()[0] ?? null);
      engine?.tell({ screen: true });
    } catch {
      /* the person changed their mind */
    }
  }, [engine, stop]);
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);
  return { on, start, stop };
}
export type ScreenShare = ReturnType<typeof useScreen>;
