import {
  MarketBreadthExchangeTotals,
  MarketBreadthQuote,
  MarketBreadthSummary,
} from '../types';

export const EMPTY_MARKET_BREADTH: MarketBreadthSummary = {
  risingCount: 0,
  fallingCount: 0,
  flatCount: 0,
  limitUpCount: 0,
  limitDownCount: 0,
  coveredCount: 0,
  source: '',
  observedAtUtc: null,
};

export function calculateBreadthFromExchangeTotals(
  exchanges: ReadonlyArray<MarketBreadthExchangeTotals>,
  limitUpCount: number,
  limitDownCount: number,
  source: string,
  observedAtUtc: string = new Date().toISOString(),
): MarketBreadthSummary {
  const byCode = new Map<string, MarketBreadthExchangeTotals>();
  for (const item of exchanges) {
    const total = item.risingCount + item.fallingCount + item.flatCount;
    if (
      item.code.trim() &&
      item.risingCount >= 0 &&
      item.fallingCount >= 0 &&
      item.flatCount >= 0 &&
      total > 0
    ) {
      byCode.set(item.code, item);
    }
  }
  const valid = Array.from(byCode.values());
  if (valid.length === 0) return EMPTY_MARKET_BREADTH;

  const risingCount = valid.reduce((sum, item) => sum + item.risingCount, 0);
  const fallingCount = valid.reduce((sum, item) => sum + item.fallingCount, 0);
  const flatCount = valid.reduce((sum, item) => sum + item.flatCount, 0);
  return {
    risingCount,
    fallingCount,
    flatCount,
    limitUpCount: Math.max(0, Math.round(limitUpCount)),
    limitDownCount: Math.max(0, Math.round(limitDownCount)),
    coveredCount: risingCount + fallingCount + flatCount,
    source,
    observedAtUtc,
  };
}

function nearlyEqual(left: number, right: number): boolean {
  return Math.abs(left - right) <= Math.max(0.001, Math.abs(right) * 0.000001);
}

export function calculateBreadthFromQuotes(
  quotes: ReadonlyArray<MarketBreadthQuote>,
  source: string,
  observedAtUtc: string = new Date().toISOString(),
): MarketBreadthSummary {
  const byCode = new Map<string, MarketBreadthQuote>();
  for (const q of quotes) {
    if (q.code.trim() && Number.isFinite(q.changePercent)) {
      byCode.set(q.code, q);
    }
  }
  const valid = Array.from(byCode.values());
  if (valid.length === 0) return EMPTY_MARKET_BREADTH;

  let rising = 0;
  let falling = 0;
  let flat = 0;
  let limitUp = 0;
  let limitDown = 0;

  for (const q of valid) {
    if (q.changePercent > 0) rising++;
    else if (q.changePercent < 0) falling++;
    else if (Math.abs(q.changePercent) < 1e-6) flat++;

    if (q.price > 0 && q.limitUpPrice > 0 && nearlyEqual(q.price, q.limitUpPrice)) limitUp++;
    if (q.price > 0 && q.limitDownPrice > 0 && nearlyEqual(q.price, q.limitDownPrice)) limitDown++;
  }

  return {
    risingCount: rising,
    fallingCount: falling,
    flatCount: flat,
    limitUpCount: limitUp,
    limitDownCount: limitDown,
    coveredCount: valid.length,
    source,
    observedAtUtc,
  };
}

export interface AshareTradingSession {
  state: 'trading' | 'auction' | 'lunch-break' | 'closed' | 'weekend';
  label: string;
  isLive: boolean;
}

export function getAshareTradingSession(now: Date = new Date()): AshareTradingSession {
  const shanghaiMs = now.getTime() + 8 * 3600_000;
  const dt = new Date(shanghaiMs);
  const dow = dt.getUTCDay();
  if (dow === 0 || dow === 6) {
    return { state: 'weekend', label: '周末休市', isLive: false };
  }
  const minutes = dt.getUTCHours() * 60 + dt.getUTCMinutes();
  if (minutes >= 9 * 60 + 15 && minutes < 9 * 60 + 30) {
    return { state: 'auction', label: '集合竞价', isLive: true };
  }
  if ((minutes >= 9 * 60 + 30 && minutes <= 11 * 60 + 30) || (minutes >= 13 * 60 && minutes <= 15 * 60)) {
    return { state: 'trading', label: '盘中交易', isLive: true };
  }
  if (minutes > 11 * 60 + 30 && minutes < 13 * 60) {
    return { state: 'lunch-break', label: '午间休市', isLive: false };
  }
  return { state: 'closed', label: '已收盘', isLive: false };
}
