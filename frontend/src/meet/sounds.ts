/** Short sounds of the meeting, generated: no file to load. */
let ctx: AudioContext | null = null;

function tones(notes: number[], gap = 0.12, volume = 0.07, length = 0.22) {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    notes.forEach((f, i) => {
      const t = ctx!.currentTime + 0.02 + i * gap;
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(volume, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(t);
      osc.stop(t + length + 0.02);
    });
  } catch {
    /* no sound */
  }
}
export const sounds = {
  came: () => tones([660, 880]),
  knock: () => tones([740, 988, 740, 988]),
  message: () => tones([1046], 0, 0.04),
  /** The other phone rings. */
  ringing: () => tones([425], 0, 0.05, 1.2),
};
