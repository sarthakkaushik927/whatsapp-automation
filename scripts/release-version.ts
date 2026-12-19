import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const count = Number(process.env.GITHUB_RUN_NUMBER);
assert(Number.isInteger(count) && count > 0, 'GITHUB_RUN_NUMBER is required.');
const manifest = JSON.parse(await readFile('package.json', 'utf8'));
const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(manifest.version);
assert(match, 'package.json must use a stable version.');
const version = [match[1], match[2], Number(match[3]) + count].join('.');
manifest.version = version;
await writeFile('package.json', JSON.stringify(manifest, null, 2) + '\n');
if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT, 'version=' + version + '\n', { flag: 'a' });
console.log(version);
