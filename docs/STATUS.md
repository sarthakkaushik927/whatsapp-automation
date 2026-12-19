# Verification status

Last updated: 2026-12-19.

## Verified (mocked or offline)

- `corepack pnpm test:ci` passes on Windows (Node 24.18): Oxlint, `tsc --noEmit` (TypeScript 7.1), 17 Vitest tests, renderer/main/preload/server builds and the wiring check.
- Playwright, 8 of 8 on Windows with a loopback mock AI provider (no real key, no WhatsApp): first-run notice gate, reply rules persistence, persona creation, AI-assisted persona edit and preview, key entry with model fetch and selection, local server sign-in and settings, update action, Windows update helper commit and rollback.
- GitHub Actions on `main` (run 50483715719): Windows x64 NSIS package built and passed the bundle check. The Docker smoke test built the image and exercised sign-in and an authenticated RPC. The Pages workflow deployed `site/`.
- Website: `scripts/check-site.ts` passes; pages render in Chrome at 1440 and 390 px with no console or HTTP errors and no horizontal overflow.
- New logo renders in the dashboard header; the window, taskbar, tray and installer use `assets/icon.ico` / `assets/icon.png`.

## CI release (run 50484891631, commit 668adcc)

- All three shards passed lint, typecheck, unit tests, Playwright (8 specs), packaging and the bundle check: Windows x64 NSIS, macOS universal DMG, Linux x64 AppImage.
- Published release v0.1.2 as the only release. The `releases/latest/download/` links for all three installers return 200.
- The earlier macOS/Linux failures (lazy Electron download race, no keyring on the Linux runner) are fixed.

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
