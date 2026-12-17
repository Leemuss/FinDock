import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  FinDockApi,
  RealtimeIntradayTick,
  RealtimeQuoteTick,
  RealtimeStreamStatus,
  UpdateState,
} from '../../shared/types';
import { isMutualFundId } from '../../shared/domain/assetIdentifier';
import { CloudGatewayClient, normalizeCloudGatewayUrl } from '../../shared/domain/cloudGateway';
import {
  compareVersions,
  FINDOCK_LATEST_RELEASE_API,
  FINDOCK_RELEASES_PAGE_URL,
  FINDOCK_STATIC_VERSION_URL,
  NormalizedReleaseInfo,
  parseGitHubReleasePayload,
  parseStaticVersionManifest,
  ReleaseAssetDescriptor,
  selectAndroidApkAsset,
  selectHotBundleAsset,
} from '../../shared/domain/versionCheck';
import { FetchLike, HttpClient } from '../../main/httpClient';
import { IndexAnalysisService } from '../../main/indexAnalysisService';
import { MarketDataService } from '../../main/marketDataService';
import { ScreenerAndDailyService } from '../../main/screenerAndDailyService';
import { SecurityAnalysisService } from '../../main/securityAnalysisService';
import { SmartMoneyService } from '../../main/smartMoneyService';
import type { DiagnosticLogger } from '../../main/logger';
import type { StorageService } from '../../main/storageService';
import { MemoryDiagnosticLogger, MobileStorageAdapter } from './mobileStorage';

const MOBILE_APP_VERSION = '1.6.8';

interface FinDockHotUpdateNativePlugin {
  getStatus(): Promise<{
    coreVersion: string;
    activeHotVersion: string | null;
    stagedHotVersion: string | null;
    serverBasePath: string | null;
  }>;
  confirmBoot(): Promise<{ confirmed: boolean }>;
  downloadAndStageHotBundle(options: {
    url: string;
    authHeader?: string;
  }): Promise<{
    version: string;
    minCoreVersion: string;
    sha256: string;
    fileCount: number;
    path: string;
  }>;
  applyHotBundle(): Promise<{ applied: boolean; version: string }>;
  rollbackHotBundle(): Promise<{ rolledBack: boolean; coreVersion: string }>;
  addListener(
    eventName: 'hotUpdateProgress',
    listenerFunc: (data: {
      progress: number;
      downloadedBytes: number;
      totalBytes: number;
    }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const FinDockHotUpdateNative = registerPlugin<FinDockHotUpdateNativePlugin>('FinDockHotUpdate');

/**
 * EastMoney push2/push2his endpoints frequently RST idle keep-alive sockets under mobile NAT;
 * forcing Connection: close prevents Android's built-in OkHttp pool from reusing half-closed streams.
 */
export function shouldForceCloseEastMoneyConnection(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === 'push2.eastmoney.com' ||
      host.endsWith('.push2.eastmoney.com') ||
      host === 'push2his.eastmoney.com' ||
      host.endsWith('.push2his.eastmoney.com')
    );
  } catch {
    return false;
  }
}

export function isTransientStreamError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    msg.includes('unexpected end of stream') ||
    msg.includes('eofexception') ||
    msg.includes('connection reset') ||
    msg.includes('broken pipe') ||
    msg.includes('socket closed')
  );
}

interface FinDockBackupNativePlugin {
  saveBackupToDownloads(options: {
    filename: string;
    content: string;
  }): Promise<{ saved: boolean; displayPath: string; uri?: string; bytes?: number }>;
  shareBackupFile(options: {
    filename: string;
    content: string;
  }): Promise<{ shared: boolean; filePath?: string }>;
}

const FinDockBackupNative = registerPlugin<FinDockBackupNativePlugin>('FinDockBackup');

export function buildTimestampedBackupFilename(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const d = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const t = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `findock-backup-${d}-${t}.json`;
}

export function base64ToBytes(b64: string): Uint8Array {
  const cleaned = b64.replace(/\s+/g, '');
  const bin = atob(cleaned);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function normalizeHeaders(input?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input) return out;
  if (input instanceof Headers) {
    input.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }
  if (Array.isArray(input)) {
    for (const [k, v] of input) out[k] = v;
    return out;
  }
  for (const [k, v] of Object.entries(input)) {
    if (v !== undefined) out[k] = String(v);
  }
  return out;
}

export function decodeCapacitorHttpBody(data: unknown): Uint8Array {
  if (typeof data === 'string') {
    const trimmed = data.trimStart();
    const looksPlainText =
      trimmed.startsWith('{') ||
      trimmed.startsWith('[') ||
      trimmed.startsWith('<') ||
      trimmed.startsWith('v_') ||
      trimmed.startsWith('jsonpgz(') ||
      trimmed.startsWith('jQuery');
    if (!looksPlainText) {
      const compact = data.replace(/\s+/g, '');
      if (
        compact.length > 0 &&
        compact.length % 4 === 0 &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(compact)
      ) {
        try {
          return base64ToBytes(compact);
        } catch {
          // Fall through to UTF-8 text encoding
        }
      }
    }
    return new TextEncoder().encode(data);
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return new TextEncoder().encode(JSON.stringify(data ?? ''));
}

export function buildSafeResponseHeaders(raw: unknown): Headers {
  const respHeaders = new Headers();
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!k || k === 'null' || k.startsWith(':') || v === undefined || v === null) continue;
      try {
        respHeaders.set(k, String(v));
      } catch {
        // Ignore non-standard or non-ISO-8859-1 Android HttpURLConnection header fields
      }
    }
  }
  return respHeaders;
}

/**
 * Native Android HTTP adapter via CapacitorHttp (runs in Android HttpURLConnection,
 * bypassing browser CORS while preserving custom Referer/User-Agent and raw GBK/UTF-8 bytes).
 */
export function createCapacitorFetch(): FetchLike {
  if (!Capacitor.isNativePlatform()) {
    return globalThis.fetch.bind(globalThis);
  }

  return async (url: string, init?: RequestInit): Promise<Response> => {
    const headers = normalizeHeaders(init?.headers);
    if (shouldForceCloseEastMoneyConnection(url) && !headers.Connection && !headers.connection) {
      headers.Connection = 'close';
    }

    const doRequest = () =>
      CapacitorHttp.get({
        url,
        headers,
        responseType: 'arraybuffer',
        connectTimeout: 10_000,
        readTimeout: 12_000,
      });

    let res;
    try {
      res = await doRequest();
    } catch (err) {
      if (!isTransientStreamError(err)) throw err;
      await new Promise((resolve) => setTimeout(resolve, 350));
      headers.Connection = 'close';
      res = await doRequest();
    }

    const bytes = decodeCapacitorHttpBody(res.data);
    const respHeaders = buildSafeResponseHeaders(res.headers);

    const bufferCopy = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(bufferCopy).set(bytes);
    return new Response(bufferCopy, {
      status: res.status || 200,
      headers: respHeaders,
    });
  };
}

export async function syncNativeStatusBar(theme: 'light' | 'dark'): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: theme === 'dark' ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: theme === 'dark' ? '#1c1c1e' : '#f5f5f7' });
  } catch {
    // Ignore on platforms where StatusBar API is unavailable
  }
}

export function registerAndroidBackHandler(handler: () => boolean): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};
  let removed = false;
  let removeNative: (() => Promise<void>) | null = null;
  void CapacitorApp.addListener('backButton', () => {
    const handled = handler();
    if (!handled) {
      void CapacitorApp.minimizeApp();
    }
  }).then((listener) => {
    if (removed) {
      void listener.remove();
    } else {
      removeNative = () => listener.remove();
    }
  });
  return () => {
    removed = true;
    if (removeNative) void removeNative();
  };
}

function triggerBrowserJsonDownload(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function pickBrowserJsonFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    // Broad accept filter prevents OEM Android file pickers from greying out .json files
    input.accept = '.json,application/json,text/plain,*/*';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      resolve(await file.text());
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export function installMobileFinDockApi(): void {
  if (typeof window === 'undefined' || window.finDockApi) return;

  const storage = new MobileStorageAdapter();
  const logger = new MemoryDiagnosticLogger();
  const http = new HttpClient(createCapacitorFetch());

  const storageAsDesktop = storage as unknown as StorageService;
  const loggerAsDesktop = logger as unknown as DiagnosticLogger;

  const cloudGateway = new CloudGatewayClient(http, () => storage.getSettings(), loggerAsDesktop);

  const market = new MarketDataService(http, storageAsDesktop, loggerAsDesktop);
  const screener = new ScreenerAndDailyService(http, loggerAsDesktop, cloudGateway);
  const indexSvc = new IndexAnalysisService(http, storageAsDesktop, loggerAsDesktop);
  const securitySvc = new SecurityAnalysisService(http, storageAsDesktop, loggerAsDesktop);
  const smartMoney = new SmartMoneyService(http, loggerAsDesktop, cloudGateway);

  // Lightweight 3-second single-focus realtime poll (auto-paused in background)
  const quoteListeners = new Set<(tick: RealtimeQuoteTick) => void>();
  const intradayListeners = new Set<(tick: RealtimeIntradayTick) => void>();
  const statusListeners = new Set<(status: RealtimeStreamStatus) => void>();

  let focusTarget: { code: string; includeIntraday: boolean; days: 1 | 5 } | null = null;
  let focusTimer: number | null = null;
  let lastPrice: number | null = null;
  let appActive = true;
  let streamStatus: RealtimeStreamStatus = {
    mode: 'idle',
    activeCode: null,
    includeIntraday: false,
    days: 1,
    connected: false,
    lastTickAt: null,
    tickCount: 0,
  };

  const emitStatus = (patch: Partial<RealtimeStreamStatus>) => {
    streamStatus = { ...streamStatus, ...patch };
    statusListeners.forEach((cb) => cb({ ...streamStatus }));
    return { ...streamStatus };
  };

  const stopFocusPoll = () => {
    if (focusTimer !== null) {
      window.clearInterval(focusTimer);
      focusTimer = null;
    }
  };

  const runFocusTick = async () => {
    if (!focusTarget || !appActive || document.hidden) return;
    const current = focusTarget;
    try {
      const qRes = await market.getQuotes([current.code], true);
      const q = qRes.data[0];
      if (q && focusTarget?.code === current.code) {
        const direction: 'up' | 'down' | 'flat' =
          lastPrice === null
            ? 'flat'
            : q.price > lastPrice
              ? 'up'
              : q.price < lastPrice
                ? 'down'
                : 'flat';
        lastPrice = q.price;
        emitStatus({
          mode: 'fallback-poll',
          connected: true,
          lastTickAt: q.observedAt ?? new Date().toISOString(),
          tickCount: streamStatus.tickCount + 1,
        });
        quoteListeners.forEach((cb) =>
          cb({ code: current.code, quote: q, direction, mode: 'fallback-poll' }),
        );
      }

      if (current.includeIntraday && focusTarget?.code === current.code) {
        const iRes = await market.getIntraday({
          code: current.code,
          days: current.days,
          forceRefresh: true,
        });
        if (iRes.data.points.length > 0) {
          intradayListeners.forEach((cb) =>
            cb({ code: current.code, days: current.days, series: iRes.data }),
          );
        }
      }
    } catch {
      // Keep quiet during transient carrier blips
    }
  };

  const startFocusPoll = () => {
    stopFocusPoll();
    if (!focusTarget || !appActive || document.hidden) return;
    emitStatus({
      mode: 'fallback-poll',
      activeCode: focusTarget.code,
      includeIntraday: focusTarget.includeIntraday,
      days: focusTarget.days,
      connected: true,
    });
    void runFocusTick();
    focusTimer = window.setInterval(() => void runFocusTick(), 3500);
  };

  if (Capacitor.isNativePlatform()) {
    void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      appActive = isActive;
      if (!isActive) {
        stopFocusPoll();
        if (focusTarget) emitStatus({ mode: 'paused', connected: false });
      } else if (focusTarget) {
        startFocusPoll();
      }
    });
  }

  // Real Android / Mobile Unified Update Checker (Optional Cloud Mirror -> GitHub Releases API -> Static Manifest)
  // Supports native SHA-256 verified hot updates (same bundle as Desktop) + APK fallback when minCoreVersion rises
  const updateListeners = new Set<(state: UpdateState) => void>();
  let pendingApkUrl: string | null = null;
  let pendingHotAsset: ReleaseAssetDescriptor | null = null;
  let updateCheckInFlight: Promise<UpdateState> | null = null;
  let updateDownloadInFlight: Promise<UpdateState> | null = null;
  let updateState: UpdateState = {
    status: 'idle',
    currentVersion: MOBILE_APP_VERSION,
    coreVersion: MOBILE_APP_VERSION,
    hotVersion: null,
    latestVersion: null,
    mode: 'none',
    releaseNotes: '',
    publishedAt: null,
    releaseUrl: FINDOCK_RELEASES_PAGE_URL,
    assetName: null,
    assetSize: null,
    downloadProgress: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    downloadedFilePath: null,
    error: null,
    checkedAtUtc: null,
  };

  const emitUpdate = (patch: Partial<UpdateState>): UpdateState => {
    updateState = { ...updateState, ...patch };
    const snap = { ...updateState };
    for (const cb of updateListeners) cb(snap);
    return snap;
  };

  if (Capacitor.isNativePlatform()) {
    // Confirm healthy boot to prevent false crash-loop rollback, then sync active hot/core versions
    void FinDockHotUpdateNative.confirmBoot().catch(() => {});
    void FinDockHotUpdateNative.getStatus()
      .then((st) => {
        const core = st.coreVersion || MOBILE_APP_VERSION;
        const activeHot = st.activeHotVersion || null;
        emitUpdate({
          coreVersion: core,
          hotVersion: activeHot,
          currentVersion: activeHot || core,
        });
      })
      .catch(() => {});

    void FinDockHotUpdateNative.addListener('hotUpdateProgress', (ev) => {
      if (updateState.status === 'downloading') {
        emitUpdate({
          downloadProgress: Math.max(0, Math.min(100, Number(ev.progress) || 0)),
          downloadedBytes: Number(ev.downloadedBytes) || 0,
          totalBytes: Number(ev.totalBytes) || updateState.totalBytes,
        });
      }
    }).catch(() => {});
  }

  const fetchLatestReleaseForMobile = async (): Promise<NormalizedReleaseInfo> => {
    // Tier 0: Optional user-configured private cloud hot mirror (fast domestic HTTPS)
    const curSettings = storage.getSettings();
    const mirrorBase = curSettings.cloudApiEnabled
      ? normalizeCloudGatewayUrl(curSettings.cloudApiUrl)
      : '';
    if (mirrorBase) {
      try {
        const rawMirror = await http.getJson<Record<string, unknown>>(
          `${mirrorBase}/hot/version.json`,
          { timeoutMs: 5500, headers: { Accept: 'application/json' } },
        );
        const parsedMirror = parseStaticVersionManifest(rawMirror);
        if (parsedMirror) {
          return { ...parsedMirror, source: 'cloud-mirror' };
        }
      } catch {
        // Silently fall through to public GitHub endpoints
      }
    }

    let apiErr = '';
    try {
      const raw = await http.getJson<Record<string, unknown>>(FINDOCK_LATEST_RELEASE_API, {
        timeoutMs: 8500,
        headers: { Accept: 'application/vnd.github+json' },
      });
      const parsed = parseGitHubReleasePayload(raw);
      if (parsed) return parsed;
      throw new Error('未解析到有效发布版本号');
    } catch (err) {
      apiErr = err instanceof Error ? err.message : String(err);
      logger.warn('update', `GitHub API failed on mobile, falling back to static manifest: ${apiErr}`);
    }

    const manifestRaw = await http.getJson<Record<string, unknown>>(FINDOCK_STATIC_VERSION_URL, {
      timeoutMs: 8500,
      headers: { Accept: 'application/json' },
    });
    const parsedManifest = parseStaticVersionManifest(manifestRaw);
    if (!parsedManifest) {
      throw new Error(apiErr || '官网版本清单格式无效');
    }
    return parsedManifest;
  };

  const checkForMobileUpdates = async (manual = false): Promise<UpdateState> => {
    if (updateCheckInFlight) return updateCheckInFlight;
    updateCheckInFlight = (async () => {
      emitUpdate({ status: 'checking', error: null });
      try {
        const release = await fetchLatestReleaseForMobile();
        const apkAsset = selectAndroidApkAsset(release.assets);
        const hotAsset = selectHotBundleAsset(release.assets);
        pendingApkUrl = apkAsset?.browser_download_url ?? release.releaseUrl;
        pendingHotAsset = hotAsset;

        const hasNewer = compareVersions(release.version, updateState.currentVersion) > 0;
        const hotCompatible =
          !release.minCoreVersion ||
          compareVersions(updateState.coreVersion, release.minCoreVersion) >= 0;
        const canHotUpdate = Capacitor.isNativePlatform() && Boolean(hotAsset) && hotCompatible;
        const mode: UpdateState['mode'] = !hasNewer
          ? 'none'
          : canHotUpdate
            ? 'hot'
            : apkAsset
              ? 'installer'
              : 'none';
        const chosenAsset = mode === 'hot' ? hotAsset : mode === 'installer' ? apkAsset : null;

        logger.info(
          'update',
          `Mobile checked latest=${release.version} current=${updateState.currentVersion} core=${updateState.coreVersion} mode=${mode} source=${release.source}`,
        );
        return emitUpdate({
          status: hasNewer ? 'available' : 'up-to-date',
          latestVersion: release.version,
          mode,
          releaseNotes: release.releaseNotes,
          publishedAt: release.publishedAt,
          releaseUrl: release.releaseUrl,
          assetName: chosenAsset?.name ?? null,
          assetSize: chosenAsset?.size ?? null,
          downloadProgress: 0,
          downloadedBytes: 0,
          totalBytes: chosenAsset?.size ?? 0,
          downloadedFilePath: chosenAsset?.browser_download_url ?? null,
          error: null,
          checkedAtUtc: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.warn('update', `Mobile update check failed: ${msg}`);
        return emitUpdate({
          status: manual ? 'error' : 'idle',
          error: manual ? `检查更新失败：${msg}` : null,
          checkedAtUtc: new Date().toISOString(),
        });
      } finally {
        updateCheckInFlight = null;
      }
    })();
    return updateCheckInFlight;
  };

  const downloadMobileUpdate = async (): Promise<UpdateState> => {
    if (updateDownloadInFlight) return updateDownloadInFlight;
    if (updateState.mode === 'hot' && pendingHotAsset && Capacitor.isNativePlatform()) {
      const hotUrl = pendingHotAsset.browser_download_url;
      updateDownloadInFlight = (async () => {
        emitUpdate({
          status: 'downloading',
          downloadProgress: 2,
          downloadedBytes: 0,
          totalBytes: pendingHotAsset?.size ?? 0,
          error: null,
        });
        try {
          const staged = await FinDockHotUpdateNative.downloadAndStageHotBundle({ url: hotUrl });
          logger.info(
            'update',
            `Android hot bundle staged v${staged.version} (${staged.fileCount} files, sha256=${staged.sha256.slice(0, 12)})`,
          );
          return emitUpdate({
            status: 'ready',
            downloadProgress: 100,
            downloadedBytes: updateState.totalBytes || 1,
            downloadedFilePath: staged.path,
            error: null,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          logger.warn('update', `Android hot bundle download failed: ${msg}`);
          return emitUpdate({
            status: 'error',
            error: `热更新下载失败：${msg}`,
          });
        } finally {
          updateDownloadInFlight = null;
        }
      })();
      return updateDownloadInFlight;
    }

    const targetUrl = pendingApkUrl || updateState.releaseUrl || FINDOCK_RELEASES_PAGE_URL;
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
    return emitUpdate({
      status: 'ready',
      downloadProgress: 100,
      downloadedFilePath: targetUrl,
      error: null,
    });
  };

  if (storage.getSettings().autoCheckUpdate) {
    window.setTimeout(() => {
      void checkForMobileUpdates(false);
    }, 3500);
  }

  const api: FinDockApi = {
    getPlatform: () => Capacitor.getPlatform() as ReturnType<FinDockApi['getPlatform']>,
    getAppVersion: async () => updateState.currentVersion || MOBILE_APP_VERSION,
    minimizeWindow: async () => {
      if (Capacitor.isNativePlatform()) await CapacitorApp.minimizeApp();
    },
    toggleMaximizeWindow: async () => false,
    closeWindow: async () => {
      if (Capacitor.isNativePlatform()) await CapacitorApp.minimizeApp();
    },
    quitApp: async () => {
      if (Capacitor.isNativePlatform()) await CapacitorApp.exitApp();
    },
    isWindowMaximized: async () => false,
    onWindowMaximizedChanged: () => () => {},
    openExternalUrl: async (url: string) => {
      window.open(url, '_blank', 'noopener,noreferrer');
    },
    openDataDirectory: async () => {},

    getSettings: async () => storage.getSettings(),
    saveSettings: async (patch) => {
      const saved = await storage.saveSettings(patch);
      if (
        patch.cloudApiEnabled !== undefined ||
        patch.cloudApiUrl !== undefined ||
        patch.cloudApiToken !== undefined
      ) {
        cloudGateway.resetCooldown();
      }
      return saved;
    },
    getDataDirectory: async () => storage.dataDir,
    getDiagnostics: async () => logger.getRecent(),
    clearCache: async () => storage.clearCache(),
    exportBackup: async () => {
      const filename = buildTimestampedBackupFilename();
      const content = JSON.stringify(storage.buildBackupPayload(), null, 2);
      if (Capacitor.isNativePlatform()) {
        const res = await FinDockBackupNative.saveBackupToDownloads({ filename, content });
        logger.info('storage', `Exported Android native backup to ${res.displayPath}`);
        return { canceled: false, filePath: res.displayPath };
      }
      triggerBrowserJsonDownload(filename, JSON.parse(content));
      logger.info('storage', 'Exported FinDock JSON backup');
      return { canceled: false, filePath: `浏览器下载目录/${filename}` };
    },
    shareBackup: async () => {
      const filename = buildTimestampedBackupFilename();
      const content = JSON.stringify(storage.buildBackupPayload(), null, 2);
      if (Capacitor.isNativePlatform()) {
        const res = await FinDockBackupNative.shareBackupFile({ filename, content });
        logger.info('storage', 'Shared Android FinDock JSON backup via system sheet');
        return res;
      }
      triggerBrowserJsonDownload(filename, JSON.parse(content));
      return { shared: true, filePath: `浏览器下载目录/${filename}` };
    },
    importBackup: async () => {
      const content = await pickBrowserJsonFile();
      if (!content) return { canceled: true };
      const summary = await storage.importBackupJson(content);
      logger.info('storage', 'Imported FinDock JSON backup');
      return { canceled: false, summary };
    },
    importLegacyDataDir: async () => ({ canceled: true }),

    getWatchlist: async () => storage.getWatchlist(),
    saveWatchlist: async (codes) => storage.saveWatchlist(codes),
    getHoldings: async () => storage.getHoldings(),
    saveHoldings: async (holdings) => storage.saveHoldings(holdings),

    getOverview: async (force = false) => {
      const [indices, globalIndices, breadth, sectors] = await Promise.all([
        market.getMarketIndices(force),
        market.getGlobalIndices(force),
        market.getMarketBreadth(force),
        market.getSectorPerformances(force),
      ]);
      return { indices, globalIndices, breadth, sectors };
    },
    getSectorConstituents: (params) => market.getSectorConstituents(params),
    getGlobalMarket: async (force = false) => {
      const [indices, usHot, hkHot, chinaAdr] = await Promise.all([
        market.getGlobalIndices(force),
        market.getGlobalHotStocks('us', force),
        market.getGlobalHotStocks('hk', force),
        market.getGlobalHotStocks('china-adr', force),
      ]);
      return { indices, usHot, hkHot, chinaAdr };
    },
    getGlobalIndices: (force = false) => market.getGlobalIndices(force),
    getNews: (count = 45, force = false) => market.getNews(count, force),
    getQuotes: (codes, force = false) => market.getQuotes(codes, force),
    searchAssets: (query) => market.searchAssets(query),
    getCandles: (params) => market.getCandles(params),
    getIntraday: (params) => market.getIntraday(params),
    getFundDetail: (identifier, force = false) => market.getFundDetail(identifier, force),

    getIndexCatalog: async () => indexSvc.getCatalogOverview(),
    getIndexHistory: (instrumentId, force = false) => indexSvc.getHistory(instrumentId, force),
    searchIndexCandidates: (query) => indexSvc.searchCandidates(query),
    verifyIndexCandidate: (candidateKey) => indexSvc.verifyCandidate(candidateKey),
    addVerifiedIndex: (verification) => storage.addIndexCatalogEntry(verification.entry),
    removeCustomIndex: (instrumentId) => storage.removeIndexCatalogEntry(instrumentId),

    searchSecurityAnalysis: (query) => securitySvc.search(query),
    getSecurityHistory: (asset, force = false) => securitySvc.getHistory(asset, force),

    getUpdateState: async () => ({ ...updateState }),
    checkForUpdates: (manual = true) => checkForMobileUpdates(Boolean(manual)),
    downloadUpdate: async () => downloadMobileUpdate(),
    applyUpdate: async () => {
      if (updateState.mode === 'hot' && Capacitor.isNativePlatform()) {
        const res = await FinDockHotUpdateNative.applyHotBundle();
        emitUpdate({
          status: 'up-to-date',
          currentVersion: res.version,
          hotVersion: res.version,
          mode: 'none',
          error: null,
        });
        return {
          applied: true,
          message: `已应用热更新 v${res.version}，正在重载界面...`,
        };
      }
      const targetUrl = pendingApkUrl || updateState.releaseUrl || FINDOCK_RELEASES_PAGE_URL;
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      return {
        applied: true,
        message: '已拉起浏览器下载最新 Android APK，下载完成后点击通知栏即可直接覆盖安装',
      };
    },
    rollbackHotUpdate: async () => {
      if (Capacitor.isNativePlatform()) {
        const res = await FinDockHotUpdateNative.rollbackHotBundle();
        return emitUpdate({
          status: 'idle',
          currentVersion: res.coreVersion || updateState.coreVersion,
          hotVersion: null,
          mode: 'none',
          error: null,
        });
      }
      return { ...updateState };
    },
    onUpdateStateChanged: (cb) => {
      updateListeners.add(cb);
      return () => updateListeners.delete(cb);
    },

    subscribeRealtime: async (params) => {
      if (!params.code || isMutualFundId(params.code)) {
        focusTarget = null;
        stopFocusPoll();
        return emitStatus({ mode: 'idle', activeCode: null, connected: false });
      }
      const days: 1 | 5 = params.days === 5 ? 5 : 1;
      const includeIntraday = Boolean(params.includeIntraday);
      if (
        focusTarget &&
        focusTarget.code === params.code &&
        focusTarget.includeIntraday === includeIntraday &&
        focusTarget.days === days &&
        focusTimer !== null
      ) {
        return { ...streamStatus };
      }
      if (focusTarget?.code !== params.code) {
        lastPrice = null;
      }
      focusTarget = { code: params.code, includeIntraday, days };
      startFocusPoll();
      return { ...streamStatus };
    },
    unsubscribeRealtime: async () => {
      focusTarget = null;
      lastPrice = null;
      stopFocusPoll();
      return emitStatus({ mode: 'idle', activeCode: null, connected: false });
    },
    getRealtimeStatus: async () => ({ ...streamStatus }),
    onRealtimeQuote: (cb) => {
      quoteListeners.add(cb);
      return () => quoteListeners.delete(cb);
    },
    onRealtimeIntraday: (cb) => {
      intradayListeners.add(cb);
      return () => intradayListeners.delete(cb);
    },
    onRealtimeStatus: (cb) => {
      statusListeners.add(cb);
      return () => statusListeners.delete(cb);
    },

    getStockDeals: (code, count = 60, force = false) => screener.getStockDeals(code, count, force),
    getStockCapitalFlow: (code, force = false) => screener.getStockCapitalFlow(code, force),
    screenStocks: (criteria, force = false) => screener.screenStocks(criteria, force),
    getDailyMarketData: (params) => screener.getDailyMarketData(params),

    getActiveHotMoneySeats: (params) => smartMoney.getActiveHotMoneySeats(params),
    getSeatReturnRankings: (params) => smartMoney.getSeatReturnRankings(params),
    getSeatTradeHistory: (params) => smartMoney.getSeatTradeHistory(params),
    getInstitutionTrades: (params) => smartMoney.getInstitutionTrades(params),
    getStockLhbSeats: (code, force = false) => smartMoney.getStockLhbSeats(code, force),
    testCloudGateway: (url, token) => cloudGateway.testConnection(url, token),
  };

  window.finDockApi = api;
  logger.info('mobile', `FinDock Mobile Runtime initialized (${Capacitor.getPlatform()})`);
}
