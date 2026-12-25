# Stand-In

Stand-In drafts or sends WhatsApp replies using an AI provider and a persona you configure. Run it as a desktop app or use the same dashboard and bot on a server.

**Stand-In is unofficial and is not affiliated with, endorsed by or connected to WhatsApp or Meta. Automating a personal account through WhatsApp Web can get the account temporarily or permanently banned.**

## Run the desktop app

Download the [latest release](https://github.com/sarthakkaushik927/whatsapp-automation/releases/latest) for Windows, macOS or Linux. For a local checkout, use Node 24 and Corepack:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm start
```

1. Open **AI providers**, select a provider, and paste your key.
2. Select **Save key and fetch models**. Check the models you want and select **Save model selection**. An empty selection uses all fetched chat models. Ollama and LM Studio can work without keys.
3. In **Overview**, accept the WhatsApp notice, then scan the QR code from **Linked devices** on your phone.
4. Set **Reply rules** and enable replies in **Overview**. New profiles start in draft mode. Open **Drafts** to review replies.

The desktop app saves keys through Electron’s OS-backed credential storage. In **Agents**, create a persona from scratch, edit it in the form, or ask **Modify with AI** to propose changes using the active provider. Review the proposal and preview a reply before saving. Files in `personas/local/` can supply private personas in a source checkout.

### Updates

Open **Settings → App updates** and select **Check for updates**. Select **Download and install update** for an immediate restart. Automatic updates are enabled by default. Stand-In checks on startup and every six hours, then installs a prepared update on the next quit. It retains the previous package until the replacement dashboard starts, and restores it if the replacement fails its startup check. Settings then shows the reason.

Neither route keeps an old copy. Stand-In removes the previous version, and the leftovers of an interrupted update, once the new dashboard has loaded. Setup does the same when it installs over an existing copy.

On Windows, v0.1.5 cannot install updates itself. Download the latest `StandIn-Setup-<version>.exe` and run it once; it replaces the old version and keeps your data.

Windows supports the installed NSIS build. On macOS, copy Stand-In to a writable Applications folder first. Linux supports a writable AppImage. The desktop artifacts require local permission to run unsigned or ad-hoc-signed builds. The app keeps your profile in the existing application data directory through the update.

## Run the server

### Locally

Copy `.env.example` to `.env` and set `ADMIN_KEY`. Provider keys are optional here, since you can add them in **AI providers** after signing in.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm server
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000), sign in with your admin key and follow the same dashboard setup. The server defaults to loopback and stores settings, keys and session files under `data/`.

### Docker or a hosted server

Build the provided Dockerfile and mount a persistent volume. Keep the admin key in the host environment or in your host’s secret manager.

```sh
docker build -t stand-in .
docker run --init -d --name stand-in --restart unless-stopped \
  --env-file .env -e HOST=0.0.0.0 \
  -p 127.0.0.1:3000:3000 -v standin-data:/app/data stand-in
```

Expose the dashboard through an HTTPS reverse proxy for remote access. Set `ADMIN_COOKIE_SECURE=true`, keep the backend port private, and configure the proxy to stream `/api/events` without buffering. Use `/health` for readiness checks. Update a Docker deployment by rebuilding or pulling the image and recreating the container with the same volume.

### Storage: local by default, Postgres optional

You do not need Postgres. The desktop app always stores everything on your device, and the server keeps settings, drafts, keys and the WhatsApp session in `DATA_DIR` (the `standin-data` volume in Docker).

Only if you want a database, set a connection string (replace every uppercase part):

```sh
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE?sslmode=require
```

With `DATABASE_URL` set, Postgres holds settings, drafts and the WhatsApp session backup. Set `SESSION_STORE=local` to keep the session on disk while settings and drafts use Postgres. For old disk-based installs, set `SESSION_DATA_DIR` to the previous LocalAuth directory to reuse its `session-groq-bot` profile. For an existing Postgres install, agent settings and the existing chunked session are read from the same tables. Server keys entered in the dashboard are stored in its private data directory. Environment-provided keys remain available after a dashboard override is removed.

See the [architecture](docs/ARCHITECTURE.md), [release pipeline](docs/CI.md) and [verification status](docs/STATUS.md).
