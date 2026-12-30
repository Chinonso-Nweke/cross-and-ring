# Cross & Ring

Tic-tac-toe in the browser. No sign-up, no ads, installable on a phone.

- **Computer**: easy (random), medium (wins and blocks), unbeatable (minimax, tested against every possible game).
- **Pass and play**: two people, one phone.
- **Online**: create a room, send the link. Rooms live in server memory for 2 hours and hold only a board and two random tokens.

## Run
- Front end: serve `public/`. Put the API address in `public/config.js` (`window.TTT_API`). Without it, online play is hidden.
- API: `cd server && npm install && SITE_URL=https://your-site node index.js`. No database or secrets needed.
- Tests: `node tests/logic.test.js`, `cd server && node test.js`, and `node tests/ui.test.js` (Playwright; serve `public/` on :3600 and the API on :3601 with `SITE_URL=http://localhost:3600`).
