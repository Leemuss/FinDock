import { contextBridge, ipcRenderer } from 'electron';
import {
  AdjustMode,
  AppSettings,
  ChartPeriodKey,
  DailyDataTab,
  FinDockApi,
  HoldingRecord,
  IndexVerification,
  RealtimeIntradayTick,
  RealtimeQuoteTick,
  RealtimeStreamStatus,
  SeatCategory,
  SeatReturnCycle,
  SectorStockSort,
  SecurityAnalysisAsset,
  StockScreenerCriteria,
  UpdateState,
} from '../shared/types';

const api: FinDockApi = {
  getPlatform: () => process.platform,
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggleMaximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  quitApp: () => ipcRenderer.invoke('app:quit'),
  isWindowMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  onWindowMaximizedChanged: (callback: (maximized: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, maximized: boolean) => callback(maximized);
    ipcRenderer.on('window:maximizedChanged', listener);
    return () => ipcRenderer.removeListener('window:maximizedChanged', listener);
  },
  openExternalUrl: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  openDataDirectory: () => ipcRenderer.invoke('shell:openDataDir'),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:save', patch),
  getDataDirectory: () => ipcRenderer.invoke('data:getDir'),
  getDiagnostics: () => ipcRenderer.invoke('data:diagnostics'),
  clearCache: () => ipcRenderer.invoke('data:clearCache'),
  exportBackup: () => ipcRenderer.invoke('data:exportBackup'),
  importBackup: () => ipcRenderer.invoke('data:importBackup'),
  importLegacyDataDir: () => ipcRenderer.invoke('data:importLegacyDataDir'),

  getWatchlist: () => ipcRenderer.invoke('watchlist:get'),
  saveWatchlist: (codes: string[]) => ipcRenderer.invoke('watchlist:save', codes),
  getHoldings: () => ipcRenderer.invoke('holdings:get'),
  saveHoldings: (holdings: HoldingRecord[]) => ipcRenderer.invoke('holdings:save', holdings),

  getOverview: (forceRefresh = false) => ipcRenderer.invoke('market:overview', forceRefresh),
  getSectorConstituents: (params: {
    sectorCode: string;
    sectorName: string;
    sort: SectorStockSort;
    page: number;
    pageSize?: number;
    keyword?: string;
    forceRefresh?: boolean;
  }) => ipcRenderer.invoke('market:sectorConstituents', params),
  getGlobalMarket: (forceRefresh = false) =>
    ipcRenderer.invoke('market:globalBundle', forceRefresh),
  getGlobalIndices: (forceRefresh = false) =>
    ipcRenderer.invoke('market:globalIndices', forceRefresh),
  getNews: (count = 45, forceRefresh = false) =>
    ipcRenderer.invoke('market:news', count, forceRefresh),
  getQuotes: (codes: string[], forceRefresh = false) =>
    ipcRenderer.invoke('market:quotes', codes, forceRefresh),
  searchAssets: (query: string) => ipcRenderer.invoke('market:search', query),
  getCandles: (params: {
    code: string;
    period: Exclude<ChartPeriodKey, 'intraday' | 'fiveDay'>;
    adjust: AdjustMode;
    count?: number;
    forceRefresh?: boolean;
  }) => ipcRenderer.invoke('market:candles', params),
  getIntraday: (params: { code: string; days: 1 | 5; forceRefresh?: boolean }) =>
    ipcRenderer.invoke('market:intraday', params),
  getFundDetail: (identifier: string, forceRefresh = false) =>
    ipcRenderer.invoke('market:fundDetail', identifier, forceRefresh),

  getIndexCatalog: () => ipcRenderer.invoke('indexAnalysis:catalog'),
  getIndexHistory: (instrumentId: string, forceRefresh = false) =>
    ipcRenderer.invoke('indexAnalysis:history', instrumentId, forceRefresh),
  searchIndexCandidates: (query: string) => ipcRenderer.invoke('indexAnalysis:search', query),
  verifyIndexCandidate: (candidateKey: string) =>
    ipcRenderer.invoke('indexAnalysis:verify', candidateKey),
  addVerifiedIndex: (verification: IndexVerification) =>
    ipcRenderer.invoke('indexAnalysis:add', verification),
  removeCustomIndex: (instrumentId: string) =>
    ipcRenderer.invoke('indexAnalysis:remove', instrumentId),

  searchSecurityAnalysis: (query: string) => ipcRenderer.invoke('securityAnalysis:search', query),
  getSecurityHistory: (asset: SecurityAnalysisAsset, forceRefresh = false) =>
    ipcRenderer.invoke('securityAnalysis:history', asset, forceRefresh),

  getUpdateState: () => ipcRenderer.invoke('update:state'),
  checkForUpdates: (manual = true) => ipcRenderer.invoke('update:check', manual),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  applyUpdate: () => ipcRenderer.invoke('update:apply'),
  rollbackHotUpdate: () => ipcRenderer.invoke('update:rollback'),
  onUpdateStateChanged: (callback: (state: UpdateState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: UpdateState) => callback(state);
    ipcRenderer.on('update:stateChanged', listener);
    return () => ipcRenderer.removeListener('update:stateChanged', listener);
  },

  subscribeRealtime: (params: { code: string; includeIntraday?: boolean; days?: 1 | 5 }) =>
    ipcRenderer.invoke('stream:subscribe', params),
  unsubscribeRealtime: () => ipcRenderer.invoke('stream:unsubscribe'),
  getRealtimeStatus: () => ipcRenderer.invoke('stream:status'),
  onRealtimeQuote: (callback: (tick: RealtimeQuoteTick) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, tick: RealtimeQuoteTick) => callback(tick);
    ipcRenderer.on('stream:quote', listener);
    return () => ipcRenderer.removeListener('stream:quote', listener);
  },
  onRealtimeIntraday: (callback: (tick: RealtimeIntradayTick) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, tick: RealtimeIntradayTick) =>
      callback(tick);
    ipcRenderer.on('stream:intraday', listener);
    return () => ipcRenderer.removeListener('stream:intraday', listener);
  },
  onRealtimeStatus: (callback: (status: RealtimeStreamStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: RealtimeStreamStatus) =>
      callback(status);
    ipcRenderer.on('stream:status', listener);
    return () => ipcRenderer.removeListener('stream:status', listener);
  },

  getStockDeals: (code: string, count = 60, forceRefresh = false) =>
    ipcRenderer.invoke('market:deals', code, count, forceRefresh),
  getStockCapitalFlow: (code: string, forceRefresh = false) =>
    ipcRenderer.invoke('market:capitalFlow', code, forceRefresh),
  screenStocks: (criteria: StockScreenerCriteria, forceRefresh = false) =>
    ipcRenderer.invoke('screener:query', criteria, forceRefresh),
  getDailyMarketData: (params: {
    tab: DailyDataTab;
    sortBy?: string;
    sortOrder?: 'desc' | 'asc';
    page?: number;
    pageSize?: number;
    forceRefresh?: boolean;
  }) => ipcRenderer.invoke('dailyData:query', params),

  getActiveHotMoneySeats: (params?: {
    category?: SeatCategory | 'all';
    keyword?: string;
    page?: number;
    pageSize?: number;
    forceRefresh?: boolean;
  }) => ipcRenderer.invoke('smartMoney:activeSeats', params),
  getSeatReturnRankings: (params?: {
    cycle?: SeatReturnCycle;
    onlyKnown?: boolean;
    page?: number;
    pageSize?: number;
    forceRefresh?: boolean;
  }) => ipcRenderer.invoke('smartMoney:returnRankings', params),
  getSeatTradeHistory: (params: {
    deptCode: string;
    deptName: string;
    limit?: number;
    forceRefresh?: boolean;
  }) => ipcRenderer.invoke('smartMoney:seatHistory', params),
  getInstitutionTrades: (params?: {
    page?: number;
    pageSize?: number;
    forceRefresh?: boolean;
  }) => ipcRenderer.invoke('smartMoney:institutionTrades', params),
  getStockLhbSeats: (code: string, forceRefresh = false) =>
    ipcRenderer.invoke('smartMoney:stockLhbSeats', code, forceRefresh),
  testCloudGateway: (url: string, token: string) => ipcRenderer.invoke('cloud:test', url, token),
};

contextBridge.exposeInMainWorld('finDockApi', api);
