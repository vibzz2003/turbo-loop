// A test racer: node tools/bot.js CODE [url] [name]
// Joins a room and drives, dodging cones. Optional LAG_MS adds one-way delay.
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { LEFT, RIGHT, BRAKE, BOOST, TICK } from '../public/shared/physics.js';
import { getTrack, wrap, curveAt, openSide } from '../public/shared/track.js';

export function drive(track, car) {
  const next = track.cones.find((o) => wrap(track, o.s - car.s) < 34 && Math.abs(o.x - car.x) < 2.8);
  const bend = [0, 8, 16, 24].map((d) => openSide(curveAt(track, car.s + d))).find(Boolean) || 0;
  let aim = bend * -2.5; // stay away from the open side
  if (next) aim = next.x > 0 ? next.x - 3.5 : next.x + 3.5;
  const steer = car.x < aim - 0.4 ? RIGHT : car.x > aim + 0.4 ? LEFT : 0;
  const slow = bend && car.x * bend > 1.5 ? BRAKE : 0;
  return steer | slow | (!bend && car.meter > 0.6 ? BOOST : 0);
}

export function createBot(url, { name = 'Bot', code, lag = 0, onMessage } = {}) {
  const ws = new WebSocket(url);
  const bot = { ws, id: null, code, track: getTrack(), car: { s: 0, x: 0, meter: 0 }, seq: 0 };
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
      bot.seq = 0; sent = 0; started = performance.now();
      clearInterval(timer);
      timer = setInterval(() => {
        const due = Math.floor((performance.now() - started) / 1000 / TICK);
        const n = Math.min(30, due - sent);
        if (n < 1) return;
        sent += n;
        send({ t: 'in', q: bot.seq + 1, k: Array(n).fill(drive(bot.track, bot.car)) });
        bot.seq += n;
      }, 33);
    }
    if (m.t === 's') {
      const row = m.cars.find((c) => c[0] === bot.id);
      if (row) bot.car = { s: row[1], x: row[2], meter: row[6] };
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
