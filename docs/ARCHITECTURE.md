# Architecture

```mermaid
flowchart LR
  Dashboard[React dashboard] --> IPC[Typed Electron preload]
  Dashboard --> HTTP[Authenticated HTTP RPC and SSE]
  IPC --> Bot[Shared bot core]
  HTTP --> Bot
  IPC --> Update[Desktop GitHub release updater]
  Bot --> WA[WhatsApp client and managed Chrome]
  Bot --> Rules[Reply rules and draft queue]
  Rules --> AI[Persona, fixed disclosure and model rotation]
  Bot --> Storage[Disk or Postgres storage]
  AI --> Providers[OpenAI-compatible providers]
```

| Path | Responsibility |
| --- | --- |
| `src/shared` | API contract, state types and callable method validation |
| `src/core` | Settings, personas, reply decisions, AI, draft queue, WhatsApp and browser lifecycle |
| `src/main` | Electron window, tray, startup preferences, encrypted credentials and desktop updates |
| `src/preload` | The context-isolated dashboard bridge |
| `src/server` | Dashboard and cookies over HTTP, SSE, and Postgres persistence |
| `src/renderer` | One React dashboard for Electron and browsers |
| `assets/update` | Helpers that swap installed packages after Electron exits |
| `assets/installer.nsh` | Setup step that removes old copies after installing |
| `test` | Vitest coverage and Playwright smoke tests |

The core evaluates the global switch, self-chat setting, private lists, group settings, per-chat overrides and quiet hours. It checks for a direct AI identity question before requesting a model reply, and limits memory, concurrent replies per chat and provider retries. Automatic replies recheck rules before sending. Drafts wait for explicit approval.

Desktop stores JSON and local WhatsApp auth in Electron’s data directory and uses safeStorage for provider keys. Server stores files in `DATA_DIR` by default. With Postgres, settings and drafts are JSONB, and the RemoteAuth backup transfers in chunks. Personal personas remain in the data directory in both modes. Settings writes and draft mutations are serialized by the bot.
