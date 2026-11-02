// Bot settings stored in Postgres so they can be changed from the dashboard without redeploying.

const digits = (s) => String(s ?? '').replace(/\D/g, '');
const clampNum = (v, min, max, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

function cleanNumbers(list) {
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    const number = digits(typeof item === 'string' ? item : item?.number);
    if (number.length < 7 || seen.has(number)) continue;
    seen.add(number);
    out.push({ number, label: String(item?.label ?? '').trim().slice(0, 60) });
  }
  return out.slice(0, 500);
}

function cleanGroups(list) {
  const seen = new Set();
  const out = [];
  for (const g of Array.isArray(list) ? list : []) {
    const id = String(g?.id ?? '');
    if (!id.endsWith('@g.us') || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: String(g?.name ?? '').slice(0, 100) });
  }
  return out.slice(0, 200);
}

function sanitize(input, base) {
  const s = { ...base };
  const p = input || {};
  if ('enabled' in p) s.enabled = Boolean(p.enabled);
  if ('selfChat' in p) s.selfChat = Boolean(p.selfChat);
  if (['everyone', 'allowlist'].includes(p.replyMode)) s.replyMode = p.replyMode;
  if ('allowedNumbers' in p) s.allowedNumbers = cleanNumbers(p.allowedNumbers);
  if ('blockedNumbers' in p) s.blockedNumbers = cleanNumbers(p.blockedNumbers);
  if (['off', 'selected', 'all'].includes(p.groupMode)) s.groupMode = p.groupMode;
  if (['mention', 'all'].includes(p.groupTrigger)) s.groupTrigger = p.groupTrigger;
  if ('allowedGroups' in p) s.allowedGroups = cleanGroups(p.allowedGroups);
  if (typeof p.systemPrompt === 'string') s.systemPrompt = p.systemPrompt.slice(0, 30000);
  if (Array.isArray(p.models)) {
    s.models = [...new Set(p.models.map((m) => String(m).trim()).filter(Boolean))].slice(0, 30);
  }
  if ('historyLength' in p) s.historyLength = Math.round(clampNum(p.historyLength, 0, 50, s.historyLength));
  if ('temperature' in p) s.temperature = clampNum(p.temperature, 0, 2, s.temperature);
  if ('maxTokens' in p) s.maxTokens = Math.round(clampNum(p.maxTokens, 50, 2000, s.maxTokens));
  return s;
}

class Settings {
  constructor(pool, defaults) {
    this.pool = pool;
    this.defaults = sanitize(defaults, {
      enabled: true,
      selfChat: true,
      replyMode: 'everyone',
      allowedNumbers: [],
      blockedNumbers: [],
      groupMode: 'off',
      groupTrigger: 'mention',
      allowedGroups: [],
      systemPrompt: '',
      models: [],
      historyLength: 10,
      temperature: 0.7,
      maxTokens: 500,
    });
    this.value = { ...this.defaults };
  }

  async load() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS bot_settings (
        key        TEXT PRIMARY KEY,
        value      JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
    const { rows } = await this.pool.query("SELECT value FROM bot_settings WHERE key = 'config'");
    if (rows.length) {
      this.value = sanitize(rows[0].value, this.defaults);
    } else {
      await this.save(this.defaults); // first run: seed from env defaults
    }
    return this.value;
  }

  get() {
    return this.value;
  }

  async save(next) {
    await this.pool.query(
      `INSERT INTO bot_settings (key, value, updated_at) VALUES ('config', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [JSON.stringify(next)]
    );
    this.value = next;
    return next;
  }

  async update(patch) {
    return this.save(sanitize(patch, this.value));
  }
}

module.exports = { Settings, digits };
