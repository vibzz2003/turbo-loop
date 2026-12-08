// Six original die-cast style cars, built in code. Parts that share a material
// are merged, so a detailed car still costs only a handful of draw calls.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const CARS = [
  { name: 'Night Brawler', tag: 'Blown muscle', paint: '#23262e', accent: '#e8202a', card: '#c81e2b' },
  { name: 'Blue Blazer', tag: 'Flame hot rod', paint: '#1c4fd6', accent: '#ff8a00', card: '#1565ff' },
  { name: 'Drake Fury', tag: 'Dragon machine', paint: '#1fb7a6', accent: '#c0267a', card: '#7b2cbf' },
  { name: 'Volt Wedge', tag: 'Electric wedge', paint: '#37c21f', accent: '#d8ff3a', card: '#178a3a' },
  { name: 'Mud Titan', tag: 'Monster truck', paint: '#ff7a00', accent: '#222222', card: '#d9620a' },
  { name: 'Comet GP', tag: 'Open-wheel racer', paint: '#d7141e', accent: '#ffffff', card: '#0f8f9c' },
  { name: 'Doom Warden', tag: 'Doomsday war rig', paint: '#4a524e', accent: '#39ff6a', card: '#1f6b2c' },
  { name: 'Sand Viper', tag: 'Dune buggy', paint: '#e8b020', accent: '#1a1a1a', card: '#b8860b' },
  { name: 'Mach Arrow', tag: 'Jet dragster', paint: '#e9eef2', accent: '#1e90ff', card: '#3a4b8c' },
];

export function applyEnvironment(renderer, scene, intensity) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = intensity;
  pmrem.dispose();
}

const std = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
const shared = {
  chrome: std('#e8eef5', 1, 0.18),
  black: std('#101114', 0.2, 0.65),
  glass: std('#14304a', 0.9, 0.06),
  head: new THREE.MeshBasicMaterial({ color: '#fff6c8' }),
  tail: new THREE.MeshBasicMaterial({ color: '#ff2a2a' }),
};

// Geometry helpers. Car space: +Z forward, +Y up.
const box = (w, h, l, x, y, z, rx = 0) => new THREE.BoxGeometry(w, h, l).rotateX(rx).translate(x, y, z);
const tube = (r, length, x, y, z, axis = 'z', r2 = r) => {
  const g = new THREE.CylinderGeometry(r, r2, length, 10);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  return g.translate(x, y, z);
};
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 12, 9).scale(sx, sy, sz).translate(x, y, z);
const spike = (r, h, x, y, z, rx = 0, rz = 0) => new THREE.ConeGeometry(r, h, 7).rotateX(rx).rotateZ(rz).translate(x, y, z);

// A side silhouette [z, y] extruded to the given width, with rounded edges.
function side(points, width, bevel = 0.12) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2,
  });
  return g.rotateY(-Math.PI / 2).translate(width / 2 - bevel, 0, 0);
}

// Each design returns its parts by material, wheel positions and decal spots.
const DESIGNS = [
  // Night Brawler: long-nosed muscle car with a supercharger through the hood.
  () => ({
    paint: [
      side([[-1.95, 0.55], [1.95, 0.55], [2, 0.9], [1.85, 1.08], [0.35, 1.2], [-1.35, 1.24], [-1.98, 1.14]], 2),
      side([[-1.45, 1.18], [0.5, 1.18], [0.02, 1.78], [-0.85, 1.8]], 1.62),
    ],
    glass: [side([[-1.15, 1.28], [0.38, 1.26], [0, 1.7], [-0.78, 1.72]], 1.66, 0.04)],
    chrome: [
      box(0.75, 0.3, 0.9, 0, 1.35, 1.05), tube(0.2, 0.85, -0.2, 1.58, 1.05), tube(0.2, 0.85, 0.2, 1.58, 1.05),
      box(0.7, 0.22, 0.5, 0, 1.85, 1.05), tube(0.16, 0.2, 0, 1.58, 1.55),
      tube(0.1, 1.9, -1.08, 0.58, 0.1), tube(0.1, 1.9, 1.08, 0.58, 0.1), box(2.05, 0.14, 0.14, 0, 0.62, 2.02), box(2.05, 0.14, 0.14, 0, 0.62, -2.02),
    ],
    black: [box(1.6, 0.26, 0.08, 0, 0.85, 1.99), box(0.5, 0.06, 0.4, 0, 1.98, 1.05)],
    accent: [box(2.03, 0.06, 3.5, 0, 0.78, 0)],
    head: [tube(0.12, 0.06, -0.65, 0.86, 2.05), tube(0.12, 0.06, 0.65, 0.86, 2.05)],
    tail: [box(0.55, 0.12, 0.06, -0.6, 0.95, -2.01), box(0.55, 0.12, 0.06, 0.6, 0.95, -2.01)],
    wheels: [[1.05, 0.5, 1.35, 0.42], [1.08, 0.62, -1.25, 0.6]],
    number: { text: '7', x: 1.02, y: 0.98, z: -0.55 },
  }),
  // Blue Blazer: open-wheel hot rod, tall cab, exposed engine and side pipes.
  () => ({
    paint: [
      side([[-1.85, 0.75], [-0.1, 0.65], [0, 1.2], [-0.15, 1.95], [-1.45, 1.98], [-1.9, 1.5]], 1.6),
      side([[-0.1, 0.65], [1.55, 0.65], [1.55, 0.98], [-0.1, 1.15]], 0.9),
      box(1.75, 0.12, 1.5, 0, 2.02, -0.8),
    ],
    glass: [box(1.62, 0.4, 0.75, 0, 1.6, -0.55), box(1.35, 0.4, 0.06, 0, 1.6, -0.08, -0.15)],
    chrome: [
      box(0.7, 0.4, 0.8, 0, 1.25, 0.65), ...[-0.2, 0.2].flatMap((x) => [0.4, 0.65, 0.9].map((z) => tube(0.09, 0.35, x, 1.58, z, 'y'))),
      box(0.95, 0.75, 0.14, 0, 0.95, 1.65),
      ...[-1, 1].flatMap((d) => [0.35, 0.65, 0.95].map((z) => tube(0.07, 0.5, d * 0.6, 1.05, z, 'x'))),
      ...[-1, 1].map((d) => tube(0.12, 2.1, d * 0.92, 0.78, -0.25)),
      tube(0.07, 2.2, 0, 0.45, 1.5, 'x'),
    ],
    black: [box(0.75, 0.08, 0.04, 0, 1.15, 1.73), box(0.75, 0.08, 0.04, 0, 0.95, 1.73), box(0.75, 0.08, 0.04, 0, 0.75, 1.73), box(1.2, 0.2, 3.2, 0, 0.6, -0.1)],
    accent: [-1, 1].flatMap((d) => [0, 1, 2].map((i) => spike(0.2 - i * 0.03, 1.3 - i * 0.25, d * 0.8, 0.95 + i * 0.22, -0.65 - i * 0.12, -Math.PI / 2))),
    head: [ball(0.16, -0.55, 1.12, 1.66), ball(0.16, 0.55, 1.12, 1.66)],
    tail: [box(0.2, 0.14, 0.06, -0.6, 1, -1.9), box(0.2, 0.14, 0.06, 0.6, 1, -1.9)],
    wheels: [[1.15, 0.5, 1.5, 0.35], [1.15, 0.75, -1.2, 0.65]],
    number: { text: '23', x: 0.82, y: 1.15, z: -1.3 },
  }),
  // Drake Fury: a dragon on wheels, with head, horns, wings and tail.
  () => ({
    paint: [
      ball(1, 0, 1.05, -0.2, 0.85, 0.55, 1.65), tube(0.32, 0.9, 0, 1.45, 1.05, 'y', 0.5),
      ball(0.5, 0, 1.9, 1.35, 0.9, 0.8, 1.1), box(0.55, 0.28, 0.8, 0, 1.82, 1.95), box(0.45, 0.12, 0.7, 0, 1.55, 1.85, 0.22),
      tube(0.08, 1.5, 0, 1.15, -2.2, 'z', 0.4),
    ],
    chrome: [
      ...[-1, 1].map((d) => spike(0.13, 0.8, d * 0.3, 2.35, 1, -0.8, d * -0.25)),
      ...[-0.2, 0, 0.2].map((x) => spike(0.05, 0.18, x, 1.66, 2.28, Math.PI)),
      tube(0.1, 1.4, -0.85, 0.7, -0.2), tube(0.1, 1.4, 0.85, 0.7, -0.2),
    ],
    black: [box(1.3, 0.3, 3, 0, 0.6, 0)],
    accent: [
      ...[-1.3, -0.8, -0.3, 0.2].map((z) => spike(0.14, 0.5, 0, 1.75, z, -0.4)),
      spike(0.25, 0.6, 0, 1.15, -3.1, -Math.PI / 2),
      ...[-1, 1].flatMap((d) => [
        tube(0.07, 1.5, d * 1.15, 2, -0.35, 'x').rotateZ(0),
        ...[0, 1, 2].map((i) => box(0.46, 0.05, 1 - i * 0.22, d * (0.75 + i * 0.45), 1.92 + i * 0.04, -0.75 + i * 0.1)),
      ]),
    ],
    head: [ball(0.1, -0.3, 2.05, 1.7), ball(0.1, 0.3, 2.05, 1.7)],
    tail: [],
    wheels: [[1.05, 0.5, 1.1, 0.42], [1.1, 0.65, -1.15, 0.55]],
  }),
  // Volt Wedge: low electric supercar with glowing strips and a big wing.
  () => ({
    paint: [
      side([[-1.95, 0.5], [2.15, 0.5], [2.15, 0.68], [0.6, 1.08], [-0.4, 1.12], [-1.95, 1.08]], 2.1),
      box(2.3, 0.09, 0.55, 0, 1.66, -1.8, -0.1),
    ],
    glass: [side([[-1, 1.05], [0.75, 1], [-0.05, 1.45], [-0.65, 1.46]], 1.35, 0.1)],
    chrome: [box(0.12, 0.55, 0.25, -0.7, 1.35, -1.8), box(0.12, 0.55, 0.25, 0.7, 1.35, -1.8)],
    black: [box(2.2, 0.12, 4, 0, 0.45, 0.05), box(1.2, 0.04, 0.9, 0, 1.11, -1.3)],
    accent: [-1, 1].flatMap((d) => [box(0.04, 0.08, 3.2, d * 1.06, 0.72, 0), box(0.18, 0.03, 1.5, d * 0.55, 0.9, 1.35, 0.27)]),
    head: [box(0.5, 0.07, 0.1, -0.65, 0.68, 2.13), box(0.5, 0.07, 0.1, 0.65, 0.68, 2.13)],
    tail: [box(1.8, 0.1, 0.06, 0, 0.92, -1.96)],
    wheels: [[1.08, 0.48, 1.35, 0.42], [1.1, 0.52, -1.25, 0.55]],
    number: { text: '5', x: 1.07, y: 0.82, z: -0.35 },
  }),
  // Mud Titan: monster pickup on huge tyres.
  () => ({
    paint: [
      side([[-1.7, 1.35], [1.75, 1.35], [1.75, 1.85], [0.8, 2], [0.5, 2.65], [-0.45, 2.65], [-0.55, 1.95], [-1.7, 1.95]], 1.9),
    ],
    glass: [side([[-0.4, 2.05], [0.7, 2.05], [0.45, 2.52], [-0.4, 2.52]], 1.94, 0.04)],
    chrome: [
      ...[-0.6, -0.2, 0.2, 0.6].map((x) => ball(0.12, x, 2.8, 0.1)),
      tube(0.12, 1.2, -0.65, 2.35, -0.7, 'y'), tube(0.12, 1.2, 0.65, 2.35, -0.7, 'y'), box(2, 0.25, 0.2, 0, 1.4, 1.85),
    ],
    black: [
      box(0.7, 0.25, 3, 0, 1.15, 0), tube(0.1, 2.4, 0, 0.9, 1.35, 'x'), tube(0.1, 2.4, 0, 0.9, -1.35, 'x'),
      box(1.3, 0.35, 0.08, 0, 1.65, 1.78),
    ],
    accent: [box(1.94, 0.1, 3.4, 0, 1.55, 0)],
    head: [box(0.3, 0.2, 0.08, -0.7, 1.7, 1.78), box(0.3, 0.2, 0.08, 0.7, 1.7, 1.78)],
    tail: [box(0.2, 0.3, 0.06, -0.75, 1.65, -1.72), box(0.2, 0.3, 0.06, 0.75, 1.65, -1.72)],
    wheels: [[1.25, 0.9, 1.35, 0.65], [1.25, 0.9, -1.35, 0.65]],
    number: { text: '4', x: 0.97, y: 1.7, z: 0.1 },
  }),
  // Comet GP: single seater with wings.
  () => ({
    paint: [
      side([[-1.6, 0.55], [2.3, 0.5], [2.3, 0.62], [0.55, 1.05], [-0.4, 1.1], [-1.6, 0.95]], 0.85),
      box(0.55, 0.4, 1.5, -0.65, 0.75, -0.45), box(0.55, 0.4, 1.5, 0.65, 0.75, -0.45),
      side([[-1.5, 0.95], [-0.45, 1.05], [-0.55, 1.6], [-0.85, 1.58]], 0.45),
    ],
    glass: [box(0.5, 0.12, 0.4, 0, 1.13, 0.4, 0.3)],
    chrome: [tube(0.14, 0.4, -0.22, 0.75, -1.75), tube(0.14, 0.4, 0.22, 0.75, -1.75)],
    black: [box(1.1, 0.1, 3, 0, 0.48, 0), ball(0.24, 0, 1.28, -0.1), tube(0.06, 2.2, 0, 0.62, 1.55, 'x'), tube(0.06, 2.2, 0, 0.7, -1.2, 'x')],
    accent: [
      box(2.4, 0.08, 0.55, 0, 0.45, 2.25), box(2, 0.1, 0.6, 0, 1.65, -1.65, -0.12),
      box(0.08, 0.8, 0.7, -1, 1.35, -1.65), box(0.08, 0.8, 0.7, 1, 1.35, -1.65),
    ],
    head: [],
    tail: [box(0.2, 0.12, 0.06, 0, 0.75, -1.65)],
    wheels: [[1.15, 0.5, 1.45, 0.45], [1.15, 0.6, -1.2, 0.65]],
    number: { text: '1', x: 0.94, y: 0.76, z: -0.45 },
  }),
  // Doom Warden: armoured war rig with a ram, blades, spikes and a green core.
  () => ({
    paint: [
      side([[-2, 0.7], [1.7, 0.7], [2.2, 0.95], [1.5, 1.45], [0.4, 1.55], [-2, 1.6]], 2.1),
      side([[-1.5, 1.5], [0.4, 1.5], [0, 2.15], [-1.3, 2.2]], 1.55),
      box(0.35, 0.5, 2.2, -1.05, 1.5, -0.7), box(0.35, 0.5, 2.2, 1.05, 1.5, -0.7),
    ],
    glass: [box(1.2, 0.2, 0.08, 0, 1.9, 0.22, -0.55)],
    chrome: [
      side([[1.7, 0.45], [2.55, 0.6], [1.9, 1.05]], 2.2, 0.04),
      ...[-1, 1].flatMap((d) => [spike(0.14, 0.9, d * 0.65, 2.55, -1.2, -0.5, d * -0.3), spike(0.12, 0.8, d * 1.3, 1, 1.35, 0, d * -Math.PI / 2)]),
      tube(0.17, 1.1, -0.55, 2, -1.85, 'y'), tube(0.17, 1.1, 0.55, 2, -1.85, 'y'),
    ],
    black: [box(1.9, 0.3, 3.8, 0, 0.65, 0), box(1.1, 0.12, 0.9, 0, 1.55, 1), box(1.6, 0.12, 0.5, 0, 2.24, -0.7)],
    accent: [
      ball(0.34, 0, 1.6, 1, 1, 0.7, 1), ...[-1, 1].map((d) => box(0.05, 0.12, 3.4, d * 1.07, 1.05, -0.1)),
      tube(0.13, 0.12, -0.55, 2.6, -1.85, 'y'), tube(0.13, 0.12, 0.55, 2.6, -1.85, 'y'),
    ],
    head: [box(0.4, 0.1, 0.1, -0.6, 1.3, 1.72), box(0.4, 0.1, 0.1, 0.6, 1.3, 1.72)],
    tail: [box(1.6, 0.12, 0.06, 0, 1.25, -2.02)],
    wheels: [[1.2, 0.68, 1.3, 0.55], [1.22, 0.78, -1.3, 0.7]],
  }),
  // Sand Viper: dune buggy with a tube roll cage and a roof light bar.
  () => ({
    paint: [side([[-1.6, 0.8], [1.7, 0.75], [1.95, 1.0], [0.9, 1.3], [-1.2, 1.35], [-1.7, 1.1]], 1.5)],
    chrome: [
      ...[-0.6, 0.55].flatMap((z) => [-1, 1].map((d) => tube(0.08, 1.2, d * 0.72, 1.9, z, 'y'))),
      tube(0.08, 1.3, -0.72, 2.48, -0.03), tube(0.08, 1.3, 0.72, 2.48, -0.03),
      tube(0.08, 1.5, 0, 2.48, -0.6, 'x'), tube(0.08, 1.5, 0, 2.48, 0.55, 'x'),
      tube(0.07, 1.4, -0.72, 1.9, 1.15, 'z'), tube(0.07, 1.4, 0.72, 1.9, 1.15, 'z'),
      box(1.5, 0.16, 0.16, 0, 2.6, 0.55),
    ],
    black: [box(1.6, 0.2, 3.6, 0, 0.62, 0), box(0.9, 0.7, 0.8, 0, 1.4, -0.15), box(1.1, 0.6, 0.9, 0, 1.25, -1.45)],
    accent: [box(1.53, 0.1, 3.1, 0, 1.08, 0.1)],
    head: [-0.5, -0.17, 0.17, 0.5].map((x) => ball(0.14, x, 2.62, 0.68)),
    tail: [box(0.2, 0.1, 0.06, -0.55, 1.15, -1.74), box(0.2, 0.1, 0.06, 0.55, 1.15, -1.74)],
    wheels: [[1.15, 0.55, 1.4, 0.45], [1.2, 0.75, -1.3, 0.7]],
    number: { text: '9', x: 0.77, y: 1.02, z: 0.15 },
  }),
  // Mach Arrow: needle-nosed jet dragster with a tall tail fin.
  () => ({
    paint: [
      side([[-2.3, 0.55], [2.6, 0.5], [2.6, 0.62], [0.4, 1.02], [-1.6, 1.12], [-2.3, 1.0]], 1.3),
      side([[-2.3, 1.0], [-1.3, 1.08], [-2.05, 2.35], [-2.45, 2.35]], 0.18, 0.05),
    ],
    glass: [ball(0.45, 0, 1.12, 0.15, 0.9, 0.62, 2)],
    chrome: [tube(0.3, 1.3, -0.82, 0.85, -0.6), tube(0.3, 1.3, 0.82, 0.85, -0.6), tube(0.38, 0.5, 0, 0.82, -2.45)],
    black: [box(1.4, 0.15, 4.4, 0, 0.45, 0.1), box(3.1, 0.08, 0.9, 0, 0.66, -1.6), box(2.2, 0.06, 0.5, 0, 0.5, 2.3)],
    accent: [box(1.33, 0.06, 4.1, 0, 0.9, 0.2), tube(0.3, 0.06, 0, 0.82, -2.72)],
    head: [box(0.6, 0.06, 0.08, 0, 0.6, 2.62)],
    tail: [box(0.9, 0.08, 0.06, 0, 1.0, -2.31)],
    wheels: [[1.05, 0.45, 1.6, 0.3], [1.15, 0.55, -1.4, 0.45]],
    number: { text: '0', x: 0.66, y: 0.8, z: 0.75 },
  }),
];

function merge(parts) {
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

const wheelCache = new Map();
function wheelParts(radius, width) {
  const key = `${radius}/${width}`;
  if (!wheelCache.has(key)) {
    const rim = radius * 0.62;
    wheelCache.set(key, {
      tyre: merge([
        tube(radius * 0.9, width, 0, 0, 0, 'x'),
        ...[-1, 1].map((d) => new THREE.TorusGeometry(radius * 0.82, radius * 0.18, 8, 18).rotateY(Math.PI / 2).translate(d * width * 0.3, 0, 0)),
      ]),
      rim: merge([
        new THREE.TorusGeometry(rim, radius * 0.07, 6, 16).rotateY(Math.PI / 2).translate(width / 2 + 0.02, 0, 0),
        new THREE.TorusGeometry(rim, radius * 0.07, 6, 16).rotateY(Math.PI / 2).translate(-width / 2 - 0.02, 0, 0),
        ...[0, 1, 2].map((i) => new THREE.BoxGeometry(width + 0.06, rim * 1.9, radius * 0.14).rotateX((i * Math.PI) / 3)),
        tube(radius * 0.18, width + 0.14, 0, 0, 0, 'x'),
      ]),
    });
  }
  return wheelCache.get(key);
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function roundel(text) {
  const map = canvasTexture(64, 64, (g) => {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill();
    g.fillStyle = '#111'; g.font = '900 36px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 32, 35);
  });
  return new THREE.MeshBasicMaterial({ map, transparent: true });
}

function label(text, color) {
  const map = canvasTexture(256, 64, (g) => {
    g.font = '900 34px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 7; g.strokeStyle = '#0a0f2c'; g.strokeText(text, 128, 32);
    g.fillStyle = color; g.fillText(text, 128, 32);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false }));
  sprite.scale.set(3.4, 0.85, 1);
  sprite.position.y = 3.9;
  return sprite;
}

const built = new Map();
function design(i) {
  if (!built.has(i)) {
    const d = DESIGNS[i]();
    const meshes = ['paint', 'glass', 'chrome', 'black', 'accent', 'head', 'tail']
      .filter((k) => d[k]?.length)
      .map((k) => [k, merge(d[k])]);
    built.set(i, {
      meshes, wheels: d.wheels, number: d.number && { ...d.number, material: roundel(d.number.text) },
      paint: new THREE.MeshPhysicalMaterial({ color: CARS[i].paint, metalness: 0.6, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.06 }),
      accent: std(CARS[i].accent, 0.4, 0.3, { emissive: CARS[i].accent, emissiveIntensity: 0.25 }),
    });
  }
  return built.get(i);
}

const flameGeo = new THREE.ConeGeometry(0.28, 1.8, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.9);
const flameMat = new THREE.MeshBasicMaterial({ color: '#ff9a1f', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
const coreMat = new THREE.MeshBasicMaterial({ color: '#aee6ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
const blobGeo = new THREE.CircleGeometry(1.9, 16).rotateX(-Math.PI / 2);
const blobMat = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false });
const decalGeo = new THREE.PlaneGeometry(0.62, 0.62);

export function makeCar(model, name, nameColor = '#fff') {
  const d = design(model % CARS.length);
  const car = new THREE.Group();
  const body = new THREE.Group();
  for (const [key, geo] of d.meshes) body.add(new THREE.Mesh(geo, d[key] || shared[key]));
  const wheels = [];
  for (const [x, radius, z, width] of d.wheels) {
    const parts = wheelParts(radius, width);
    for (const dir of [-1, 1]) {
      const w = new THREE.Group();
      w.add(new THREE.Mesh(parts.tyre, shared.black), new THREE.Mesh(parts.rim, shared.chrome));
      w.position.set(dir * x, radius, z);
      w.userData.radius = radius;
      body.add(w);
      wheels.push(w);
    }
  }
  if (d.number) {
    for (const dir of [-1, 1]) {
      const m = new THREE.Mesh(decalGeo, d.number.material);
      m.position.set(dir * (d.number.x + 0.012), d.number.y, d.number.z);
      m.rotation.y = (dir * Math.PI) / 2;
      body.add(m);
    }
  }
  // Arches over the wheels, wing mirrors and exhaust tips.
  const trim = [];
  for (const [x, radius, z, width] of d.wheels) {
    for (const dir of [-1, 1]) {
      trim.push(new THREE.TorusGeometry(radius * 1.13, 0.07, 6, 14, Math.PI).scale(1, 1, 3).rotateY(Math.PI / 2)
        .translate(dir * (x - width * 0.35), radius, z));
    }
  }
  const [, frontR, frontZ] = d.wheels[0];
  for (const dir of [-1, 1]) {
    trim.push(box(0.34, 0.07, 0.07, dir * 0.98, frontR + 0.9, frontZ - 0.95), box(0.12, 0.22, 0.3, dir * 1.18, frontR + 0.95, frontZ - 0.95));
    trim.push(tube(0.11, 0.45, dir * 0.45, 0.62, -2));
  }
  body.add(new THREE.Mesh(merge(trim), shared.black));
  body.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  const flame = new THREE.Group();
  for (const x of [-0.45, 0.45]) {
    const f = new THREE.Mesh(flameGeo, flameMat);
    const core = new THREE.Mesh(flameGeo, coreMat);
    f.position.set(x, 0.65, -2.2);
    core.position.copy(f.position);
    core.scale.set(0.5, 0.5, 0.7);
    flame.add(f, core);
  }
  body.add(flame);
  const shadow = new THREE.Mesh(blobGeo, blobMat);
  shadow.scale.set(0.8, 1, 1.3);
  shadow.position.y = 0.07;
  car.add(body, shadow);
  const tag = name ? label(name, nameColor) : null;
  if (tag) car.add(tag);
  car.userData = { body, wheels, flame, shadow, tag };
  return car;
}

// A picture of each car for the selection cards.
export function carPictures(w = 240, h = 160) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(w, h);
  const scene = new THREE.Scene();
  applyEnvironment(renderer, scene, 0.9);
  const sun = new THREE.DirectionalLight('#fff', 2);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(33, w / h, 0.1, 50);
  camera.position.set(5.2, 3.2, 5.7);
  camera.lookAt(0, 0.95, 0);
  const pictures = CARS.map((_, i) => {
    const car = makeCar(i);
    car.userData.flame.visible = false;
    scene.add(car);
    renderer.render(scene, camera);
    scene.remove(car);
    return renderer.domElement.toDataURL();
  });
  renderer.dispose();
  renderer.forceContextLoss();
  return pictures;
}
