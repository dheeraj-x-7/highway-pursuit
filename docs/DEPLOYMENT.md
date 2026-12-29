# Deployment and Portal Packaging

Highway Pursuit is a static site: `npm run build` writes everything to `dist/`.
`vite.config.ts` sets `base: './'`, so the same build works at a domain root or in any
subfolder (for example `https://user.github.io/highway-pursuit/` or a portal upload path).
Fonts are rewritten to relative URLs by Vite, and `index.html` uses `./assets/...`.

## GitHub Pages (manual workflow)

A workflow is included at `.github/workflows/deploy.yml`. It runs only when started by hand
(`workflow_dispatch`) so that a normal push cannot deploy without approval.

GitHub Pages on the free plan needs a public repository. The repository
`dheeraj-x-7/highway-pursuit` is public, Pages is enabled with source **GitHub Actions**,
and the site is live at https://dheeraj-x-7.github.io/highway-pursuit/ (workflow run
52458136825, commit `09e9d73`).

To deploy a new version (first-time setup is already done):

1. Open **Actions → Deploy to GitHub Pages → Run workflow** on the `main` branch.
2. The workflow runs `npm ci`, `npm test`, `npm run build` and uploads `dist/` with the
   official `actions/deploy-pages` action.

Command-line alternative (requires GitHub CLI login with repository rights):

```bash
gh workflow run deploy.yml --ref main
gh run watch
```

## Any static host

Upload the contents of `dist/` (not the folder itself) to any HTTPS static host, portal
uploader or CDN. No server code, environment variables or rewrites are needed.

## Portal package

The portal zip contains only the contents of `dist/`:

- `index.html`
- `assets/` (hashed JS and CSS)
- `fonts/` (self-hosted WOFF2 and OFL license texts)
- `favicon.svg`
- `assets/CREDITS.md`

Build the zip from the repository root:

```powershell
Compress-Archive -Path dist/* -DestinationPath release/highway-pursuit-v1.0.0-portal.zip -Force
```

Portal description and credits text: [PORTAL_PACKAGE.md](PORTAL_PACKAGE.md).
Release notes: [RELEASE_NOTES_V1.md](RELEASE_NOTES_V1.md).

## Verified locally (2026-12-29)

The portal zip was extracted and served from the `/game/` subfolder on a local static
server. Results: load to menu 1.23 s, fonts and MIME types correct, no console errors or
failed requests, full Play → pause → resume → game over → Retry loop passed, and save data
persisted after reload. Lighthouse 12.6 desktop: Performance 93, Accessibility 92, Best
Practices 100, SEO 100.

## Verified on the live GitHub Pages URL (2026-12-29)

Headless Chrome (1366×768) on https://dheeraj-x-7.github.io/highway-pursuit/:

- `index.html`, JS, CSS and WOFF2 fonts returned 200 with correct MIME types
  (`font/woff2`, `application/javascript`, `text/css`).
- Menu loaded with Chakra Petch and Inter loaded, version `v1.0.0`, no `window.__game`,
  no console errors, no page errors, no failed requests, no 4xx/5xx responses.
- Full loop passed: Play → countdown `3` → run → Escape pause (distance frozen) → Resume
  → countdown `1` → Busted (626 m, +11 PP) → Retry → countdown `3` → pause → Quit to Main
  Menu. A second run ended at 1.2 km with score 1,386 and 13 PP.
- Menu stats and the `highway-pursuit:save` entry in `localStorage` were identical after a
  page reload.
- Not checked on the live site: Firefox, Edge, a real phone, audio output (headless Chrome
  ran muted), Lighthouse score on the public URL.

## Checklist after each deploy

- Open the site at the public URL and confirm the menu loads without console errors or
  failed network requests.
- Start a run: menu → countdown → run → pause → resume → game over → Retry.
- Reload the page and confirm settings, best score and Pursuit Points persist.
- Confirm the build has no source maps (`dist/` contains only JS, CSS, fonts, SVG and text).
