// Sound and haptics are not present on rea.tools — this is an original,
// deliberately quiet addition, not copied from the reference.

type Cue = "send" | "receive" | "pair" | "error";

const PATTERNS: Record<Cue, { freq: number; ms: number; vibe: number | number[] }> = {
  send: { freq: 880, ms: 38, vibe: 8 },
  receive: { freq: 620, ms: 55, vibe: [8, 30, 8] },
  pair: { freq: 1040, ms: 70, vibe: [12, 40, 12] },
  error: { freq: 220, ms: 120, vibe: [30, 40, 30] },
};

let ctx: AudioContext | null = null;
let muted = localStorage.getItem("nexus-mesh-muted") === "1";

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  localStorage.setItem("nexus-mesh-muted", value ? "1" : "0");
}

export function feedback(cue: Cue): void {
  const p = PATTERNS[cue];
  if (!muted) {
    try {
      ctx ??= new AudioContext();
      if (ctx.state === "suspended") void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = p.freq;
      gain.gain.value = 0.028;
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + p.ms / 1000);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + p.ms / 1000);
    } catch {
      // Audio is optional; never let it break a message send.
    }
  }
  try {
    navigator.vibrate?.(p.vibe);
  } catch {
    // Unsupported on desktop browsers.
  }
}
