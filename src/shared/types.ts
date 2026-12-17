export type ThemeMode = 'system' | 'light' | 'dark';
export type FontDensity = 'compact' | 'standard' | 'comfortable';
export type AmountUnit = 'auto' | 'yuan' | 'wan';

export type AppPage =
  | 'overview'
  | 'global'
  | 'news'
  | 'indices'
  | 'screener'
  | 'daily-data'
  | 'smart-money'
  | 'index-analysis'
  | 'security-analysis'
  | 'watchlist'
  | 'holdings'
  | 'settings';

export type GlobalRegion = 'cn' | 'americas' | 'europe' | 'apac';
export type GlobalHotMarket = 'us' | 'hk' | 'china-adr';

export type ChartPeriodKey =
  | 'intraday'
  | 'fiveDay'
  | 'day'
  | 'week'
  | 'month'
  | 'quarter'
  | 'halfYear'
  | 'year'
  | 'min1'
  | 'min5'
  | 'min15'
  | 'min30'
  | 'min60'
  | 'min120';

export type AdjustMode = 'qfq' | 'none' | 'hfq';
export type SubIndicatorKey = 'vol' | 'macd' | 'kdj' | 'rsi';

export type QuoteValueKind = 'market' | 'fund-estimate' | 'fund-confirmed-nav';
export type SectorFlowScope = 'unknown' | 'main-force' | 'net-flow';
export type DatasetFreshness = 'live' | 'cached' | 'stale' | 'empty';

export interface DatasetMeta {
  freshness: DatasetFreshness;
  source: string;
  observedAt: string;
  error?: string;
}

export interface DatasetResult<T> {
  data: T;
  meta: DatasetMeta;
}

export interface MarketIndex {
  code: string;
  secId: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  volume: number;
  amount: number;
  region?: GlobalRegion;
  currency?: string;
}

export interface StockQuote {
  code: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  volume: number;
  amount: number;
  valueKind: QuoteValueKind;
  valueDate?: string;
  observedAt?: string;
  source: string;
  marketName?: string;
  currency?: string;
  peRatio: number | null;
  pbRatio: number | null;
  turnoverRate: number | null;
  volumeRatio: number | null;
  amplitude: number | null;
  totalMarketCap: number | null;
  floatMarketCap: number | null;
}

export interface MarketBreadthExchangeTotals {
  code: string;
  risingCount: number;
  fallingCount: number;
  flatCount: number;
}

export interface MarketBreadthQuote {
  code: string;
  price: number;
  changePercent: number;
  limitUpPrice: number;
  limitDownPrice: number;
}

export interface MarketBreadthSummary {
  risingCount: number;
  fallingCount: number;
  flatCount: number;
  limitUpCount: number;
  limitDownCount: number;
  coveredCount: number;
  source: string;
  observedAtUtc: string | null;
}

export interface SectorPerformance {
  code: string;
  name: string;
  changePercent: number;
  netInflow: number;
  risingCount: number;
  fallingCount: number;
  flatCount: number;
  turnoverAmount: number;
  netInflowRatio: number;
  representativeStock: string;
  representativeStockChangePercent: number;
  dataSource: string;
  flowScope: SectorFlowScope;
}

export type SectorStockSort =
  | 'changeDesc'
  | 'changeAsc'
  | 'inflowDesc'
  | 'inflowAsc'
  | 'inflowRatioDesc'
  | 'amountDesc'
  | 'turnoverDesc'
  | 'marketCapDesc';

export interface SectorStockItem {
  code: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  netInflow: number | null;
  netInflowRatio: number | null;
  amount: number;
  turnoverRate: number | null;
  peRatio: number | null;
  totalMarketCap: number | null;
  floatMarketCap: number | null;
}

export interface SectorConstituentsPage {
  sectorCode: string;
  sectorName: string;
  sort: SectorStockSort;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  items: SectorStockItem[];
}

export type UpdateMode = 'hot' | 'installer' | 'none';
export type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up-to-date'
  | 'downloading'
  | 'ready'
  | 'error';

export interface UpdateState {
  status: UpdateCheckStatus;
  currentVersion: string;
  coreVersion: string;
  hotVersion: string | null;
  latestVersion: string | null;
  mode: UpdateMode;
  releaseNotes: string;
  publishedAt: string | null;
  releaseUrl: string;
  assetName: string | null;
  assetSize: number | null;
  downloadProgress: number;
  downloadedBytes: number;
  totalBytes: number;
  downloadedFilePath: string | null;
  error: string | null;
  checkedAtUtc: string | null;
}

export type RealtimeStreamMode = 'sse' | 'fallback-poll' | 'paused' | 'idle';

export interface RealtimeStreamStatus {
  mode: RealtimeStreamMode;
  activeCode: string | null;
  includeIntraday: boolean;
  days: 1 | 5;
  connected: boolean;
  lastTickAt: string | null;
  tickCount: number;
}

export interface RealtimeQuoteTick {
  code: string;
  quote: StockQuote;
  direction: 'up' | 'down' | 'flat';
  mode: RealtimeStreamMode;
}

export interface RealtimeIntradayTick {
  code: string;
  days: 1 | 5;
  series: IntradaySeries;
}

export interface Candle {
  time: string; // YYYY-MM-DD or YYYY-MM-DD HH:mm
  open: number;
  close: number;
  high: number;
  low: number;
  volume: number;
  amount: number;
  turnoverRate: number;
}

export interface IntradayPoint {
  time: string; // YYYY-MM-DD HH:mm
  price: number;
  change: number;
  changePercent: number;
  averagePrice: number;
  volume: number;
  amount: number;
}

export interface IntradaySeries {
  previousClose: number;
  points: IntradayPoint[];
}

export interface MarketNewsItem {
  id: string;
  title: string;
  summary: string;
  source: string;
  publishedAt: string; // ISO string
  url: string;
  isInternational: boolean;
  isFinancial: boolean;
  category: string;
}

export interface StockSuggestion {
  identifier: string;
  code: string;
  name: string;
  pinYin: string;
  marketName: string;
}

export interface HoldingRecord {
  code: string; // normalized 6-digit or fund:XXXXXX
  quantity: number;
  holdingAmount: number;
  isTrayPinned?: boolean;
}

export interface FundEstimateSnapshot {
  identifier: string;
  name: string;
  estimatedNav: number;
  estimatedChangePercent: number;
  tradingDate: string;
  observedAtUtc: string;
  source: string;
  endpoint?: string;
}

export interface FundConfirmedNavSnapshot {
  identifier: string;
  name: string;
  unitNav: number;
  cumulativeNav: number | null;
  dailyChangePercent: number | null;
  navDate: string;
  observedAtUtc: string;
  source: string;
  endpoint?: string;
}

export interface FundNavPoint {
  navDate: string; // YYYY-MM-DD
  unitNav: number;
  cumulativeNav: number | null;
  dailyChangePercent: number | null;
}

export interface FundProfile {
  identifier: string;
  name: string;
  category: string | null;
  riskLevel: string | null;
  company: string | null;
  managers: string[];
  inceptionDate: string | null;
  latestScaleYuan: number | null;
  benchmark: string | null;
  profileDate: string | null;
  source: string;
  endpoint?: string;
}

export type FundHistoryRange = '1m' | '3m' | '6m' | '1y';

export interface FundDetailBundle {
  identifier: string;
  estimate: DatasetResult<FundEstimateSnapshot | null>;
  confirmedNav: DatasetResult<FundConfirmedNavSnapshot | null>;
  history: DatasetResult<FundNavPoint[]>;
  profile: DatasetResult<FundProfile | null>;
}

// ==========================================================================
// Index & Security Log-Regression Channel Analysis
// ==========================================================================

export type IndexSeriesKind = 'price' | 'total-return';
export type IndexUpdateCadence = 'intraday' | 'end-of-day';
export type IndexAnalysisPeriod = 'day' | 'week' | 'month';
export type IndexAnalysisRange = 'all' | '5y' | '3y' | '1y' | '1m' | 'custom';

export interface IndexDataRoute {
  provider: 'csindex.daily' | 'eastmoney.daily' | 'eastmoney.quote';
  market: number | null;
  code: string;
  volumeMultiplier: number | null;
  amountMultiplier: number | null;
}

export interface IndexInstrumentDefinition {
  id: string;
  code: string;
  nameZh: string;
  nameEn: string;
  kind: IndexSeriesKind;
  cadence: IndexUpdateCadence;
  defaultStart: string; // YYYY-MM-DD
  currency: string;
  authority: string;
  identitySource: string;
  aliases: string[];
  historyRoute: IndexDataRoute | null;
  latestRoute: IndexDataRoute | null;
  calendarInstrumentId: string | null;
}

export interface IndexSeriesPoint {
  date: string; // YYYY-MM-DD
  close: number;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  volume?: number | null;
  amount?: number | null;
  isPartial?: boolean;
}

export interface IndexSeriesSnapshot {
  instrumentId: string;
  points: IndexSeriesPoint[];
  source: string;
  observedAtUtc: string;
  dataThrough: string;
  schemaVersion: number;
  isCalendarVerified: boolean;
}

export interface RegressionChannelPoint {
  date: string;
  actual: number;
  middle: number;
  upper: number;
  lower: number;
}

export interface RegressionPosition {
  deviation: number;
  zScore: number | null;
  channelPosition: number | null;
  upperDistance: number;
  lowerDistance: number;
}

export interface LogRegressionResult {
  isAvailable: boolean;
  failureCode: string | null;
  slope: number;
  intercept: number;
  sigma: number;
  annualizedReturn: number;
  monthlyReturn: number | null;
  weeklyReturn: number | null;
  points: RegressionChannelPoint[];
  latest: RegressionPosition | null;
}

export type IndexChannelZone =
  | 'unavailable'
  | 'below-lower'
  | 'near-lower'
  | 'inside'
  | 'near-upper'
  | 'above-upper';

export type SecurityAnalysisMarket =
  | 'Shanghai'
  | 'Shenzhen'
  | 'Beijing'
  | 'US'
  | 'USOTC'
  | 'HK'
  | 'Global'
  | 'OffExchange';
export type SecurityAnalysisKind = 'Stock' | 'ListedFund' | 'UnitNav';

export interface SecurityAnalysisAsset {
  code: string;
  name: string;
  market: SecurityAnalysisMarket;
  kind: SecurityAnalysisKind;
  quoteId: string;
  key: string;
}

export interface SecurityAnalysisSearch {
  assets: SecurityAnalysisAsset[];
  securitiesUnavailable: boolean;
  fundsUnavailable: boolean;
}

export interface SecurityAnalysisSnapshot {
  key: string;
  source: 'eastmoney.qfq' | 'eastmoney.unit-nav' | 'tencent.qfq' | 'sina.daily';
  observedAtUtc: string;
  requestedFrom: string;
  dataThrough: string;
  points: IndexSeriesPoint[];
  truncated: boolean;
  version: number;
}

export type LocalChannelWindow = 'sessions60' | 'sessions120' | 'fromAnchor' | 'dateRange';
export type LocalChannelSide = 'none' | 'lower' | 'upper';
export type LocalChannelPhase =
  | 'none'
  | 'lower-band-watch'
  | 'upper-band-watch'
  | 'back-inside'
  | 'stabilizing'
  | 'weakening'
  | 'invalidated';

export interface LocalChannelObservation {
  phase: LocalChannelPhase;
  on: string | null;
  observedExtreme: IndexSeriesPoint | null;
  reactionPivot: IndexSeriesPoint | null;
  retest: IndexSeriesPoint | null;
  side: LocalChannelSide;
  trigger: IndexSeriesPoint | null;
}

export interface LocalChannelResult {
  start: string;
  end: string;
  sampleCount: number;
  fit: LogRegressionResult;
  byDate: Record<string, RegressionChannelPoint>;
  observation: LocalChannelObservation;
}

export interface IndexRegressionChartModel {
  instrumentId: string;
  period: IndexAnalysisPeriod;
  analysisRange: IndexAnalysisRange;
  requestedStart: string | null;
  requestedEnd: string | null;
  periodPoints: IndexSeriesPoint[];
  channelPoints: RegressionChannelPoint[];
  localChannelPoints: Array<RegressionChannelPoint | null>;
  regression: LogRegressionResult;
  fitStart: string;
  fitEnd: string;
  sampleCount: number;
  actualIntervalReturn: number | null;
  logMinimum: number;
  logMaximum: number;
  axisTicks: number[];
  securityKind: SecurityAnalysisKind | null;
}

export interface IndexCandidate {
  key: string;
  code: string;
  name: string;
  kind: IndexSeriesKind | null;
  definition: IndexInstrumentDefinition | null;
  failureCode: string | null;
  canVerify: boolean;
}

export interface IndexCatalogEntry {
  instrumentId: string;
  definitionFingerprint: string;
  verifiedAtUtc: string;
  historyStart: string;
  historyEnd: string;
  sampleCount: number;
  hasOhlc: boolean;
}

export interface IndexCatalogDocument {
  version: number;
  revision: number;
  entries: IndexCatalogEntry[];
}

export interface IndexVerification {
  candidate: IndexCandidate;
  snapshot: IndexSeriesSnapshot;
  verifiedAtUtc: string;
  entry: IndexCatalogEntry;
}

// ==========================================================================
// Settings, Persistence, Backup & Diagnostics
// ==========================================================================

export interface PrivacySettings {
  hideShares: boolean;
  hideAmount: boolean;
  hidePnl: boolean;
  hideTotal: boolean;
}

export interface AppSettings {
  theme: ThemeMode;
  fontDensity: FontDensity;
  amountUnit: AmountUnit;
  privacy: PrivacySettings;
  chartAdjust: AdjustMode;
  chartSubIndicator: SubIndicatorKey;
  chartShowBoll: boolean;
  refreshIntervalSeconds: number;
  listRefreshSeconds: number;
  realtimeStreamEnabled: boolean;
  h00922LastKnownDate: string | null;
  autoCheckUpdate: boolean;
  ignoredUpdateVersion: string | null;
  cloudApiEnabled: boolean;
  cloudApiUrl: string;
  cloudApiToken: string;
}

export interface CloudGatewayTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  retentionDays?: number;
  totalSizeMb?: number;
  latestTradeDate?: string;
  snapshotRows?: number;
  capitalFlowRows?: number;
  lhbRows?: number;
}

export interface FinDockBackup {
  version: number;
  dataFormat: string;
  exportedAtUtc: string;
  watchlist: string[];
  holdings: HoldingRecord[];
  indexCatalog: IndexCatalogDocument;
  settings?: Partial<AppSettings>;
  checksum: string;
}

export interface LegacyImportSummary {
  watchlistImported: number;
  holdingsImported: number;
  catalogImported: number;
  sourceLabel: string;
  warnings: string[];
}

export interface DiagnosticLogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  scope: string;
  message: string;
  durationMs?: number;
}

export interface OverviewBundle {
  indices: DatasetResult<MarketIndex[]>;
  globalIndices: DatasetResult<MarketIndex[]>;
  breadth: DatasetResult<MarketBreadthSummary | null>;
  sectors: DatasetResult<SectorPerformance[]>;
}

export interface GlobalMarketBundle {
  indices: DatasetResult<MarketIndex[]>;
  usHot: DatasetResult<StockQuote[]>;
  hkHot: DatasetResult<StockQuote[]>;
  chinaAdr: DatasetResult<StockQuote[]>;
}

export type StockDealSide = 'buy' | 'sell' | 'neutral';

export interface StockDealItem {
  time: string;
  price: number;
  lots: number;
  dealCount: number;
  amount: number;
  side: StockDealSide;
  tier: 'normal' | 'large' | 'super';
}

export interface StockDealsSnapshot {
  code: string;
  preClose: number;
  items: StockDealItem[];
  buyAmount: number;
  sellAmount: number;
  largeOrderCount: number;
}

export interface IntradayFlowPoint {
  time: string;
  main: number;
  superLarge: number;
  large: number;
  medium: number;
  small: number;
}

export interface DailyFlowRecord {
  date: string;
  close: number | null;
  changePercent: number | null;
  main: number;
  superLarge: number;
  large: number;
  medium: number;
  small: number;
  mainRatio: number | null;
}

export interface StockCapitalFlowSnapshot {
  code: string;
  name: string;
  intraday: IntradayFlowPoint[];
  daily: DailyFlowRecord[];
  latest: IntradayFlowPoint | null;
}

export type ScreenerMarketBoard = 'all' | 'sh-main' | 'sz-main' | 'cyb' | 'kcb';
export type ScreenerIndexScope = 'all' | 'hs300' | 'sz50' | 'zz500' | 'zz1000' | 'cy50';
export type ScreenerSortField =
  | 'NET_INFLOW'
  | 'CHANGE_RATE'
  | 'DEAL_AMOUNT'
  | 'TURNOVERRATE'
  | 'VOLUME_RATIO'
  | 'ZXGXL'
  | 'ROE_WEIGHT'
  | 'PE9'
  | 'PBNEWMRQ'
  | 'NETPROFIT_YOY_RATIO'
  | 'TOTAL_MARKET_CAP';

export interface StockScreenerCriteria {
  market?: ScreenerMarketBoard;
  indexScope?: ScreenerIndexScope;
  industry?: string;
  concept?: string;
  changeMin?: number | null;
  changeMax?: number | null;
  turnoverMin?: number | null;
  turnoverMax?: number | null;
  volumeRatioMin?: number | null;
  peMin?: number | null;
  peMax?: number | null;
  pbMin?: number | null;
  pbMax?: number | null;
  dividendMin?: number | null;
  roeMin?: number | null;
  profitGrowthMin?: number | null;
  revenueGrowthMin?: number | null;
  marketCapMinYi?: number | null;
  marketCapMaxYi?: number | null;
  netInflowMinWan?: number | null;
  sortBy?: ScreenerSortField;
  sortOrder?: 'desc' | 'asc';
  page?: number;
  pageSize?: number;
}

export interface ScreenerStockItem {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  turnoverRate: number | null;
  volumeRatio: number | null;
  amount: number;
  netInflow: number | null;
  peTtm: number | null;
  pbMrq: number | null;
  dividendYield: number | null;
  roe: number | null;
  profitGrowth: number | null;
  revenueGrowth: number | null;
  totalMarketCap: number | null;
  floatMarketCap: number | null;
  industry: string;
  concepts: string[];
  tradeDate: string;
}

export interface StockScreenerPage {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: ScreenerStockItem[];
  tradeDate: string | null;
}

export type DailyDataTab =
  | 'stocks'
  | 'capital-flow'
  | 'zt-pool'
  | 'lhb'
  | 'block-trade'
  | 'dividend'
  | 'etf';

export interface DailyZtPoolItem {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  amount: number;
  floatMarketCap: number;
  turnoverRate: number;
  continuousDays: number;
  firstSealTime: string;
  lastSealTime: string;
  sealFunds: number;
  openTimes: number;
  industry: string;
  limitStats: string;
}

export interface DailyLhbItem {
  tradeDate: string;
  code: string;
  name: string;
  closePrice: number;
  changePercent: number;
  turnoverRate: number | null;
  netBuyAmount: number;
  buyAmount: number;
  sellAmount: number;
  dealAmountRatio: number | null;
  reason: string;
  seatSummary: string;
}

export interface DailyBlockTradeItem {
  tradeDate: string;
  code: string;
  name: string;
  dealPrice: number;
  closePrice: number;
  premiumRatio: number | null;
  volume: number;
  amount: number;
  buyer: string;
  seller: string;
}

export interface DailyDividendItem {
  code: string;
  name: string;
  planProfile: string;
  pretaxBonusRmb: number | null;
  bonusRatio: number | null;
  transferRatio: number | null;
  progress: string;
  reportDate: string;
  noticeDate: string;
  recordDate: string;
  exDividendDate: string;
}

export interface DailyEtfItem {
  code: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  volume: number;
  amount: number;
  tickTime: string;
}

export type DailyDataPayload =
  | { tab: 'stocks'; page: StockScreenerPage }
  | { tab: 'capital-flow'; page: StockScreenerPage }
  | { tab: 'zt-pool'; tradeDate: string; total: number; items: DailyZtPoolItem[] }
  | { tab: 'lhb'; total: number; page: number; pageSize: number; items: DailyLhbItem[] }
  | { tab: 'block-trade'; total: number; page: number; pageSize: number; items: DailyBlockTradeItem[] }
  | { tab: 'dividend'; total: number; page: number; pageSize: number; items: DailyDividendItem[] }
  | { tab: 'etf'; total: number; page: number; pageSize: number; items: DailyEtfItem[] };

// ==========================================================================
// Smart Money: Hot-Money & Institution Seat Tracking (Post-Market LHB)
// ==========================================================================

export type SeatCategory = 'hot-money' | 'institution' | 'northbound' | 'quant' | 'retail' | 'broker';
export type SeatReturnCycle = '01' | '02' | '03' | '04'; // 1M, 3M, 6M, 1Y

export interface SeatTagInfo {
  category: SeatCategory;
  label: string;
  styleNote: string;
  isKnown: boolean;
}

export interface ActiveSeatStockRef {
  code: string;
  name: string;
}

export interface ActiveHotMoneySeat {
  deptCode: string;
  deptName: string;
  tradeDate: string;
  buyCount: number;
  sellCount: number;
  buyAmount: number;
  sellAmount: number;
  netAmount: number;
  boughtStocks: ActiveSeatStockRef[];
  tag: SeatTagInfo;
}

export interface ActiveHotMoneyPage {
  tradeDate: string | null;
  total: number;
  page: number;
  pageSize: number;
  items: ActiveHotMoneySeat[];
}

export interface SeatReturnRankingItem {
  deptCode: string;
  deptName: string;
  cycle: SeatReturnCycle;
  appearTimes1d: number;
  appearTimes3d: number;
  avgGain1d: number | null;
  winRate1d: number | null;
  avgGain3d: number | null;
  winRate3d: number | null;
  avgGain5d: number | null;
  winRate5d: number | null;
  avgGain10d: number | null;
  winRate10d: number | null;
  tag: SeatTagInfo;
}

export interface SeatReturnRankingPage {
  cycle: SeatReturnCycle;
  total: number;
  page: number;
  pageSize: number;
  items: SeatReturnRankingItem[];
}

export interface SeatTradeRecord {
  tradeDate: string;
  code: string;
  name: string;
  closePrice: number;
  changePercent: number;
  buyAmount: number;
  sellAmount: number;
  netAmount: number;
  explanation: string;
  riseProb3d: number | null;
  side: 'buy' | 'sell';
}

export interface SeatTradeHistoryBundle {
  deptCode: string;
  deptName: string;
  tag: SeatTagInfo;
  records: SeatTradeRecord[];
  totalBuy: number;
  totalSell: number;
  totalNet: number;
  topStocks: Array<{ code: string; name: string; appearances: number; totalNet: number }>;
}

export interface InstitutionTradeItem {
  tradeDate: string;
  code: string;
  name: string;
  closePrice: number;
  changePercent: number;
  buyTimes: number;
  sellTimes: number;
  buyAmount: number;
  sellAmount: number;
  netBuyAmount: number;
  ratio: number | null;
  turnoverRate: number | null;
  explanation: string;
  d1Return: number | null;
  d3Return: number | null;
  d5Return: number | null;
  d10Return: number | null;
}

export interface InstitutionTradePage {
  total: number;
  page: number;
  pageSize: number;
  items: InstitutionTradeItem[];
}

export interface StockLhbSeatEntry {
  deptCode: string;
  deptName: string;
  buyAmount: number;
  sellAmount: number;
  netAmount: number;
  buyRatio: number | null;
  sellRatio: number | null;
  riseProb3d: number | null;
  tag: SeatTagInfo;
}

export interface StockLhbDaySnapshot {
  tradeDate: string;
  explanation: string;
  closePrice: number;
  changePercent: number;
  buySeats: StockLhbSeatEntry[];
  sellSeats: StockLhbSeatEntry[];
  netTotal: number;
  hotMoneyCount: number;
  institutionCount: number;
}

export interface StockLhbHistoryBundle {
  code: string;
  days: StockLhbDaySnapshot[];
}

export interface FinDockApi {
  getPlatform: () => NodeJS.Platform | 'ios' | 'web';
  getAppVersion: () => Promise<string>;
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<boolean>;
  closeWindow: () => Promise<void>;
  quitApp: () => Promise<void>;
  isWindowMaximized: () => Promise<boolean>;
  onWindowMaximizedChanged: (callback: (maximized: boolean) => void) => () => void;
  openExternalUrl: (url: string) => Promise<void>;
  openDataDirectory: () => Promise<void>;

  // Settings & Persistence
  getSettings: () => Promise<AppSettings>;
  saveSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  getDataDirectory: () => Promise<string>;
  getDiagnostics: () => Promise<DiagnosticLogEntry[]>;
  clearCache: () => Promise<void>;
  exportBackup: () => Promise<{ canceled: boolean; filePath?: string }>;
  shareBackup?: () => Promise<{ shared: boolean; filePath?: string }>;
  importBackup: () => Promise<{ canceled: boolean; summary?: LegacyImportSummary }>;
  importLegacyDataDir: () => Promise<{ canceled: boolean; summary?: LegacyImportSummary }>;

  // Watchlist & Holdings
  getWatchlist: () => Promise<string[]>;
  saveWatchlist: (codes: string[]) => Promise<string[]>;
  getHoldings: () => Promise<HoldingRecord[]>;
  saveHoldings: (holdings: HoldingRecord[]) => Promise<HoldingRecord[]>;

  // Market Data
  getOverview: (forceRefresh?: boolean) => Promise<OverviewBundle>;
  getSectorConstituents: (params: {
    sectorCode: string;
    sectorName: string;
    sort: SectorStockSort;
    page: number;
    pageSize?: number;
    keyword?: string;
    forceRefresh?: boolean;
  }) => Promise<DatasetResult<SectorConstituentsPage>>;
  getGlobalMarket: (forceRefresh?: boolean) => Promise<GlobalMarketBundle>;
  getGlobalIndices: (forceRefresh?: boolean) => Promise<DatasetResult<MarketIndex[]>>;
  getNews: (count?: number, forceRefresh?: boolean) => Promise<DatasetResult<MarketNewsItem[]>>;
  getQuotes: (codes: string[], forceRefresh?: boolean) => Promise<DatasetResult<StockQuote[]>>;
  searchAssets: (query: string) => Promise<StockSuggestion[]>;
  getCandles: (params: {
    code: string;
    period: Exclude<ChartPeriodKey, 'intraday' | 'fiveDay'>;
    adjust: AdjustMode;
    count?: number;
    forceRefresh?: boolean;
  }) => Promise<DatasetResult<Candle[]>>;
  getIntraday: (params: {
    code: string;
    days: 1 | 5;
    forceRefresh?: boolean;
  }) => Promise<DatasetResult<IntradaySeries>>;
  getFundDetail: (identifier: string, forceRefresh?: boolean) => Promise<FundDetailBundle>;

  // Index Regression Analysis & Personal Catalog
  getIndexCatalog: () => Promise<{
    builtIn: IndexInstrumentDefinition[];
    customEntries: IndexCatalogEntry[];
    allInstruments: IndexInstrumentDefinition[];
  }>;
  getIndexHistory: (
    instrumentId: string,
    forceRefresh?: boolean,
  ) => Promise<DatasetResult<IndexSeriesSnapshot | null>>;
  searchIndexCandidates: (query: string) => Promise<IndexCandidate[]>;
  verifyIndexCandidate: (candidateKey: string) => Promise<IndexVerification>;
  addVerifiedIndex: (verification: IndexVerification) => Promise<IndexCatalogDocument>;
  removeCustomIndex: (instrumentId: string) => Promise<IndexCatalogDocument>;

  // Security Channel Analysis
  searchSecurityAnalysis: (query: string) => Promise<SecurityAnalysisSearch>;
  getSecurityHistory: (
    asset: SecurityAnalysisAsset,
    forceRefresh?: boolean,
  ) => Promise<DatasetResult<SecurityAnalysisSnapshot | null>>;

  // Dual-Mode Hot & Installer Update
  getUpdateState: () => Promise<UpdateState>;
  checkForUpdates: (manual?: boolean) => Promise<UpdateState>;
  downloadUpdate: () => Promise<UpdateState>;
  applyUpdate: () => Promise<{ applied: boolean; message: string }>;
  rollbackHotUpdate: () => Promise<UpdateState>;
  onUpdateStateChanged: (callback: (state: UpdateState) => void) => () => void;

  // Real-Time SSE Focus Streaming
  subscribeRealtime: (params: {
    code: string;
    includeIntraday?: boolean;
    days?: 1 | 5;
  }) => Promise<RealtimeStreamStatus>;
  unsubscribeRealtime: () => Promise<RealtimeStreamStatus>;
  getRealtimeStatus: () => Promise<RealtimeStreamStatus>;
  onRealtimeQuote: (callback: (tick: RealtimeQuoteTick) => void) => () => void;
  onRealtimeIntraday: (callback: (tick: RealtimeIntradayTick) => void) => () => void;
  onRealtimeStatus: (callback: (status: RealtimeStreamStatus) => void) => () => void;

  // Intraday Order Flow, Stock Screener & Daily Data Center
  getStockDeals: (
    code: string,
    count?: number,
    forceRefresh?: boolean,
  ) => Promise<DatasetResult<StockDealsSnapshot>>;
  getStockCapitalFlow: (
    code: string,
    forceRefresh?: boolean,
  ) => Promise<DatasetResult<StockCapitalFlowSnapshot>>;
  screenStocks: (
    criteria: StockScreenerCriteria,
    forceRefresh?: boolean,
  ) => Promise<DatasetResult<StockScreenerPage>>;
  getDailyMarketData: (params: {
    tab: DailyDataTab;
    sortBy?: string;
    sortOrder?: 'desc' | 'asc';
    page?: number;
    pageSize?: number;
    forceRefresh?: boolean;
  }) => Promise<DatasetResult<DailyDataPayload>>;

  // Smart Money: Hot-Money & Institution Seat Tracking
  getActiveHotMoneySeats: (params?: {
    category?: SeatCategory | 'all';
    keyword?: string;
    page?: number;
    pageSize?: number;
    forceRefresh?: boolean;
  }) => Promise<DatasetResult<ActiveHotMoneyPage>>;
  getSeatReturnRankings: (params?: {
    cycle?: SeatReturnCycle;
    onlyKnown?: boolean;
    page?: number;
    pageSize?: number;
    forceRefresh?: boolean;
  }) => Promise<DatasetResult<SeatReturnRankingPage>>;
  getSeatTradeHistory: (params: {
    deptCode: string;
    deptName: string;
    limit?: number;
    forceRefresh?: boolean;
  }) => Promise<DatasetResult<SeatTradeHistoryBundle>>;
  getInstitutionTrades: (params?: {
    page?: number;
    pageSize?: number;
    forceRefresh?: boolean;
  }) => Promise<DatasetResult<InstitutionTradePage>>;
  getStockLhbSeats: (
    code: string,
    forceRefresh?: boolean,
  ) => Promise<DatasetResult<StockLhbHistoryBundle>>;

  // Optional Private Cloud Acceleration Gateway
  testCloudGateway?: (url: string, token: string) => Promise<CloudGatewayTestResult>;
}
