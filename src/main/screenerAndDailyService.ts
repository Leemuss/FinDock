import {
  DailyBlockTradeItem,
  DailyDataPayload,
  DailyDataTab,
  DailyDividendItem,
  DailyEtfItem,
  DailyFlowRecord,
  DailyLhbItem,
  DailyZtPoolItem,
  DatasetResult,
  IntradayFlowPoint,
  ScreenerIndexScope,
  ScreenerMarketBoard,
  ScreenerSortField,
  ScreenerStockItem,
  StockCapitalFlowSnapshot,
  StockDealItem,
  StockDealSide,
  StockDealsSnapshot,
  StockScreenerCriteria,
  StockScreenerPage,
} from '../shared/types';
import {
  isGlobalStockId,
  isIndexId,
  isMutualFundId,
  toEastMoneySecId,
  toTencentSymbol,
} from '../shared/domain/assetIdentifier';
import type { CloudGatewayClient } from '../shared/domain/cloudGateway';
import { buildEastMoneyHostVariants, HttpClient } from './httpClient';
import type { DiagnosticLogger } from './logger';
import { SingleFlight } from './singleFlight';

const XUANGU_FIELDS = [
  'SECURITY_CODE',
  'SECURITY_NAME_ABBR',
  'NEW_PRICE',
  'CHANGE_RATE',
  'TURNOVERRATE',
  'VOLUME_RATIO',
  'DEAL_AMOUNT',
  'NET_INFLOW',
  'PE9',
  'PBNEWMRQ',
  'ZXGXL',
  'ROE_WEIGHT',
  'NETPROFIT_YOY_RATIO',
  'TOI_YOY_RATIO',
  'TOTAL_MARKET_CAP',
  'FREE_CAP',
  'INDUSTRY',
  'CONCEPT',
  'MAX_TRADE_DATE',
].join(',');

const VALID_SORT_FIELDS = new Set<ScreenerSortField>([
  'NET_INFLOW',
  'CHANGE_RATE',
  'DEAL_AMOUNT',
  'TURNOVERRATE',
  'VOLUME_RATIO',
  'ZXGXL',
  'ROE_WEIGHT',
  'PE9',
  'PBNEWMRQ',
  'NETPROFIT_YOY_RATIO',
  'TOTAL_MARKET_CAP',
]);

const MARKET_BOARD_FILTER_MAP: Record<Exclude<ScreenerMarketBoard, 'all'>, string> = {
  'sh-main': '(MARKET in ("上交所主板"))',
  'sz-main': '(MARKET in ("深交所主板"))',
  cyb: '(MARKET in ("深交所创业板"))',
  kcb: '(MARKET in ("上交所科创板"))',
};

const INDEX_SCOPE_FILTER_MAP: Record<Exclude<ScreenerIndexScope, 'all'>, string> = {
  hs300: '(IS_HS300="是")',
  sz50: '(IS_SZ50="是")',
  zz500: '(IS_ZZ500="是")',
  zz1000: '(IS_ZZ1000="是")',
  cy50: '(IS_CY50="是")',
};

function num(v: unknown, fallback = 0): number {
  if (v === null || v === undefined || v === '' || v === '-') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function nullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || v === '-') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function sanitizeFilterLiteral(raw: string): string {
  return raw.replace(/["'()\\;]/g, '').trim().slice(0, 32);
}

function formatCompactHhmmss(raw: unknown): string {
  const s = String(raw ?? '').replace(/\D/g, '');
  if (!s) return '--';
  const padded = s.padStart(6, '0');
  return `${padded.slice(0, 2)}:${padded.slice(2, 4)}:${padded.slice(4, 6)}`;
}

function formatDateOnly(raw: unknown): string {
  const s = str(raw);
  if (!s) return '--';
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  return s.slice(0, 10);
}

// ============================================================================
// Pure Parsers & Filter Builder (Exported for Deterministic Unit Tests)
// ============================================================================

export function parseStockDeals(
  code: string,
  rawDetails: unknown[],
  preClose: number,
  isGlobal = false,
): StockDealsSnapshot {
  const items: StockDealItem[] = [];
  let buyAmount = 0;
  let sellAmount = 0;
  let largeOrderCount = 0;

  for (const row of rawDetails) {
    if (typeof row !== 'string') continue;
    const cols = row.split(',');
    if (cols.length < 5) continue;
    const time = cols[0].trim();
    const price = num(cols[1]);
    const lots = num(cols[2]);
    const dealCount = num(cols[3]);
    const sideCode = num(cols[4]);
    if (!time || price <= 0 || lots <= 0) continue;

    const side: StockDealSide = sideCode === 2 ? 'buy' : sideCode === 1 ? 'sell' : 'neutral';
    // EastMoney A-share details lots are 100 shares (手); global stocks are shares
    const amount = isGlobal ? price * lots : price * lots * 100;
    const tier: 'normal' | 'large' | 'super' =
      amount >= 1_000_000 ? 'super' : amount >= 500_000 ? 'large' : 'normal';

    if (side === 'buy') buyAmount += amount;
    else if (side === 'sell') sellAmount += amount;
    if (tier !== 'normal') largeOrderCount += 1;

    items.push({ time, price, lots, dealCount, amount, side, tier });
  }

  // Latest deals first for intuitive intraday tape reading
  items.reverse();
  return { code, preClose, items, buyAmount, sellAmount, largeOrderCount };
}

/**
 * Fallback parser for Tencent stock.gtimg.cn intraday tick deals
 * (`v_detail_data_sh600104=[0,"idx/time/price/chg/lots/amount/B|S|M|..."]`).
 */
export function parseTencentStockDeals(
  code: string,
  rawText: string,
  maxCount = 80,
): StockDealsSnapshot {
  const items: StockDealItem[] = [];
  let buyAmount = 0;
  let sellAmount = 0;
  let largeOrderCount = 0;

  const match = rawText.match(/"([^"]+)"\s*\]/);
  const body = match ? match[1] : '';
  if (body) {
    const rows = body.split('|').slice(-Math.max(20, Math.min(120, Math.floor(maxCount))));
    for (const row of rows) {
      const cols = row.split('/');
      if (cols.length < 7) continue;
      const time = cols[1].trim();
      const price = num(cols[2]);
      const lots = num(cols[4]);
      const rawAmount = num(cols[5]);
      const amount = rawAmount > 0 ? rawAmount : price * lots * 100;
      const flag = cols[6].trim().toUpperCase();
      if (!time || price <= 0 || lots <= 0) continue;

      const side: StockDealSide = flag === 'B' ? 'buy' : flag === 'S' ? 'sell' : 'neutral';
      const tier: 'normal' | 'large' | 'super' =
        amount >= 1_000_000 ? 'super' : amount >= 500_000 ? 'large' : 'normal';
      if (side === 'buy') buyAmount += amount;
      else if (side === 'sell') sellAmount += amount;
      if (tier !== 'normal') largeOrderCount += 1;

      items.push({ time, price, lots, dealCount: 1, amount, side, tier });
    }
  }

  items.reverse();
  return { code, preClose: 0, items, buyAmount, sellAmount, largeOrderCount };
}

export function parseIntradayCapitalFlow(rawLines: unknown[]): IntradayFlowPoint[] {
  const points: IntradayFlowPoint[] = [];
  for (const line of rawLines) {
    if (typeof line !== 'string') continue;
    const cols = line.split(',');
    if (cols.length < 6) continue;
    const time = cols[0].trim();
    if (!time) continue;
    points.push({
      time,
      main: num(cols[1]),
      small: num(cols[2]),
      medium: num(cols[3]),
      large: num(cols[4]),
      superLarge: num(cols[5]),
    });
  }
  return points;
}

export function parseDailyCapitalFlow(rawLines: unknown[]): DailyFlowRecord[] {
  const rows: DailyFlowRecord[] = [];
  for (const line of rawLines) {
    if (typeof line !== 'string') continue;
    const cols = line.split(',');
    if (cols.length < 6) continue;
    const date = cols[0].trim().slice(0, 10);
    if (!date) continue;
    rows.push({
      date,
      main: num(cols[1]),
      small: num(cols[2]),
      medium: num(cols[3]),
      large: num(cols[4]),
      superLarge: num(cols[5]),
      mainRatio: cols.length > 6 ? nullableNum(cols[6]) : null,
      close: cols.length > 11 ? nullableNum(cols[11]) : null,
      changePercent: cols.length > 12 ? nullableNum(cols[12]) : null,
    });
  }
  return rows.reverse();
}

export function buildXuanguFilter(criteria: StockScreenerCriteria): string {
  const clauses: string[] = ['(NEW_PRICE>0)'];

  if (criteria.market && criteria.market !== 'all') {
    clauses.push(MARKET_BOARD_FILTER_MAP[criteria.market]);
  }
  if (criteria.indexScope && criteria.indexScope !== 'all') {
    clauses.push(INDEX_SCOPE_FILTER_MAP[criteria.indexScope]);
  }
  if (criteria.industry) {
    const clean = sanitizeFilterLiteral(criteria.industry);
    if (clean) clauses.push(`(INDUSTRY="${clean}")`);
  }
  if (criteria.concept) {
    const clean = sanitizeFilterLiteral(criteria.concept);
    if (clean) clauses.push(`(CONCEPT in ("${clean}"))`);
  }

  const addRange = (field: string, min?: number | null, max?: number | null, scale = 1) => {
    if (typeof min === 'number' && Number.isFinite(min)) {
      clauses.push(`(${field}>=${Number((min * scale).toFixed(4))})`);
    }
    if (typeof max === 'number' && Number.isFinite(max)) {
      clauses.push(`(${field}<=${Number((max * scale).toFixed(4))})`);
    }
  };

  addRange('CHANGE_RATE', criteria.changeMin, criteria.changeMax);
  addRange('TURNOVERRATE', criteria.turnoverMin, criteria.turnoverMax);
  addRange('VOLUME_RATIO', criteria.volumeRatioMin, null);
  addRange('PE9', criteria.peMin, criteria.peMax);
  addRange('PBNEWMRQ', criteria.pbMin, criteria.pbMax);
  addRange('ZXGXL', criteria.dividendMin, null);
  addRange('ROE_WEIGHT', criteria.roeMin, null);
  addRange('NETPROFIT_YOY_RATIO', criteria.profitGrowthMin, null);
  addRange('TOI_YOY_RATIO', criteria.revenueGrowthMin, null);
  addRange('TOTAL_MARKET_CAP', criteria.marketCapMinYi, criteria.marketCapMaxYi, 1e8);
  addRange('NET_INFLOW', criteria.netInflowMinWan, null, 1e4);

  return clauses.join('');
}

export function parseXuanguItems(rows: Record<string, unknown>[]): ScreenerStockItem[] {
  const out: ScreenerStockItem[] = [];
  for (const r of rows) {
    const code = str(r.SECURITY_CODE);
    const name = str(r.SECURITY_NAME_ABBR);
    const price = num(r.NEW_PRICE);
    if (!code || !name || price <= 0) continue;
    const rawConcept = r.CONCEPT;
    const concepts = Array.isArray(rawConcept)
      ? rawConcept.map((x) => str(x)).filter(Boolean).slice(0, 6)
      : typeof rawConcept === 'string' && rawConcept.trim()
        ? rawConcept.split(/[,，]/).map((s) => s.trim()).filter(Boolean).slice(0, 6)
        : [];
    out.push({
      code,
      name,
      price,
      changePercent: num(r.CHANGE_RATE),
      turnoverRate: nullableNum(r.TURNOVERRATE),
      volumeRatio: nullableNum(r.VOLUME_RATIO),
      amount: num(r.DEAL_AMOUNT),
      netInflow: nullableNum(r.NET_INFLOW),
      peTtm: nullableNum(r.PE9),
      pbMrq: nullableNum(r.PBNEWMRQ),
      dividendYield: nullableNum(r.ZXGXL),
      roe: nullableNum(r.ROE_WEIGHT),
      profitGrowth: nullableNum(r.NETPROFIT_YOY_RATIO),
      revenueGrowth: nullableNum(r.TOI_YOY_RATIO),
      totalMarketCap: nullableNum(r.TOTAL_MARKET_CAP),
      floatMarketCap: nullableNum(r.FREE_CAP),
      industry: str(r.INDUSTRY) || '--',
      concepts,
      tradeDate: formatDateOnly(r.MAX_TRADE_DATE),
    });
  }
  return out;
}

export function parseZtPoolItems(pool: Record<string, unknown>[]): DailyZtPoolItem[] {
  const out: DailyZtPoolItem[] = [];
  for (const r of pool) {
    const code = str(r.c);
    const name = str(r.n);
    // EastMoney push2ex ZT pool price is in milli-yuan (e.g. 7460 -> 7.46)
    const rawPrice = num(r.p);
    const price = rawPrice > 0 ? rawPrice / 1000 : 0;
    if (!code || !name || price <= 0) continue;
    const zttj = r.zttj as Record<string, unknown> | undefined;
    const days = zttj ? num(zttj.days) : 0;
    const ct = zttj ? num(zttj.ct) : 0;
    out.push({
      code,
      name,
      price,
      changePercent: num(r.zdp),
      amount: num(r.amount),
      floatMarketCap: num(r.ltsz),
      turnoverRate: num(r.hs),
      continuousDays: Math.max(1, num(r.lbc, 1)),
      firstSealTime: formatCompactHhmmss(r.fbt),
      lastSealTime: formatCompactHhmmss(r.lbt),
      sealFunds: num(r.fund),
      openTimes: num(r.zbc),
      industry: str(r.hybk) || '--',
      limitStats: days > 0 && ct > 0 ? `${days}天${ct}板` : `${Math.max(1, num(r.lbc, 1))}连板`,
    });
  }
  return out;
}

export function parseLhbItems(rows: Record<string, unknown>[]): DailyLhbItem[] {
  const out: DailyLhbItem[] = [];
  for (const r of rows) {
    const code = str(r.SECURITY_CODE);
    const name = str(r.SECURITY_NAME_ABBR);
    if (!code || !name) continue;
    out.push({
      tradeDate: formatDateOnly(r.TRADE_DATE),
      code,
      name,
      closePrice: num(r.CLOSE_PRICE),
      changePercent: num(r.CHANGE_RATE),
      turnoverRate: nullableNum(r.TURNOVERRATE),
      netBuyAmount: num(r.BILLBOARD_NET_AMT),
      buyAmount: num(r.BILLBOARD_BUY_AMT),
      sellAmount: num(r.BILLBOARD_SELL_AMT),
      dealAmountRatio: nullableNum(r.DEAL_AMOUNT_RATIO),
      reason: str(r.EXPLANATION) || '--',
      seatSummary: str(r.EXPLAIN) || '',
    });
  }
  return out;
}

export function parseBlockTradeItems(rows: Record<string, unknown>[]): DailyBlockTradeItem[] {
  const out: DailyBlockTradeItem[] = [];
  for (const r of rows) {
    const code = str(r.SECURITY_CODE);
    const name = str(r.SECURITY_NAME_ABBR);
    if (!code || !name) continue;
    const rawPremium = nullableNum(r.PREMIUM_RATIO);
    out.push({
      tradeDate: formatDateOnly(r.TRADE_DATE),
      code,
      name,
      dealPrice: num(r.DEAL_PRICE),
      closePrice: num(r.CLOSE_PRICE),
      // EastMoney blocktrade PREMIUM_RATIO is decimal ratio (e.g. -0.052 -> -5.20%)
      premiumRatio: rawPremium !== null ? Number((rawPremium * 100).toFixed(2)) : null,
      volume: num(r.DEAL_VOLUME),
      amount: num(r.DEAL_AMT),
      buyer: str(r.BUYER_NAME) || '--',
      seller: str(r.SELLER_NAME) || '--',
    });
  }
  return out;
}

export function parseDividendItems(rows: Record<string, unknown>[]): DailyDividendItem[] {
  const out: DailyDividendItem[] = [];
  for (const r of rows) {
    const code = str(r.SECURITY_CODE);
    const name = str(r.SECURITY_NAME_ABBR);
    if (!code || !name) continue;
    out.push({
      code,
      name,
      planProfile: str(r.IMPL_PLAN_PROFILE) || '--',
      pretaxBonusRmb: nullableNum(r.PRETAX_BONUS_RMB),
      bonusRatio: nullableNum(r.BONUS_RATIO),
      transferRatio: nullableNum(r.IT_RATIO),
      progress: str(r.ASSIGN_PROGRESS) || '--',
      reportDate: formatDateOnly(r.REPORT_DATE),
      noticeDate: formatDateOnly(r.PLAN_NOTICE_DATE || r.NOTICE_DATE),
      recordDate: formatDateOnly(r.EQUITY_RECORD_DATE),
      exDividendDate: formatDateOnly(r.EX_DIVIDEND_DATE),
    });
  }
  return out;
}

export function parseSinaEtfItems(rows: Record<string, unknown>[]): DailyEtfItem[] {
  const out: DailyEtfItem[] = [];
  for (const r of rows) {
    const code = str(r.code);
    const name = str(r.name);
    const price = num(r.trade);
    if (!code || !name || price <= 0) continue;
    out.push({
      code,
      name,
      price,
      change: num(r.pricechange),
      changePercent: num(r.changepercent),
      open: num(r.open),
      high: num(r.high),
      low: num(r.low),
      previousClose: num(r.settlement),
      volume: num(r.volume),
      amount: num(r.amount),
      tickTime: str(r.ticktime) || '--',
    });
  }
  return out;
}

// ============================================================================
// Service Implementation with In-Memory TTL Cache & SingleFlight Deduplication
// ============================================================================

interface CacheEntry<T> {
  data: T;
  source: string;
  observedAt: string;
  expiresAt: number;
}

export class ScreenerAndDailyService {
  private readonly singleFlight = new SingleFlight();
  private readonly memCache = new Map<string, CacheEntry<unknown>>();
  private readonly hostCooldownUntil = new Map<string, number>();

  constructor(
    private readonly http: HttpClient,
    private readonly logger: DiagnosticLogger,
    private readonly cloud?: CloudGatewayClient,
  ) {}

  private getCached<T>(key: string, forceRefresh: boolean): DatasetResult<T> | null {
    const hit = this.memCache.get(key) as CacheEntry<T> | undefined;
    if (!forceRefresh && hit && Date.now() < hit.expiresAt) {
      return {
        data: hit.data,
        meta: { freshness: 'cached', source: hit.source, observedAt: hit.observedAt },
      };
    }
    return null;
  }

  private getStale<T>(key: string, error: string): DatasetResult<T> | null {
    const hit = this.memCache.get(key) as CacheEntry<T> | undefined;
    if (!hit) return null;
    return {
      data: hit.data,
      meta: { freshness: 'stale', source: hit.source, observedAt: hit.observedAt, error },
    };
  }

  private putCache<T>(key: string, data: T, source: string, ttlMs: number): DatasetResult<T> {
    if (this.memCache.size > 90) {
      const oldest = this.memCache.keys().next().value;
      if (oldest) this.memCache.delete(oldest);
    }
    const observedAt = new Date().toISOString();
    this.memCache.set(key, { data, source, observedAt, expiresAt: Date.now() + ttlMs });
    return { data, meta: { freshness: 'live', source, observedAt } };
  }

  private async getEastMoneyJson<T>(url: string, timeoutMs = 8000): Promise<T> {
    const candidates = buildEastMoneyHostVariants(url);
    const now = Date.now();
    const ordered = [
      ...candidates.filter((c) => {
        try {
          return (this.hostCooldownUntil.get(new URL(c).hostname) ?? 0) <= now;
        } catch {
          return true;
        }
      }),
      ...candidates.filter((c) => {
        try {
          return (this.hostCooldownUntil.get(new URL(c).hostname) ?? 0) > now;
        } catch {
          return false;
        }
      }),
    ];

    let lastError: unknown;
    for (const candidate of ordered) {
      try {
        return await this.http.getJson<T>(candidate, {
          referer: 'https://quote.eastmoney.com/',
          timeoutMs,
        });
      } catch (err) {
        try {
          this.hostCooldownUntil.set(new URL(candidate).hostname, Date.now() + 45_000);
        } catch {
          // Ignore malformed host
        }
        lastError = err;
      }
    }
    throw lastError instanceof Error ? lastError : new Error('EastMoney request failed');
  }

  // 1. Intraday Tick-by-Tick Deals (分时逐笔成交明细)
  async getStockDeals(
    code: string,
    count = 60,
    forceRefresh = false,
  ): Promise<DatasetResult<StockDealsSnapshot>> {
    if (isMutualFundId(code) || isIndexId(code)) {
      return {
        data: { code, preClose: 0, items: [], buyAmount: 0, sellAmount: 0, largeOrderCount: 0 },
        meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString() },
      };
    }

    const safeCount = Math.max(20, Math.min(120, Math.floor(count)));
    const pos = -safeCount;
    const cacheKey = `deals:${code}:${pos}`;
    const cached = this.getCached<StockDealsSnapshot>(cacheKey, forceRefresh);
    if (cached) return cached;

    return this.singleFlight.run(cacheKey, async () => {
      // Optional private cloud acceleration gateway (A-share 6-digit codes)
      if (!isGlobalStockId(code) && /^\d{6}$/.test(code) && this.cloud?.isActive()) {
        const cloudRes = await this.cloud.fetchDataset<StockDealsSnapshot>(
          `/api/v1/stocks/${code}/deals?count=${safeCount}`,
          5500,
        );
        if (cloudRes && cloudRes.data.items.length > 0) {
          return this.putCache(cacheKey, cloudRes.data, cloudRes.meta.source, 6_000);
        }
      }

      let primaryError = '';
      try {
        const secId = toEastMoneySecId(code);
        const url =
          'https://push2.eastmoney.com/api/qt/stock/details/get' +
          `?fields1=f1,f2,f3,f4&fields2=f51,f52,f53,f54,f55&pos=${pos}&secid=${encodeURIComponent(secId)}`;
        const doc = await this.getEastMoneyJson<Record<string, unknown>>(url, 6500);
        const data = doc.data as Record<string, unknown> | undefined;
        const details = Array.isArray(data?.details) ? (data!.details as unknown[]) : [];
        const preClose = num(data?.prePrice);
        const snapshot = parseStockDeals(code, details, preClose, isGlobalStockId(code));
        if (snapshot.items.length > 0 || isGlobalStockId(code)) {
          return this.putCache(cacheKey, snapshot, 'eastmoney.deals', 8_000);
        }
        primaryError = '东财暂未返回逐笔明细';
      } catch (err) {
        primaryError = err instanceof Error ? err.message : String(err);
      }

      // Tier-2 Fallback: Tencent stock.gtimg.cn tick deals (resilient on Android mobile networks)
      if (!isGlobalStockId(code) && /^\d{6}$/.test(code)) {
        try {
          const sym = toTencentSymbol(code);
          const raw = await this.http.getText(
            `https://stock.gtimg.cn/data/index.php?appn=detail&action=data&c=${sym}&p=0`,
            { referer: 'https://gu.qq.com/', encoding: 'gbk', timeoutMs: 6500 },
          );
          const fallbackSnap = parseTencentStockDeals(code, raw, safeCount);
          if (fallbackSnap.items.length > 0) {
            return this.putCache(cacheKey, fallbackSnap, 'tencent.deals', 8_000);
          }
        } catch (err) {
          if (!primaryError) {
            primaryError = err instanceof Error ? err.message : String(err);
          }
        }
      }

      const stale = this.getStale<StockDealsSnapshot>(cacheKey, primaryError || '逐笔成交加载失败');
      if (stale) return stale;
      return {
        data: { code, preClose: 0, items: [], buyAmount: 0, sellAmount: 0, largeOrderCount: 0 },
        meta: {
          freshness: 'empty',
          source: 'none',
          observedAt: new Date().toISOString(),
          error: primaryError || '暂无逐笔成交数据',
        },
      };
    });
  }

  // 2. Intraday Minute & Multi-Day Main-Force Capital Flow (主力/超大单/大单/中单/小单)
  async getStockCapitalFlow(
    code: string,
    forceRefresh = false,
  ): Promise<DatasetResult<StockCapitalFlowSnapshot>> {
    if (isMutualFundId(code) || isIndexId(code) || isGlobalStockId(code)) {
      return {
        data: { code, name: code, intraday: [], daily: [], latest: null },
        meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString() },
      };
    }

    const cacheKey = `fflow:${code}`;
    const cached = this.getCached<StockCapitalFlowSnapshot>(cacheKey, forceRefresh);
    if (cached) return cached;

    return this.singleFlight.run(cacheKey, async () => {
      // Optional private cloud acceleration gateway (returns live intraday + up to 30 days MySQL history)
      if (/^\d{6}$/.test(code) && this.cloud?.isActive()) {
        const cloudRes = await this.cloud.fetchDataset<StockCapitalFlowSnapshot>(
          `/api/v1/stocks/${code}/capital-flow?days=30`,
          6000,
        );
        if (cloudRes && (cloudRes.data.intraday.length > 0 || cloudRes.data.daily.length > 0)) {
          return this.putCache(cacheKey, cloudRes.data, cloudRes.meta.source, 15_000);
        }
      }

      try {
        const secId = toEastMoneySecId(code);
        const minUrl =
          'https://push2.eastmoney.com/api/qt/stock/fflow/kline/get' +
          '?lmt=0&klt=1&fields1=f1,f2,f3,f7' +
          `&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64,f65&secid=${encodeURIComponent(secId)}`;
        const dayUrl =
          'https://push2his.eastmoney.com/api/qt/stock/fflow/daykline/get' +
          '?lmt=5&klt=101&fields1=f1,f2,f3,f7' +
          `&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64,f65&secid=${encodeURIComponent(secId)}`;

        const [minDoc, dayDoc] = await Promise.all([
          this.getEastMoneyJson<Record<string, unknown>>(minUrl, 7000).catch(() => null),
          this.getEastMoneyJson<Record<string, unknown>>(dayUrl, 7000).catch(() => null),
        ]);

        const prevSnap = (this.memCache.get(cacheKey) as CacheEntry<StockCapitalFlowSnapshot> | undefined)?.data;
        const minData = (minDoc?.data ?? {}) as Record<string, unknown>;
        const dayData = (dayDoc?.data ?? {}) as Record<string, unknown>;
        const rawIntraday = parseIntradayCapitalFlow(
          Array.isArray(minData.klines) ? (minData.klines as unknown[]) : [],
        );
        const rawDaily = parseDailyCapitalFlow(
          Array.isArray(dayData.klines) ? (dayData.klines as unknown[]) : [],
        );
        // Preserve previous valid intraday/daily slice when only one of the two endpoints drops
        const intraday = rawIntraday.length > 0 ? rawIntraday : (prevSnap?.intraday ?? []);
        const daily = rawDaily.length > 0 ? rawDaily : (prevSnap?.daily ?? []);
        const name = str(minData.name) || str(dayData.name) || prevSnap?.name || code;
        const latest = intraday.length > 0 ? intraday[intraday.length - 1] : null;
        if (intraday.length === 0 && daily.length === 0) {
          throw new Error('暂无主力资金流向数据');
        }
        return this.putCache(
          cacheKey,
          { code, name, intraday, daily, latest },
          'eastmoney.fflow',
          15_000,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const stale = this.getStale<StockCapitalFlowSnapshot>(cacheKey, msg);
        if (stale) return stale;
        return {
          data: { code, name: code, intraday: [], daily: [], latest: null },
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  // 3. Multi-Dimensional Stock Screener (Inspired by myhhub/stock 综合选股)
  async screenStocks(
    criteria: StockScreenerCriteria,
    forceRefresh = false,
  ): Promise<DatasetResult<StockScreenerPage>> {
    const sortBy: ScreenerSortField =
      criteria.sortBy && VALID_SORT_FIELDS.has(criteria.sortBy) ? criteria.sortBy : 'NET_INFLOW';
    const sr = criteria.sortOrder === 'asc' ? 1 : -1;
    const page = Math.max(1, Math.floor(criteria.page ?? 1));
    const pageSize = Math.max(10, Math.min(50, Math.floor(criteria.pageSize ?? 20)));
    const filter = buildXuanguFilter(criteria);
    const cacheKey = `screener:${filter}:${sortBy}:${sr}:${page}:${pageSize}`;

    const cached = this.getCached<StockScreenerPage>(cacheKey, forceRefresh);
    if (cached) return cached;

    return this.singleFlight.run(cacheKey, async () => {
      const started = Date.now();
      // Optional private cloud MySQL screener when market/indexScope are broad ('all')
      if (
        this.cloud?.isActive() &&
        (!criteria.market || criteria.market === 'all') &&
        (!criteria.indexScope || criteria.indexScope === 'all')
      ) {
        const sp = new URLSearchParams({
          sortBy,
          sortOrder: criteria.sortOrder ?? 'desc',
          page: String(page),
          pageSize: String(pageSize),
        });
        const optNum: Array<[string, number | null | undefined]> = [
          ['changeMin', criteria.changeMin],
          ['changeMax', criteria.changeMax],
          ['turnoverMin', criteria.turnoverMin],
          ['turnoverMax', criteria.turnoverMax],
          ['volumeRatioMin', criteria.volumeRatioMin],
          ['peMin', criteria.peMin],
          ['peMax', criteria.peMax],
          ['pbMin', criteria.pbMin],
          ['pbMax', criteria.pbMax],
          ['dividendMin', criteria.dividendMin],
          ['roeMin', criteria.roeMin],
          ['profitGrowthMin', criteria.profitGrowthMin],
          ['revenueGrowthMin', criteria.revenueGrowthMin],
          ['marketCapMinYi', criteria.marketCapMinYi],
          ['marketCapMaxYi', criteria.marketCapMaxYi],
          ['netInflowMinWan', criteria.netInflowMinWan],
        ];
        for (const [k, v] of optNum) {
          if (typeof v === 'number' && Number.isFinite(v)) sp.set(k, String(v));
        }
        if (criteria.industry) sp.set('industry', criteria.industry);
        if (criteria.concept) sp.set('concept', criteria.concept);
        const cloudRes = await this.cloud.fetchDataset<StockScreenerPage>(
          `/api/v1/screener?${sp.toString()}`,
          6000,
        );
        if (cloudRes && cloudRes.data.tradeDate) {
          return this.putCache(cacheKey, cloudRes.data, cloudRes.meta.source, 20_000);
        }
      }

      try {
        const url =
          'https://data.eastmoney.com/dataapi/xuangu/list' +
          `?st=${encodeURIComponent(sortBy)}&sr=${sr}&ps=${pageSize}&p=${page}` +
          `&sty=${encodeURIComponent(XUANGU_FIELDS)}` +
          `&filter=${encodeURIComponent(filter)}&source=SELECT_SECURITIES&client=WEB`;

        const doc = await this.http.getJson<Record<string, unknown>>(url, {
          referer: 'https://data.eastmoney.com/',
          timeoutMs: 9000,
        });
        const result = doc.result as Record<string, unknown> | undefined;
        const rawRows = Array.isArray(result?.data)
          ? (result!.data as Record<string, unknown>[])
          : [];
        const total = Math.max(rawRows.length, num(result?.count, rawRows.length));
        const items = parseXuanguItems(rawRows);
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const tradeDate = items[0]?.tradeDate ?? null;

        this.logger.info(
          'screener.query',
          `Matched ${total} stocks (page ${page}/${totalPages})`,
          Date.now() - started,
        );
        return this.putCache<StockScreenerPage>(
          cacheKey,
          { total, page, pageSize, totalPages, items, tradeDate },
          'eastmoney.xuangu',
          20_000,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const stale = this.getStale<StockScreenerPage>(cacheKey, msg);
        if (stale) return stale;
        return {
          data: { total: 0, page, pageSize, totalPages: 1, items: [], tradeDate: null },
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  // 4. Daily Market Data Center (Inspired by myhhub/stock 股票每日数据)
  async getDailyMarketData(params: {
    tab: DailyDataTab;
    sortBy?: string;
    sortOrder?: 'desc' | 'asc';
    page?: number;
    pageSize?: number;
    forceRefresh?: boolean;
  }): Promise<DatasetResult<DailyDataPayload>> {
    const tab = params.tab;
    const page = Math.max(1, Math.floor(params.page ?? 1));
    const pageSize = Math.max(10, Math.min(50, Math.floor(params.pageSize ?? 25)));
    const force = Boolean(params.forceRefresh);

    if (tab === 'stocks' || tab === 'capital-flow') {
      const defaultSort: ScreenerSortField =
        tab === 'capital-flow' ? 'NET_INFLOW' : 'CHANGE_RATE';
      const sortBy =
        params.sortBy && VALID_SORT_FIELDS.has(params.sortBy as ScreenerSortField)
          ? (params.sortBy as ScreenerSortField)
          : defaultSort;
      const res = await this.screenStocks(
        { sortBy, sortOrder: params.sortOrder ?? 'desc', page, pageSize },
        force,
      );
      return {
        data: { tab, page: res.data },
        meta: res.meta,
      };
    }

    if (tab === 'zt-pool') {
      return this.fetchDailyZtPool(force);
    }
    if (tab === 'lhb') {
      return this.fetchDailyLhb(page, pageSize, force);
    }
    if (tab === 'block-trade') {
      return this.fetchDailyBlockTrades(page, pageSize, force);
    }
    if (tab === 'dividend') {
      return this.fetchDailyDividends(page, pageSize, force);
    }
    return this.fetchDailyEtfs(params.sortBy ?? 'amount', params.sortOrder ?? 'desc', page, pageSize, force);
  }

  private async fetchDailyZtPool(forceRefresh: boolean): Promise<DatasetResult<DailyDataPayload>> {
    const cacheKey = 'daily:zt-pool';
    const cached = this.getCached<DailyDataPayload>(cacheKey, forceRefresh);
    if (cached) return cached;

    return this.singleFlight.run(cacheKey, async () => {
      if (this.cloud?.isActive()) {
        const cloudRes = await this.cloud.fetchDataset<DailyDataPayload>('/api/v1/daily/zt-pool', 5500);
        if (cloudRes && cloudRes.data.tab === 'zt-pool' && cloudRes.data.items.length > 0) {
          return this.putCache(cacheKey, cloudRes.data, cloudRes.meta.source, 30_000);
        }
      }
      try {
        const nowBj = Date.now() + 8 * 3600_000;
        for (let offset = 0; offset < 7; offset++) {
          const dt = new Date(nowBj - offset * 86_400_000);
          const ymd =
            `${dt.getUTCFullYear()}` +
            `${String(dt.getUTCMonth() + 1).padStart(2, '0')}` +
            `${String(dt.getUTCDate()).padStart(2, '0')}`;
          const url =
            'https://push2ex.eastmoney.com/getTopicZTPool' +
            `?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=80&sort=lbc:desc&date=${ymd}`;
          const doc = await this.http
            .getJson<Record<string, unknown>>(url, {
              referer: 'https://quote.eastmoney.com/',
              timeoutMs: 7000,
            })
            .catch(() => null);
          const data = doc?.data as Record<string, unknown> | undefined;
          const pool = Array.isArray(data?.pool) ? (data!.pool as Record<string, unknown>[]) : [];
          if (pool.length > 0) {
            const items = parseZtPoolItems(pool);
            const tradeDate = formatDateOnly(data?.qdate ?? ymd);
            return this.putCache<DailyDataPayload>(
              cacheKey,
              { tab: 'zt-pool', tradeDate, total: num(data?.tc, items.length), items },
              'eastmoney.ztpool',
              30_000,
            );
          }
        }
        throw new Error('近期暂无涨停池数据');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const stale = this.getStale<DailyDataPayload>(cacheKey, msg);
        if (stale) return stale;
        return {
          data: { tab: 'zt-pool', tradeDate: '--', total: 0, items: [] },
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  private async fetchDailyLhb(
    page: number,
    pageSize: number,
    forceRefresh: boolean,
  ): Promise<DatasetResult<DailyDataPayload>> {
    const cacheKey = `daily:lhb:${page}:${pageSize}`;
    const cached = this.getCached<DailyDataPayload>(cacheKey, forceRefresh);
    if (cached) return cached;

    return this.singleFlight.run(cacheKey, async () => {
      if (this.cloud?.isActive()) {
        const cloudRes = await this.cloud.fetchDataset<DailyDataPayload>(
          `/api/v1/daily/lhb?page=${page}&pageSize=${pageSize}`,
          5500,
        );
        if (cloudRes && cloudRes.data.tab === 'lhb' && cloudRes.data.items.length > 0) {
          return this.putCache(cacheKey, cloudRes.data, cloudRes.meta.source, 60_000);
        }
      }
      try {
        const url =
          'https://datacenter-web.eastmoney.com/api/data/v1/get' +
          `?sortColumns=TRADE_DATE,BILLBOARD_NET_AMT&sortTypes=-1,-1&pageSize=${pageSize}&pageNumber=${page}` +
          '&reportName=RPT_DAILYBILLBOARD_DETAILSNEW&columns=ALL&source=WEB&client=WEB';
        const doc = await this.http.getJson<Record<string, unknown>>(url, {
          referer: 'https://data.eastmoney.com/',
          timeoutMs: 8500,
        });
        const result = doc.result as Record<string, unknown> | undefined;
        const rows = Array.isArray(result?.data) ? (result!.data as Record<string, unknown>[]) : [];
        const items = parseLhbItems(rows);
        const total = Math.max(items.length, num(result?.count, items.length));
        return this.putCache<DailyDataPayload>(
          cacheKey,
          { tab: 'lhb', total, page, pageSize, items },
          'eastmoney.lhb',
          60_000,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const stale = this.getStale<DailyDataPayload>(cacheKey, msg);
        if (stale) return stale;
        return {
          data: { tab: 'lhb', total: 0, page, pageSize, items: [] },
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  private async fetchDailyBlockTrades(
    page: number,
    pageSize: number,
    forceRefresh: boolean,
  ): Promise<DatasetResult<DailyDataPayload>> {
    const cacheKey = `daily:dzjy:${page}:${pageSize}`;
    const cached = this.getCached<DailyDataPayload>(cacheKey, forceRefresh);
    if (cached) return cached;

    return this.singleFlight.run(cacheKey, async () => {
      if (this.cloud?.isActive()) {
        const cloudRes = await this.cloud.fetchDataset<DailyDataPayload>(
          `/api/v1/daily/block-trade?page=${page}&pageSize=${pageSize}`,
          5500,
        );
        if (cloudRes && cloudRes.data.tab === 'block-trade' && cloudRes.data.items.length > 0) {
          return this.putCache(cacheKey, cloudRes.data, cloudRes.meta.source, 60_000);
        }
      }
      try {
        const url =
          'https://datacenter-web.eastmoney.com/api/data/v1/get' +
          `?sortColumns=TRADE_DATE,DEAL_AMT&sortTypes=-1,-1&pageSize=${pageSize}&pageNumber=${page}` +
          '&reportName=RPT_DATA_BLOCKTRADE&columns=ALL&source=WEB&client=WEB';
        const doc = await this.http.getJson<Record<string, unknown>>(url, {
          referer: 'https://data.eastmoney.com/',
          timeoutMs: 8500,
        });
        const result = doc.result as Record<string, unknown> | undefined;
        const rows = Array.isArray(result?.data) ? (result!.data as Record<string, unknown>[]) : [];
        const items = parseBlockTradeItems(rows);
        const total = Math.max(items.length, num(result?.count, items.length));
        return this.putCache<DailyDataPayload>(
          cacheKey,
          { tab: 'block-trade', total, page, pageSize, items },
          'eastmoney.dzjy',
          60_000,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const stale = this.getStale<DailyDataPayload>(cacheKey, msg);
        if (stale) return stale;
        return {
          data: { tab: 'block-trade', total: 0, page, pageSize, items: [] },
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  private async fetchDailyDividends(
    page: number,
    pageSize: number,
    forceRefresh: boolean,
  ): Promise<DatasetResult<DailyDataPayload>> {
    const cacheKey = `daily:fhps:${page}:${pageSize}`;
    const cached = this.getCached<DailyDataPayload>(cacheKey, forceRefresh);
    if (cached) return cached;

    return this.singleFlight.run(cacheKey, async () => {
      try {
        const url =
          'https://datacenter-web.eastmoney.com/api/data/v1/get' +
          `?sortColumns=PLAN_NOTICE_DATE&sortTypes=-1&pageSize=${pageSize}&pageNumber=${page}` +
          '&reportName=RPT_SHAREBONUS_DET&columns=ALL&source=WEB&client=WEB';
        const doc = await this.http.getJson<Record<string, unknown>>(url, {
          referer: 'https://data.eastmoney.com/',
          timeoutMs: 8500,
        });
        const result = doc.result as Record<string, unknown> | undefined;
        const rows = Array.isArray(result?.data) ? (result!.data as Record<string, unknown>[]) : [];
        const items = parseDividendItems(rows);
        const total = Math.max(items.length, num(result?.count, items.length));
        return this.putCache<DailyDataPayload>(
          cacheKey,
          { tab: 'dividend', total, page, pageSize, items },
          'eastmoney.fhps',
          90_000,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const stale = this.getStale<DailyDataPayload>(cacheKey, msg);
        if (stale) return stale;
        return {
          data: { tab: 'dividend', total: 0, page, pageSize, items: [] },
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  private async fetchDailyEtfs(
    sortBy: string,
    sortOrder: 'desc' | 'asc',
    page: number,
    pageSize: number,
    forceRefresh: boolean,
  ): Promise<DatasetResult<DailyDataPayload>> {
    const sinaSort = ['amount', 'changepercent', 'volume', 'trade'].includes(sortBy)
      ? sortBy
      : 'amount';
    const asc = sortOrder === 'asc' ? 1 : 0;
    const cacheKey = `daily:etf:${sinaSort}:${asc}:${page}:${pageSize}`;
    const cached = this.getCached<DailyDataPayload>(cacheKey, forceRefresh);
    if (cached) return cached;

    return this.singleFlight.run(cacheKey, async () => {
      try {
        const url =
          'https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/' +
          `Market_Center.getHQNodeDataSimple?page=${page}&num=${pageSize}&sort=${sinaSort}&asc=${asc}&node=etf_hq_fund`;
        const rows = await this.http.getJson<Record<string, unknown>[]>(url, {
          referer: 'https://vip.stock.finance.sina.com.cn/',
          timeoutMs: 8500,
        });
        const items = parseSinaEtfItems(Array.isArray(rows) ? rows : []);
        // Sina ETF node holds ~1000 listed A-share ETFs; provide accurate pagination ceiling
        const total = items.length < pageSize ? (page - 1) * pageSize + items.length : Math.max(800, page * pageSize + pageSize);
        return this.putCache<DailyDataPayload>(
          cacheKey,
          { tab: 'etf', total, page, pageSize, items },
          'sina.etf',
          20_000,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const stale = this.getStale<DailyDataPayload>(cacheKey, msg);
        if (stale) return stale;
        return {
          data: { tab: 'etf', total: 0, page, pageSize, items: [] },
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }
}
