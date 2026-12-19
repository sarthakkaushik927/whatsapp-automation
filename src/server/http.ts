import { randomBytes, timingSafeEqual } from 'node:crypto';
import express from 'express';
import type { Request, Response } from 'express';
import type { Bot } from '../core/ports.ts';
import { isApiMethod, invoke } from '../shared/rpc.ts';

export function createHttp(options: { bot: Bot; adminKey: string; renderer: string; secureCookie: boolean }) {
  const { bot, adminKey, renderer, secureCookie } = options;
  const app = express();
  const sessions = new Map<string, number>();
  const attempts = new Map<string, { count: number; until: number }>();
  const maxAge = 8 * 60 * 60 * 1000;
  const cookie = 'standin_admin';
  const streams = new Map<Response, string>();
  const cookieOptions = { httpOnly: true, secure: secureCookie, sameSite: 'strict' as const, path: '/api' };
  const key = Buffer.from(adminKey);
  const sessionId = (req: Request) => req.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1) ?? '';
  const signedIn = (id: string) => (sessions.get(id) ?? 0) > Date.now();

  app.disable('x-powered-by');
  app.use('/api', express.json({ limit: '200kb' }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.get('x-standin-request') !== '1') {
      res.status(403).json({ error: 'Invalid dashboard request.' });
      return;
    }
    next();
  });
  app.get('/health', async (_req, res) => res.json({ ok: true, whatsapp: (await bot.api.getState()).whatsapp.status }));
  app.get('/api/session', (req, res) => res.json({ authenticated: signedIn(sessionId(req)) }));
  app.post('/api/login', (req, res) => {
    const now = Date.now();
    const client = req.ip ?? 'unknown';
    for (const [ip, entry] of attempts) if (entry.until <= now) attempts.delete(ip);
    for (const [id, until] of sessions) if (until <= now) sessions.delete(id);
    const attempt = attempts.get(client);
    if ((attempt && attempt.count >= 10) || attempts.size >= 2048) {
      res.status(429).json({ error: 'Too many sign-in attempts. Try again in one minute.' });
      return;
    }
    const supplied = Buffer.from(typeof req.body?.key === 'string' ? req.body.key : '');
    if (supplied.length !== key.length || !timingSafeEqual(key, supplied)) {
      attempts.set(client, { count: (attempt?.count ?? 0) + 1, until: attempt?.until ?? now + 60_000 });
      res.status(401).json({ error: 'The admin key is incorrect.' });
      return;
    }
    if (sessions.size >= 64) {
      const oldest = sessions.keys().next();
      if (!oldest.done) sessions.delete(oldest.value);
    }
    sessions.delete(sessionId(req));
    const token = randomBytes(32).toString('base64url');
    sessions.set(token, now + maxAge);
    attempts.delete(client);
    res.cookie(cookie, token, { ...cookieOptions, maxAge }).json({ ok: true });
  });
  app.use('/api', (req, res, next) => {
    if (!signedIn(sessionId(req))) {
      res.status(401).json({ error: 'Sign in to use the dashboard.' });
      return;
    }
    next();
  });
  app.post('/api/logout', (req, res) => {
    const token = sessionId(req);
    sessions.delete(token);
    for (const [stream, id] of streams) if (id === token) stream.end();
    res.clearCookie(cookie, cookieOptions).json({ ok: true });
  });
  app.post('/api/rpc/:method', async (req, res) => {
    if (!isApiMethod(req.params.method)) {
      res.status(404).json({ error: 'Unknown dashboard method.' });
      return;
    }
    try {
      const result = await invoke(bot.api, req.params.method, req.body);
      res.json({ result: result ?? null });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'The request failed.' });
    }
  });
  app.get('/api/events', (req, res) => {
    if (streams.size >= 32) {
      res.status(503).end();
      return;
    }
    res.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write('data: ready\n\n');
    streams.set(res, sessionId(req));
    res.once('close', () => streams.delete(res));
  });
  const broadcast = (data: string) => {
    for (const [res, id] of streams) {
      if (!signedIn(id) || res.writableLength > 8192) res.end();
      else res.write(data);
    }
  };
  const unsubscribe = bot.onChange(() => broadcast('data: change\n\n'));
  const heartbeat = setInterval(() => broadcast(': heartbeat\n\n'), 25_000);
  heartbeat.unref();

  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(express.static(renderer));
  return {
    app,
    close() {
      clearInterval(heartbeat);
      unsubscribe();
      for (const res of streams.keys()) res.end();
      streams.clear();
    },
  };
}
