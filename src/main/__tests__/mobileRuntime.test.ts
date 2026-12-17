import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeIndexFingerprint, sha256Hex } from '../../shared/domain/verifiedIndices';
import {
  computeBackupChecksum,
  computeIndexFingerprint as storageFingerprint,
} from '../storageService';
import {
  KeyValueStore,
  MobileStorageAdapter,
  computeMobileBackupChecksum,
} from '../../renderer/mobile/mobileStorage';
import {
  base64ToBytes,
  buildTimestampedBackupFilename,
  isTransientStreamError,
  shouldForceCloseEastMoneyConnection,
} from '../../renderer/mobile/capacitorRuntime';
import { selectHotBundleAsset } from '../../shared/domain/versionCheck';

function createMemoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('Mobile Runtime & Zero-Node Core Compatibility', () => {
  it('computes pure-JS SHA-256 identically to Node crypto across ASCII, boundary, and UTF-8 strings', () => {
    const samples = [
      '',
      'abc',
      'a'.repeat(55),
      'a'.repeat(56),
      'a'.repeat(64),
      'a'.repeat(128),
      'FinDock 财坞 — 上证指数 000001 / 中证红利低波动 H30269',
      JSON.stringify({
        version: 1,
        watchlist: ['600519', 'global:105.NVDA', 'global:116.00700'],
        chinese: '主力净流入',
      }),
    ];

    for (const s of samples) {
      const expected = crypto.createHash('sha256').update(s, 'utf8').digest('hex').toUpperCase();
      expect(sha256Hex(s)).toBe(expected);
    }
  });

  it('keeps computeIndexFingerprint identical between shared domain and desktop storageService', () => {
    for (const id of ['csi:H00922:total-return', 'csi:000922:price']) {
      expect(computeIndexFingerprint(id)).toBe(storageFingerprint(id));
      expect(computeIndexFingerprint(id)).toMatch(/^[0-9A-F]{64}$/);
    }
  });

  it('decodes base64-encoded GBK Tencent quote bytes without Mojibake', () => {
    // GBK bytes for "上证指数": C9 CF D6 A4 D6 B8 CA FD
    const gbkBytes = Uint8Array.from([
      ...Array.from('v_sh000001="1~').map((c) => c.charCodeAt(0)),
      0xc9,
      0xcf,
      0xd6,
      0xa4,
      0xd6,
      0xb8,
      0xca,
      0xfd,
      ...Array.from('~000001~3388.45";').map((c) => c.charCodeAt(0)),
    ]);
    const b64 = Buffer.from(gbkBytes).toString('base64');
    const decodedBytes = base64ToBytes(b64);
    const text = new TextDecoder('gbk').decode(decodedBytes);
    expect(text).toContain('上证指数');
    expect(text).toContain('3388.45');
  });

  it('persists watchlist, holdings, settings and verifies cross-platform SHA-256 JSON backups', async () => {
    const store = createMemoryStore();
    const adapter1 = new MobileStorageAdapter(store);

    const watchlist = ['600519', 'global:105.NVDA', 'global:116.00700', 'fund:110011'];
    await adapter1.saveSettings({ theme: 'dark', listRefreshSeconds: 10 });
    await adapter1.saveWatchlist(watchlist);
    await adapter1.saveHoldings([{ code: '600519', quantity: 100, holdingAmount: 150000 }]);

    // Reload from same backing store (simulates Android app cold restart)
    const adapter2 = new MobileStorageAdapter(store);
    expect(adapter2.getSettings().theme).toBe('dark');
    expect(adapter2.getSettings().listRefreshSeconds).toBe(10);
    expect(adapter2.getWatchlist()).toEqual(watchlist);
    expect(adapter2.getHoldings()).toHaveLength(1);
    expect(adapter2.getHoldings()[0].code).toBe('600519');

    // Export FinDock v1 backup and verify bit-for-bit checksum parity with desktop StorageService
    const backup = adapter2.buildBackupPayload();
    expect(backup.dataFormat).toBe('findock-backup-v1');
    const { checksum, ...unsigned } = backup;
    expect(checksum).toBe(computeMobileBackupChecksum(unsigned));
    expect(checksum).toBe(computeBackupChecksum(unsigned));
    const nodeHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ ...unsigned, checksum: '' }), 'utf8')
      .digest('hex')
      .toUpperCase();
    expect(checksum).toBe(nodeHash);

    // Import into a brand-new adapter
    const freshAdapter = new MobileStorageAdapter(createMemoryStore());
    const summary = await freshAdapter.importBackupJson(JSON.stringify(backup));
    expect(summary.watchlistImported).toBe(4);
    expect(summary.holdingsImported).toBe(1);
    expect(freshAdapter.getWatchlist()).toEqual(watchlist);
    expect(freshAdapter.getSettings().theme).toBe('dark');

    // Tampered backup must be rejected
    const tampered = { ...backup, watchlist: ['000001'] };
    await expect(freshAdapter.importBackupJson(JSON.stringify(tampered))).rejects.toThrow(
      /校验和/,
    );
  });

  it('generates timestamped Android backup filenames and registers FinDockBackup native plugin', () => {
    const fname = buildTimestampedBackupFilename(new Date(2026, 11, 16, 15, 25, 9));
    expect(fname).toBe('findock-backup-20261216-152509.json');

    const adapter = new MobileStorageAdapter(createMemoryStore());
    expect(adapter.dataDir).toContain('/storage/emulated/0/Download/FinDock/');

    const mainAct = fs.readFileSync(
      path.resolve(process.cwd(), 'android/app/src/main/java/com/findock/app/MainActivity.java'),
      'utf8',
    );
    expect(mainAct).toContain('registerPlugin(FinDockBackupPlugin.class)');

    const pluginJava = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'android/app/src/main/java/com/findock/app/FinDockBackupPlugin.java',
      ),
      'utf8',
    );
    expect(pluginJava).toContain('MediaStore.Downloads.EXTERNAL_CONTENT_URI');
    expect(pluginJava).toContain('/storage/emulated/0/Download/FinDock/');
    expect(pluginJava).toContain('FileProvider.getUriForFile');
  });

  it('forces Connection: close for EastMoney push hosts and classifies Android OkHttp EOF errors', () => {
    expect(shouldForceCloseEastMoneyConnection('https://push2.eastmoney.com/api/qt/stock/details/get')).toBe(true);
    expect(shouldForceCloseEastMoneyConnection('https://82.push2his.eastmoney.com/api/qt/stock/fflow/daykline/get')).toBe(true);
    expect(shouldForceCloseEastMoneyConnection('https://qt.gtimg.cn/q=sh600104')).toBe(false);

    expect(isTransientStreamError(new Error('unexpected end of stream on com.android.okhttp.Address@766b1180'))).toBe(true);
    expect(isTransientStreamError(new Error('java.io.EOFException'))).toBe(true);
    expect(isTransientStreamError(new Error('HTTP 401 Unauthorized'))).toBe(false);

    // Default settings must keep private cloud acceleration disabled with empty credentials
    const adapter = new MobileStorageAdapter(createMemoryStore());
    expect(adapter.getSettings().cloudApiEnabled).toBe(false);
    expect(adapter.getSettings().cloudApiUrl).toBe('');
    expect(adapter.getSettings().cloudApiToken).toBe('');

    // Android manifest & network security config must allow user-configured HTTP private cloud gateways
    const manifestXml = fs.readFileSync(
      path.resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml'),
      'utf8',
    );
    expect(manifestXml).toContain('android:usesCleartextTraffic="true"');
    expect(manifestXml).toContain('android:networkSecurityConfig="@xml/network_security_config"');

    const netSecXml = fs.readFileSync(
      path.resolve(process.cwd(), 'android/app/src/main/res/xml/network_security_config.xml'),
      'utf8',
    );
    expect(netSecXml).toContain('cleartextTrafficPermitted="true"');

    // Android native hot-update plugin registration, SHA-256 verification & boot crash-loop guard
    const mainAct = fs.readFileSync(
      path.resolve(process.cwd(), 'android/app/src/main/java/com/findock/app/MainActivity.java'),
      'utf8',
    );
    expect(mainAct).toContain('FinDockHotUpdatePlugin.guardBootBeforeBridge(this)');
    expect(mainAct).toContain('registerPlugin(FinDockHotUpdatePlugin.class)');

    const hotJava = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'android/app/src/main/java/com/findock/app/FinDockHotUpdatePlugin.java',
      ),
      'utf8',
    );
    expect(hotJava).toContain('MessageDigest.getInstance("SHA-256")');
    expect(hotJava).toContain('bridge.setServerBasePath');
    expect(hotJava).toContain('bridge.setServerAssetPath');
    expect(hotJava).toContain('isSafeRelativePath');

    const pickedHot = selectHotBundleAsset([
      { name: 'FinDock-1.6.8-android.apk', browser_download_url: 'https://x/a.apk', size: 3000000 },
      { name: 'findock-hot-bundle-1.6.8.json.gz', browser_download_url: 'https://x/hot.json.gz', size: 280000 },
    ]);
    expect(pickedHot?.name).toBe('findock-hot-bundle-1.6.8.json.gz');
  });
});
