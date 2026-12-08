import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server/index.js';
import { createBot, drive } from '../tools/bot.js';
import { TRACKS, HALF_WIDTH, frameAt, inLoop, inGap, HAZARDS, hazardX } from '../public/shared/track.js';
import { createCar, stepCar, raceDistance, TICK, LEFT, RIGHT, BRAKE, CRUISE } from '../public/shared/physics.js';

for (const track of TRACKS) {
  test(`${track.name}: closed, never runs into itself, features avoid loops`, () => {
    const a = track.samples;
    const dist = (p, q) => Math.hypot(...p.map((v, k) => v - q[k]));
    for (let i = 0; i < a.length; i++) {
      assert.ok(dist(a[i].p, a[(i + 1) % a.length].p) < 3, `gap at sample ${i}`);
      for (let j = i + 1; j < a.length; j++) {
        const along = Math.min(a[j].s - a[i].s, track.length - a[j].s + a[i].s);
        if (along > 45) assert.ok(dist(a[i].p, a[j].p) > 12, `collision near ${a[i].s.toFixed()} and ${a[j].s.toFixed()}`);
      }
    }
    for (const f of [...track.pads, ...track.ramps, ...track.hazards]) {
      assert.ok(!inLoop(track, f.s) && f.s < track.length, `bad feature at ${f.s}`);
      assert.ok(!track.jumps.some((j) => f.s > j.s - 20 && f.s < j.gap[1] + 30), `feature on a jump at ${f.s}`);
    }
    assert.ok(track.length > 4500, `only ${track.length} long`);
    assert.ok(track.jumps.length >= 4, `only ${track.jumps.length} jumps`);
    // Nothing else may pass through a tunnel's tube.
    assert.ok(track.tunnels.length > 0);
    for (const [ta, tb] of track.tunnels) {
      for (const p of a.filter((q) => q.s >= ta && q.s <= tb)) {
        for (const q of a) {
          const along = Math.min(Math.abs(q.s - p.s), track.length - Math.abs(q.s - p.s));
          if (along < 60) continue;
          const flat = Math.hypot(q.p[0] - p.p[0], q.p[2] - p.p[2]), up = q.p[1] - p.p[1];
          assert.ok(flat > HALF_WIDTH * 2 + 6 || up > 16 || up < -6, `tunnel at ${p.s.toFixed()} hits ${q.s.toFixed()}`);
        }
      }
    }
    track.hazards.slice(1).forEach((o, i) => assert.ok(o.s - track.hazards[i].s > 12, `hazards bunched at ${o.s}`));
    assert.equal(frameAt(track, 0).p.length, 3);
  });

  test(`${track.name}: a careful driver finishes in a sensible time`, () => {
    const car = createCar(0);
    let ticks = 0;
    const seen = new Set();
    while (car.s < raceDistance(track) && ticks < 60 * 600) {
      stepCar(track, car, drive(track, car)).forEach((e) => seen.add(e));
      if (!car.fall) assert.ok(Math.abs(car.x) <= HALF_WIDTH);
      ticks++;
    }
    const seconds = ticks * TICK;
    assert.ok(seconds > 120 && seconds < 600, `race took ${seconds}s`);
    assert.ok(seen.has('jump') && seen.has('land'));
    assert.ok(!seen.has('fall'), 'careful driving never leaves the track');
  });

  test(`${track.name}: flat out into a sharp bend flies off and is put back after 3 s`, () => {
    const bend = track.samples.find((a) => a.open && a.s > 20);
    const side = bend.open;
    const car = { ...createCar(0), s: bend.s, x: side * 7.5, v: 70 };
    let events = [];
    for (let i = 0; i < 30 && !car.fall; i++) events = stepCar(track, car, side > 0 ? RIGHT : LEFT);
    assert.deepEqual(events, ['fall']);
    let ticks = 0;
    while (car.fall) { stepCar(track, car, 0); ticks++; }
    assert.ok(Math.abs(ticks * TICK - 3) < 0.1);
    assert.deepEqual([car.x, car.h, car.v], [0, 0, 0]);
  });

  test(`${track.name}: jumps clear the gap at speed; too slow drops in and comes back after it`, () => {
    for (const j of track.jumps) {
      const fast = { ...createCar(0), s: j.s - 10, x: 0, v: CRUISE };
      const events = [];
      for (let i = 0; i < 150; i++) events.push(...stepCar(track, fast, 0));
      assert.ok(events.includes('jump') && !events.includes('fall') && fast.s > j.gap[1], `fast car at ${j.s}`);
      const slow = { ...createCar(0), s: j.s - 10, x: 0, v: 28 };
      let fell = false;
      for (let i = 0; i < 400; i++) if (stepCar(track, slow, BRAKE).includes('fall')) fell = true;
      assert.ok(fell && slow.s > j.gap[1] && !inGap(track, slow.s), `slow car at ${j.s}`);
    }
  });

  test(`${track.name}: a cone stops the car until it steers round`, () => {
    const cone = track.hazards.find((o) => o.type === 'cone');
    const car = { ...createCar(0), s: cone.s - 10, x: cone.x, v: CRUISE };
    for (let i = 0; i < 60; i++) stepCar(track, car, 0);
    assert.ok(car.s < cone.s && car.v < 1, `passed the cone: ${car.s - cone.s}, v ${car.v}`);
    const away = cone.x > 0 ? LEFT : RIGHT;
    for (let i = 0; i < 90; i++) stepCar(track, car, i < 25 ? away : 0);
    assert.ok(car.s > cone.s, 'got round it');
  });

  test(`${track.name}: oil makes the car skid`, () => {
    const oil = track.hazards.find((o) => o.type === 'oil');
    const car = { ...createCar(0), s: oil.s - 10, x: oil.x, v: CRUISE };
    const seen = [];
    for (let i = 0; i < 30; i++) seen.push(...stepCar(track, car, 0));
    assert.ok(seen.includes('skid') && car.slick > 0);
  });

  test(`${track.name}: a gate stops you unless you drive through its opening`, () => {
    const gate = track.hazards.find((o) => o.type === 'gate');
    const { half } = HAZARDS.gate;
    const open = hazardX(gate, 1);
    const wall = { ...createCar(0), s: gate.s - 2.8, v: CRUISE, x: open + (open > 0 ? -half - 2 : half + 2) };
    stepCar(track, wall, 0);
    assert.ok(wall.v === 0 && wall.s < gate.s, 'the wall stops the car');
    const through = { ...createCar(0), s: gate.s - 2.8, v: CRUISE, x: open };
    for (let i = 0; i < 5; i++) stepCar(track, through, 0);
    assert.ok(through.s > gate.s, 'the opening lets it through');
  });
}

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
    guest.send({ t: 'track', id: 'frenzy' }); // only the host picks the track
    host.send({ t: 'track', id: 'crossover' });
    guest.send({ t: 'car', model: 5 });
    await new Promise((r) => setTimeout(r, 300));
    const room = log.host.filter((m) => m.t === 'room').at(-1);
    assert.equal(room.track, 'crossover');
    assert.equal(room.players[1].model, 5);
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
