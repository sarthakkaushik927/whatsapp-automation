import { createReadStream, createWriteStream } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import type { Store } from 'whatsapp-web.js';
import type { DataStore } from '../core/ports.ts';

const chunkSize = 2 * 1024 * 1024;
const configKey = (name: string) => name === 'settings' ? 'config' : name;

export async function connectPostgres(connectionString: string, sessionDir: string) {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
  pool.on('error', () => console.error('An idle PostgreSQL connection failed.'));
  async function transaction<T>(task: (db: PoolClient) => Promise<T>, mode = '') {
    const db = await pool.connect();
    try {
      await db.query('BEGIN ' + mode);
      const result = await task(db);
      await db.query('COMMIT');
      return result;
    } catch (err) {
      await db.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      db.release();
    }
  }

  let hasLegacySessions = false;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS bot_settings (
        key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS wa_session_chunks (
        session TEXT NOT NULL, idx INT NOT NULL, data BYTEA NOT NULL, PRIMARY KEY (session, idx)
      );
    `);
    const old = await pool.query("SELECT to_regclass('wa_sessions') AS name");
    hasLegacySessions = Boolean(old.rows[0]?.name);
    if (hasLegacySessions) {
      await pool.query(`INSERT INTO wa_session_chunks (session, idx, data)
        SELECT s.session, idx, substring(s.data FROM idx * ${chunkSize} + 1 FOR ${chunkSize})
        FROM wa_sessions s CROSS JOIN LATERAL generate_series(0, (length(s.data) - 1) / ${chunkSize}) AS idx
        WHERE length(s.data) > 0 AND NOT EXISTS (SELECT 1 FROM wa_session_chunks chunks WHERE chunks.session = s.session)
        ON CONFLICT DO NOTHING`);
    }
  } catch (error) {
    await pool.end();
    throw error;
  }

  const data: DataStore = {
    async read<T>(name: string) {
      const result = await pool.query<{ value: T }>('SELECT value FROM bot_settings WHERE key = $1', [configKey(name)]);
      return result.rows[0]?.value ?? null;
    },
    async write(name, value) {
      await pool.query(`INSERT INTO bot_settings (key, value) VALUES ($1, $2::jsonb)
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [configKey(name), JSON.stringify(value)]);
    },
  };

  const remote: Store = {
    async sessionExists({ session }) {
      const result = await pool.query('SELECT 1 FROM wa_session_chunks WHERE session = $1 LIMIT 1', [session]);
      return result.rows.length > 0;
    },
    async delete({ session }) {
      await transaction(async db => {
        await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [session]);
        await db.query('DELETE FROM wa_session_chunks WHERE session = $1', [session]);
        if (hasLegacySessions) await db.query('DELETE FROM wa_sessions WHERE session = $1', [session]);
      });
    },
    async save({ session }) {
      await transaction(async db => {
        await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [session]);
        await db.query('DELETE FROM wa_session_chunks WHERE session = $1', [session]);
        let idx = 0;
        for await (const chunk of createReadStream(join(sessionDir, session + '.zip'), { highWaterMark: chunkSize })) {
          await db.query('INSERT INTO wa_session_chunks (session, idx, data) VALUES ($1, $2, $3)', [session, idx++, chunk]);
        }
        if (!idx) throw new Error('WhatsApp session archive was empty.');
      });
    },
    async extract({ session, path }) {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      const temp = path + '.' + randomUUID() + '.tmp';
      try {
        await transaction(async db => {
          const rows = await db.query<{ idx: number }>('SELECT idx FROM wa_session_chunks WHERE session = $1 ORDER BY idx', [session]);
          if (!rows.rows.length) throw new Error('WhatsApp session archive is missing.');
          async function* chunks() {
            for (const { idx } of rows.rows) {
              const result = await db.query<{ data: Buffer }>('SELECT data FROM wa_session_chunks WHERE session = $1 AND idx = $2', [session, idx]);
              const chunk = result.rows[0]?.data;
              if (!chunk?.length) throw new Error('WhatsApp session archive is incomplete.');
              yield chunk;
            }
          }
          await pipeline(chunks(), createWriteStream(temp, { flags: 'wx', mode: 0o600 }));
        }, 'ISOLATION LEVEL REPEATABLE READ READ ONLY');
        await rename(temp, path);
      } finally {
        await rm(temp, { force: true });
      }
    },
  };

  return { data, remote, close: () => pool.end() };
}
