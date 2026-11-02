// RemoteAuth store that keeps the WhatsApp session zip in Postgres (Neon).
// whatsapp-web.js writes/reads `<dataPath>/<session>.zip`; we copy it to/from a bytea column.
const fs = require('fs');
const path = require('path');

class PgStore {
  constructor({ pool, dataPath }) {
    this.pool = pool;
    this.dataPath = dataPath;
  }

  async init() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS wa_sessions (
        session    TEXT PRIMARY KEY,
        data       BYTEA NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
  }

  async sessionExists({ session }) {
    const { rowCount } = await this.pool.query('SELECT 1 FROM wa_sessions WHERE session = $1', [session]);
    return rowCount > 0;
  }

  async save({ session }) {
    const zipPath = path.join(this.dataPath, `${session}.zip`);
    const data = await fs.promises.readFile(zipPath);
    await this.pool.query(
      `INSERT INTO wa_sessions (session, data, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (session) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      [session, data]
    );
  }

  async extract({ session, path: outPath }) {
    const { rows } = await this.pool.query('SELECT data FROM wa_sessions WHERE session = $1', [session]);
    if (!rows.length) return;
    await fs.promises.mkdir(path.dirname(outPath), { recursive: true });
    await fs.promises.writeFile(outPath, rows[0].data);
  }

  async delete({ session }) {
    await this.pool.query('DELETE FROM wa_sessions WHERE session = $1', [session]);
  }
}

module.exports = { PgStore };
