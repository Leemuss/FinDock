import {
  AppSettings,
  DiagnosticLogEntry,
  FinDockBackup,
  FundDetailBundle,
  HoldingRecord,
  IndexCatalogDocument,
  IndexCatalogEntry,
  IndexSeriesSnapshot,
  LegacyImportSummary,
  SecurityAnalysisSnapshot,
} from '../../shared/types';
import { normalizeAssetIdentifier } from '../../shared/domain/assetIdentifier';
import {
  computeIndexFingerprint,
  findVerifiedIndex,
  isBuiltInIndex,
  sha256Hex,
} from '../../shared/domain/verifiedIndices';
import type { MarketCacheSnapshot } from '../../main/storageService';

const KEY_PREFIX = 'findock:v1:';
const DEFAULT_WATCHLIST: string[] = ['600519', '000001', '510300', '159915'];

const DEFAULT_SETTINGS: AppSettings = {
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
  cloudApiEnabled: false,
  cloudApiUrl: '',
  cloudApiToken: '',
};

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function createFallbackStore(): KeyValueStore {
  const mem = new Map<string, string>();
  return {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => {
      mem.set(k, v);
    },
    removeItem: (k) => {
      mem.delete(k);
    },
  };
}

function resolveBrowserStore(): KeyValueStore {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Restricted storage environment
  }
  return createFallbackStore();
}

export class MemoryDiagnosticLogger {
  private readonly entries: DiagnosticLogEntry[] = [];

  private push(level: 'info' | 'warn' | 'error', scope: string, message: string, durationMs?: number) {
    this.entries.unshift({
      timestamp: new Date().toISOString(),
      level,
      scope,
      message: message.slice(0, 320),
      durationMs,
    });
    if (this.entries.length > 120) {
      this.entries.length = 120;
    }
  }

  info(scope: string, message: string, durationMs?: number): void {
    this.push('info', scope, message, durationMs);
  }

  warn(scope: string, message: string, durationMs?: number): void {
    this.push('warn', scope, message, durationMs);
  }

  error(scope: string, message: string, durationMs?: number): void {
    this.push('error', scope, message, durationMs);
  }

  getRecent(): DiagnosticLogEntry[] {
    return [...this.entries];
  }
}

export function computeMobileBackupChecksum(backup: Omit<FinDockBackup, 'checksum'>): string {
  return sha256Hex(JSON.stringify({ ...backup, checksum: '' }));
}

function normalizeWatchlist(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const rawCode =
      typeof item === 'string'
        ? item
        : item && typeof item === 'object'
          ? String(
              (item as Record<string, unknown>).code ??
                (item as Record<string, unknown>).identifier ??
                '',
            )
          : '';
    const norm = normalizeAssetIdentifier(rawCode);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

function normalizeHoldings(raw: unknown): HoldingRecord[] {
  if (!Array.isArray(raw)) return [];
  const map = new Map<string, HoldingRecord>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const code = normalizeAssetIdentifier(String(rec.code ?? rec.identifier ?? ''));
    if (!code) continue;
    const quantity = Number(rec.quantity ?? 0);
    const holdingAmount = Number(rec.holdingAmount ?? 0);
    if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(holdingAmount) || holdingAmount < 0) {
      continue;
    }
    map.set(code, {
      code,
      quantity,
      holdingAmount,
      isTrayPinned: Boolean(rec.isTrayPinned ?? false),
    });
  }
  return Array.from(map.values());
}

export class MobileStorageAdapter {
  readonly dataDir = '应用沙盒存储 · 备份导出路径 /storage/emulated/0/Download/FinDock/';
  private readonly store: KeyValueStore;
  private settings: AppSettings;
  private watchlist: string[];
  private holdings: HoldingRecord[];
  private indexCatalog: IndexCatalogDocument;
  private marketCache: MarketCacheSnapshot = {};
  private readonly indexCache = new Map<string, IndexSeriesSnapshot>();
  private readonly securityCache = new Map<string, SecurityAnalysisSnapshot>();
  private readonly fundCache = new Map<string, FundDetailBundle>();

  constructor(store?: KeyValueStore) {
    this.store = store ?? resolveBrowserStore();
    this.settings = this.loadSettings();
    this.watchlist = this.loadWatchlist();
    this.holdings = this.loadHoldings();
    this.indexCatalog = this.loadIndexCatalog();
  }

  private readKey<T>(name: string): T | null {
    try {
      const raw = this.store.getItem(`${KEY_PREFIX}${name}`);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  private writeKey(name: string, value: unknown): void {
    try {
      this.store.setItem(`${KEY_PREFIX}${name}`, JSON.stringify(value));
    } catch {
      // Ignore quota exceeded on transient cache writes
    }
  }

  private loadSettings(): AppSettings {
    const raw = this.readKey<Partial<AppSettings>>('settings');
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

  private loadWatchlist(): string[] {
    const raw = this.readKey<unknown>('watchlist');
    if (!raw) return [...DEFAULT_WATCHLIST];
    const norm = normalizeWatchlist(raw);
    return norm.length > 0 ? norm : [...DEFAULT_WATCHLIST];
  }

  private loadHoldings(): HoldingRecord[] {
    const raw = this.readKey<unknown>('holdings');
    return raw ? normalizeHoldings(raw) : [];
  }

  private loadIndexCatalog(): IndexCatalogDocument {
    const raw = this.readKey<IndexCatalogDocument>('indexCatalog');
    if (!raw || !Array.isArray(raw.entries)) {
      return { version: 1, revision: 0, entries: [] };
    }
    const entries = raw.entries.filter(
      (e) => e && e.instrumentId && !isBuiltInIndex(e.instrumentId) && Boolean(findVerifiedIndex(e.instrumentId)),
    );
    return { version: 1, revision: Number(raw.revision ?? 0) || 0, entries };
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
    this.writeKey('settings', this.settings);
    return this.getSettings();
  }

  getWatchlist(): string[] {
    return [...this.watchlist];
  }

  async saveWatchlist(codes: string[]): Promise<string[]> {
    this.watchlist = normalizeWatchlist(codes);
    this.writeKey('watchlist', this.watchlist);
    return this.getWatchlist();
  }

  getHoldings(): HoldingRecord[] {
    return this.holdings.map((h) => ({ ...h }));
  }

  async saveHoldings(holdings: HoldingRecord[]): Promise<HoldingRecord[]> {
    this.holdings = normalizeHoldings(holdings);
    this.writeKey('holdings', this.holdings);
    return this.getHoldings();
  }

  getIndexCatalog(): IndexCatalogDocument {
    return {
      ...this.indexCatalog,
      entries: this.indexCatalog.entries.map((e) => ({ ...e })),
    };
  }

  async addIndexCatalogEntry(entry: IndexCatalogEntry): Promise<IndexCatalogDocument> {
    if (isBuiltInIndex(entry.instrumentId)) return this.getIndexCatalog();
    const next = this.indexCatalog.entries.filter((e) => e.instrumentId !== entry.instrumentId);
    next.push({
      ...entry,
      definitionFingerprint: entry.definitionFingerprint || computeIndexFingerprint(entry.instrumentId),
    });
    this.indexCatalog = {
      version: 1,
      revision: this.indexCatalog.revision + 1,
      entries: next,
    };
    this.writeKey('indexCatalog', this.indexCatalog);
    return this.getIndexCatalog();
  }

  async removeIndexCatalogEntry(instrumentId: string): Promise<IndexCatalogDocument> {
    if (isBuiltInIndex(instrumentId)) return this.getIndexCatalog();
    this.indexCatalog = {
      version: 1,
      revision: this.indexCatalog.revision + 1,
      entries: this.indexCatalog.entries.filter((e) => e.instrumentId !== instrumentId),
    };
    this.writeKey('indexCatalog', this.indexCatalog);
    return this.getIndexCatalog();
  }

  getMarketCache(): MarketCacheSnapshot {
    return this.marketCache;
  }

  updateMarketCache(mutator: (cache: MarketCacheSnapshot) => void): void {
    mutator(this.marketCache);
  }

  async flushPendingCache(): Promise<void> {
    // In-memory cache only on mobile
  }

  readIndexAnalysisCache(instrumentId: string): IndexSeriesSnapshot | null {
    return this.indexCache.get(instrumentId) ?? null;
  }

  async writeIndexAnalysisCache(snapshot: IndexSeriesSnapshot): Promise<void> {
    if (snapshot.points.length > 0) this.indexCache.set(snapshot.instrumentId, snapshot);
  }

  readSecurityAnalysisCache(assetKey: string): SecurityAnalysisSnapshot | null {
    return this.securityCache.get(assetKey) ?? null;
  }

  async writeSecurityAnalysisCache(snapshot: SecurityAnalysisSnapshot): Promise<void> {
    if (snapshot.points.length > 0) this.securityCache.set(snapshot.key, snapshot);
  }

  readFundDetailCache(identifier: string): FundDetailBundle | null {
    return this.fundCache.get(identifier) ?? null;
  }

  async writeFundDetailCache(bundle: FundDetailBundle): Promise<void> {
    this.fundCache.set(bundle.identifier, bundle);
  }

  async clearCache(): Promise<void> {
    this.marketCache = {};
    this.indexCache.clear();
    this.securityCache.clear();
    this.fundCache.clear();
  }

  buildBackupPayload(): FinDockBackup {
    const base: Omit<FinDockBackup, 'checksum'> = {
      version: 1,
      dataFormat: 'findock-backup-v1',
      exportedAtUtc: new Date().toISOString(),
      watchlist: this.getWatchlist(),
      holdings: this.getHoldings(),
      indexCatalog: this.getIndexCatalog(),
      settings: this.getSettings(),
    };
    return {
      ...base,
      checksum: computeMobileBackupChecksum(base),
    };
  }

  async importBackupJson(rawJson: string): Promise<LegacyImportSummary> {
    const parsed = JSON.parse(rawJson.replace(/^\uFEFF/, '').trim()) as Record<string, unknown>;
    const dataFormat = String(parsed.dataFormat ?? '');
    if (dataFormat === 'findock-backup-v1' && typeof parsed.checksum === 'string' && parsed.checksum) {
      const unsigned: Omit<FinDockBackup, 'checksum'> = {
        version: parsed.version as number,
        dataFormat,
        exportedAtUtc: parsed.exportedAtUtc as string,
        watchlist: parsed.watchlist as string[],
        holdings: parsed.holdings as HoldingRecord[],
        indexCatalog: parsed.indexCatalog as IndexCatalogDocument,
        settings: parsed.settings as Partial<AppSettings> | undefined,
      };
      const expected = computeMobileBackupChecksum(unsigned);
      if (expected.toUpperCase() !== parsed.checksum.toUpperCase()) {
        throw new Error('备份文件校验和 (SHA-256) 不匹配，已拒绝导入');
      }
    }

    const importedWl = normalizeWatchlist(parsed.watchlist);
    const importedHoldings = normalizeHoldings(parsed.holdings);
    const catalogObj = parsed.indexCatalog as IndexCatalogDocument | undefined;
    const importedEntries = Array.isArray(catalogObj?.entries)
      ? catalogObj!.entries.filter(
          (e) => e && !isBuiltInIndex(e.instrumentId) && Boolean(findVerifiedIndex(e.instrumentId)),
        )
      : [];

    if (importedWl.length > 0) await this.saveWatchlist(importedWl);
    await this.saveHoldings(importedHoldings);
    if (importedEntries.length > 0) {
      this.indexCatalog = {
        version: 1,
        revision: this.indexCatalog.revision + 1,
        entries: importedEntries,
      };
      this.writeKey('indexCatalog', this.indexCatalog);
    }
    if (parsed.settings && typeof parsed.settings === 'object') {
      await this.saveSettings(parsed.settings as Partial<AppSettings>);
    }

    return {
      watchlistImported: importedWl.length,
      holdingsImported: importedHoldings.length,
      catalogImported: importedEntries.length,
      sourceLabel: 'FinDock JSON 备份',
      warnings: [],
    };
  }
}
