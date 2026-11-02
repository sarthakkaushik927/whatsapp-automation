// RemoteAuth store that keeps the WhatsApp session zip in Postgres (Neon).
// The zip (often 50MB+) is stored in 2MB chunks and streamed to/from disk, so it never
// sits in memory all at once (important on Render's 512MB free instance).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CHUNK = 2 * 1024 * 1024;

class PgStore {
  constructor({ pool, dataPath, cacheDir }) {
    this.pool = pool;
    this.dataPath = dataPath;
    // Local copy of the last saved/downloaded zip, so restarts don't re-download it from Neon.
    this.cacheDir = cacheDir || path.join(path.dirname(dataPath), '.wwebjs_cache');
  }

  cachePath(session) {
    return path.join(this.cacheDir, `${session}.zip`);
  }

  async updateCache(session, fromFile) {
    try {
      await fs.promises.mkdir(this.cacheDir, { recursive: true });
      await fs.promises.copyFile(fromFile, this.cachePath(session));
    } catch {}
  }

  async storedHash(session) {
    const r = await this.pool.query('SELECT hash FROM wa_session_meta WHERE session = $1', [session]);
    return r.rows[0]?.hash || null;
  }

  async init() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS wa_session_chunks (
        session    TEXT NOT NULL,
        idx        INT  NOT NULL,
        data       BYTEA NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (session, idx)
      )`);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS wa_session_meta (
        session    TEXT PRIMARY KEY,
        hash       TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);

    // One-time migration from the old single-row table (done inside Postgres, no app memory used).
    const { rows } = await this.pool.query("SELECT to_regclass('wa_sessions') AS t");
    if (rows[0].t) {
      await this.pool.query(`
        INSERT INTO wa_session_chunks (session, idx, data)
        SELECT s.session, g, substring(s.data FROM g * ${CHUNK} + 1 FOR ${CHUNK})
        FROM wa_sessions s
        CROSS JOIN LATERAL generate_series(0, (length(s.data) - 1) / ${CHUNK}) AS g
        WHERE NOT EXISTS (SELECT 1 FROM wa_session_chunks c WHERE c.session = s.session)
        ON CONFLICT DO NOTHING`);
      await this.pool.query('DROP TABLE wa_sessions');
      console.log('Migrated WhatsApp session to chunked storage');
    }
  }

  async sessionExists({ session }) {
    const { rowCount } = await this.pool.query('SELECT 1 FROM wa_session_chunks WHERE session = $1 LIMIT 1', [session]);
    return rowCount > 0;
  }

  async fileHash(file) {
    const hash = crypto.createHash('sha256');
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    return hash.digest('hex');
  }

  async save({ session }) {
    const zipPath = path.join(this.dataPath, `${session}.zip`);
    // Skip the upload if nothing changed (saves Neon storage/history).
    const hash = await this.fileHash(zipPath);
    if ((await this.storedHash(session)) === hash) return;

    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query('DELETE FROM wa_session_chunks WHERE session = $1', [session]);
      let idx = 0;
      for await (const chunk of fs.createReadStream(zipPath, { highWaterMark: CHUNK })) {
        await db.query('INSERT INTO wa_session_chunks (session, idx, data) VALUES ($1, $2, $3)', [session, idx++, chunk]);
      }
      await db.query(
        `INSERT INTO wa_session_meta (session, hash, updated_at) VALUES ($1, $2, now())
         ON CONFLICT (session) DO UPDATE SET hash = EXCLUDED.hash, updated_at = now()`,
        [session, hash]
      );
      await db.query('COMMIT');
      await this.updateCache(session, zipPath);
    } catch (err) {
      await db.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      db.release();
    }
  }

  async extract({ session, path: outPath }) {
    await fs.promises.mkdir(path.dirname(outPath), { recursive: true });

    // Use the local copy if it matches what's in the database (no download needed).
    const wanted = await this.storedHash(session);
    const cached = this.cachePath(session);
    if (wanted && fs.existsSync(cached) && (await this.fileHash(cached)) === wanted) {
      await fs.promises.copyFile(cached, outPath);
      console.log('[session] loaded from local cache');
      return;
    }

    console.log('[session] downloading from database…');
    await this.download(session, outPath);
    if (!wanted || (await this.fileHash(outPath)) === wanted) await this.updateCache(session, outPath);
    console.log('[session] download complete');
  }

  async download(session, outPath) {
    const { rows } = await this.pool.query('SELECT idx FROM wa_session_chunks WHERE session = $1 ORDER BY idx', [session]);
    const out = fs.createWriteStream(outPath);
    try {
      const started = Date.now();
      for (const [i, { idx }] of rows.entries()) {
        const r = await this.pool.query('SELECT data FROM wa_session_chunks WHERE session = $1 AND idx = $2', [session, idx]);
        if (!out.write(r.rows[0].data)) await new Promise((res) => out.once('drain', res));
        console.log(`[session] downloaded ${i + 1}/${rows.length} (${Math.round((Date.now() - started) / 1000)}s)`);
      }
    } finally {
      await new Promise((res, rej) => out.end((err) => (err ? rej(err) : res())));
    }
  }

  async delete({ session }) {
    await this.pool.query('DELETE FROM wa_session_chunks WHERE session = $1', [session]);
    await this.pool.query('DELETE FROM wa_session_meta WHERE session = $1', [session]);
  }
}

module.exports = { PgStore };
