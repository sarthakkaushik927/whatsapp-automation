// Highlights the download that matches the visitor's operating system.
// Every link already points at releases/latest/download/<asset>, so this script is optional.
const downloads = 'https://github.com/sarthakkaushik927/whatsapp-automation/releases/latest/download/';
const assets = {
  windows: { file: 'StandIn-Setup.exe', label: 'Windows' },
  macos: { file: 'StandIn-macOS.dmg', label: 'macOS' },
  linux: { file: 'StandIn-Linux.AppImage', label: 'Linux' },
};

function detect() {
  const platform = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent).toLowerCase();
  if (platform.includes('win')) return 'windows';
  if (platform.includes('mac') || platform.includes('iphone') || platform.includes('ipad')) return 'macos';
  if (platform.includes('linux') || platform.includes('x11')) return 'linux';
  return null;
}

const os = detect();
if (os) {
  for (const card of document.querySelectorAll('[data-platform]')) {
    card.dataset.current = String(card.dataset.platform === os);
  }
  const primary = document.querySelector('[data-primary-download]');
  if (primary) {
    primary.href = downloads + assets[os].file;
    const label = primary.querySelector('[data-label]');
    if (label) label.textContent = 'Download for ' + assets[os].label;
  }
}
