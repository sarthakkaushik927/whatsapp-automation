// Installer names carry the version (StandIn-Setup-0.1.7.exe), so each button looks up the newest
// release and links its file. Without the API (offline, rate limit) the buttons open the releases page.
const latestApi = 'https://api.github.com/repos/sarthakkaushik927/whatsapp-automation/releases/latest';
const installers = {
  windows: { pattern: /^StandIn-Setup-[\d.]+\.exe$/, label: 'Windows' },
  macos: { pattern: /^StandIn-macOS-[\d.]+\.dmg$/, label: 'macOS' },
  linux: { pattern: /^StandIn-Linux-[\d.]+\.AppImage$/, label: 'Linux' },
};

function detect() {
  const platform = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent).toLowerCase();
  if (platform.includes('win')) return 'windows';
  if (platform.includes('mac') || platform.includes('iphone') || platform.includes('ipad')) return 'macos';
  if (platform.includes('linux') || platform.includes('x11')) return 'linux';
  return null;
}

const os = detect();
for (const card of document.querySelectorAll('[data-platform]')) card.dataset.current = String(card.dataset.platform === os);

async function linkInstallers() {
  const response = await fetch(latestApi, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(6000) });
  if (!response.ok) return;
  const release = await response.json();
  const version = String(release.tag_name || '').replace(/^v/, '');
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const find = platform => assets.find(asset => installers[platform].pattern.test(asset.name));
  for (const card of document.querySelectorAll('[data-platform]')) {
    const asset = find(card.dataset.platform);
    if (!asset) continue;
    card.href = asset.browser_download_url;
    const file = card.querySelector('[data-file]');
    if (file) file.textContent = asset.name;
  }
  const primary = document.querySelector('[data-primary-download]');
  const mine = os && find(os);
  if (primary && mine) {
    primary.href = mine.browser_download_url;
    const label = primary.querySelector('[data-label]');
    if (label) label.textContent = 'Download for ' + installers[os].label + (version ? ' · v' + version : '');
  }
  for (const node of document.querySelectorAll('[data-version]')) node.textContent = version ? 'Latest version: v' + version : '';
}

void linkInstallers().catch(() => {});
