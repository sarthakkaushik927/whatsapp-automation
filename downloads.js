const repository = 'sarthakkaushik927/whatsapp-automation';
const latest = 'https://api.github.com/repos/' + repository + '/releases/latest';
const downloads = 'https://github.com/' + repository + '/releases/latest/download/';

async function showDownloads() {
  const response = await fetch(latest, { signal: AbortSignal.timeout(4500) });
  if (!response.ok) return;
  const release = await response.json();
  const files = new Set(release.assets.map(asset => asset.name));
  for (const link of document.querySelectorAll('a[data-installer]')) {
    const { installer, platform } = link.dataset;
    if (!files.has(installer)) continue;
    link.href = downloads + encodeURIComponent(installer);
    link.textContent = 'Download for ' + platform;
  }
}

void showDownloads().catch(() => {});
