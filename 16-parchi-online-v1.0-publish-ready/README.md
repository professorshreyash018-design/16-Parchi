# 16 Parchi Online — Version 1.0

A responsive, real-time multiplayer web game built with Node.js, Express and Socket.IO.

## What's in this release

- Public and private rooms.
- Random six-character room codes.
- Public room browser.
- Room capacity options: 4, 5, 6, 7 or 8 players.
- Random categories and word sets.
- Server-side, one-by-one dealing.
- Private player hands (the server sends each hand only to its owner).
- Local Show/Hide cards control.
- Simultaneous clockwise passing.
- DHAPP matching check and score updates.
- Host controls and next-round option.
- Responsive layout for desktop and mobile.
- Render deployment configuration and health endpoint.

## Run locally

1. Install Node.js 18 or newer.
2. Extract the ZIP.
3. Open a terminal inside the extracted folder.
4. Run `npm install`.
5. Run `npm start`.
6. Visit `http://localhost:3000`.

## Game rules used in this digital version

This version extends the four-player concept to 4–8 players:
- For N players, the round uses N distinct words, with N copies of each word (N × N parchis total).
- Each player receives N parchis, one at a time.
- Everyone selects one parchi to pass clockwise; passing occurs once all players have selected.
- A player with N matching words can call DHAPP.
- Correct DHAPP: +10 points. Incorrect DHAPP: −2 points (score cannot go below zero).

These are the current digital rules and can be adjusted if your intended traditional rules differ.

## Publish online with Render

This project includes `render.yaml`.

1. Create a Git repository for this project and upload the contents of this folder (not the ZIP itself).
2. Connect that repository to Render using an account managed in accordance with the service's age requirements. If needed, ask a parent or guardian to handle account setup.
3. In Render, choose **New → Blueprint** and select the repository.
4. Review the service settings from `render.yaml` and deploy.
5. When deployment finishes, open the public `onrender.com` URL shown by Render.

Alternative: create a **Web Service** manually with:
- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`
- Health check path: `/health`

Render supports WebSocket connections required by Socket.IO. Its free web services can spin down after 15 minutes without inbound traffic and may take about a minute to wake up. They also have an ephemeral filesystem. This prototype stores rooms and scores in server memory, so active rooms are lost if the service restarts, redeploys or sleeps. Free hosting is useful for a first test, not a guarantee of always-on production service.

## Important before a public launch

This is a deployable release candidate, not a fully production-hardened service:
- Rooms and scores are in memory, not a permanent database.
- There is no login, parental/admin moderation panel, reporting flow, persistent leaderboard, or anti-abuse system.
- A server restart clears rooms and scores.
- Only one server process should be used with this in-memory room system.
- Test with your group before sharing the public link widely.

## Project structure

- `server.js` — multiplayer server and game rules
- `public/index.html` — app page
- `public/styles.css` — responsive design
- `public/app.js` — browser interaction
- `render.yaml` — deployment blueprint
