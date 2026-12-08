// Every sound is synthesised here; there are no audio files.
let ctx, master, engine, engineGain, filter, noise;
let muted = false;

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    filter.connect(engineGain).connect(master);
    engine = [['sawtooth', 1], ['square', 0.5]].map(([type, ratio]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = 60 * ratio;
      o.connect(filter);
      o.start();
      return [o, ratio];
    });

    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.5;
}

export function setEngine(speed, boosting, on) {
  if (!ctx) return;
  const now = ctx.currentTime;
  // Fake gear changes: pitch climbs within each gear, then drops.
  const gear = Math.min(3, Math.floor(speed / 13));
  const f = 55 + gear * 14 + (speed - gear * 13) * 6 + (boosting ? 30 : 0);
  for (const [o, ratio] of engine) o.frequency.setTargetAtTime(f * ratio, now, 0.05);
  filter.frequency.setTargetAtTime(300 + speed * 22, now, 0.1);
  engineGain.gain.setTargetAtTime(on ? 0.12 : 0, now, 0.1);
}

function tone(freq, dur, { type = 'square', to, vol = 0.25, delay = 0 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur);
}

function hiss(dur, from, to, vol = 0.4) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  src.buffer = noise;
  f.type = 'bandpass';
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur);
}

const last = {};
export function play(name) {
  const now = performance.now();
  if (now - (last[name] || 0) < 220) return;
  last[name] = now;
  if (name === 'pad' || name === 'boost') { hiss(0.8, 400, 4000); tone(200, 0.4, { type: 'sawtooth', to: 900, vol: 0.1 }); }
  else if (name === 'jump') tone(250, 0.35, { type: 'triangle', to: 800 });
  else if (name === 'land') { hiss(0.15, 300, 100, 0.5); tone(90, 0.15, { type: 'sine', to: 50, vol: 0.4 }); }
  else if (name === 'hit') { hiss(0.3, 2000, 200, 0.6); tone(160, 0.25, { to: 60 }); }
  else if (name === 'bump') tone(130, 0.1, { to: 80 });
  else if (name === 'rail') hiss(0.2, 3000, 2500, 0.15);
  else if (name === 'beep') tone(440, 0.2);
  else if (name === 'go') tone(880, 0.5);
  else if (name === 'lap') { tone(660, 0.1); tone(990, 0.2, { delay: 0.1 }); }
  else if (name === 'win') [523, 659, 784, 1047].forEach((f, i) => tone(f, i === 3 ? 0.6 : 0.18, { delay: i * 0.15 }));
}
