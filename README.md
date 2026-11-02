---
title: WhatsApp AI Bot
emoji: 💬
colorFrom: green
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# WhatsApp AI Bot

WhatsApp auto-reply bot: whatsapp-web.js + Groq (round-robin models) + Neon Postgres, with an admin dashboard.

- `frontend/` — dashboard (HTML/CSS/JS), opens with the `ADMIN_KEY`
- `backend/src/` — server, WhatsApp client, AI, settings, auth
- `backend/prompt.txt` — default system prompt

## Run locally

```
npm install
npm start          # dashboard at http://localhost:3000 (PORT from .env, default 3000)
```

## Required secrets

`DATABASE_URL`, `GROQ_API_KEY`, `ADMIN_KEY` — see `.env.example`.

Health check for uptime monitors: `/health`
