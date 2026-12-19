import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const base = 'https://sarthakkaushik927.github.io/whatsapp-automation/';
const html = await readFile('site/index.html', 'utf8');
const sitemap = await readFile('site/sitemap.xml', 'utf8');
assert(html.includes('rel="canonical" href="' + base + '"'), 'The canonical URL should match GitHub Pages.');
assert(sitemap.includes('<loc>' + base + '</loc>'), 'The sitemap should use the canonical URL.');
assert(html.includes('name="description"'), 'The page should provide a search description.');
assert(html.includes('WhatsApp auto-reply for personal accounts'), 'The primary heading should describe the intended account type.');
const schema = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
assert(schema && JSON.parse(schema).offers.price === '0', 'The app price should be described as free.');
for (const release of ['StandIn-Setup.exe', 'StandIn-macOS.dmg', 'StandIn-Linux.AppImage']) {
  assert(html.includes('data-installer="' + release + '"'), 'Missing installer link: ' + release);
}
const assets = [...html.matchAll(/(?:src|href)="([^":#]+\.(?:css|png|js))"/g)].map(match => match[1] ?? '');
await Promise.all(['.nojekyll', ...assets].map(asset => access(join('site', asset))));
