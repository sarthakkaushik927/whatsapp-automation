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
for (const platform of ['windows', 'macos', 'linux']) {
  assert(html.includes('data-platform="' + platform + '" href="https://github.com/sarthakkaushik927/whatsapp-automation/releases/latest"'),
    'Missing download card for ' + platform);
}
const script = await readFile('site/downloads.js', 'utf8');
for (const pattern of ['StandIn-Setup-', 'StandIn-macOS-', 'StandIn-Linux-']) assert(script.includes(pattern), 'downloads.js must match ' + pattern);
assert(html.includes('https://api.github.com'), 'The page CSP must allow the GitHub releases API.');
const assets = [...html.matchAll(/(?:src|href)="([^":#]+\.(?:css|png|js))"/g)].map(match => match[1] ?? '');
await Promise.all(['.nojekyll', ...assets].map(asset => access(join('site', asset))));
await access(join('site', 'llms.txt'));
const llms = await readFile('site/llms.txt', 'utf8');
assert(llms.startsWith('# Stand-In') && llms.includes(base + 'docs/'), 'llms.txt should name the product and link the docs.');
for (const page of ['index.html', 'agents.html', 'reply-rules.html', 'ai-providers.html', 'server.html', 'updates.html', 'safety.html', 'faq.html']) await access(join('site', 'docs', page));
