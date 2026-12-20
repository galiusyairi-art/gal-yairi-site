# galyairi.com

Personal site of Gal Yairi. Static HTML/CSS/JS served by nginx on Fly.io.

- `index.html`, `styles.css`, `main.js` (parallax, achievements, skill tree, language), `i18n.js` (all copy, EN + HE), `journey.js` (the side-scroller).
- Replace `assets/gal.jpg` with the hero portrait (portrait 3:4, at least 900x1200). Until then a placeholder shows.
- Put the CV at `assets/Gal-Yairi-CV.pdf`.
- Deploys on every push to `main` (GitHub Action, needs the `FLY_API_TOKEN` secret) or through Fly's GitHub integration.

Run locally: `python3 -m http.server 8080` in this folder.
