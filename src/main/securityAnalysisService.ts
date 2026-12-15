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
  addDaysIso,
  addYearsIso,
  getChinaTodayIso,
  normalizeIndexSeries,
} from '../shared/domain/logRegression';
import { buildEastMoneyHostVariants, HttpClient } from './httpClient';
import { DiagnosticLogger } from './logger';
import { SingleFlight } from './singleFlight';
import { StorageService } from './storageService';

const MAX_POINTS = 1500;
const NAV_IDENTITY_RE = /\bvar\s+fS_code\s*=\s*"([0-9]{6})"\s*;/;
const NAV_SERIES_RE = /\bvar\s+Data_netWorthTrend\s*=\s*(\[[^;]*\])\s*;/;

export function makeSecurityAssetKey(
  market: SecurityAnalysisMarket,
  kind: SecurityAnalysisKind,
  code: string,
): string {
  return `eastmoney:${market}:${kind}:${code}:${kind === 'UnitNav' ? 'unit-nav' : 'qfq'}`;
}

export function isValidSecurityAsset(asset: SecurityAnalysisAsset): boolean {
  if (!/^\d{6}$/.test(asset.code) || !asset.name.trim()) return false;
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
  if (
    !data ||
    String(data.code ?? '') !== asset.code ||
    `${String(data.market ?? '')}.${asset.code}` !== asset.quoteId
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
          `https://searchapi.eastmoney.com/api/suggest/get?input=${escaped}&type=14&count=36`,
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

    const assets = [...(listed ?? []), ...(otc ?? [])].sort(
      (a, b) => Number(b.code === trimmed) - Number(a.code === trimmed),
    );
    return {
      assets,
      securitiesUnavailable: listed === null,
      fundsUnavailable: otc === null,
    };
  }

  private parseListedSearch(root: Record<string, unknown>): SecurityAnalysisAsset[] {
    const table = root.QuotationCodeTable as Record<string, unknown> | undefined;
    const rows = Array.isArray(table?.Data) ? (table!.Data as Record<string, unknown>[]) : [];
    const result: SecurityAnalysisAsset[] = [];
    const seen = new Set<string>();

    for (const row of rows) {
      const marketType = String(row.MarketType ?? '');
      const mktNum = String(row.MktNum ?? '');
      const classify = String(row.Classify ?? '');
      const secType = String(row.SecurityType ?? '');
      const secTypeName = String(row.SecurityTypeName ?? '');
      const isFund = classify === 'Fund' && secType === '8' && secTypeName === '基金';

      let market: SecurityAnalysisMarket | null = null;
      if (marketType === '1' && mktNum === '1' && (classify === 'AStock' || classify === 'Fund')) {
        market = 'Shanghai';
      } else if (
        marketType === '2' &&
        mktNum === '0' &&
        (classify === 'AStock' || classify === 'Fund')
      ) {
        market = 'Shenzhen';
      } else if (
        marketType === '_TB' &&
        mktNum === '0' &&
        classify === 'NEEQ' &&
        secType === '27' &&
        secTypeName === '京A'
      ) {
        market = 'Beijing';
      }

      if (!market || !(isFund || classify === 'AStock' || classify === 'NEEQ')) continue;
      const code = String(row.Code ?? '');
      const name = String(row.Name ?? '');
      const quoteId = String(row.QuoteID ?? '');
      const kind: SecurityAnalysisKind = isFund ? 'ListedFund' : 'Stock';
      const asset: SecurityAnalysisAsset = {
        code,
        name,
        market,
        kind,
        quoteId,
        key: makeSecurityAssetKey(market, kind, code),
      };
      if (isValidSecurityAsset(asset) && !seen.has(asset.key)) {
        seen.add(asset.key);
        result.push(asset);
        if (result.length >= 12) break;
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
          let json: Record<string, unknown> | null = null;
          let lastErr: unknown;
          for (const variant of buildEastMoneyHostVariants(baseUrl)) {
            try {
              json = await this.http.getJson<Record<string, unknown>>(variant, {
                referer: 'https://quote.eastmoney.com/',
                timeoutMs: 8000,
              });
              break;
            } catch (err) {
              lastErr = err;
            }
          }
          if (!json) {
            throw lastErr instanceof Error ? lastErr : new Error('All adjusted history nodes unavailable');
          }
          snapshot = parseSecurityPrices(json, asset, observedAtUtc, fromIso);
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
}
