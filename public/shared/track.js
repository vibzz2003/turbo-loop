// Track geometry, shared by server (curvature, features) and client (3D mesh).
// Pure math, no libraries. A car lives in track coordinates: s (distance along
// the track), x (sideways, + is right) and h (height above the surface).

export const HALF_WIDTH = 7;

const CONTROL = [
  [0, 4, 0], [0, 4, 90], [0, 4, 180], [30, 8, 240], [95, 16, 255], [150, 12, 220],
  [160, 6, 150], [125, 4, 95], [150, 4, 30], [215, 10, 10], [260, 18, -50],
  [235, 12, -125], [160, 4, -145], [90, 4, -140], [30, 4, -100],
];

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
function basePath(step) {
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

const LOOPS = [{ at: 0.075, r: 15 }, { at: 0.79, r: 13 }]; // fraction of base path
const SHIFT = HALF_WIDTH + 1.5; // sideways offset so a loop doesn't hit itself
const EASE = 35;

function build() {
  const STEP = 1.5;
  const base = basePath(STEP);
  const n = base.length;
  const flatRight = (i) => {
    const t = sub(base[(i + 1) % n], base[(i + n - 1) % n]);
    return norm(cross(norm(t), [0, 1, 0]));
  };
  const pts = [];
  const loopRanges = [];
  const loopAt = LOOPS.map((l) => Math.round(l.at * n));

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
  return { samples, length, loops };
}

export const TRACK = build();
const L = TRACK.length;

export const wrap = (s) => ((s % L) + L) % L;

function indexAt(s) {
  const a = TRACK.samples;
  let lo = 0, hi = a.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (a[mid].s <= s) lo = mid; else hi = mid - 1;
  }
  return lo;
}

export function curveAt(s) { return TRACK.samples[indexAt(wrap(s))].curve; }
export function inLoop(s) { const w = wrap(s); return TRACK.loops.some(([a, b]) => w >= a && w <= b); }

// Position and orientation at distance s.
export function frameAt(s) {
  const w = wrap(s);
  const a = TRACK.samples;
  const i = indexAt(w);
  const A = a[i], B = a[(i + 1) % a.length];
  const span = (i + 1 < a.length ? B.s : L) - A.s;
  const k = span > 0 ? (w - A.s) / span : 0;
  const mix = (u, v) => [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k, u[2] + (v[2] - u[2]) * k];
  return { p: mix(A.p, B.p), t: norm(mix(A.t, B.t)), r: norm(mix(A.r, B.r)), u: norm(mix(A.u, B.u)) };
}

// Features are placed relative to the loops so they never sit inside one.
const [loop1, loop2] = TRACK.loops;
const between = (k) => loop1[1] + (loop2[0] - loop1[1]) * k;

export const PADS = [
  { s: loop1[0] - 30, x: 0 }, { s: between(0.18), x: -3.5 }, { s: between(0.45), x: 3.5 },
  { s: between(0.72), x: 0 }, { s: loop2[0] - 30, x: 0 },
];
export const RAMPS = [{ s: between(0.3) }, { s: between(0.6) }, { s: between(0.9) }];
export const OBSTACLES = [
  { s: loop1[1] + 55, x: 3 }, { s: between(0.12), x: -1 }, { s: between(0.24), x: 4 },
  { s: between(0.39), x: -4 }, { s: between(0.52), x: 0 }, { s: between(0.66), x: -3.5 },
  { s: between(0.67), x: 4 }, { s: between(0.82), x: 1 },
];
