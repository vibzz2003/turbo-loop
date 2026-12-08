// Big set pieces, all original designs: tunnel portals (including an iron-masked
// villain's face on the doomsday track) and statues of four original heroes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HALF_WIDTH } from './shared/track.js';

const W = HALF_WIDTH;
export const TUNNEL_HALF = W + 1.5, TUNNEL_HEIGHT = 9;

const box = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) =>
  new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
const cyl = (r, h, x, y, z, rx = 0, rz = 0, r2 = r) =>
  new THREE.CylinderGeometry(r, r2, h, 14).rotateX(rx).rotateZ(rz).translate(x, y, z);
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z);
const cone = (r, h, x, y, z, rx = 0, rz = 0) => new THREE.ConeGeometry(r, h, 10).rotateX(rx).rotateZ(rz).translate(x, y, z);
const merge = (parts) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));

function assemble(parts) {
  const group = new THREE.Group();
  for (const [material, geos] of parts) if (geos.length) group.add(new THREE.Mesh(merge(geos), material));
  return group;
}

const iron = new THREE.MeshStandardMaterial({ color: '#5f676b', metalness: 0.85, roughness: 0.38 });
const ironDark = new THREE.MeshStandardMaterial({ color: '#25292b', metalness: 0.7, roughness: 0.6 });
const black = new THREE.MeshBasicMaterial({ color: '#050505' });

// The doomsday gate: a riveted iron mask whose open, fanged mouth is the
// tunnel entrance. Faces oncoming cars (local -Z). Opening: TUNNEL_HALF wide each side.
export function ironMaskGate(eyeColor = '#39ff6a') {
  const O = TUNNEL_HALF, top = TUNNEL_HEIGHT;
  const plate = [
    box(5.5, top + 2, 4, -(O + 2.75), (top + 2) / 2 - 1, 0), box(5.5, top + 2, 4, O + 2.75, (top + 2) / 2 - 1, 0),
    box(2 * O + 11, 18, 4, 0, top + 9, 0),
    box(2 * O + 5, 4, 4, 0, top + 19, 0.5),
    box(9, 6, 2.4, -(O - 1), top + 3.2, -2.6, 0, 0.25, -0.2), box(9, 6, 2.4, O - 1, top + 3.2, -2.6, 0, -0.25, 0.2),
    box(2.6, 9, 2.4, 0, top + 7, -3.2, 0.12),
    box(13, 2, 2.4, -6.2, top + 12.6, -2.9, 0, 0, 0.16), box(13, 2, 2.4, 6.2, top + 12.6, -2.9, 0, 0, -0.16),
    box(5, 5, 3, -(O + 1.4), 0.8, -2.2, 0, 0, 0.3), box(5, 5, 3, O + 1.4, 0.8, -2.2, 0, 0, -0.3),
  ];
  const trim = [
    box(2 * O + 2, 1, 1.2, 0, top + 0.8, -2.4),
    ...Array.from({ length: 11 }, (_, i) => cone(0.55, 2.2, -O + 1 + (i * (2 * O - 2)) / 10, top - 0.6, -2.4, Math.PI)),
    cone(2, 9, -(O + 1), top + 24, 0, 0, 0.55), cone(2, 9, O + 1, top + 24, 0, 0, -0.55),
    box(2.4, 5, 3, 0, top + 23, 0.5),
    ...Array.from({ length: 14 }, (_, i) => ball(0.45, -O - 3 + (i * (2 * O + 6)) / 13, top + 17.6, -2.1)),
    ...[-1, 1].flatMap((d) => Array.from({ length: 5 }, (_, i) => ball(0.45, d * (O + 4.4), 1 + i * 2.2, -2.1))),
  ];
  const sockets = [box(8, 3, 0.4, -6.2, top + 10.6, -2.1), box(8, 3, 0.4, 6.2, top + 10.6, -2.1)];
  const eyes = new THREE.MeshBasicMaterial({ color: eyeColor });
  const slits = [box(6.4, 1.1, 0.4, -6.2, top + 10.6, -2.35, 0, 0, 0.08), box(6.4, 1.1, 0.4, 6.2, top + 10.6, -2.35, 0, 0, -0.08)];
  return assemble([[iron, plate], [ironDark, trim], [black, sockets], [eyes, slits]]);
}

// A plain portal frame for ordinary tunnels.
export function portal(color, glow) {
  const O = TUNNEL_HALF, top = TUNNEL_HEIGHT;
  const frame = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.2 });
  return assemble([
    [frame, [box(2.6, top + 2, 2.4, -(O + 1.3), top / 2, 0), box(2.6, top + 2, 2.4, O + 1.3, top / 2, 0), box(2 * O + 5.2, 2.6, 2.4, 0, top + 1.2, 0)]],
    [new THREE.MeshBasicMaterial({ color: glow }), [box(2 * O, 0.4, 0.3, 0, top - 0.2, -1.3)]],
  ]);
}

// Original hero statues, about 30 m tall on a plinth. Each faces local -Z.
const HEROES = ['flyer', 'armour', 'shield', 'hammer'];
export const heroKinds = HEROES;

export function heroStatue(kind, { metal = '#9c6b34', glow = '#7fe8ff', toppled = false } = {}) {
  const bronze = new THREE.MeshStandardMaterial({ color: metal, metalness: 0.75, roughness: 0.42 });
  const stone = new THREE.MeshLambertMaterial({ color: '#6d665e' });
  const light = new THREE.MeshBasicMaterial({ color: glow });
  const body = [
    box(1.5, 7, 1.7, -1.05, 3.5, 0), box(1.5, 7, 1.7, 1.05, 3.5, 0),
    box(4.4, 5.6, 2.4, 0, 9.8, 0, 0, 0, 0), box(5.6, 1.4, 2.6, 0, 12.2, 0),
    ball(1.35, 0, 14.4, 0), cyl(0.6, 0.8, 0, 13.1, 0),
  ];
  const glowing = [];
  const arm = (side, angle) => box(1.3, 6, 1.3, side * 3.2 + Math.sin(angle) * 2.6 * side, 12 - Math.cos(angle) * 3, 0, 0, 0, -angle * side);
  if (kind === 'flyer') {
    body.push(arm(1, Math.PI), arm(-1, 0.3), box(5, 10, 0.3, 0, 8.6, 1.6, 0.22));
  } else if (kind === 'armour') {
    body.push(box(5.6, 6.4, 3.2, 0, 9.8, 0), box(2.8, 3, 2.8, 0, 14.5, 0),
      box(1.6, 1.6, 5.2, -3.4, 11, -2.2), box(1.6, 1.6, 5.2, 3.4, 11, -2.2));
    glowing.push(cyl(1, 0.3, 0, 10.6, -1.65, Math.PI / 2), cyl(0.6, 0.3, -3.4, 11, -4.9, Math.PI / 2), cyl(0.6, 0.3, 3.4, 11, -4.9, Math.PI / 2),
      box(2, 0.35, 0.2, 0, 14.8, -1.45));
  } else if (kind === 'shield') {
    body.push(arm(1, 2.6), box(1.3, 4.2, 1.3, -3, 10.6, -1),
      cyl(3.2, 0.5, -3.9, 10, -2.4, Math.PI / 2), new THREE.TorusGeometry(2.1, 0.32, 8, 24).translate(-3.9, 10, -2.7),
      new THREE.TorusGeometry(1, 0.3, 8, 18).translate(-3.9, 10, -2.7));
  } else {
    body.push(arm(1, 2.9), arm(-1, 0.35), box(5, 10, 0.3, 0, 8.6, 1.6, 0.22),
      cyl(0.28, 4.6, 3.9 + 0.6, 17.4, 0, 0, -0.25), box(3.4, 2, 2, 5.1, 19.6, 0, 0, 0, -0.25));
    glowing.push(...[0, 1, 2].map((i) => box(0.25, 2.6, 0.25, 5.6 + i * 0.6, 22 + i * 0.6, 0, 0, 0, 0.5 - i * 0.5)));
  }
  const figure = assemble([[bronze, body], [light, glowing]]);
  const statue = new THREE.Group();
  const plinth = assemble([[stone, [box(10, 3, 10, 0, 1.5, 0), box(11.5, 0.8, 11.5, 0, 3.2, 0)]]]);
  figure.position.y = 3.6;
  if (toppled) {
    figure.rotation.set(Math.PI / 2 - 0.15, 0, 0.3);
    figure.position.set(0, 2.5, 4);
  }
  statue.add(plinth, figure);
  statue.scale.setScalar(1.7);
  return statue;
}

// Easter eggs lying around: a hero's round shield and a hammer in the ground.
export function relics(glow = '#7fe8ff') {
  const steel = new THREE.MeshStandardMaterial({ color: '#b7bcc2', metalness: 0.9, roughness: 0.3 });
  const red = new THREE.MeshStandardMaterial({ color: '#8f1c1c', metalness: 0.6, roughness: 0.4 });
  const shield = assemble([
    [steel, [cyl(6, 0.8, 0, 0, 0, Math.PI / 2), new THREE.TorusGeometry(2.6, 0.5, 8, 28).translate(0, 0, -0.5)]],
    [red, [new THREE.TorusGeometry(4.4, 0.7, 8, 28).translate(0, 0, -0.45)]],
  ]);
  shield.rotation.x = -0.35;
  shield.position.y = 5;
  const hammer = assemble([
    [steel, [box(6, 3.6, 3.6, 0, 1.6, 0)]],
    [new THREE.MeshStandardMaterial({ color: '#4a3524', roughness: 0.8 }), [cyl(0.5, 8, 0, 7.4, 0)]],
    [new THREE.MeshBasicMaterial({ color: glow }), [box(0.3, 5, 0.3, 1.5, 9, 0.5, 0, 0, 0.6), box(0.3, 4, 0.3, -1.4, 8, -0.5, 0, 0, -0.5)]],
  ]);
  hammer.rotation.z = 0.2;
  return { shield, hammer };
}
