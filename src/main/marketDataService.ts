import {
  AdjustMode,
  Candle,
  ChartPeriodKey,
  DatasetResult,
  FundConfirmedNavSnapshot,
  FundDetailBundle,
  FundEstimateSnapshot,
  FundNavPoint,
  FundProfile,
  GlobalHotMarket,
  IntradayPoint,
  IntradaySeries,
  MarketBreadthExchangeTotals,
  MarketBreadthSummary,
  MarketIndex,
  MarketNewsItem,
  SectorConstituentsPage,
  SectorPerformance,
  SectorStockItem,
  SectorStockSort,
  StockQuote,
  StockSuggestion,
} from '../shared/types';
import {
  CURATED_CHINA_ADR,
  CURATED_HK_LEADERS,
  CURATED_US_LEADERS,
  displayAssetCode,
  getAssetMarketMeta,
  GLOBAL_INDEX_CATALOG,
  isGlobalStockId,
  isIndexId,
  isMutualFundId,
  MAJOR_INDEX_SECIDS,
  makeGlobalStockId,
  makeIndexId,
  makeMutualFundId,
  normalizeAssetIdentifier,
  toEastMoneySecId,
  toTencentSymbol,
  tryGetIndexSecId,
} from '../shared/domain/assetIdentifier';
import {
  aggregateCandlesByPeriod,
  aggregateIntradayToMinuteCandles,
  parseSinaCnKline,
  parseSinaUsKline,
  parseTencentFqKline,
  parseTencentIntraday,
  parseTencentMkline,
  TENCENT_IFZQ_BACKUP_BASE,
  TENCENT_IFZQ_BASE,
  toSinaCnSymbol,
  toSinaUsSymbol,
  toTencentChartTarget,
} from '../shared/domain/chartFallbacks';
import { calculateBreadthFromExchangeTotals } from '../shared/domain/marketBreadth';
import { buildEastMoneyHostVariants, HttpClient } from './httpClient';
import type { DiagnosticLogger } from './logger';
import { SingleFlight } from './singleFlight';
import type { StorageService } from './storageService';

export const KLINE_PERIOD_MAP: Record<Exclude<ChartPeriodKey, 'intraday' | 'fiveDay'>, number> = {
  day: 101,
  week: 102,
  month: 103,
  quarter: 104,
  halfYear: 105,
  year: 106,
  min1: 1,
  min5: 5,
  min15: 15,
  min30: 30,
  min60: 60,
  min120: 120,
};

const ADJUST_MODE_MAP: Record<AdjustMode, number> = {
  none: 0,
  qfq: 1,
  hfq: 2,
};

interface RssFeedDef {
  url: string;
  source: string;
  isInternational: boolean;
  category: string;
  isFinancial: boolean;
}

const RSS_FEEDS: ReadonlyArray<RssFeedDef> = [
  {
    url: 'https://www.chinanews.com.cn/rss/finance.xml',
    source: '中新网·财经',
    isInternational: false,
    category: '财经',
    isFinancial: true,
  },
  {
    url: 'https://www.chinanews.com.cn/rss/scroll-news.xml',
    source: '中新网·滚动',
    isInternational: false,
    category: '综合',
    isFinancial: false,
  },
  {
    url: 'https://www.chinanews.com.cn/rss/china.xml',
    source: '中新网·国内',
    isInternational: false,
    category: '时政',
    isFinancial: false,
  },
  {
    url: 'https://www.chinanews.com.cn/rss/world.xml',
    source: '中新网·国际',
    isInternational: true,
    category: '国际',
    isFinancial: false,
  },
  {
    url: 'https://www.chinanews.com.cn/rss/importnews.xml',
    source: '中新网·要闻',
    isInternational: false,
    category: '时政',
    isFinancial: false,
  },
  {
    url: 'https://www.zaobao.com.sg/rss/realtime.xml',
    source: '联合早报·实时',
    isInternational: true,
    category: '国际',
    isFinancial: false,
  },
  {
    url: 'https://feeds.bbci.co.uk/zhongwen/simp/rss.xml',
    source: 'BBC中文',
    isInternational: true,
    category: '国际',
    isFinancial: false,
  },
];

function num(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || trimmed === '-') return fallback;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function nullableNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '' || value === '-') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function str(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function isInternationalStory(title: string, summary: string): boolean {
  const text = `${title} ${summary}`;
  const markers = [
    '美股',
    '纳斯达克',
    '标普',
    '道指',
    '美联储',
    '美国',
    '欧洲',
    '欧股',
    '港股',
    '日经',
    '日本',
    '韩国',
    '英国',
    '德国',
    '法国',
    '俄罗斯',
    '乌克兰',
    '中东',
    '国际',
    '全球',
    'IMF',
    'WTO',
    'Fed',
  ];
  return markers.some((m) => text.toLowerCase().includes(m.toLowerCase()));
}

export function parseTencentQuotes(text: string): Array<{ symbol: string; fields: string[] }> {
  const rows: Array<{ symbol: string; fields: string[] }> = [];
  for (const line of text.split(';')) {
    const marker = line.indexOf('="');
    const symStart = line.indexOf('v_');
    if (marker <= 2 || symStart < 0 || symStart + 2 >= marker) continue;
    const symbol = line.slice(symStart + 2, marker).trim();
    const payload = line.slice(marker + 2).trim().replace(/"$/, '');
    if (!payload) continue;
    rows.push({ symbol, fields: payload.split('~') });
  }
  return rows;
}

function unescapeUnicodeEscapes(input: string): string {
  return input.replace(/\\u([0-9a-fA-F]{4})/g, (_m, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
}

/**
 * Fallback multi-market search parser for Tencent smartbox (`smartbox.gtimg.cn/s3/?v=2&q=...&t=all`).
 * Format: `v_hint="sh~600519~\u8d35\u5dde\u8305\u53f0~gzmt~GP-A^us~nvda.oq~...~GP"`
 */
export function parseTencentSmartbox(raw: string): StockSuggestion[] {
  const match = raw.match(/v_hint="([^"]*)"/);
  if (!match || !match[1]) return [];
  const entries = match[1].split('^');
  const out: StockSuggestion[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    const parts = entry.split('~');
    if (parts.length < 5) continue;
    const mkt = parts[0].trim().toLowerCase();
    const rawCode = parts[1].trim();
    const name = unescapeUnicodeEscapes(parts[2].trim());
    const pinYin = parts[3].trim().toUpperCase();
    const kind = parts[4].trim().toUpperCase();
    if (!rawCode || !name) continue;

    let suggestion: StockSuggestion | null = null;
    if ((mkt === 'sh' || mkt === 'sz' || mkt === 'bj') && /^\d{6}$/.test(rawCode)) {
      if (kind === 'ZS') {
        const emMkt = mkt === 'sh' ? 1 : 0;
        const id = makeIndexId(`${emMkt}.${rawCode}`);
        suggestion = {
          identifier: id,
          code: rawCode,
          name,
          pinYin,
          marketName: 'A股指数',
        };
      } else if (kind === 'ETF' || kind === 'LOF' || kind === 'FJ') {
        suggestion = {
          identifier: rawCode,
          code: rawCode,
          name,
          pinYin,
          marketName: '场内基金',
        };
      } else if (kind.startsWith('GP')) {
        const marketName =
          mkt === 'bj'
            ? '京A'
            : mkt === 'sh'
              ? rawCode.startsWith('688')
                ? '科创板'
                : '沪A'
              : rawCode.startsWith('30')
                ? '创业板'
                : '深A';
        suggestion = {
          identifier: rawCode,
          code: rawCode,
          name,
          pinYin,
          marketName,
        };
      }
    } else if (mkt === 'jj' && /^\d{6}$/.test(rawCode)) {
      suggestion = {
        identifier: makeMutualFundId(rawCode),
        code: rawCode,
        name,
        pinYin,
        marketName: '场外基金',
      };
    } else if (mkt === 'hk' && /^\d{5}$/.test(rawCode)) {
      const id = makeGlobalStockId(116, rawCode);
      suggestion = {
        identifier: id,
        code: rawCode,
        name,
        pinYin,
        marketName: '港股',
      };
    } else if (mkt === 'us') {
      const dot = rawCode.indexOf('.');
      const ticker = (dot >= 0 ? rawCode.slice(0, dot) : rawCode).toUpperCase();
      const suffix = dot >= 0 ? rawCode.slice(dot + 1).toLowerCase() : 'oq';
      if (!ticker) continue;
      const emMkt = suffix === 'n' ? 106 : suffix === 'am' ? 107 : suffix === 'pk' ? 153 : 105;
      const id = makeGlobalStockId(emMkt, ticker);
      suggestion = {
        identifier: id,
        code: ticker,
        name,
        pinYin,
        marketName: emMkt === 153 ? '美股粉单' : '美股',
      };
    }

    if (suggestion && normalizeAssetIdentifier(suggestion.identifier) && !seen.has(suggestion.identifier)) {
      seen.add(suggestion.identifier);
      out.push(suggestion);
      if (out.length >= 20) break;
    }
  }
  return out;
}

export function parseRssItems(xml: string, feed: RssFeedDef): MarketNewsItem[] {
  const items: MarketNewsItem[] = [];
  const itemMatches = xml.matchAll(/<item\b[\s\S]*?<\/item>/gi);
  for (const match of itemMatches) {
    const block = match[0];
    const readTag = (tag: string): string => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      return m ? stripHtml(m[1]) : '';
    };
    const title = readTag('title');
    if (!title) continue;
    const link = readTag('link') || feed.url;
    const summary = readTag('description').slice(0, 220);
    const pubRaw = readTag('pubDate') || readTag('dc:date');
    const parsedDate = pubRaw ? new Date(pubRaw) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();
    items.push({
      id: `rss:${feed.source}:${title.slice(0, 48)}`,
      title,
      summary,
      source: feed.source,
      publishedAt,
      url: /^https?:\/\//i.test(link) ? link : feed.url,
      isInternational: feed.isInternational || isInternationalStory(title, summary),
      isFinancial: feed.isFinancial,
      category: feed.category,
    });
    if (items.length >= 16) break;
  }
  return items;
}

export function parseTongHuaShunSectors(html: string): SectorPerformance[] {
  const rows: SectorPerformance[] = [];
  const trMatches = html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi);
  for (const tr of trMatches) {
    const tds = Array.from(tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((m) =>
      stripHtml(m[1]),
    );
    if (tds.length < 9) continue;
    const name = tds[1];
    if (!name || name === '板块') continue;
    const changePercent = num(tds[2].replace('%', ''), NaN);
    if (!Number.isFinite(changePercent)) continue;
    const codeMatch = tr[1].match(/detail\/code\/(\d{6})\//i);

    // Live q.10jqka.com.cn/thshy/ uses 12 columns:
    // [0]序号 [1]板块 [2]涨跌幅(%) [3]总成交量(万手) [4]总成交额(亿) [5]净流入(亿)
    // [6]上涨家数 [7]下跌家数 [8]均价 [9]领涨股 [10]最新价 [11]领涨股涨跌幅(%)
    const isFull12Col = tds.length >= 10;
    const turnoverYi = isFull12Col ? num(tds[4], 0) : num(tds[3], 0);
    const netInflowYi = isFull12Col ? num(tds[5], 0) : num(tds[4], 0);
    const rising = Math.max(0, Math.round(num(isFull12Col ? tds[6] : tds[5], 0)));
    const falling = Math.max(0, Math.round(num(isFull12Col ? tds[7] : tds[6], 0)));
    const repStock = (isFull12Col ? tds[9] : tds[8]) ?? '';
    const repPct = isFull12Col ? num((tds[11] ?? '').replace('%', ''), 0) : 0;

    rows.push({
      code: codeMatch ? `ths:${codeMatch[1]}` : `ths:${name}`,
      name,
      changePercent,
      netInflow: netInflowYi * 1e8,
      risingCount: rising,
      fallingCount: falling,
      flatCount: 0,
      turnoverAmount: turnoverYi * 1e8,
      netInflowRatio: turnoverYi > 0 ? (netInflowYi / turnoverYi) * 100 : 0,
      representativeStock: repStock,
      representativeStockChangePercent: repPct,
      dataSource: 'tonghuashun',
      flowScope: 'net-flow',
    });
  }
  return rows;
}

const SECTOR_NAME_ALIASES: Record<string, string[]> = {
  港口航运: ['航运港口', '交通运输'],
  公路铁路运输: ['铁路公路', '交通运输'],
  机场航运: ['航空机场', '交通运输'],
  军工装备: ['航海装备', '航空装备', '地面兵装', '国防军工'],
  军工电子: ['军工电子', '国防军工'],
  旅游及酒店: ['旅游及景区', '酒店餐饮', '社会服务'],
  饮料制造: ['饮料乳品', '非白酒', '食品饮料'],
  油气开采及服务: ['油气开采', '油服工程', '石油石化'],
  贵金属: ['贵金属', '有色金属'],
  工业金属: ['工业金属', '有色金属'],
  小金属: ['小金属', '有色金属'],
  影视院线: ['影视院线', '传媒'],
  贸易: ['贸易', '商贸零售'],
  房地产: ['房地产开发', '房地产服务', '房地产'],
};

function normalizeSectorTitle(raw: string): string {
  return raw
    .trim()
    .replace(/[ⅠⅡⅢⅣⅤ12345]+$/g, '')
    .replace(/(行业|板块|设备|制造|服务)$/g, '')
    .trim();
}

export function sortAndPaginateSectorStocks(
  allItems: SectorStockItem[],
  params: {
    sectorCode: string;
    sectorName: string;
    sort: SectorStockSort;
    page: number;
    pageSize?: number;
    keyword?: string;
  },
): SectorConstituentsPage {
  const pageSize = Math.max(5, Math.min(50, Math.round(params.pageSize ?? 15)));
  const kw = params.keyword?.trim().toLowerCase() ?? '';
  const filtered = kw
    ? allItems.filter(
        (item) =>
          item.code.toLowerCase().includes(kw) || item.name.toLowerCase().includes(kw),
      )
    : [...allItems];

  const nullDesc = (v: number | null | undefined): number =>
    v !== null && v !== undefined && Number.isFinite(v) ? v : -Infinity;
  const nullAsc = (v: number | null | undefined): number =>
    v !== null && v !== undefined && Number.isFinite(v) ? v : Infinity;

  filtered.sort((a, b) => {
    switch (params.sort) {
      case 'changeDesc':
        return b.changePercent - a.changePercent || b.amount - a.amount;
      case 'changeAsc':
        return a.changePercent - b.changePercent || b.amount - a.amount;
      case 'inflowDesc':
        return nullDesc(b.netInflow) - nullDesc(a.netInflow) || b.changePercent - a.changePercent;
      case 'inflowAsc':
        return nullAsc(a.netInflow) - nullAsc(b.netInflow) || a.changePercent - b.changePercent;
      case 'inflowRatioDesc':
        return (
          nullDesc(b.netInflowRatio) - nullDesc(a.netInflowRatio) ||
          nullDesc(b.netInflow) - nullDesc(a.netInflow)
        );
      case 'amountDesc':
        return b.amount - a.amount;
      case 'turnoverDesc':
        return nullDesc(b.turnoverRate) - nullDesc(a.turnoverRate);
      case 'marketCapDesc':
        return nullDesc(b.totalMarketCap) - nullDesc(a.totalMarketCap);
      default:
        return b.changePercent - a.changePercent;
    }
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.max(1, Math.min(totalPages, Math.round(params.page || 1)));
  const start = (safePage - 1) * pageSize;

  return {
    sectorCode: params.sectorCode,
    sectorName: params.sectorName,
    sort: params.sort,
    page: safePage,
    pageSize,
    total,
    totalPages,
    items: filtered.slice(start, start + pageSize),
  };
}

interface TencentBoardEntry {
  code: string;
  name: string;
}

export class MarketDataService {
  private readonly singleFlight = new SingleFlight();
  private readonly mutualFundNames = new Map<string, string>();
  private tencentBoardsCache: { fetchedAt: number; boards: TencentBoardEntry[] } | null = null;
  private readonly sectorConstituentsCache = new Map<
    string,
    { items: SectorStockItem[]; source: string; observedAt: string }
  >();
  private eastMoneyHisCooldownUntil = 0;

  constructor(
    private readonly http: HttpClient,
    private readonly storage: StorageService,
    private readonly logger: DiagnosticLogger,
  ) {}

  private async getEastMoneyJson<T = Record<string, unknown>>(
    url: string,
    referer = 'https://quote.eastmoney.com/',
    timeoutMs = 8000,
  ): Promise<T> {
    const variants = buildEastMoneyHostVariants(url);
    let lastError: unknown;
    for (const candidate of variants) {
      try {
        return await this.http.getJson<T>(candidate, { referer, timeoutMs });
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError instanceof Error ? lastError : new Error('EastMoney gateway unavailable');
  }

  private async getEastMoneyHisJson<T = Record<string, unknown>>(
    url: string,
    referer = 'https://quote.eastmoney.com/',
    timeoutMs = 4500,
  ): Promise<T> {
    if (Date.now() < this.eastMoneyHisCooldownUntil) {
      throw new Error('EastMoney historical gateway in failover cooldown');
    }
    const variants = buildEastMoneyHostVariants(url);
    let lastError: unknown;
    for (const candidate of variants) {
      try {
        const res = await this.http.getJson<T>(candidate, { referer, timeoutMs });
        this.eastMoneyHisCooldownUntil = 0;
        return res;
      } catch (err) {
        lastError = err;
      }
    }
    this.eastMoneyHisCooldownUntil = Date.now() + 60_000;
    throw lastError instanceof Error ? lastError : new Error('EastMoney historical gateway unavailable');
  }

  private extractDiff(root: unknown): Record<string, unknown>[] {
    if (!root || typeof root !== 'object') return [];
    const data = (root as Record<string, unknown>).data as Record<string, unknown> | undefined;
    if (!data || !data.diff) return [];
    if (Array.isArray(data.diff)) {
      return data.diff.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
    }
    if (typeof data.diff === 'object') {
      return Object.values(data.diff as Record<string, unknown>).filter(
        (x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'),
      );
    }
    return [];
  }

  // =========================================================================
  // 1. Market Overview (Indices, Breadth, Sectors)
  // =========================================================================

  async getMarketIndices(forceRefresh = false): Promise<DatasetResult<MarketIndex[]>> {
    const cached = this.storage.getMarketCache().indices;
    if (!forceRefresh && cached && Date.now() - Date.parse(cached.observedAt) < 12_000) {
      return {
        data: cached.data,
        meta: { freshness: 'cached', source: cached.source, observedAt: cached.observedAt },
      };
    }

    return this.singleFlight.run('market:indices', async () => {
      const started = Date.now();
      try {
        const secIds = MAJOR_INDEX_SECIDS.map((x) => x.secId).join(',');
        const url =
          `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=${secIds}` +
          '&fields=f12,f13,f14,f2,f3,f4,f5,f6,f15,f16,f17,f18';
        const doc = await this.getEastMoneyJson(url);
        const rows = this.extractDiff(doc);
        const indices: MarketIndex[] = rows
          .map((item) => {
            const code = str(item.f12);
            const market = str(item.f13);
            const matched = MAJOR_INDEX_SECIDS.find((m) => m.code === code);
            const secId = matched?.secId ?? (market ? `${market}.${code}` : `1.${code}`);
            return {
              code,
              secId,
              name: str(item.f14) || matched?.fallbackName || code,
              price: num(item.f2),
              change: num(item.f4),
              changePercent: num(item.f3),
              open: num(item.f17),
              high: num(item.f15),
              low: num(item.f16),
              previousClose: num(item.f18),
              volume: num(item.f5),
              amount: num(item.f6),
              region: 'cn' as const,
              currency: '点',
            };
          })
          .filter((x) => x.code && x.price > 0);

        if (indices.length > 0) {
          const observedAt = new Date().toISOString();
          this.storage.updateMarketCache((c) => {
            c.indices = { data: indices, source: 'eastmoney', observedAt };
          });
          this.logger.info('market.indices', `Fetched ${indices.length} indices`, Date.now() - started);
          return { data: indices, meta: { freshness: 'live', source: 'eastmoney', observedAt } };
        }
        throw new Error('Empty EastMoney indices payload');
      } catch (primaryErr) {
        // Fallback to Tencent qt.gtimg.cn
        try {
          const tencent = await this.fetchTencentIndices();
          if (tencent.length > 0) {
            const observedAt = new Date().toISOString();
            this.storage.updateMarketCache((c) => {
              c.indices = { data: tencent, source: 'tencent', observedAt };
            });
            this.logger.warn('market.indices', `EastMoney failed, Tencent fallback ok (${tencent.length})`);
            return { data: tencent, meta: { freshness: 'live', source: 'tencent', observedAt } };
          }
        } catch {
          // Proceed to cache fallback
        }

        const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        this.logger.warn('market.indices', `All sources failed: ${msg}`);
        if (cached && cached.data.length > 0) {
          return {
            data: cached.data,
            meta: {
              freshness: 'stale',
              source: cached.source,
              observedAt: cached.observedAt,
              error: msg,
            },
          };
        }
        return {
          data: [],
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  private async fetchTencentIndices(): Promise<MarketIndex[]> {
    const symbols = MAJOR_INDEX_SECIDS.map((m) => toTencentSymbol(m.secId)).join(',');
    const text = await this.http.getText(`https://qt.gtimg.cn/q=${symbols}`, {
      referer: 'https://gu.qq.com/',
      encoding: 'gbk',
      timeoutMs: 7000,
    });
    const out: MarketIndex[] = [];
    for (const row of parseTencentQuotes(text)) {
      const f = row.fields;
      if (f.length < 35 || !f[2]) continue;
      const price = num(f[3]);
      const prev = num(f[4]);
      if (price <= 0 || prev <= 0) continue;
      const code = f[2];
      const matched = MAJOR_INDEX_SECIDS.find((m) => m.code === code);
      out.push({
        code,
        secId: matched?.secId ?? (row.symbol.startsWith('sh') ? `1.${code}` : `0.${code}`),
        name: f[1] || matched?.fallbackName || code,
        price,
        change: num(f[31]),
        changePercent: num(f[32]),
        open: num(f[5]),
        high: num(f[33]),
        low: num(f[34]),
        previousClose: prev,
        volume: num(f[36]),
        amount: num(f[37]) * 10_000,
        region: 'cn',
        currency: '点',
      });
    }
    return out;
  }

  async getGlobalIndices(forceRefresh = false): Promise<DatasetResult<MarketIndex[]>> {
    const cached = this.storage.getMarketCache().globalIndices;
    if (!forceRefresh && cached && Date.now() - Date.parse(cached.observedAt) < 15_000) {
      return {
        data: cached.data,
        meta: { freshness: 'cached', source: cached.source, observedAt: cached.observedAt },
      };
    }

    return this.singleFlight.run('market:global-indices', async () => {
      const started = Date.now();
      try {
        const secIds = GLOBAL_INDEX_CATALOG.map((x) => x.secId).join(',');
        const url =
          `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=${secIds}` +
          '&fields=f12,f13,f14,f2,f3,f4,f5,f6,f15,f16,f17,f18';
        const doc = await this.getEastMoneyJson(url);
        const rows = this.extractDiff(doc);
        const bySecId = new Map<string, MarketIndex>();
        for (const item of rows) {
          const code = str(item.f12);
          const market = str(item.f13);
          const secId = `${market}.${code}`;
          const matched =
            GLOBAL_INDEX_CATALOG.find((m) => m.secId.toUpperCase() === secId.toUpperCase()) ??
            GLOBAL_INDEX_CATALOG.find((m) => m.code.toUpperCase() === code.toUpperCase());
          const price = num(item.f2);
          if (!code || price <= 0) continue;
          const resolvedSecId = matched?.secId ?? secId;
          bySecId.set(resolvedSecId, {
            code: matched?.code ?? code,
            secId: resolvedSecId,
            name: str(item.f14) || matched?.fallbackName || code,
            price,
            change: num(item.f4),
            changePercent: num(item.f3),
            open: num(item.f17),
            high: num(item.f15),
            low: num(item.f16),
            previousClose: num(item.f18),
            volume: num(item.f5),
            amount: num(item.f6),
            region: matched?.region ?? 'americas',
            currency: '点',
          });
        }

        const ordered = GLOBAL_INDEX_CATALOG.map((item) => bySecId.get(item.secId)).filter(
          (item): item is MarketIndex => Boolean(item),
        );
        if (ordered.length > 0) {
          const observedAt = new Date().toISOString();
          this.storage.updateMarketCache((c) => {
            c.globalIndices = { data: ordered, source: 'eastmoney', observedAt };
          });
          this.logger.info(
            'market.globalIndices',
            `Fetched ${ordered.length} global indices`,
            Date.now() - started,
          );
          return { data: ordered, meta: { freshness: 'live', source: 'eastmoney', observedAt } };
        }
        throw new Error('Empty global indices payload');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn('market.globalIndices', `Fetch failed: ${msg}`);
        if (cached && cached.data.length > 0) {
          return {
            data: cached.data,
            meta: {
              freshness: 'stale',
              source: cached.source,
              observedAt: cached.observedAt,
              error: msg,
            },
          };
        }
        return {
          data: [],
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  async getGlobalHotStocks(
    market: GlobalHotMarket,
    forceRefresh = false,
  ): Promise<DatasetResult<StockQuote[]>> {
    const cached = this.storage.getMarketCache().globalHot?.[market];
    if (!forceRefresh && cached && Date.now() - Date.parse(cached.observedAt) < 20_000) {
      return {
        data: cached.data,
        meta: { freshness: 'cached', source: cached.source, observedAt: cached.observedAt },
      };
    }

    return this.singleFlight.run(`market:global-hot:${market}`, async () => {
      const started = Date.now();
      const curatedMap: Record<GlobalHotMarket, ReadonlyArray<string>> = {
        us: CURATED_US_LEADERS,
        hk: CURATED_HK_LEADERS,
        'china-adr': CURATED_CHINA_ADR,
      };

      try {
        let quotes: StockQuote[] = [];
        let source = 'eastmoney';

        if (market === 'us' || market === 'hk') {
          try {
            const fsParam =
              market === 'us'
                ? 'm:105,m:106,m:107'
                : 'm:128+t:3,m:128+t:4,m:128+t:1,m:128+t:2';
            const url =
              `https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=20&po=1&np=1&fltt=2&invt=2&fid=f6` +
              `&fs=${fsParam}&fields=f12,f13,f14,f2,f3,f4,f5,f6,f7,f8,f9,f10,f15,f16,f17,f18,f20,f21,f23`;
            const doc = await this.getEastMoneyJson(url);
            const nowIso = new Date().toISOString();
            quotes = this.extractDiff(doc)
              .map((item): StockQuote | null => {
                const rawCode = str(item.f12);
                const rawMarket = Number(item.f13);
                const price = num(item.f2);
                const name = str(item.f14);
                if (!rawCode || !name || price <= 0 || !Number.isFinite(rawMarket)) return null;
                // Normalize HK clist market 128 -> 116 so kline/intraday/quote secIds stay unified
                const normalizedMarket = market === 'hk' && rawMarket === 128 ? 116 : rawMarket;
                const identifier = makeGlobalStockId(normalizedMarket, rawCode);
                const meta = getAssetMarketMeta(identifier);
                return {
                  code: identifier,
                  name,
                  price,
                  change: num(item.f4),
                  changePercent: num(item.f3),
                  open: num(item.f17),
                  high: num(item.f15),
                  low: num(item.f16),
                  previousClose: num(item.f18),
                  volume: num(item.f5),
                  amount: num(item.f6),
                  valueKind: 'market',
                  observedAt: nowIso,
                  source: 'eastmoney',
                  marketName: meta.label,
                  currency: meta.currency,
                  peRatio: nullableNum(item.f9),
                  pbRatio: nullableNum(item.f23),
                  turnoverRate: nullableNum(item.f8),
                  volumeRatio: nullableNum(item.f10),
                  amplitude: nullableNum(item.f7),
                  totalMarketCap: nullableNum(item.f20),
                  floatMarketCap: nullableNum(item.f21),
                };
              })
              .filter((q): q is StockQuote => Boolean(q));
          } catch {
            // Fall back to curated blue-chip batch quotes below
          }
        }

        if (quotes.length === 0) {
          quotes = await this.fetchSecurityQuotes([...curatedMap[market]]);
          source = 'eastmoney-curated';
        }

        if (quotes.length > 0) {
          const observedAt = new Date().toISOString();
          this.storage.updateMarketCache((c) => {
            c.globalHot = c.globalHot ?? {};
            c.globalHot[market] = { data: quotes, source, observedAt };
          });
          this.logger.info(
            'market.globalHot',
            `Fetched ${quotes.length} ${market} quotes`,
            Date.now() - started,
          );
          return { data: quotes, meta: { freshness: 'live', source, observedAt } };
        }
        throw new Error(`Empty global hot stocks payload for ${market}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn('market.globalHot', `Fetch failed for ${market}: ${msg}`);
        if (cached && cached.data.length > 0) {
          return {
            data: cached.data,
            meta: {
              freshness: 'stale',
              source: cached.source,
              observedAt: cached.observedAt,
              error: msg,
            },
          };
        }
        return {
          data: [],
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  async getMarketBreadth(forceRefresh = false): Promise<DatasetResult<MarketBreadthSummary | null>> {
    const cached = this.storage.getMarketCache().breadth;
    if (!forceRefresh && cached && Date.now() - Date.parse(cached.observedAt) < 20_000) {
      return {
        data: cached.data,
        meta: { freshness: 'cached', source: cached.source, observedAt: cached.observedAt },
      };
    }

    return this.singleFlight.run('market:breadth', async () => {
      try {
        const breadthUrl =
          'https://push2.eastmoney.com/api/qt/ulist.np/get' +
          '?fltt=2&invt=2&fields=f12,f14,f104,f105,f106&secids=1.000002,0.399107,0.899050';
        const doc = await this.getEastMoneyJson(breadthUrl);
        const expected = new Set(['000002', '399107', '899050']);
        const exchanges: MarketBreadthExchangeTotals[] = [];
        for (const item of this.extractDiff(doc)) {
          const code = str(item.f12);
          if (!expected.has(code)) continue;
          const rising = nullableNum(item.f104);
          const falling = nullableNum(item.f105);
          const flat = nullableNum(item.f106);
          if (rising === null || falling === null || flat === null) continue;
          if (rising + falling + flat <= 0) continue;
          exchanges.push({
            code,
            risingCount: Math.round(rising),
            fallingCount: Math.round(falling),
            flatCount: Math.round(flat),
          });
        }

        if (exchanges.length === 0) {
          throw new Error('Empty market breadth payload');
        }

        const shanghaiDate = new Date(Date.now() + 8 * 3600_000)
          .toISOString()
          .slice(0, 10)
          .replace(/-/g, '');
        const [limitUp, limitDown] = await Promise.all([
          this.fetchLimitPoolCount('getTopicZTPool', shanghaiDate),
          this.fetchLimitPoolCount('getTopicDTPool', shanghaiDate),
        ]);

        const source =
          limitUp !== null && limitDown !== null
            ? 'eastmoney-exchange-breadth'
            : 'eastmoney-exchange-breadth-partial';
        const observedAt = new Date().toISOString();
        const summary = calculateBreadthFromExchangeTotals(
          exchanges,
          limitUp ?? 0,
          limitDown ?? 0,
          source,
          observedAt,
        );

        if (summary.coveredCount > 0) {
          this.storage.updateMarketCache((c) => {
            c.breadth = { data: summary, source, observedAt };
          });
          return { data: summary, meta: { freshness: 'live', source, observedAt } };
        }
        throw new Error('Zero covered stocks in breadth summary');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (cached) {
          return {
            data: cached.data,
            meta: {
              freshness: 'stale',
              source: cached.source,
              observedAt: cached.observedAt,
              error: msg,
            },
          };
        }
        return {
          data: null,
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  private async fetchLimitPoolCount(endpoint: string, yyyymmdd: string): Promise<number | null> {
    try {
      const url =
        `https://push2ex.eastmoney.com/${endpoint}` +
        `?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=1&sort=fund%3Aasc&date=${yyyymmdd}`;
      const doc = await this.http.getJson<Record<string, unknown>>(url, {
        referer: 'https://quote.eastmoney.com/',
        timeoutMs: 6000,
      });
      const data = doc.data as Record<string, unknown> | undefined;
      const tc = data ? nullableNum(data.tc) : null;
      return tc !== null && tc >= 0 ? Math.round(tc) : null;
    } catch {
      return null;
    }
  }

  async getSectorPerformances(forceRefresh = false): Promise<DatasetResult<SectorPerformance[]>> {
    const cached = this.storage.getMarketCache().sectors;
    if (!forceRefresh && cached && Date.now() - Date.parse(cached.observedAt) < 30_000) {
      return {
        data: cached.data,
        meta: { freshness: 'cached', source: cached.source, observedAt: cached.observedAt },
      };
    }

    return this.singleFlight.run('market:sectors', async () => {
      try {
        const url =
          'https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=100&po=1&np=1&fltt=2&invt=2&fid=f3' +
          '&fs=m:90+s:4&fields=f12,f14,f3,f6,f62,f184,f104,f105,f106,f204,f205';
        const doc = await this.getEastMoneyJson(url, 'https://quote.eastmoney.com/center/boardlist.html');
        const rows = this.extractDiff(doc)
          .map((item): SectorPerformance => ({
            code: str(item.f12),
            name: str(item.f14),
            changePercent: num(item.f3),
            netInflow: num(item.f62),
            risingCount: Math.round(num(item.f104)),
            fallingCount: Math.round(num(item.f105)),
            flatCount: Math.round(num(item.f106)),
            turnoverAmount: num(item.f6),
            netInflowRatio: num(item.f184),
            representativeStock: str(item.f204),
            representativeStockChangePercent: 0,
            dataSource: 'eastmoney',
            flowScope: 'main-force',
          }))
          .filter((item) => item.code && item.name);

        if (rows.length > 0) {
          const observedAt = new Date().toISOString();
          this.storage.updateMarketCache((c) => {
            c.sectors = { data: rows, source: 'eastmoney', observedAt };
          });
          return { data: rows, meta: { freshness: 'live', source: 'eastmoney', observedAt } };
        }
        throw new Error('Empty EastMoney sectors payload');
      } catch (primaryErr) {
        try {
          const html = await this.http.getText('https://q.10jqka.com.cn/thshy/', {
            referer: 'https://q.10jqka.com.cn/thshy/',
            encoding: 'gbk',
            timeoutMs: 8000,
          });
          const fallback = parseTongHuaShunSectors(html);
          if (fallback.length > 0) {
            const observedAt = new Date().toISOString();
            this.storage.updateMarketCache((c) => {
              c.sectors = { data: fallback, source: 'tonghuashun', observedAt };
            });
            return { data: fallback, meta: { freshness: 'live', source: 'tonghuashun', observedAt } };
          }
        } catch {
          // Fall through to cache
        }

        const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        // 3rd fallback: Tencent hy2 industry boards
        try {
          const qqDoc = await this.http.getJson<Record<string, unknown>>(
            'https://proxy.finance.qq.com/cgi/cgi-bin/rank/pt/getRank?board_type=hy2&sort_type=priceRatio&direct=down&offset=0&count=150',
            { referer: 'https://gu.qq.com/', timeoutMs: 7000 },
          );
          const list = ((qqDoc.data as Record<string, unknown> | undefined)?.rank_list ??
            []) as Record<string, unknown>[];
          const qqRows: SectorPerformance[] = list
            .map((item): SectorPerformance => {
              const lzg = item.lzg as Record<string, unknown> | undefined;
              return {
                code: `qq:${str(item.code)}`,
                name: str(item.name),
                changePercent: num(item.zdf),
                netInflow: 0,
                risingCount: 0,
                fallingCount: 0,
                flatCount: 0,
                turnoverAmount: num(item.turnover) * 1e4,
                netInflowRatio: 0,
                representativeStock: str(lzg?.name),
                representativeStockChangePercent: num(lzg?.zdf),
                dataSource: 'tencent',
                flowScope: 'net-flow',
              };
            })
            .filter((s) => s.code && s.name);
          if (qqRows.length > 0) {
            const observedAt = new Date().toISOString();
            this.storage.updateMarketCache((c) => {
              c.sectors = { data: qqRows, source: 'tencent', observedAt };
            });
            return { data: qqRows, meta: { freshness: 'live', source: 'tencent', observedAt } };
          }
        } catch {
          // Proceed to stale cache
        }

        if (cached && cached.data.length > 0) {
          return {
            data: cached.data,
            meta: {
              freshness: 'stale',
              source: cached.source,
              observedAt: cached.observedAt,
              error: msg,
            },
          };
        }
        return {
          data: [],
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  private async getTencentBoardCatalog(): Promise<TencentBoardEntry[]> {
    if (this.tencentBoardsCache && Date.now() - this.tencentBoardsCache.fetchedAt < 10 * 60_000) {
      return this.tencentBoardsCache.boards;
    }
    const [hy2, hy1] = await Promise.all([
      this.http
        .getJson<Record<string, unknown>>(
          'https://proxy.finance.qq.com/cgi/cgi-bin/rank/pt/getRank?board_type=hy2&sort_type=priceRatio&direct=down&offset=0&count=200',
          { referer: 'https://gu.qq.com/', timeoutMs: 7000 },
        )
        .catch(() => null),
      this.http
        .getJson<Record<string, unknown>>(
          'https://proxy.finance.qq.com/cgi/cgi-bin/rank/pt/getRank?board_type=hy&sort_type=priceRatio&direct=down&offset=0&count=100',
          { referer: 'https://gu.qq.com/', timeoutMs: 7000 },
        )
        .catch(() => null),
    ]);
    const parseList = (doc: Record<string, unknown> | null): TencentBoardEntry[] => {
      const list = ((doc?.data as Record<string, unknown> | undefined)?.rank_list ?? []) as Record<
        string,
        unknown
      >[];
      return list
        .map((x) => ({ code: str(x.code), name: str(x.name) }))
        .filter((x) => x.code && x.name);
    };
    const boards = [...parseList(hy2), ...parseList(hy1)];
    if (boards.length > 0) {
      this.tencentBoardsCache = { fetchedAt: Date.now(), boards };
    }
    return boards;
  }

  private async resolveTencentBoardCode(
    sectorCode: string,
    sectorName: string,
  ): Promise<string | null> {
    if (sectorCode.startsWith('qq:')) {
      return sectorCode.slice(3);
    }
    const boards = await this.getTencentBoardCatalog();
    if (boards.length === 0) return null;

    const cleanTarget = sectorName.trim().replace(/[ⅠⅡⅢⅣⅤ]+$/g, '');
    const candidateNames = [cleanTarget, ...(SECTOR_NAME_ALIASES[cleanTarget] ?? [])];

    // 1. Exact (ignoring Roman numerals)
    for (const candidate of candidateNames) {
      const exact = boards.find((b) => b.name.replace(/[ⅠⅡⅢⅣⅤ]+$/g, '') === candidate);
      if (exact) return exact.code;
    }
    // 2. Substring or root match
    const targetRoot = normalizeSectorTitle(cleanTarget);
    for (const candidate of candidateNames) {
      const fuzzy = boards.find((b) => {
        const bn = b.name.replace(/[ⅠⅡⅢⅣⅤ]+$/g, '');
        return (
          bn.includes(candidate) ||
          candidate.includes(bn) ||
          (targetRoot.length >= 2 && normalizeSectorTitle(bn) === targetRoot)
        );
      });
      if (fuzzy) return fuzzy.code;
    }
    return null;
  }

  private async enrichSectorStocksViaEastMoney(
    baseItems: SectorStockItem[],
  ): Promise<SectorStockItem[]> {
    const valid = baseItems.filter((item) => normalizeAssetIdentifier(item.code) !== null);
    if (valid.length === 0) return baseItems;

    const chunkSize = 80;
    const chunks: SectorStockItem[][] = [];
    for (let i = 0; i < valid.length; i += chunkSize) {
      chunks.push(valid.slice(i, i + chunkSize));
    }

    const flowMap = new Map<string, Record<string, unknown>>();
    await Promise.all(
      chunks.map(async (chunk) => {
        const secids = chunk
          .map((item) => {
            try {
              return toEastMoneySecId(item.code);
            } catch {
              return null;
            }
          })
          .filter((x): x is string => Boolean(x))
          .join(',');
        if (!secids) return;
        try {
          const url =
            `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=${secids}` +
            '&fields=f12,f13,f14,f2,f3,f4,f6,f8,f9,f20,f21,f62,f184';
          const doc = await this.getEastMoneyJson(url, 'https://quote.eastmoney.com/', 7000);
          for (const row of this.extractDiff(doc)) {
            const c = str(row.f12);
            if (c) flowMap.set(c, row);
          }
        } catch {
          // Keep base Tencent/THS figures if flow batch fails
        }
      }),
    );

    return baseItems.map((item) => {
      const em = flowMap.get(item.code);
      if (!em) return item;
      const emPrice = num(em.f2);
      return {
        code: item.code,
        name: str(em.f14) || item.name,
        price: emPrice > 0 ? emPrice : item.price,
        change: emPrice > 0 ? num(em.f4) : item.change,
        changePercent: emPrice > 0 ? num(em.f3) : item.changePercent,
        netInflow: nullableNum(em.f62),
        netInflowRatio: nullableNum(em.f184),
        amount: num(em.f6) > 0 ? num(em.f6) : item.amount,
        turnoverRate: nullableNum(em.f8) ?? item.turnoverRate,
        peRatio: nullableNum(em.f9) ?? item.peRatio,
        totalMarketCap: nullableNum(em.f20) ?? item.totalMarketCap,
        floatMarketCap: nullableNum(em.f21) ?? item.floatMarketCap,
      };
    });
  }

  async getSectorConstituents(params: {
    sectorCode: string;
    sectorName: string;
    sort: SectorStockSort;
    page: number;
    pageSize?: number;
    keyword?: string;
    forceRefresh?: boolean;
  }): Promise<DatasetResult<SectorConstituentsPage>> {
    const cacheKey = `${params.sectorCode}|${params.sectorName}`;
    const cached = this.sectorConstituentsCache.get(cacheKey);
    if (!params.forceRefresh && cached && Date.now() - Date.parse(cached.observedAt) < 20_000) {
      return {
        data: sortAndPaginateSectorStocks(cached.items, params),
        meta: { freshness: 'cached', source: cached.source, observedAt: cached.observedAt },
      };
    }

    const rawResult = await this.singleFlight.run(`sector:constituents:${cacheKey}`, async () => {
      const started = Date.now();
      try {
        let items: SectorStockItem[] = [];
        let source = 'eastmoney';

        // 1. Try EastMoney clist directly if BK code
        if (/^BK\d+$/i.test(params.sectorCode)) {
          try {
            const url =
              `https://push2.eastmoney.com/api/qt/clist/get?pn=1&pz=300&po=1&np=1&fltt=2&invt=2&fid=f3` +
              `&fs=b:${params.sectorCode}+f:!50&fields=f12,f13,f14,f2,f3,f4,f6,f8,f9,f20,f21,f62,f184`;
            const doc = await this.getEastMoneyJson(url, 'https://quote.eastmoney.com/', 3500);
            items = this.extractDiff(doc)
              .map((row): SectorStockItem => ({
                code: str(row.f12),
                name: str(row.f14),
                price: num(row.f2),
                change: num(row.f4),
                changePercent: num(row.f3),
                netInflow: nullableNum(row.f62),
                netInflowRatio: nullableNum(row.f184),
                amount: num(row.f6),
                turnoverRate: nullableNum(row.f8),
                peRatio: nullableNum(row.f9),
                totalMarketCap: nullableNum(row.f20),
                floatMarketCap: nullableNum(row.f21),
              }))
              .filter((s) => s.code && s.name && s.price > 0);
          } catch {
            // Fall through to universal Tencent + EastMoney ulist enrichment
          }
        }

        // 2. Universal reliable route: Tencent board constituents (max 200/chunk) + EastMoney ulist.np main-force flow enrichment
        if (items.length === 0) {
          const qqBoard = await this.resolveTencentBoardCode(params.sectorCode, params.sectorName);
          if (qqBoard) {
            const fetchQqChunk = async (offset: number): Promise<{ total: number; rows: Record<string, unknown>[] }> => {
              const qqUrl =
                `https://proxy.finance.qq.com/cgi/cgi-bin/rank/hs/getBoardRankList` +
                `?_appver=11.17.0&board_code=${encodeURIComponent(qqBoard)}&sort_type=priceRatio&direct=down&offset=${offset}&count=200`;
              const qqDoc = await this.http.getJson<Record<string, unknown>>(qqUrl, {
                referer: 'https://gu.qq.com/',
                timeoutMs: 8000,
              });
              const dataObj = qqDoc.data as Record<string, unknown> | undefined;
              const rows = Array.isArray(dataObj?.rank_list)
                ? (dataObj!.rank_list as Record<string, unknown>[])
                : [];
              return { total: num(dataObj?.total, rows.length), rows };
            };

            const first = await fetchQqChunk(0);
            const allRows = [...first.rows];
            if (first.total > 200 && first.rows.length > 0) {
              const extraOffsets: number[] = [];
              for (let off = 200; off < Math.min(first.total, 800); off += 200) {
                extraOffsets.push(off);
              }
              const extraChunks = await Promise.all(
                extraOffsets.map((off) => fetchQqChunk(off).catch(() => ({ total: 0, rows: [] }))),
              );
              for (const chunk of extraChunks) {
                allRows.push(...chunk.rows);
              }
            }

            const seenCodes = new Set<string>();
            const baseItems: SectorStockItem[] = [];
            for (const row of allRows) {
              const rawCode = str(row.code);
              const six = rawCode.replace(/^(sh|sz|bj)/i, '');
              if (!/^\d{6}$/.test(six) || seenCodes.has(six)) continue;
              const name = str(row.name);
              if (!name) continue;
              seenCodes.add(six);
              const totalCapYi = nullableNum(row.zsz);
              const floatCapYi = nullableNum(row.ltsz);
              baseItems.push({
                code: six,
                name,
                price: num(row.zxj),
                change: num(row.zd),
                changePercent: num(row.zdf),
                netInflow: null,
                netInflowRatio: null,
                amount: num(row.turnover) * 1e4,
                turnoverRate: nullableNum(row.hsl),
                peRatio: nullableNum(row.pe_ttm),
                totalMarketCap: totalCapYi !== null ? totalCapYi * 1e8 : null,
                floatMarketCap: floatCapYi !== null ? floatCapYi * 1e8 : null,
              });
            }

            if (baseItems.length > 0) {
              items = await this.enrichSectorStocksViaEastMoney(baseItems);
              source = 'tencent+eastmoney-flow';
            }
          }
        }

        // 3. Fallback: TongHuaShun sector detail page codes + EastMoney ulist.np enrichment
        if (items.length === 0 && /^ths:\d{6}$/.test(params.sectorCode)) {
          const thsId = params.sectorCode.slice(4);
          const html = await this.http.getText(
            `https://q.10jqka.com.cn/thshy/detail/code/${thsId}/`,
            { referer: 'https://q.10jqka.com.cn/thshy/', encoding: 'gbk', timeoutMs: 8000 },
          );
          const stockCodes = Array.from(
            new Set(
              Array.from(
                html.matchAll(/href="https?:\/\/stockpage\.10jqka\.com\.cn\/(\d{6})\//gi),
              ).map((m) => m[1]),
            ),
          );
          if (stockCodes.length > 0) {
            const placeholder: SectorStockItem[] = stockCodes.map((c) => ({
              code: c,
              name: c,
              price: 0,
              change: 0,
              changePercent: 0,
              netInflow: null,
              netInflowRatio: null,
              amount: 0,
              turnoverRate: null,
              peRatio: null,
              totalMarketCap: null,
              floatMarketCap: null,
            }));
            items = (await this.enrichSectorStocksViaEastMoney(placeholder)).filter(
              (x) => x.price > 0,
            );
            source = 'tonghuashun+eastmoney-flow';
          }
        }

        if (items.length > 0) {
          const observedAt = new Date().toISOString();
          if (this.sectorConstituentsCache.size > 30) {
            const firstKey = this.sectorConstituentsCache.keys().next().value;
            if (firstKey) this.sectorConstituentsCache.delete(firstKey);
          }
          this.sectorConstituentsCache.set(cacheKey, { items, source, observedAt });
          this.logger.info(
            'market.sectorConstituents',
            `Loaded ${items.length} stocks for ${params.sectorName} (${source})`,
            Date.now() - started,
          );
          return { items, meta: { freshness: 'live' as const, source, observedAt } };
        }

        throw new Error(`未获取到「${params.sectorName}」成分股数据`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn('market.sectorConstituents', `Failed for ${params.sectorName}: ${msg}`);
        if (cached && cached.items.length > 0) {
          return {
            items: cached.items,
            meta: {
              freshness: 'stale' as const,
              source: cached.source,
              observedAt: cached.observedAt,
              error: msg,
            },
          };
        }
        return {
          items: [] as SectorStockItem[],
          meta: {
            freshness: 'empty' as const,
            source: 'none',
            observedAt: new Date().toISOString(),
            error: msg,
          },
        };
      }
    });

    return {
      data: sortAndPaginateSectorStocks(rawResult.items, params),
      meta: rawResult.meta,
    };
  }

  // =========================================================================
  // 2. Quotes (Securities + Mutual Funds) & Search
  // =========================================================================

  async getQuotes(codes: string[], forceRefresh = false): Promise<DatasetResult<StockQuote[]>> {
    const normalized = Array.from(
      new Set(codes.map((c) => normalizeAssetIdentifier(c)).filter((c): c is string => Boolean(c))),
    );
    if (normalized.length === 0) {
      return {
        data: [],
        meta: { freshness: 'live', source: 'none', observedAt: new Date().toISOString() },
      };
    }

    const cacheMap = this.storage.getMarketCache().quotes ?? {};
    const nowMs = Date.now();
    if (!forceRefresh) {
      const allFresh = normalized.every(
        (code) => cacheMap[code] && nowMs - Date.parse(cacheMap[code].observedAt) < 12_000,
      );
      if (allFresh) {
        return {
          data: normalized.map((c) => cacheMap[c].quote),
          meta: {
            freshness: 'cached',
            source: 'cache',
            observedAt: cacheMap[normalized[0]].observedAt,
          },
        };
      }
    }

    const key = `quotes:${normalized.slice().sort().join(',')}`;
    return this.singleFlight.run(key, async () => {
      const securities = normalized.filter((c) => !isMutualFundId(c));
      const funds = normalized.filter((c) => isMutualFundId(c));

      const results = new Map<string, StockQuote>();
      let sourceLabel = 'eastmoney';
      let lastErr = '';

      if (securities.length > 0) {
        try {
          const secQuotes = await this.fetchSecurityQuotes(securities);
          for (const q of secQuotes) results.set(q.code, q);
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
          this.logger.warn('market.quotes', `Security quote batch failed: ${lastErr}`);
        }
      }

      if (funds.length > 0) {
        const fundQuotes = await Promise.all(
          funds.map((id) => this.fetchMutualFundQuote(id).catch(() => null)),
        );
        for (const q of fundQuotes) {
          if (q) results.set(q.code, q);
        }
      }

      const observedAt = new Date().toISOString();
      if (results.size > 0) {
        this.storage.updateMarketCache((c) => {
          c.quotes = c.quotes ?? {};
          for (const [code, quote] of results.entries()) {
            c.quotes[code] = { quote, observedAt };
            if (quote.source) sourceLabel = quote.source;
          }
        });
      }

      const finalQuotes: StockQuote[] = [];
      let usedStale = false;
      for (const code of normalized) {
        const fresh = results.get(code);
        if (fresh) {
          finalQuotes.push(fresh);
        } else if (cacheMap[code]) {
          finalQuotes.push(cacheMap[code].quote);
          usedStale = true;
        }
      }

      return {
        data: finalQuotes,
        meta: {
          freshness: results.size > 0 ? (usedStale ? 'cached' : 'live') : finalQuotes.length > 0 ? 'stale' : 'empty',
          source: sourceLabel,
          observedAt,
          error: lastErr || undefined,
        },
      };
    });
  }

  private async fetchSecurityQuotes(codes: string[]): Promise<StockQuote[]> {
    const secIdExactToIdentifier = new Map<string, string>();
    const secIdToIdentifier = new Map<string, string>();
    const rawCodeToIdentifier = new Map<string, string>();
    const secIdList: string[] = [];
    for (const id of codes) {
      try {
        const secId = toEastMoneySecId(id);
        secIdList.push(secId);
        secIdExactToIdentifier.set(secId, id);
        secIdToIdentifier.set(secId.toUpperCase(), id);
        rawCodeToIdentifier.set(displayAssetCode(id).toUpperCase(), id);
      } catch {
        // Skip invalid identifier
      }
    }

    if (secIdList.length > 0) {
      try {
        const url =
          `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=${secIdList.join(',')}` +
          '&fields=f12,f13,f14,f2,f3,f4,f5,f6,f7,f8,f9,f10,f15,f16,f17,f18,f20,f21,f23';
        const doc = await this.getEastMoneyJson(url);
        const nowIso = new Date().toISOString();
        const quotes: StockQuote[] = this.extractDiff(doc)
          .map((item): StockQuote | null => {
            const rawCode = str(item.f12);
            const rawMarket = str(item.f13);
            if (!rawCode) return null;
            const exactKey = `${rawMarket}.${rawCode}`;
            const compositeKey = exactKey.toUpperCase();
            const normalizedMarketKey =
              rawMarket === '128' ? `116.${rawCode}`.toUpperCase() : compositeKey;
            const resolvedId =
              secIdExactToIdentifier.get(exactKey) ??
              secIdToIdentifier.get(compositeKey) ??
              secIdToIdentifier.get(normalizedMarketKey) ??
              rawCodeToIdentifier.get(rawCode.toUpperCase()) ??
              rawCode;
            const meta = getAssetMarketMeta(resolvedId);
            const price = num(item.f2);
            const name = str(item.f14);
            if (!name || price <= 0) return null;
            return {
              code: resolvedId,
              name,
              price,
              change: num(item.f4),
              changePercent: num(item.f3),
              open: num(item.f17),
              high: num(item.f15),
              low: num(item.f16),
              previousClose: num(item.f18),
              volume: num(item.f5),
              amount: num(item.f6),
              valueKind: 'market',
              observedAt: nowIso,
              source: 'eastmoney',
              marketName: meta.label,
              currency: meta.currency,
              peRatio: nullableNum(item.f9),
              pbRatio: nullableNum(item.f23),
              turnoverRate: nullableNum(item.f8),
              volumeRatio: nullableNum(item.f10),
              amplitude: nullableNum(item.f7),
              totalMarketCap: nullableNum(item.f20),
              floatMarketCap: nullableNum(item.f21),
            };
          })
          .filter((q): q is StockQuote => Boolean(q));
        if (quotes.length > 0) return quotes;
      } catch {
        // Fall through to Tencent for domestic A-shares
      }
    }

    const domesticCodes = codes.filter((c) => !isGlobalStockId(c) && !isIndexId(c));
    if (domesticCodes.length === 0) {
      return [];
    }

    const symbols = domesticCodes.map((c) => toTencentSymbol(c)).join(',');
    const text = await this.http.getText(`https://qt.gtimg.cn/q=${symbols}`, {
      referer: 'https://gu.qq.com/',
      encoding: 'gbk',
      timeoutMs: 7000,
    });
    const wanted = new Set(domesticCodes);
    const nowIso = new Date().toISOString();
    const out: StockQuote[] = [];
    for (const row of parseTencentQuotes(text)) {
      const f = row.fields;
      if (f.length < 35 || !wanted.has(f[2])) continue;
      const price = num(f[3]);
      const prev = num(f[4]);
      if (price <= 0) continue;
      const meta = getAssetMarketMeta(f[2]);
      out.push({
        code: f[2],
        name: f[1],
        price,
        change: num(f[31]),
        changePercent: num(f[32]),
        open: num(f[5]),
        high: num(f[33]),
        low: num(f[34]),
        previousClose: prev,
        volume: num(f[36]),
        amount: num(f[37]) * 10_000,
        valueKind: 'market',
        observedAt: nowIso,
        source: 'tencent',
        marketName: meta.label,
        currency: meta.currency,
        peRatio: nullableNum(f[39]),
        pbRatio: nullableNum(f[46]),
        turnoverRate: nullableNum(f[38]),
        volumeRatio: nullableNum(f[49]),
        amplitude: nullableNum(f[43]),
        totalMarketCap: nullableNum(f[45]) !== null ? num(f[45]) * 1e8 : null,
        floatMarketCap: nullableNum(f[44]) !== null ? num(f[44]) * 1e8 : null,
      });
    }
    return out;
  }

  private async fetchMutualFundQuote(identifier: string): Promise<StockQuote | null> {
    const code = displayAssetCode(identifier);
    const estimate = await this.tryFetchFundEstimate(identifier, code);
    if (estimate) {
      const prev =
        estimate.estimatedChangePercent > -100
          ? estimate.estimatedNav / (1 + estimate.estimatedChangePercent / 100)
          : 0;
      return {
        code: identifier,
        name: estimate.name,
        price: estimate.estimatedNav,
        change: prev > 0 ? estimate.estimatedNav - prev : 0,
        changePercent: estimate.estimatedChangePercent,
        open: 0,
        high: 0,
        low: 0,
        previousClose: prev,
        volume: 0,
        amount: 0,
        valueKind: 'fund-estimate',
        valueDate: estimate.tradingDate,
        observedAt: estimate.observedAtUtc,
        source: estimate.source,
        peRatio: null,
        pbRatio: null,
        turnoverRate: null,
        volumeRatio: null,
        amplitude: null,
        totalMarketCap: null,
        floatMarketCap: null,
      };
    }

    const confirmed = await this.tryFetchFundConfirmedNav(identifier, code);
    if (!confirmed) return null;
    const pct = confirmed.dailyChangePercent ?? 0;
    const prev = pct > -100 ? confirmed.unitNav / (1 + pct / 100) : 0;
    return {
      code: identifier,
      name: confirmed.name,
      price: confirmed.unitNav,
      change: prev > 0 ? confirmed.unitNav - prev : 0,
      changePercent: pct,
      open: 0,
      high: 0,
      low: 0,
      previousClose: prev,
      volume: 0,
      amount: 0,
      valueKind: 'fund-confirmed-nav',
      valueDate: confirmed.navDate,
      observedAt: confirmed.observedAtUtc,
      source: confirmed.source,
      peRatio: null,
      pbRatio: null,
      turnoverRate: null,
      volumeRatio: null,
      amplitude: null,
      totalMarketCap: null,
      floatMarketCap: null,
    };
  }

  private async getMutualFundName(code: string): Promise<string> {
    const cached = this.mutualFundNames.get(code);
    if (cached) return cached;
    try {
      const doc = await this.http.getJson<Record<string, unknown>>(
        `https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx?m=1&key=${encodeURIComponent(code)}`,
        { referer: 'https://fund.eastmoney.com/', timeoutMs: 6000 },
      );
      const datas = Array.isArray(doc.Datas) ? (doc.Datas as Record<string, unknown>[]) : [];
      const found = datas.find((d) => str(d.CODE) === code) ?? datas[0];
      const name = found ? str(found.NAME) : '';
      if (name) {
        this.mutualFundNames.set(code, name);
        return name;
      }
    } catch {
      // Ignore
    }
    return code;
  }

  private async tryFetchFundEstimate(
    identifier: string,
    code: string,
  ): Promise<FundEstimateSnapshot | null> {
    // 1. TiantianFunds valuation detail
    try {
      const url = `https://fundcomapi.tiantianfunds.com/mm/fundTrade/FundValuationDetail?FCODE=${encodeURIComponent(code)}`;
      const doc = await this.http.getJson<Record<string, unknown>>(url, {
        referer: 'https://fund.eastmoney.com/',
        timeoutMs: 6500,
      });
      const payload = typeof doc.data === 'string' ? JSON.parse(doc.data) : doc.data;
      const exp = payload?.Expansion as Record<string, unknown> | undefined;
      if (exp) {
        const gz = num(exp.GZ);
        const gszzl = nullableNum(exp.GSZZL);
        if (gz > 0 && gszzl !== null) {
          const name = str(exp.SHORTNAME) || (await this.getMutualFundName(code));
          const tradingDate =
            str(exp.GZTIME).slice(0, 10) || new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
          return {
            identifier,
            name,
            estimatedNav: gz,
            estimatedChangePercent: gszzl,
            tradingDate,
            observedAtUtc: new Date().toISOString(),
            source: 'tiantianfunds.valuation',
            endpoint: 'FundValuationDetail',
          };
        }
      }
    } catch {
      // Fallback to EastMoney mobile endpoint
    }

    // 2. EastMoney FundMNFInfo
    try {
      const url =
        'https://fundmobapi.eastmoney.com/FundMNewApi/FundMNFInfo' +
        `?pageIndex=1&pageSize=1&plat=Android&appType=ttjj&product=EFund&Version=1&deviceid=findock&Fcodes=${encodeURIComponent(code)}`;
      const doc = await this.http.getJson<Record<string, unknown>>(url, {
        referer: 'https://fund.eastmoney.com/',
        timeoutMs: 6500,
      });
      const datas = Array.isArray(doc.Datas) ? (doc.Datas as Record<string, unknown>[]) : [];
      const item = datas[0];
      if (item) {
        const gsz = num(item.GSZ);
        const gszzl = nullableNum(item.GSZZL);
        if (gsz > 0 && gszzl !== null) {
          const name = str(item.SHORTNAME) || (await this.getMutualFundName(code));
          const tradingDate =
            str(item.GZTIME).slice(0, 10) || new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
          return {
            identifier,
            name,
            estimatedNav: gsz,
            estimatedChangePercent: gszzl,
            tradingDate,
            observedAtUtc: new Date().toISOString(),
            source: 'eastmoney.fund.estimate',
            endpoint: 'FundMNFInfo',
          };
        }
      }
    } catch {
      // Ignore
    }

    return null;
  }

  private async tryFetchFundConfirmedNav(
    identifier: string,
    code: string,
  ): Promise<FundConfirmedNavSnapshot | null> {
    try {
      const url = `https://api.fund.eastmoney.com/f10/lsjz?fundCode=${encodeURIComponent(code)}&pageIndex=1&pageSize=2`;
      const doc = await this.http.getJson<Record<string, unknown>>(url, {
        referer: 'https://fundf10.eastmoney.com/',
        timeoutMs: 7000,
      });
      const list = ((doc.Data as Record<string, unknown> | undefined)?.LSJZList ?? []) as Record<
        string,
        unknown
      >[];
      const latest = list[0];
      if (!latest) return null;
      const unitNav = num(latest.DWJZ);
      const navDate = str(latest.FSRQ).slice(0, 10);
      if (unitNav <= 0 || !navDate) return null;
      const name = await this.getMutualFundName(code);
      return {
        identifier,
        name,
        unitNav,
        cumulativeNav: nullableNum(latest.LJJZ),
        dailyChangePercent: nullableNum(latest.JZZZL),
        navDate,
        observedAtUtc: new Date().toISOString(),
        source: 'eastmoney.fund.nav',
        endpoint: 'f10/lsjz',
      };
    } catch {
      return null;
    }
  }

  async getFundDetail(identifier: string, forceRefresh = false): Promise<FundDetailBundle> {
    const normalized = normalizeAssetIdentifier(identifier);
    if (!normalized || !isMutualFundId(normalized)) {
      throw new Error('无效的场外基金标识。');
    }
    const cached = this.storage.readFundDetailCache(normalized);
    if (!forceRefresh && cached) {
      const age = Date.now() - Date.parse(cached.confirmedNav.meta.observedAt || '1970-01-01');
      if (age < 60_000) return cached;
    }

    return this.singleFlight.run(`fund:detail:${normalized}`, async () => {
      const code = displayAssetCode(normalized);
      const nowIso = new Date().toISOString();

      const [estimateData, confirmedData, historyPoints, profileData] = await Promise.all([
        this.tryFetchFundEstimate(normalized, code).catch(() => null),
        this.tryFetchFundConfirmedNav(normalized, code).catch(() => null),
        this.fetchFundNavHistory(code).catch(() => [] as FundNavPoint[]),
        this.fetchFundProfile(normalized, code).catch(() => null),
      ]);

      const bundle: FundDetailBundle = {
        identifier: normalized,
        estimate: estimateData
          ? {
              data: estimateData,
              meta: { freshness: 'live', source: estimateData.source, observedAt: nowIso },
            }
          : cached?.estimate.data
            ? {
                data: cached.estimate.data,
                meta: { ...cached.estimate.meta, freshness: 'stale' },
              }
            : { data: null, meta: { freshness: 'empty', source: 'none', observedAt: nowIso } },
        confirmedNav: confirmedData
          ? {
              data: confirmedData,
              meta: { freshness: 'live', source: confirmedData.source, observedAt: nowIso },
            }
          : cached?.confirmedNav.data
            ? {
                data: cached.confirmedNav.data,
                meta: { ...cached.confirmedNav.meta, freshness: 'stale' },
              }
            : { data: null, meta: { freshness: 'empty', source: 'none', observedAt: nowIso } },
        history:
          historyPoints.length > 0
            ? {
                data: historyPoints,
                meta: { freshness: 'live', source: 'eastmoney.fund.nav', observedAt: nowIso },
              }
            : cached?.history.data?.length
              ? {
                  data: cached.history.data,
                  meta: { ...cached.history.meta, freshness: 'stale' },
                }
              : { data: [], meta: { freshness: 'empty', source: 'none', observedAt: nowIso } },
        profile: profileData
          ? {
              data: profileData,
              meta: { freshness: 'live', source: profileData.source, observedAt: nowIso },
            }
          : cached?.profile.data
            ? {
                data: cached.profile.data,
                meta: { ...cached.profile.meta, freshness: 'stale' },
              }
            : { data: null, meta: { freshness: 'empty', source: 'none', observedAt: nowIso } },
      };

      if (bundle.confirmedNav.data || bundle.history.data.length > 0 || bundle.profile.data) {
        await this.storage.writeFundDetailCache(bundle).catch(() => {});
      }
      return bundle;
    });
  }

  private async fetchFundNavHistory(code: string): Promise<FundNavPoint[]> {
    // Primary: pingzhongdata/{code}.js delivers full historical confirmed unit NAV & cumulative NAV in one request
    try {
      const js = await this.http.getText(`https://fund.eastmoney.com/pingzhongdata/${encodeURIComponent(code)}.js`, {
        referer: 'https://fund.eastmoney.com/',
        timeoutMs: 10_000,
      });
      const nwMatch = js.match(/\bvar\s+Data_netWorthTrend\s*=\s*(\[[^;]*\])\s*;/);
      if (nwMatch) {
        const nwRows = JSON.parse(nwMatch[1]) as Array<{ x?: number; y?: number; equityReturn?: number }>;
        const acMap = new Map<string, number>();
        const acMatch = js.match(/\bvar\s+Data_ACWorthTrend\s*=\s*(\[[^;]*\])\s*;/);
        if (acMatch) {
          const acRows = JSON.parse(acMatch[1]) as Array<[number, number | null]>;
          for (const row of acRows) {
            if (Array.isArray(row) && typeof row[0] === 'number' && typeof row[1] === 'number' && row[1] > 0) {
              const d = new Date(row[0] + 8 * 3600_000).toISOString().slice(0, 10);
              acMap.set(d, row[1]);
            }
          }
        }
        const byDate = new Map<string, FundNavPoint>();
        for (const row of nwRows.slice(-400)) {
          if (typeof row.x !== 'number' || typeof row.y !== 'number' || row.y <= 0) continue;
          const navDate = new Date(row.x + 8 * 3600_000).toISOString().slice(0, 10);
          byDate.set(navDate, {
            navDate,
            unitNav: row.y,
            cumulativeNav: acMap.get(navDate) ?? null,
            dailyChangePercent:
              typeof row.equityReturn === 'number' && Number.isFinite(row.equityReturn)
                ? row.equityReturn
                : null,
          });
        }
        const sorted = Array.from(byDate.values()).sort((a, b) => a.navDate.localeCompare(b.navDate));
        if (sorted.length > 0) return sorted;
      }
    } catch {
      // Fallback to f10/lsjz paginated endpoint (EastMoney caps pageSize at 20)
    }

    const url = `https://api.fund.eastmoney.com/f10/lsjz?fundCode=${encodeURIComponent(code)}&pageIndex=1&pageSize=20`;
    const doc = await this.http.getJson<Record<string, unknown>>(url, {
      referer: 'https://fundf10.eastmoney.com/',
      timeoutMs: 9000,
    });
    const list = ((doc.Data as Record<string, unknown> | undefined)?.LSJZList ?? []) as Record<
      string,
      unknown
    >[];
    const byDate = new Map<string, FundNavPoint>();
    for (const entry of list) {
      const navDate = str(entry.FSRQ).slice(0, 10);
      const unitNav = num(entry.DWJZ);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(navDate) || unitNav <= 0) continue;
      byDate.set(navDate, {
        navDate,
        unitNav,
        cumulativeNav: nullableNum(entry.LJJZ),
        dailyChangePercent: nullableNum(entry.JZZZL),
      });
    }
    return Array.from(byDate.values()).sort((a, b) => a.navDate.localeCompare(b.navDate));
  }

  private async fetchFundProfile(identifier: string, code: string): Promise<FundProfile | null> {
    try {
      const url =
        'https://fundmobapi.eastmoney.com/FundMNewApi/FundMNBasicInformation' +
        `?plat=Android&appType=ttjj&product=EFund&Version=1&deviceid=findock&FCODE=${encodeURIComponent(code)}`;
      const doc = await this.http.getJson<Record<string, unknown>>(url, {
        referer: 'https://fund.eastmoney.com/',
        timeoutMs: 7000,
      });
      const raw = (doc.Datas ?? doc.Data) as Record<string, unknown> | undefined;
      if (!raw || typeof raw !== 'object') return null;
      const name =
        str(raw.SHORTNAME) || str(raw.FULLNAME) || str(raw.FUNDNAME) || (await this.getMutualFundName(code));
      const managersRaw = str(raw.JJJL || raw.FUND_MANAGER || raw.FUND_MANAGER_NAME || raw.MANAGER);
      const managers = managersRaw
        ? Array.from(new Set(managersRaw.split(/[、,，;；/|]+/).map((s) => s.trim()).filter(Boolean)))
        : [];
      const scaleRaw = str(raw.ENDNAV || raw.NETASSET || raw.SCALE);
      const parsedScale = scaleRaw ? Number(scaleRaw.replace(/[^\d.]/g, '')) : NaN;
      const scaleYuan =
        Number.isFinite(parsedScale) && parsedScale > 0
          ? scaleRaw.includes('亿')
            ? parsedScale * 1e8
            : parsedScale
          : null;
      const riskRaw = str(raw.RISKLEVEL || raw.RISKLEVELDESC || raw.RISK);
      const riskMap: Record<string, string> = {
        '1': '低风险 (R1)',
        '2': '中低风险 (R2)',
        '3': '中风险 (R3)',
        '4': '中高风险 (R4)',
        '5': '高风险 (R5)',
      };
      return {
        identifier,
        name: name || code,
        category: str(raw.FTYPE || raw.FUNDTYPE || raw.CATEGORYDESC || raw.TYPE) || null,
        riskLevel: riskMap[riskRaw] || riskRaw || null,
        company: str(raw.JJGS || raw.COMPANYNAME || raw.COMPANY) || null,
        managers,
        inceptionDate: str(raw.ESTABDATE || raw.ESTABLISHDATE).slice(0, 10) || null,
        latestScaleYuan: scaleYuan,
        benchmark: str(raw.BENCHMARK || raw.PERF_BENCHMARK) || null,
        profileDate: str(raw.FSRQ || raw.PROFILEDATE).slice(0, 10) || null,
        source: 'eastmoney.fund.profile',
        endpoint: 'FundMNBasicInformation',
      };
    } catch {
      return null;
    }
  }

  async searchAssets(query: string): Promise<StockSuggestion[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const encoded = encodeURIComponent(trimmed);
    const upperQuery = trimmed.toUpperCase();

    const [codetableResults, fundResults] = await Promise.all([
      this.http
        .getJson<Record<string, unknown>>(
          'https://search-codetable.eastmoney.com/codetable/search/web' +
            `?client=web&clientType=webSuggest&clientVersion=lastest&keyword=${encoded}&pageIndex=1&pageSize=20&securityFilter=`,
          { referer: 'https://quote.eastmoney.com/', timeoutMs: 6500 },
        )
        .then((doc) => {
          const rows = Array.isArray(doc.result) ? (doc.result as Record<string, unknown>[]) : [];
          const list: StockSuggestion[] = [];
          for (const row of rows) {
            const code = str(row.code);
            const name = str(row.shortName);
            const market = Number(row.market);
            const secTypeName = str(row.securityTypeName);
            const pinYin = str(row.pinyin);
            if (!code || !name || !Number.isFinite(market)) continue;

            // Global & domestic market indices
            if (
              market === 100 ||
              market === 124 ||
              (secTypeName === '指数' && (market === 0 || market === 1 || market === 2))
            ) {
              const id = makeIndexId(`${market}.${code}`);
              if (normalizeAssetIdentifier(id)) {
                list.push({
                  identifier: id,
                  code,
                  name,
                  pinYin,
                  marketName: market === 100 || market === 124 ? '国际指数' : 'A股指数',
                });
              }
              continue;
            }

            // Exclude non-tradable concept / sector board tags
            if (market === 90 || ['概念', '板块', '行业', '地域'].includes(secTypeName)) {
              continue;
            }

            // OTC mutual funds returned directly by codetable
            if (market === 150 && /^\d{6}$/.test(code)) {
              list.push({
                identifier: makeMutualFundId(code),
                code,
                name,
                pinYin,
                marketName: '场外基金',
              });
              continue;
            }

            // Domestic A-shares & listed ETFs/LOFs (keep clean 6-digit identifier)
            if (
              (market === 0 || market === 1) &&
              ['沪A', '深A', '京A', '科创板', '创业板', '基金'].includes(secTypeName)
            ) {
              if (normalizeAssetIdentifier(code)) {
                list.push({
                  identifier: code,
                  code,
                  name,
                  pinYin,
                  marketName: secTypeName === '基金' ? '场内基金' : secTypeName,
                });
              }
              continue;
            }

            // Universal EastMoney tradable markets:
            // US (105/106/107), US OTC Pink Sheets (153, e.g., LKNCY), HK (116), UK (155),
            // Japan (176), Korea (177), Taiwan (178), Germany (185), Spot (122), FX (119/120/133),
            // Futures (101/102/113/...), B-shares, Convertible Bonds, NEEQ, and any other tradable market
            const id = makeGlobalStockId(market, code);
            if (normalizeAssetIdentifier(id)) {
              const meta = getAssetMarketMeta(id);
              const marketLabel =
                (market === 105 || market === 106 || market === 107) && Number(row.smallType) === 5
                  ? '美股ETF'
                  : market === 153
                    ? '美股粉单'
                    : meta.label !== '国际市场'
                      ? meta.label
                      : secTypeName || meta.label;
              list.push({
                identifier: id,
                code: displayAssetCode(id),
                name,
                pinYin,
                marketName: marketLabel,
              });
            }
          }
          return list;
        })
        .catch((err) => {
          this.logger.warn('market.search', `Eastmoney codetable search fallback triggered: ${String(err)}`);
          return [] as StockSuggestion[];
        }),
      this.http
        .getJson<Record<string, unknown>>(
          `https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx?m=1&key=${encoded}`,
          { referer: 'https://fund.eastmoney.com/', timeoutMs: 6000 },
        )
        .then((doc) => {
          const rows = Array.isArray(doc.Datas) ? (doc.Datas as Record<string, unknown>[]) : [];
          const list: StockSuggestion[] = [];
          for (const row of rows) {
            if (str(row.CATEGORY) !== '700') continue;
            const code = str(row.CODE);
            const name = str(row.NAME);
            if (!/^\d{6}$/.test(code) || !name) continue;
            list.push({
              identifier: makeMutualFundId(code),
              code,
              name,
              pinYin: str(row.JP),
              marketName: '场外基金',
            });
          }
          return list;
        })
        .catch(() => [] as StockSuggestion[]),
    ]);

    let tencentFallback: StockSuggestion[] = [];
    if (codetableResults.length === 0) {
      tencentFallback = await this.http
        .getText(`https://smartbox.gtimg.cn/s3/?v=2&q=${encoded}&t=all`, {
          referer: 'https://gu.qq.com/',
          timeoutMs: 6000,
        })
        .then((raw) => parseTencentSmartbox(raw))
        .catch((err) => {
          this.logger.warn('market.search', `Tencent smartbox fallback failed: ${String(err)}`);
          return [] as StockSuggestion[];
        });
    }

    const seen = new Set<string>();
    const combined: StockSuggestion[] = [];
    for (const item of [...codetableResults, ...tencentFallback, ...fundResults]) {
      if (!seen.has(item.identifier)) {
        seen.add(item.identifier);
        combined.push(item);
      }
    }
    return combined
      .sort(
        (a, b) =>
          Number(b.code.toUpperCase() === upperQuery) -
          Number(a.code.toUpperCase() === upperQuery),
      )
      .slice(0, 20);
  }

  // =========================================================================
  // 3. Multi-Period K-Line Candles & Intraday / 5-Day Time-Share
  // =========================================================================

  private async fetchTencentIntradayFallback(
    code: string,
    days: 1 | 5,
  ): Promise<IntradaySeries | null> {
    const target = toTencentChartTarget(code);
    if (target.symbols.length === 0) return null;

    const bases = [TENCENT_IFZQ_BASE, TENCENT_IFZQ_BACKUP_BASE];
    for (const sym of target.symbols) {
      const endpoints =
        target.marketKind === 'us'
          ? [`dayus/query?code=${encodeURIComponent(sym)}`]
          : days === 1
            ? [
                `minute/query?code=${encodeURIComponent(sym)}`,
                `day/query?code=${encodeURIComponent(sym)}`,
              ]
            : [`day/query?code=${encodeURIComponent(sym)}`];

      for (const ep of endpoints) {
        for (const base of bases) {
          try {
            const doc = await this.http.getJson<Record<string, unknown>>(`${base}/${ep}`, {
              referer: 'https://gu.qq.com/',
              timeoutMs: 6000,
            });
            const parsed = parseTencentIntraday(doc, sym, days, target.isIndex);
            if (parsed.points.length > 0) {
              return parsed;
            }
          } catch {
            // Try next Tencent endpoint or host
          }
        }
      }
    }
    return null;
  }

  private async fetchTencentCandlesFallback(
    code: string,
    period: Exclude<ChartPeriodKey, 'intraday' | 'fiveDay'>,
    adjust: AdjustMode,
    limit: number,
  ): Promise<Candle[]> {
    const target = toTencentChartTarget(code);
    if (target.symbols.length === 0) return [];

    // Minute K-lines
    if (period === 'min1' || period === 'min5' || period === 'min15' || period === 'min30' || period === 'min60') {
      const stepMap = { min1: 1, min5: 5, min15: 15, min30: 30, min60: 60 } as const;
      const step = stepMap[period];

      if (
        period !== 'min1' &&
        (target.marketKind === 'cn-stock' || target.marketKind === 'cn-index')
      ) {
        const mKey = `m${step}` as 'm5' | 'm15' | 'm30' | 'm60';
        const reqLen = Math.min(320, Math.max(60, limit));
        for (const sym of target.symbols) {
          for (const base of [TENCENT_IFZQ_BASE, TENCENT_IFZQ_BACKUP_BASE]) {
            try {
              const url = `${base}/kline/mkline?param=${encodeURIComponent(sym)},${mKey},,${reqLen}`;
              const doc = await this.http.getJson<Record<string, unknown>>(url, {
                referer: 'https://gu.qq.com/',
                timeoutMs: 6000,
              });
              const parsed = parseTencentMkline(doc, sym, mKey);
              if (parsed.length > 0) return parsed.slice(-limit);
            } catch {
              // Try next host
            }
          }
        }
      }

      // Universal fallback for min1 & HK/US minute candles: aggregate 5-day 1-minute intraday bars
      const fiveDay = await this.fetchTencentIntradayFallback(code, 5);
      if (fiveDay && fiveDay.points.length > 0) {
        const agg = aggregateIntradayToMinuteCandles(fiveDay, step);
        if (agg.length > 0) return agg.slice(-limit);
      }
      return [];
    }

    // Day / Week / Month / Quarter / HalfYear / Year K-lines
    const basePeriod: 'day' | 'week' | 'month' =
      period === 'day' || period === 'week' || period === 'month' ? period : 'month';
    const fqTag = target.isIndex || adjust === 'none' ? '' : adjust;
    const reqLimit = basePeriod === 'month' ? 640 : Math.min(640, Math.max(120, limit));

    for (const sym of target.symbols) {
      const urls = [
        `${TENCENT_IFZQ_BASE}/newfqkline/get?param=${encodeURIComponent(sym)},${basePeriod},,,${reqLimit},${fqTag}`,
        `${TENCENT_IFZQ_BACKUP_BASE}/fqkline/get?param=${encodeURIComponent(sym)},${basePeriod},,,${reqLimit},${fqTag}`,
      ];
      for (const url of urls) {
        try {
          const doc = await this.http.getJson<Record<string, unknown>>(url, {
            referer: 'https://gu.qq.com/',
            timeoutMs: 6000,
          });
          const baseCandles = parseTencentFqKline(doc, sym, basePeriod, target.isIndex ? 'none' : adjust);
          if (baseCandles.length > 0) {
            if (period === 'quarter' || period === 'halfYear' || period === 'year') {
              const agg = aggregateCandlesByPeriod(baseCandles, period);
              if (agg.length > 0) return agg.slice(-limit);
            } else {
              return baseCandles.slice(-limit);
            }
          }
        } catch {
          // Try next endpoint
        }
      }
    }
    return [];
  }

  private async fetchSinaCandlesFallback(
    code: string,
    period: Exclude<ChartPeriodKey, 'intraday' | 'fiveDay'>,
    limit: number,
  ): Promise<Candle[]> {
    const sinaCn = toSinaCnSymbol(code);
    if (sinaCn && period !== 'min1') {
      const scaleMap: Record<string, number> = {
        min5: 5,
        min15: 15,
        min30: 30,
        min60: 60,
        day: 240,
        week: 240,
        month: 240,
        quarter: 240,
        halfYear: 240,
        year: 240,
      };
      const scale = scaleMap[period];
      const datalen = period === 'day' || period.startsWith('min') ? Math.min(1023, limit) : 1023;
      if (scale) {
        try {
          const url =
            'https://quotes.sina.cn/cn/api/jsonp_v2.php/var/CN_MarketDataService.getKLineData' +
            `?symbol=${encodeURIComponent(sinaCn)}&scale=${scale}&ma=no&datalen=${datalen}`;
          const raw = await this.http.getJson<unknown>(url, {
            referer: 'https://finance.sina.com.cn/',
            timeoutMs: 6500,
          });
          const base = parseSinaCnKline(raw);
          if (base.length > 0) {
            if (
              period === 'week' ||
              period === 'month' ||
              period === 'quarter' ||
              period === 'halfYear' ||
              period === 'year'
            ) {
              return aggregateCandlesByPeriod(base, period).slice(-limit);
            }
            return base.slice(-limit);
          }
        } catch {
          // Fall through
        }
      }
    }

    const sinaUs = toSinaUsSymbol(code);
    if (sinaUs && period !== 'min1') {
      try {
        if (period === 'min5' || period === 'min15' || period === 'min30' || period === 'min60') {
          const type = period.slice(3);
          const url =
            'https://stock.finance.sina.com.cn/usstock/api/jsonp_v2.php/var/US_MinKService.getMinK' +
            `?symbol=${encodeURIComponent(sinaUs)}&type=${type}&___qn=3`;
          const raw = await this.http.getJson<unknown>(url, {
            referer: 'https://finance.sina.com.cn/',
            timeoutMs: 7000,
          });
          const parsed = parseSinaUsKline(raw);
          if (parsed.length > 0) return parsed.slice(-limit);
        } else {
          const url =
            'https://stock.finance.sina.com.cn/usstock/api/jsonp_v2.php/var/US_MinKService.getDailyK' +
            `?symbol=${encodeURIComponent(sinaUs)}&___qn=3`;
          const raw = await this.http.getJson<unknown>(url, {
            referer: 'https://finance.sina.com.cn/',
            timeoutMs: 7500,
          });
          const daily = parseSinaUsKline(raw);
          if (daily.length > 0) {
            if (
              period === 'week' ||
              period === 'month' ||
              period === 'quarter' ||
              period === 'halfYear' ||
              period === 'year'
            ) {
              return aggregateCandlesByPeriod(daily, period).slice(-limit);
            }
            return daily.slice(-limit);
          }
        }
      } catch {
        // Fall through
      }
    }
    return [];
  }

  async getCandles(params: {
    code: string;
    period: Exclude<ChartPeriodKey, 'intraday' | 'fiveDay'>;
    adjust: AdjustMode;
    count?: number;
    forceRefresh?: boolean;
  }): Promise<DatasetResult<Candle[]>> {
    const isIndex = tryGetIndexSecId(params.code) !== null;
    if (!isIndex && isMutualFundId(params.code)) {
      return {
        data: [],
        meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString() },
      };
    }

    const secId = toEastMoneySecId(params.code);
    const klt = KLINE_PERIOD_MAP[params.period];
    const fqt = isIndex ? 0 : ADJUST_MODE_MAP[params.adjust];
    const limit = Math.max(60, Math.min(600, params.count ?? 360));
    const cacheKey = `${secId}|${klt}|${fqt}`;

    const cached = this.storage.getMarketCache().candles?.[cacheKey];
    if (!params.forceRefresh && cached && Date.now() - Date.parse(cached.observedAt) < 25_000) {
      return {
        data: cached.data,
        meta: { freshness: 'cached', source: cached.source, observedAt: cached.observedAt },
      };
    }

    return this.singleFlight.run(`candles:${cacheKey}`, async () => {
      let lastError = '';
      let candles: Candle[] = [];
      let source = 'eastmoney';

      // Source 1: EastMoney push2his (sharded, fast failover with cooldown)
      try {
        const url =
          `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secId}` +
          `&klt=${klt}&fqt=${fqt}&lmt=${limit}&end=20500101` +
          '&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61';
        const doc = await this.getEastMoneyHisJson<Record<string, unknown>>(url);
        const data = doc.data as Record<string, unknown> | undefined;
        const rawLines = Array.isArray(data?.klines) ? (data!.klines as string[]) : [];
        for (const line of rawLines) {
          if (typeof line !== 'string') continue;
          const cols = line.split(',');
          if (cols.length < 11) continue;
          const open = num(cols[1]);
          const close = num(cols[2]);
          const high = num(cols[3]);
          const low = num(cols[4]);
          if (close <= 0 || high <= 0 || low <= 0) continue;
          candles.push({
            time: cols[0],
            open,
            close,
            high,
            low,
            volume: num(cols[5]),
            amount: num(cols[6]),
            turnoverRate: num(cols[10]),
          });
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }

      // Source 2: Tencent proxy.finance.qq.com (A-shares, ETFs, HK, US, major CN/HK/US indices)
      if (candles.length === 0) {
        try {
          const tc = await this.fetchTencentCandlesFallback(
            params.code,
            params.period,
            params.adjust,
            limit,
          );
          if (tc.length > 0) {
            candles = tc;
            source = 'tencent';
          }
        } catch (err) {
          if (!lastError) lastError = err instanceof Error ? err.message : String(err);
        }
      }

      // Source 3: Sina Finance (Beijing Stock Exchange, A-shares, US stocks/OTC pink sheets & US indices)
      // Also run if Tencent returned an incomplete stub (< 5 bars, e.g. US OTC pink sheets like LKNCY)
      if (candles.length < 5) {
        try {
          const sc = await this.fetchSinaCandlesFallback(params.code, params.period, limit);
          if (sc.length > candles.length) {
            candles = sc;
            source = 'sina';
          }
        } catch (err) {
          if (!lastError) lastError = err instanceof Error ? err.message : String(err);
        }
      }

      if (candles.length > 0) {
        const observedAt = new Date().toISOString();
        this.storage.updateMarketCache((c) => {
          c.candles = c.candles ?? {};
          const keys = Object.keys(c.candles);
          if (keys.length > 36) {
            delete c.candles[keys[0]];
          }
          c.candles[cacheKey] = { data: candles, source, observedAt };
        });
        return { data: candles, meta: { freshness: 'live', source, observedAt } };
      }

      if (cached && cached.data.length > 0) {
        return {
          data: cached.data,
          meta: {
            freshness: 'stale',
            source: cached.source,
            observedAt: cached.observedAt,
            error: lastError || 'Empty kline series',
          },
        };
      }
      return {
        data: [],
        meta: {
          freshness: 'empty',
          source: 'none',
          observedAt: new Date().toISOString(),
          error: lastError || 'Empty kline series',
        },
      };
    });
  }

  async getIntraday(params: {
    code: string;
    days: 1 | 5;
    forceRefresh?: boolean;
  }): Promise<DatasetResult<IntradaySeries>> {
    const isIndex = tryGetIndexSecId(params.code) !== null;
    if (!isIndex && isMutualFundId(params.code)) {
      return {
        data: { previousClose: 0, points: [] },
        meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString() },
      };
    }

    const secId = toEastMoneySecId(params.code);
    const cacheKey = `${secId}|ndays=${params.days}`;
    const cached = this.storage.getMarketCache().intraday?.[cacheKey];
    if (!params.forceRefresh && cached && Date.now() - Date.parse(cached.observedAt) < 12_000) {
      return {
        data: cached.data,
        meta: { freshness: 'cached', source: cached.source, observedAt: cached.observedAt },
      };
    }

    return this.singleFlight.run(`intraday:${cacheKey}`, async () => {
      let lastError = '';
      let series: IntradaySeries | null = null;
      let source = 'eastmoney';

      // Source 1: EastMoney push2his trends2
      try {
        const url =
          'https://push2his.eastmoney.com/api/qt/stock/trends2/get' +
          `?secid=${secId}&ndays=${params.days}&iscr=0&iscca=0` +
          '&fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11&fields2=f51,f52,f53,f54,f55,f56,f57,f58';
        const doc = await this.getEastMoneyHisJson<Record<string, unknown>>(url);
        const data = doc.data as Record<string, unknown> | undefined;
        const trends = Array.isArray(data?.trends) ? (data!.trends as string[]) : [];
        const previousClose = num(data?.preClose);
        const points: IntradayPoint[] = [];

        for (const row of trends) {
          if (typeof row !== 'string') continue;
          const cols = row.split(',');
          if (cols.length < 3) continue;
          const price = num(cols[2]) || num(cols[1]);
          if (price <= 0) continue;
          const avg = cols.length > 7 && num(cols[7]) > 0 ? num(cols[7]) : price;
          const change = previousClose > 0 ? price - previousClose : 0;
          const changePercent = previousClose > 0 ? (change / previousClose) * 100 : 0;
          points.push({
            time: cols[0],
            price,
            change,
            changePercent,
            averagePrice: avg,
            volume: cols.length > 5 ? num(cols[5]) : 0,
            amount: cols.length > 6 ? num(cols[6]) : 0,
          });
        }
        if (points.length > 0) {
          series = { previousClose, points };
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }

      // Source 2: Tencent minute/query, day/query, dayus/query
      if (!series || series.points.length === 0) {
        try {
          const fallback = await this.fetchTencentIntradayFallback(params.code, params.days);
          if (fallback && fallback.points.length > 0) {
            series = fallback;
            source = 'tencent';
          }
        } catch (err) {
          if (!lastError) lastError = err instanceof Error ? err.message : String(err);
        }
      }

      if (series && series.points.length > 0) {
        const observedAt = new Date().toISOString();
        this.storage.updateMarketCache((c) => {
          c.intraday = c.intraday ?? {};
          const keys = Object.keys(c.intraday);
          if (keys.length > 24) {
            delete c.intraday[keys[0]];
          }
          c.intraday[cacheKey] = { data: series!, source, observedAt };
        });
        return { data: series, meta: { freshness: 'live', source, observedAt } };
      }

      if (cached && cached.data.points.length > 0) {
        return {
          data: cached.data,
          meta: {
            freshness: 'stale',
            source: cached.source,
            observedAt: cached.observedAt,
            error: lastError || 'Empty intraday series',
          },
        };
      }
      return {
        data: { previousClose: 0, points: [] },
        meta: {
          freshness: 'empty',
          source: 'none',
          observedAt: new Date().toISOString(),
          error: lastError || 'Empty intraday series',
        },
      };
    });
  }

  // =========================================================================
  // 4. Real-Time News (EastMoney 7x24 + Finance + RSS)
  // =========================================================================

  async getNews(count = 45, forceRefresh = false): Promise<DatasetResult<MarketNewsItem[]>> {
    const cached = this.storage.getMarketCache().news;
    if (!forceRefresh && cached && Date.now() - Date.parse(cached.observedAt) < 45_000) {
      return {
        data: cached.data.slice(0, count),
        meta: { freshness: 'cached', source: cached.source, observedAt: cached.observedAt },
      };
    }

    return this.singleFlight.run('market:news', async () => {
      const [fastItems, financeItems, ...rssBuckets] = await Promise.all([
        this.fetchEastMoneyFastNews(25).catch(() => [] as MarketNewsItem[]),
        this.fetchEastMoneyFinanceNews(20).catch(() => [] as MarketNewsItem[]),
        ...RSS_FEEDS.map((feed) =>
          this.http
            .getText(feed.url, { timeoutMs: 4500 })
            .then((xml) => parseRssItems(xml, feed))
            .catch(() => [] as MarketNewsItem[]),
        ),
      ]);

      const merged: MarketNewsItem[] = [...fastItems, ...financeItems, ...rssBuckets.flat()];
      const deduped = new Map<string, MarketNewsItem>();
      for (const item of merged) {
        const key = item.title.replace(/\s+/g, '').slice(0, 42);
        if (!deduped.has(key)) {
          deduped.set(key, item);
        }
      }

      const sorted = Array.from(deduped.values())
        .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
        .slice(0, Math.max(count, 60));

      if (sorted.length > 0) {
        const observedAt = new Date().toISOString();
        this.storage.updateMarketCache((c) => {
          c.news = { data: sorted, source: 'eastmoney+rss', observedAt };
        });
        return {
          data: sorted.slice(0, count),
          meta: { freshness: 'live', source: 'eastmoney+rss', observedAt },
        };
      }

      if (cached && cached.data.length > 0) {
        return {
          data: cached.data.slice(0, count),
          meta: {
            freshness: 'stale',
            source: cached.source,
            observedAt: cached.observedAt,
            error: '新闻源暂时不可达，已保留缓存',
          },
        };
      }
      return {
        data: [],
        meta: {
          freshness: 'empty',
          source: 'none',
          observedAt: new Date().toISOString(),
          error: '暂无可用实时消息',
        },
      };
    });
  }

  private async fetchEastMoneyFastNews(count: number): Promise<MarketNewsItem[]> {
    const url =
      'https://np-weblist.eastmoney.com/comm/web/getFastNewsList' +
      `?client=web&biz=web_724&fastColumn=102&sortEnd=&pageSize=${count}&req_trace=${Date.now()}`;
    const doc = await this.http.getJson<Record<string, unknown>>(url, {
      referer: 'https://kuaixun.eastmoney.com/',
      timeoutMs: 7000,
    });
    const list = ((doc.data as Record<string, unknown> | undefined)?.fastNewsList ?? []) as Record<
      string,
      unknown
    >[];
    const out: MarketNewsItem[] = [];
    for (const item of list) {
      const code = str(item.code);
      const title = str(item.title);
      if (!title) continue;
      const summary = str(item.summary);
      const showTime = str(item.showTime);
      const dt = showTime ? new Date(showTime.replace(' ', 'T') + '+08:00') : new Date();
      out.push({
        id: `fast:${code || title.slice(0, 24)}`,
        title,
        summary,
        source: '东方财富 7×24',
        publishedAt: Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString(),
        url: code ? `https://finance.eastmoney.com/a/${code}.html` : 'https://kuaixun.eastmoney.com/',
        isInternational: isInternationalStory(title, summary),
        isFinancial: true,
        category: '财经',
      });
    }
    return out;
  }

  private async fetchEastMoneyFinanceNews(count: number): Promise<MarketNewsItem[]> {
    const url =
      'https://np-listapi.eastmoney.com/comm/web/getNewsByColumns' +
      `?client=web&biz=web_news_col&column=350&pageSize=${count}&page=1&req_trace=${Date.now()}`;
    const doc = await this.http.getJson<Record<string, unknown>>(url, {
      referer: 'https://finance.eastmoney.com/',
      timeoutMs: 7000,
    });
    const list = ((doc.data as Record<string, unknown> | undefined)?.list ?? []) as Record<
      string,
      unknown
    >[];
    const out: MarketNewsItem[] = [];
    for (const item of list) {
      const title = str(item.title);
      if (!title) continue;
      const summary = str(item.summary);
      const showTime = str(item.showTime);
      const dt = showTime ? new Date(showTime.replace(' ', 'T') + '+08:00') : new Date();
      const link = str(item.uniqueUrl) || str(item.url) || 'https://finance.eastmoney.com/';
      out.push({
        id: `em:${str(item.code) || title.slice(0, 24)}`,
        title,
        summary,
        source: str(item.mediaName) || '东方财富',
        publishedAt: Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString(),
        url: /^https?:\/\//i.test(link) ? link : 'https://finance.eastmoney.com/',
        isInternational: isInternationalStory(title, summary),
        isFinancial: true,
        category: '财经',
      });
    }
    return out;
  }
}
