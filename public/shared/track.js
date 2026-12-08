// Track geometry, shared by server (curvature, features) and client (3D mesh).
// Pure math, no libraries. A car lives in track coordinates: s (distance along
// the track), x (sideways, + is right) and h (height above the surface).

export const HALF_WIDTH = 9;
const SPREAD = 4.2, RISE = 2; // how much the layouts below are enlarged

// Hazards: half = how close sideways counts as touching ('gate': half-width
// of its opening, and everything outside the opening is solid).
export const HAZARDS = {
  cone: { half: 1.9, solid: true },
  barrier: { half: 3.1, solid: true },
  slider: { half: 2.4, solid: true, swing: 5.5, rate: 0.025 },
  gate: { half: 3.4, solid: true, gate: true, swing: 4.5, rate: 0.018 },
  oil: { half: 2.8, solid: false },
};
// Sideways position of a hazard (a gate's opening) after t ticks of the race.
export const hazardX = (o, t) => {
  const h = HAZARDS[o.type];
  return h.swing ? Math.sin(t * h.rate + o.s) * h.swing : o.x;
};

// Jumps: a kicker, then a gap in the road the car must fly over. Too slow
// (braking) and it drops into the gap and is put back after it.
export const JUMP = { gapFrom: 3, gap: 44, span: 100 };

// Each track: control points [x, height, z], the points that carry a loop and
// tunnels [where, length in metres]. Features are fractions of the way round;
// a 'chicane' becomes two barriers on alternate sides.
const DEFS = [
  {
    id: 'garage', name: 'Garage Grand Prix', blurb: 'Two loops, a service tunnel, hill sweepers', theme: 'garage',
    points: [
      [0, 4, 0], [0, 4, 90], [0, 4, 180], [30, 8, 240], [95, 16, 255], [150, 12, 220],
      [160, 6, 150], [125, 4, 95], [150, 4, 30], [215, 10, 10], [260, 18, -50],
      [235, 12, -125], [160, 4, -145], [90, 4, -140], [30, 4, -100],
    ],
    loops: [{ cp: 1, r: 15 }, { cp: 12, r: 13 }],
    tunnels: [[0.44, 110]],
    pads: [[0.04, 0], [0.22, -3.5], [0.42, 3.5], [0.6, 0], [0.74, 0]],
    jumps: [0.1, 0.36, 0.64, 0.86],
    ramps: [0.3, 0.5, 0.68],
    hazards: [[0.08, 'gate'], [0.12, 'cone', -2], [0.16, 'chicane', 1], [0.21, 'oil', 0], [0.26, 'slider'], [0.31, 'barrier', 5], [0.35, 'gate'], [0.4, 'oil', 3],
      [0.47, 'cone', 0], [0.52, 'slider'], [0.56, 'chicane', -1], [0.62, 'barrier', -4.5], [0.66, 'oil', -3], [0.72, 'gate'], [0.78, 'slider'], [0.83, 'chicane', 1], [0.88, 'cone', -5], [0.93, 'gate']],
  },
  {
    id: 'crossover', name: 'Crossover Eight', blurb: 'A figure eight under a high bridge', theme: 'bedroom', spread: 5,
    points: [
      [0, 4, -60], [0, 4, 0], [0, 4, 60], [30, 6, 125], [95, 10, 135], [135, 14, 90], [120, 20, 25],
      [60, 25, -35], [0, 27, -55], [-60, 23, -65], [-125, 14, -85], [-140, 8, -145], [-90, 4, -175], [-25, 4, -135],
    ],
    loops: [{ cp: 1, r: 13 }],
    tunnels: [[0.2, 90]],
    pads: [[0.03, 0], [0.3, 3.5], [0.52, 0], [0.7, -3.5], [0.93, 0]],
    jumps: [0.12, 0.4, 0.66, 0.88],
    ramps: [0.24, 0.44, 0.82],
    hazards: [[0.09, 'cone', -4], [0.13, 'chicane', 1], [0.18, 'oil', -2], [0.26, 'slider'], [0.31, 'gate'], [0.36, 'barrier', -5], [0.41, 'oil', 3], [0.47, 'chicane', -1],
      [0.53, 'slider'], [0.58, 'gate'], [0.63, 'cone', 5], [0.68, 'barrier', 0], [0.74, 'oil', -4], [0.79, 'gate'], [0.85, 'slider'], [0.9, 'chicane', 1]],
  },
  {
    id: 'frenzy', name: 'Loop Frenzy', blurb: 'Three loops, a neon tube and big air', theme: 'arcade',
    points: [
      [0, 4, -120], [0, 4, -45], [0, 4, 45], [0, 4, 120], [35, 8, 185], [110, 16, 200], [180, 10, 165],
      [200, 6, 80], [200, 6, 0], [200, 6, -80], [180, 12, -165], [110, 24, -195], [40, 10, -180],
    ],
    loops: [{ cp: 1, r: 14 }, { cp: 2, r: 11 }, { cp: 8, r: 16 }],
    tunnels: [[0.78, 100]],
    pads: [[0.02, 0], [0.36, -3.5], [0.5, 0], [0.76, 3.5]],
    jumps: [0.2, 0.47, 0.62, 0.92],
    ramps: [0.4, 0.73, 0.88],
    hazards: [[0.12, 'cone', 3], [0.28, 'gate'], [0.33, 'slider'], [0.38, 'chicane', -1], [0.44, 'oil', 2], [0.5, 'barrier', 5], [0.55, 'gate'],
      [0.66, 'slider'], [0.7, 'cone', -3], [0.76, 'oil', -2], [0.8, 'chicane', 1], [0.85, 'gate'], [0.9, 'slider'], [0.95, 'cone', 4]],
  },
  {
    id: 'doomsday', name: 'Doomsday Citadel', blurb: 'Through the iron mask, past the fallen heroes', theme: 'doom',
    points: [
      [0, 6, -90], [0, 6, 0], [0, 6, 90], [10, 10, 170], [70, 22, 215], [145, 30, 195], [160, 20, 120],
      [105, 10, 70], [120, 8, -5], [200, 14, -20], [265, 26, 25], [320, 18, -30], [305, 8, -120],
      [230, 6, -150], [150, 18, -190], [60, 30, -200], [10, 14, -165],
    ],
    loops: [{ cp: 1, r: 18 }, { cp: 13, r: 15 }],
    tunnels: [[0.24, 120], [0.62, 100]],
    pads: [[0.03, 0], [0.2, -4], [0.38, 4], [0.55, 0], [0.72, -4], [0.9, 0]],
    jumps: [0.08, 0.3, 0.46, 0.7, 0.92],
    ramps: [0.16, 0.33, 0.5, 0.67, 0.86],
    hazards: [[0.09, 'oil', 3], [0.13, 'gate'], [0.19, 'chicane', 1], [0.29, 'slider'], [0.34, 'barrier', -5], [0.39, 'gate'], [0.43, 'oil', -2], [0.47, 'slider'],
      [0.52, 'chicane', -1], [0.57, 'gate'], [0.7, 'barrier', 5], [0.74, 'slider'], [0.78, 'oil', 4], [0.82, 'gate'], [0.87, 'chicane', 1], [0.91, 'cone', 0], [0.95, 'slider']],
  },
  {
    id: 'canyon', name: 'Sky Canyon', blurb: 'Desert mesas and two rock tunnels', theme: 'canyon',
    points: [
      [0, 4, -100], [0, 4, 0], [0, 4, 100], [40, 8, 180], [120, 14, 210], [200, 10, 180], [240, 6, 110],
      [220, 6, 30], [260, 12, -40], [330, 20, -60], [360, 14, -140], [300, 6, -200], [200, 6, -190],
      [130, 16, -150], [60, 10, -170],
    ],
    loops: [{ cp: 1, r: 16 }],
    tunnels: [[0.3, 120], [0.72, 90]],
    pads: [[0.04, 0], [0.2, 4], [0.4, -4], [0.6, 0], [0.8, 4]],
    jumps: [0.08, 0.34, 0.56, 0.76, 0.94],
    ramps: [0.25, 0.45, 0.65, 0.88],
    hazards: [[0.1, 'barrier', -4], [0.14, 'gate'], [0.18, 'oil', 3], [0.23, 'chicane', 1], [0.36, 'slider'], [0.41, 'cone', 2], [0.47, 'gate'], [0.52, 'chicane', -1],
      [0.57, 'oil', -3], [0.62, 'slider'], [0.67, 'barrier', 5], [0.78, 'gate'], [0.83, 'chicane', 1], [0.9, 'slider'], [0.95, 'cone', -3]],
  },
  {
    id: 'frost', name: 'Frost Peak', blurb: 'Ice patches and a glacier cave', theme: 'frost',
    points: [
      [0, 4, -80], [0, 4, 20], [20, 8, 110], [90, 16, 150], [170, 22, 130], [200, 14, 60], [160, 6, 0],
      [200, 6, -70], [270, 12, -90], [300, 20, -20], [350, 12, 40], [390, 6, -40], [350, 4, -140],
      [250, 8, -190], [150, 16, -200], [60, 8, -160],
    ],
    loops: [{ cp: 1, r: 14 }],
    tunnels: [[0.5, 120]],
    pads: [[0.05, 0], [0.25, -4], [0.45, 4], [0.65, 0], [0.85, -4]],
    jumps: [0.08, 0.32, 0.54, 0.72, 0.9],
    ramps: [0.2, 0.4, 0.6, 0.8],
    hazards: [[0.1, 'oil', 0], [0.14, 'gate'], [0.18, 'chicane', -1], [0.23, 'oil', 4], [0.28, 'slider'], [0.33, 'barrier', 4], [0.38, 'oil', -3], [0.43, 'gate'],
      [0.56, 'chicane', 1], [0.61, 'oil', 2], [0.66, 'slider'], [0.7, 'cone', -4], [0.75, 'gate'], [0.8, 'oil', -2], [0.86, 'chicane', -1], [0.92, 'slider']],
  },
];

// Bends this tight have no outer rail: too fast and you fly off.
export const SHARP = 0.0052;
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

  // Tunnels: kept clear of loops. Inside one there is no drop-off.
  const tunnels = (def.tunnels || []).map(([f, sz]) => {
    const size = sz * 2;
    let a = f * length;
    for (const [la, lb] of loops) if (a + size > la - 30 && a < lb + 30) a = lb + 30;
    return [a, a + size];
  });
  for (const a of samples) a.tunnel = tunnels.some(([x, y]) => a.s >= x && a.s <= y);
  // Keep features out of loops and their run-ups; hazards also out of open bends.
  const clear = (f) => {
    let d = f * length;
    for (const [a, b] of loops) if (d > a - 40 && d < b + 45) d = b + 45;
    return d;
  };
  const bendNear = (d, back = 34, ahead = 34) => samples.some((a) => a.s > d - back && a.s < d + ahead && Math.abs(a.curve) > SHARP);
  // Jumps need a straight run with no tunnel, loop or bend.
  const jumps = [];
  for (const f of def.jumps || []) {
    let d = clear(f);
    const bad = (x) => bendNear(x, 20, JUMP.span + 10) || x + JUMP.span > length - 30 ||
      tunnels.some(([a, b]) => x + JUMP.span > a - 20 && x < b + 20) ||
      loops.some(([a, b]) => x + JUMP.span > a - 40 && x < b + 45) ||
      jumps.some((j) => Math.abs(j.s - x) < JUMP.span + 120);
    for (let i = 0; i < 300 && bad(d); i++) d = clear((d + 8) / length);
    if (!bad(d)) jumps.push({ s: d, gap: [d + JUMP.gapFrom, d + JUMP.gapFrom + JUMP.gap] });
  }
  jumps.sort((a, b) => a.s - b.s);
  // Nothing else goes on a jump's run-up, gap or landing.
  const nearJump = (d) => jumps.some((j) => d > j.s - 45 && d < j.s + JUMP.span + 15);
  const free = (f) => {
    let d = clear(f);
    for (let i = 0; i < 80 && nearJump(d); i++) d = clear((d + 10) / length);
    return d;
  };
  const open = (f) => {
    let d = free(f);
    for (let i = 0; i < 120 && (bendNear(d) || nearJump(d)); i++) d = clear((d + 5) / length);
    return d;
  };
  // Never two hazards close together; drop any that no longer fit.
  const spaced = (list) => {
    const out = [];
    for (const o of list.sort((a, b) => a.s - b.s)) {
      const min = out.length ? out[out.length - 1].s + (out[out.length - 1].type === 'chicane' ? 44 : 30) : 60;
      if (o.s < min) o.s = open(min / length);
      if (o.s < length - 40 && (!out.length || o.s > out[out.length - 1].s + 20)) out.push(o);
    }
    return out;
  };
  const chicanes = (list) => list.flatMap((o) => (o.type !== 'chicane' ? [o] : [
    { s: o.s, type: 'barrier', x: 4.6 * o.x },
    { s: o.s + 13, type: 'barrier', x: -4.6 * o.x },
  ]));
  samples.forEach((a) => {
    a.open = a.tunnel ? 0 : openSide(a.curve);
    a.gap = jumps.some((j) => a.s >= j.gap[0] && a.s <= j.gap[1]);
  });
  // Twice the track, so a second set of hazards between the listed ones.
  const listed = def.hazards;
  const extra = listed.map(([f], i) => { const [, type, x] = listed[(i + 3) % listed.length]; return [(f + 0.026) % 1, type, x]; });
  return {
    id: def.id, name: def.name, blurb: def.blurb, theme: def.theme, samples, length, loops,
    pads: def.pads.map(([f, x]) => ({ s: free(f), x })),
    ramps: def.ramps.map((f) => ({ s: free(f) })),
    hazards: chicanes(spaced([...listed, ...extra].map(([f, type, x = 0]) => ({ s: open(f), type, x })))),
    tunnels, jumps,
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

export function openAt(track, s) { return track.samples[indexAt(track, wrap(track, s))].open; }
export function inTunnel(track, s) { const w = wrap(track, s); return track.tunnels.some(([a, b]) => w >= a && w <= b); }
export function curveAt(track, s) { return track.samples[indexAt(track, wrap(track, s))].curve; }
export function inGap(track, s) { const w = wrap(track, s); return track.jumps.some((j) => w >= j.gap[0] && w <= j.gap[1]); }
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
