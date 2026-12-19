# Status

Last updated: 2026-12-19.

## Implemented

- Scaffold: pnpm 12 + Corepack, TypeScript 7, Oxlint, Vite 8, Vitest 5, Electron 45, shared types and API contract.
- Git history rewritten to remove the personal persona (`prompt.txt` and persona lines); `main` force-pushed.

## Verified

- `pnpm install --frozen-lockfile`, `tsc --noEmit` and `oxlint` pass on the scaffold (Windows, Node 24.18).

## Not verified

- Everything below the scaffold (in progress).

## TODO

- Core bot port to TypeScript, personas, honesty rule, providers.
- Electron app, server mode + Docker, React dashboard.
- CI release workflow, Pages site, open-source files.
