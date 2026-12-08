import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server/index.js';
import { createBot } from '../tools/bot.js';
import { TRACK, HALF_WIDTH, PADS, RAMPS, OBSTACLES, frameAt, inLoop } from '../public/shared/track.js';
import { createCar, stepCar, raceDistance, TICK } from '../public/shared/physics.js';

test('track is closed, smooth, and features avoid the loops', () => {
  const a = TRACK.samples;
  for (let i = 0; i < a.length; i++) {
    const b = a[(i + 1) % a.length];
    assert.ok(Math.hypot(...a[i].p.map((v, k) => v - b.p[k])) < 3, `gap at sample ${i}`);
  }
  for (const f of [...PADS, ...RAMPS, ...OBSTACLES]) assert.ok(!inLoop(f.s), `feature in loop at ${f.s}`);
  assert.equal(frameAt(0).p.length, 3);
});

test('a car on its own stays on track and finishes in a sensible time', () => {
  const car = createCar(0);
  let ticks = 0;
  const seen = new Set();
  while (car.s < raceDistance() && ticks < 60 * 600) {
    stepCar(car, 0).forEach((e) => seen.add(e));
    assert.ok(Math.abs(car.x) <= HALF_WIDTH);
    ticks++;
  }
  const seconds = ticks * TICK;
  assert.ok(seconds > 60 && seconds < 200, `race took ${seconds}s`);
  assert.ok(seen.has('jump') && seen.has('land'));
});

const until = (fn, ms) => new Promise((resolve, reject) => {
  const end = Date.now() + ms;
  const timer = setInterval(() => {
    const v = fn();
    if (v) { clearInterval(timer); resolve(v); }
    else if (Date.now() > end) { clearInterval(timer); reject(new Error('timed out')); }
  }, 20);
});

test('two players create, join, race to a winner and rematch', { timeout: 300000 }, async () => {
  const server = await startServer(0, { countdown: 1 });
  const url = `ws://localhost:${server.port}`;
  const log = { host: [], guest: [] };
  const host = createBot(url, { name: 'Host', onMessage: (m) => log.host.push(m) });
  try {
    await until(() => host.code, 3000);
    const guest = createBot(url, { name: 'Guest', code: host.code.toLowerCase(), lag: 80, onMessage: (m) => log.guest.push(m) });
    await until(() => guest.id, 3000);
    guest.send({ t: 'start' }); // only the host may start
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(!log.host.some((m) => m.t === 'countdown'));
    host.send({ t: 'start' });

    const results = await until(() => log.guest.find((m) => m.t === 'results'), 250000);
    assert.equal(results.list.length, 2);
    assert.ok(results.list.every((p) => p.time > 30), 'both finished');
    assert.ok(results.list[0].time <= results.list[1].time);
    assert.ok(Math.abs(results.list[0].time - results.list[1].time) < 8, '80 ms of lag must not decide the race');
    await until(() => log.host.some((m) => m.t === 'results'), 3000);

    log.host.length = 0;
    host.send({ t: 'start' });
    await until(() => log.host.some((m) => m.t === 'go'), 5000);
    await until(() => host.car.s > 20, 5000);

    guest.close();
    await until(() => log.host.some((m) => m.t === 'room' && m.players.length === 1), 3000);
    host.close();
  } finally {
    server.close();
  }
});

test('a client cannot speed up by flooding inputs', async () => {
  const server = await startServer(0, { countdown: 0.1 });
  const url = `ws://localhost:${server.port}`;
  let went = false;
  const host = createBot(url, { onMessage: (m) => { if (m.t === 'go') went = true; } });
  await until(() => host.code, 3000);
  const guest = createBot(url, { code: host.code });
  await until(() => guest.id, 3000);
  host.send({ t: 'start' });
  await until(() => went, 3000);
  let q = 10000; // far ahead of the bot's own numbering is ignored
  guest.send({ t: 'in', q, k: Array(30).fill(0) });
  await new Promise((r) => setTimeout(r, 1000));
  assert.ok(guest.car.s < 40, `moved ${guest.car.s}`);
  host.close(); guest.close(); server.close();
});
