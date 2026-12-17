import {
  ActiveHotMoneyPage,
  ActiveHotMoneySeat,
  DatasetResult,
  InstitutionTradeItem,
  InstitutionTradePage,
  SeatCategory,
  SeatReturnCycle,
  SeatReturnRankingItem,
  SeatReturnRankingPage,
  SeatTradeHistoryBundle,
  SeatTradeRecord,
  StockLhbDaySnapshot,
  StockLhbHistoryBundle,
  StockLhbSeatEntry,
} from '../shared/types';
import {
  classifyTradingSeat,
  parseBoughtStocksList,
} from '../shared/domain/hotMoneySeats';
import { toTencentSymbol } from '../shared/domain/assetIdentifier';
import type { CloudGatewayClient } from '../shared/domain/cloudGateway';
import { buildEastMoneyHostVariants, HttpClient } from './httpClient';
import type { DiagnosticLogger } from './logger';
import { SingleFlight } from './singleFlight';

interface CacheEntry<T> {
  data: T;
  observedAt: string;
  source: string;
  expiresAt: number;
}

function num(val: unknown, fallback = 0): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(/,/g, '');
    if (!cleaned || cleaned === '-') return fallback;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function nullableNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '' || val === '-') return null;
  const parsed = num(val, NaN);
  return Number.isFinite(parsed) ? parsed : null;
}

function str(val: unknown): string {
  return val === null || val === undefined ? '' : String(val).trim();
}

function dateOnly(val: unknown): string {
  const s = str(val);
  return s.length >= 10 ? s.slice(0, 10) : s;
}

function escapeEmFilterValue(val: string): string {
  return val.replace(/["\\]/g, '').trim();
}

function ashareSecId(code: string): string {
  if (code.startsWith('6') || code.startsWith('5')) return `1.${code}`;
  return `0.${code}`;
}

/**
 * Pure-local, zero-Node-dependency Smart Money (Hot-Money & Institution LHB Seat Tracking) service.
 * Runs identically inside Electron Main Process and Android Capacitor WebView.
 */
export class SmartMoneyService {
  private readonly singleFlight = new SingleFlight();
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly stockNameCache = new Map<string, string>();

  constructor(
    private readonly http: HttpClient,
    private readonly logger: DiagnosticLogger,
    private readonly cloud?: CloudGatewayClient,
  ) {}

  private readCache<T>(key: string, forceRefresh: boolean): DatasetResult<T> | null {
    if (forceRefresh) return null;
    const entry = this.cache.get(key) as CacheEntry<T> | undefined;
    if (!entry) return null;
    if (Date.now() < entry.expiresAt) {
      return {
        data: entry.data,
        meta: { freshness: 'cached', source: entry.source, observedAt: entry.observedAt },
      };
    }
    return null;
  }

  private readStale<T>(key: string, errMsg: string): DatasetResult<T> | null {
    const entry = this.cache.get(key) as CacheEntry<T> | undefined;
    if (!entry) return null;
    return {
      data: entry.data,
      meta: {
        freshness: 'stale',
        source: entry.source,
        observedAt: entry.observedAt,
        error: errMsg,
      },
    };
  }

  private writeCache<T>(key: string, data: T, source: string, ttlMs: number): DatasetResult<T> {
    const observedAt = new Date().toISOString();
    this.cache.set(key, { data, observedAt, source, expiresAt: Date.now() + ttlMs });
    return {
      data,
      meta: { freshness: 'live', source, observedAt },
    };
  }

  private async fetchDataCenter(
    reportName: string,
    params: Record<string, string | number>,
  ): Promise<{ count: number; rows: Record<string, unknown>[] }> {
    const search = new URLSearchParams({
      reportName,
      columns: 'ALL',
      source: 'WEB',
      client: 'WEB',
    });
    for (const [k, v] of Object.entries(params)) {
      if (v !== '' && v !== undefined && v !== null) search.set(k, String(v));
    }
    const url = `https://datacenter-web.eastmoney.com/api/data/v1/get?${search.toString()}`;
    const doc = await this.http.getJson<Record<string, unknown>>(url, {
      referer: 'https://data.eastmoney.com/',
      timeoutMs: 11_000,
    });
    const result = doc.result as Record<string, unknown> | null | undefined;
    if (!result || !Array.isArray(result.data)) {
      return { count: 0, rows: [] };
    }
    return {
      count: num(result.count, result.data.length),
      rows: result.data as Record<string, unknown>[],
    };
  }

  /**
   * Multi-source batch resolver for A-share stock names (Tencent qt -> EastMoney ulist -> Sina hq)
   * so seat trail records and high-frequency chips always show real Chinese names instead of raw codes.
   */
  private async resolveStockNames(codes: string[]): Promise<Map<string, string>> {
    const unique = Array.from(new Set(codes.filter((c) => /^\d{6}$/.test(c)))).slice(0, 80);
    const map = new Map<string, string>();
    const missing: string[] = [];
    for (const c of unique) {
      const hit = this.stockNameCache.get(c);
      if (hit) map.set(c, hit);
      else missing.push(c);
    }
    if (missing.length === 0) return map;

    // Tier 1: Tencent qt.gtimg.cn batch (fast, supports sh/sz/bj, no rate-limit issues)
    for (let i = 0; i < missing.length; i += 40) {
      const batch = missing.slice(i, i + 40);
      try {
        const syms = batch.map((c) => toTencentSymbol(c)).join(',');
        const raw = await this.http.getText(`https://qt.gtimg.cn/q=${syms}`, {
          encoding: 'gbk',
          referer: 'https://gu.qq.com/',
          timeoutMs: 5500,
        });
        for (const line of raw.split(';')) {
          const match = line.match(/v_[a-z]+(\d{6})="([^"]+)"/i);
          if (!match) continue;
          const code = match[1];
          const fields = match[2].split('~');
          const name = (fields[1] ?? '').trim();
          if (code && name && name !== code) {
            map.set(code, name);
            this.stockNameCache.set(code, name);
          }
        }
      } catch {
        // Fall through to Tier 2
      }
    }

    // Tier 2: EastMoney ulist.np with sharded host variants
    let stillMissing = missing.filter((c) => !map.has(c));
    if (stillMissing.length > 0) {
      const secids = stillMissing.map(ashareSecId).join(',');
      const baseUrl = `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=${secids}&fields=f12,f14`;
      for (const candidate of buildEastMoneyHostVariants(baseUrl)) {
        try {
          const doc = await this.http.getJson<Record<string, unknown>>(candidate, {
            referer: 'https://quote.eastmoney.com/',
            timeoutMs: 5500,
          });
          const diff = (doc.data as Record<string, unknown> | undefined)?.diff;
          const rows = Array.isArray(diff) ? diff : diff && typeof diff === 'object' ? Object.values(diff) : [];
          for (const row of rows as Record<string, unknown>[]) {
            const c = str(row.f12);
            const n = str(row.f14);
            if (c && n && n !== c) {
              map.set(c, n);
              this.stockNameCache.set(c, n);
            }
          }
          break;
        } catch {
          // Try next host variant
        }
      }
    }

    // Tier 3: Sina hq.sinajs.cn fallback
    stillMissing = missing.filter((c) => !map.has(c));
    if (stillMissing.length > 0) {
      try {
        const syms = stillMissing.map((c) => toTencentSymbol(c)).join(',');
        const raw = await this.http.getText(`https://hq.sinajs.cn/list=${syms}`, {
          encoding: 'gbk',
          referer: 'https://finance.sina.com.cn/',
          timeoutMs: 5500,
        });
        for (const line of raw.split('\n')) {
          const match = line.match(/hq_str_[a-z]+(\d{6})="([^"]+)"/i);
          if (!match) continue;
          const code = match[1];
          const name = (match[2].split(',')[0] ?? '').trim();
          if (code && name && name !== code) {
            map.set(code, name);
            this.stockNameCache.set(code, name);
          }
        }
      } catch {
        // Best effort exhausted
      }
    }

    return map;
  }

  // =========================================================================
  // 1. Daily Active Hot-Money Seats (RPT_OPERATEDEPT_ACTIVE)
  // =========================================================================

  async getActiveHotMoneySeats(params?: {
    category?: SeatCategory | 'all';
    keyword?: string;
    page?: number;
    pageSize?: number;
    forceRefresh?: boolean;
  }): Promise<DatasetResult<ActiveHotMoneyPage>> {
    const category = params?.category ?? 'all';
    const keyword = (params?.keyword ?? '').trim();
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(80, Math.max(10, params?.pageSize ?? 30));
    const force = Boolean(params?.forceRefresh);
    const rawCacheKey = 'smartmoney:active-raw';

    if (!force && this.cloud?.isActive()) {
      const sp = new URLSearchParams({
        category,
        keyword,
        page: String(page),
        pageSize: String(pageSize),
      });
      const cloudRes = await this.cloud.fetchDataset<ActiveHotMoneyPage>(
        `/api/v1/smart-money/active-seats?${sp.toString()}`,
        5500,
      );
      if (cloudRes && cloudRes.data.items.length > 0) {
        return cloudRes;
      }
    }

    const cachedRaw = this.readCache<{ tradeDate: string | null; items: ActiveHotMoneySeat[] }>(
      rawCacheKey,
      force,
    );

    let allItems: ActiveHotMoneySeat[];
    let tradeDate: string | null;
    let meta: DatasetResult<ActiveHotMoneyPage>['meta'];

    if (cachedRaw) {
      allItems = cachedRaw.data.items;
      tradeDate = cachedRaw.data.tradeDate;
      meta = cachedRaw.meta;
    } else {
      const fetched = await this.singleFlight.run(rawCacheKey, async () => {
        const started = Date.now();
        try {
          const { rows } = await this.fetchDataCenter('RPT_OPERATEDEPT_ACTIVE', {
            sortColumns: 'ONLIST_DATE,TOTAL_NETAMT',
            sortTypes: '-1,-1',
            pageNumber: 1,
            pageSize: 100,
          });
          if (rows.length === 0) {
            throw new Error('龙虎榜活跃席位接口暂未返回数据');
          }
          const latestDate = dateOnly(rows[0].ONLIST_DATE);
          const sameDayRows = rows.filter((r) => dateOnly(r.ONLIST_DATE) === latestDate);
          const mapped: ActiveHotMoneySeat[] = sameDayRows.map((r) => {
            const deptName = str(r.OPERATEDEPT_NAME) || str(r.ORG_NAME_ABBR);
            const boughtStocks = parseBoughtStocksList(str(r.BUY_STOCK), str(r.SECURITY_NAME_ABBR));
            for (const s of boughtStocks) {
              if (s.code && s.name && s.name !== s.code) {
                this.stockNameCache.set(s.code, s.name);
              }
            }
            return {
              deptCode: str(r.OPERATEDEPT_CODE),
              deptName,
              tradeDate: latestDate,
              buyCount: num(r.BUYER_APPEAR_NUM),
              sellCount: num(r.SELLER_APPEAR_NUM),
              buyAmount: num(r.TOTAL_BUYAMT),
              sellAmount: num(r.TOTAL_SELLAMT),
              netAmount: num(r.TOTAL_NETAMT),
              boughtStocks,
              tag: classifyTradingSeat(deptName),
            };
          });
          const unresolvedBought = mapped.flatMap((m) =>
            m.boughtStocks.filter((s) => !s.name || s.name === s.code).map((s) => s.code),
          );
          if (unresolvedBought.length > 0) {
            const resolved = await this.resolveStockNames(unresolvedBought);
            for (const m of mapped) {
              for (const s of m.boughtStocks) {
                if (!s.name || s.name === s.code) {
                  s.name = resolved.get(s.code) ?? s.code;
                }
              }
            }
          }
          this.logger.info(
            'smartMoney.active',
            `Loaded ${mapped.length} active seats for ${latestDate}`,
            Date.now() - started,
          );
          return this.writeCache(
            rawCacheKey,
            { tradeDate: latestDate, items: mapped },
            'eastmoney-lhb',
            120_000,
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.warn('smartMoney.active', `Failed to load active seats: ${msg}`);
          const stale = this.readStale<{ tradeDate: string | null; items: ActiveHotMoneySeat[] }>(
            rawCacheKey,
            msg,
          );
          if (stale) return stale;
          return {
            data: { tradeDate: null, items: [] },
            meta: {
              freshness: 'empty' as const,
              source: 'none',
              observedAt: new Date().toISOString(),
              error: msg,
            },
          };
        }
      });
      allItems = fetched.data.items;
      tradeDate = fetched.data.tradeDate;
      meta = fetched.meta;
    }

    const kwLower = keyword.toLowerCase();
    const filtered = allItems.filter((item) => {
      if (category !== 'all' && item.tag.category !== category) return false;
      if (!kwLower) return true;
      return (
        item.deptName.toLowerCase().includes(kwLower) ||
        item.tag.label.toLowerCase().includes(kwLower) ||
        item.boughtStocks.some(
          (s) => s.code.includes(kwLower) || s.name.toLowerCase().includes(kwLower),
        )
      );
    });

    const startIdx = (page - 1) * pageSize;
    return {
      data: {
        tradeDate,
        total: filtered.length,
        page,
        pageSize,
        items: filtered.slice(startIdx, startIdx + pageSize),
      },
      meta,
    };
  }

  // =========================================================================
  // 2. Seat Historical Win-Rate & Return Backtest (RPT_RATEDEPT_RETURNT_RANKING)
  // =========================================================================

  async getSeatReturnRankings(params?: {
    cycle?: SeatReturnCycle;
    onlyKnown?: boolean;
    page?: number;
    pageSize?: number;
    forceRefresh?: boolean;
  }): Promise<DatasetResult<SeatReturnRankingPage>> {
    const cycle: SeatReturnCycle = params?.cycle ?? '01';
    const onlyKnown = Boolean(params?.onlyKnown);
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(60, Math.max(10, params?.pageSize ?? 25));
    const force = Boolean(params?.forceRefresh);
    const cacheKey = `smartmoney:rankings:${cycle}:${onlyKnown ? 'known' : 'all'}:${page}:${pageSize}`;

    const cached = this.readCache<SeatReturnRankingPage>(cacheKey, force);
    if (cached) return cached;

    return this.singleFlight.run(cacheKey, async () => {
      const started = Date.now();
      try {
        const fetchSize = onlyKnown ? 180 : pageSize;
        const fetchPage = onlyKnown ? 1 : page;
        const { count, rows } = await this.fetchDataCenter('RPT_RATEDEPT_RETURNT_RANKING', {
          sortColumns: 'TOTAL_BUYER_SALESTIMES_3DAY,RISE_PROBABILITY_3DAY',
          sortTypes: '-1,-1',
          pageNumber: fetchPage,
          pageSize: fetchSize,
          filter: `(STATISTICSCYCLE="${cycle}")`,
        });

        const mapped: SeatReturnRankingItem[] = rows.map((r) => {
          const deptName = str(r.OPERATEDEPT_NAME);
          return {
            deptCode: str(r.OPERATEDEPT_CODE),
            deptName,
            cycle,
            appearTimes1d: num(r.TOTAL_BUYER_SALESTIMES_1DAY),
            appearTimes3d: num(r.TOTAL_BUYER_SALESTIMES_3DAY),
            avgGain1d: nullableNum(r.AVERAGE_INCREASE_1DAY),
            winRate1d: nullableNum(r.RISE_PROBABILITY_1DAY),
            avgGain3d: nullableNum(r.AVERAGE_INCREASE_3DAY),
            winRate3d: nullableNum(r.RISE_PROBABILITY_3DAY),
            avgGain5d: nullableNum(r.AVERAGE_INCREASE_5DAY),
            winRate5d: nullableNum(r.RISE_PROBABILITY_5DAY),
            avgGain10d: nullableNum(r.AVERAGE_INCREASE_10DAY),
            winRate10d: nullableNum(r.RISE_PROBABILITY_10DAY),
            tag: classifyTradingSeat(deptName),
          };
        });

        const finalItems = onlyKnown
          ? mapped
              .filter((x) => x.tag.isKnown)
              .slice((page - 1) * pageSize, page * pageSize)
          : mapped;
        const finalTotal = onlyKnown ? mapped.filter((x) => x.tag.isKnown).length : count;

        this.logger.info(
          'smartMoney.rankings',
          `Loaded ${finalItems.length} seat win-rate rows (cycle=${cycle})`,
          Date.now() - started,
        );
        return this.writeCache<SeatReturnRankingPage>(
          cacheKey,
          { cycle, total: finalTotal, page, pageSize, items: finalItems },
          'eastmoney-lhb',
          180_000,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const stale = this.readStale<SeatReturnRankingPage>(cacheKey, msg);
        if (stale) return stale;
        return {
          data: { cycle, total: 0, page, pageSize, items: [] },
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  // =========================================================================
  // 3. Single Seat Historical Trade Trajectory (BUY + SELL Details)
  // =========================================================================

  async getSeatTradeHistory(params: {
    deptCode: string;
    deptName: string;
    limit?: number;
    forceRefresh?: boolean;
  }): Promise<DatasetResult<SeatTradeHistoryBundle>> {
    const deptCode = escapeEmFilterValue(params.deptCode);
    const deptName = params.deptName.trim();
    const limit = Math.min(80, Math.max(10, params.limit ?? 40));
    const force = Boolean(params.forceRefresh);
    const cacheKey = `smartmoney:seat-history:${deptCode || deptName}:${limit}`;

    const cached = this.readCache<SeatTradeHistoryBundle>(cacheKey, force);
    if (cached) return cached;

    return this.singleFlight.run(cacheKey, async () => {
      const started = Date.now();
      const tag = classifyTradingSeat(deptName);
      if (deptCode && this.cloud?.isActive()) {
        const cloudRes = await this.cloud.fetchDataset<SeatTradeHistoryBundle>(
          `/api/v1/smart-money/seat-history?deptCode=${encodeURIComponent(deptCode)}&limit=${limit}`,
          5500,
        );
        if (cloudRes && cloudRes.data.records.length > 0) {
          return this.writeCache(cacheKey, cloudRes.data, cloudRes.meta.source, 180_000);
        }
      }
      try {
        const filter = deptCode
          ? `(OPERATEDEPT_CODE="${deptCode}")`
          : `(OPERATEDEPT_NAME="${escapeEmFilterValue(deptName)}")`;
        const [buyRes, sellRes] = await Promise.all([
          this.fetchDataCenter('RPT_BILLBOARD_DAILYDETAILSBUY', {
            sortColumns: 'TRADE_DATE,BUY',
            sortTypes: '-1,-1',
            pageNumber: 1,
            pageSize: limit,
            filter,
          }),
          this.fetchDataCenter('RPT_BILLBOARD_DAILYDETAILSSELL', {
            sortColumns: 'TRADE_DATE,SELL',
            sortTypes: '-1,-1',
            pageNumber: 1,
            pageSize: Math.min(30, limit),
            filter,
          }),
        ]);

        const mergedByKey = new Map<string, SeatTradeRecord>();
        const ingest = (rows: Record<string, unknown>[], side: 'buy' | 'sell') => {
          for (const r of rows) {
            const code = str(r.SECURITY_CODE);
            const tradeDate = dateOnly(r.TRADE_DATE);
            if (!code || !tradeDate) continue;
            const buyAmt = num(r.BUY);
            const sellAmt = num(r.SELL);
            const netAmt = r.NET !== null && r.NET !== undefined ? num(r.NET) : buyAmt - sellAmt;
            const dedupKey = `${tradeDate}:${code}:${str(r.TRADE_ID)}`;
            const existing = mergedByKey.get(dedupKey);
            if (existing) {
              existing.buyAmount = Math.max(existing.buyAmount, buyAmt);
              existing.sellAmount = Math.max(existing.sellAmount, sellAmt);
              existing.netAmount = existing.buyAmount - existing.sellAmount;
              continue;
            }
            const rowName = str(r.SECURITY_NAME_ABBR) || str(r.SECURITY_NAME);
            if (rowName && rowName !== code) {
              this.stockNameCache.set(code, rowName);
            }
            mergedByKey.set(dedupKey, {
              tradeDate,
              code,
              name: rowName || code,
              closePrice: num(r.CLOSE_PRICE),
              changePercent: num(r.CHANGE_RATE),
              buyAmount: buyAmt,
              sellAmount: sellAmt,
              netAmount: netAmt,
              explanation: str(r.EXPLANATION),
              riseProb3d: nullableNum(r.RISE_PROBABILITY_3DAY),
              side: netAmt >= 0 ? 'buy' : side,
            });
          }
        };

        ingest(buyRes.rows, 'buy');
        ingest(sellRes.rows, 'sell');

        const records = Array.from(mergedByKey.values())
          .sort((a, b) => b.tradeDate.localeCompare(a.tradeDate) || Math.abs(b.netAmount) - Math.abs(a.netAmount))
          .slice(0, limit);

        const nameMap = await this.resolveStockNames(records.map((r) => r.code));
        for (const rec of records) {
          rec.name = nameMap.get(rec.code) ?? rec.code;
        }

        let totalBuy = 0;
        let totalSell = 0;
        const stockAgg = new Map<string, { code: string; name: string; appearances: number; totalNet: number }>();
        for (const rec of records) {
          totalBuy += rec.buyAmount;
          totalSell += rec.sellAmount;
          const prev = stockAgg.get(rec.code) ?? {
            code: rec.code,
            name: rec.name,
            appearances: 0,
            totalNet: 0,
          };
          prev.appearances += 1;
          prev.totalNet += rec.netAmount;
          stockAgg.set(rec.code, prev);
        }

        const topStocks = Array.from(stockAgg.values())
          .sort((a, b) => b.appearances - a.appearances || b.totalNet - a.totalNet)
          .slice(0, 8);

        const bundle: SeatTradeHistoryBundle = {
          deptCode,
          deptName,
          tag,
          records,
          totalBuy,
          totalSell,
          totalNet: totalBuy - totalSell,
          topStocks,
        };
        this.logger.info(
          'smartMoney.seatHistory',
          `Loaded ${records.length} LHB trade records for seat ${deptCode}`,
          Date.now() - started,
        );
        return this.writeCache(cacheKey, bundle, 'eastmoney-lhb', 180_000);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const stale = this.readStale<SeatTradeHistoryBundle>(cacheKey, msg);
        if (stale) return stale;
        return {
          data: {
            deptCode,
            deptName,
            tag,
            records: [],
            totalBuy: 0,
            totalSell: 0,
            totalNet: 0,
            topStocks: [],
          },
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  // =========================================================================
  // 4. Daily Institution Seat Trades (RPT_ORGANIZATION_TRADE_DETAILS)
  // =========================================================================

  async getInstitutionTrades(params?: {
    page?: number;
    pageSize?: number;
    forceRefresh?: boolean;
  }): Promise<DatasetResult<InstitutionTradePage>> {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(60, Math.max(10, params?.pageSize ?? 25));
    const force = Boolean(params?.forceRefresh);
    const cacheKey = `smartmoney:institution:${page}:${pageSize}`;

    const cached = this.readCache<InstitutionTradePage>(cacheKey, force);
    if (cached) return cached;

    return this.singleFlight.run(cacheKey, async () => {
      const started = Date.now();
      if (this.cloud?.isActive()) {
        const cloudRes = await this.cloud.fetchDataset<InstitutionTradePage>(
          `/api/v1/smart-money/institution?page=${page}&pageSize=${pageSize}`,
          5500,
        );
        if (cloudRes && cloudRes.data.items.length > 0) {
          return this.writeCache(cacheKey, cloudRes.data, cloudRes.meta.source, 120_000);
        }
      }
      try {
        const { count, rows } = await this.fetchDataCenter('RPT_ORGANIZATION_TRADE_DETAILS', {
          sortColumns: 'TRADE_DATE,NET_BUY_AMT',
          sortTypes: '-1,-1',
          pageNumber: page,
          pageSize,
        });

        const items: InstitutionTradeItem[] = rows.map((r) => {
          const code = str(r.SECURITY_CODE);
          const name = str(r.SECURITY_NAME_ABBR) || code;
          if (code && name && name !== code) {
            this.stockNameCache.set(code, name);
          }
          return {
            tradeDate: dateOnly(r.TRADE_DATE),
            code,
            name,
            closePrice: num(r.CLOSE_PRICE),
            changePercent: num(r.CHANGE_RATE),
            buyTimes: num(r.BUY_TIMES),
            sellTimes: num(r.SELL_TIMES),
            buyAmount: num(r.BUY_AMT),
            sellAmount: num(r.SELL_AMT),
            netBuyAmount: num(r.NET_BUY_AMT),
            ratio: nullableNum(r.RATIO),
            turnoverRate: nullableNum(r.TURNOVERRATE),
            explanation: str(r.EXPLANATION),
            d1Return: nullableNum(r.D1_CLOSE_ADJCHRATE),
            d3Return: nullableNum(r.D3_CLOSE_ADJCHRATE),
            d5Return: nullableNum(r.D5_CLOSE_ADJCHRATE),
            d10Return: nullableNum(r.D10_CLOSE_ADJCHRATE),
          };
        });

        this.logger.info(
          'smartMoney.institution',
          `Loaded ${items.length} institution seat trades`,
          Date.now() - started,
        );
        return this.writeCache<InstitutionTradePage>(
          cacheKey,
          { total: count, page, pageSize, items },
          'eastmoney-lhb',
          120_000,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const stale = this.readStale<InstitutionTradePage>(cacheKey, msg);
        if (stale) return stale;
        return {
          data: { total: 0, page, pageSize, items: [] },
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  // =========================================================================
  // 5. Per-Stock Recent LHB Top-5 Buy/Sell Seats (BUY + SELL by SECURITY_CODE)
  // =========================================================================

  async getStockLhbSeats(
    rawCode: string,
    forceRefresh = false,
  ): Promise<DatasetResult<StockLhbHistoryBundle>> {
    const code = rawCode.trim();
    if (!/^\d{6}$/.test(code)) {
      return {
        data: { code, days: [] },
        meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString() },
      };
    }

    const cacheKey = `smartmoney:stock-lhb:${code}`;
    const cached = this.readCache<StockLhbHistoryBundle>(cacheKey, forceRefresh);
    if (cached) return cached;

    return this.singleFlight.run(cacheKey, async () => {
      const started = Date.now();
      if (this.cloud?.isActive()) {
        const cloudRes = await this.cloud.fetchDataset<StockLhbHistoryBundle>(
          `/api/v1/stocks/${code}/lhb?days=5`,
          5500,
        );
        if (cloudRes) {
          return this.writeCache(cacheKey, cloudRes.data, cloudRes.meta.source, 180_000);
        }
      }
      try {
        const filter = `(SECURITY_CODE="${code}")`;
        const [buyRes, sellRes] = await Promise.all([
          this.fetchDataCenter('RPT_BILLBOARD_DAILYDETAILSBUY', {
            sortColumns: 'TRADE_DATE,BUY',
            sortTypes: '-1,-1',
            pageNumber: 1,
            pageSize: 30,
            filter,
          }),
          this.fetchDataCenter('RPT_BILLBOARD_DAILYDETAILSSELL', {
            sortColumns: 'TRADE_DATE,SELL',
            sortTypes: '-1,-1',
            pageNumber: 1,
            pageSize: 30,
            filter,
          }),
        ]);

        const dayMap = new Map<string, StockLhbDaySnapshot>();
        const ensureDay = (r: Record<string, unknown>): StockLhbDaySnapshot | null => {
          const td = dateOnly(r.TRADE_DATE);
          if (!td) return null;
          let snap = dayMap.get(td);
          if (!snap) {
            snap = {
              tradeDate: td,
              explanation: str(r.EXPLANATION),
              closePrice: num(r.CLOSE_PRICE),
              changePercent: num(r.CHANGE_RATE),
              buySeats: [],
              sellSeats: [],
              netTotal: 0,
              hotMoneyCount: 0,
              institutionCount: 0,
            };
            dayMap.set(td, snap);
          }
          return snap;
        };

        const toEntry = (r: Record<string, unknown>): StockLhbSeatEntry => {
          const deptName = str(r.OPERATEDEPT_NAME);
          const buyAmt = num(r.BUY);
          const sellAmt = num(r.SELL);
          const netAmt = r.NET !== null && r.NET !== undefined ? num(r.NET) : buyAmt - sellAmt;
          const rawBuyRio = nullableNum(r.TOTAL_BUYRIO);
          const rawSellRio = nullableNum(r.TOTAL_SELLRIO);
          return {
            deptCode: str(r.OPERATEDEPT_CODE),
            deptName,
            buyAmount: buyAmt,
            sellAmount: sellAmt,
            netAmount: netAmt,
            buyRatio: rawBuyRio !== null ? rawBuyRio * 100 : null,
            sellRatio: rawSellRio !== null ? rawSellRio * 100 : null,
            riseProb3d: nullableNum(r.RISE_PROBABILITY_3DAY),
            tag: classifyTradingSeat(deptName),
          };
        };

        // Keep at most 3 most recent LHB dates (avoid duplicate TRADE_ID rows inflating buySeats > 5)
        const buyTradeIdByDate = new Map<string, string>();
        for (const r of buyRes.rows) {
          const td = dateOnly(r.TRADE_DATE);
          const tid = str(r.TRADE_ID);
          if (!td) continue;
          if (!buyTradeIdByDate.has(td)) buyTradeIdByDate.set(td, tid);
          if (buyTradeIdByDate.get(td) !== tid) continue;
          const snap = ensureDay(r);
          if (snap && snap.buySeats.length < 5) {
            snap.buySeats.push(toEntry(r));
          }
        }

        const sellTradeIdByDate = new Map<string, string>();
        for (const r of sellRes.rows) {
          const td = dateOnly(r.TRADE_DATE);
          const tid = str(r.TRADE_ID);
          if (!td) continue;
          const preferredTid = buyTradeIdByDate.get(td);
          if (preferredTid && tid !== preferredTid) continue;
          if (!sellTradeIdByDate.has(td)) sellTradeIdByDate.set(td, tid);
          if (sellTradeIdByDate.get(td) !== tid) continue;
          const snap = ensureDay(r);
          if (snap && snap.sellSeats.length < 5) {
            snap.sellSeats.push(toEntry(r));
          }
        }

        const days = Array.from(dayMap.values())
          .sort((a, b) => b.tradeDate.localeCompare(a.tradeDate))
          .slice(0, 4)
          .map((d) => {
            const buySum = d.buySeats.reduce((acc, s) => acc + s.buyAmount, 0);
            const sellSum = d.sellSeats.reduce((acc, s) => acc + s.sellAmount, 0);
            const allSeats = [...d.buySeats, ...d.sellSeats];
            return {
              ...d,
              netTotal: buySum - sellSum,
              hotMoneyCount: allSeats.filter((s) => s.tag.category === 'hot-money').length,
              institutionCount: allSeats.filter((s) => s.tag.category === 'institution').length,
            };
          });

        this.logger.info(
          'smartMoney.stockLhb',
          `Loaded ${days.length} LHB dates for ${code}`,
          Date.now() - started,
        );
        return this.writeCache<StockLhbHistoryBundle>(cacheKey, { code, days }, 'eastmoney-lhb', 180_000);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const stale = this.readStale<StockLhbHistoryBundle>(cacheKey, msg);
        if (stale) return stale;
        return {
          data: { code, days: [] },
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }
}
