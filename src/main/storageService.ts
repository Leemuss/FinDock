import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  AppSettings,
  Candle,
  FinDockBackup,
  FundDetailBundle,
  HoldingRecord,
  IndexCatalogDocument,
  IndexCatalogEntry,
  IndexSeriesSnapshot,
  IntradaySeries,
  LegacyImportSummary,
  MarketBreadthSummary,
  MarketIndex,
  MarketNewsItem,
  SectorPerformance,
  SecurityAnalysisSnapshot,
  StockQuote,
} from '../shared/types';
import { normalizeAssetIdentifier } from '../shared/domain/assetIdentifier';
import {
  findVerifiedIndex,
  getIndexFingerprintPayload,
  isBuiltInIndex,
} from '../shared/domain/verifiedIndices';

export const DEFAULT_WATCHLIST: string[] = ['600519', '000001', '510300', '159915'];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  fontDensity: 'standard',
  amountUnit: 'auto',
  privacy: {
    hideShares: false,
    hideAmount: false,
    hidePnl: false,
    hideTotal: false,
  },
  chartAdjust: 'qfq',
  chartSubIndicator: 'vol',
  chartShowBoll: false,
  refreshIntervalSeconds: 15,
  listRefreshSeconds: 5,
  realtimeStreamEnabled: true,
  h00922LastKnownDate: null,
  autoCheckUpdate: true,
  ignoredUpdateVersion: null,
};

export interface MarketCacheSnapshot {
  indices?: { data: MarketIndex[]; source: string; observedAt: string };
  globalIndices?: { data: MarketIndex[]; source: string; observedAt: string };
  globalHot?: Record<string, { data: StockQuote[]; source: string; observedAt: string }>;
  breadth?: { data: MarketBreadthSummary; source: string; observedAt: string };
  sectors?: { data: SectorPerformance[]; source: string; observedAt: string };
  news?: { data: MarketNewsItem[]; source: string; observedAt: string };
  quotes?: Record<string, { quote: StockQuote; observedAt: string }>;
  candles?: Record<string, { data: Candle[]; source: string; observedAt: string }>;
  intraday?: Record<string, { data: IntradaySeries; source: string; observedAt: string }>;
}

export async function writeAtomicJson(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  await fsp.mkdir(dir, { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const serialized = JSON.stringify(data, null, 2);

  const fh = await fsp.open(tempPath, 'w');
  try {
    await fh.writeFile(serialized, 'utf-8');
    await fh.sync();
  } finally {
    await fh.close();
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await fsp.rename(tempPath, filePath);
      return;
    } catch (err) {
      lastErr = err;
      await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
  try {
    await fsp.unlink(tempPath);
  } catch {
    // Ignore cleanup error
  }
  throw lastErr;
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '').trim();
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function sanitizeFileKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

export function computeIndexFingerprint(instrumentId: string): string {
  const def = findVerifiedIndex(instrumentId);
  if (!def) return '';
  return crypto
    .createHash('sha256')
    .update(getIndexFingerprintPayload(def), 'utf-8')
    .digest('hex')
    .toUpperCase();
}

export function computeBackupChecksum(backup: Omit<FinDockBackup, 'checksum'>): string {
  const payload = JSON.stringify({ ...backup, checksum: '' });
  return crypto.createHash('sha256').update(payload, 'utf-8').digest('hex').toUpperCase();
}

function pickProp<T = unknown>(obj: Record<string, unknown>, ...keys: string[]): T | undefined {
  for (const key of keys) {
    if (key in obj && obj[key] !== undefined) {
      return obj[key] as T;
    }
  }
  return undefined;
}

function normalizeWatchlistEntries(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const codeStr =
      typeof item === 'string'
        ? item
        : item && typeof item === 'object'
          ? String(pickProp(item as Record<string, unknown>, 'code', 'Code', 'identifier', 'Identifier') ?? '')
          : '';
    const normalized = normalizeAssetIdentifier(codeStr);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

function normalizeHoldingEntries(raw: unknown): HoldingRecord[] {
  if (!Array.isArray(raw)) return [];
  const byCode = new Map<string, HoldingRecord>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawCode = String(pickProp(rec, 'code', 'Code', 'identifier', 'Identifier') ?? '');
    const normalized = normalizeAssetIdentifier(rawCode);
    if (!normalized) continue;
    const quantity = Number(pickProp(rec, 'quantity', 'Quantity') ?? 0);
    const holdingAmount = Number(pickProp(rec, 'holdingAmount', 'HoldingAmount') ?? 0);
    const isTrayPinned = Boolean(pickProp(rec, 'isTrayPinned', 'IsTrayPinned') ?? false);
    if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(holdingAmount) || holdingAmount < 0) {
      continue;
    }
    byCode.set(normalized, {
      code: normalized,
      quantity,
      holdingAmount,
      isTrayPinned,
    });
  }
  return Array.from(byCode.values());
}

function normalizeCatalogEntries(raw: unknown): IndexCatalogEntry[] {
  if (!raw || typeof raw !== 'object') return [];
  const doc = raw as Record<string, unknown>;
  const rawEntries = pickProp<unknown[]>(doc, 'entries', 'Entries');
  if (!Array.isArray(rawEntries)) return [];

  const seen = new Set<string>();
  const valid: IndexCatalogEntry[] = [];
  for (const item of rawEntries) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const instrumentId = String(pickProp(rec, 'instrumentId', 'InstrumentId') ?? '');
    if (!instrumentId || isBuiltInIndex(instrumentId) || seen.has(instrumentId)) continue;
    const def = findVerifiedIndex(instrumentId);
    if (!def) continue;
    seen.add(instrumentId);
    valid.push({
      instrumentId,
      definitionFingerprint:
        String(pickProp(rec, 'definitionFingerprint', 'DefinitionFingerprint') ?? '') ||
        computeIndexFingerprint(instrumentId),
      verifiedAtUtc:
        String(pickProp(rec, 'verifiedAtUtc', 'VerifiedAtUtc') ?? '') || new Date().toISOString(),
      historyStart: String(pickProp(rec, 'historyStart', 'HistoryStart') ?? def.defaultStart),
      historyEnd: String(pickProp(rec, 'historyEnd', 'HistoryEnd') ?? def.defaultStart),
      sampleCount: Math.max(0, Number(pickProp(rec, 'sampleCount', 'SampleCount') ?? 0)),
      hasOhlc: Boolean(pickProp(rec, 'hasOhlc', 'HasOhlc') ?? def.kind === 'price'),
    });
  }
  return valid;
}

export class StorageService {
  readonly dataDir: string;
  private readonly cacheDir: string;
  private readonly indexCacheDir: string;
  private readonly securityCacheDir: string;
  private readonly fundCacheDir: string;

  private settings: AppSettings;
  private watchlist: string[];
  private holdings: HoldingRecord[];
  private indexCatalog: IndexCatalogDocument;
  private marketCache: MarketCacheSnapshot;
  private cacheFlushTimer: NodeJS.Timeout | null = null;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    this.cacheDir = path.join(dataDir, 'cache');
    this.indexCacheDir = path.join(this.cacheDir, 'index-analysis');
    this.securityCacheDir = path.join(this.cacheDir, 'security-analysis');
    this.fundCacheDir = path.join(this.cacheDir, 'funds');

    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.cacheDir, { recursive: true });

    this.settings = this.loadSettingsFromDisk();
    this.watchlist = this.loadWatchlistFromDisk();
    this.holdings = this.loadHoldingsFromDisk();
    this.indexCatalog = this.loadIndexCatalogFromDisk();
    this.marketCache = readJsonSafe<MarketCacheSnapshot>(this.marketCachePath) ?? {};
  }

  private get settingsPath(): string {
    return path.join(this.dataDir, 'settings.json');
  }

  private get watchlistPath(): string {
    return path.join(this.dataDir, 'watchlist.json');
  }

  private get portfolioPath(): string {
    return path.join(this.dataDir, 'portfolio.json');
  }

  private get indexCatalogPath(): string {
    return path.join(this.dataDir, 'index-catalog.json');
  }

  private get marketCachePath(): string {
    return path.join(this.cacheDir, 'market-cache.json');
  }

  private loadSettingsFromDisk(): AppSettings {
    const raw = readJsonSafe<Partial<AppSettings>>(this.settingsPath);
    if (!raw) return { ...DEFAULT_SETTINGS, privacy: { ...DEFAULT_SETTINGS.privacy } };
    return {
      ...DEFAULT_SETTINGS,
      ...raw,
      privacy: {
        ...DEFAULT_SETTINGS.privacy,
        ...(raw.privacy ?? {}),
      },
    };
  }

  private loadWatchlistFromDisk(): string[] {
    const raw = readJsonSafe<unknown>(this.watchlistPath);
    if (!raw) return [...DEFAULT_WATCHLIST];
    const normalized = normalizeWatchlistEntries(raw);
    return normalized.length > 0 ? normalized : [...DEFAULT_WATCHLIST];
  }

  private loadHoldingsFromDisk(): HoldingRecord[] {
    const raw = readJsonSafe<unknown>(this.portfolioPath);
    if (!raw) return [];
    return normalizeHoldingEntries(raw);
  }

  private loadIndexCatalogFromDisk(): IndexCatalogDocument {
    const raw = readJsonSafe<Record<string, unknown>>(this.indexCatalogPath);
    if (!raw) return { version: 1, revision: 0, entries: [] };
    return {
      version: Number(raw.version ?? 1) || 1,
      revision: Number(raw.revision ?? 0) || 0,
      entries: normalizeCatalogEntries(raw),
    };
  }

  getSettings(): AppSettings {
    return { ...this.settings, privacy: { ...this.settings.privacy } };
  }

  async saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    this.settings = {
      ...this.settings,
      ...patch,
      privacy: {
        ...this.settings.privacy,
        ...(patch.privacy ?? {}),
      },
    };
    await writeAtomicJson(this.settingsPath, this.settings);
    return this.getSettings();
  }

  getWatchlist(): string[] {
    return [...this.watchlist];
  }

  async saveWatchlist(codes: string[]): Promise<string[]> {
    const normalized = normalizeWatchlistEntries(codes);
    this.watchlist = normalized;
    await writeAtomicJson(this.watchlistPath, this.watchlist);
    return this.getWatchlist();
  }

  getHoldings(): HoldingRecord[] {
    return this.holdings.map((h) => ({ ...h }));
  }

  async saveHoldings(holdings: HoldingRecord[]): Promise<HoldingRecord[]> {
    this.holdings = normalizeHoldingEntries(holdings);
    await writeAtomicJson(this.portfolioPath, this.holdings);
    return this.getHoldings();
  }

  getIndexCatalog(): IndexCatalogDocument {
    return {
      ...this.indexCatalog,
      entries: this.indexCatalog.entries.map((e) => ({ ...e })),
    };
  }

  async addIndexCatalogEntry(entry: IndexCatalogEntry): Promise<IndexCatalogDocument> {
    if (isBuiltInIndex(entry.instrumentId)) {
      return this.getIndexCatalog();
    }
    const existingIdx = this.indexCatalog.entries.findIndex(
      (e) => e.instrumentId === entry.instrumentId,
    );
    const nextEntries = [...this.indexCatalog.entries];
    if (existingIdx >= 0) {
      nextEntries[existingIdx] = entry;
    } else {
      nextEntries.push(entry);
    }
    this.indexCatalog = {
      version: 1,
      revision: this.indexCatalog.revision + 1,
      entries: nextEntries,
    };
    await writeAtomicJson(this.indexCatalogPath, this.indexCatalog);
    return this.getIndexCatalog();
  }

  async removeIndexCatalogEntry(instrumentId: string): Promise<IndexCatalogDocument> {
    if (isBuiltInIndex(instrumentId)) {
      return this.getIndexCatalog();
    }
    this.indexCatalog = {
      version: 1,
      revision: this.indexCatalog.revision + 1,
      entries: this.indexCatalog.entries.filter((e) => e.instrumentId !== instrumentId),
    };
    await writeAtomicJson(this.indexCatalogPath, this.indexCatalog);
    return this.getIndexCatalog();
  }

  // =========================================================================
  // Market Cache (Never overwrite non-empty cache with empty payload)
  // =========================================================================

  getMarketCache(): MarketCacheSnapshot {
    return this.marketCache;
  }

  updateMarketCache(mutator: (cache: MarketCacheSnapshot) => void): void {
    mutator(this.marketCache);
    this.scheduleMarketCacheFlush();
  }

  private scheduleMarketCacheFlush(): void {
    if (this.cacheFlushTimer) {
      clearTimeout(this.cacheFlushTimer);
    }
    this.cacheFlushTimer = setTimeout(() => {
      this.cacheFlushTimer = null;
      void writeAtomicJson(this.marketCachePath, this.marketCache).catch(() => {
        // Non-fatal
      });
    }, 1200);
  }

  async flushPendingCache(): Promise<void> {
    if (this.cacheFlushTimer) {
      clearTimeout(this.cacheFlushTimer);
      this.cacheFlushTimer = null;
      await writeAtomicJson(this.marketCachePath, this.marketCache).catch(() => {});
    }
  }

  readIndexAnalysisCache(instrumentId: string): IndexSeriesSnapshot | null {
    const file = path.join(this.indexCacheDir, `${sanitizeFileKey(instrumentId)}.json`);
    const cached = readJsonSafe<IndexSeriesSnapshot>(file);
    return cached && Array.isArray(cached.points) && cached.points.length > 0 ? cached : null;
  }

  async writeIndexAnalysisCache(snapshot: IndexSeriesSnapshot): Promise<void> {
    if (!snapshot.points.length) return;
    const file = path.join(this.indexCacheDir, `${sanitizeFileKey(snapshot.instrumentId)}.json`);
    await writeAtomicJson(file, snapshot);
  }

  readSecurityAnalysisCache(assetKey: string): SecurityAnalysisSnapshot | null {
    const file = path.join(this.securityCacheDir, `${sanitizeFileKey(assetKey)}.json`);
    const cached = readJsonSafe<SecurityAnalysisSnapshot>(file);
    return cached && Array.isArray(cached.points) && cached.points.length > 0 ? cached : null;
  }

  async writeSecurityAnalysisCache(snapshot: SecurityAnalysisSnapshot): Promise<void> {
    if (!snapshot.points.length) return;
    const file = path.join(this.securityCacheDir, `${sanitizeFileKey(snapshot.key)}.json`);
    await writeAtomicJson(file, snapshot);
  }

  readFundDetailCache(identifier: string): FundDetailBundle | null {
    const file = path.join(this.fundCacheDir, `${sanitizeFileKey(identifier)}.json`);
    return readJsonSafe<FundDetailBundle>(file);
  }

  async writeFundDetailCache(bundle: FundDetailBundle): Promise<void> {
    const file = path.join(this.fundCacheDir, `${sanitizeFileKey(bundle.identifier)}.json`);
    await writeAtomicJson(file, bundle);
  }

  async clearCache(): Promise<void> {
    if (this.cacheFlushTimer) {
      clearTimeout(this.cacheFlushTimer);
      this.cacheFlushTimer = null;
    }
    this.marketCache = {};
    await fsp.rm(this.cacheDir, { recursive: true, force: true });
    await fsp.mkdir(this.cacheDir, { recursive: true });
  }

  // =========================================================================
  // Backup Export & Compatible Backup / Legacy Directory Import
  // =========================================================================

  async exportBackup(filePath: string): Promise<FinDockBackup> {
    const unsigned: Omit<FinDockBackup, 'checksum'> = {
      version: 1,
      dataFormat: 'findock-backup-v1',
      exportedAtUtc: new Date().toISOString(),
      watchlist: this.getWatchlist(),
      holdings: this.getHoldings(),
      indexCatalog: this.getIndexCatalog(),
      settings: this.getSettings(),
    };
    const backup: FinDockBackup = {
      ...unsigned,
      checksum: computeBackupChecksum(unsigned),
    };
    await writeAtomicJson(filePath, backup);
    return backup;
  }

  async importBackupFile(filePath: string): Promise<LegacyImportSummary> {
    const raw = readJsonSafe<Record<string, unknown>>(filePath);
    if (!raw) {
      throw new Error('备份文件为空或 JSON 格式无效。');
    }

    const version = Number(pickProp(raw, 'version', 'Version') ?? 1);
    const dataFormat = String(pickProp(raw, 'dataFormat', 'DataFormat') ?? '');
    if (version > 3) {
      throw new Error(`不支持的备份版本: v${version}`);
    }

    // Verify FinDock v1 checksum when present
    if (dataFormat === 'findock-backup-v1' && typeof raw.checksum === 'string' && raw.checksum) {
      const unsigned = {
        version: raw.version as number,
        dataFormat: raw.dataFormat as string,
        exportedAtUtc: raw.exportedAtUtc as string,
        watchlist: raw.watchlist as string[],
        holdings: raw.holdings as HoldingRecord[],
        indexCatalog: raw.indexCatalog as IndexCatalogDocument,
        settings: raw.settings as Partial<AppSettings> | undefined,
      };
      const expected = computeBackupChecksum(unsigned);
      if (expected.toUpperCase() !== raw.checksum.toUpperCase()) {
        throw new Error('备份文件校验和验证失败，文件可能已损坏。');
      }
    }

    const rawWatchlist = pickProp(raw, 'watchlist', 'Watchlist');
    const rawHoldings = pickProp(raw, 'holdings', 'Holdings');
    const rawCatalog = pickProp(raw, 'indexCatalog', 'IndexCatalog');
    const rawSettings = pickProp<Partial<AppSettings>>(raw, 'settings', 'Settings');

    const importedWatchlist = normalizeWatchlistEntries(rawWatchlist);
    const importedHoldings = normalizeHoldingEntries(rawHoldings);
    const importedCatalogEntries = normalizeCatalogEntries(rawCatalog);

    const warnings: string[] = [];
    if (importedWatchlist.length > 0) {
      await this.saveWatchlist(importedWatchlist);
    }
    if (importedHoldings.length > 0) {
      await this.saveHoldings(importedHoldings);
    }
    for (const entry of importedCatalogEntries) {
      await this.addIndexCatalogEntry(entry);
    }
    if (rawSettings && typeof rawSettings === 'object') {
      await this.saveSettings(rawSettings);
    }

    return {
      watchlistImported: importedWatchlist.length,
      holdingsImported: importedHoldings.length,
      catalogImported: importedCatalogEntries.length,
      sourceLabel: dataFormat || `legacy-backup-v${version}`,
      warnings,
    };
  }

  async importLegacyDataDirectory(dirPath: string): Promise<LegacyImportSummary> {
    if (!fs.existsSync(dirPath)) {
      throw new Error('所选目录不存在。');
    }
    const warnings: string[] = [];
    const wlFile = path.join(dirPath, 'watchlist.json');
    const pfFile = path.join(dirPath, 'portfolio.json');
    const catFile = path.join(dirPath, 'index-analysis', 'catalog.v1.json');

    const rawWatchlist = readJsonSafe<unknown>(wlFile);
    const rawPortfolio = readJsonSafe<unknown>(pfFile);
    const rawCatalog = readJsonSafe<unknown>(catFile);

    const importedWatchlist = normalizeWatchlistEntries(rawWatchlist);
    const importedHoldings = normalizeHoldingEntries(rawPortfolio);
    const importedCatalog = normalizeCatalogEntries(rawCatalog);

    if (
      importedWatchlist.length === 0 &&
      importedHoldings.length === 0 &&
      importedCatalog.length === 0
    ) {
      throw new Error(
        '未在所选目录中发现可导入的数据文件（watchlist.json / portfolio.json / index-analysis/catalog.v1.json）。',
      );
    }

    if (importedWatchlist.length > 0) {
      const mergedWatchlist = Array.from(new Set([...this.watchlist, ...importedWatchlist]));
      await this.saveWatchlist(mergedWatchlist);
    } else if (fs.existsSync(wlFile)) {
      warnings.push('watchlist.json 中未解析到有效代码。');
    }

    if (importedHoldings.length > 0) {
      const merged = new Map<string, HoldingRecord>();
      for (const h of this.holdings) merged.set(h.code, h);
      for (const h of importedHoldings) merged.set(h.code, h);
      await this.saveHoldings(Array.from(merged.values()));
    } else if (fs.existsSync(pfFile)) {
      warnings.push('portfolio.json 中未解析到有效持仓记录。');
    }

    for (const entry of importedCatalog) {
      await this.addIndexCatalogEntry(entry);
    }

    return {
      watchlistImported: importedWatchlist.length,
      holdingsImported: importedHoldings.length,
      catalogImported: importedCatalog.length,
      sourceLabel: '本地 data/ 目录导入',
      warnings,
    };
  }
}
