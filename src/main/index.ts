import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, powerMonitor, shell, Tray } from 'electron';
import {
  AdjustMode,
  AppSettings,
  ChartPeriodKey,
  DailyDataTab,
  HoldingRecord,
  IndexVerification,
  SeatCategory,
  SeatReturnCycle,
  SectorStockSort,
  SecurityAnalysisAsset,
  StockScreenerCriteria,
} from '../shared/types';
import { CloudGatewayClient, normalizeCloudGatewayUrl } from '../shared/domain/cloudGateway';
import { HttpClient } from './httpClient';
import { IndexAnalysisService } from './indexAnalysisService';
import { DiagnosticLogger } from './logger';
import { MarketDataService } from './marketDataService';
import { RealtimeStreamService } from './realtimeStreamService';
import { ScreenerAndDailyService } from './screenerAndDailyService';
import { SecurityAnalysisService } from './securityAnalysisService';
import { SmartMoneyService } from './smartMoneyService';
import { StorageService } from './storageService';
import { createAppTrayIcon } from './trayIcon';
import { UpdateService } from './updateService';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let hasShownTrayBalloon = false;
let activeNativeDialog = false;

let storageService: StorageService | null = null;
let logger: DiagnosticLogger | null = null;
let marketService: MarketDataService | null = null;
let indexAnalysisService: IndexAnalysisService | null = null;
let securityAnalysisService: SecurityAnalysisService | null = null;
let updateService: UpdateService | null = null;
let realtimeStreamService: RealtimeStreamService | null = null;
let screenerDailyService: ScreenerAndDailyService | null = null;
let smartMoneyService: SmartMoneyService | null = null;
let cloudGatewayClient: CloudGatewayClient | null = null;
let loadingHotPatch = false;

process.on('uncaughtException', (err) => {
  console.error('[FinDock] Uncaught exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[FinDock] Unhandled rejection:', reason);
});

// Prevent Chromium Windows occlusion tracker from freezing frameless windows after native Win32 dialogs
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

function getDialogParentWindow(sender?: Electron.WebContents): BrowserWindow | undefined {
  const fromSender = sender ? BrowserWindow.fromWebContents(sender) : null;
  const candidate = fromSender ?? mainWindow;
  return candidate && !candidate.isDestroyed() ? candidate : undefined;
}

function restoreWindowAfterNativeDialog(win?: BrowserWindow): void {
  if (!win || win.isDestroyed()) return;
  try {
    if (!win.isEnabled()) win.setEnabled(true);
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    win.webContents.focus();
    if (process.platform === 'win32') {
      setTimeout(() => {
        if (!win.isDestroyed()) {
          try {
            if (!win.isEnabled()) win.setEnabled(true);
            win.focus();
            win.webContents.focus();
            win.webContents.invalidate();
          } catch {
            // Ignore
          }
        }
      }, 60);
    }
  } catch {
    // Ignore
  }
}

async function showSafeOpenDialog(
  win: BrowserWindow | undefined,
  options: Electron.OpenDialogOptions,
): Promise<Electron.OpenDialogReturnValue> {
  if (process.platform === 'win32' || !win || win.isDestroyed()) {
    return dialog.showOpenDialog(options);
  }
  return dialog.showOpenDialog(win, options);
}

async function showSafeSaveDialog(
  win: BrowserWindow | undefined,
  options: Electron.SaveDialogOptions,
): Promise<Electron.SaveDialogReturnValue> {
  if (process.platform === 'win32' || !win || win.isDestroyed()) {
    return dialog.showSaveDialog(options);
  }
  return dialog.showSaveDialog(win, options);
}

async function withNativeDialogLock<T>(
  sender: Electron.WebContents | undefined,
  fallback: T,
  task: (win: BrowserWindow | undefined) => Promise<T>,
): Promise<T> {
  if (activeNativeDialog) return fallback;
  activeNativeDialog = true;
  const win = getDialogParentWindow(sender);
  try {
    return await task(win);
  } finally {
    activeNativeDialog = false;
    restoreWindowAfterNativeDialog(win);
  }
}

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
  if (process.platform === 'darwin') {
    app.dock?.show();
  }
}

function hideMainWindowToTray(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.hide();

  if (process.platform === 'win32' && !hasShownTrayBalloon && tray && !tray.isDestroyed()) {
    hasShownTrayBalloon = true;
    tray.displayBalloon({
      iconType: 'info',
      title: 'FinDock 财坞已最小化到系统托盘',
      content: '点击托盘图标可随时恢复行情窗口，右键可退出程序。',
    });
  }
}

async function quitApplication(): Promise<void> {
  isQuitting = true;
  await storageService?.flushPendingCache();
  if (tray && !tray.isDestroyed()) {
    tray.destroy();
    tray = null;
  }
  app.quit();
}

function createTray(): void {
  if (tray && !tray.isDestroyed()) return;
  tray = new Tray(createAppTrayIcon());
  tray.setToolTip('FinDock 财坞 — 全球股指、股票与基金行情工作台');

  const menu = Menu.buildFromTemplate([
    { label: '显示 FinDock 主窗口', click: () => showMainWindow() },
    { label: '隐藏到托盘', click: () => hideMainWindowToTray() },
    { type: 'separator' },
    { label: '退出 FinDock', click: () => void quitApplication() },
  ]);
  tray.setContextMenu(menu);

  tray.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()) {
      mainWindow.focus();
    } else {
      showMainWindow();
    }
  });
  tray.on('double-click', () => showMainWindow());
}

function createMainWindow(): void {
  const isMac = process.platform === 'darwin';

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 980,
    minHeight: 660,
    backgroundColor: '#1c1c1e',
    title: 'FinDock 财坞',
    icon: createAppTrayIcon(),
    ...(isMac
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 16, y: 18 },
          vibrancy: 'under-window' as const,
          visualEffectState: 'followWindow' as const,
        }
      : {
          frame: false,
        }),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (!isQuitting && mainWindow && !mainWindow.isDestroyed() && details.reason !== 'clean-exit') {
      mainWindow.webContents.reload();
    }
  });

  mainWindow.on('maximize', () => sendToRenderer('window:maximizedChanged', true));
  mainWindow.on('unmaximize', () => sendToRenderer('window:maximizedChanged', false));
  mainWindow.on('minimize', () => realtimeStreamService?.pause());
  mainWindow.on('hide', () => realtimeStreamService?.pause());
  mainWindow.on('show', () => realtimeStreamService?.resume());
  mainWindow.on('restore', () => realtimeStreamService?.resume());

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      hideMainWindowToTray();
    }
  });

  const builtInRendererHtml = path.join(__dirname, '../renderer/index.html');
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    const entry = updateService?.getActiveRendererEntry(builtInRendererHtml);
    loadingHotPatch = Boolean(entry?.isHotPatch);
    void mainWindow.loadFile(entry?.filePath ?? builtInRendererHtml);
  }

  mainWindow.webContents.on('did-fail-load', () => {
    if (loadingHotPatch && mainWindow && !mainWindow.isDestroyed()) {
      loadingHotPatch = false;
      logger?.warn('update', 'Hot-update renderer failed to load; rolling back to built-in bundle');
      void updateService?.rollbackHotUpdate(async () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          await mainWindow.loadFile(builtInRendererHtml);
        }
      });
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(
  storage: StorageService,
  diagLogger: DiagnosticLogger,
  market: MarketDataService,
  indexSvc: IndexAnalysisService,
  securitySvc: SecurityAnalysisService,
  updater: UpdateService,
  streamSvc: RealtimeStreamService,
  screenerSvc: ScreenerAndDailyService,
  smartMoneySvc: SmartMoneyService,
  cloudGateway: CloudGatewayClient,
): void {
  const builtInRendererHtml = path.join(__dirname, '../renderer/index.html');
  ipcMain.handle('app:version', () => updater.getState().currentVersion || app.getVersion());
  ipcMain.handle('window:minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.minimize();
    }
  });
  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  ipcMain.handle('window:close', () => hideMainWindowToTray());
  ipcMain.handle('window:isMaximized', () => mainWindow?.isMaximized() ?? false);
  ipcMain.handle('app:quit', () => quitApplication());

  ipcMain.handle('shell:openExternal', async (_e, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });
  ipcMain.handle('shell:openDataDir', async () => {
    await shell.openPath(storage.dataDir);
  });

  // Settings, Persistence & Backup
  ipcMain.handle('settings:get', () => storage.getSettings());
  ipcMain.handle('settings:save', async (_e, patch: Partial<AppSettings>) => {
    const saved = await storage.saveSettings(patch);
    if (
      patch.cloudApiEnabled !== undefined ||
      patch.cloudApiUrl !== undefined ||
      patch.cloudApiToken !== undefined
    ) {
      cloudGateway.resetCooldown();
    }
    return saved;
  });
  ipcMain.handle('cloud:test', (_e, url: string, token: string) =>
    cloudGateway.testConnection(url, token),
  );
  ipcMain.handle('data:getDir', () => storage.dataDir);
  ipcMain.handle('data:diagnostics', () => diagLogger.getRecent());
  ipcMain.handle('data:clearCache', async () => {
    await storage.clearCache();
    diagLogger.info('storage', 'Cleared rebuildable cache directory');
  });

  ipcMain.handle('data:exportBackup', async (event) => {
    return withNativeDialogLock(event.sender, { canceled: true }, async (win) => {
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const result = await showSafeSaveDialog(win, {
        title: '导出 FinDock 用户数据备份',
        defaultPath: path.join(app.getPath('documents'), `findock-backup-${stamp}.json`),
        filters: [{ name: 'JSON 备份文件', extensions: ['json'] }],
      });
      if (result.canceled || !result.filePath) {
        return { canceled: true };
      }
      await storage.exportBackup(result.filePath);
      diagLogger.info('storage', 'Exported user backup successfully');
      return { canceled: false, filePath: result.filePath };
    });
  });

  ipcMain.handle('data:importBackup', async (event) => {
    return withNativeDialogLock(event.sender, { canceled: true }, async (win) => {
      const result = await showSafeOpenDialog(win, {
        title: '选择 FinDock 或兼容格式备份 JSON 文件',
        properties: ['openFile'],
        filters: [{ name: 'JSON 备份文件', extensions: ['json'] }],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return { canceled: true };
      }
      const summary = await storage.importBackupFile(result.filePaths[0]);
      diagLogger.info('storage', `Imported backup (${summary.sourceLabel})`);
      return { canceled: false, summary };
    });
  });

  ipcMain.handle('data:importLegacyDataDir', async (event) => {
    return withNativeDialogLock(event.sender, { canceled: true }, async (win) => {
      const result = await showSafeOpenDialog(win, {
        title: '选择本地历史 data/ 数据目录',
        properties: ['openDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return { canceled: true };
      }
      const summary = await storage.importLegacyDataDirectory(result.filePaths[0]);
      diagLogger.info('storage', 'Imported legacy data directory');
      return { canceled: false, summary };
    });
  });

  // Watchlist & Holdings
  ipcMain.handle('watchlist:get', () => storage.getWatchlist());
  ipcMain.handle('watchlist:save', (_e, codes: string[]) => storage.saveWatchlist(codes));
  ipcMain.handle('holdings:get', () => storage.getHoldings());
  ipcMain.handle('holdings:save', (_e, holdings: HoldingRecord[]) => storage.saveHoldings(holdings));

  // Market Data
  ipcMain.handle('market:overview', async (_e, forceRefresh = false) => {
    const force = Boolean(forceRefresh);
    const [indices, globalIndices, breadth, sectors] = await Promise.all([
      market.getMarketIndices(force),
      market.getGlobalIndices(force),
      market.getMarketBreadth(force),
      market.getSectorPerformances(force),
    ]);
    return { indices, globalIndices, breadth, sectors };
  });
  ipcMain.handle(
    'market:sectorConstituents',
    (
      _e,
      params: {
        sectorCode: string;
        sectorName: string;
        sort: SectorStockSort;
        page: number;
        pageSize?: number;
        keyword?: string;
        forceRefresh?: boolean;
      },
    ) => market.getSectorConstituents(params),
  );
  ipcMain.handle('market:globalIndices', (_e, forceRefresh = false) =>
    market.getGlobalIndices(Boolean(forceRefresh)),
  );
  ipcMain.handle('market:globalBundle', async (_e, forceRefresh = false) => {
    const force = Boolean(forceRefresh);
    const [indices, usHot, hkHot, chinaAdr] = await Promise.all([
      market.getGlobalIndices(force),
      market.getGlobalHotStocks('us', force),
      market.getGlobalHotStocks('hk', force),
      market.getGlobalHotStocks('china-adr', force),
    ]);
    return { indices, usHot, hkHot, chinaAdr };
  });
  ipcMain.handle('market:news', (_e, count = 45, forceRefresh = false) =>
    market.getNews(count, Boolean(forceRefresh)),
  );
  ipcMain.handle('market:quotes', (_e, codes: string[], forceRefresh = false) =>
    market.getQuotes(codes, Boolean(forceRefresh)),
  );
  ipcMain.handle('market:search', (_e, query: string) => market.searchAssets(query));
  ipcMain.handle(
    'market:candles',
    (
      _e,
      params: {
        code: string;
        period: Exclude<ChartPeriodKey, 'intraday' | 'fiveDay'>;
        adjust: AdjustMode;
        count?: number;
        forceRefresh?: boolean;
      },
    ) => market.getCandles(params),
  );
  ipcMain.handle(
    'market:intraday',
    (_e, params: { code: string; days: 1 | 5; forceRefresh?: boolean }) =>
      market.getIntraday(params),
  );
  ipcMain.handle('market:fundDetail', (_e, identifier: string, forceRefresh = false) =>
    market.getFundDetail(identifier, Boolean(forceRefresh)),
  );

  // Index Analysis & Catalog
  ipcMain.handle('indexAnalysis:catalog', () => indexSvc.getCatalogOverview());
  ipcMain.handle('indexAnalysis:history', (_e, instrumentId: string, forceRefresh = false) =>
    indexSvc.getHistory(instrumentId, Boolean(forceRefresh)),
  );
  ipcMain.handle('indexAnalysis:search', (_e, query: string) => indexSvc.searchCandidates(query));
  ipcMain.handle('indexAnalysis:verify', (_e, candidateKey: string) =>
    indexSvc.verifyCandidate(candidateKey),
  );
  ipcMain.handle('indexAnalysis:add', (_e, verification: IndexVerification) =>
    storage.addIndexCatalogEntry(verification.entry),
  );
  ipcMain.handle('indexAnalysis:remove', (_e, instrumentId: string) =>
    storage.removeIndexCatalogEntry(instrumentId),
  );

  // Security Analysis
  ipcMain.handle('securityAnalysis:search', (_e, query: string) => securitySvc.search(query));
  ipcMain.handle(
    'securityAnalysis:history',
    (_e, asset: SecurityAnalysisAsset, forceRefresh = false) =>
      securitySvc.getHistory(asset, Boolean(forceRefresh)),
  );

  // Dual-Mode Hot & Installer Update
  ipcMain.handle('update:state', () => updater.getState());
  ipcMain.handle('update:check', (_e, manual = true) => updater.checkForUpdates(Boolean(manual)));
  ipcMain.handle('update:download', () => updater.downloadUpdate());
  ipcMain.handle('update:apply', async () => {
    const st = updater.getState();
    if (st.mode === 'hot') {
      return updater.applyHotUpdate(async (entryPath) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          loadingHotPatch = true;
          await mainWindow.loadFile(entryPath);
        }
      });
    }
    if (st.mode === 'installer' && st.downloadedFilePath) {
      const openErr = await shell.openPath(st.downloadedFilePath);
      if (openErr) {
        return { applied: false, message: `无法启动安装包：${openErr}` };
      }
      if (process.platform === 'win32' && /Setup/i.test(st.downloadedFilePath)) {
        setTimeout(() => void quitApplication(), 350);
      }
      return { applied: true, message: '已启动新版本安装程序' };
    }
    return { applied: false, message: '当前没有已下载完成的更新。' };
  });
  ipcMain.handle('update:rollback', () =>
    updater.rollbackHotUpdate(async () => {
      loadingHotPatch = false;
      if (mainWindow && !mainWindow.isDestroyed()) {
        await mainWindow.loadFile(builtInRendererHtml);
      }
    }),
  );

  // Real-Time SSE Focus Streaming
  ipcMain.handle(
    'stream:subscribe',
    (_e, params: { code: string; includeIntraday?: boolean; days?: 1 | 5 }) =>
      streamSvc.subscribe(params),
  );
  ipcMain.handle('stream:unsubscribe', () => streamSvc.unsubscribe());
  ipcMain.handle('stream:status', () => streamSvc.getStatus());

  // Intraday Order Flow, Stock Screener & Daily Data Center
  ipcMain.handle(
    'market:deals',
    (_e, code: string, count = 60, forceRefresh = false) =>
      screenerSvc.getStockDeals(code, count, Boolean(forceRefresh)),
  );
  ipcMain.handle('market:capitalFlow', (_e, code: string, forceRefresh = false) =>
    screenerSvc.getStockCapitalFlow(code, Boolean(forceRefresh)),
  );
  ipcMain.handle(
    'screener:query',
    (_e, criteria: StockScreenerCriteria, forceRefresh = false) =>
      screenerSvc.screenStocks(criteria ?? {}, Boolean(forceRefresh)),
  );
  ipcMain.handle(
    'dailyData:query',
    (
      _e,
      params: {
        tab: DailyDataTab;
        sortBy?: string;
        sortOrder?: 'desc' | 'asc';
        page?: number;
        pageSize?: number;
        forceRefresh?: boolean;
      },
    ) => screenerSvc.getDailyMarketData(params),
  );

  // Smart Money: Hot-Money & Institution Seat Tracking
  ipcMain.handle(
    'smartMoney:activeSeats',
    (
      _e,
      params?: {
        category?: SeatCategory | 'all';
        keyword?: string;
        page?: number;
        pageSize?: number;
        forceRefresh?: boolean;
      },
    ) => smartMoneySvc.getActiveHotMoneySeats(params),
  );
  ipcMain.handle(
    'smartMoney:returnRankings',
    (
      _e,
      params?: {
        cycle?: SeatReturnCycle;
        onlyKnown?: boolean;
        page?: number;
        pageSize?: number;
        forceRefresh?: boolean;
      },
    ) => smartMoneySvc.getSeatReturnRankings(params),
  );
  ipcMain.handle(
    'smartMoney:seatHistory',
    (
      _e,
      params: {
        deptCode: string;
        deptName: string;
        limit?: number;
        forceRefresh?: boolean;
      },
    ) => smartMoneySvc.getSeatTradeHistory(params),
  );
  ipcMain.handle(
    'smartMoney:institutionTrades',
    (
      _e,
      params?: {
        page?: number;
        pageSize?: number;
        forceRefresh?: boolean;
      },
    ) => smartMoneySvc.getInstitutionTrades(params),
  );
  ipcMain.handle(
    'smartMoney:stockLhbSeats',
    (_e, code: string, forceRefresh = false) =>
      smartMoneySvc.getStockLhbSeats(code, Boolean(forceRefresh)),
  );
}

app.on('second-instance', () => {
  showMainWindow();
});

app.whenReady().then(() => {
  const dataDir = path.join(app.getPath('userData'), 'data');
  storageService = new StorageService(dataDir);
  logger = new DiagnosticLogger(dataDir);
  const http = new HttpClient();
  marketService = new MarketDataService(http, storageService, logger);
  indexAnalysisService = new IndexAnalysisService(http, storageService, logger);
  securityAnalysisService = new SecurityAnalysisService(http, storageService, logger);
  updateService = new UpdateService(
    app.getPath('userData'),
    app.getVersion(),
    logger,
    (st) => {
      sendToRenderer('update:stateChanged', st);
    },
    () => {
      const s = storageService?.getSettings();
      return s?.cloudApiEnabled ? normalizeCloudGatewayUrl(s.cloudApiUrl) : '';
    },
  );
  realtimeStreamService = new RealtimeStreamService(marketService, logger, {
    onQuote: (tick) => sendToRenderer('stream:quote', tick),
    onIntraday: (tick) => sendToRenderer('stream:intraday', tick),
    onStatus: (status) => sendToRenderer('stream:status', status),
  });
  cloudGatewayClient = new CloudGatewayClient(http, () => storageService!.getSettings(), logger);
  screenerDailyService = new ScreenerAndDailyService(http, logger, cloudGatewayClient);
  smartMoneyService = new SmartMoneyService(http, logger, cloudGatewayClient);

  registerIpcHandlers(
    storageService,
    logger,
    marketService,
    indexAnalysisService,
    securityAnalysisService,
    updateService,
    realtimeStreamService,
    screenerDailyService,
    smartMoneyService,
    cloudGatewayClient,
  );

  powerMonitor.on('suspend', () => realtimeStreamService?.pause());
  powerMonitor.on('resume', () => realtimeStreamService?.resume());

  logger.info('app', `FinDock v${app.getVersion()} initialized (${process.platform})`);
  createMainWindow();
  createTray();

  if (storageService.getSettings().autoCheckUpdate) {
    setTimeout(() => {
      void updateService?.checkForUpdates(false);
    }, 4500);
  }

  app.on('activate', () => {
    showMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  realtimeStreamService?.dispose();
  void storageService?.flushPendingCache();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});
