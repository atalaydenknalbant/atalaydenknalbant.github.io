# Automatic Publications

The scheduled GitHub workflow runs daily at 05:18 UTC. It refreshes the Google Scholar author list through SerpApi when the saved cache is at least 5 days old. A push to main only tests and deploys the committed files. Local preview and page views never issue SerpApi calls.

For a live check, run the Update Portfolio Stats workflow manually on main with `refresh_scholar` enabled. It bypasses the local and SerpApi author caches, uses API credits, and fails visibly if the lookup fails. The scheduled run still uses the 5 day guard. A manual refresh does not refetch previously completed citation details.

## Data flow

1. `update-scholar-cache.js` reads the author's paginated listing, up to 100 items per page. The repository secret `SERPAPI_KEY` is required for a live refresh. Failed or malformed responses retain the previous data with a 5 day retry guard.
2. `update-publications.js` reconciles the listing with `assets/publications.json`. It checks identifiers, normalized titles, and DOIs, including records that arrive without an increase in total paper count. A journal or conference version takes precedence over a matching preprint. A changed venue or identifier triggers a new detail check. Curated entries keep their local captions, images, and links.
3. The updater queries at most 10 new citation details per run. Cached details are reused. Failed requests wait 5 days before another attempt. Listings without a venue remain pending until details supply a venue or identify a preprint. Clearly labeled theses and dissertations are excluded. Set `status` to `excluded` in the catalog for a manual exclusion.
4. Titles, venues, publisher names, DOI strings, and primary links mentioning arXiv, bioRxiv, medRxiv, preprints, or working papers go under Preprints. Other eligible records go under Publications. This is a metadata classification, not independent verification of peer review.
5. The generator sorts the catalog by year into the `AUTO-PUBLICATIONS` and `AUTO-PREPRINTS` markers of `index.html`. The empty preprint section stays hidden. A publisher figure, when available, is shown only when Figure is selected. Blocked downloads do not prevent the paper and citation from rendering.
6. `assets/scholar-stats.json` retains the latest author listing and counts published papers separately from preprints. The catalog keeps previously imported works if a listing temporarily omits them. A paper listed only on a CV is not inserted automatically.

## Local verification

Run `npm ci` and `npm test`. The tests use local fixtures and do not require credentials. Run `node scripts/update-publications.js` for a catalog sync only when new detail lookups and publisher downloads are intended. To regenerate just the HTML without network requests use the exported `renderHtml` function with the current catalog.

Keep the repository secret out of HTML, public JSON, and logs. The Pages deployment stages only public assets, HTML, CSS, and browser scripts. The optional official resume PDF is ignored by Git and served only in local development.
