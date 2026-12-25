# Verification status

Last updated: 2026-12-25.

## Verified (mocked or offline)

- `corepack pnpm test:ci` passes on Windows (Node 24.18): Oxlint, `tsc --noEmit` (TypeScript 7.1), 17 Vitest tests, renderer/main/preload/server builds and the wiring check.
- Playwright, 8 of 8 on Windows with a loopback mock AI provider (no real key, no WhatsApp): first-run notice gate, reply rules persistence, persona creation, AI-assisted persona edit and preview, key entry with model fetch and selection, local server sign-in and settings, update action, Windows update helper commit and rollback.
- GitHub Actions on `main` (run 50483715719): Windows x64 NSIS package built and passed the bundle check. The Docker smoke test built the image and exercised sign-in and an authenticated RPC. The Pages workflow deployed `site/`.
- Website: `scripts/check-site.ts` passes; pages render in Chrome at 1440 and 390 px with no console or HTTP errors and no horizontal overflow.
- New logo renders in the dashboard header; the window, taskbar, tray and installer use `assets/icon.ico` / `assets/icon.png`.

## Windows update fixes (after v0.1.7)

Tested on Windows 11 with packaged builds under a separate app ID, install folder and profile, updating from a local release server.

- v0.1.5: the in-app update never installs, records no result and restarts nothing (2 of 2 runs). These users must run the latest Setup once.
- v0.1.6 and v0.1.7: if the old process does not exit, the helper gave up after 20 seconds, installed nothing and restarted nothing. This happened by itself in 1 of 13 runs (cause of the hang unknown) and every time with a forced hang. The app now forces its own exit, and the helper stops the old process, retries a busy folder, and always restarts a working version with the reason shown in Settings.
- Old copies: interrupted updates left `.standin-stage-*` folders, Setup left a copy of itself in `%LOCALAPPDATA%\stand-in-updater`, and Windows Settings kept listing the old version. The app and Setup now clear all three.
- Checked with the fixed build: 12 of 12 repeated updates; Chrome running; a file held open; a new version that crashes at start; a missing, silent or killed helper; Setup over a running copy and over an older version; clean-up at the next start.
- Open: in one forced-hang run the helper ended without an error after it had moved the new version into place, so nothing restarted. It did not recur in 20 further runs. Starting Stand-In opens the new version and clears the leftovers.
- An update is carried out by the helper of the version being replaced, so the first update from v0.1.6 or v0.1.7 can still hit the old fault.
- Not verified: the macOS and Linux helper with a real app (only with stand-in scripts), and an update from a published release.

## CI release (v0.1.6, commit eddfdf8)

- All three shards passed lint, typecheck, 35 unit tests, 10 Playwright specs, packaging and the bundle check (fail-fast matrix). v0.1.6 is the only release.
- Fixed from a real user run of v0.1.5 on Windows: (1) WhatsApp failed to start after an update because loading the saved session exceeded the 12 s protocol timeout; limits raised, real error shown, automatic retries that re-detect the browser. (2) The in-app update never installed and the app did not restart: the PowerShell helper was killed when Electron exited. Reproduced in isolation and fixed by launching it through `cmd start`; covered by a Playwright test.
- New: fall back to other models when the selected ones are rate-limited (setting, on by default).
- Not yet verified live: an in-app update from v0.1.6 to a later version, and a saved-session start after that update.

## Not verified (needs a real device or account)

- Real WhatsApp QR pairing, receiving and replying, groups and self chat.
- Real AI provider replies (Groq, OpenAI, OpenRouter, Ollama, LM Studio).
- Installing and running the macOS DMG and Linux AppImage on real machines; in-app updates from a published release.
- Postgres storage and RemoteAuth session restore (optional server feature).
- Local Docker: the Docker daemon on this machine returns HTTP 500, so only the CI smoke test covers the image.

## TODO

- Google Search Console: the URL-prefix property `https://sarthakkaushik927.github.io/whatsapp-automation/` is verified (meta tag in `site/index.html`). The submitted sitemap shows "Couldn't fetch", although `sitemap.xml` returns 200 with valid XML to Googlebot. Recheck in a few days; if it still fails, submit `sitemap.txt` (also live), and use URL inspection → Test live URL on the sitemap. Ignore the stray `/sitemap.xml` entry (domain root, 404).
- Decide whether to delete the unused `gh-pages` branch (Pages now deploys from `site/` via Actions).
- Run the live checks listed under "Not verified" (WhatsApp QR, real AI replies, Chrome cleanup on quit).
