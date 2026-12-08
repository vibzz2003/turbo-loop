// Track geometry, shared by server (curvature, features) and client (3D mesh).
// Pure math, no libraries. A car lives in track coordinates: s (distance along
// the track), x (sideways, + is right) and h (height above the surface).

export const HALF_WIDTH = 9;
const SPREAD = 1.7, RISE = 1.3; // how much the layouts below are enlarged

// Hazards: half = how close sideways counts as touching. 'slider' moves.
export const HAZARDS = {
  cone: { half: 1.9, solid: true },
  barrier: { half: 3.1, solid: true },
  slider: { half: 2.4, solid: true, swing: 5.5 },
  oil: { half: 2.8, solid: false },
};
// Sideways position of a hazard after t ticks of the race.
export const hazardX = (o, t) => (o.type === 'slider' ? Math.sin(t * 0.025 + o.s) * HAZARDS.slider.swing : o.x);

// Each track: control points [x, height, z] and the points that carry a loop.
// Features are given as fractions of the way round.
const DEFS = [
  {
    id: 'garage', name: 'Garage Grand Prix', blurb: 'Two big loops and hill sweepers', theme: 'garage',
    points: [
      [0, 4, 0], [0, 4, 90], [0, 4, 180], [30, 8, 240], [95, 16, 255], [150, 12, 220],
      [160, 6, 150], [125, 4, 95], [150, 4, 30], [215, 10, 10], [260, 18, -50],
      [235, 12, -125], [160, 4, -145], [90, 4, -140], [30, 4, -100],
    ],
    loops: [{ cp: 1, r: 15 }, { cp: 12, r: 13 }],
    pads: [[0.04, 0], [0.22, -3.5], [0.42, 3.5], [0.6, 0], [0.74, 0]],
    ramps: [0.3, 0.5, 0.68],
    hazards: [[0.1, 'barrier', 4], [0.15, 'cone', -2], [0.2, 'oil', 0], [0.26, 'slider', 0], [0.33, 'cone', 5], [0.37, 'barrier', -4.5], [0.45, 'oil', 3], [0.52, 'slider', 0], [0.57, 'cone', 0], [0.64, 'barrier', 5], [0.7, 'oil', -3], [0.78, 'slider', 0], [0.86, 'cone', -5], [0.91, 'barrier', 0], [0.96, 'cone', 3]],
  },
  {
    id: 'crossover', name: 'Crossover Eight', blurb: 'A figure eight with a high bridge', theme: 'bedroom', spread: 2.1,
    points: [
      [0, 4, -60], [0, 4, 0], [0, 4, 60], [30, 6, 125], [95, 10, 135], [135, 14, 90], [120, 20, 25],
      [60, 25, -35], [0, 27, -55], [-60, 23, -65], [-125, 14, -85], [-140, 8, -145], [-90, 4, -175], [-25, 4, -135],
    ],
    loops: [{ cp: 1, r: 13 }],
    pads: [[0.03, 0], [0.3, 3.5], [0.52, 0], [0.7, -3.5], [0.93, 0]],
    ramps: [0.24, 0.44, 0.82],
    hazards: [[0.09, 'cone', -4], [0.14, 'barrier', 4], [0.2, 'oil', -2], [0.28, 'slider', 0], [0.34, 'cone', 1], [0.4, 'barrier', -5], [0.47, 'oil', 3], [0.57, 'slider', 0], [0.63, 'cone', 5], [0.7, 'barrier', 0], [0.77, 'oil', -4], [0.85, 'slider', 0], [0.9, 'cone', -1]],
  },
  {
    id: 'frenzy', name: 'Loop Frenzy', blurb: 'Three loops and big air', theme: 'arcade',
    points: [
      [0, 4, -120], [0, 4, -45], [0, 4, 45], [0, 4, 120], [35, 8, 185], [110, 16, 200], [180, 10, 165],
      [200, 6, 80], [200, 6, 0], [200, 6, -80], [180, 12, -165], [110, 24, -195], [40, 10, -180],
    ],
    loops: [{ cp: 1, r: 14 }, { cp: 2, r: 11 }, { cp: 8, r: 16 }],
    pads: [[0.02, 0], [0.36, -3.5], [0.5, 0], [0.76, 3.5]],
    ramps: [0.4, 0.73, 0.88],
    hazards: [[0.12, 'cone', 3], [0.3, 'slider', 0], [0.36, 'barrier', -5], [0.44, 'oil', 2], [0.5, 'barrier', 5], [0.57, 'slider', 0], [0.7, 'cone', -3], [0.76, 'oil', -2], [0.82, 'barrier', 0], [0.89, 'slider', 0], [0.95, 'cone', 4]],
  },
  {
    id: 'doomsday', name: 'Doomsday Citadel', blurb: 'The longest run, through a falling world', theme: 'doom',
    points: [
      [0, 6, -90], [0, 6, 0], [0, 6, 90], [10, 10, 170], [70, 22, 215], [145, 30, 195], [160, 20, 120],
      [105, 10, 70], [120, 8, -5], [200, 14, -20], [265, 26, 25], [320, 18, -30], [305, 8, -120],
      [230, 6, -150], [150, 18, -190], [60, 30, -200], [10, 14, -165],
    ],
    loops: [{ cp: 1, r: 18 }, { cp: 13, r: 15 }],
    pads: [[0.03, 0], [0.2, -4], [0.38, 4], [0.55, 0], [0.72, -4], [0.9, 0]],
    ramps: [0.16, 0.33, 0.5, 0.67, 0.86],
    hazards: [[0.09, 'oil', 3], [0.13, 'slider', 0], [0.19, 'barrier', 5], [0.24, 'cone', -3], [0.29, 'slider', 0], [0.36, 'barrier', -5], [0.42, 'oil', -2], [0.47, 'slider', 0], [0.53, 'barrier', 0], [0.6, 'slider', 0], [0.65, 'oil', 4], [0.7, 'barrier', 5], [0.76, 'slider', 0], [0.81, 'cone', 0], [0.84, 'barrier', -4], [0.93, 'slider', 0]],
  },
];

// Bends this tight have no outer rail: too fast and you fly off.
export const SHARP = 0.0095;
// Which side (-1 or 1) is open at this point, or 0 where both rails stand.
export const openSide = (curve) => (Math.abs(curve) > SHARP ? -Math.sign(curve) : 0);

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => add(a, b, -1);
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smooth = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

function catmull(p0, p1, p2, p3, t) {
  return [0, 1, 2].map((i) => 0.5 * (2 * p1[i] + (p2[i] - p0[i]) * t +
    (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t * t +
    (3 * p1[i] - p0[i] - 3 * p2[i] + p3[i]) * t * t * t));
}

// Evenly spaced points on the closed base spline.
function basePath(CONTROL, step) {
  const n = CONTROL.length;
  const dense = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 100; j++) {
      dense.push(catmull(CONTROL[(i + n - 1) % n], CONTROL[i], CONTROL[(i + 1) % n], CONTROL[(i + 2) % n], j / 100));
    }
  }
  dense.push(dense[0]);
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + len(sub(dense[i], dense[i - 1])));
  const total = cum[cum.length - 1];
  const count = Math.round(total / step);
  const out = [];
  for (let i = 0, k = 0; i < count; i++) {
    const d = (i * total) / count;
    while (cum[k + 1] < d) k++;
    const t = (d - cum[k]) / (cum[k + 1] - cum[k]);
    out.push(add(dense[k], sub(dense[k + 1], dense[k]), t));
  }
  return out;
}

const SHIFT = HALF_WIDTH + 1.5; // sideways offset so a loop doesn't hit itself
const EASE = 35;

function build(def) {
  const points = def.points.map(([x, y, z]) => [x * (def.spread || SPREAD), y * RISE, z * (def.spread || SPREAD)]);
  const STEP = 1.5;
  const LOOPS = def.loops;
  const base = basePath(points, STEP);
  const n = base.length;
  const flatRight = (i) => {
    const t = sub(base[(i + 1) % n], base[(i + n - 1) % n]);
    return norm(cross(norm(t), [0, 1, 0]));
  };
  const pts = [];
  const loopRanges = [];
  const loopAt = LOOPS.map(({ cp }) => {
    const dist = (i) => len(sub(base[i], points[cp]));
    return base.reduce((best, _, i) => (dist(i) < dist(best) ? i : best), 0);
  });

  for (let i = 0; i < n; i++) {
    let off = 0;
    loopAt.forEach((li) => {
      const d = (i - li) * STEP;
      if (d <= 0 && d > -EASE) off = -SHIFT * smooth(1 + d / EASE);
      if (d > 0 && d < EASE) off = SHIFT * smooth(1 - d / EASE);
    });
    pts.push({ p: add(base[i], flatRight(i), off), up: null });

    const k = loopAt.indexOf(i);
    if (k >= 0) {
      const { r } = LOOPS[k];
      const f = norm(sub(base[(i + 1) % n], base[(i + n - 1) % n]));
      const right = flatRight(i);
      const up = norm(cross(right, f));
      const count = Math.round((2 * Math.PI * r) / STEP);
      const first = pts.length - 1;
      pts[first] = { p: add(base[i], right, -SHIFT), up };
      for (let j = 1; j <= count; j++) {
        const th = (j / count) * 2 * Math.PI;
        let p = add(base[i], f, r * Math.sin(th));
        p = add(p, up, r * (1 - Math.cos(th)));
        p = add(p, right, -SHIFT + 2 * SHIFT * smooth(j / count));
        pts.push({ p, up: norm(add(add([0, 0, 0], up, Math.cos(th)), f, -Math.sin(th))) });
      }
      loopRanges.push([first, pts.length - 1]);
    }
  }

  const m = pts.length;
  const s = [0];
  for (let i = 1; i < m; i++) s.push(s[i - 1] + len(sub(pts[i].p, pts[i - 1].p)));
  const length = s[m - 1] + len(sub(pts[0].p, pts[m - 1].p));

  const samples = pts.map((pt, i) => {
    const t = norm(sub(pts[(i + 1) % m].p, pts[(i + m - 1) % m].p));
    const right = norm(cross(t, pt.up || [0, 1, 0]));
    return { s: s[i], p: pt.p, t, r: right, u: norm(cross(right, t)), loop: false, curve: 0 };
  });
  for (const [a, b] of loopRanges) for (let i = a; i <= b; i++) samples[i].loop = true;

  // Signed horizontal curvature (+ turns right), averaged so it's gentle to drive.
  const raw = samples.map((a, i) => {
    const b = samples[(i + 1) % m];
    if (a.loop || b.loop) return 0;
    const ds = len(sub(b.p, a.p)) || 1;
    return ((b.t[0] - a.t[0]) * a.r[0] + (b.t[2] - a.t[2]) * a.r[2]) / ds;
  });
  samples.forEach((a, i) => {
    let sum = 0;
    for (let j = -6; j <= 6; j++) sum += raw[(i + j + m) % m];
    a.curve = a.loop ? 0 : sum / 13;
  });

  const loops = loopRanges.map(([a, b]) => [samples[a].s, samples[b].s]);
  // Keep features out of loops and their run-ups; hazards also out of open bends.
  const clear = (f) => {
    let d = f * length;
    for (const [a, b] of loops) if (d > a - 40 && d < b + 45) d = b + 45;
    return d;
  };
  const bendNear = (d) => samples.some((a) => Math.abs(a.s - d) < 28 && Math.abs(a.curve) > SHARP);
  const open = (f) => {
    let d = clear(f);
    for (let i = 0; i < 80 && bendNear(d); i++) d = clear((d + 5) / length);
    return d;
  };
  // Never two hazards close together; drop any that no longer fit.
  const spaced = (list) => {
    const out = [];
    for (const o of list.sort((a, b) => a.s - b.s)) {
      const min = out.length ? out[out.length - 1].s + 28 : 60;
      if (o.s < min) o.s = open(min / length);
      if (o.s < length - 40 && (!out.length || o.s > out[out.length - 1].s + 20)) out.push(o);
    }
    return out;
  };
  return {
    id: def.id, name: def.name, blurb: def.blurb, theme: def.theme, samples, length, loops,
    pads: def.pads.map(([f, x]) => ({ s: clear(f), x })),
    ramps: def.ramps.map((f) => ({ s: clear(f) })),
    hazards: spaced(def.hazards.map(([f, type, x]) => ({ s: open(f), type, x }))),
  };
}

export const TRACKS = DEFS.map(build);
export const getTrack = (id) => TRACKS.find((t) => t.id === id) || TRACKS[0];

export const wrap = (track, s) => ((s % track.length) + track.length) % track.length;

function indexAt(track, s) {
  const a = track.samples;
  let lo = 0, hi = a.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (a[mid].s <= s) lo = mid; else hi = mid - 1;
  }
  return lo;
}

export function curveAt(track, s) { return track.samples[indexAt(track, wrap(track, s))].curve; }
export function inLoop(track, s) { const w = wrap(track, s); return track.loops.some(([a, b]) => w >= a && w <= b); }

// Position and orientation at distance s.
export function frameAt(track, s) {
  const w = wrap(track, s);
  const a = track.samples;
  const i = indexAt(track, w);
  const A = a[i], B = a[(i + 1) % a.length];
  const span = (i + 1 < a.length ? B.s : track.length) - A.s;
  const k = span > 0 ? (w - A.s) / span : 0;
  const mix = (u, v) => [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k, u[2] + (v[2] - u[2]) * k];
  return { p: mix(A.p, B.p), t: norm(mix(A.t, B.t)), r: norm(mix(A.r, B.r)), u: norm(mix(A.u, B.u)) };
}
