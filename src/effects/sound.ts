/**
 * Tiny synthesized UI sounds (spec §18) — no audio assets.
 * Node placement: soft mechanical click. Connection: magnetic snap.
 * Signal execution: subtle pulse. Errors: restrained diagnostic tone.
 * Certification pass: short celebratory sting.
 */

let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

function ac(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0): void {
  const audio = ac();
  if (!audio) return;
  try {
    const t0 = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  } catch {
    /* audio is decorative — never break the app */
  }
}

export const sfx = {
  place() {
    tone(520, 0.07, 'triangle', 0.05);
    tone(180, 0.05, 'sine', 0.04, 0.01);
  },
  connect() {
    tone(880, 0.05, 'sine', 0.05);
    tone(1320, 0.08, 'sine', 0.035, 0.03);
  },
  select() {
    tone(660, 0.04, 'sine', 0.025);
  },
  pulse() {
    tone(440, 0.06, 'sine', 0.03);
  },
  error() {
    tone(160, 0.14, 'square', 0.03);
    tone(120, 0.16, 'square', 0.025, 0.05);
  },
  success() {
    tone(659, 0.12, 'sine', 0.05);
    tone(880, 0.12, 'sine', 0.05, 0.09);
    tone(1318, 0.2, 'sine', 0.045, 0.18);
  },
  delete() {
    tone(300, 0.06, 'triangle', 0.035);
    tone(140, 0.07, 'sine', 0.03, 0.02);
  },
};
