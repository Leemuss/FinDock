import {
  DatasetResult,
  IndexSeriesPoint,
  SecurityAnalysisAsset,
  SecurityAnalysisKind,
  SecurityAnalysisMarket,
  SecurityAnalysisSearch,
  SecurityAnalysisSnapshot,
} from '../shared/types';
import {
  buildTwoYearDateChunks,
  parseSinaCnKline,
  parseSinaUsKline,
  parseTencentFqKline,
  TENCENT_IFZQ_BASE,
  toSinaCnSymbol,
  toSinaUsSymbol,
  toTencentChartTarget,
} from '../shared/domain/chartFallbacks';
import {
  addDaysIso,
  addYearsIso,
  getChinaTodayIso,
  normalizeIndexSeries,
} from '../shared/domain/logRegression';
import { buildEastMoneyHostVariants, HttpClient } from './httpClient';
import { parseTencentSmartbox } from './marketDataService';
import type { DiagnosticLogger } from './logger';
import { SingleFlight } from './singleFlight';
import type { StorageService } from './storageService';

const MAX_POINTS = 1500;
const NAV_IDENTITY_RE = /\bvar\s+fS_code\s*=\s*"([0-9]{6})"\s*;/;
const NAV_SERIES_RE = /\bvar\s+Data_netWorthTrend\s*=\s*(\[[^;]*\])\s*;/;

export function makeSecurityAssetKey(
  market: SecurityAnalysisMarket,
  kind: SecurityAnalysisKind,
  code: string,
  quoteId?: string,
): string {
  const token = market === 'Global' && quoteId ? quoteId : code;
  return `eastmoney:${market}:${kind}:${token}:${kind === 'UnitNav' ? 'unit-nav' : 'qfq'}`;
}

export function isValidSecurityAsset(asset: SecurityAnalysisAsset): boolean {
  if (!asset.name.trim()) return false;
  if (asset.market === 'US') {
    return (
      /^[A-Za-z0-9._-]{1,18}$/.test(asset.code) &&
      (asset.kind === 'Stock' || asset.kind === 'ListedFund') &&
      /^(105|106|107)\.[A-Za-z0-9._-]{1,18}$/.test(asset.quoteId) &&
      asset.quoteId.toUpperCase().endsWith(`.${asset.code.toUpperCase()}`)
    );
  }
  if (asset.market === 'USOTC') {
    return (
      /^[A-Za-z0-9._-]{1,18}$/.test(asset.code) &&
      (asset.kind === 'Stock' || asset.kind === 'ListedFund') &&
      /^153\.[A-Za-z0-9._-]{1,18}$/.test(asset.quoteId) &&
      asset.quoteId.toUpperCase().endsWith(`.${asset.code.toUpperCase()}`)
    );
  }
  if (asset.market === 'HK') {
    return (
      /^\d{5}$/.test(asset.code) &&
      (asset.kind === 'Stock' || asset.kind === 'ListedFund') &&
      asset.quoteId === `116.${asset.code}`
    );
  }
  if (asset.market === 'Global') {
    return (
      /^[A-Za-z0-9._-]{1,24}$/.test(asset.code) &&
      (asset.kind === 'Stock' || asset.kind === 'ListedFund') &&
      /^(155|176|177|178|185)\.[A-Za-z0-9._-]{1,24}$/.test(asset.quoteId) &&
      asset.quoteId.toUpperCase().endsWith(`.${asset.code.toUpperCase()}`)
    );
  }
  if (!/^\d{6}$/.test(asset.code)) return false;
  if (asset.market === 'OffExchange') {
    return asset.kind === 'UnitNav' && asset.quoteId === '';
  }
  if (asset.market === 'Shanghai') {
    return (asset.kind === 'Stock' || asset.kind === 'ListedFund') && asset.quoteId === `1.${asset.code}`;
  }
  if (asset.market === 'Shenzhen') {
    return (asset.kind === 'Stock' || asset.kind === 'ListedFund') && asset.quoteId === `0.${asset.code}`;
  }
  if (asset.market === 'Beijing') {
    return asset.kind === 'Stock' && asset.quoteId === `0.${asset.code}`;
  }
  return false;
}

export function parseSecurityPrices(
  root: Record<string, unknown>,
  asset: SecurityAnalysisAsset,
  observedAtUtc: string,
  fromIso: string,
): SecurityAnalysisSnapshot {
  const data = root.data as Record<string, unknown> | undefined;
  const respCode = String(data?.code ?? '').toUpperCase();
  const respMarket = String(data?.market ?? '');
  if (
    !data ||
    respCode !== asset.code.toUpperCase() ||
    `${respMarket}.${respCode}` !== asset.quoteId.toUpperCase()
  ) {
    throw new Error('Price identity mismatch.');
  }
  if (!Array.isArray(data.klines)) {
    throw new Error('Missing prices.');
  }

  const todayIso = getChinaTodayIso(new Date(observedAtUtc));
  const points: IndexSeriesPoint[] = [];
  for (const row of data.klines as string[]) {
    if (typeof row !== 'string') continue;
    const cols = row.split(',');
    if (cols.length < 3) continue;
    const date = cols[0];
    // Exclude same-day unconfirmed partial close to keep regression basis strictly confirmed
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < fromIso || date >= todayIso) continue;
    const read = (i: number): number | null => {
      if (i >= cols.length) return null;
      const v = Number(cols[i]);
      return Number.isFinite(v) ? v : null;
    };
    const close = read(2);
    if (close === null || close <= 0) continue;
    points.push({
      date,
      close,
      open: read(1),
      high: read(3),
      low: read(4),
      volume: read(5),
      amount: read(6),
    });
  }

  return completeSecuritySnapshot(asset, observedAtUtc, fromIso, points);
}

export function parseFundUnitNavJs(
  source: string,
  asset: SecurityAnalysisAsset,
  observedAtUtc: string,
  fromIso: string,
): SecurityAnalysisSnapshot {
  const idMatch = source.match(NAV_IDENTITY_RE);
  if (!idMatch || idMatch[1] !== asset.code) {
    throw new Error('NAV identity mismatch.');
  }
  const seriesMatch = source.match(NAV_SERIES_RE);
  if (!seriesMatch) {
    throw new Error('Missing unit NAV series.');
  }

  const parsed = JSON.parse(seriesMatch[1]) as Array<{ x?: number; y?: number }>;
  const todayIso = getChinaTodayIso(new Date(observedAtUtc));
  const points: IndexSeriesPoint[] = [];
  for (const row of parsed) {
    if (typeof row.x !== 'number' || typeof row.y !== 'number') continue;
    if (!Number.isFinite(row.y) || row.y <= 0 || row.x < 0) continue;
    const date = getChinaTodayIso(new Date(row.x));
    if (date >= fromIso && date <= todayIso) {
      points.push({ date, close: row.y });
    }
  }
  return completeSecuritySnapshot(asset, observedAtUtc, fromIso, points);
}

function completeSecuritySnapshot(
  asset: SecurityAnalysisAsset,
  observedAtUtc: string,
  fromIso: string,
  points: IndexSeriesPoint[],
): SecurityAnalysisSnapshot {
  const clean = normalizeIndexSeries(points).points;
  if (clean.length === 0) throw new Error('Empty analysis series.');
  const bounded = clean.slice(-MAX_POINTS);
  const firstExpected = addDaysIso(fromIso, 10);
  return {
    key: asset.key,
    source: asset.kind === 'UnitNav' ? 'eastmoney.unit-nav' : 'eastmoney.qfq',
    observedAtUtc,
    requestedFrom: fromIso,
    dataThrough: bounded[bounded.length - 1].date,
    points: bounded,
    truncated: bounded[0].date > firstExpected || bounded.length < clean.length,
    version: 1,
  };
}

export class SecurityAnalysisService {
  private readonly singleFlight = new SingleFlight();

  constructor(
    private readonly http: HttpClient,
    private readonly storage: StorageService,
    private readonly logger: DiagnosticLogger,
  ) {}

  async search(query: string): Promise<SecurityAnalysisSearch> {
    const trimmed = query.trim();
    if (!trimmed) {
      return { assets: [], securitiesUnavailable: false, fundsUnavailable: false };
    }
    const escaped = encodeURIComponent(trimmed);

    const [listed, otc] = await Promise.all([
      this.http
        .getJson<Record<string, unknown>>(
          'https://search-codetable.eastmoney.com/codetable/search/web' +
            `?client=web&clientType=webSuggest&clientVersion=lastest&keyword=${escaped}&pageIndex=1&pageSize=24&securityFilter=`,
          { referer: 'https://quote.eastmoney.com/', timeoutMs: 8000 },
        )
        .then((doc) => this.parseListedSearch(doc))
        .catch(() => null),
      this.http
        .getJson<Record<string, unknown>>(
          `https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx?m=1&key=${escaped}`,
          { referer: 'https://fund.eastmoney.com/', timeoutMs: 8000 },
        )
        .then((doc) => this.parseFundSearch(doc))
        .catch(() => null),
    ]);

    let fallbackAssets: SecurityAnalysisAsset[] = [];
    if (!listed || listed.length === 0) {
      fallbackAssets = await this.http
        .getText(`https://smartbox.gtimg.cn/s3/?v=2&q=${escaped}&t=all`, {
          referer: 'https://gu.qq.com/',
          timeoutMs: 6500,
        })
        .then((raw) => this.mapSmartboxToSecurityAssets(parseTencentSmartbox(raw)))
        .catch(() => [] as SecurityAnalysisAsset[]);
    }

    const upper = trimmed.toUpperCase();
    const mergedMap = new Map<string, SecurityAnalysisAsset>();
    for (const item of [...(listed ?? []), ...fallbackAssets, ...(otc ?? [])]) {
      if (!mergedMap.has(item.key)) mergedMap.set(item.key, item);
    }
    const assets = Array.from(mergedMap.values()).sort(
      (a, b) => Number(b.code.toUpperCase() === upper) - Number(a.code.toUpperCase() === upper),
    );
    return {
      assets,
      securitiesUnavailable: listed === null && fallbackAssets.length === 0,
      fundsUnavailable: otc === null && fallbackAssets.length === 0,
    };
  }

  private mapSmartboxToSecurityAssets(
    suggestions: ReturnType<typeof parseTencentSmartbox>,
  ): SecurityAnalysisAsset[] {
    const out: SecurityAnalysisAsset[] = [];
    for (const s of suggestions) {
      if (s.identifier.startsWith('index:')) continue;
      let market: SecurityAnalysisMarket | null = null;
      let kind: SecurityAnalysisKind = 'Stock';
      let code = s.code;
      let quoteId = '';

      if (s.identifier.startsWith('fund:')) {
        market = 'OffExchange';
        kind = 'UnitNav';
        quoteId = '';
      } else if (s.identifier.startsWith('global:')) {
        const rest = s.identifier.slice(7);
        const dot = rest.indexOf('.');
        const mktNum = Number(dot >= 0 ? rest.slice(0, dot) : '');
        code = dot >= 0 ? rest.slice(dot + 1) : s.code;
        quoteId = rest;
        if (mktNum === 105 || mktNum === 106 || mktNum === 107) market = 'US';
        else if (mktNum === 153) market = 'USOTC';
        else if (mktNum === 116) market = 'HK';
      } else if (/^\d{6}$/.test(s.identifier)) {
        const isSh = s.identifier.startsWith('6') || s.identifier.startsWith('5');
        const isBj = s.identifier.startsWith('8') || s.identifier.startsWith('4') || s.identifier.startsWith('9');
        market = isBj ? 'Beijing' : isSh ? 'Shanghai' : 'Shenzhen';
        kind = s.identifier.startsWith('5') || s.identifier.startsWith('1') ? 'ListedFund' : 'Stock';
        quoteId = `${isSh ? 1 : 0}.${s.identifier}`;
      }

      if (!market) continue;
      const asset: SecurityAnalysisAsset = {
        code,
        name: s.name,
        market,
        kind,
        quoteId,
        key: makeSecurityAssetKey(market, kind, code, quoteId),
      };
      if (isValidSecurityAsset(asset)) out.push(asset);
    }
    return out;
  }

  private parseListedSearch(root: Record<string, unknown>): SecurityAnalysisAsset[] {
    const rows = Array.isArray(root.result) ? (root.result as Record<string, unknown>[]) : [];
    const result: SecurityAnalysisAsset[] = [];
    const seen = new Set<string>();

    for (const row of rows) {
      const mktNum = Number(row.market);
      const secTypeName = String(row.securityTypeName ?? '');
      const smallType = Number(row.smallType);
      const rawCode = String(row.code ?? '').trim();
      const name = String(row.shortName ?? '').trim();
      if (!rawCode || !name || !Number.isFinite(mktNum)) continue;

      let market: SecurityAnalysisMarket | null = null;
      let kind: SecurityAnalysisKind = 'Stock';
      let code = rawCode;
      let quoteId = `${mktNum}.${rawCode}`;

      if (mktNum === 1 && ['沪A', '科创板', '基金'].includes(secTypeName)) {
        market = 'Shanghai';
        kind = secTypeName === '基金' ? 'ListedFund' : 'Stock';
      } else if (mktNum === 0 && ['深A', '创业板', '基金'].includes(secTypeName)) {
        market = 'Shenzhen';
        kind = secTypeName === '基金' ? 'ListedFund' : 'Stock';
      } else if (mktNum === 0 && secTypeName === '京A') {
        market = 'Beijing';
        kind = 'Stock';
      } else if (mktNum === 105 || mktNum === 106 || mktNum === 107) {
        market = 'US';
        code = rawCode.toUpperCase();
        quoteId = `${mktNum}.${code}`;
        kind = smallType === 5 ? 'ListedFund' : 'Stock';
      } else if (mktNum === 153) {
        market = 'USOTC';
        code = rawCode.toUpperCase();
        quoteId = `153.${code}`;
        kind = 'Stock';
      } else if (mktNum === 116 && /^\d{5}$/.test(rawCode)) {
        market = 'HK';
        kind = 'Stock';
        quoteId = `116.${rawCode}`;
      } else if ([155, 176, 177, 178, 185].includes(mktNum)) {
        market = 'Global';
        code = [155, 185].includes(mktNum) ? rawCode.toUpperCase() : rawCode;
        quoteId = `${mktNum}.${code}`;
        kind = 'Stock';
      }

      if (!market) continue;
      const asset: SecurityAnalysisAsset = {
        code,
        name,
        market,
        kind,
        quoteId,
        key: makeSecurityAssetKey(market, kind, code, quoteId),
      };
      if (isValidSecurityAsset(asset) && !seen.has(asset.key)) {
        seen.add(asset.key);
        result.push(asset);
        if (result.length >= 16) break;
      }
    }
    return result;
  }

  private parseFundSearch(root: Record<string, unknown>): SecurityAnalysisAsset[] {
    const rows = Array.isArray(root.Datas) ? (root.Datas as Record<string, unknown>[]) : [];
    const result: SecurityAnalysisAsset[] = [];
    const seen = new Set<string>();

    for (const row of rows) {
      if (String(row.CATEGORY ?? '') !== '700') continue;
      const code = String(row.CODE ?? '');
      const name = String(row.NAME ?? '');
      const asset: SecurityAnalysisAsset = {
        code,
        name,
        market: 'OffExchange',
        kind: 'UnitNav',
        quoteId: '',
        key: makeSecurityAssetKey('OffExchange', 'UnitNav', code),
      };
      if (isValidSecurityAsset(asset) && !seen.has(asset.key)) {
        seen.add(asset.key);
        result.push(asset);
        if (result.length >= 12) break;
      }
    }
    return result;
  }

  async getHistory(
    asset: SecurityAnalysisAsset,
    forceRefresh = false,
  ): Promise<DatasetResult<SecurityAnalysisSnapshot | null>> {
    if (!isValidSecurityAsset(asset)) {
      throw new Error('标的身份校验失败。');
    }

    const cached = this.storage.readSecurityAnalysisCache(asset.key);
    if (!forceRefresh && cached) {
      const ageMs = Date.now() - Date.parse(cached.observedAtUtc);
      if (ageMs < 30 * 60_000) {
        return {
          data: cached,
          meta: { freshness: 'cached', source: cached.source, observedAt: cached.observedAtUtc },
        };
      }
    }

    return this.singleFlight.run(`security-analysis:${asset.key}`, async () => {
      const started = Date.now();
      const observedAtUtc = new Date().toISOString();
      const todayIso = getChinaTodayIso(new Date(observedAtUtc));
      const fromIso = addYearsIso(todayIso, -5);

      try {
        let snapshot: SecurityAnalysisSnapshot;
        if (asset.kind === 'UnitNav') {
          const js = await this.http.getText(
            `https://fund.eastmoney.com/pingzhongdata/${asset.code}.js`,
            { referer: 'https://fund.eastmoney.com/', timeoutMs: 15_000 },
          );
          snapshot = parseFundUnitNavJs(js, asset, observedAtUtc, fromIso);
        } else {
          const throughIso = addDaysIso(todayIso, -1);
          const baseUrl =
            `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${asset.quoteId}` +
            `&klt=101&fqt=1&lmt=${MAX_POINTS}&beg=${fromIso.replace(/-/g, '')}&end=${throughIso.replace(/-/g, '')}` +
            '&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57';
          let parsedSnapshot: SecurityAnalysisSnapshot | null = null;
          let lastErr: unknown;
          for (const variant of buildEastMoneyHostVariants(baseUrl)) {
            try {
              const json = await this.http.getJson<Record<string, unknown>>(variant, {
                referer: 'https://quote.eastmoney.com/',
                timeoutMs: 6000,
              });
              parsedSnapshot = parseSecurityPrices(json, asset, observedAtUtc, fromIso);
              break;
            } catch (err) {
              lastErr = err;
            }
          }
          if (parsedSnapshot) {
            snapshot = parsedSnapshot;
          } else {
            const fallback = await this.fetchSecurityHistoryFallback(
              asset,
              fromIso,
              throughIso,
              observedAtUtc,
            );
            if (!fallback) {
              throw lastErr instanceof Error ? lastErr : new Error('All adjusted history nodes unavailable');
            }
            snapshot = fallback;
          }
        }

        await this.storage.writeSecurityAnalysisCache(snapshot);
        this.logger.info(
          'security-analysis',
          `Fetched ${asset.code} (${asset.kind}, ${snapshot.points.length} pts)`,
          Date.now() - started,
        );
        return {
          data: snapshot,
          meta: { freshness: 'live', source: snapshot.source, observedAt: snapshot.observedAtUtc },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn('security-analysis', `Fetch failed for ${asset.code}: ${msg}`);
        if (cached) {
          return {
            data: cached,
            meta: {
              freshness: 'stale',
              source: cached.source,
              observedAt: cached.observedAtUtc,
              error: msg,
            },
          };
        }
        return {
          data: null,
          meta: { freshness: 'empty', source: 'none', observedAt: observedAtUtc, error: msg },
        };
      }
    });
  }

  private async fetchSecurityHistoryFallback(
    asset: SecurityAnalysisAsset,
    fromIso: string,
    throughIso: string,
    observedAtUtc: string,
  ): Promise<SecurityAnalysisSnapshot | null> {
    const identifier =
      asset.market === 'Shanghai' || asset.market === 'Shenzhen' || asset.market === 'Beijing'
        ? asset.code
        : `global:${asset.quoteId}`;
    const todayIso = getChinaTodayIso(new Date(observedAtUtc));
    const points: IndexSeriesPoint[] = [];
    let source: SecurityAnalysisSnapshot['source'] = 'tencent.qfq';

    // 1. Tencent forward-adjusted daily chunks (A-share, ETF, HK, US)
    const target = toTencentChartTarget(identifier);
    const chunks = buildTwoYearDateChunks(fromIso, throughIso);
    for (const sym of target.symbols) {
      const lists = await Promise.all(
        chunks.map(async (chunk) => {
          try {
            const url =
              `${TENCENT_IFZQ_BASE}/newfqkline/get?param=` +
              `${encodeURIComponent(sym)},day,${chunk.start},${chunk.end},640,qfq`;
            const doc = await this.http.getJson<Record<string, unknown>>(url, {
              referer: 'https://gu.qq.com/',
              timeoutMs: 6500,
            });
            return parseTencentFqKline(doc, sym, 'day', 'qfq');
          } catch {
            return [];
          }
        }),
      );
      for (const list of lists) {
        for (const c of list) {
          const date = c.time.slice(0, 10);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < fromIso || date >= todayIso) continue;
          points.push({
            date,
            close: c.close,
            open: c.open,
            high: c.high,
            low: c.low,
            volume: c.volume,
            amount: c.amount > 0 ? c.amount : null,
          });
        }
      }
      if (points.length > 0) break;
    }

    // 2. Sina US daily fallback (covers US OTC pink sheets such as LKNCY where Tencent may return < 10 bars)
    if (points.length < 10) {
      const sinaUs = toSinaUsSymbol(identifier);
      if (sinaUs) {
        try {
          const url =
            'https://stock.finance.sina.com.cn/usstock/api/jsonp_v2.php/var/US_MinKService.getDailyK' +
            `?symbol=${encodeURIComponent(sinaUs)}&___qn=3`;
          const raw = await this.http.getJson<unknown>(url, {
            referer: 'https://finance.sina.com.cn/',
            timeoutMs: 8000,
          });
          const sinaPoints: IndexSeriesPoint[] = [];
          for (const c of parseSinaUsKline(raw)) {
            const date = c.time.slice(0, 10);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < fromIso || date >= todayIso) continue;
            sinaPoints.push({
              date,
              close: c.close,
              open: c.open,
              high: c.high,
              low: c.low,
              volume: c.volume,
              amount: null,
            });
          }
          if (sinaPoints.length > points.length) {
            points.length = 0;
            points.push(...sinaPoints);
            source = 'sina.daily';
          }
        } catch {
          // Ignore
        }
      }
    }

    // 3. Sina CN daily fallback (Beijing Stock Exchange / A-shares)
    if (points.length === 0) {
      const sinaCn = toSinaCnSymbol(identifier);
      if (sinaCn) {
        try {
          const url =
            'https://quotes.sina.cn/cn/api/jsonp_v2.php/var/CN_MarketDataService.getKLineData' +
            `?symbol=${encodeURIComponent(sinaCn)}&scale=240&ma=no&datalen=1023`;
          const raw = await this.http.getJson<unknown>(url, {
            referer: 'https://finance.sina.com.cn/',
            timeoutMs: 7000,
          });
          for (const c of parseSinaCnKline(raw)) {
            const date = c.time.slice(0, 10);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < fromIso || date >= todayIso) continue;
            points.push({
              date,
              close: c.close,
              open: c.open,
              high: c.high,
              low: c.low,
              volume: c.volume,
              amount: null,
            });
          }
          if (points.length > 0) source = 'sina.daily';
        } catch {
          // Ignore
        }
      }
    }

    if (points.length === 0) return null;
    const snap = completeSecuritySnapshot(asset, observedAtUtc, fromIso, points);
    return { ...snap, source };
  }
}
