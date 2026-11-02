# WhatsApp AI Bot

WhatsApp auto-reply bot: whatsapp-web.js + Groq (round-robin models) + Neon Postgres, with an admin dashboard.

- `frontend/` — dashboard (HTML/CSS/JS), opens with the `ADMIN_KEY`
- `backend/src/` — server, WhatsApp client, AI, settings, auth
- `backend/prompt.txt` — fallback system prompt (the dashboard prompt is used when set)

## Run

```
npm install
npm start          # dashboard at http://localhost:3000
```

Needs a machine that stays on, with ~1 GB free RAM (Chrome + WhatsApp Web).
A `Dockerfile` is included for VPS / container hosts.

## Required secrets

`DATABASE_URL`, `GROQ_API_KEY`, `ADMIN_KEY` — see `.env.example`.

Health check for uptime monitors: `/health`
