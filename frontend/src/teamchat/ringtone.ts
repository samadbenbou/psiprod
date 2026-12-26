/** The ringtone, generated: the same notes as mobile/android/app/src/main/res/raw/ring.ogg. Silent when the browser waits for a first touch. */
const NOTES = [784, 988, 1175, 988, 784, 988, 1175, 1568];

export function startRingtone() {
  let ctx: AudioContext | null = null;
  const play = () => {
    navigator.vibrate?.([400, 200, 400]);
    try {
      ctx ??= new AudioContext();
      void ctx.resume();
      const from = ctx.currentTime + 0.05;
      NOTES.forEach((f, i) => {
        const t = from + i * 0.16;
        const osc = ctx!.createOscillator();
        const gain = ctx!.createGain();
        osc.type = "triangle";
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.16, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
        osc.connect(gain).connect(ctx!.destination);
        osc.start(t);
        osc.stop(t + 0.45);
      });
    } catch {
      /* no sound */
    }
  };
  play();
  const timer = window.setInterval(play, 3000);
  return () => {
    window.clearInterval(timer);
    navigator.vibrate?.(0);
    void ctx?.close().catch(() => {});
  };
}
