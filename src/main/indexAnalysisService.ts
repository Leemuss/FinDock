import {
  DatasetResult,
  IndexCandidate,
  IndexInstrumentDefinition,
  IndexSeriesPoint,
  IndexSeriesSnapshot,
  IndexVerification,
} from '../shared/types';
import {
  buildTwoYearDateChunks,
  parseSinaUsKline,
  parseTencentFqKline,
  TENCENT_IFZQ_BASE,
  toSinaUsSymbol,
  toTencentChartTarget,
} from '../shared/domain/chartFallbacks';
import {
  dayOfWeekIso,
  getChinaTodayIso,
  normalizeIndexSeries,
} from '../shared/domain/logRegression';
import {
  ALL_VERIFIED_INDICES,
  BUILT_IN_INDICES,
  computeIndexFingerprint,
  findVerifiedIndex,
  searchLocalVerifiedIndices,
} from '../shared/domain/verifiedIndices';
import { buildEastMoneyHostVariants, HttpClient } from './httpClient';
import type { DiagnosticLogger } from './logger';
import { SingleFlight } from './singleFlight';
import type { StorageService } from './storageService';

function formatCompactDate(iso: string): string {
  return iso.replace(/-/g, '');
}

function parseCompactDate(raw: string): string | null {
  if (!/^\d{8}$/.test(raw)) return null;
  return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
}

function matchesInstrumentName(name: string, instrument: IndexInstrumentDefinition): boolean {
  const candidates = [instrument.nameZh, instrument.nameEn, ...instrument.aliases];
  return candidates.includes(name);
}

export function parseCsIndexHistory(
  root: Record<string, unknown>,
  instrument: IndexInstrumentDefinition,
  fromIso: string,
  toIso: string,
  observedAtUtc: string,
): IndexSeriesSnapshot {
  if (String(root.code ?? '') !== '200' || !Array.isArray(root.data)) {
    throw new Error('csi-schema');
  }
  const points: IndexSeriesPoint[] = [];
  for (const row of root.data as Record<string, unknown>[]) {
    if (String(row.indexCode ?? '') !== instrument.code) {
      throw new Error('instrument-mismatch');
    }
    const iso = parseCompactDate(String(row.tradeDate ?? ''));
    if (!iso || iso < fromIso || iso > toIso) continue;
    const dow = dayOfWeekIso(iso);
    if (dow === 0 || dow === 6) continue;
    const close = Number(row.close);
    if (Number.isFinite(close) && close > 0) {
      points.push({ date: iso, close });
    }
  }
  const normalized = normalizeIndexSeries(points);
  if (normalized.points.length === 0) throw new Error('empty-response');
  return {
    instrumentId: instrument.id,
    points: normalized.points,
    source: 'csindex.daily',
    observedAtUtc,
    dataThrough: normalized.points[normalized.points.length - 1].date,
    schemaVersion: 1,
    isCalendarVerified: false,
  };
}

export function parseEastMoneyIndexHistory(
  root: Record<string, unknown>,
  instrument: IndexInstrumentDefinition,
  fromIso: string,
  toIso: string,
  observedAtUtc: string,
): IndexSeriesSnapshot {
  const data = root.data as Record<string, unknown> | undefined;
  if (!data || String(data.code ?? '') !== instrument.code || !Array.isArray(data.klines)) {
    throw new Error('price-history-schema');
  }
  if (
    Number(data.market) !== instrument.historyRoute?.market ||
    !matchesInstrumentName(String(data.name ?? ''), instrument)
  ) {
    throw new Error('price-identity-mismatch');
  }

  const todayChina = getChinaTodayIso(new Date(observedAtUtc));
  const shanghaiHour = new Date(Date.parse(observedAtUtc) + 8 * 3600_000).getUTCHours();
  const volMul = instrument.historyRoute?.volumeMultiplier ?? null;
  const amtMul = instrument.historyRoute?.amountMultiplier ?? null;

  const points: IndexSeriesPoint[] = [];
  for (const line of data.klines as string[]) {
    if (typeof line !== 'string') continue;
    const cols = line.split(',');
    if (cols.length < 7) continue;
    const date = cols[0];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < fromIso || date > toIso) continue;
    const read = (i: number): number | null => {
      const v = Number(cols[i]);
      return Number.isFinite(v) ? v : null;
    };
    const close = read(2);
    if (close === null || close <= 0) continue;
    const rawVol = read(5);
    const rawAmt = read(6);
    points.push({
      date,
      close,
      open: read(1),
      high: read(3),
      low: read(4),
      volume: rawVol !== null && volMul !== null ? rawVol * volMul : null,
      amount: rawAmt !== null && amtMul !== null ? rawAmt * amtMul : null,
      isPartial: date === todayChina && shanghaiHour < 15,
    });
  }

  const normalized = normalizeIndexSeries(points);
  if (normalized.points.length === 0) throw new Error('empty-response');
  return {
    instrumentId: instrument.id,
    points: normalized.points,
    source: 'eastmoney.daily',
    observedAtUtc,
    dataThrough: normalized.points[normalized.points.length - 1].date,
    schemaVersion: 1,
    isCalendarVerified: true,
  };
}

export function validateTotalReturnCalendar(
  totalReturn: IndexSeriesSnapshot,
  priceCalendar: IndexSeriesSnapshot,
): IndexSeriesSnapshot {
  const validDates = new Set(priceCalendar.points.map((p) => p.date));
  const filtered = totalReturn.points.filter((p) => validDates.has(p.date));
  if (filtered.length === 0) throw new Error('calendar-empty');
  return {
    ...totalReturn,
    points: filtered,
    dataThrough: filtered[filtered.length - 1].date,
    isCalendarVerified: true,
  };
}

export class IndexAnalysisService {
  private readonly singleFlight = new SingleFlight();

  constructor(
    private readonly http: HttpClient,
    private readonly storage: StorageService,
    private readonly logger: DiagnosticLogger,
  ) {}

  getCatalogOverview(): {
    builtIn: IndexInstrumentDefinition[];
    customEntries: ReturnType<StorageService['getIndexCatalog']>['entries'];
    allInstruments: IndexInstrumentDefinition[];
  } {
    const doc = this.storage.getIndexCatalog();
    const customDefs = doc.entries
      .map((e) => findVerifiedIndex(e.instrumentId))
      .filter((d): d is IndexInstrumentDefinition => Boolean(d));
    const allInstruments = [...BUILT_IN_INDICES, ...customDefs];
    return {
      builtIn: [...BUILT_IN_INDICES],
      customEntries: doc.entries,
      allInstruments,
    };
  }

  async getHistory(
    instrumentId: string,
    forceRefresh = false,
  ): Promise<DatasetResult<IndexSeriesSnapshot | null>> {
    const instrument = findVerifiedIndex(instrumentId);
    if (!instrument) {
      throw new Error(`未核验的指数标识: ${instrumentId}`);
    }

    const cached = this.storage.readIndexAnalysisCache(instrument.id);
    if (!forceRefresh && cached) {
      const ageMs = Date.now() - Date.parse(cached.observedAtUtc);
      const ttlMs = instrument.cadence === 'end-of-day' ? 15 * 60_000 : 60_000;
      if (ageMs < ttlMs) {
        return {
          data: cached,
          meta: { freshness: 'cached', source: cached.source, observedAt: cached.observedAtUtc },
        };
      }
    }

    return this.singleFlight.run(`index-analysis:${instrument.id}`, async () => {
      const started = Date.now();
      const todayIso = getChinaTodayIso();
      try {
        const snapshot = await this.fetchHistoryCore(instrument, instrument.defaultStart, todayIso);
        await this.storage.writeIndexAnalysisCache(snapshot);
        this.logger.info(
          'index-analysis',
          `Fetched ${instrument.code} (${snapshot.points.length} pts, through ${snapshot.dataThrough})`,
          Date.now() - started,
        );
        return {
          data: snapshot,
          meta: {
            freshness: 'live',
            source: snapshot.source,
            observedAt: snapshot.observedAtUtc,
          },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn('index-analysis', `Fetch failed for ${instrument.code}: ${msg}`);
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
          meta: { freshness: 'empty', source: 'none', observedAt: new Date().toISOString(), error: msg },
        };
      }
    });
  }

  private async fetchHistoryCore(
    instrument: IndexInstrumentDefinition,
    fromIso: string,
    toIso: string,
  ): Promise<IndexSeriesSnapshot> {
    const route = instrument.historyRoute;
    if (!route) throw new Error('unsupported-history');

    const observedAtUtc = new Date().toISOString();
    const calendarInstrument = instrument.calendarInstrumentId
      ? findVerifiedIndex(instrument.calendarInstrumentId)
      : null;

    const calendarPromise = calendarInstrument
      ? this.fetchHistoryCore(calendarInstrument, fromIso, toIso).catch(() => null)
      : Promise.resolve(null);

    let snapshot: IndexSeriesSnapshot;
    if (instrument.kind === 'total-return') {
      const url = `https://www.csindex.com.cn/csindex-home/perf/index-perf?indexCode=${route.code}&startDate=${formatCompactDate(fromIso)}&endDate=${formatCompactDate(toIso)}`;
      const json = await this.http.getJson<Record<string, unknown>>(url, {
        referer: 'https://www.csindex.com.cn/',
        timeoutMs: 15_000,
      });
      snapshot = parseCsIndexHistory(json, instrument, fromIso, toIso, observedAtUtc);
    } else {
      const baseUrl =
        `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${route.market}.${route.code}` +
        `&klt=101&fqt=0&beg=${formatCompactDate(fromIso)}&end=${formatCompactDate(toIso)}&lmt=10000` +
        '&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57';
      let parsedSnapshot: IndexSeriesSnapshot | null = null;
      let lastErr: unknown;
      for (const variant of buildEastMoneyHostVariants(baseUrl)) {
        try {
          const json = await this.http.getJson<Record<string, unknown>>(variant, {
            referer: 'https://quote.eastmoney.com/',
            timeoutMs: 6500,
          });
          parsedSnapshot = parseEastMoneyIndexHistory(
            json,
            instrument,
            fromIso,
            toIso,
            observedAtUtc,
          );
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (parsedSnapshot) {
        snapshot = parsedSnapshot;
      } else {
        const fallback = await this.fetchIndexHistoryFallback(
          instrument,
          fromIso,
          toIso,
          observedAtUtc,
        );
        if (!fallback) {
          throw lastErr instanceof Error ? lastErr : new Error('EastMoney index history failed');
        }
        snapshot = fallback;
      }
    }

    const calendarSnapshot = await calendarPromise;
    if (calendarInstrument && calendarSnapshot) {
      try {
        snapshot = validateTotalReturnCalendar(snapshot, calendarSnapshot);
      } catch {
        snapshot = { ...snapshot, isCalendarVerified: false };
      }
    }

    return snapshot;
  }

  private async fetchIndexHistoryFallback(
    instrument: IndexInstrumentDefinition,
    fromIso: string,
    toIso: string,
    observedAtUtc: string,
  ): Promise<IndexSeriesSnapshot | null> {
    const route = instrument.historyRoute;
    if (!route) return null;
    const indexId = `index:${route.market}.${route.code}`;
    const todayChina = getChinaTodayIso(new Date(observedAtUtc));
    const shanghaiHour = new Date(Date.parse(observedAtUtc) + 8 * 3600_000).getUTCHours();

    const rawPoints: IndexSeriesPoint[] = [];
    let source = 'tencent.daily';

    // 1. Sina US daily covers 20+ years in one shot for DJI / SPX / IXIC / NDX
    const sinaUs = toSinaUsSymbol(indexId);
    if (sinaUs) {
      try {
        const url =
          'https://stock.finance.sina.com.cn/usstock/api/jsonp_v2.php/var/US_MinKService.getDailyK' +
          `?symbol=${encodeURIComponent(sinaUs)}&___qn=3`;
        const raw = await this.http.getJson<unknown>(url, {
          referer: 'https://finance.sina.com.cn/',
          timeoutMs: 8500,
        });
        const candles = parseSinaUsKline(raw);
        for (const c of candles) {
          const date = c.time.slice(0, 10);
          if (date < fromIso || date > toIso) continue;
          rawPoints.push({
            date,
            close: c.close,
            open: c.open,
            high: c.high,
            low: c.low,
            volume: c.volume,
            amount: null,
          });
        }
        if (rawPoints.length > 0) source = 'sina.daily';
      } catch {
        // Fall through to Tencent chunks
      }
    }

    // 2. Tencent date-chunked daily history (CN / HK / US indices)
    if (rawPoints.length === 0) {
      const target = toTencentChartTarget(indexId);
      const chunks = buildTwoYearDateChunks(fromIso, toIso);
      for (const sym of target.symbols) {
        const chunkResults = await Promise.all(
          chunks.map(async (chunk) => {
            try {
              const url =
                `${TENCENT_IFZQ_BASE}/newfqkline/get?param=` +
                `${encodeURIComponent(sym)},day,${chunk.start},${chunk.end},640,`;
              const doc = await this.http.getJson<Record<string, unknown>>(url, {
                referer: 'https://gu.qq.com/',
                timeoutMs: 7000,
              });
              return parseTencentFqKline(doc, sym, 'day', 'none');
            } catch {
              return [];
            }
          }),
        );
        for (const list of chunkResults) {
          for (const c of list) {
            const date = c.time.slice(0, 10);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < fromIso || date > toIso) continue;
            rawPoints.push({
              date,
              close: c.close,
              open: c.open,
              high: c.high,
              low: c.low,
              volume: c.volume,
              amount: c.amount > 0 ? c.amount : null,
              isPartial: date === todayChina && shanghaiHour < 15,
            });
          }
        }
        if (rawPoints.length > 0) break;
      }
    }

    if (rawPoints.length === 0) return null;
    const normalized = normalizeIndexSeries(rawPoints);
    if (normalized.points.length === 0) return null;
    return {
      instrumentId: instrument.id,
      points: normalized.points,
      source,
      observedAtUtc,
      dataThrough: normalized.points[normalized.points.length - 1].date,
      schemaVersion: 1,
      isCalendarVerified: true,
    };
  }

  async searchCandidates(query: string): Promise<IndexCandidate[]> {
    const trimmed = query.trim();
    const localMatches = searchLocalVerifiedIndices(trimmed);
    if (trimmed.length < 2) {
      return localMatches;
    }

    try {
      const url =
        'https://search-codetable.eastmoney.com/codetable/search/web' +
        `?client=web&clientType=webSuggest&clientVersion=lastest&keyword=${encodeURIComponent(trimmed)}&pageIndex=1&pageSize=20&securityFilter=`;
      const doc = await this.http.getJson<Record<string, unknown>>(url, {
        referer: 'https://quote.eastmoney.com/',
        timeoutMs: 7000,
      });
      const rows = Array.isArray(doc.result) ? (doc.result as Record<string, unknown>[]) : [];

      const byKey = new Map<string, IndexCandidate>();
      for (const item of localMatches) byKey.set(item.key, item);

      for (const row of rows) {
        if (String(row.securityTypeName ?? '') !== '指数') {
          continue;
        }
        const code = String(row.code ?? '').trim();
        const name = String(row.shortName ?? '').trim();
        const market = String(row.market ?? '').trim();
        if (!code || !name || !['0', '1', '2', '100', '124'].includes(market)) {
          continue;
        }
        const verified = ALL_VERIFIED_INDICES.find(
          (d) =>
            d.code.toUpperCase() === code.toUpperCase() &&
            d.historyRoute?.provider === 'eastmoney.daily' &&
            String(d.historyRoute?.market) === market,
        );
        if (verified) {
          byKey.set(verified.id, {
            key: verified.id,
            code: verified.code,
            name: verified.nameZh,
            kind: verified.kind,
            definition: verified,
            failureCode: null,
            canVerify: true,
          });
        } else {
          const unsupportedKey = `unsupported:${market}:${code}`;
          if (!byKey.has(unsupportedKey)) {
            byKey.set(unsupportedKey, {
              key: unsupportedKey,
              code,
              name,
              kind: null,
              definition: null,
              failureCode: 'unverified-basis',
              canVerify: false,
            });
          }
        }
      }
      return Array.from(byKey.values()).slice(0, 24);
    } catch {
      return localMatches;
    }
  }

  async verifyCandidate(candidateKey: string): Promise<IndexVerification> {
    const def = findVerifiedIndex(candidateKey);
    if (!def) {
      throw new Error('该指数未在官方核验身份清单内，无法确认收益口径，暂不支持加入目录。');
    }
    const todayIso = getChinaTodayIso();
    const snapshot = await this.fetchHistoryCore(def, def.defaultStart, todayIso);
    const verifiedAtUtc = new Date().toISOString();
    const candidate: IndexCandidate = {
      key: def.id,
      code: def.code,
      name: def.nameZh,
      kind: def.kind,
      definition: def,
      failureCode: null,
      canVerify: true,
    };
    const entry = {
      instrumentId: def.id,
      definitionFingerprint: computeIndexFingerprint(def.id),
      verifiedAtUtc,
      historyStart: snapshot.points[0].date,
      historyEnd: snapshot.dataThrough,
      sampleCount: snapshot.points.length,
      hasOhlc: snapshot.points.every(
        (p) => (p.open ?? 0) > 0 && (p.high ?? 0) > 0 && (p.low ?? 0) > 0,
      ),
    };
    await this.storage.writeIndexAnalysisCache(snapshot);
    return { candidate, snapshot, verifiedAtUtc, entry };
  }
}
