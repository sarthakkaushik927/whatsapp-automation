import { access, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { API_METHODS } from '../src/shared/api.ts';

const paths = ['dist/main/index.cjs', 'dist/preload/index.cjs', 'dist/renderer/index.html', 'dist/server/index.cjs',
  'personas/assistant.json', 'assets/icon.png'];
await Promise.all(paths.map(path => access(path)));
const preload = await readFile('dist/preload/index.cjs', 'utf8');
const html = await readFile('dist/renderer/index.html', 'utf8');
for (const method of API_METHODS) assert(preload.includes(JSON.stringify(method)), method);
for (const match of html.matchAll(/(?:href|src)="\.\/([^"]+)"/g)) await access('dist/renderer/' + match[1]);
assert(html.includes('Content-Security-Policy'), 'The dashboard must use a content security policy.');
const main = await readFile('dist/main/index.cjs', 'utf8');
assert(main.includes('require("original-fs")'), 'The updater must delete staged packages with original-fs; Electron fs cannot remove app.asar.');
