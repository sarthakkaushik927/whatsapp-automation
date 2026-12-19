# Project rules

- Work inside this repository. The Tele2Drive and original WhatsApp automation checkouts are separate.
- Use Node 24, Corepack and the pinned pnpm. Keep the lockfile in sync. Declare dependency build-script policy in `pnpm-workspace.yaml`.
- Write new application code and tests in TypeScript. Use React and Tailwind in the renderer. Keep deployment and OS handoff scripts in their platform formats.
- Apply SOLID as a design guide. Give modules one responsibility, depend on small interfaces at host boundaries, and keep implementations substitutable. Reuse the shared core, models and adapters where they preserve caller behavior. Add abstractions when there is a concrete second use or a boundary worth testing.
- Keep code readable. Use descriptive names, simple control flow and explicit error handling. Preserve supported stored data and keep updates safe to retry.
- Keep preload allowlisted and typed. Use `contextIsolation: true`, `nodeIntegration: false` and `sandbox: true`. Validate IPC senders in the main process.
- Use Stand-In as the product name and keep the WhatsApp disclaimer in the app, README and site.
- Answer sincere AI-identity questions with a fixed disclosure before calling a model. Cover this rule with tests.
- Bound WhatsApp startup, restart, logout and quit. Clean up the Chrome process tree and avoid active polling while the app is hidden.
- Stage releases separately, verify the downloaded asset, and keep the prior package until the replacement dashboard reports ready.
- Keep dependencies, build output, session files, private personas, dotenv files, keys and private messages out of Git. Review staged paths before every commit.
- Test the areas you changed during development. Run Playwright when a renderer, preload, Electron lifecycle or browser-visible server flow changes. Before pushing, run `corepack pnpm test:ci` and the affected Playwright specs. Let CI run the complete smoke suite on release builds.
- Report mock tests separately from live WhatsApp login, real model use, hosted deployment and installed upgrades. Keep [status](STATUS.md) current.
