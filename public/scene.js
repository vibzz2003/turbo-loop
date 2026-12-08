// The toy set: glossy orange track inside a large themed room. Scenery uses
// instancing and cheap materials so it stays smooth on phones.
import * as THREE from 'three';
import { HALF_WIDTH, frameAt } from './shared/track.js';
import { applyEnvironment } from './cars.js';

export const PLAYER_COLORS = ['#ff4b55', '#4d8dff', '#3fe070', '#ffd400', '#c07bff', '#2fe6f5'];

const THEMES = {
  garage: { sky: '#0c1334', floor: ['#3a3f52', '#2f3446'], wall: '#1b2450', hemi: ['#9db4ff', '#3a2a22'], glow: ['#2f8cff', '#ff7a1a'] },
  bedroom: { sky: '#34275a', floor: ['#8a5a33', '#7a4d2b'], wall: '#4a3a78', hemi: ['#ffe2c4', '#4a3050'], glow: ['#ffcf6b', '#ff6fae'] },
  arcade: { sky: '#12061f', floor: ['#17102e', '#120c26'], wall: '#1f0f3d', hemi: ['#c7a6ff', '#1a2050'], glow: ['#00f0ff', '#ff2fd0'] },
};
const TOY = ['#e8202a', '#1565ff', '#18b84a', '#ffd400', '#a33cff', '#00c8d7'];

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const lambert = (color, opts) => new THREE.MeshLambertMaterial({ color, ...opts });
const basic = (color, opts) => new THREE.MeshBasicMaterial({ color, ...opts });
const box = new THREE.BoxGeometry(1, 1, 1);

// Orientation of an object on the track: local +Z forward, +Y away from track.
const basis = new THREE.Matrix4();
export function place(track, obj, s, x, h) {
  const f = frameAt(track, s);
  const t = V(f.t), u = V(f.u), r = V(f.r);
  obj.position.copy(V(f.p)).addScaledVector(r, x).addScaledVector(u, h);
  basis.makeBasis(r.negate(), u, t);
  obj.quaternion.setFromRotationMatrix(basis);
}

function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
    tex.anisotropy = 4;
  }
  return tex;
}

// A strip running the whole track, with a cross-section of [x, height] points.
function ribbon(track, profile, material) {
  const samples = track.samples;
  const n = samples.length;
  const k = profile.length;
  const pos = [], index = [];
  for (let i = 0; i <= n; i++) {
    const a = samples[i % n];
    for (const [x, y] of profile) {
      for (let c = 0; c < 3; c++) pos.push(a.p[c] + a.r[c] * x + a.u[c] * y);
    }
    if (i < n) {
      for (let j = 0; j < k - 1; j++) {
        const v = i * k + j;
        index.push(v, v + k, v + 1, v + 1, v + k, v + k + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

// Many copies of one shape in a single draw call. Each item is
// { p: [x,y,z], s: [x,y,z], ry, color } or { at: (dummy) => {} }.
function instances(parent, geo, material, items) {
  if (!items.length) return;
  const im = new THREE.InstancedMesh(geo, material, items.length);
  const dummy = new THREE.Object3D();
  items.forEach((it, i) => {
    dummy.position.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    if (it.p) dummy.position.set(...it.p);
    if (it.ry) dummy.rotation.y = it.ry;
    it.at?.(dummy);
    if (it.s) dummy.scale.set(...it.s);
    dummy.updateMatrix();
    im.setMatrixAt(i, dummy.matrix);
    if (it.color) im.setColorAt(i, new THREE.Color(it.color));
  });
  parent.add(im);
}

function buildTrack(group, track, theme) {
  const W = HALF_WIDTH;
  const plastic = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0, envMapIntensity: 0.4, side: THREE.DoubleSide });
  const on = (s, x, h, extra) => ({ at: (d) => place(track, d, s, x, h), ...extra });

  group.add(ribbon(track, [[-W, 0], [W, 0]], plastic('#e65300')));
  const rail = plastic('#b83600');
  for (const side of [-1, 1]) {
    group.add(ribbon(track, [[side * W, 0], [side * (W + 0.15), 1], [side * (W + 0.85), 1], [side * (W + 0.7), -0.6], [side * (W - 1), -0.6]], rail));
    group.add(ribbon(track, [[side * 2.3, 0.03], [side * 2.42, 0.03]], basic('#ffb06a', { side: THREE.DoubleSide })));
  }

  // Lit dashes along both rails.
  const dashes = [], joints = [];
  for (let s = 0; s < track.length - 3; s += 5) {
    for (const side of [-1, 1]) dashes.push(on(s, side * (W + 0.5), 1.04, { s: [0.45, 0.1, 2.2] }));
  }
  instances(group, box, basic('#fff2dc'), dashes);
  for (let s = 18; s < track.length; s += 36) joints.push(on(s, 0, -0.35, { s: [W * 2 + 2.2, 0.6, 2.4] }));
  instances(group, box, plastic('#1553d6'), joints);

  // A glowing collar at each end of every loop.
  const collars = [];
  for (const [a, b] of track.loops) {
    for (const s of [a + 4, b - 4]) {
      for (const side of [-1, 1]) collars.push(on(s, side * (W + 0.9), 0.5, { s: [0.5, 2.4, 3] }));
    }
  }
  instances(group, box, basic(theme.glow[0]), collars);

  // Lattice support towers, skipped near loops and where another track is below.
  const legs = [], braces = [];
  for (let s = 10; s < track.length; s += 28) {
    const f = frameAt(track, s);
    if (f.u[1] < 0.9 || f.p[1] < 3) continue;
    if (track.loops.some(([a, b]) => s > a - 40 && s < b + 40)) continue;
    if (track.samples.some((a) => a.p[1] < f.p[1] - 4 && Math.hypot(a.p[0] - f.p[0], a.p[2] - f.p[2]) < W + 5)) continue;
    const height = f.p[1] + 1.4;
    for (const side of [-1, 1]) {
      const x = f.p[0] + f.r[0] * side * (W - 1), z = f.p[2] + f.r[2] * side * (W - 1);
      legs.push({ p: [x, -2 + height / 2 - 0.4, z], s: [0.8, height - 0.4, 0.8] });
    }
    for (let y = 0; y < f.p[1]; y += 4) {
      braces.push({ p: [f.p[0], y - 1, f.p[2]], ry: Math.atan2(f.t[0], f.t[2]), s: [(W - 1) * 2, 0.35, 0.35] });
    }
  }
  instances(group, box, lambert('#2b57a8'), legs);
  instances(group, box, lambert('#2b57a8'), braces);

  // Start line and gate.
  const checks = [];
  for (let i = 0; i < 28; i++) {
    const col = i % 14, row = Math.floor(i / 14);
    checks.push(on(row, -W + 0.5 + col, 0.05, { s: [1, 0.05, 1], color: (col + row) % 2 ? '#111111' : '#ffffff' }));
  }
  instances(group, box, basic('#fff'), checks);
  const gate = new THREE.Group();
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(box, lambert('#1553d6'));
    post.position.set(side * (W + 1.6), 4.5, 0);
    post.scale.set(1, 10, 1);
    gate.add(post);
  }
  const banner = canvasTexture(512, 80, (g) => {
    g.fillStyle = '#0c1334'; g.fillRect(0, 0, 512, 80);
    g.fillStyle = '#ffd400'; g.font = 'italic 900 52px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('TURBO LOOP', 256, 43);
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 + 4, 2.8), basic('#fff', { map: banner, side: THREE.DoubleSide }));
  sign.position.y = 10;
  sign.rotation.y = Math.PI;
  gate.add(sign);
  place(track, gate, 2, 0, 0);
  group.add(gate);

  // Boost pads.
  const chevron = new THREE.Shape();
  chevron.moveTo(-2.2, 0); chevron.lineTo(0, 1.8); chevron.lineTo(2.2, 0);
  chevron.lineTo(2.2, 1); chevron.lineTo(0, 2.8); chevron.lineTo(-2.2, 1);
  const chevrons = track.pads.flatMap((p) => [0, 1, 2].map((i) => on(p.s - 3 + i * 2.6, p.x, 0.08)));
  instances(group, new THREE.ShapeGeometry(chevron).rotateX(Math.PI / 2), basic('#7dfcff', { side: THREE.DoubleSide }), chevrons);

  // Jump ramps.
  const wedge = new THREE.Shape();
  wedge.moveTo(0, 0); wedge.lineTo(6, 0); wedge.lineTo(6, 1.1);
  const wedgeGeo = new THREE.ExtrudeGeometry(wedge, { depth: W * 2 - 0.4, bevelEnabled: false });
  wedgeGeo.rotateY(-Math.PI / 2).translate(W - 0.2, 0, -6);
  instances(group, wedgeGeo, plastic('#ffc400'), track.ramps.map((r) => on(r.s, 0, 0)));

  // Cones.
  const cones = track.cones.map((o) => on(o.s, o.x, 0.9));
  instances(group, new THREE.ConeGeometry(0.9, 1.8, 10), lambert('#ff2d2d'), cones);
  instances(group, new THREE.CylinderGeometry(0.42, 0.56, 0.35, 10), basic('#fff'), cones);
}

function floorTexture(theme, name) {
  return canvasTexture(256, 256, (g) => {
    let seed = 3;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = theme.floor[0]; g.fillRect(0, 0, 256, 256);
    if (name === 'bedroom') {
      for (let y = 0; y < 256; y += 32) {
        g.fillStyle = theme.floor[rnd() > 0.5 ? 0 : 1]; g.fillRect(0, y, 256, 32);
        g.fillStyle = '#5a3718'; g.fillRect(0, y, 256, 1.5); g.fillRect(rnd() * 256, y, 1.5, 32);
        g.strokeStyle = 'rgba(60,30,10,0.25)';
        for (let i = 0; i < 4; i++) { const gy = y + 4 + rnd() * 24; g.beginPath(); g.moveTo(0, gy); g.bezierCurveTo(80, gy + 5, 170, gy - 5, 256, gy); g.stroke(); }
      }
      return;
    }
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    g.strokeStyle = name === 'arcade' ? '#5b2bd6' : 'rgba(0,0,0,0.4)';
    g.lineWidth = name === 'arcade' ? 3 : 2;
    g.strokeRect(0, 0, 256, 256);
  }, [30, 30]);
}

// The room around the track: floor, walls and oversized household things.
function buildRoom(group, track, name, theme) {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const xs = track.samples.map((a) => a.p[0]), zs = track.samples.map((a) => a.p[2]);
  const M = 110;
  const minX = Math.min(...xs) - M, maxX = Math.max(...xs) + M, minZ = Math.min(...zs) - M, maxZ = Math.max(...zs) + M;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, sx = maxX - minX, sz = maxZ - minZ;
  const Y = -2;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), lambert('#fff', { map: floorTexture(theme, name) }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, Y, cz);
  group.add(floor);

  const walls = new THREE.Mesh(box, lambert(theme.wall, { side: THREE.BackSide, emissive: theme.wall, emissiveIntensity: 0.35 }));
  walls.position.set(cx, Y + 59, cz);
  walls.scale.set(sx, 119.8, sz);
  group.add(walls);

  // Wall details: lit windows or neon signs, and a long light strip.
  const windows = [], frames = [], strips = [];
  for (const [axis, at, along, from] of [['x', minX, sz, minZ], ['x', maxX, sz, minZ], ['z', minZ, sx, minX], ['z', maxZ, sx, minX]]) {
    const inward = at === (axis === 'x' ? minX : minZ) ? 1 : -1;
    const spot = (u, y, off) => (axis === 'x' ? [at + inward * off, y, from + u] : [from + u, y, at + inward * off]);
    const ry = axis === 'x' ? Math.PI / 2 : 0;
    for (let u = 40; u < along - 30; u += 85) {
      frames.push({ p: spot(u, 40, 0.5), ry, s: [34, 30, 0.6] });
      windows.push({ p: spot(u, 40, 1), ry, s: [29, 25, 0.4], color: name === 'arcade' ? pick(theme.glow) : name === 'bedroom' ? '#22306e' : '#26406f' });
      frames.push({ p: spot(u, 40, 1.4), ry, s: [1.2, 26, 0.3] });
    }
    strips.push({ p: spot(along / 2, 12, 0.6), ry, s: [along, 1, 0.4], color: theme.glow[0] });
    strips.push({ p: spot(along / 2, 72, 0.6), ry, s: [along, 1.4, 0.4], color: theme.glow[1] });
  }
  instances(group, box, lambert('#d8d2c4'), frames);
  instances(group, box, basic('#fff'), windows);
  instances(group, box, basic('#fff'), strips);

  // Free spots on the floor, well clear of the track.
  const near = track.samples.filter((_, i) => i % 5 === 0);
  const taken = [];
  const spot = (radius) => {
    for (let tries = 0; tries < 200; tries++) {
      const x = minX + 12 + rnd() * (sx - 24), z = minZ + 12 + rnd() * (sz - 24);
      if (near.every((a) => Math.hypot(a.p[0] - x, a.p[2] - z) > radius + 16) &&
          taken.every(([tx, tz, tr]) => Math.hypot(tx - x, tz - z) > radius + tr)) {
        taken.push([x, z, radius]);
        return [x, z];
      }
    }
    return null;
  };
  const scatter = (count, radius, fn) => {
    for (let i = 0; i < count; i++) {
      const at = spot(radius);
      if (at) fn(at[0], at[1], rnd() * Math.PI);
    }
  };

  const tyres = [], cartons = [], tape = [], blocks = [], balls = [], metal = [], lamps = [], neon = [], wood = [], fabric = [], screens = [];

  // Scaffold towers with light tubes.
  scatter(9, 12, (x, z, ry) => {
    const h = 30 + rnd() * 26;
    for (const dx of [-5, 5]) for (const dz of [-5, 5]) metal.push({ p: [x + dx, Y + h / 2, z + dz], s: [0.9, h, 0.9] });
    for (let y = 6; y <= h; y += 8) {
      for (const d of [-5, 5]) {
        metal.push({ p: [x + d, Y + y, z], s: [0.6, 0.6, 10] });
        metal.push({ p: [x, Y + y, z + d], s: [10, 0.6, 0.6] });
      }
    }
    neon.push({ p: [x, Y + h + 1, z], ry, s: [11, 1.2, 1.2], color: pick(theme.glow) });
  });

  // Floor lamps with a bright shade.
  scatter(7, 8, (x, z) => {
    metal.push({ p: [x, Y + 12, z], s: [1, 24, 1] });
    lamps.push({ p: [x, Y + 26, z], s: [11, 7, 11] });
    neon.push({ p: [x, Y + 22.6, z], s: [6, 0.5, 6], color: '#fff1c0' });
  });

  const carton = (x, z, ry) => {
    let y = Y;
    for (let i = 0; i <= Math.floor(rnd() * 3); i++) {
      const w = 12 - i * 2 + rnd() * 5, h = 6 + rnd() * 5;
      cartons.push({ p: [x, y + h / 2, z], ry: ry + i * 0.3, s: [w, h, w * 0.8], color: pick(['#b98a52', '#a97a45', '#c79a64']) });
      tape.push({ p: [x, y + h + 0.05, z], ry: ry + i * 0.3, s: [w * 1.01, 0.12, 1.6] });
      y += h;
    }
  };
  const tyreStack = (x, z) => {
    const n = 2 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) tyres.push({ p: [x + rnd(), Y + 1.8 + i * 3.4, z + rnd()], s: [5.5, 5.5, 5.5] });
  };
  const blockPile = (x, z, ry) => {
    const k = 6 + rnd() * 5;
    blocks.push({ p: [x, Y + k / 2, z], ry, s: [k, k, k], color: pick(TOY) });
    if (rnd() > 0.5) blocks.push({ p: [x, Y + k * 1.35, z], ry: ry + 0.5, s: [k * 0.7, k * 0.7, k * 0.7], color: pick(TOY) });
  };
  const bookStack = (x, z, ry) => {
    let y = Y;
    for (let i = 0; i < 3 + rnd() * 4; i++) {
      const h = 1.6 + rnd() * 1.4;
      blocks.push({ p: [x + rnd() * 2, y + h / 2, z], ry: ry + rnd() * 0.5, s: [14, h, 10], color: pick(['#8e2f3c', '#2f5d8e', '#3d7a4a', '#c7a24a', '#6b4a8e']) });
      y += h;
    }
  };

  if (name === 'garage') {
    scatter(18, 7, tyreStack);
    scatter(28, 9, carton);
    scatter(8, 11, (x, z, ry) => { // red tool chests
      blocks.push({ p: [x, Y + 9, z], ry, s: [16, 18, 9], color: '#b3151f' });
      for (let i = 0; i < 4; i++) metal.push({ p: [x, Y + 3.5 + i * 4, z], ry, s: [16.4, 0.5, 9.4] });
    });
    scatter(10, 5, (x, z) => balls.push({ p: [x, Y + 3, z], s: [6, 6, 6], color: pick(TOY) }));
  } else if (name === 'bedroom') {
    scatter(22, 8, blockPile);
    scatter(16, 9, bookStack);
    scatter(14, 7, (x, z) => { const k = 6 + rnd() * 8; balls.push({ p: [x, Y + k / 2, z], s: [k, k, k], color: pick(TOY) }); });
    scatter(3, 30, (x, z, ry) => { // beds
      wood.push({ p: [x, Y + 4, z], ry, s: [26, 4, 44] });
      fabric.push({ p: [x, Y + 8, z], ry, s: [25, 4, 42], color: pick(['#4d79d8', '#d85a7a', '#5ab08a']) });
      fabric.push({ p: [x - Math.sin(ry) * 16, Y + 11, z - Math.cos(ry) * 16], ry, s: [18, 3, 8], color: '#f4f1ea' });
      wood.push({ p: [x - Math.sin(ry) * 23, Y + 10, z - Math.cos(ry) * 23], ry, s: [28, 20, 2] });
    });
  } else {
    scatter(26, 8, (x, z, ry) => { // arcade cabinets
      const color = pick(['#3b1d78', '#14407a', '#7a1450']);
      blocks.push({ p: [x, Y + 10, z], ry, s: [9, 20, 8], color });
      screens.push({ p: [x + Math.sin(ry) * 4.1, Y + 13, z + Math.cos(ry) * 4.1], ry, s: [7, 6, 0.3], color: pick(theme.glow) });
      neon.push({ p: [x, Y + 20.6, z], ry, s: [9.2, 1.4, 8.2], color: pick(theme.glow) });
    });
    scatter(16, 5, (x, z) => { const h = 14 + rnd() * 30; neon.push({ p: [x, Y + h / 2, z], s: [1.4, h, 1.4], color: pick(theme.glow) }); });
    scatter(10, 7, blockPile);
  }

  instances(group, new THREE.TorusGeometry(0.7, 0.32, 8, 18).rotateX(Math.PI / 2), lambert('#17181c'), tyres);
  instances(group, box, lambert('#fff'), cartons);
  instances(group, box, lambert('#6e4f2c'), tape);
  instances(group, box, lambert('#fff'), blocks);
  instances(group, new THREE.SphereGeometry(0.5, 20, 14), lambert('#fff'), balls);
  instances(group, box, lambert('#59627a'), metal);
  instances(group, new THREE.CylinderGeometry(0.3, 0.5, 1, 16, 1, true), basic('#ffd98a', { side: THREE.DoubleSide }), lamps);
  instances(group, box, basic('#fff'), neon);
  instances(group, box, basic('#fff'), screens);
  instances(group, box, lambert('#7b4d2a'), wood);
  instances(group, box, lambert('#fff'), fabric);
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: window.devicePixelRatio < 2, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  let ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  scene.fog = new THREE.Fog('#000', 140, 520);
  applyEnvironment(renderer, scene, 0.55);
  const camera = new THREE.PerspectiveCamera(65, 1, 0.5, 900);
  const hemi = new THREE.HemisphereLight('#fff', '#000', 1.5);
  const sun = new THREE.DirectionalLight('#fff1dc', 1.3);
  sun.position.set(0.4, 1, 0.3);
  const rim = new THREE.DirectionalLight('#3d7bff', 1.1);
  rim.position.set(-1, 0.3, -0.6);
  scene.add(hemi, sun, rim);

  let track = null;
  let world = null;
  function setTrack(next) {
    if (next === track) return;
    track = next;
    if (world) {
      scene.remove(world);
      world.traverse((o) => {
        if (o.geometry && o.geometry !== box) o.geometry.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
    }
    const theme = THEMES[track.theme];
    scene.background.set(theme.sky);
    scene.fog.color.set(theme.sky);
    hemi.color.set(theme.hemi[0]);
    hemi.groundColor.set(theme.hemi[1]);
    rim.color.set(theme.glow[0]);
    world = new THREE.Group();
    buildTrack(world, track, theme);
    buildRoom(world, track, track.theme, theme);
    scene.add(world);
  }

  const resize = () => {
    renderer.setPixelRatio(ratio);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  // If frames are slow on this device, trade a little sharpness for speed. If
  // that doesn't help (e.g. a screen capped at 30 fps), go back to sharp.
  let slow = 0, frames = 0, before = null, locked = false;
  const tune = (dt) => {
    if (locked) return;
    frames++;
    if (dt > 0.024) slow++;
    if (frames < 120) return;
    if (before !== null && slow > before.slow * 0.6) {
      ratio = before.ratio; locked = true; resize();
    } else if (slow > 60 && ratio > 0.75) {
      before = { slow, ratio };
      ratio = Math.max(0.75, ratio - 0.35); resize();
    } else before = null;
    frames = slow = 0;
  };

  const eye = new THREE.Vector3(), look = new THREE.Vector3(), up = new THREE.Vector3();
  function chase(s, x, boosting, dt) {
    const back = frameAt(track, s - 11), ahead = frameAt(track, s + 8), here = frameAt(track, s);
    eye.copy(V(back.p)).addScaledVector(V(back.r), x * 0.8).addScaledVector(V(back.u), 5.5);
    look.copy(V(ahead.p)).addScaledVector(V(ahead.r), x * 0.8).addScaledVector(V(ahead.u), 0.4);
    up.copy(V(here.u));
    camera.position.copy(eye);
    camera.up.copy(up);
    camera.lookAt(look);
    const fov = (boosting ? 80 : 65) + (camera.aspect < 1 ? 15 : 0);
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 6);
    camera.updateProjectionMatrix();
  }

  return {
    setTrack,
    chase,
    add: (o) => scene.add(o),
    remove: (o) => scene.remove(o),
    render: (dt) => { tune(dt); renderer.render(scene, camera); },
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
  };
}
