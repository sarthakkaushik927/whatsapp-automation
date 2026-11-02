// HTTP API used by the dashboard. All /api routes except login/logout require admin login.
const express = require('express');
const QRCode = require('qrcode');

const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => res.status(err.status || 500).json({ error: err.message }));

function createApiRouter({ auth, settings, ai, prompts, whatsapp, senders, log, styleRules = '' }) {
  const r = express.Router();

  r.post('/login', auth.login);
  r.post('/logout', auth.logout);
  r.use(auth.requireAuth);

  r.get('/state', wrap(async (_req, res) => {
    const p = prompts.current();
    res.json({
      whatsapp: { ...whatsapp.info(), qr: whatsapp.qr ? await QRCode.toDataURL(whatsapp.qr, { margin: 1, width: 320 }) : null },
      settings: settings.get(),
      prompt: { text: p.text, source: p.source, hasFile: Boolean(prompts.fromFile()) },
      models: ai.modelInfo(),
      stats: { ...log.stats, chatsInMemory: ai.histories.size, uptimeSec: Math.round(process.uptime()) },
      activity: log.recent(100),
    });
  }));

  r.post('/settings', wrap(async (req, res) => {
    const before = JSON.stringify(settings.get().models);
    const next = await settings.update(req.body || {});
    if (JSON.stringify(next.models) !== before) ai.applyModels();
    log.add('system', { text: 'Settings updated from dashboard' });
    res.json({ ok: true, settings: next });
  }));

  r.get('/groups', wrap(async (_req, res) => res.json({ groups: await whatsapp.listGroups() })));

  r.post('/whatsapp/restart', (_req, res) => {
    whatsapp.restart();
    res.json({ ok: true });
  });

  r.post('/whatsapp/logout', (_req, res) => {
    whatsapp.logoutAndRelink().catch((err) => log.add('error', { text: `Logout failed: ${err.message}` }));
    res.json({ ok: true });
  });

  r.post('/memory/clear', (_req, res) => {
    ai.clearMemory();
    senders.clear();
    log.add('system', { text: 'AI chat memory cleared' });
    res.json({ ok: true });
  });

  r.post('/models/refresh', wrap(async (_req, res) => {
    await ai.refreshModels();
    res.json({ ok: true, available: ai.modelInfo().available });
  }));

  r.post('/test-ai', wrap(async (req, res) => {
    const text = String(req.body?.text || '').trim().slice(0, 2000);
    if (!text) return res.status(400).json({ error: 'Type a message to test' });
    const who = String(req.body?.context || '').trim().slice(0, 300);
    const context = who
      ? `You are the owner, replying on WhatsApp to ${who}. They are NOT the owner — never call them the owner.\n\n${styleRules}`
      : styleRules;
    const { text: reply, model } = await ai.reply(null, text, context, { inCharacter: true });
    res.json({ reply, model });
  }));

  return r;
}

module.exports = { createApiRouter };
