import { describe, expect, it } from 'vitest';
import { findReleaseUpdate } from '../../src/main/release.ts';

const hash = 'a'.repeat(64);
const packageAsset = {
  name: 'StandIn-Windows-update.zip',
  browser_download_url: 'https://github.com/sarthakkaushik927/whatsapp-automation/releases/download/v0.1.12/StandIn-Windows-update.zip',
  digest: 'sha256:' + hash,
  size: 2000,
};
const release = { tag_name: 'v0.1.12', draft: false, prerelease: false, assets: [packageAsset] };

describe('Desktop release selection', () => {
  it('selects a newer stable release with verified metadata', () => {
    expect(findReleaseUpdate(release, '0.1.9', 'win32')).toEqual({
      version: '0.1.12', name: packageAsset.name, url: packageAsset.browser_download_url, size: 2000, sha256: hash,
    });
  });

  it('does not downgrade or select drafts or previews', () => {
    expect(findReleaseUpdate(release, '0.2.0', 'win32')).toBeNull();
    expect(findReleaseUpdate({ ...release, draft: true }, '0.1.9', 'win32')).toBeNull();
    expect(findReleaseUpdate({ ...release, tag_name: 'v0.2.0-beta' }, '0.1.9', 'win32')).toBeNull();
  });

  it('rejects missing digests, wrong platforms and unexpected URLs', () => {
    expect(() => findReleaseUpdate(release, '0.1.9', 'darwin')).toThrow('verified package');
    expect(() => findReleaseUpdate({ ...release, assets: [{ ...packageAsset, digest: null }] }, '0.1.9', 'win32')).toThrow('verified package');
    expect(() => findReleaseUpdate({ ...release, assets: [{ ...packageAsset, browser_download_url: 'https://example.com/app.zip' }] },
      '0.1.9', 'win32')).toThrow('verified package');
  });
});

describe('Update file names', () => {
  it('keeps fixed update names so installed apps can find them', async () => {
    const { updateAssets } = await import('../../src/main/release.ts');
    expect(updateAssets).toEqual({
      win32: 'StandIn-Windows-update.zip', darwin: 'StandIn-macOS-update.zip', linux: 'StandIn-Linux-update.AppImage',
    });
  });
});
