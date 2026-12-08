// 3D toy set. Low-poly, no shadow maps, shared geometry and instancing so it
// stays at full frame rate on phones.
import * as THREE from 'three';
import { TRACK, HALF_WIDTH, PADS, RAMPS, OBSTACLES, frameAt } from './shared/track.js';

export const COLORS = ['#e8202a', '#1565ff', '#18b84a', '#ffd400', '#a33cff', '#00c8d7'];

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const lambert = (color, opts) => new THREE.MeshLambertMaterial({ color, ...opts });
const box = new THREE.BoxGeometry(1, 1, 1);

function mesh(geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}

// Orientation of an object on the track: local +Z forward, +Y away from track.
const basis = new THREE.Matrix4();
export function place(obj, s, x, h) {
  const f = frameAt(s);
  const t = V(f.t), u = V(f.u), r = V(f.r);
  obj.position.copy(V(f.p)).addScaledVector(r, x).addScaledVector(u, h);
  basis.makeBasis(r.negate(), u, t);
  obj.quaternion.setFromRotationMatrix(basis);
}

// A strip running the whole track, with a cross-section of [x, height] points.
function ribbon(profile, color) {
  const samples = TRACK.samples;
  const n = samples.length;
  const pos = [], index = [];
  const k = profile.length;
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
  return new THREE.Mesh(geo, lambert(color, { side: THREE.DoubleSide }));
}

function instances(scene, geo, mat, list) {
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  const dummy = new THREE.Object3D();
  list.forEach((apply, i) => {
    dummy.position.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    apply(dummy, i, im);
    dummy.updateMatrix();
    im.setMatrixAt(i, dummy.matrix);
  });
  scene.add(im);
  return im;
}

function buildTrack(scene) {
  const W = HALF_WIDTH;
  scene.add(ribbon([[-W, 0], [W, 0]], '#ff7a00'));
  for (const side of [-1, 1]) {
    scene.add(ribbon([[side * W, 0], [side * W, 0.9], [side * (W + 0.7), 0.9], [side * (W + 0.7), -0.5], [side * (W - 1), -0.5]], '#ff9a1f'));
    scene.add(ribbon([[side * 2.3, 0.03], [side * 2.45, 0.03]], '#ffc070'));
  }

  // Blue joiner pieces, like clipped-together toy track.
  const joints = [];
  for (let s = 18; s < TRACK.length; s += 36) {
    joints.push((d) => { place(d, s, 0, -0.15); d.scale.set(W * 2 + 2, 0.4, 2.2); });
  }
  instances(scene, box, lambert('#1565ff'), joints);

  // Support pillars (skipped where track passes below, as inside loops).
  const posts = [];
  for (let s = 10; s < TRACK.length; s += 30) {
    const f = frameAt(s);
    if (f.u[1] < 0.9 || f.p[1] < 3) continue;
    if (TRACK.loops.some(([a, b]) => s > a - 40 && s < b + 40)) continue;
    posts.push((d) => {
      d.position.set(f.p[0], (f.p[1] - 0.5) / 2 - 1, f.p[2]);
      d.scale.set(1, f.p[1] + 1.5, 1);
    });
  }
  instances(scene, new THREE.CylinderGeometry(1, 1.4, 1, 8), lambert('#3b4a66'), posts);

  // Start / finish line and arch.
  const checks = [];
  for (let i = 0; i < 28; i++) {
    checks.push((d, n, im) => {
      const col = i % 14, row = Math.floor(i / 14);
      place(d, row, -W + 0.5 + col, 0.05);
      d.scale.set(1, 0.05, 1);
      im.setColorAt(n, new THREE.Color((col + row) % 2 ? '#111' : '#fff'));
    });
  }
  instances(scene, box, lambert('#fff'), checks);

  const arch = new THREE.Group();
  for (const side of [-1, 1]) arch.add(mesh(box, lambert('#1565ff'), side * (W + 1.4), 4.5, 0, 1, 9, 1));
  arch.add(mesh(box, lambert('#ffd400'), 0, 9.5, 0, W * 2 + 4, 2, 1));
  place(arch, 2, 0, 0);
  scene.add(arch);

  // Boost pads: bright chevrons.
  const chevron = new THREE.Shape();
  chevron.moveTo(-2.2, 0); chevron.lineTo(0, 1.8); chevron.lineTo(2.2, 0);
  chevron.lineTo(2.2, 1); chevron.lineTo(0, 2.8); chevron.lineTo(-2.2, 1);
  const chevGeo = new THREE.ShapeGeometry(chevron);
  chevGeo.rotateX(Math.PI / 2);
  const chevMat = new THREE.MeshBasicMaterial({ color: '#7dfcff', side: THREE.DoubleSide });
  for (const p of PADS) {
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(chevGeo, chevMat);
      place(m, p.s - 3 + i * 2.6, p.x, 0.08);
      scene.add(m);
    }
  }

  // Jump ramps: a wedge ending at the take-off point.
  const wedge = new THREE.Shape();
  wedge.moveTo(0, 0); wedge.lineTo(6, 0); wedge.lineTo(6, 1.1);
  const wedgeGeo = new THREE.ExtrudeGeometry(wedge, { depth: W * 2 - 0.4, bevelEnabled: false });
  wedgeGeo.rotateY(-Math.PI / 2);
  wedgeGeo.translate(W - 0.2, 0, -6);
  for (const r of RAMPS) {
    const m = new THREE.Mesh(wedgeGeo, lambert('#ffd400'));
    place(m, r.s, 0, 0);
    scene.add(m);
  }

  // Obstacles: traffic cones.
  const cones = [];
  for (const o of OBSTACLES) cones.push((d) => place(d, o.s, o.x, 0.9));
  instances(scene, new THREE.ConeGeometry(0.9, 1.8, 10), lambert('#e8202a'), cones);
  const bands = [];
  for (const o of OBSTACLES) bands.push((d) => place(d, o.s, o.x, 0.9));
  instances(scene, new THREE.CylinderGeometry(0.42, 0.56, 0.35, 10), lambert('#fff'), bands);
}

// A playroom floor with giant blocks and balls.
function buildRoom(scene) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 64;
  const g = tile.getContext('2d');
  g.fillStyle = '#c98d52'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#bd8147'; g.fillRect(0, 0, 32, 64);
  g.fillStyle = '#a86f3a'; g.fillRect(0, 0, 64, 2); g.fillRect(32, 0, 1, 64);
  const tex = new THREE.CanvasTexture(tile);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(40, 40);
  tex.colorSpace = THREE.SRGBColorSpace;
  const floor = mesh(new THREE.PlaneGeometry(1200, 1200), lambert('#fff', { map: tex }), 100, -2, 50);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // Fixed seed so everyone sees the same room.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const clear = TRACK.samples.filter((_, i) => i % 6 === 0);
  const spot = () => {
    for (;;) {
      const x = -130 + rnd() * 500, z = -260 + rnd() * 620;
      if (clear.every((a) => Math.hypot(a.p[0] - x, a.p[2] - z) > 28)) return [x, z];
    }
  };
  const scatter = (geo, count, size) => instances(scene, geo, lambert('#fff'), Array.from({ length: count }, () => (d, i, im) => {
    const [x, z] = spot();
    const k = size[0] + rnd() * size[1];
    d.position.set(x, k / 2 - 2, z);
    d.scale.set(k, k, k);
    d.rotation.y = rnd() * Math.PI;
    im.setColorAt(i, new THREE.Color(COLORS[Math.floor(rnd() * COLORS.length)]));
  }));
  scatter(box, 70, [4, 14]);
  scatter(new THREE.SphereGeometry(0.5, 16, 12), 25, [6, 16]);
  scatter(new THREE.ConeGeometry(0.5, 1, 4), 25, [8, 18]);
}

const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.45, 14).rotateZ(Math.PI / 2);
const hubGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.5, 6).rotateZ(Math.PI / 2);
const flameGeo = new THREE.ConeGeometry(0.4, 2, 8).rotateX(-Math.PI / 2);
const blobGeo = new THREE.CircleGeometry(1.7, 16).rotateX(-Math.PI / 2);

// Our own six toy car shapes; each part is [x, y, z, width, height, length, paint].
const SHAPES = [
  [[0, 0.8, 0, 1.8, 0.6, 3.4, 'body'], [0, 1.35, -0.5, 1.4, 0.55, 1.4, 'glass'], [0, 1.2, 0.9, 0.7, 0.35, 0.9, 'trim']],
  [[0, 0.7, 0, 2, 0.45, 3.6, 'body'], [0, 1.1, -0.2, 1.3, 0.45, 1.5, 'glass'], [0, 1.5, -1.65, 2.2, 0.15, 0.6, 'trim'], [0, 1.15, -1.6, 0.3, 0.6, 0.2, 'trim']],
  [[0, 1, 0, 1.9, 0.7, 3.3, 'body'], [0, 1.7, 0.5, 1.7, 0.8, 1.2, 'body'], [0, 1.8, 1.12, 1.5, 0.45, 0.05, 'glass'], [0, 1.45, -1, 2, 0.15, 1.3, 'trim']],
  [[0, 0.8, 0, 1.6, 0.5, 3, 'body'], [0, 1.7, -0.4, 1.5, 0.15, 1.3, 'trim'], [-0.65, 1.35, -0.4, 0.15, 0.7, 0.15, 'trim'], [0.65, 1.35, -0.4, 0.15, 0.7, 0.15, 'trim'], [0, 1.15, 0.8, 1.2, 0.3, 0.9, 'body']],
  [[0, 0.75, 0, 1, 0.5, 3.8, 'body'], [0, 0.6, 1.8, 2.2, 0.15, 0.6, 'trim'], [0, 1.4, -1.7, 2, 0.2, 0.7, 'trim'], [0, 1.2, -0.3, 0.7, 0.5, 0.8, 'glass']],
  [[0, 1.2, -0.2, 1.9, 1.3, 3, 'body'], [0, 0.85, 1.5, 1.9, 0.6, 0.6, 'body'], [0, 1.55, 1.31, 1.6, 0.5, 0.05, 'glass'], [0, 1.95, -0.2, 0.5, 0.2, 3.02, 'trim']],
];

function label(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '900 34px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 7;
  g.strokeStyle = '#14204f';
  g.strokeText(text, 128, 32);
  g.fillStyle = color;
  g.fillText(text, 128, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sprite.scale.set(5, 1.25, 1);
  sprite.position.y = 3.2;
  return sprite;
}

export function makeCar(colorIndex, name) {
  const car = new THREE.Group();
  const body = new THREE.Group();
  const paints = {
    body: lambert(COLORS[colorIndex % COLORS.length]),
    glass: lambert('#9fe4ff'),
    trim: lambert('#f2f2f2'),
  };
  for (const [x, y, z, w, h, l, paint] of SHAPES[colorIndex % SHAPES.length]) {
    body.add(mesh(box, paints[paint], x, y, z, w, h, l));
  }
  const tyre = lambert('#161616'), hub = lambert('#ffd400');
  const wheels = [];
  for (const x of [-1.1, 1.1]) {
    for (const z of [-1.2, 1.2]) {
      const w = new THREE.Group();
      w.add(new THREE.Mesh(wheelGeo, tyre), new THREE.Mesh(hubGeo, hub));
      w.position.set(x, 0.55, z);
      body.add(w);
      wheels.push(w);
    }
  }
  const flame = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ color: '#ffb300' }));
  flame.position.set(0, 0.8, -2.8);
  body.add(flame);

  const shadow = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.25 }));
  shadow.position.y = 0.06;
  car.add(body, shadow);
  const tag = name ? label(name, '#fff') : null;
  if (tag) car.add(tag);
  car.userData = { body, wheels, flame, shadow, tag };
  return car;
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: window.devicePixelRatio < 2, powerPreference: 'high-performance' });
  let ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#6cc6ff');
  scene.fog = new THREE.Fog('#6cc6ff', 180, 520);
  const camera = new THREE.PerspectiveCamera(65, 1, 0.5, 900);
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a6a4a', 2.2));
  const sun = new THREE.DirectionalLight('#ffffff', 1.2);
  sun.position.set(0.4, 1, 0.3);
  scene.add(sun);
  buildTrack(scene);
  buildRoom(scene);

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
    const back = frameAt(s - 11), ahead = frameAt(s + 8), here = frameAt(s);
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
    chase,
    add: (o) => scene.add(o),
    remove: (o) => scene.remove(o),
    render: (dt) => { tune(dt); renderer.render(scene, camera); },
  };
}
