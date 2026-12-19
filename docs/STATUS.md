# Verification status

Last updated: 2026-12-19.

## Verified (mocked or offline)

- `corepack pnpm test:ci` passes on Windows (Node 24.18): Oxlint, `tsc --noEmit` (TypeScript 7.1), 17 Vitest tests, renderer/main/preload/server builds and the wiring check.
- Playwright, 8 of 8 on Windows with a loopback mock AI provider (no real key, no WhatsApp): first-run notice gate, reply rules persistence, persona creation, AI-assisted persona edit and preview, key entry with model fetch and selection, local server sign-in and settings, update action, Windows update helper commit and rollback.
- GitHub Actions on `main` (run 50483715719): Windows x64 NSIS package built and passed the bundle check. The Docker smoke test built the image and exercised sign-in and an authenticated RPC. The Pages workflow deployed `site/`.
- Website: `scripts/check-site.ts` passes; pages render in Chrome at 1440 and 390 px with no console or HTTP errors and no horizontal overflow.
- New logo renders in the dashboard header; the window, taskbar, tray and installer use `assets/icon.ico` / `assets/icon.png`.

## Failed and fixed (awaiting the next CI run)

- macOS and Linux shards failed in Playwright: Electron 45 downloads its binary lazily and parallel workers raced it (`ETXTBSY`, "Process failed to launch"). CI now downloads it in its own step.
- Linux key-saving tests failed because the runner has no usable keyring and the app correctly refuses unencrypted storage. Unpackaged test runs may now opt in with `STANDIN_TEST_PLAIN_KEYRING=1`; packaged apps still refuse.

## Not verified (needs a real device or account)

- Real WhatsApp QR pairing, receiving and replying, groups and self chat.
- Real AI provider replies (Groq, OpenAI, OpenRouter, Ollama, LM Studio).
- Installing and running the macOS DMG and Linux AppImage on real machines; in-app updates from a published release.
- Postgres storage and RemoteAuth session restore (optional server feature).
- Local Docker: the Docker daemon on this machine returns HTTP 500, so only the CI smoke test covers the image.
