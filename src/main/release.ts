import { object, string } from '../core/settings.ts';

export const releaseApi = 'https://api.github.com/repos/sarthakkaushik927/whatsapp-automation/releases/latest';
const releaseBase = 'https://github.com/sarthakkaushik927/whatsapp-automation/releases/download/';
export const updateAssets = {
  win32: 'StandIn-Windows-update.zip',
  darwin: 'StandIn-macOS-update.zip',
  linux: 'StandIn-Linux-update.AppImage',
};

export interface ReleaseUpdate {
  version: string;
  name: string;
  url: string;
  size: number;
  sha256: string;
}

function versionParts(value: string) {
  return /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.exec(value)?.slice(1).map(Number);
}

export function isNewer(version: string, installed: string) {
  const newer = versionParts(version);
  const current = versionParts(installed);
  if (!newer || !current) return false;
  const delta = newer.map((part, index) => part - (current[index] ?? 0)).find(value => value !== 0);
  return delta !== undefined && delta > 0;
}

export function findReleaseUpdate(data: unknown, installed: string, platform: keyof typeof updateAssets): ReleaseUpdate | null {
  const release = object(data);
  const tag = string(release.tag_name);
  const version = tag.startsWith('v') ? tag.slice(1) : '';
  if (release.draft || release.prerelease || !isNewer(version, installed)) return null;
  const name = updateAssets[platform];
  const assets = Array.isArray(release.assets) ? release.assets.map(object) : [];
  const asset = assets.find(item => item.name === name);
  const url = releaseBase + tag + '/' + name;
  const size = asset?.size;
  const digest = typeof asset?.digest === 'string' ? /^sha256:([a-f0-9]{64})$/.exec(asset.digest)?.[1] : undefined;
  if (!asset || asset.browser_download_url !== url || !digest || typeof size !== 'number' ||
      !Number.isSafeInteger(size) || size <= 0 || size > 750_000_000) {
    throw new Error('The release is missing a verified package for this platform.');
  }
  return { version, name, url, sha256: digest, size };
}
