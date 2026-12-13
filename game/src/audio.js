// Tiny WebAudio synth: every sound is generated, no audio files, starts on first input.
let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensure() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur = 0.12, type = 'sine', gain = 0.08, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = ensure();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  unlockAudio() { ensure(); },
  gem(combo = 0) { tone(880 + combo * 60, 0.10, 'triangle', 0.07, 1320 + combo * 60); },
  key() { [660, 880, 1174].forEach((f, i) => tone(f, 0.16, 'triangle', 0.09, null, i * 0.09)); },
  star() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 'sine', 0.09, null, i * 0.07)); },
  clock() { tone(1046, 0.12, 'sine', 0.07); tone(1568, 0.16, 'sine', 0.07, null, 0.09); },
  banish() { tone(720, 0.28, 'sawtooth', 0.06, 140); tone(1440, 0.2, 'triangle', 0.07, 360, 0.03); },
  hurt() { tone(220, 0.3, 'sawtooth', 0.09, 70); },
  dash() { tone(420, 0.16, 'sine', 0.05, 980); },
  locked() { tone(196, 0.14, 'square', 0.05); tone(185, 0.18, 'square', 0.05, null, 0.12); },
  gateSlam() { tone(120, 0.22, 'square', 0.07, 55); tone(880, 0.10, 'triangle', 0.03, 440, 0.01); },
  gateOpen() { tone(330, 0.16, 'triangle', 0.035, 520); },
  rift() { tone(340, 0.34, 'sine', 0.08, 1560); tone(1560, 0.3, 'triangle', 0.05, 520, 0.12); },
  thread() { [1046, 1568].forEach((f, i) => tone(f, 0.14, 'triangle', 0.08, null, i * 0.07)); },
  clear() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.3, 'triangle', 0.09, null, i * 0.11)); },
  over() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'triangle', 0.09, null, i * 0.16)); },
  click() { tone(740, 0.06, 'triangle', 0.05); },
};
