import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { StorageService, writeAtomicJson } from '../storageService';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('StorageService & Compatible Legacy Migration', () => {
  it('writes JSON atomically and persists watchlist, holdings, and settings', async () => {
    const dir = createTempDir('findock-storage-');
    const storage = new StorageService(dir);

    await storage.saveWatchlist(['600519', 'fund:110011', '600519', 'bad']);
    await storage.saveHoldings([
      { code: '600519', quantity: 100, holdingAmount: 160000, isTrayPinned: true },
      { code: 'fund:110011', quantity: 5000, holdingAmount: 12000 },
    ]);
    await storage.saveSettings({ theme: 'dark', fontDensity: 'compact' });

    const reloaded = new StorageService(dir);
    expect(reloaded.getWatchlist()).toEqual(['600519', 'fund:110011']);
    expect(reloaded.getHoldings().length).toBe(2);
    expect(reloaded.getSettings().theme).toBe('dark');
    expect(reloaded.getSettings().fontDensity).toBe('compact');
  });

  it('exports FinDock v1 backup with checksum and rejects tampered files', async () => {
    const dir = createTempDir('findock-backup-');
    const storage = new StorageService(dir);
    await storage.saveWatchlist(['000858', '510300']);
    await storage.saveHoldings([{ code: '000858', quantity: 200, holdingAmount: 30000 }]);

    const backupFile = path.join(dir, 'export.json');
    await storage.exportBackup(backupFile);

    const targetDir = createTempDir('findock-restore-');
    const restored = new StorageService(targetDir);
    const summary = await restored.importBackupFile(backupFile);
    expect(summary.watchlistImported).toBe(2);
    expect(summary.holdingsImported).toBe(1);
    expect(restored.getWatchlist()).toEqual(['000858', '510300']);

    // Tamper backup file and verify checksum fails
    const parsed = JSON.parse(fs.readFileSync(backupFile, 'utf-8'));
    parsed.watchlist.push('601318');
    await writeAtomicJson(backupFile, parsed);
    await expect(restored.importBackupFile(backupFile)).rejects.toThrow(/校验和/);
  });

  it('imports legacy v3 PascalCase backup and local data/ directory without touching source files', async () => {
    const legacyDir = createTempDir('legacy-backup-');
    const legacyBackupFile = path.join(legacyDir, 'legacy-backup.json');
    fs.writeFileSync(
      legacyBackupFile,
      JSON.stringify({
        Version: 3,
        DataFormat: 'legacy-backup-v3',
        Watchlist: ['600519', 'fund:005827'],
        Holdings: [{ Code: 'fund:005827', Quantity: 1234.5, HoldingAmount: 2500, IsTrayPinned: false }],
        IndexCatalog: {
          Version: 1,
          Revision: 2,
          Entries: [
            {
              InstrumentId: 'csi:H30269:price',
              DefinitionFingerprint: 'ABC',
              VerifiedAtUtc: '2026-10-15T00:00:00Z',
              HistoryStart: '2016-01-04',
              HistoryEnd: '2026-10-15',
              SampleCount: 2617,
              HasOhlc: true,
            },
          ],
        },
      }),
      'utf-8',
    );

    const dataDir = createTempDir('findock-import-');
    const storage = new StorageService(dataDir);
    const summary = await storage.importBackupFile(legacyBackupFile);
    expect(summary.watchlistImported).toBe(2);
    expect(summary.holdingsImported).toBe(1);
    expect(summary.catalogImported).toBe(1);
    expect(storage.getIndexCatalog().entries[0].instrumentId).toBe('csi:H30269:price');

    // Now test importing directly from a legacy local data/ folder
    const legacyDataDir = createTempDir('legacy-data-dir-');
    fs.writeFileSync(path.join(legacyDataDir, 'watchlist.json'), JSON.stringify(['601318', '512880']));
    fs.writeFileSync(
      path.join(legacyDataDir, 'portfolio.json'),
      JSON.stringify([{ Code: '601318', Quantity: 500, HoldingAmount: 24000 }]),
    );
    fs.mkdirSync(path.join(legacyDataDir, 'index-analysis'), { recursive: true });
    fs.writeFileSync(
      path.join(legacyDataDir, 'index-analysis', 'catalog.v1.json'),
      JSON.stringify({
        Version: 1,
        Revision: 1,
        Entries: [{ InstrumentId: 'csi:000300:price', HistoryStart: '2016-01-04', HistoryEnd: '2026-10-15', SampleCount: 2617 }],
      }),
    );

    const beforeRaw = fs.readFileSync(path.join(legacyDataDir, 'watchlist.json'), 'utf-8');
    const dirSummary = await storage.importLegacyDataDirectory(legacyDataDir);
    expect(dirSummary.watchlistImported).toBe(2);
    expect(dirSummary.holdingsImported).toBe(1);
    expect(dirSummary.catalogImported).toBe(1);
    expect(storage.getWatchlist()).toContain('601318');
    expect(fs.readFileSync(path.join(legacyDataDir, 'watchlist.json'), 'utf-8')).toBe(beforeRaw);
  });
});
