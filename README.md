# galyairi.com

Personal site of Gal Yairi. Static site in `public/`, served by a small Node server (`server.js`) on Fly.io, which also runs the game's leaderboard API.

- `public/index.html`, `styles.css`, `main.js` (parallax, timeline, easter eggs), `data.js` (career content), `journey.js` (the pixel-art game).
- `server.js`: static files + `/api/leaderboard` and `/api/run`. Set the `REDIS_URL` secret for a persistent leaderboard; answers are emailed to Gal through FormSubmit.
- Hero portrait: `assets/gal.webp` (cut-out PNG source kept outside the repo).
- Résumé source: `cv/resume.html`, rendered to `assets/Gal-Yairi-CV.pdf`.
- Deploys automatically on every push to `main` through Fly's GitHub integration (app `gal-yairi-site`, region fra).

Run locally: `npm install && npm start`, then open http://localhost:8080.
