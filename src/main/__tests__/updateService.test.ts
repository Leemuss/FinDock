import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseGitHubReleasePayload,
  parseStaticVersionManifest,
  selectAndroidApkAsset,
} from '../../shared/domain/versionCheck';
import {
  compareVersions,
  computeHotFilesSha256,
  isSafeRelativeBundlePath,
  selectHotBundleAsset,
  selectPlatformInstallerAsset,
  verifyAndExtractHotBundle,
} from '../updateService';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('UpdateService helpers & hot-bundle verification', () => {
  it('compares semantic versions accurately', () => {
    expect(compareVersions('1.2.0', '1.1.1')).toBe(1);
    expect(compareVersions('v1.2.0', '1.2.0')).toBe(0);
    expect(compareVersions('1.2.0', '1.10.0')).toBe(-1);
    expect(compareVersions('2.0.0', '1.9.9')).toBe(1);
  });

  it('selects hot bundles and platform installers accurately', () => {
    const assets = [
      { name: 'FinDock-1.2.1-mac-arm64.dmg', browser_download_url: 'https://x/arm.dmg', size: 90e6 },
      { name: 'FinDock-1.2.1-mac-x64.dmg', browser_download_url: 'https://x/x64.dmg', size: 92e6 },
      { name: 'FinDock-Setup-1.2.1.exe', browser_download_url: 'https://x/setup.exe', size: 78e6 },
      { name: 'FinDock-Portable-1.2.1.exe', browser_download_url: 'https://x/port.exe', size: 78e6 },
      { name: 'findock-hot-bundle-1.2.1.json.gz', browser_download_url: 'https://x/hot.gz', size: 120e3 },
    ];
    expect(selectHotBundleAsset(assets)?.name).toBe('findock-hot-bundle-1.2.1.json.gz');
    expect(selectPlatformInstallerAsset(assets, 'win32', 'x64')?.name).toBe('FinDock-Setup-1.2.1.exe');
    expect(selectPlatformInstallerAsset(assets, 'darwin', 'arm64')?.name).toBe('FinDock-1.2.1-mac-arm64.dmg');
    expect(selectPlatformInstallerAsset(assets, 'darwin', 'x64')?.name).toBe('FinDock-1.2.1-mac-x64.dmg');
  });

  it('rejects unsafe relative paths inside hot bundles', () => {
    expect(isSafeRelativeBundlePath('index.html')).toBe(true);
    expect(isSafeRelativeBundlePath('assets/app.js')).toBe(true);
    expect(isSafeRelativeBundlePath('../escape.js')).toBe(false);
    expect(isSafeRelativeBundlePath('/etc/passwd')).toBe(false);
    expect(isSafeRelativeBundlePath('C:\\Windows\\system.ini')).toBe(false);
  });

  it('verifies SHA-256 and extracts valid gzip hot bundle atomically', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'findock-upd-'));
    tempDirs.push(root);
    const targetDir = path.join(root, '1.2.1');

    const files = {
      'index.html': Buffer.from('<!doctype html><title>FinDock 1.2.1</title>').toString('base64'),
      'assets/app.js': Buffer.from('console.log("ok")').toString('base64'),
    };
    const manifest = {
      version: '1.2.1',
      minCoreVersion: '1.2.0',
      builtAtUtc: '2026-12-15T00:00:00Z',
      sha256: computeHotFilesSha256(files),
      files,
    };
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(manifest), 'utf-8'));

    const extracted = await verifyAndExtractHotBundle(gz, true, targetDir);
    expect(extracted.version).toBe('1.2.1');
    expect(fs.readFileSync(path.join(targetDir, 'index.html'), 'utf-8')).toContain('1.2.1');
    expect(fs.readFileSync(path.join(targetDir, 'assets', 'app.js'), 'utf-8')).toContain('ok');

    // Tampered sha256 must fail cleanly
    const bad = { ...manifest, sha256: '0'.repeat(64) };
    await expect(
      verifyAndExtractHotBundle(Buffer.from(JSON.stringify(bad), 'utf-8'), false, targetDir),
    ).rejects.toThrow('SHA-256');
  });

  it('parses static docs/version.json manifest and selects Android APK asset accurately', () => {
    const manifestPath = path.resolve(__dirname, '..', '..', '..', 'docs', 'version.json');
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as Record<string, unknown>;
    const parsed = parseStaticVersionManifest(raw);
    expect(parsed).not.toBeNull();
    expect(parsed!.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(parsed!.source).toBe('static-manifest');

    const apk = selectAndroidApkAsset(parsed!.assets);
    expect(apk).not.toBeNull();
    expect(apk!.name).toMatch(/^FinDock-.*-android\.apk$/);

    const hot = selectHotBundleAsset(parsed!.assets);
    expect(hot).not.toBeNull();
    expect(hot!.name).toMatch(/^findock-hot-bundle-.*\.json\.gz$/);

    const gh = parseGitHubReleasePayload({
      tag_name: 'v1.6.1',
      body: 'Update test',
      html_url: 'https://github.com/Leemuss/FinDock/releases/tag/v1.6.1',
      assets: [
        { name: 'FinDock-1.6.1-android.apk', browser_download_url: 'https://x/a.apk', size: 3100000 },
      ],
    });
    expect(gh?.version).toBe('1.6.1');
    expect(selectAndroidApkAsset(gh!.assets)?.browser_download_url).toBe('https://x/a.apk');
  });
});
