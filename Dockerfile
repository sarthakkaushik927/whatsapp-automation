FROM node:20-slim

# Chromium + fonts for whatsapp-web.js (Puppeteer)
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    fonts-liberation \
    fonts-noto-color-emoji \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV PUPPETEER_SKIP_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium \
    NODE_ENV=production \
    NODE_OPTIONS="--max-old-space-size=128 --optimize-for-size" \
    PORT=7860

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY . .

# Run as the non-root "node" user (uid 1000) — required by Hugging Face Spaces, fine elsewhere.
RUN mkdir -p /app/.wwebjs_auth && chown -R node:node /app
USER node

EXPOSE 7860
CMD ["node", "backend/src/server.js"]
