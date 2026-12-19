# Project rules

- Work inside this repository. Other checkouts (Tele2Drive, the original backup at
  `D:\Coding Language\project\whatsapp-automation`) are separate and must not be changed.
- Use Node 24, Corepack and the pinned pnpm. Keep `pnpm-lock.yaml` in sync; CI installs with
  `--frozen-lockfile`. Declare every dependency build script in `pnpm-workspace.yaml` `allowBuilds`.
- Stay on the latest stable Electron, React, TypeScript, Tailwind, Vite, Vitest, Playwright and Oxlint.
- Write all new code and tests in TypeScript. Renderer: React TSX + Tailwind utilities.
- Keep the preload API small and typed: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`,
  and only the methods in `API_METHODS` (src/shared/api.ts) reach the backend.
- The product name is Stand-In. Do not use the WhatsApp name or logo as the product name or icon.
  Keep the "unofficial, not affiliated, may get your account banned" disclaimer in the app, README and site.
- Honesty rule: when someone sincerely asks whether they are talking to an AI or a bot, the reply says so.
  This is fixed in code, covered by tests, and no persona, retry or fallback may override it.
- Bound everything that can hang: quitting, logout, restarts and Chrome start-up are time-boxed, and Chrome
  is always killed (process tree) on quit. No orphan Chrome processes, no busy polling while hidden in the tray.
- Keep dependencies, build output (`dist/`, `release/`), sessions (`.wwebjs_*`), `data/`, `.env`,
  `personas/local/` and API keys out of Git. Review the staged file list before every commit.
- One commit per coherent change. Write tests for every fix and feature. While working, run the tests for
  the files you changed; run `corepack pnpm test:ci` once before each push.
- Report honestly: mocked/offline tests are not a real WhatsApp login or a real AI reply. List anything
  unverified in docs/STATUS.md.
- Ask the owner before anything outward-facing not already agreed (renaming the repo, posting anywhere).
