# Atalay Denknalbant Portfolio Website

Run `npm ci`, then `npm run dev`. Open the localhost URL printed by the server. Run `npm test` for the offline checks.

The academic CV leads with the profile and publications, followed by education and experience. Contact links are in the profile. The optional `Atalay_Denknalbant_Resume.pdf` belongs in the repository root for local review only. It is ignored by Git, excluded from the Pages artifact, and its link is hidden outside localhost.

Edit the profile, education, and experience in `index.html`. Publication entries are generated from `assets/publications.json`; see [publication sync](scripts/PUBLICATIONS.md). The existing GitHub Actions schedule uses SerpApi and the saved Scholar cache.

`styles.css` controls the layout and wave colors. `script.js` controls navigation, citations, figures, and the experience counter. The portrait renderer and background text are in `scripts/hero-orbit.mjs` and `scripts/ocr-field.js`.
