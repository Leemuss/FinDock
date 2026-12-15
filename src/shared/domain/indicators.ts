import { Candle } from '../types';

export interface MaValue {
  ma5: number | null;
  ma10: number | null;
  ma20: number | null;
  ma60: number | null;
}

export interface BollValue {
  mid: number | null;
  upper: number | null;
  lower: number | null;
}

export interface KdjValue {
  k: number;
  d: number;
  j: number;
}

export interface MacdValue {
  dif: number;
  dea: number;
  histogram: number;
}

export interface RsiValue {
  rsi6: number | null;
  rsi12: number | null;
  rsi24: number | null;
}

export interface PreparedCandleIndicators {
  candles: Candle[];
  ma: MaValue[];
  boll: BollValue[];
  macd: MacdValue[];
  kdj: KdjValue[];
  rsi: RsiValue[];
}

export function calculateSmaSeries(values: ReadonlyArray<number>, period: number): Array<number | null> {
  const result: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length === 0) return result;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) {
      sum -= values[i - period];
    }
    if (i >= period - 1) {
      result[i] = sum / period;
    }
  }
  return result;
}

export function calculateMa(candles: ReadonlyArray<Candle>): MaValue[] {
  const closes = candles.map((c) => c.close);
  const ma5 = calculateSmaSeries(closes, 5);
  const ma10 = calculateSmaSeries(closes, 10);
  const ma20 = calculateSmaSeries(closes, 20);
  const ma60 = calculateSmaSeries(closes, 60);
  return candles.map((_, i) => ({
    ma5: ma5[i],
    ma10: ma10[i],
    ma20: ma20[i],
    ma60: ma60[i],
  }));
}

export function calculateBoll(
  candles: ReadonlyArray<Candle>,
  period = 20,
  multiplier = 2,
): BollValue[] {
  const result: BollValue[] = new Array(candles.length);
  for (let i = 0; i < candles.length; i++) {
    if (i < period - 1) {
      result[i] = { mid: null, upper: null, lower: null };
      continue;
    }
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      sum += candles[j].close;
    }
    const mid = sum / period;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = candles[j].close - mid;
      variance += diff * diff;
    }
    const std = Math.sqrt(variance / period);
    result[i] = {
      mid,
      upper: mid + multiplier * std,
      lower: mid - multiplier * std,
    };
  }
  return result;
}

/**
 * Deterministic KDJ (9, 3, 3) full-series calculator.
 */
export function calculateKdj(
  candles: ReadonlyArray<Candle>,
  lookback = 9,
  smoothK = 3,
  smoothD = 3,
): KdjValue[] {
  if (candles.length === 0) return [];
  const safeLookback = Math.max(1, lookback);
  const safeSmoothK = Math.max(1, smoothK);
  const safeSmoothD = Math.max(1, smoothD);
  const values: KdjValue[] = new Array(candles.length);
  let k = 50;
  let d = 50;

  for (let i = 0; i < candles.length; i++) {
    const start = Math.max(0, i - safeLookback + 1);
    let high = -Infinity;
    let low = Infinity;
    for (let j = start; j <= i; j++) {
      if (candles[j].high > high) high = candles[j].high;
      if (candles[j].low < low) low = candles[j].low;
    }
    const rsv =
      high <= low
        ? 50
        : Math.max(0, Math.min(100, ((candles[i].close - low) / (high - low)) * 100));
    k = ((safeSmoothK - 1) * k + rsv) / safeSmoothK;
    d = ((safeSmoothD - 1) * d + k) / safeSmoothD;
    values[i] = { k, d, j: 3 * k - 2 * d };
  }
  return values;
}

/**
 * Deterministic MACD (12, 26, 9) full-series calculator.
 */
export function calculateMacd(
  candles: ReadonlyArray<Candle>,
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9,
): MacdValue[] {
  if (candles.length === 0) return [];
  const safeFast = Math.max(1, fastPeriod);
  const safeSlow = Math.max(safeFast, slowPeriod);
  const safeSignal = Math.max(1, signalPeriod);
  const values: MacdValue[] = new Array(candles.length);
  let emaFast = candles[0].close;
  let emaSlow = candles[0].close;
  let signal = 0;
  const fastAlpha = 2 / (safeFast + 1);
  const slowAlpha = 2 / (safeSlow + 1);
  const signalAlpha = 2 / (safeSignal + 1);

  for (let i = 0; i < candles.length; i++) {
    const close = candles[i].close;
    emaFast = close * fastAlpha + emaFast * (1 - fastAlpha);
    emaSlow = close * slowAlpha + emaSlow * (1 - slowAlpha);
    const dif = emaFast - emaSlow;
    signal = dif * signalAlpha + signal * (1 - signalAlpha);
    values[i] = { dif, dea: signal, histogram: (dif - signal) * 2 };
  }
  return values;
}

function calculateSingleRsi(closes: ReadonlyArray<number>, period: number): Array<number | null> {
  const result: Array<number | null> = new Array(closes.length).fill(null);
  if (closes.length <= period || period <= 0) return result;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const delta = closes[i] - closes[i - 1];
    if (delta >= 0) avgGain += delta;
    else avgLoss -= delta;
  }
  avgGain /= period;
  avgLoss /= period;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const delta = closes[i] - closes[i - 1];
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = avgLoss === 0 ? (avgGain === 0 ? 50 : 100) : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return result;
}

export function calculateRsi(candles: ReadonlyArray<Candle>): RsiValue[] {
  const closes = candles.map((c) => c.close);
  const rsi6 = calculateSingleRsi(closes, 6);
  const rsi12 = calculateSingleRsi(closes, 12);
  const rsi24 = calculateSingleRsi(closes, 24);
  return candles.map((_, i) => ({
    rsi6: rsi6[i],
    rsi12: rsi12[i],
    rsi24: rsi24[i],
  }));
}

/**
 * Computes all indicator series once on the full loaded candle sequence so
 * viewport zoom/pan never alters historical indicator readouts.
 */
export function prepareCandleIndicators(candles: ReadonlyArray<Candle>): PreparedCandleIndicators {
  const clean = candles.filter(
    (c) =>
      c.time &&
      Number.isFinite(c.open) &&
      Number.isFinite(c.close) &&
      Number.isFinite(c.high) &&
      Number.isFinite(c.low) &&
      c.close > 0,
  );
  return {
    candles: clean,
    ma: calculateMa(clean),
    boll: calculateBoll(clean),
    macd: calculateMacd(clean),
    kdj: calculateKdj(clean),
    rsi: calculateRsi(clean),
  };
}
