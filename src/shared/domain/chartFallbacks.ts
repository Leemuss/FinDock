import { AdjustMode, Candle, IntradayPoint, IntradaySeries } from '../types';
import {
  normalizeAshareCode,
  tryGetGlobalSecId,
  tryGetIndexSecId,
} from './assetIdentifier';

export const TENCENT_IFZQ_BASE = 'https://proxy.finance.qq.com/ifzqgtimg/appstock/app';
export const TENCENT_IFZQ_BACKUP_BASE = 'https://ifzq.gtimg.cn/appstock/app';

export type ChartFallbackMarketKind = 'cn-stock' | 'cn-index' | 'hk' | 'us' | 'other';

export interface TencentChartTarget {
  symbols: string[];
  marketKind: ChartFallbackMarketKind;
  isIndex: boolean;
}

function toNum(v: unknown, fallback = 0): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
  if (typeof v === 'string') {
    const cleaned = v.replace(/,/g, '').trim();
    if (!cleaned || cleaned === '-') return fallback;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function formatCompactDate(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 8) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  return raw;
}

function formatCompactMinute(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 12) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)} ${digits.slice(8, 10)}:${digits.slice(10, 12)}`;
  }
  if (digits.length >= 8) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  return raw.replace(/:00$/, '');
}

function formatHhmm(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 4) {
    return `${digits.slice(0, 2)}:${digits.slice(2, 4)}`;
  }
  return raw;
}

const US_INDEX_TO_TENCENT: Record<string, string> = {
  DJIA: 'us.DJI',
  DJI: 'us.DJI',
  SPX: 'us.INX',
  INX: 'us.INX',
  NDX: 'us.IXIC',
  IXIC: 'us.IXIC',
  NDX100: 'us.NDX',
};

const US_INDEX_TO_SINA: Record<string, string> = {
  DJIA: '.DJI',
  DJI: '.DJI',
  SPX: '.INX',
  INX: '.INX',
  NDX: '.IXIC',
  IXIC: '.IXIC',
  NDX100: '.NDX',
};

const HK_INDEX_CODES = new Set(['HSI', 'HSCEI', 'HSTECH', 'HSCCI']);

/**
 * Maps any FinDock asset identifier (A-share, ETF, index:*, global:*) into
 * ordered Tencent ifzq candidate symbols and market classification.
 */
export function toTencentChartTarget(identifier: string): TencentChartTarget {
  const indexSecId = tryGetIndexSecId(identifier);
  if (indexSecId) {
    const dot = indexSecId.indexOf('.');
    const market = dot >= 0 ? indexSecId.slice(0, dot) : '';
    const code = dot >= 0 ? indexSecId.slice(dot + 1) : indexSecId;
    const upper = code.toUpperCase();
    if (market === '1' && /^\d{6}$/.test(code)) {
      return { symbols: [`sh${code}`], marketKind: 'cn-index', isIndex: true };
    }
    if (market === '0' && /^\d{6}$/.test(code)) {
      return { symbols: [`sz${code}`], marketKind: 'cn-index', isIndex: true };
    }
    if (market === '2' && /^\d{6}$/.test(code)) {
      return { symbols: [`sh${code}`, `sz${code}`], marketKind: 'cn-index', isIndex: true };
    }
    if (US_INDEX_TO_TENCENT[upper]) {
      return { symbols: [US_INDEX_TO_TENCENT[upper]], marketKind: 'us', isIndex: true };
    }
    if (HK_INDEX_CODES.has(upper) || market === '124') {
      return { symbols: [`hk${upper}`], marketKind: 'hk', isIndex: true };
    }
    return { symbols: [], marketKind: 'other', isIndex: true };
  }

  const globalSecId = tryGetGlobalSecId(identifier);
  if (globalSecId) {
    const dot = globalSecId.indexOf('.');
    const market = Number(dot >= 0 ? globalSecId.slice(0, dot) : globalSecId);
    const rawCode = dot >= 0 ? globalSecId.slice(dot + 1) : '';
    const upper = rawCode.toUpperCase();

    if (market === 116 || market === 128) {
      const padded = /^\d+$/.test(rawCode) ? rawCode.padStart(5, '0') : rawCode;
      return { symbols: [`hk${padded}`], marketKind: 'hk', isIndex: false };
    }
    if (market === 105) {
      return { symbols: [`us${upper}.OQ`, `us${upper}`], marketKind: 'us', isIndex: false };
    }
    if (market === 106) {
      return { symbols: [`us${upper}.N`, `us${upper}`], marketKind: 'us', isIndex: false };
    }
    if (market === 107) {
      return { symbols: [`us${upper}.AM`, `us${upper}`], marketKind: 'us', isIndex: false };
    }
    if (market === 153) {
      return { symbols: [`us${upper}.OQ`, `us${upper}`], marketKind: 'us', isIndex: false };
    }
    if (market === 1 && /^\d{6}$/.test(rawCode)) {
      return { symbols: [`sh${rawCode}`], marketKind: 'cn-stock', isIndex: false };
    }
    if (market === 0 && /^\d{6}$/.test(rawCode)) {
      const prefix =
        rawCode.startsWith('920') || rawCode.startsWith('8') || rawCode.startsWith('4') ? 'bj' : 'sz';
      return { symbols: [`${prefix}${rawCode}`], marketKind: 'cn-stock', isIndex: false };
    }
    return { symbols: [], marketKind: 'other', isIndex: false };
  }

  const aCode = normalizeAshareCode(identifier);
  if (aCode) {
    if (aCode.startsWith('920') || aCode.startsWith('8') || aCode.startsWith('4')) {
      return { symbols: [`bj${aCode}`], marketKind: 'cn-stock', isIndex: false };
    }
    if (aCode.startsWith('6') || aCode.startsWith('5') || aCode.startsWith('9') || aCode.startsWith('11')) {
      return { symbols: [`sh${aCode}`], marketKind: 'cn-stock', isIndex: false };
    }
    return { symbols: [`sz${aCode}`], marketKind: 'cn-stock', isIndex: false };
  }

  return { symbols: [], marketKind: 'other', isIndex: false };
}

export function toSinaCnSymbol(identifier: string): string | null {
  const target = toTencentChartTarget(identifier);
  if (target.marketKind === 'cn-stock' || target.marketKind === 'cn-index') {
    return target.symbols[0] ?? null;
  }
  return null;
}

export function toSinaUsSymbol(identifier: string): string | null {
  const indexSecId = tryGetIndexSecId(identifier);
  if (indexSecId) {
    const dot = indexSecId.indexOf('.');
    const code = (dot >= 0 ? indexSecId.slice(dot + 1) : indexSecId).toUpperCase();
    return US_INDEX_TO_SINA[code] ?? null;
  }
  const globalSecId = tryGetGlobalSecId(identifier);
  if (globalSecId) {
    const dot = globalSecId.indexOf('.');
    const market = Number(dot >= 0 ? globalSecId.slice(0, dot) : globalSecId);
    const code = (dot >= 0 ? globalSecId.slice(dot + 1) : '').toUpperCase();
    if ([105, 106, 107, 153].includes(market) && code) {
      return code;
    }
  }
  return null;
}

function dedupeAndSortCandles(candles: Candle[]): Candle[] {
  const map = new Map<string, Candle>();
  for (const c of candles) {
    if (!c.time || c.close <= 0 || c.high <= 0 || c.low <= 0) continue;
    map.set(c.time, c);
  }
  return Array.from(map.values()).sort((a, b) => a.time.localeCompare(b.time));
}

export function parseTencentFqKline(
  doc: Record<string, unknown>,
  sym: string,
  basePeriod: 'day' | 'week' | 'month',
  adjust: AdjustMode,
): Candle[] {
  const dataRoot = doc.data as Record<string, unknown> | undefined;
  const entry = (dataRoot?.[sym] ?? Object.values(dataRoot ?? {})[0]) as
    | Record<string, unknown>
    | undefined;
  if (!entry || typeof entry !== 'object') return [];

  const keyOrder =
    adjust === 'qfq'
      ? [`qfq${basePeriod}`, basePeriod]
      : adjust === 'hfq'
        ? [`hfq${basePeriod}`, basePeriod]
        : [basePeriod, `qfq${basePeriod}`];

  let rows: unknown[] = [];
  for (const key of keyOrder) {
    if (Array.isArray(entry[key]) && (entry[key] as unknown[]).length > 0) {
      rows = entry[key] as unknown[];
      break;
    }
  }
  if (rows.length === 0) return [];

  const candles: Candle[] = [];
  for (const item of rows) {
    if (!Array.isArray(item) || item.length < 5) continue;
    const time = String(item[0] ?? '').trim();
    const open = toNum(item[1]);
    const close = toNum(item[2]);
    const high = toNum(item[3]);
    const low = toNum(item[4]);
    const volume = item.length > 5 ? toNum(item[5]) : 0;
    const amount = item.length > 8 && typeof item[8] !== 'object' ? toNum(item[8]) : 0;
    if (!time || close <= 0 || high <= 0 || low <= 0) continue;
    candles.push({
      time,
      open: open > 0 ? open : close,
      close,
      high,
      low,
      volume,
      amount,
      turnoverRate: 0,
    });
  }
  return dedupeAndSortCandles(candles);
}

export function parseTencentMkline(
  doc: Record<string, unknown>,
  sym: string,
  periodKey: 'm5' | 'm15' | 'm30' | 'm60',
): Candle[] {
  const dataRoot = doc.data as Record<string, unknown> | undefined;
  const entry = (dataRoot?.[sym] ?? Object.values(dataRoot ?? {})[0]) as
    | Record<string, unknown>
    | undefined;
  if (!entry || typeof entry !== 'object') return [];

  const rows = Array.isArray(entry[periodKey]) ? (entry[periodKey] as unknown[]) : [];
  const candles: Candle[] = [];
  for (const item of rows) {
    if (!Array.isArray(item) || item.length < 5) continue;
    const time = formatCompactMinute(String(item[0] ?? ''));
    const open = toNum(item[1]);
    const close = toNum(item[2]);
    const high = toNum(item[3]);
    const low = toNum(item[4]);
    const volume = item.length > 5 ? toNum(item[5]) : 0;
    if (!time || close <= 0 || high <= 0 || low <= 0) continue;
    candles.push({
      time,
      open: open > 0 ? open : close,
      close,
      high,
      low,
      volume,
      amount: 0,
      turnoverRate: 0,
    });
  }
  return dedupeAndSortCandles(candles);
}

export function parseSinaCnKline(raw: unknown): Candle[] {
  if (!Array.isArray(raw)) return [];
  const candles: Candle[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawDay = String(rec.day ?? '').trim();
    const time = rawDay.length === 19 && rawDay.endsWith(':00') ? rawDay.slice(0, 16) : rawDay;
    const open = toNum(rec.open);
    const high = toNum(rec.high);
    const low = toNum(rec.low);
    const close = toNum(rec.close);
    const volume = toNum(rec.volume);
    if (!time || close <= 0 || high <= 0 || low <= 0) continue;
    candles.push({
      time,
      open: open > 0 ? open : close,
      close,
      high,
      low,
      volume,
      amount: 0,
      turnoverRate: 0,
    });
  }
  return dedupeAndSortCandles(candles);
}

export function parseSinaUsKline(raw: unknown): Candle[] {
  if (!Array.isArray(raw)) return [];
  const candles: Candle[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawD = String(rec.d ?? '').trim();
    const time = rawD.length === 19 && rawD.endsWith(':00') ? rawD.slice(0, 16) : rawD;
    const open = toNum(rec.o);
    const high = toNum(rec.h);
    const low = toNum(rec.l);
    const close = toNum(rec.c);
    const volume = toNum(rec.v);
    if (!time || close <= 0 || high <= 0 || low <= 0) continue;
    candles.push({
      time,
      open: open > 0 ? open : close,
      close,
      high,
      low,
      volume,
      amount: 0,
      turnoverRate: 0,
    });
  }
  return dedupeAndSortCandles(candles);
}

function getIsoWeekKey(dateStr: string): string {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const day = d.getUTCDay() || 7; // Mon=1..Sun=7
  d.setUTCDate(d.getUTCDate() - day + 1);
  return d.toISOString().slice(0, 10);
}

export function aggregateCandlesByPeriod(
  candles: Candle[],
  target: 'week' | 'month' | 'quarter' | 'halfYear' | 'year',
): Candle[] {
  if (candles.length === 0) return [];
  const sorted = dedupeAndSortCandles(candles);
  const buckets = new Map<string, Candle>();

  for (const c of sorted) {
    const y = c.time.slice(0, 4);
    const mo = Number(c.time.slice(5, 7)) || 1;
    let key: string;
    if (target === 'week') {
      key = getIsoWeekKey(c.time);
    } else if (target === 'month') {
      key = `${y}-${String(mo).padStart(2, '0')}`;
    } else if (target === 'quarter') {
      key = `${y}-Q${Math.floor((mo - 1) / 3) + 1}`;
    } else if (target === 'halfYear') {
      key = `${y}-H${mo <= 6 ? 1 : 2}`;
    } else {
      key = y;
    }

    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, { ...c });
    } else {
      existing.time = c.time;
      existing.close = c.close;
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.volume += c.volume;
      existing.amount += c.amount;
      existing.turnoverRate += c.turnoverRate;
    }
  }
  return Array.from(buckets.values());
}

export function parseTencentIntraday(
  doc: Record<string, unknown>,
  sym: string,
  days: 1 | 5,
  isIndex: boolean,
): IntradaySeries {
  const dataRoot = doc.data as Record<string, unknown> | undefined;
  const entry = (dataRoot?.[sym] ?? Object.values(dataRoot ?? {})[0]) as
    | Record<string, unknown>
    | undefined;
  if (!entry || typeof entry !== 'object') {
    return { previousClose: 0, points: [] };
  }

  const qtMap = entry.qt as Record<string, unknown> | undefined;
  const qtArr = Array.isArray(qtMap?.[sym]) ? (qtMap![sym] as unknown[]) : [];
  const qtPreClose = qtArr.length > 4 ? toNum(qtArr[4]) : 0;

  interface DayBucket {
    date: string;
    prec: number;
    rows: string[];
  }
  const buckets: DayBucket[] = [];

  if (Array.isArray(entry.data)) {
    for (const item of entry.data as Record<string, unknown>[]) {
      if (!item || typeof item !== 'object') continue;
      const rawDate = String(item.date ?? '').trim();
      const rows = Array.isArray(item.data) ? (item.data as string[]) : [];
      if (!rawDate || rows.length === 0) continue;
      buckets.push({
        date: formatCompactDate(rawDate),
        prec: toNum(item.prec),
        rows,
      });
    }
  } else if (entry.data && typeof entry.data === 'object') {
    const single = entry.data as Record<string, unknown>;
    const rawDate = String(single.date ?? '').trim();
    const rows = Array.isArray(single.data) ? (single.data as string[]) : [];
    if (rows.length > 0) {
      buckets.push({
        date: rawDate ? formatCompactDate(rawDate) : new Date().toISOString().slice(0, 10),
        prec: qtPreClose,
        rows,
      });
    }
  }

  if (buckets.length === 0) {
    return { previousClose: qtPreClose, points: [] };
  }

  // Sort chronologically (oldest -> newest) and keep the latest `days` sessions
  buckets.sort((a, b) => a.date.localeCompare(b.date));
  const selected = buckets.slice(-days);

  const baselinePreClose =
    selected[0].prec > 0
      ? selected[0].prec
      : qtPreClose > 0
        ? qtPreClose
        : 0;

  const points: IntradayPoint[] = [];
  for (const bucket of selected) {
    let prevCumVol = 0;
    let prevCumAmt = 0;
    let runningPxVol = 0;
    let runningVol = 0;
    let runningPxSum = 0;
    let runningCount = 0;

    for (const row of bucket.rows) {
      if (typeof row !== 'string') continue;
      const parts = row.trim().split(/\s+/);
      if (parts.length < 2) continue;
      const hhmm = formatHhmm(parts[0]);
      const price = toNum(parts[1]);
      if (price <= 0) continue;

      const cumVol = parts.length > 2 ? toNum(parts[2]) : 0;
      const cumAmt = parts.length > 3 ? toNum(parts[3]) : 0;
      const deltaVol = Math.max(0, cumVol - prevCumVol);
      const deltaAmt = Math.max(0, cumAmt - prevCumAmt);
      if (cumVol >= prevCumVol) prevCumVol = cumVol;
      if (cumAmt >= prevCumAmt) prevCumAmt = cumAmt;

      runningPxVol += price * deltaVol;
      runningVol += deltaVol;
      runningPxSum += price;
      runningCount += 1;

      let avg = price;
      if (!isIndex && cumAmt > 0 && cumVol > 0) {
        const direct = cumAmt / cumVol;
        const perHand = cumAmt / (cumVol * 100);
        if (direct >= price * 0.5 && direct <= price * 2.0) {
          avg = direct;
        } else if (perHand >= price * 0.5 && perHand <= price * 2.0) {
          avg = perHand;
        } else if (runningVol > 0) {
          avg = runningPxVol / runningVol;
        } else {
          avg = runningPxSum / runningCount;
        }
      } else if (runningVol > 0) {
        avg = runningPxVol / runningVol;
      } else if (runningCount > 0) {
        avg = runningPxSum / runningCount;
      }

      const refClose = baselinePreClose > 0 ? baselinePreClose : price;
      const change = price - refClose;
      const changePercent = refClose > 0 ? (change / refClose) * 100 : 0;

      points.push({
        time: `${bucket.date} ${hhmm}`,
        price,
        change,
        changePercent,
        averagePrice: Number(avg.toFixed(4)),
        volume: deltaVol,
        amount: deltaAmt,
      });
    }
  }

  const finalPreClose = baselinePreClose > 0 ? baselinePreClose : (points[0]?.price ?? 0);
  return { previousClose: finalPreClose, points };
}

export function aggregateIntradayToMinuteCandles(
  series: IntradaySeries,
  stepMinutes: 1 | 5 | 15 | 30 | 60,
): Candle[] {
  if (!series.points.length) return [];
  const buckets = new Map<string, Candle>();

  for (const pt of series.points) {
    const m = pt.time.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}):(\d{2})/);
    if (!m || pt.price <= 0) continue;
    const date = m[1];
    const totalMin = Number(m[2]) * 60 + Number(m[3]);
    const bucketIdx = Math.floor(totalMin / stepMinutes);
    const key = `${date}|${bucketIdx}`;

    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, {
        time: pt.time,
        open: pt.price,
        close: pt.price,
        high: pt.price,
        low: pt.price,
        volume: pt.volume,
        amount: pt.amount,
        turnoverRate: 0,
      });
    } else {
      existing.time = pt.time;
      existing.close = pt.price;
      existing.high = Math.max(existing.high, pt.price);
      existing.low = Math.min(existing.low, pt.price);
      existing.volume += pt.volume;
      existing.amount += pt.amount;
    }
  }
  return Array.from(buckets.values());
}

/**
 * Splits a multi-year ISO date interval into <= 2-year chunks so Tencent
 * newfqkline (640-bar cap per request) can assemble 5-10+ year continuous series.
 */
export function buildTwoYearDateChunks(
  fromIso: string,
  toIso: string,
): Array<{ start: string; end: string }> {
  const startYear = Number(fromIso.slice(0, 4));
  const endYear = Number(toIso.slice(0, 4));
  if (!Number.isFinite(startYear) || !Number.isFinite(endYear) || startYear > endYear) {
    return [{ start: fromIso, end: toIso }];
  }
  const chunks: Array<{ start: string; end: string }> = [];
  for (let y = startYear; y <= endYear; y += 2) {
    const chunkStart = y === startYear ? fromIso : `${y}-01-01`;
    const chunkEndYear = Math.min(endYear, y + 1);
    const chunkEnd = chunkEndYear === endYear ? toIso : `${chunkEndYear}-12-31`;
    chunks.push({ start: chunkStart, end: chunkEnd });
  }
  return chunks;
}
