// A test racer: node tools/bot.js CODE [url] [name]
// Joins a room and drives, dodging cones. Optional LAG_MS adds one-way delay.
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { LEFT, RIGHT, BRAKE, BOOST, TICK, stepCar } from '../public/shared/physics.js';
import { getTrack, wrap, openAt, HAZARDS, hazardX } from '../public/shared/track.js';

export function drive(track, car) {
  const bend = [0, 10, 20, 30].map((d) => openAt(track, car.s + d)).find(Boolean) || 0;
  let aim = bend * -3; // stay away from the open side
  const slow = bend && (car.x * bend > 1 || (car.v || 0) > 36) ? BRAKE : 0;
  const next = track.hazards.find((o) => wrap(track, o.s - car.s) < 55);
  if (next) {
    const gap = wrap(track, next.s - car.s);
    const arrive = (car.t || 0) + (gap / Math.max(car.v || 64, 12)) * 60;
    const at = hazardX(next, arrive);
    const clear = HAZARDS[next.type].half + 1.2;
    if (HAZARDS[next.type].gate) aim = at;
    else if (Math.abs(aim - at) < clear || Math.abs(car.x - at) < clear) aim = at > 0 ? at - clear : at + clear;
  }
  const steer = car.x < aim - 0.4 ? RIGHT : car.x > aim + 0.4 ? LEFT : 0;
  return steer | slow | (!bend && !next && car.meter > 0.6 ? BOOST : 0);
}

export function createBot(url, { name = 'Bot', code, lag = 0, onMessage } = {}) {
  const ws = new WebSocket(url);
  const bot = { ws, id: null, code, track: getTrack(), car: { s: 0, x: 0, meter: 0 }, seq: 0, pending: [] };
  const later = (fn) => (lag ? setTimeout(fn, lag) : fn());
  const send = (m) => later(() => ws.readyState === 1 && ws.send(JSON.stringify(m)));
  let timer, started, sent = 0;
  bot.send = send;
  bot.close = () => { clearInterval(timer); ws.close(); };
  ws.on('open', () => send(code ? { t: 'join', name, code, model: 3 } : { t: 'create', name, model: 1 }));
  ws.on('close', () => clearInterval(timer));
  ws.on('message', (data) => later(() => {
    const m = JSON.parse(data);
    if (m.t === 'joined') { bot.id = m.id; bot.code = m.code; }
    if (m.t === 'room') bot.track = getTrack(m.track);
    if (m.t === 'go') {
      bot.seq = 0; bot.pending = []; bot.me = { ...bot.car, h: 0, vy: 0, v: 0, pad: 0, stun: 0, fall: 0, side: 0, slick: 0, t: 0 }; sent = 0; started = performance.now();
      clearInterval(timer);
      timer = setInterval(() => {
        const due = Math.floor((performance.now() - started) / 1000 / TICK);
        const n = Math.min(30, due - sent);
        if (n < 1) return;
        sent += n;
        // Like the real client: predict our own car locally, one tick per input,
        // and decide each input from that prediction.
        const k = [];
        for (let i = 0; i < n; i++) {
          const key = drive(bot.track, bot.me);
          stepCar(bot.track, bot.me, key);
          bot.pending.push({ q: bot.seq + 1 + i, k: key });
          k.push(key);
        }
        send({ t: 'in', q: bot.seq + 1, k });
        bot.seq += n;
      }, 33);
    }
    if (m.t === 's') {
      const row = m.cars.find((c) => c[0] === bot.id);
      if (row) {
        const [, s, x, h, vy, v, meter, pad, stun, ack, , fall, side, slick, t] = row;
        bot.car = { s, x, v, meter, t };
        bot.pending = bot.pending.filter((p) => p.q > ack);
        bot.me = { s, x, h, vy, v, meter, pad, stun, fall, side, slick, t };
        for (const p of bot.pending) stepCar(bot.track, bot.me, p.k);
      }
    }
    if (m.t === 'results') clearInterval(timer);
    onMessage?.(m, bot);
  }));
  return bot;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [code, url = 'ws://localhost:3000', name = 'Bot'] = process.argv.slice(2);
  createBot(url, {
    code, name, lag: Number(process.env.LAG_MS) || 0,
    onMessage: (m) => { if (m.t !== 's') console.log(JSON.stringify(m)); },
  });
}
