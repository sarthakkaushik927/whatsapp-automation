# Architecture

```mermaid
flowchart LR
  subgraph Renderer [Renderer: React + Tailwind]
    UI[Dashboard] --> Client[api client]
  end
  Client -- desktop: preload bridge --> IPC[ipcMain standin:rpc]
  Client -- server: HTTPS + admin key --> HTTP[POST /api/rpc/:method]
  IPC --> Bot
  HTTP --> Bot
  subgraph Core [src/core]
    Bot[createBot: StandInApi] --> Handler[message handler + rules]
    Handler --> AI[AI engine: personas, honesty rule, provider rotation]
    Handler --> WA[WhatsApp manager: whatsapp-web.js + Chrome]
    AI --> Providers[(Groq / OpenAI / OpenRouter / Ollama / LM Studio)]
  end
  WA --> Chrome[[Chrome / Edge / Chromium or downloaded Chrome for Testing]]
```

## Folders

| Path | What it holds |
| --- | --- |
| `src/shared` | Types and the `StandInApi` contract shared by every target. No Node or DOM imports. |
| `src/core` | The bot: settings sanitising, personas, AI engine, reply rules, WhatsApp lifecycle, browser detection/download, process-tree kill. `ports.ts` lists what hosts must provide. |
| `src/main` | Electron main process: window, tray, single instance, login item, IPC, safeStorage secrets, JSON storage in userData, bounded quit. |
| `src/preload` | `contextBridge` exposing `window.standin` (`StandInBridge`). |
| `src/server` | Server mode for Docker: Express, admin-key login cookie, the same API over HTTP plus Server-Sent Events, optional Postgres storage. |
| `src/renderer` | The dashboard (React TSX + Tailwind), built by Vite. Uses the preload bridge or HTTP. |
| `personas/` | Built-in personas (JSON). `personas/local/` is gitignored for your own. |
| `scripts/` | Build (esbuild) and checks, run with Node 24's built-in TypeScript support. |
| `site/` | GitHub Pages landing page. |
| `test/` | Vitest unit tests (`test/unit`) and Playwright Electron tests (`test/ui`). |

## Reply flow

1. whatsapp-web.js emits a message. Self-chat messages carrying the invisible bot marker are ignored.
2. Rules decide: bot enabled, private reply mode (everyone/allowlist/blocklist), group mode and trigger,
   per-chat override (`reply`, persona, send mode, extra rules), quiet hours.
3. The AI engine builds the prompt: persona, chat context, per-chat rules, then the fixed honesty rule last.
   Providers rotate across models with cooldowns on 429/5xx. A refusal-sounding reply is retried on another
   model, except when the sender asked whether they talk to an AI.
4. Send mode `draft` (globally, per chat or during quiet hours) queues the reply for approval in the dashboard.
   Otherwise the bot waits the configured delay (showing "typing…") and replies.

## Storage

| Mode | Settings, drafts | API keys | WhatsApp session |
| --- | --- | --- | --- |
| Desktop | JSON in Electron `userData` | `safeStorage`-encrypted JSON in `userData` | LocalAuth in `userData` |
| Server (default) | JSON in `DATA_DIR` | env vars (`GROQ_API_KEY`, …) or file in `DATA_DIR` | LocalAuth in `DATA_DIR` |
| Server + `DATABASE_URL` | Postgres | env vars or Postgres | RemoteAuth chunks in Postgres |
