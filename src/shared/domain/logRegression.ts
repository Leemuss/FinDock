import {
  IndexAnalysisPeriod,
  IndexAnalysisRange,
  IndexChannelZone,
  IndexRegressionChartModel,
  IndexSeriesPoint,
  LocalChannelResult,
  LogRegressionResult,
  RegressionChannelPoint,
  RegressionPosition,
  SecurityAnalysisKind,
} from '../types';

export const BAND_MULTIPLIER = 1.5;

const MS_PER_DAY = 86_400_000;

export function isIsoDate(date: string | null | undefined): date is string {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date);
}

export function isoDateToDayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function dayNumberToIsoDate(dayNumber: number): string {
  const dt = new Date(dayNumber * MS_PER_DAY);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getChinaTodayIso(now: Date = new Date()): string {
  const shanghaiMs = now.getTime() + 8 * 3600_000;
  const dt = new Date(shanghaiMs);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addYearsIso(date: string, years: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const targetYear = y + years;
  const maxDay = new Date(Date.UTC(targetYear, m, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDay);
  return `${targetYear}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function addMonthsIso(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const totalMonths = y * 12 + (m - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDay);
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function addDaysIso(date: string, days: number): string {
  return dayNumberToIsoDate(isoDateToDayNumber(date) + days);
}

export function dayOfWeekIso(date: string): number {
  // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export interface IndexNormalizationResult {
  points: IndexSeriesPoint[];
  accepted: number;
  rejected: number;
  duplicates: number;
}

export function normalizeIndexSeries(input: ReadonlyArray<IndexSeriesPoint>): IndexNormalizationResult {
  const byDate = new Map<string, IndexSeriesPoint>();
  let rejected = 0;
  let duplicates = 0;

  const positive = (v: number | null | undefined): number | null =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
  const nonNegative = (v: number | null | undefined): number | null =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

  for (const p of input) {
    if (!isIsoDate(p.date) || !Number.isFinite(p.close) || p.close <= 0) {
      rejected++;
      continue;
    }
    if (byDate.has(p.date)) duplicates++;
    let open = positive(p.open);
    let high = positive(p.high);
    let low = positive(p.low);
    if (
      high !== null &&
      low !== null &&
      (high < low || high < p.close || low > p.close || (open !== null && (high < open || low > open)))
    ) {
      open = null;
      high = null;
      low = null;
    }
    byDate.set(p.date, {
      date: p.date,
      close: p.close,
      open,
      high,
      low,
      volume: nonNegative(p.volume),
      amount: nonNegative(p.amount),
      isPartial: Boolean(p.isPartial),
    });
  }

  const points = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  return { points, accepted: points.length, rejected, duplicates };
}

export function aggregateIndexPeriod(
  input: ReadonlyArray<IndexSeriesPoint>,
  period: IndexAnalysisPeriod,
  todayIso: string,
): IndexSeriesPoint[] {
  const points = normalizeIndexSeries(input).points;
  if (period === 'day') return points;

  const bucketKey = (date: string): string => {
    if (period === 'week') {
      const dow = dayOfWeekIso(date);
      const offsetToMonday = (dow + 6) % 7;
      return addDaysIso(date, -offsetToMonday);
    }
    return `${date.slice(0, 7)}-01`;
  };

  const groups = new Map<string, IndexSeriesPoint[]>();
  for (const p of points) {
    const key = bucketKey(p.date);
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  }

  const todayKey = bucketKey(todayIso);
  const full = (
    items: IndexSeriesPoint[],
    pick: (p: IndexSeriesPoint) => number | null | undefined,
    agg: (vals: number[]) => number,
  ): number | null => {
    const vals: number[] = [];
    for (const item of items) {
      const v = pick(item);
      if (v === null || v === undefined || !Number.isFinite(v)) return null;
      vals.push(v);
    }
    return vals.length > 0 ? agg(vals) : null;
  };

  const result: IndexSeriesPoint[] = [];
  for (const [key, items] of groups.entries()) {
    const last = items[items.length - 1];
    const periodEnd =
      period === 'week' ? addDaysIso(key, 4) : addDaysIso(addMonthsIso(key, 1), -1);
    result.push({
      date: last.date,
      close: last.close,
      open: full(items, (p) => p.open, (v) => v[0]),
      high: full(items, (p) => p.high, (v) => Math.max(...v)),
      low: full(items, (p) => p.low, (v) => Math.min(...v)),
      volume: full(items, (p) => p.volume, (v) => v.reduce((a, b) => a + b, 0)),
      amount: full(items, (p) => p.amount, (v) => v.reduce((a, b) => a + b, 0)),
      isPartial: items.some((p) => p.isPartial) || (periodEnd > todayIso && todayKey === key),
    });
  }

  return result;
}

export function computeRegressionPosition(
  point: RegressionChannelPoint,
  sigma: number,
): RegressionPosition {
  return {
    deviation: point.actual / point.middle - 1,
    zScore: sigma > 0 ? Math.log(point.actual / point.middle) / sigma : null,
    channelPosition:
      sigma > 0
        ? (Math.log(point.actual) - Math.log(point.lower)) / (2 * BAND_MULTIPLIER * sigma)
        : null,
    upperDistance: point.upper / point.actual - 1,
    lowerDistance: point.lower / point.actual - 1,
  };
}

function unavailableRegression(failureCode: string): LogRegressionResult {
  return {
    isAvailable: false,
    failureCode,
    slope: 0,
    intercept: 0,
    sigma: 0,
    annualizedReturn: 0,
    monthlyReturn: null,
    weeklyReturn: null,
    points: [],
    latest: null,
  };
}

/**
 * Calendar-day natural-log linear regression channel calculator.
 * ln(close) = intercept + slope * calendarDays; population residual std dev sigma; bands ±1.5σ.
 */
export function calculateLogRegression(input: ReadonlyArray<IndexSeriesPoint>): LogRegressionResult {
  const points = normalizeIndexSeries(input).points;
  if (points.length < 20) return unavailableRegression('insufficient-samples');

  const origin = isoDateToDayNumber(points[0].date);
  const x = points.map((p) => isoDateToDayNumber(p.date) - origin);
  const y = points.map((p) => Math.log(p.close));
  const meanX = x.reduce((a, b) => a + b, 0) / x.length;
  const meanY = y.reduce((a, b) => a + b, 0) / y.length;

  let xx = 0;
  let xy = 0;
  for (let i = 0; i < x.length; i++) {
    const dx = x[i] - meanX;
    xx += dx * dx;
    xy += dx * (y[i] - meanY);
  }
  if (xx <= 0) return unavailableRegression('zero-span');

  const slope = xy / xx;
  const intercept = meanY - slope * meanX;
  const residuals = y.map((v, i) => v - (intercept + slope * x[i]));
  const residualMean = residuals.reduce((a, b) => a + b, 0) / residuals.length;
  let sumSq = 0;
  for (const r of residuals) {
    const d = r - residualMean;
    sumSq += d * d;
  }
  let sigma = Math.sqrt(sumSq / points.length);
  if (sigma < 1e-12) sigma = 0;

  const annualizedReturn = Math.exp(slope * 365) - 1;
  const monthlyVal = Math.exp((slope * 365) / 12) - 1;
  const weeklyVal = Math.exp(slope * 7) - 1;

  const channels: RegressionChannelPoint[] = points.map((p, i) => {
    const fit = intercept + slope * x[i];
    return {
      date: p.date,
      actual: p.close,
      middle: Math.exp(fit),
      upper: Math.exp(fit + BAND_MULTIPLIER * sigma),
      lower: Math.exp(fit - BAND_MULTIPLIER * sigma),
    };
  });

  if (
    !Number.isFinite(annualizedReturn) ||
    channels.some((c) => !Number.isFinite(c.upper) || c.lower <= 0)
  ) {
    return unavailableRegression('nonfinite-result');
  }

  return {
    isAvailable: true,
    failureCode: null,
    slope,
    intercept,
    sigma,
    annualizedReturn,
    monthlyReturn: Number.isFinite(monthlyVal) ? monthlyVal : null,
    weeklyReturn: Number.isFinite(weeklyVal) ? weeklyVal : null,
    points: channels,
    latest: computeRegressionPosition(channels[channels.length - 1], sigma),
  };
}

function computeLogBounds(
  points: ReadonlyArray<IndexSeriesPoint>,
  channels: ReadonlyArray<RegressionChannelPoint>,
): { min: number; max: number; ticks: number[] } {
  if (points.length === 0) return { min: 0, max: 1, ticks: [] };
  const logs: number[] = [];
  for (const p of points) {
    const lo = p.low ?? p.close;
    const hi = p.high ?? p.close;
    if (Number.isFinite(lo) && lo > 0) logs.push(Math.log(lo));
    if (Number.isFinite(hi) && hi > 0) logs.push(Math.log(hi));
  }
  for (const c of channels) {
    if (Number.isFinite(c.lower) && c.lower > 0) logs.push(Math.log(c.lower));
    if (Number.isFinite(c.upper) && c.upper > 0) logs.push(Math.log(c.upper));
  }
  if (logs.length === 0) return { min: 0, max: 1, ticks: [] };
  let min = Math.min(...logs);
  let max = Math.max(...logs);
  const padding = Math.max((max - min) * 0.06, 0.005);
  min -= padding;
  max += padding;
  const ticks = [0, 1, 2, 3, 4].map((i) => Math.exp(max - ((max - min) * i) / 4));
  return { min, max, ticks };
}

export function buildRegressionChartModel(params: {
  seriesId: string;
  dailyPoints: ReadonlyArray<IndexSeriesPoint>;
  period: IndexAnalysisPeriod;
  range: IndexAnalysisRange;
  todayIso: string;
  customStart?: string | null;
  customEnd?: string | null;
  securityKind?: SecurityAnalysisKind | null;
  localChannel?: LocalChannelResult | null;
}): IndexRegressionChartModel {
  const daily = normalizeIndexSeries(params.dailyPoints).points;
  const lastDate = daily.length > 0 ? daily[daily.length - 1].date : null;
  const end = params.range === 'custom' ? (params.customEnd || lastDate) : lastDate;

  let start: string | null = null;
  if (params.range === 'custom') {
    start = params.customStart || (daily[0]?.date ?? null);
  } else if (end) {
    switch (params.range) {
      case '1m':
        start = addMonthsIso(end, -1);
        break;
      case '1y':
        start = addYearsIso(end, -1);
        break;
      case '3y':
        start = addYearsIso(end, -3);
        break;
      case '5y':
        start = addYearsIso(end, -5);
        break;
      default:
        start = daily[0]?.date ?? null;
    }
  }

  const samples =
    start && end && start <= end ? daily.filter((p) => p.date >= start! && p.date <= end!) : [];
  const regression = calculateLogRegression(samples);
  const periodPoints = aggregateIndexPeriod(samples, params.period, params.todayIso);

  const byDate = new Map<string, RegressionChannelPoint>();
  for (const cp of regression.points) byDate.set(cp.date, cp);
  const channelPoints = periodPoints
    .map((p) => byDate.get(p.date))
    .filter((cp): cp is RegressionChannelPoint => Boolean(cp));

  let localChannelPoints: Array<RegressionChannelPoint | null> = [];
  if (params.localChannel?.fit.isAvailable) {
    const aligned = periodPoints.map((p) => params.localChannel!.byDate[p.date] ?? null);
    if (aligned.some((item) => item !== null)) {
      localChannelPoints = aligned;
    }
  }

  const extraLocal = localChannelPoints.filter((c): c is RegressionChannelPoint => c !== null);
  const bounds = computeLogBounds(periodPoints, [...channelPoints, ...extraLocal]);
  const actualIntervalReturn =
    samples.length >= 2 ? samples[samples.length - 1].close / samples[0].close - 1 : null;

  return {
    instrumentId: params.seriesId,
    period: params.period,
    analysisRange: params.range,
    requestedStart: params.range === 'custom' ? (params.customStart ?? null) : null,
    requestedEnd: params.range === 'custom' ? (params.customEnd ?? null) : null,
    periodPoints,
    channelPoints,
    localChannelPoints,
    regression,
    fitStart: samples[0]?.date ?? '',
    fitEnd: samples[samples.length - 1]?.date ?? '',
    sampleCount: samples.length,
    actualIntervalReturn:
      actualIntervalReturn !== null && Number.isFinite(actualIntervalReturn)
        ? actualIntervalReturn
        : null,
    logMinimum: bounds.min,
    logMaximum: bounds.max,
    axisTicks: bounds.ticks,
    securityKind: params.securityKind ?? null,
  };
}

export function classifyChannelZone(position: number | null | undefined): IndexChannelZone {
  if (position === null || position === undefined || !Number.isFinite(position)) {
    return 'unavailable';
  }
  if (position < 0) return 'below-lower';
  if (position <= 0.1) return 'near-lower';
  if (position < 0.9) return 'inside';
  if (position <= 1) return 'near-upper';
  return 'above-upper';
}

export function isReminderZone(zone: IndexChannelZone): boolean {
  return (
    zone === 'below-lower' ||
    zone === 'near-lower' ||
    zone === 'near-upper' ||
    zone === 'above-upper'
  );
}
