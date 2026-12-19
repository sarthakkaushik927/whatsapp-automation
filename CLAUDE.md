# Stand-In contributor handoff

Stand-In (repository `sarthakkaushik927/whatsapp-automation`) is a desktop app that answers your WhatsApp
messages with an AI persona you configure. It also runs headless as a Docker image ("server mode").
It is unofficial and not affiliated with WhatsApp or Meta.

Read [project rules](docs/RULES.md), [architecture](docs/ARCHITECTURE.md), [CI and releases](docs/CI.md)
and [status](docs/STATUS.md) before making changes.

## Essentials

- Node 24, pnpm 12 through Corepack (`corepack pnpm install --frozen-lockfile`). Every dependency build
  script must be allowed or denied in `pnpm-workspace.yaml` `allowBuilds`, or install fails.
- TypeScript 7 (`tsc --noEmit`), Oxlint, Vitest, Playwright (Electron), React 19 + Tailwind 4 via Vite,
  esbuild for main/preload/server bundles. All new code and tests are TypeScript.
- `src/shared` is the contract (types, `StandInApi`). `src/core` is the bot and never imports electron,
  express or pg. `src/main` + `src/preload` host it in Electron; `src/server` hosts it over HTTP.
- The AI-disclosure rule in `src/core/ai` is fixed: a sincere "are you an AI/bot?" always gets an honest
  answer. It is not a persona option, and refusal retries and fallback lines must never override it.
- Personal personas live in `personas/local/` (gitignored) or the app's data folder. Never commit them,
  `.env`, `.wwebjs_*` sessions, `data/`, or API keys.

## Commands

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm test:ci     # lint, typecheck, unit tests, build, wiring check
corepack pnpm start       # build and run the desktop app
corepack pnpm server      # build and run server mode (http://localhost:3000)
corepack pnpm test:ui     # Playwright against the built Electron app
corepack pnpm dist        # package for the current OS into release/
```

## Resume checklist

1. `git status`, then the latest GitHub Actions run and release.
2. Read docs/STATUS.md: "not verified" lists what still needs a real WhatsApp/AI run.
3. After each piece of work, update docs/STATUS.md and this file with real verification results.
