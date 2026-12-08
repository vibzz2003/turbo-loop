# Turbo Loop — project specs (edit anything)

Multiplayer toy-car racing in the browser: bright orange track, loops, jumps, boosts.
All art, sounds and names are original.

## Key choices (confirmed)

- Platform: web, laptop and phone browsers
- Graphics: full 3D (Three.js)
- Players: 2–6 per room
- Controls: auto-accelerate; steer, brake, boost (arrows / WASD / space, touch buttons)

## Game

- Guest name, create a room, share a private code, friends join. Host starts.
- 3-2-1 countdown, 2 laps of a long, wide track (2–3 minutes).
- Track: curves, lane choice, boost pads, jump ramps, loops, a few obstacles.
- Boost meter, filled by boost pads and clean jumps. Slipstream behind another car.
- Bumping slows you a little. Cones, barriers, chicanes, sliding crushers and gates (pass through the moving gap) are solid: you stop and steer round. Oil makes you skid.
- Sharp bends (yellow arrows) have no outer rail: too fast and you fly off, back after 3 s.
- Original theme music, with its own on/off button. No weapons.
- Finish screen with winner and standings, **Rematch** button (same room).
- 9 cars of our own design, picked from collector-style cards; same performance.
- 6 tracks, picked by the host from cards: Garage Grand Prix, Crossover Eight, Loop Frenzy,
  Doomsday Citadel (its own war rig, Doom Warden), Sky Canyon, Frost Peak. Every track has a tunnel.
- Doomsday Citadel: tunnel entrance is an original iron-masked villain's face; statues of original
  heroes and their relics stand beside the track (no Marvel characters, names or likenesses).
- Each track sits in its own room: night garage, bedroom, neon arcade, ruined doomsday world, desert canyon, snowy peak.
- Sounds made in code (Web Audio): engine, boost, jump, bump, countdown, win. Mute button.

## Taken from good racing games

Strong sense of speed, boost and slipstream (arcade racers), obstacle and jump timing
(bike racers), instant rematch, mini-map showing everyone.

## No lag

- Your own car responds immediately on your device (client prediction).
- Other cars are smoothed (interpolation); the server decides positions and the winner.
- Small, fixed-rate network updates; 60 fps drawing; no large downloads.
- Free Render hosting sleeps when idle: the first visit can take about a minute.
  The server region is picked close to you (Singapore for India).

## Tech

Node + `ws` server (authoritative), plain HTML/CSS/JS client, free Render hosting,
GitHub `vibzz2003`, personal Gmail in the repo's local git config.

## Done means

Create room → friend joins by code → race → winner → rematch, with no noticeable lag,
tested with at least two players.

## Not in v1

Accounts, public matchmaking, AI opponents, track editor.
