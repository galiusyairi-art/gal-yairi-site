# galyairi.com

Personal site of Gal Yairi. Static HTML/CSS/JS served by nginx on Fly.io.

- `index.html`, `styles.css`, `main.js` (parallax, achievements, skill tree, language), `i18n.js` (all copy, EN + HE), `journey.js` (the side-scroller).
- Hero portrait: `assets/gal.webp` (cut-out PNG source kept outside the repo).
- Résumé source: `cv/resume.html`, rendered to `assets/Gal-Yairi-CV.pdf`.
- Deploys automatically on every push to `main` through Fly's GitHub integration (app `gal-yairi-site`, region fra).

Run locally: `python3 -m http.server 8080` in this folder.
