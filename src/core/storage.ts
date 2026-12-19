import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { DataStore, SecretStore } from './ports.ts';

export async function readJson<T>(path: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export async function writeJson(path: string, value: unknown) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, JSON.stringify(value, null, 2), { mode: 0o600, flag: 'wx' });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

export function fileDataStore(directory: string): DataStore {
  return {
    read: name => readJson(join(directory, name + '.json')),
    write: (name, value) => writeJson(join(directory, name + '.json'), value),
  };
}

export function fileSecretStore(
  path: string,
  encode: (value: string) => Promise<string>,
  decode: (value: string) => Promise<string>,
  env: Record<string, string> = {},
): SecretStore {
  const read = async () => await readJson<Record<string, string>>(path) ?? {};
  return {
    async get(id) {
      const keys = await read();
      const stored = Object.hasOwn(keys, id) ? keys[id] : undefined;
      return stored ? decode(stored) : Object.hasOwn(env, id) ? env[id] ?? null : null;
    },
    async set(id, value) {
      const keys = await read();
      if (value) Object.defineProperty(keys, id, { value: await encode(value), enumerable: true, configurable: true });
      else delete keys[id];
      await writeJson(path, keys);
    },
    async list() {
      return [...new Set([...Object.keys(await read()), ...Object.keys(env)])];
    },
  };
}
