import { TRACKS, getTrack, wrap } from './shared/track.js';
import { TICK, LAPS, LEFT, RIGHT, BRAKE, BOOST, stepCar, createCar, raceDistance } from './shared/physics.js';
import { createScene, place, PLAYER_COLORS as COLORS } from './scene.js';
import { CARS, makeCar, carPictures } from './cars.js';
import { unlockAudio, setMuted, setMusic, setEngine, play } from './audio.js';

const $ = (id) => document.getElementById(id);
const view = createScene($('view'));
let track = TRACKS[0];
view.setTrack(track);
let myModel = Math.min(CARS.length - 1, Number(localStorage.getItem('turboCar')) || 0);
const touchDevice = matchMedia('(pointer: coarse)').matches;

let ws = null;
let myId = null;
let room = null;
const cars = new Map(); // id -> { mesh, net, at, show }
let me = null;          // predicted state of own car
let prev = null;        // state one tick earlier, for smooth drawing
let offset = { s: 0, x: 0, h: 0 }; // leftover prediction error, faded out
let pending = [];       // inputs the server hasn't confirmed yet
let unsent = [];
let seq = 0;
let racing = false;
let finishTime = 0;
let raceTime = 0;
let latency = 0.05;     // one-way, seconds
let lapShown = 1;

// ---------- network ----------

function connect(then) {
  if (ws && ws.readyState === 1) return then();
  $('error').textContent = 'Connecting… (a sleeping free server can take a minute)';
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onopen = () => { $('error').textContent = ''; ping(); then(); };
  ws.onmessage = (e) => handle(JSON.parse(e.data));
  ws.onclose = () => {
    ws = null;
    reset();
    $('error').textContent = 'Connection lost. Create or join again.';
  };
}
const send = (msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const ping = () => send({ t: 'ping', at: performance.now() });
setInterval(ping, 2000);

function handle(msg) {
  if (msg.t === 'pong') {
    const rtt = performance.now() - msg.at;
    latency = latency * 0.7 + (rtt / 2000) * 0.3;
    $('ping').textContent = `${Math.round(rtt)} ms`;
  } else if (msg.t === 'error') {
    $('error').textContent = msg.message;
  } else if (msg.t === 'joined') {
    myId = msg.id;
    history.replaceState(null, '', `?room=${msg.code}`);
  } else if (msg.t === 'room') {
    room = msg;
    setTrack(getTrack(msg.track));
    syncCars();
    renderRoom();
  } else if (msg.t === 'countdown') {
    beginRace(msg.seconds);
  } else if (msg.t === 'go') {
    racing = true;
    flash('GO!', 900);
    play('go');
  } else if (msg.t === 's') {
    snapshot(msg);
  } else if (msg.t === 'results') {
    showResults(msg.list);
  }
}

function snapshot(msg) {
  raceTime = msg.time;
  for (const [id, s, x, h, vy, v, meter, pad, stun, ack, finish, fall, side, slick, t] of msg.cars) {
    const state = { s, x, h, vy, v, meter, pad, stun, fall, side, slick, t };
    const car = cars.get(id);
    if (!car) continue;
    car.net = state;
    car.at = performance.now();
    car.finish = finish;
    if (id !== myId) continue;
    finishTime = finish;
    // Rewind to the server's state and replay what it hasn't processed yet.
    while (pending.length && pending[0].q <= ack) pending.shift();
    const before = me;
    me = { ...state };
    const others = otherStates();
    for (const p of pending) stepCar(track, me, p.k, others);
    if (before) {
      for (const key of ['s', 'x', 'h']) offset[key] += before[key] - me[key];
      if (Math.abs(offset.s) > 15) offset = { s: 0, x: 0, h: 0 };
      prev = { ...prev, s: prev.s - (before.s - me.s), x: prev.x - (before.x - me.x), h: prev.h - (before.h - me.h) };
    } else {
      prev = { ...me };
    }
  }
}

// Where other cars most likely are right now.
function otherStates() {
  const out = [];
  for (const [id, car] of cars) {
    if (id === myId || !car.net || car.finish || car.net.fall) continue;
    const age = racing ? Math.min(0.3, (performance.now() - car.at) / 1000 + latency) : 0;
    out.push({ ...car.net, s: car.net.s + car.net.v * age });
  }
  return out;
}

// ---------- room and race flow ----------

function syncCars() {
  const ids = new Set(room.players.filter((p) => p.racing).map((p) => p.id));
  for (const [id, car] of cars) {
    if (!ids.has(id)) { view.remove(car.mesh); cars.delete(id); }
  }
  for (const p of room.players) {
    if (!p.racing || cars.has(p.id)) continue;
    const mesh = makeCar(p.model, p.id === myId ? null : p.name, COLORS[p.color % COLORS.length]);
    view.add(mesh);
    cars.set(p.id, { mesh, net: null, at: 0, show: null, finish: 0 });
  }
}

function clearCars() {
  for (const car of cars.values()) view.remove(car.mesh);
  cars.clear();
}

function beginRace(seconds) {
  clearCars(); // colours or shapes may belong to different people now
  me = prev = null;
  offset = { s: 0, x: 0, h: 0 };
  pending = [];
  unsent = [];
  seq = 0;
  racing = false;
  finishTime = raceTime = 0;
  lapShown = 1;
  $('results').hidden = true;
  $('lobby').hidden = true;
  for (let i = 0; i < seconds; i++) {
    setTimeout(() => {
      if (!room || racing) return;
      flash(String(seconds - i), 900);
      play('beep');
    }, i * 1000);
  }
}

let flashTimer;
function flash(text, ms) {
  $('big').textContent = text;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { $('big').textContent = ''; }, ms);
}

function item(name, color, note) {
  const li = document.createElement('li');
  const dot = document.createElement('i');
  dot.style.background = COLORS[color % COLORS.length];
  const small = document.createElement('small');
  small.textContent = note;
  li.append(dot, name, small);
  return li;
}

function renderRoom() {
  const mine = room.players.find((p) => p.id === myId);
  const host = room.host === myId;
  const inRace = (room.phase === 'racing' || room.phase === 'countdown') && mine?.racing;
  $('menu').hidden = true;
  $('lobby').hidden = !(room.phase === 'lobby' || ((room.phase === 'racing' || room.phase === 'countdown') && !mine?.racing));
  if (room.phase !== 'results') $('results').hidden = true;
  $('hud').hidden = room.phase === 'lobby' || room.phase === 'results';
  $('touch').hidden = !(inRace && touchDevice);
  $('roomcode').textContent = room.code;
  const model = mine?.model ?? myModel;
  [...$('cars').children].forEach((c, i) => c.setAttribute('aria-pressed', i === model));
  [...$('tracks').children].forEach((c) => {
    c.setAttribute('aria-pressed', c.dataset.id === room.track);
    c.disabled = !host || room.phase !== 'lobby';
  });
  $('trackhint').textContent = host ? '' : '(the host picks)';
  $('garage').hidden = !host;
  $('players').replaceChildren(...room.players.map((p) =>
    item(p.name, p.color, [CARS[p.model].name, p.id === room.host ? 'host' : '', p.id === myId ? 'you' : ''].filter(Boolean).join(' · '))));
  const enough = room.players.length >= 2;
  $('start').hidden = !host || room.phase !== 'lobby';
  $('start').disabled = !enough;
  $('lobbyinfo').textContent = room.phase !== 'lobby' ? 'Race in progress. You join the next one.'
    : !enough ? 'Waiting for friends (2–6 racers)…'
      : host ? '' : 'Waiting for the host to start…';
  $('rematch').hidden = !host;
  $('rematch').disabled = !enough;
  $('rematchinfo').textContent = !enough ? 'Waiting for another racer…' : host ? '' : 'Waiting for the host to start a rematch…';
}

const timeText = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

function showResults(list) {
  racing = false;
  $('big').textContent = '';
  $('warning').textContent = '';
  const won = list[0]?.id === myId;
  $('winner').textContent = won ? '🏆 You win!' : `🏆 ${list[0]?.name ?? 'Nobody'} wins!`;
  $('standings').replaceChildren(...list.map((p, i) =>
    item(`${i + 1}. ${p.name}`, p.color, p.time === null ? 'did not finish' : timeText(p.time))));
  $('results').hidden = false;
  play('win');
}

function reset() {
  room = null;
  myId = null;
  racing = false;
  me = prev = null;
  clearCars();
  for (const id of ['lobby', 'results', 'hud', 'touch']) $(id).hidden = true;
  $('menu').hidden = false;
  $('big').textContent = '';
}

// ---------- input ----------

let keys = 0;
const KEYMAP = {
  ArrowLeft: LEFT, KeyA: LEFT, ArrowRight: RIGHT, KeyD: RIGHT,
  ArrowDown: BRAKE, KeyS: BRAKE, Space: BOOST, ArrowUp: BOOST, KeyW: BOOST,
};
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || !KEYMAP[e.code]) return;
  keys |= KEYMAP[e.code];
  e.preventDefault();
});
addEventListener('keyup', (e) => { if (KEYMAP[e.code]) keys &= ~KEYMAP[e.code]; });
addEventListener('blur', () => { keys = 0; });

for (const button of document.querySelectorAll('[data-key]')) {
  const bit = Number(button.dataset.key);
  const set = (down) => (e) => {
    e.preventDefault();
    keys = down ? keys | bit : keys & ~bit;
    button.classList.toggle('down', down);
  };
  button.addEventListener('pointerdown', set(true));
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, set(false));
  button.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- menus ----------

const nameInput = $('name');
nameInput.value = localStorage.getItem('turboName') || '';
$('code').value = new URLSearchParams(location.search).get('room') || '';
const playerName = () => {
  localStorage.setItem('turboName', nameInput.value.trim());
  return nameInput.value.trim();
};
addEventListener('pointerdown', unlockAudio);
addEventListener('keydown', unlockAudio);
$('create').onclick = () => connect(() => send({ t: 'create', name: playerName(), model: myModel }));
$('join').onclick = () => {
  const code = $('code').value.trim();
  if (!code) { $('error').textContent = 'Enter the room code.'; return; }
  connect(() => send({ t: 'join', name: playerName(), code, model: myModel }));
};
$('start').onclick = $('rematch').onclick = (e) => { e.target.blur(); send({ t: 'start' }); };
$('garage').onclick = () => send({ t: 'garage' });
for (const b of document.querySelectorAll('.leave')) {
  b.onclick = () => { send({ t: 'leave' }); history.replaceState(null, '', location.pathname); reset(); };
}
$('roomcode').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    $('lobbyinfo').textContent = 'Invite link copied.';
  } catch {
    $('lobbyinfo').textContent = location.href;
  }
};
let musicOn = localStorage.getItem('turboMusic') !== 'off';
const showMusic = () => { $('music').style.opacity = musicOn ? 1 : 0.4; setMusic(musicOn); };
showMusic();
$('music').onclick = (e) => {
  musicOn = !musicOn;
  localStorage.setItem('turboMusic', musicOn ? 'on' : 'off');
  showMusic();
  e.target.blur();
};
let muted = false;
$('mute').onclick = (e) => {
  muted = !muted;
  setMuted(muted);
  e.target.textContent = muted ? '🔇' : '🔊';
  e.target.blur();
};

// ---------- loop ----------

let lastKeys = 0;
function tick() {
  if (!racing || !me) return;
  const k = finishTime ? 0 : keys;
  prev = { ...me };
  const events = stepCar(track, me, k, finishTime ? [] : otherStates());
  pending.push({ q: ++seq, k });
  if (pending.length > 240) pending.shift();
  unsent.push(k);
  if (unsent.length >= 2) {
    send({ t: 'in', q: seq - unsent.length + 1, k: unsent });
    unsent = [];
  }
  for (const e of events) play(e);
  view.update(me.t);
  const pressed = (k & BOOST) && !(lastKeys & BOOST);
  if (pressed && me.meter > 0 && !me.fall) play('boost');
  lastKeys = k;
}

// Top-down outline of a track, fitted into a square canvas.
function outline(t, size) {
  const points = t.samples.filter((_, i) => i % 4 === 0).map((a) => a.p);
  const xs = points.map((p) => p[0]), zs = points.map((p) => p[2]);
  const w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs);
  const scale = (size - 20) / Math.max(w, d);
  const x = (p) => (size - w * scale) / 2 + (p[0] - Math.min(...xs)) * scale;
  const y = (p) => (size - d * scale) / 2 + (p[2] - Math.min(...zs)) * scale;
  const draw = (g, color, width) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    points.forEach((p, i) => (i ? g.lineTo(x(p), y(p)) : g.moveTo(x(p), y(p))));
    g.closePath();
    g.stroke();
  };
  return { x, y, draw };
}

const map = $('map').getContext('2d');
let mapShape = outline(track, 150);

function setTrack(next) {
  if (next === track) return;
  track = next;
  view.setTrack(track);
  mapShape = outline(track, 150);
}

function drawMap() {
  map.clearRect(0, 0, 150, 150);
  mapShape.draw(map, '#ff7a00', 4);
  for (const p of room.players) {
    const car = cars.get(p.id);
    if (!car?.show) continue;
    const w = wrap(track, car.show.s);
    const at = track.samples.findLast((a) => a.s <= w).p;
    map.fillStyle = COLORS[p.color % COLORS.length];
    map.beginPath();
    map.arc(mapShape.x(at), mapShape.y(at), p.id === myId ? 6 : 4, 0, 7);
    map.fill();
    map.strokeStyle = '#fff';
    map.lineWidth = p.id === myId ? 2 : 1;
    map.stroke();
  }
}

// ---------- car and track cards ----------

function card(color, picture, title, subtitle) {
  const b = document.createElement('button');
  b.className = 'card';
  b.style.setProperty('--card', color);
  const brand = document.createElement('b');
  brand.textContent = 'TURBO LOOP';
  const name = document.createElement('span');
  name.textContent = title;
  const note = document.createElement('em');
  note.textContent = subtitle;
  b.append(brand, picture, name, note);
  return b;
}

const pictures = carPictures();
$('cars').replaceChildren(...CARS.map((c, i) => {
  const img = new Image();
  img.src = pictures[i];
  img.alt = '';
  const b = card(c.card, img, c.name, c.tag);
  b.onclick = () => {
    myModel = i;
    localStorage.setItem('turboCar', i);
    send({ t: 'car', model: i });
    b.blur();
  };
  return b;
}));

const THEME_COLORS = { garage: '#2550b8', bedroom: '#b5527a', arcade: '#6a24c9', doom: '#1f6b2c', canyon: '#c0602a', frost: '#3d8fc9' };
$('tracks').replaceChildren(...TRACKS.map((t) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 130;
  const g = canvas.getContext('2d');
  g.lineJoin = 'round';
  const shape = outline(t, 130);
  shape.draw(g, '#fff', 9);
  shape.draw(g, '#ff7a00', 6);
  const b = card(THEME_COLORS[t.theme], canvas, t.name, t.blurb);
  b.dataset.id = t.id;
  b.onclick = () => { send({ t: 'track', id: t.id }); b.blur(); };
  return b;
}));

function drawHud() {
  const mine = cars.get(myId);
  if (!mine?.show) return;
  const order = [...cars.entries()].sort(([, a], [, b]) =>
    (a.finish || Infinity) - (b.finish || Infinity) || (b.show?.s ?? 0) - (a.show?.s ?? 0));
  const rank = order.findIndex(([id]) => id === myId) + 1;
  const lap = Math.min(LAPS, Math.max(1, Math.floor(me.s / track.length) + 1));
  if (lap > lapShown) {
    lapShown = lap;
    flash(lap === LAPS ? 'FINAL LAP' : `LAP ${lap}`, 1200);
    play('lap');
  }
  if (finishTime && racing && $('big').textContent !== 'FINISH!') {
    clearTimeout(flashTimer);
    $('big').textContent = 'FINISH!';
  }
  $('warning').textContent = racing && me.fall ? `OFF TRACK! Back in ${Math.ceil(me.fall)}` : '';
  $('place').textContent = `${rank}/${order.length}`;
  $('lap').textContent = `LAP ${lap}/${LAPS}`;
  $('clock').textContent = timeText(finishTime || raceTime);
  $('speed').textContent = `${Math.round(me.v * 6)} km/h`;
  $('boostfill').style.transform = `scaleX(${me.meter})`;
}

let last = performance.now();
let acc = 0;
let idle = 0;
function frame(now) {
  const elapsed = Math.min(1, (now - last) / 1000);
  last = now;
  // Simulate all the time that passed, even if the browser slowed our frames,
  // so a throttled player doesn't drive in slow motion.
  acc += elapsed;
  const dt = Math.min(0.25, elapsed);
  while (acc >= TICK) { acc -= TICK; tick(); }
  const alpha = acc / TICK;

  const fade = Math.exp(-dt * 10);
  offset.s *= fade; offset.x *= fade; offset.h *= fade;

  const others = otherStates();
  let i = 0;
  for (const [id, car] of cars) {
    if (!car.net) continue;
    let target;
    if (id === myId && me) {
      target = {
        s: prev.s + (me.s - prev.s) * alpha + offset.s,
        x: prev.x + (me.x - prev.x) * alpha + offset.x,
        h: prev.h + (me.h - prev.h) * alpha + offset.h,
        fall: me.fall,
        v: me.v, pad: me.pad,
      };
      car.show = target;
    } else {
      const age = racing ? Math.min(0.3, (now - car.at) / 1000 + latency) : 0;
      target = { ...car.net, s: car.net.s + car.net.v * age };
      if (!car.show || Math.abs(car.show.s - target.s) > 20) car.show = { ...target };
      const k = Math.min(1, dt * 12);
      car.show.s += car.net.v * (racing ? dt : 0);
      car.show.s += (target.s - car.show.s) * k;
      car.show.x += (target.x - car.show.x) * k;
      car.show.h += (target.h - car.show.h) * k;
      car.show.v = target.v;
      car.show.pad = target.pad;
      car.show.fall = target.fall;
    }
    const { s, x, h, v, pad, fall } = car.show;
    place(track, car.mesh, s, x, h);
    const u = car.mesh.userData;
    const boosting = !fall && (pad > 0 || v > 58);
    // A tag on a car behind us would hang over our own view.
    if (u.tag) u.tag.visible = s > (cars.get(myId)?.show?.s ?? -Infinity) - 2;
    u.flame.visible = boosting;
    u.flame.scale.z = 1.4 + Math.random() * 0.9;
    for (const w of u.wheels) w.rotation.x += (v * dt) / w.userData.radius;
    u.shadow.position.y = 0.07 - h;
    u.shadow.visible = !fall;
    if (fall) {
      const turned = (3 - fall) * 5;
      u.body.rotation.set(turned, turned * 0.6, turned * 0.8);
    } else u.body.rotation.set(h > 0 ? -0.12 : 0, 0, 0);
    i++;
  }

  const mine = cars.get(myId)?.show;
  const boosting = !!mine && racing && !mine.fall && (mine.pad > 0 || mine.v > 58);
  if (mine) {
    view.chase(mine.s, mine.fall ? 0 : mine.x, boosting, dt);
    drawHud();
  } else {
    // Menu or waiting: fly slowly round the track (or follow the leader).
    const leader = others.reduce((a, b) => (!a || b.s > a.s ? b : a), null);
    idle += dt * 18;
    view.chase(leader ? leader.s : idle, 0, false, dt);
  }
  if (room && !$('hud').hidden) drawMap();
  $('speedlines').style.opacity = boosting ? 1 : 0;
  $('speedlines').style.transform = boosting ? `rotate(${Math.random() * 7}deg) scale(1.5)` : '';
  $('boostglow').style.opacity = boosting ? 1 : 0;
  setEngine(mine ? mine.v : 0, boosting, !!mine && $('results').hidden);
  if (!racing && !me) view.update((idle / 18) * 60);
  view.render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Used by the browser tests to inspect the game.
window.turbo = {
  state: () => ({ me, racing, finishTime, pending: pending.length, offset, cars: cars.size, total: raceDistance(track), track: track.id, ...view.stats() }),
  press: (k) => { keys = k; },
};
