// Every sound is synthesised here, including the original theme tune; there are
// no audio files.
let ctx, master, sfx, music, engine, engineGain, engineFilter, wind, windGain, noise;
let muted = false;
let musicOn = true;

const MUSIC_LEVEL = 0.32;

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const limiter = ctx.createDynamicsCompressor();
    limiter.connect(ctx.destination);
    master = gain(muted ? 0 : 0.8, limiter);
    sfx = gain(0.8, master);
    music = gain(musicOn ? MUSIC_LEVEL : 0, master);

    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Engine: a soft low rumble (two slightly detuned triangles, well filtered).
    engineGain = gain(0, sfx);
    engineFilter = filter('lowpass', 400, engineGain);
    engine = [1, 1.012, 0.5].map((ratio) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = 45 * ratio;
      o.connect(engineFilter);
      o.start();
      return [o, ratio];
    });
    // Rushing air, which grows with speed.
    windGain = gain(0, sfx);
    wind = filter('bandpass', 600, windGain);
    const air = ctx.createBufferSource();
    air.buffer = noise;
    air.loop = true;
    air.connect(wind);
    air.start();

    startMusic();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function gain(value, to) {
  const g = ctx.createGain();
  g.gain.value = value;
  g.connect(to);
  return g;
}

function filter(type, freq, to) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.connect(to);
  return f;
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.8;
}

export function setMusic(on) {
  musicOn = on;
  if (music) music.gain.value = on ? MUSIC_LEVEL : 0;
}

export function setEngine(speed, boosting, on) {
  if (!ctx) return;
  const now = ctx.currentTime;
  const f = 42 + speed * 1.5 + (boosting ? 18 : 0);
  for (const [o, ratio] of engine) o.frequency.setTargetAtTime(f * ratio, now, 0.08);
  engineFilter.frequency.setTargetAtTime(220 + speed * 7, now, 0.1);
  engineGain.gain.setTargetAtTime(on ? 0.13 : 0, now, 0.15);
  wind.frequency.setTargetAtTime(300 + speed * (boosting ? 38 : 14), now, 0.1);
  windGain.gain.setTargetAtTime(on ? (speed / 62) ** 2 * (boosting ? 0.3 : 0.07) : 0, now, 0.12);
}

function tone(freq, dur, { type = 'triangle', to, vol = 0.25, at = ctx.currentTime, out = sfx, attack = 0.008 } = {}) {
  const o = ctx.createOscillator();
  const g = gain(0.0001, out);
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.exponentialRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g);
  o.start(at);
  o.stop(at + dur + 0.02);
}

function hiss(dur, from, to, { vol = 0.4, type = 'bandpass', at = ctx.currentTime, out = sfx } = {}) {
  const src = ctx.createBufferSource();
  const g = gain(vol, out);
  const f = filter(type, from, g);
  src.buffer = noise;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f);
  src.start(at, Math.random() * 0.4);
  src.stop(at + dur);
}

const GAP = { rail: 900, bump: 400, boost: 1200, pad: 500, hit: 500 };
const last = {};
export function play(name) {
  if (!ctx) return;
  const now = performance.now();
  if (now - (last[name] || -1e9) < (GAP[name] || 200)) return;
  last[name] = now;
  const t = ctx.currentTime;
  if (name === 'pad' || name === 'boost') {
    hiss(1.1, 250, 5000, { vol: 0.7 });
    tone(70, 0.5, { type: 'sine', to: 35, vol: 0.5 });
    tone(220, 0.8, { type: 'sawtooth', to: 880, vol: 0.07, attack: 0.15 });
  } else if (name === 'jump') tone(260, 0.3, { to: 620, vol: 0.18 });
  else if (name === 'land') { tone(90, 0.18, { type: 'sine', to: 45, vol: 0.5 }); hiss(0.12, 500, 150, { vol: 0.25 }); }
  else if (name === 'hit') { tone(110, 0.3, { type: 'sine', to: 40, vol: 0.7 }); hiss(0.25, 1500, 200, { vol: 0.45 }); }
  else if (name === 'bump') tone(140, 0.12, { type: 'sine', to: 70, vol: 0.3 });
  else if (name === 'skid') hiss(0.9, 2600, 900, { vol: 0.25 });
  else if (name === 'rail') hiss(0.25, 1800, 1200, { vol: 0.07 });
  else if (name === 'fall') { tone(700, 1.1, { type: 'sine', to: 90, vol: 0.25 }); hiss(0.5, 2500, 300, { vol: 0.3 }); }
  else if (name === 'reset') [440, 660].forEach((f, i) => tone(f, 0.18, { at: t + i * 0.1 }));
  else if (name === 'beep') tone(440, 0.22, { type: 'sine', vol: 0.4 });
  else if (name === 'go') tone(880, 0.55, { type: 'sine', vol: 0.4 });
  else if (name === 'lap') [660, 990].forEach((f, i) => tone(f, 0.2, { at: t + i * 0.1 }));
  else if (name === 'win') [523, 659, 784, 1047].forEach((f, i) => tone(f, i === 3 ? 0.7 : 0.2, { at: t + i * 0.15, vol: 0.35 }));
}

// ---------- theme tune: an original driving-rock loop ----------

const BPM = 148;
const STEP = 60 / BPM / 4; // sixteenth note
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
// Eight bars: chord root per bar, and a lead line on eighth notes (0 = rest).
const ROOTS = [40, 40, 43, 45, 40, 40, 48, 47];
const LEAD = [
  [64, 0, 67, 0, 71, 69, 67, 0], [64, 0, 67, 0, 74, 0, 71, 0],
  [67, 0, 71, 0, 74, 72, 71, 0], [69, 0, 72, 0, 76, 0, 74, 72],
  [76, 0, 0, 74, 71, 0, 67, 0], [76, 0, 0, 79, 76, 0, 74, 0],
  [72, 0, 76, 0, 79, 0, 76, 0], [71, 0, 75, 0, 78, 76, 75, 71],
];
const CHUGS = [0, 3, 6, 8, 10, 12, 14]; // guitar rhythm within a bar

let guitar;
function startMusic() {
  // Guitar: sawtooths through gentle distortion and a speaker-like filter.
  const shaper = ctx.createWaveShaper();
  shaper.curve = Float32Array.from({ length: 256 }, (_, i) => Math.tanh(((i / 128) - 1) * 3));
  const cab = filter('lowpass', 2200, gain(0.22, music));
  shaper.connect(cab);
  guitar = shaper;

  let step = 0;
  let next = ctx.currentTime + 0.1;
  // Notes are scheduled slightly ahead so slow frames never disturb the beat.
  setInterval(() => {
    if (ctx.state !== 'running') return;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ctx.currentTime + 0.25) {
      if (musicOn && !muted) beat(step, next);
      step = (step + 1) % (16 * ROOTS.length);
      next += STEP;
    }
  }, 50);
}

function beat(step, at) {
  const bar = Math.floor(step / 16);
  const i = step % 16;
  const root = ROOTS[bar];
  const out = music;
  if (i % 8 === 0 || i === 10) tone(140, 0.16, { type: 'sine', to: 42, vol: 0.9, at, out, attack: 0.003 });
  if (i % 8 === 4) { hiss(0.16, 2200, 1200, { vol: 0.55, at, out }); tone(190, 0.1, { vol: 0.3, at, out }); }
  if (i % 2 === 0) hiss(0.04, 9000, 8000, { vol: i % 4 === 2 ? 0.2 : 0.1, type: 'highpass', at, out });
  if (i % 2 === 0) tone(midi(root - 12), STEP * 1.8, { vol: 0.45, at, out });
  if (CHUGS.includes(i)) {
    for (const n of [root, root + 7, root + 12]) tone(midi(n), STEP * 1.6, { type: 'sawtooth', vol: 0.3, at, out: guitar });
  }
  const note = i % 2 === 0 ? LEAD[bar][i / 2] : 0;
  if (note) tone(midi(note), STEP * 2.4, { type: 'square', vol: 0.07, at, out, attack: 0.02 });
}
