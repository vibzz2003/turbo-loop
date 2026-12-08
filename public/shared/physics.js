// Driving model, run by the server (authoritative) and by each client for its
// own car (prediction). Both step it at the same fixed rate.
import { HALF_WIDTH, HAZARDS, hazardX, curveAt, openAt, inLoop, inGap, wrap } from './track.js';

export const TICK = 1 / 60;
export const LAPS = 2;
export const LEFT = 1, RIGHT = 2, BRAKE = 4, BOOST = 8;

export const CRUISE = 64;
const BOOSTED = 98, BRAKED = 30, ACCEL = 42, STEER = 18, GRAVITY = 30;
export const CAR_LEN = 3.4, CAR_WIDTH = 2;
export const FALL_TIME = 3;
const REACH = 2.3, FLY_OFF_SPEED = 40;
const EDGE = HALF_WIDTH - CAR_WIDTH / 2;

export function gridSlot(i) {
  return { s: -4 - Math.floor(i / 3) * 6, x: [-5, 0, 5][i % 3] };
}

export function createCar(slot) {
  const g = gridSlot(slot);
  return { s: g.s, x: g.x, h: 0, vy: 0, v: 0, meter: 0.35, pad: 0, stun: 0, fall: 0, side: 0, slick: 0, t: 0 };
}

// Did the car pass track position `at` while moving from a to b?
const crossed = (track, a, b, at) => wrap(track, at - a) < b - a;

// Returns a list of events ('pad', 'jump', 'land', 'hit', 'rail') for sounds.
export function stepCar(track, c, input, others = []) {
  const ev = [];
  c.t++; // race clock for moving hazards
  c.slick = Math.max(0, c.slick - TICK);

  // Off the track: tumble, then be put back in the middle where we left it.
  if (c.fall > 0) {
    c.fall = Math.max(0, c.fall - TICK);
    c.x += c.side * 8 * TICK;
    c.vy -= 16 * TICK;
    c.h = Math.max(-14, c.h + c.vy * TICK);
    if (c.fall === 0) {
      // Dropped into a jump's gap: come back on the landing side.
      const gap = track.jumps.find((j) => wrap(track, c.s - j.gap[0]) <= j.gap[1] - j.gap[0] + 1);
      if (gap) c.s += wrap(track, gap.gap[1] - c.s) + 4;
      Object.assign(c, { x: 0, h: 0, vy: 0, v: 0, side: 0, stun: 1.5 });
      ev.push('reset');
    }
    return ev;
  }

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

  if (c.v < target) c.v = Math.min(target, c.v + (boosting ? ACCEL * 4 : ACCEL) * TICK);
  else c.v = Math.max(target, c.v - ((input & BRAKE) ? 40 : 14) * TICK);

  const dir = (input & RIGHT ? 1 : 0) - (input & LEFT ? 1 : 0);
  const grip = Math.max(0.55, Math.min(1, c.v / 12)); // can still slide when stopped
  c.x += dir * STEER * grip * (air ? 0.4 : 1) * (c.slick > 0 ? 0.15 : 1) * TICK;
  if (c.slick > 0 && !air) c.x += Math.sin(c.slick * 9) * 7 * TICK; // skidding
  const curve = curveAt(track, c.s);
  if (!air) c.x -= curve * c.v * c.v * 0.2 * TICK; // pushed to the outside

  if (Math.abs(c.x) > EDGE) {
    const side = Math.sign(c.x);
    if (side === openAt(track, c.s) && c.v > FLY_OFF_SPEED) {
      Object.assign(c, { fall: FALL_TIME, side, vy: 6, h: Math.max(c.h, 0.01), pad: 0 });
      ev.push('fall');
      return ev;
    }
    c.x = side * EDGE;
    if (c.v > 40) { c.v -= 18 * TICK; ev.push('rail'); }
  }

  const from = c.s;
  c.s += c.v * TICK;

  // Solid hazards stop us until we steer round; oil makes us skid.
  if (c.h < 1.2) {
    for (const o of track.hazards) {
      const gap = wrap(track, o.s - from);
      if (gap >= REACH + c.v * TICK) continue;
      const { half, solid, gate } = HAZARDS[o.type];
      const at = hazardX(o, c.t);
      const dx = c.x - at;
      // A gate blocks everything except its opening; other hazards block only themselves.
      if (gate ? Math.abs(dx) < half - CAR_WIDTH / 2 : Math.abs(dx) >= half) continue;
      if (!solid) {
        if (c.slick === 0 && c.v > 8) { c.slick = 1.2; c.v *= 0.8; ev.push('skid'); }
      } else if (gap > REACH - 0.6) {
        if (c.v > 10) ev.push('hit');
        c.s = from + Math.max(0, gap - REACH);
        c.v = 0;
        c.pad = 0;
      } else {
        // clipped its side: pushed into the gate's opening, or off the hazard
        c.x = gate ? at + Math.sign(dx) * (half - CAR_WIDTH / 2 - 0.05) : at + (Math.sign(dx) || 1) * half;
      }
    }
  }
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
    if (track.jumps.some((j) => crossed(track, from, moved, j.s))) {
      c.vy = 10 + c.v * 0.1; c.h = 0.01; ev.push('jump');
    } else if (track.ramps.some((r) => crossed(track, from, moved, r.s))) {
      c.vy = 4 + c.v * 0.1; c.h = 0.01; ev.push('jump');
    } else if (inGap(track, c.s)) {
      // Nothing under the wheels.
      Object.assign(c, { fall: FALL_TIME, side: 0, vy: -2, h: Math.max(c.h, 0.01), pad: 0 });
      ev.push('fall');
      return ev;
    }
    for (const p of track.pads) {
      if (crossed(track, from, moved, p.s) && Math.abs(c.x - p.x) < 2.6) {
        c.pad = 1.1; c.meter = Math.min(1, c.meter + 0.2); ev.push('pad');
      }
    }
  }

  // Car-to-car contact: this car is pushed aside; the one behind loses speed.
  for (const o of c.stun > 0 ? [] : others) {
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
