# Contributing to Stand-In

Use Node 24 and Corepack. Run `corepack pnpm install --frozen-lockfile` in this repository.

Read the [coding and testing rules](docs/RULES.md) and [architecture](docs/ARCHITECTURE.md). Run the tests that cover your changes as you work. Before pushing, run `corepack pnpm test:ci` and, when you touched a user-facing flow, run the affected Playwright specs with `corepack pnpm test:ui <spec path>`.

Keep private personas, phone numbers, message logs, session data, database credentials and provider keys out of issues and patches.
