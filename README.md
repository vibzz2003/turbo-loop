# Turbo Loop

Multiplayer toy-track racing in the browser (2–6 players, private room codes).
See [projectspecs.md](projectspecs.md).

## Run

    npm install
    npm start        # http://localhost:3000

Friends on the same Wi-Fi can use `http://<your-computer-ip>:3000`.

## Play

Create a room, share the code (tap it to copy an invite link), host picks a track, everyone picks a car, host presses Start.
Steer with arrows or A/D, brake with ↓/S, boost with Space/↑. Phones get touch buttons.

## Test

    npm test                 # includes a full two-player race, about 2 minutes
    npm run bot -- CODE      # adds a computer racer to your room

## Deploy (free, Render)

Push to GitHub, then in Render: New → Blueprint → pick the repo (`render.yaml`).
A free server sleeps when idle; the first visit takes about a minute.
Rooms live in memory, so run a single instance.
