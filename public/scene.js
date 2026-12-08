// The toy set: glossy orange track inside a large themed room. Scenery uses
// instancing and cheap materials so it stays smooth on phones.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HALF_WIDTH, HAZARDS, frameAt, hazardX, inTunnel, inGap } from './shared/track.js';
import { ironMaskGate, portal, heroStatue, heroKinds, relics, TUNNEL_HALF, TUNNEL_HEIGHT } from './monuments.js';
import { applyEnvironment } from './cars.js';

export const PLAYER_COLORS = ['#ff4b55', '#4d8dff', '#3fe070', '#ffd400', '#c07bff', '#2fe6f5'];

const THEMES = {
  garage: { sky: '#0c1334', floor: ['#3a3f52', '#2f3446'], wall: '#1b2450', hemi: ['#9db4ff', '#3a2a22'], glow: ['#2f8cff', '#ff7a1a'] },
  bedroom: { sky: '#34275a', floor: ['#8a5a33', '#7a4d2b'], wall: '#4a3a78', hemi: ['#ffe2c4', '#4a3050'], glow: ['#ffcf6b', '#ff6fae'] },
  arcade: { sky: '#12061f', floor: ['#17102e', '#120c26'], wall: '#1f0f3d', hemi: ['#c7a6ff', '#1a2050'], glow: ['#00f0ff', '#ff2fd0'] },
  doom: { sky: '#12100d', floor: ['#1c1815', '#140f0d'], wall: '#1d1712', hemi: ['#c8ffb8', '#5a1e0c'], glow: ['#39ff6a', '#ff4a12'], oil: '#1d8f3a', slider: '#3a3f3c', tunnel: '#2c2824' },
  canyon: { sky: '#f3b27a', floor: ['#d99c5c', '#c98b4c'], hemi: ['#fff0d8', '#8a4a2a'], glow: ['#ffb347', '#ff6a3d'], oil: '#5a3a1a', tunnel: '#8f4a2c', outdoor: true },
  frost: { sky: '#a9cdeb', floor: ['#f1f6fc', '#e2ecf6'], hemi: ['#ffffff', '#7d9cbc'], glow: ['#7fe8ff', '#ffffff'], oil: '#bdefff', slider: '#3d6f9e', tunnel: '#7ec1e4', outdoor: true },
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

const indexOf = (track, s) => {
  let i = 0;
  while (i < track.samples.length - 1 && track.samples[i + 1].s <= s) i++;
  return i;
};

const kerbTexture = () => canvasTexture(16, 64, (g) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, 16, 64);
  g.fillStyle = '#d4101c'; g.fillRect(0, 0, 16, 32);
}, [1, 9]);

// A strip running the whole track, with a cross-section of [x, height] points.
function ribbon(track, profile, material, skip) {
  const samples = track.samples;
  const n = samples.length;
  const k = profile.length;
  const pos = [], uv = [], index = [];
  for (let i = 0; i <= n; i++) {
    const a = samples[i % n];
    const along = i === n ? track.length : a.s;
    for (let j = 0; j < k; j++) {
      const [x, y] = profile[j];
      uv.push(j / (k - 1), along / 36);
      for (let c = 0; c < 3; c++) pos.push(a.p[c] + a.r[c] * x + a.u[c] * y);
    }
    if (i < n && !skip?.(i)) {
      for (let j = 0; j < k - 1; j++) {
        const v = i * k + j;
        index.push(v, v + k, v + 1, v + 1, v + k, v + k + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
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

// Moulded plastic road: lane grooves, grain, tyre marks and a joint seam.
function roadTexture() {
  return canvasTexture(256, 512, (g) => {
    let seed = 5;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = '#e85600'; g.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(255,190,120,0.12)' : 'rgba(110,35,0,0.12)';
      g.fillRect(rnd() * 256, rnd() * 512, 1.5, 2 + rnd() * 5);
    }
    for (const lane of [64, 128, 192]) {
      for (let i = 0; i < 14; i++) {
        g.fillStyle = `rgba(40,15,5,${0.03 + rnd() * 0.07})`;
        g.fillRect(lane - 24 + rnd() * 44, rnd() * 512, 3 + rnd() * 4, 60 + rnd() * 200);
      }
    }
    for (const x of [86, 170]) {
      g.fillStyle = '#a83a00'; g.fillRect(x - 2, 0, 3, 512);
      g.fillStyle = '#ff9a4a'; g.fillRect(x + 1, 0, 2, 512);
    }
    g.fillStyle = '#ffd9b0'; g.fillRect(8, 0, 4, 512); g.fillRect(244, 0, 4, 512);
    g.fillStyle = '#8f3000'; g.fillRect(0, 0, 256, 4);
    g.fillStyle = '#ff9a4a'; g.fillRect(0, 4, 256, 2);
  }, [1, 1]);
}

function buildTrack(group, track, theme) {
  const W = HALF_WIDTH;
  const plastic = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0, envMapIntensity: 0.4, side: THREE.DoubleSide });
  const on = (s, x, h, extra) => ({ at: (d) => place(track, d, s, x, h), ...extra });

  const gap = (i) => track.samples[i].gap;
  const road = ribbon(track, [[-W, 0], [W, 0]], plastic('#ffffff'), gap);
  road.material.map = roadTexture();
  road.receiveShadow = true;
  group.add(road);
  const n = track.samples.length;
  // The outer rail is missing on sharp bends; a striped kerb marks the drop.
  const open = (side) => (i) => track.samples[i].open === side || gap(i);
  const rail = plastic('#b83600');
  for (const side of [-1, 1]) {
    group.add(ribbon(track, [[side * W, 0], [side * (W + 0.15), 1], [side * (W + 0.85), 1], [side * (W + 0.7), -0.6], [side * (W - 1), -0.6]], rail, open(side)));
    group.add(ribbon(track, [[side * (W - 0.9), 0.04], [side * W, 0.04], [side * W, -0.6]],
      basic('#ffffff', { map: kerbTexture(), side: THREE.DoubleSide }), (i) => gap(i) || track.samples[i].open !== side));
  }

  // Lit dashes along both rails.
  const dashes = [], joints = [];
  for (let s = 0; s < track.length - 3; s += 5) {
    if (inGap(track, s)) continue;
    for (const side of [-1, 1]) if (track.samples[Math.min(n - 1, indexOf(track, s))].open !== side) dashes.push(on(s, side * (W + 0.5), 1.04, { s: [0.45, 0.1, 2.2] }));
  }
  instances(group, box, basic('#fff2dc'), dashes);

  // Warning arrows ahead of every open bend.
  const signs = [];
  let previous = 0;
  for (const a of track.samples) {
    const side = a.open;
    if (side && side !== previous && !signs.some((q) => Math.abs(q.s - a.s) < 40)) signs.push({ s: a.s, side });
    previous = side;
  }
  const arrow = (dir) => canvasTexture(128, 64, (g) => {
    g.fillStyle = '#ffd400'; g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#14100a';
    for (let i = 0; i < 3; i++) {
      const x = 22 + i * 34;
      g.beginPath();
      g.moveTo(x - 10 * dir, 8); g.lineTo(x + 14 * dir, 32); g.lineTo(x - 10 * dir, 56);
      g.lineTo(x + 2 * dir, 32);
      g.fill();
    }
  });
  for (const dir of [-1, 1]) {
    // Signs face oncoming cars, so screen-right is track side +1.
    instances(group, new THREE.PlaneGeometry(6, 3).rotateY(Math.PI), basic('#fff', { map: arrow(dir), side: THREE.DoubleSide }),
      signs.filter((q) => q.side === -dir).map((q) => on(q.s - 14, q.side * (W + 2.5), 3.2)));
  }
  for (let s = 18; s < track.length; s += 36) if (!inGap(track, s)) joints.push(on(s, 0, -0.35, { s: [W * 2 + 2.2, 0.6, 2.4] }));
  instances(group, box, plastic('#1553d6'), joints);

  // Tunnels: an arched tube over the road with lights, and a portal at each end.
  if (track.tunnels.length) {
    const O = TUNNEL_HALF, T = TUNNEL_HEIGHT;
    const tube = ribbon(track, [[-O, -0.6], [-O, T * 0.55], [-(O - 2.5), T * 0.9], [0, T], [O - 2.5, T * 0.9], [O, T * 0.55], [O, -0.6]],
      new THREE.MeshStandardMaterial({ color: theme.tunnel || '#3a4256', roughness: 0.8, side: THREE.DoubleSide }), (i) => !track.samples[i].tunnel);
    tube.castShadow = true;
    group.add(tube);
    const lamps = [], ribs = [];
    for (const [a, b] of track.tunnels) {
      for (let s = a + 3; s < b - 2; s += 6) {
        lamps.push(on(s, 0, T - 0.25, { s: [1.4, 0.15, 3.2] }));
        for (const side of [-1, 1]) lamps.push(on(s, side * (O - 0.15), 3.5, { s: [0.15, 0.5, 3] }));
      }
      for (let s = a + 6; s < b - 4; s += 12) {
        for (const side of [-1, 1]) ribs.push(on(s, side * (O - 0.3), T * 0.45, { s: [0.6, T * 0.95, 0.8] }));
        ribs.push(on(s, 0, T - 0.35, { s: [O * 1.6, 0.6, 0.8] }));
      }
      for (const [s, back] of [[a, false], [b, true]]) {
        const face = track.theme === 'doom' && !back ? ironMaskGate(theme.glow[0]) : portal(theme.tunnel || '#3a4256', theme.glow[0]);
        place(track, face, back ? s + 1 : s - 1, 0, 0);
        if (back) face.rotateY(Math.PI);
        group.add(face);
      }
    }
    instances(group, box, basic(theme.glow[0]), lamps);
    instances(group, box, lambert('#2a2e33'), ribs);
    // Outdoor tunnels are cut through rock or ice heaped over the tube.
    if (theme.outdoor) {
      const heap = [];
      for (const [a, b] of track.tunnels) {
        for (let s = a + 4; s < b; s += 9) {
          for (const side of [-1, 0, 1]) {
            heap.push(on(s, side * 9, T + (side ? 1 : 4), { s: [14 + (s % 5), 10 + (s % 7), 12], color: theme.floor[s % 2 ? 0 : 1] }));
          }
        }
      }
      instances(group, new THREE.DodecahedronGeometry(0.7), lambert(track.theme === 'frost' ? '#e8f4ff' : '#a65a35', { flatShading: true }), heap);
    }
  }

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
    if (inTunnel(track, s)) continue;
    if (track.jumps.some((j) => s > j.s - 6 && s < j.gap[1] + 6)) continue;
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
  for (let i = 0; i < W * 4; i++) {
    const col = i % (W * 2), row = Math.floor(i / (W * 2));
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

  // Big jumps: a striped kicker, a gap in the road with glowing lips, a
  // landing ramp, and JUMP boards on the run-up.
  if (track.jumps.length) {
    const kick = new THREE.Shape();
    kick.moveTo(0, 0); kick.lineTo(9, 0); kick.lineTo(9, 1.8); kick.lineTo(8.4, 1.8);
    const kickGeo = new THREE.ExtrudeGeometry(kick, { depth: W * 2, bevelEnabled: false });
    kickGeo.rotateY(-Math.PI / 2).translate(W, 0, -9);
    const land = new THREE.Shape();
    land.moveTo(0, 0); land.lineTo(0, 1.2); land.lineTo(10, 0);
    const landGeo = new THREE.ExtrudeGeometry(land, { depth: W * 2, bevelEnabled: false });
    landGeo.rotateY(-Math.PI / 2).translate(W, 0, 0);
    const kickTex = canvasTexture(128, 128, (g) => {
      g.fillStyle = '#ffd400'; g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#d4101c';
      for (let x = -128; x < 256; x += 40) { g.beginPath(); g.moveTo(x, 128); g.lineTo(x + 20, 128); g.lineTo(x + 148, 0); g.lineTo(x + 128, 0); g.fill(); }
    }, [0.15, 0.15]);
    const kickMat = new THREE.MeshStandardMaterial({ map: kickTex, roughness: 0.45, envMapIntensity: 0.4 });
    instances(group, kickGeo, kickMat, track.jumps.map((j) => on(j.s, 0, 0)));
    instances(group, landGeo, kickMat, track.jumps.map((j) => on(j.gap[1], 0, 0)));
    const lips = [], caps = [], boards = [];
    for (const j of track.jumps) {
      for (const at of j.gap) {
        lips.push(on(at, 0, 0.1, { s: [W * 2 + 1.6, 0.25, 0.5] }));
        caps.push(on(at, 0, -0.7, { s: [W * 2 + 1.7, 1.4, 0.8] }));
      }
      for (const side of [-1, 1]) boards.push(on(j.s - 45, side * (W + 3), 3.6));
    }
    instances(group, box, basic(theme.glow[0]), lips);
    instances(group, box, plastic('#b83600'), caps);
    const board = canvasTexture(256, 96, (g) => {
      g.fillStyle = '#ffd400'; g.fillRect(0, 0, 256, 96);
      g.fillStyle = '#14100a'; g.fillRect(6, 6, 244, 84);
      g.fillStyle = '#ffd400'; g.font = 'italic 900 64px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('JUMP!', 128, 52);
    });
    instances(group, new THREE.PlaneGeometry(8, 3).rotateY(Math.PI), basic('#fff', { map: board, side: THREE.DoubleSide }), boards);
  }

  // Hazards: cones, striped barriers, oil (mud, ice) slicks, crushers and gates.
  const of = (type) => track.hazards.filter((o) => o.type === type);
  const stripes = canvasTexture(128, 32, (g) => {
    g.fillStyle = '#ffd400'; g.fillRect(0, 0, 128, 32);
    g.fillStyle = '#151515';
    for (let x = -32; x < 140; x += 32) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 16, 32); g.lineTo(x + 48, 0); g.lineTo(x + 32, 0); g.fill(); }
  });
  instances(group, box, lambert('#ffffff', { map: stripes }), of('barrier').map((o) => on(o.s, o.x, 0.9, { s: [4.8, 1.7, 1] })));
  instances(group, new THREE.CircleGeometry(2.4, 18).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: theme.oil || '#0b0b12', metalness: 0.9, roughness: 0.1 }),
    of('oil').map((o) => on(o.s, o.x, 0.07, { s: [1, 1, 1.5] })));
  const sliders = of('slider').map((o) => {
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(box, lambert(theme.slider || '#2b57a8'));
    body.position.y = 1.4;
    body.scale.set(3.4, 2.6, 1.4);
    const face = new THREE.Mesh(box, basic('#fff', { map: stripes }));
    face.position.set(0, 1.4, -0.75);
    face.scale.set(3.2, 1.1, 0.1);
    mesh.add(body, face);
    group.add(mesh);
    return { o, mesh };
  });
  // Gates: a striped wall across the road with a sliding opening, under an arch.
  const gateWall = lambert('#ffffff', { map: stripes });
  const gates = of('gate').map((o) => {
    const arch = new THREE.Group();
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(box, lambert(theme.slider || '#2b57a8'));
      post.position.set(side * (W + 1.2), 5.5, 0);
      post.scale.set(1.2, 11, 1.2);
      const lamp = new THREE.Mesh(box, basic('#ff3b1f'));
      lamp.position.set(side * (W + 1.2), 11.4, 0);
      lamp.scale.setScalar(0.9);
      arch.add(post, lamp);
    }
    const beam = new THREE.Mesh(box, gateWall);
    beam.position.y = 10.5;
    beam.scale.set(W * 2 + 3.6, 1, 1);
    arch.add(beam);
    place(track, arch, o.s, 0, 0);
    group.add(arch);
    const sides = [new THREE.Mesh(box, gateWall), new THREE.Mesh(box, gateWall)];
    group.add(...sides);
    return { o, sides };
  });
  const placeBlock = (mesh, s, x1, x2) => {
    const w = Math.max(0.01, x2 - x1);
    place(track, mesh, s, (x1 + x2) / 2, 1.2);
    mesh.scale.set(w, 2.4, 1.2);
    mesh.visible = x2 - x1 > 0.05;
  };
  const GH = HAZARDS.gate.half;
  group.userData.update = (t) => {
    for (const { o, mesh } of sliders) place(track, mesh, o.s, hazardX(o, t), 0);
    for (const { o, sides } of gates) {
      const at = hazardX(o, t);
      placeBlock(sides[0], o.s, -W - 0.4, at - GH);
      placeBlock(sides[1], o.s, at + GH, W + 0.4);
    }
  };
  group.userData.update(0);
  const cones = of('cone').map((o) => on(o.s, o.x, 0.9));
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
    if (name === 'canyon') {
      for (let y = 0; y < 256; y += 9) {
        g.strokeStyle = 'rgba(140,70,30,0.25)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, y);
        for (let x = 0; x <= 256; x += 32) g.quadraticCurveTo(x + 16, y + (rnd() * 6 - 3), x + 32, y);
        g.stroke();
      }
    }
    if (name === 'frost') {
      for (let i = 0; i < 3000; i++) {
        g.fillStyle = rnd() > 0.5 ? 'rgba(160,190,220,0.18)' : 'rgba(255,255,255,0.9)';
        g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2);
      }
      return;
    }
    if (name === 'doom') {
      for (let i = 0; i < 26; i++) {
        let x = rnd() * 256, y = rnd() * 256;
        g.strokeStyle = rnd() > 0.35 ? '#ff5a14' : '#39ff6a';
        g.lineWidth = 0.7 + rnd() * 1.6;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 4; k++) { x += rnd() * 36 - 18; y += rnd() * 36 - 18; g.lineTo(x, y); }
        g.stroke();
      }
    }
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    if (name === 'doom' || name === 'canyon') return;
    g.strokeStyle = name === 'arcade' ? '#5b2bd6' : 'rgba(0,0,0,0.4)';
    g.lineWidth = name === 'arcade' ? 3 : 2;
    g.strokeRect(0, 0, 256, 256);
  }, [30, 30]);
}

// The room around the track: floor, walls and oversized household things.
function buildRoom(group, track, name, theme) {
  const W = HALF_WIDTH;
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const xs = track.samples.map((a) => a.p[0]), zs = track.samples.map((a) => a.p[2]);
  const M = theme.outdoor ? 320 : 110;
  const minX = Math.min(...xs) - M, maxX = Math.max(...xs) + M, minZ = Math.min(...zs) - M, maxZ = Math.max(...zs) + M;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, sx = maxX - minX, sz = maxZ - minZ;
  const Y = -2;

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), lambert('#fff', { map: floorTexture(theme, name) }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, Y, cz);
  group.add(floor);

  if (!theme.outdoor) {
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
    for (let u = 40; name !== 'doom' && u < along - 30; u += 85) {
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
  }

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
    for (let i = 0; i < count * 1.8; i++) {
      const at = spot(radius);
      if (at) fn(at[0], at[1], rnd() * Math.PI);
    }
  };

  // Statues of original heroes beside the doomsday track (one has fallen), with relics.
  if (name === 'doom') {
    const count = 8;
    for (let k = 0; k < count; k++) {
      const a = track.samples[Math.floor(((k + 0.5) / count) * track.samples.length)];
      if (a.loop) continue;
      const side = k % 2 ? 1 : -1;
      const x = a.p[0] + a.r[0] * side * (W + 24), z = a.p[2] + a.r[2] * side * (W + 24);
      if (track.samples.some((q, i) => i % 3 === 0 && Math.hypot(q.p[0] - x, q.p[2] - z) < W + 14)) continue;
      const statue = heroStatue(heroKinds[k % heroKinds.length], { glow: theme.glow[0], toppled: k === 5 });
      statue.position.set(x, Y, z);
      statue.rotation.y = Math.atan2(-(a.p[0] - x), -(a.p[2] - z));
      group.add(statue);
      taken.push([x, z, 14]);
    }
    const { shield, hammer } = relics(theme.glow[0]);
    for (const [item, r] of [[shield, 9], [hammer, 6]]) {
      const at = spot(r);
      if (at) { item.position.set(at[0], item.position.y + Y, at[1]); group.add(item); }
    }
  }

  const tyres = [], cartons = [], tape = [], blocks = [], balls = [], metal = [], lamps = [], neon = [], wood = [], fabric = [], screens = [];

  // Scaffold towers with light tubes.
  scatter(theme.outdoor ? 0 : 9, 12, (x, z, ry) => {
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
  scatter(name === 'doom' || theme.outdoor ? 0 : 7, 8, (x, z) => {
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
  } else if (name === 'doom') {
    scatter(34, 12, (x, z, ry) => { // ruined towers with broken tops
      let y = Y;
      let w = 11 + rnd() * 7;
      for (let i = 0; i < 2 + rnd() * 4; i++) {
        const h = 8 + rnd() * 9;
        blocks.push({ p: [x, y + h / 2, z], ry: ry + i * 0.12, s: [w, h, w], color: pick(['#3b3430', '#2c2a2c', '#45382f']) });
        screens.push({ p: [x + Math.sin(ry) * (w / 2 + 0.2), y + h / 2, z + Math.cos(ry) * (w / 2 + 0.2)], ry, s: [w * 0.5, 1, 0.3], color: pick(['#ff8a2a', '#5a2a10']) });
        y += h;
        w *= 0.84;
      }
    });
    scatter(22, 7, (x, z, ry) => { // green energy spires
      const h = 12 + rnd() * 32;
      neon.push({ p: [x, Y + h / 2, z], ry, s: [2.2, h, 2.2], color: '#39ff6a' });
      blocks.push({ p: [x, Y + 2, z], ry: ry + 0.7, s: [7, 4, 7], color: '#1f241f' });
    });
    scatter(30, 6, (x, z, ry) => { const k = 3 + rnd() * 9; balls.push({ p: [x, Y + k * 0.3, z], s: [k, k * 0.7, k], color: '#2a211c' }); });
    for (let i = 0; i < 28; i++) { // burning rocks hanging in the sky
      const x = minX + rnd() * sx, z = minZ + rnd() * sz, y = 55 + rnd() * 45, k = 3 + rnd() * 6;
      balls.push({ p: [x, y, z], s: [k, k, k], color: '#5a2410' });
      neon.push({ p: [x, y + k, z], s: [0.7, k * 1.6, 0.7], color: '#ff6a1a' });
    }
  } else if (name === 'canyon') {
    scatter(16, 30, (x, z, ry) => { // mesas: layered flat-topped rock
      let y = Y, w = 34 + rnd() * 26;
      for (let i = 0; i < 3 + rnd() * 3; i++) {
        const h = 8 + rnd() * 8;
        blocks.push({ p: [x, y + h / 2, z], ry: ry + i * 0.08, s: [w, h, w * 0.7], color: pick(['#b5542e', '#c46a3a', '#a34a29', '#d07a45']) });
        y += h; w *= 0.88;
      }
    });
    scatter(40, 4, (x, z, ry) => { // cacti
      const h = 8 + rnd() * 8;
      wood.push({ p: [x, Y + h / 2, z], s: [1.6, h, 1.6], color: '#2f7a3a' });
      for (const d of [-1, 1]) if (rnd() > 0.3) {
        wood.push({ p: [x + d * 1.8, Y + h * 0.55, z], ry, s: [2.2, 1.1, 1.1], color: '#2f7a3a' });
        wood.push({ p: [x + d * 2.6, Y + h * 0.7, z], ry, s: [1.1, h * 0.35, 1.1], color: '#2f7a3a' });
      }
    });
    scatter(30, 6, (x, z) => { const k = 4 + rnd() * 9; balls.push({ p: [x, Y + k * 0.25, z], s: [k * 1.3, k * 0.7, k], color: pick(['#9a5a3a', '#b8764a']) }); });
  } else if (name === 'frost') {
    scatter(70, 6, (x, z) => { // pine trees with snowy tips
      const h = 14 + rnd() * 14;
      for (let i = 0; i < 3; i++) {
        const k = (1 - i * 0.28) * h * 0.45;
        fabric.push({ p: [x, Y + h * 0.25 + i * h * 0.22, z], s: [k, h * 0.38, k], color: '#1f4d36', cone: true });
      }
      fabric.push({ p: [x, Y + h * 0.9, z], s: [h * 0.12, h * 0.14, h * 0.12], color: '#ffffff', cone: true });
      wood.push({ p: [x, Y + 2, z], s: [1.4, 4, 1.4], color: '#5a3b22' });
    });
    scatter(10, 4, (x, z, ry) => { // snowmen
      [[3.2, 2.8], [2.3, 7.3], [1.6, 10.6]].forEach(([r, y]) => balls.push({ p: [x, Y + y, z], s: [r * 2, r * 2, r * 2], color: '#f7fbff' }));
      wood.push({ p: [x + Math.sin(ry) * 1.6, Y + 10.6, z + Math.cos(ry) * 1.6], ry, s: [0.4, 0.4, 2], color: '#ff7a1a' });
    });
    scatter(24, 5, (x, z, ry) => { const h = 6 + rnd() * 14; neon.push({ p: [x, Y + h / 2, z], ry, s: [2.5, h, 2.5], color: pick(['#9ff0ff', '#c8f6ff']), crystal: true }); });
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

  const soft = canvasTexture(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  });
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const spotMaterial = (extra) => basic('#fff', { map: soft, transparent: true, depthWrite: false, ...extra });
  instances(group, flat, spotMaterial({ opacity: 0.55 }),
    taken.map(([x, z, r]) => ({ p: [x, Y + 0.1, z], s: [r * 3, 1, r * 3], color: '#000000' })));
  instances(group, flat, spotMaterial({ opacity: 0.3, blending: THREE.AdditiveBlending }),
    neon.map((q) => ({ p: [q.p[0], Y + 0.2, q.p[2]], s: [34, 1, 34], color: q.color })));

  instances(group, new THREE.TorusGeometry(0.7, 0.32, 8, 18).rotateX(Math.PI / 2), lambert('#17181c'), tyres);
  instances(group, box, lambert('#fff'), cartons);
  instances(group, box, lambert('#6e4f2c'), tape);
  instances(group, box, lambert('#fff'), blocks);
  instances(group, new THREE.SphereGeometry(0.5, 20, 14), lambert('#fff'), balls);
  instances(group, box, lambert('#59627a'), metal);
  instances(group, new THREE.CylinderGeometry(0.3, 0.5, 1, 16, 1, true), basic('#ffd98a', { side: THREE.DoubleSide }), lamps);
  instances(group, box, basic('#fff'), neon.filter((q) => !q.crystal));
  instances(group, new THREE.OctahedronGeometry(0.6), basic('#fff', { transparent: true, opacity: 0.85 }), neon.filter((q) => q.crystal));
  instances(group, box, basic('#fff'), screens);
  instances(group, box, lambert('#ffffff'), wood.filter((q) => q.color));
  instances(group, box, lambert('#7b4d2a'), wood.filter((q) => !q.color));
  instances(group, new THREE.ConeGeometry(0.5, 1, 10), lambert('#fff'), fabric.filter((q) => q.cone));
  instances(group, box, lambert('#fff'), fabric.filter((q) => !q.cone));
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: window.devicePixelRatio < 2, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  let ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  scene.fog = new THREE.Fog('#000', 160, 620);
  applyEnvironment(renderer, scene, 0.55);
  const camera = new THREE.PerspectiveCamera(65, 1, 0.5, 1200);
  const hemi = new THREE.HemisphereLight('#fff', '#000', 1.2);
  const sun = new THREE.DirectionalLight('#fff1dc', 1.4);
  sun.position.set(0.4, 1, 0.3);
  const rim = new THREE.DirectionalLight('#3d7bff', 1.1);
  rim.position.set(-1, 0.3, -0.6);
  scene.add(hemi, sun, rim, sun.target);

  // Real shadows under the cars near the camera only, which keeps them cheap.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 90 });
  sun.shadow.bias = -0.002;

  // Glow around lights and flames, on computers only (too heavy for phones).
  let composer = null;
  if (!matchMedia('(pointer: coarse)').matches) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.18, 0.3, 0.96));
    composer.addPass(new OutputPass());
  }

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
    scene.fog.near = theme.outdoor ? 220 : 160;
    scene.fog.far = theme.outdoor ? 900 : 620;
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
    composer?.setPixelRatio(ratio);
    composer?.setSize(window.innerWidth, window.innerHeight);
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
    } else if (slow > 60 && composer) {
      composer = null; // drop the glow before dropping sharpness
    } else if (slow > 60 && ratio > 0.75) {
      before = { slow, ratio };
      ratio = Math.max(0.75, ratio - 0.35); resize();
    } else before = null;
    frames = slow = 0;
  };

  const eye = new THREE.Vector3(), look = new THREE.Vector3(), up = new THREE.Vector3();
  let kick = 0; // 0..1, eases in while boosting
  let exposure = 1;
  function chase(s, x, boosting, dt) {
    kick += ((boosting ? 1 : 0) - kick) * Math.min(1, dt * (boosting ? 7 : 3));
    const cx = Math.max(-HALF_WIDTH, Math.min(HALF_WIDTH, x)) * 0.8;
    // Boost: the car surges away from a low, shaking, wide-angle camera.
    const back = frameAt(track, s - 11 - kick * 1.5), ahead = frameAt(track, s + 8), here = frameAt(track, s);
    eye.copy(V(back.p)).addScaledVector(V(back.r), cx).addScaledVector(V(back.u), 5.5 - kick * 1.4);
    look.copy(V(ahead.p)).addScaledVector(V(ahead.r), cx).addScaledVector(V(ahead.u), 0.4);
    const shake = () => (Math.random() - 0.5) * kick * 0.22;
    eye.x += shake(); eye.y += shake(); eye.z += shake();
    up.copy(V(here.u));
    camera.position.copy(eye);
    camera.up.copy(up);
    camera.lookAt(look);
    exposure += ((inTunnel(track, s) ? 0.62 : 1) - exposure) * Math.min(1, dt * 5);
    renderer.toneMappingExposure = exposure;
    camera.fov = 65 + kick * 30 + (camera.aspect < 1 ? 15 : 0);
    camera.updateProjectionMatrix();
    sun.target.position.copy(V(here.p));
    sun.position.copy(sun.target.position).add(new THREE.Vector3(14, 36, 10));
  }

  return {
    setTrack,
    update: (t) => world.userData.update?.(t),
    chase,
    add: (o) => scene.add(o),
    remove: (o) => scene.remove(o),
    render: (dt) => {
      tune(dt);
      if (composer) composer.render(dt); else renderer.render(scene, camera);
    },
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
  };
}
