# Deployment and Portal Packaging

Highway Pursuit is a static site: `npm run build` writes everything to `dist/`.
`vite.config.ts` sets `base: './'`, so the same build works at a domain root or in any
subfolder (for example `https://user.github.io/highway-pursuit/` or a portal upload path).
Fonts are rewritten to relative URLs by Vite, and `index.html` uses `./assets/...`.

## GitHub Pages (manual workflow)

A workflow is included at `.github/workflows/deploy.yml`. It runs only when started by hand
(`workflow_dispatch`) so that a normal push cannot deploy without approval.

To enable it the first time:

1. In the GitHub repository, open **Settings → Pages** and set **Source** to
   **GitHub Actions**.
2. Open **Actions → Deploy to GitHub Pages → Run workflow** on the `main` branch.
3. The workflow runs `npm ci`, `npm run build`, `npm test` and uploads `dist/` with the
   official `actions/deploy-pages` action.

The public URL is `https://<user>.github.io/highway-pursuit/`.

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
Practices 100, SEO 100. The live GitHub Pages URL has not been published yet.

## Checklist after each deploy

- Open the site at the public URL and confirm the menu loads without console errors or
  failed network requests.
- Start a run: menu → countdown → run → pause → resume → game over → Retry.
- Reload the page and confirm settings, best score and Pursuit Points persist.
- Confirm the build has no source maps (`dist/` contains only JS, CSS, fonts, SVG and text).
