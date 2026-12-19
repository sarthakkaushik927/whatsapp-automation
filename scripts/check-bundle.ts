import assert from 'node:assert/strict';
import { access, open } from 'node:fs/promises';
import { dirname, join } from 'node:path';

interface AssetEntry { files?: Record<string, AssetEntry> }

const asar = process.argv[2];
assert(asar, 'Pass the built resources/app.asar path.');
const file = await open(asar, 'r');
try {
  // Electron's ASAR begins with an 8-byte size pickle and a Chromium string pickle.
  const prefix = Buffer.alloc(16);
  const prefixRead = await file.read(prefix, 0, prefix.length, 0);
  assert.equal(prefixRead.bytesRead, prefix.length);
  const length = prefix.readUInt32LE(12);
  assert(length > 0 && length < 40_000_000, 'Invalid ASAR header size.');
  const header = Buffer.alloc(length);
  const read = await file.read(header, 0, header.length, prefix.length);
  assert.equal(read.bytesRead, length);
  const index: AssetEntry = JSON.parse(header.toString('utf8'));
  function has(path: string) {
    return Boolean(path.split('/').reduce<AssetEntry | undefined>((entry, segment) => entry?.files?.[segment], index));
  }
  for (const path of ['package.json', 'dist/main/index.cjs', 'dist/preload/index.cjs', 'dist/renderer/index.html',
    'personas/assistant.json', 'assets/icon.png', 'node_modules/whatsapp-web.js/package.json',
    'node_modules/@puppeteer/browsers/package.json']) assert(has(path), 'Missing packaged file: ' + path);
  for (const path of ['.env', 'data', 'personas/local', 'assets/update', 'dist/server']) assert(!has(path), 'Unexpected packaged file: ' + path);
} finally {
  await file.close();
}

const resources = dirname(asar);
await Promise.all(['windows.ps1', 'unix.sh'].map(name => access(join(resources, 'update', name))));
