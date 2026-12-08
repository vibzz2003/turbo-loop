// Rooms and the authoritative race simulation.
import { TICK, createCar, stepCar, raceDistance } from '../public/shared/physics.js';
import { TRACKS, getTrack } from '../public/shared/track.js';

export const CAR_MODELS = 9;

const MAX_PLAYERS = 6;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const FINISH_GRACE = 15;   // seconds others get after the winner finishes
const IDLE_TICKS = 60;     // no input for this long: the car coasts on its own
const MAX_QUEUE = 180;

const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const round = (n) => Math.round(n * 1000) / 1000;
const isModel = (m) => Number.isInteger(m) && m >= 0 && m < CAR_MODELS;

export function attachGame(wss, { countdown = 3 } = {}) {
  const rooms = new Map();
  let nextId = 1;

  const broadcast = (room, msg) => {
    const data = JSON.stringify(msg);
    for (const p of room.players) if (p.ws.readyState === 1) p.ws.send(data);
  };

  const roomState = (room) => broadcast(room, {
    t: 'room', code: room.code, phase: room.phase, track: room.track.id, host: room.players[0]?.id,
    players: room.players.map((p) => ({ id: p.id, name: p.name, color: p.color, model: p.model, racing: !!p.car })),
  });

  function newCode() {
    let code;
    do {
      code = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    } while (rooms.has(code));
    return code;
  }

  function join(ws, room, name, model) {
    const used = new Set(room.players.map((p) => p.color));
    let color = 0;
    while (used.has(color)) color++;
    const player = { id: nextId++, ws, name, color, model, car: null };
    room.players.push(player);
    ws.room = room;
    ws.player = player;
    send(ws, { t: 'joined', id: player.id, code: room.code });
    roomState(room);
  }

  function leave(ws) {
    const { room, player } = ws;
    if (!room) return;
    ws.room = ws.player = null;
    room.players = room.players.filter((p) => p !== player);
    if (!room.players.length) rooms.delete(room.code);
    else {
      roomState(room);
      if (room.phase === 'racing') checkOver(room);
    }
  }

  function startRace(room) {
    room.phase = 'countdown';
    room.wait = Math.round(countdown / TICK);
    room.time = 0;
    room.ticks = 0;
    room.firstFinish = null;
    room.players.forEach((p, i) => {
      p.car = createCar(i);
      p.queue = [];
      p.ack = 0;
      p.next = 1;
      p.credit = 0;
      p.idle = 0;
      p.finish = null;
    });
    broadcast(room, { t: 'countdown', seconds: countdown });
    roomState(room);
    snapshot(room);
  }

  function snapshot(room) {
    broadcast(room, {
      t: 's',
      time: round(room.time),
      cars: room.players.filter((p) => p.car).map((p) => {
        const c = p.car;
        return [p.id, round(c.s), round(c.x), round(c.h), round(c.vy), round(c.v),
          round(c.meter), round(c.pad), round(c.stun), p.ack, p.finish === null ? 0 : round(p.finish),
          round(c.fall), c.side, round(c.slick), c.t];
      }),
    });
  }

  function advance(room, p, input) {
    const others = room.players.filter((o) => o !== p && o.car && o.finish === null && !o.car.fall).map((o) => o.car);
    stepCar(room.track, p.car, input, p.finish === null ? others : []);
    if (p.finish === null && p.car.s >= raceDistance(room.track)) {
      p.finish = room.time;
      room.firstFinish ??= room.time;
    }
  }

  function tickRoom(room) {
    if (room.phase === 'countdown') {
      if (--room.wait <= 0) {
        room.phase = 'racing';
        broadcast(room, { t: 'go' });
        roomState(room);
      }
      return;
    }
    if (room.phase !== 'racing') return;
    room.time += TICK;
    for (const p of room.players) {
      if (!p.car) continue;
      // One input per tick on average (so a client can't speed up time), with
      // room to catch up after a network stall.
      p.credit = Math.min(p.credit + 1, IDLE_TICKS);
      if (p.queue.length) {
        p.idle = 0;
        let n = p.queue.length > 6 ? 2 : 1;
        while (n-- > 0 && p.queue.length && p.credit >= 1) {
          p.credit--;
          advance(room, p, p.queue.shift());
          p.ack++;
        }
      } else if (++p.idle > IDLE_TICKS) {
        p.credit = 0;
        advance(room, p, 0);
      }
    }
    if (++room.ticks % 3 === 0) snapshot(room); // 20 per second
    checkOver(room);
  }

  function checkOver(room) {
    const racers = room.players.filter((p) => p.car);
    const allDone = racers.every((p) => p.finish !== null);
    const timedOut = room.firstFinish !== null && room.time - room.firstFinish > FINISH_GRACE;
    if (racers.length && !allDone && !timedOut && room.time < 600) return;
    room.phase = 'results';
    racers.sort((a, b) => (a.finish ?? Infinity) - (b.finish ?? Infinity) || b.car.s - a.car.s);
    snapshot(room);
    broadcast(room, {
      t: 'results',
      list: racers.map((p) => ({ id: p.id, name: p.name, color: p.color, model: p.model, time: p.finish === null ? null : round(p.finish) })),
    });
    roomState(room);
  }

  function onMessage(ws, msg) {
    if (msg.t === 'ping') return send(ws, { t: 'pong', at: msg.at });
    if (msg.t === 'create' || msg.t === 'join') {
      if (ws.room) return;
      const name = String(msg.name ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 14) || 'Racer';
      const model = isModel(msg.model) ? msg.model : 0;
      if (msg.t === 'create') {
        const room = { code: newCode(), players: [], phase: 'lobby', track: TRACKS[0] };
        rooms.set(room.code, room);
        return join(ws, room, name, model);
      }
      const room = rooms.get(String(msg.code ?? '').trim().toUpperCase());
      if (!room) return send(ws, { t: 'error', message: 'No room with that code.' });
      if (room.players.length >= MAX_PLAYERS) return send(ws, { t: 'error', message: 'That room is full.' });
      return join(ws, room, name, model);
    }
    const { room, player } = ws;
    if (!room) return;
    if (msg.t === 'leave') return leave(ws);
    const idle = room.phase === 'lobby' || room.phase === 'results';
    const isHost = room.players[0] === player;
    // Cars and track can only change between races.
    if (msg.t === 'car') {
      if (idle && isModel(msg.model)) { player.model = msg.model; roomState(room); }
      return;
    }
    if (msg.t === 'track') {
      if (idle && isHost && TRACKS.some((t) => t.id === msg.id)) { room.track = getTrack(msg.id); roomState(room); }
      return;
    }
    if (msg.t === 'garage') {
      if (room.phase === 'results' && isHost) {
        room.phase = 'lobby';
        room.players.forEach((p) => { p.car = null; });
        roomState(room);
      }
      return;
    }
    if (msg.t === 'start') {
      if (idle && room.players[0] === player && room.players.length >= 2) startRace(room);
      return;
    }
    if (msg.t === 'in' && room.phase === 'racing' && player.car && Array.isArray(msg.k)) {
      // msg.q numbers the first input, so stale ones from a previous race are ignored.
      if (msg.q !== player.next) return;
      for (const k of msg.k.slice(0, 30)) {
        if (player.queue.length >= MAX_QUEUE) break;
        player.queue.push(k & 15);
        player.next++;
      }
    }
  }

  wss.on('connection', (ws) => {
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (data) => {
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      if (msg && typeof msg === 'object') onMessage(ws, msg);
    });
    ws.on('close', () => leave(ws));
  });

  // Fixed-step loop; timers alone drift too much.
  let last = performance.now();
  let acc = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    acc = Math.min(acc + (now - last) / 1000, 0.25);
    last = now;
    while (acc >= TICK) {
      acc -= TICK;
      for (const room of rooms.values()) tickRoom(room);
    }
  }, 8);

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 20000);

  return () => { clearInterval(loop); clearInterval(heartbeat); };
}
