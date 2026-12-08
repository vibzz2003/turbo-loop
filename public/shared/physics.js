// Driving model, run by the server (authoritative) and by each client for its
// own car (prediction). Both step it at the same fixed rate.
import { HALF_WIDTH, curveAt, inLoop, wrap } from './track.js';

export const TICK = 1 / 60;
export const LAPS = 3;
export const LEFT = 1, RIGHT = 2, BRAKE = 4, BOOST = 8;

const CRUISE = 34, BOOSTED = 50, BRAKED = 16, ACCEL = 22, STEER = 13, GRAVITY = 30;
export const CAR_LEN = 3.4, CAR_WIDTH = 2;
const EDGE = HALF_WIDTH - CAR_WIDTH / 2;

export function gridSlot(i) {
  return { s: -4 - Math.floor(i / 3) * 6, x: [-3.8, 0, 3.8][i % 3] };
}

export function createCar(slot) {
  const g = gridSlot(slot);
  return { s: g.s, x: g.x, h: 0, vy: 0, v: 0, meter: 0.35, pad: 0, stun: 0 };
}

// Did the car pass track position `at` while moving from a to b?
const crossed = (track, a, b, at) => wrap(track, at - a) < b - a;

// Returns a list of events ('pad', 'jump', 'land', 'hit', 'rail') for sounds.
export function stepCar(track, c, input, others = []) {
  const ev = [];
  const air = c.h > 0 || c.vy > 0;
  const loop = inLoop(track, c.s);

  c.pad = Math.max(0, c.pad - TICK);
  c.stun = Math.max(0, c.stun - TICK);

  let boosting = c.pad > 0;
  if ((input & BOOST) && c.meter > 0) {
    c.meter = Math.max(0, c.meter - TICK * 0.4);
    boosting = true;
  }

  let target = boosting ? BOOSTED : CRUISE;
  if ((input & BRAKE) && !air && !loop) target = BRAKED;

  const draft = others.some((o) => o.s - c.s > CAR_LEN && o.s - c.s < 22 && Math.abs(o.x - c.x) < 2);
  if (draft) target += 4;

  if (c.v < target) c.v = Math.min(target, c.v + (boosting ? ACCEL * 2 : ACCEL) * TICK);
  else c.v = Math.max(target, c.v - ((input & BRAKE) ? 40 : 14) * TICK);

  const dir = (input & RIGHT ? 1 : 0) - (input & LEFT ? 1 : 0);
  const grip = Math.min(1, c.v / 12);
  c.x += dir * STEER * grip * (air ? 0.4 : 1) * TICK;
  if (!air) c.x -= curveAt(track, c.s) * c.v * c.v * 0.22 * TICK; // pushed to the outside

  if (Math.abs(c.x) > EDGE) {
    c.x = Math.sign(c.x) * EDGE;
    if (c.v > 24) { c.v -= 18 * TICK; ev.push('rail'); }
  }

  const from = c.s;
  c.s += c.v * TICK;
  const moved = c.s;

  if (air) {
    c.vy -= GRAVITY * TICK;
    c.h += c.vy * TICK;
    if (c.h <= 0) {
      c.h = 0; c.vy = 0;
      c.meter = Math.min(1, c.meter + 0.15);
      ev.push('land');
    }
  } else {
    if (track.ramps.some((r) => crossed(track, from, moved, r.s))) {
      c.vy = 4 + c.v * 0.15; c.h = 0.01; ev.push('jump');
    }
    for (const p of track.pads) {
      if (crossed(track, from, moved, p.s) && Math.abs(c.x - p.x) < 2.6) {
        c.pad = 1.1; c.meter = Math.min(1, c.meter + 0.2); ev.push('pad');
      }
    }
  }

  if (c.h < 1.2 && c.stun === 0) {
    for (const o of track.cones) {
      if (crossed(track, from, moved, o.s) && Math.abs(c.x - o.x) < 1.9) {
        c.v *= 0.45; c.stun = 1; c.pad = 0; ev.push('hit');
      }
    }
  }

  // Car-to-car contact: this car is pushed aside; the one behind loses speed.
  for (const o of others) {
    const ds = o.s - c.s, dx = c.x - o.x;
    if (Math.abs(ds) < CAR_LEN && Math.abs(dx) < CAR_WIDTH && Math.abs(c.h - o.h) < 1.2) {
      const side = dx !== 0 ? Math.sign(dx) : (c.s > o.s ? 1 : -1);
      c.x = Math.max(-EDGE, Math.min(EDGE, c.x + side * 7 * TICK));
      if (ds > 0.5 && c.v > o.v - 2) c.v = Math.max(0, Math.min(c.v, o.v - 2));
      ev.push('bump');
    }
  }
  return ev;
}

export const raceDistance = (track) => track.length * LAPS;
