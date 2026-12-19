# Stand-In contributor handoff

Read [project rules](docs/RULES.md), [architecture](docs/ARCHITECTURE.md), [CI and releases](docs/CI.md) and [verification status](docs/STATUS.md).

Use Node 24 and Corepack with the pinned pnpm. During development run the tests for the behavior you change. Before pushing run `corepack pnpm test:ci` and the affected Playwright specs whenever a user-facing flow changes. Keep live WhatsApp sessions, provider keys, and personal personas out of Git.
