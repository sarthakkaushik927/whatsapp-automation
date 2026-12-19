# Verification status

## Verified

- `corepack pnpm test:ci` passed lint, type checking, 17 unit tests, builds, and entry point checks on Windows.
- The Windows x64 NSIS installer built successfully and the packed ASAR passed the bundle check.
- Playwright exercised key entry, model discovery, model selection, mock replies, AI disclosure, desktop setup, persona creation, and local server sign-in and settings.
- The [public website](https://sarthakkaushik927.github.io/whatsapp-automation/) and sitemap returned HTTP 200. It is served from `gh-pages`.

## Pending or environment dependent

- Current Playwright iterations cover the agent editing chat and the Windows swap and rollback helper.
- The local Docker daemon returned HTTP 500. The Docker smoke test and cross-platform packages are configured for the `stand-in/verification` branch.
- Real WhatsApp pairing, live AI credentials, Postgres session restore and updates from a published installer require external access or a test account. Model responses in Playwright use a loopback mock.
