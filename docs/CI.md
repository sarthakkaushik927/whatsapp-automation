# CI and release pipeline

Workflows: `.github/workflows/release.yml` (build and release) and `.github/workflows/pages.yml` (website).

```mermaid
flowchart TD
    Push[Push to main or PR] --> Win[Windows x64 NSIS]
    Push --> Mac[macOS universal DMG]
    Push --> Linux[Linux x64 AppImage]
    Win --> Publish[Publish latest release on main]
    Mac --> Publish
    Linux --> Publish
    Publish --> Cleanup[Delete earlier CI releases, tags and this run's artifacts]
    Push --> Pages[Pages workflow: deploy site/ on main]
```

Each shard runs `corepack pnpm install --frozen-lockfile`, then `corepack pnpm test:ci` (Oxlint, tsc, Vitest,
build, wiring check), packages with electron-builder, and runs `scripts/check-bundle.ts` on the package.

| Platform | Asset (stable name) |
| --- | --- |
| Windows x64 | `StandIn-Setup.exe` |
| macOS universal | `StandIn-macOS.dmg` |
| Linux x64 | `StandIn-Linux.AppImage` |

Download links always use `https://github.com/sarthakkaushik927/whatsapp-automation/releases/latest/download/<asset>`.

All three shards must pass before publishing. The publish job checks that its commit is still the head of
`main`, creates a draft release with the three assets, marks it latest, deletes earlier `-ci.` releases and
their tags, and deletes this run's artifacts. Pull requests build and test without publishing. Packages are
unsigned.

## Lessons carried over from Tele2Drive

- pnpm 12 fails when a dependency build script is neither allowed nor denied: list each in `allowBuilds`.
- The macOS universal build needs `mac.x64ArchFiles` for files that are identical in both architectures.
