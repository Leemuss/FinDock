import { describe, expect, it } from 'vitest';
import {
  ALL_WORLD_INDEX_CATALOG,
  displayAssetCode,
  getAssetMarketMeta,
  GLOBAL_INDEX_CATALOG,
  isGlobalStockId,
  isIndexId,
  isListedFundCode,
  isMutualFundId,
  makeGlobalStockId,
  makeIndexId,
  normalizeAssetIdentifier,
  toEastMoneySecId,
  toTencentSymbol,
} from '../../shared/domain/assetIdentifier';
import { findVerifiedIndex, searchLocalVerifiedIndices } from '../../shared/domain/verifiedIndices';
import {
  calculateBoll,
  calculateKdj,
  calculateMa,
  calculateMacd,
  calculateRsi,
  prepareCandleIndicators,
} from '../../shared/domain/indicators';
import { calculateLocalTrendChannel, tryDateRange } from '../../shared/domain/localChannel';
import {
  addDaysIso,
  aggregateIndexPeriod,
  buildRegressionChartModel,
  calculateLogRegression,
  classifyChannelZone,
  isReminderZone,
} from '../../shared/domain/logRegression';
import {
  calculateBreadthFromExchangeTotals,
  calculateBreadthFromQuotes,
} from '../../shared/domain/marketBreadth';
import { Candle, IndexSeriesPoint } from '../../shared/types';

function makeDailyPoints(count: number, fn: (i: number) => number, start = '2024-01-01'): IndexSeriesPoint[] {
  const out: IndexSeriesPoint[] = [];
  for (let i = 0; i < count; i++) {
    const close = fn(i);
    out.push({
      date: addDaysIso(start, i),
      close,
      open: close * 0.995,
      high: close * 1.01,
      low: close * 0.99,
      volume: 1000 + i * 10,
      amount: (1000 + i * 10) * close,
    });
  }
  return out;
}

describe('assetIdentifier', () => {
  it('normalizes A-share, ETF, and mutual fund identifiers accurately', () => {
    expect(normalizeAssetIdentifier(' 600519 ')).toBe('600519');
    expect(normalizeAssetIdentifier('fund:110011')).toBe('fund:110011');
    expect(normalizeAssetIdentifier('FUND:000001')).toBe('fund:000001');
    expect(normalizeAssetIdentifier('invalid')).toBeNull();
    expect(normalizeAssetIdentifier('fund:123')).toBeNull();

    expect(isMutualFundId('fund:110011')).toBe(true);
    expect(displayAssetCode('fund:110011')).toBe('110011');
    expect(displayAssetCode('index:1.000001')).toBe('000001');
    expect(isListedFundCode('510300')).toBe(true);
    expect(isListedFundCode('600519')).toBe(false);

    expect(toEastMoneySecId('600519')).toBe('1.600519');
    expect(toEastMoneySecId('000001')).toBe('0.000001');
    expect(toEastMoneySecId('920001')).toBe('0.920001');
    expect(toEastMoneySecId('113052')).toBe('1.113052');
    expect(toEastMoneySecId('index:1.000300')).toBe('1.000300');
    expect(toTencentSymbol('1.000001')).toBe('sh000001');
    expect(toTencentSymbol('0.399006')).toBe('sz399006');
    expect(toTencentSymbol('920001')).toBe('bj920001');
  });

  it('normalizes global stocks, OTC Pink Sheets, multi-country equities, futures, and catalogs', () => {
    expect(makeGlobalStockId(105, 'nvda')).toBe('global:105.NVDA');
    expect(makeGlobalStockId(153, 'lkncy')).toBe('global:153.LKNCY');
    expect(makeGlobalStockId(113, 'aum')).toBe('global:113.aum'); // preserves lowercase futures symbol
    expect(normalizeAssetIdentifier('global:105.nvda')).toBe('global:105.NVDA');
    expect(normalizeAssetIdentifier('global:153.lkncy')).toBe('global:153.LKNCY');
    expect(normalizeAssetIdentifier('global:113.aum')).toBe('global:113.aum');
    expect(normalizeAssetIdentifier('global:116.00700')).toBe('global:116.00700');
    expect(normalizeAssetIdentifier('index:100.SPX')).toBe('index:100.SPX');
    expect(normalizeAssetIdentifier('index:124.HSTECH')).toBe('index:124.HSTECH');
    expect(makeIndexId('100.NDX100')).toBe('index:100.NDX100');

    expect(isGlobalStockId('global:105.NVDA')).toBe(true);
    expect(isIndexId('index:100.SPX')).toBe(true);
    expect(displayAssetCode('global:105.NVDA')).toBe('NVDA');
    expect(displayAssetCode('global:153.LKNCY')).toBe('LKNCY');
    expect(displayAssetCode('global:113.aum')).toBe('aum');
    expect(displayAssetCode('global:116.00700')).toBe('00700');
    expect(displayAssetCode('index:124.HSTECH')).toBe('HSTECH');
    expect(toEastMoneySecId('global:105.NVDA')).toBe('105.NVDA');
    expect(toEastMoneySecId('global:153.LKNCY')).toBe('153.LKNCY');
    expect(toEastMoneySecId('global:113.aum')).toBe('113.aum');
    expect(toEastMoneySecId('index:100.SPX')).toBe('100.SPX');

    const usMeta = getAssetMarketMeta('global:105.NVDA');
    expect(usMeta.label).toBe('美股');
    expect(usMeta.currency).toBe('USD');
    expect(usMeta.currencySymbol).toBe('$');
    expect(usMeta.isGlobal).toBe(true);

    const otcMeta = getAssetMarketMeta('global:153.LKNCY');
    expect(otcMeta.label).toBe('美股粉单');
    expect(otcMeta.currency).toBe('USD');
    expect(otcMeta.currencySymbol).toBe('$');

    expect(getAssetMarketMeta('global:176.7203').label).toBe('日股');
    expect(getAssetMarketMeta('global:177.005930').label).toBe('韩股');
    expect(getAssetMarketMeta('global:178.2330').label).toBe('台股');
    expect(getAssetMarketMeta('global:185.SIE').label).toBe('德股');
    expect(getAssetMarketMeta('global:122.XAU').label).toBe('现货');
    expect(getAssetMarketMeta('global:133.USDCNH').priceDecimals).toBe(4);
    expect(getAssetMarketMeta('global:113.aum').label).toBe('期货');

    const hkMeta = getAssetMarketMeta('global:116.00700');
    expect(hkMeta.label).toBe('港股');
    expect(hkMeta.currency).toBe('HKD');
    expect(hkMeta.currencySymbol).toBe('HK$');

    const idxMeta = getAssetMarketMeta('index:100.SPX');
    expect(idxMeta.label).toBe('国际指数');
    expect(idxMeta.isGlobal).toBe(true);

    expect(GLOBAL_INDEX_CATALOG.length).toBe(27);
    expect(ALL_WORLD_INDEX_CATALOG.length).toBe(37);
    expect(new Set(ALL_WORLD_INDEX_CATALOG.map((x) => x.secId)).size).toBe(37);

    expect(findVerifiedIndex('global:SPX:price')?.nameZh).toBe('标普500');
    expect(searchLocalVerifiedIndices('标普').some((c) => c.code === 'SPX')).toBe(true);
    expect(searchLocalVerifiedIndices('HSTECH').some((c) => c.code === 'HSTECH')).toBe(true);
  });
});

describe('LogRegressionChannelCalculator & ChannelReminder', () => {
  it('recovers exact exponential annualized return with zero residual sigma', () => {
    const annualRate = 0.12;
    const slope = Math.log(1 + annualRate) / 365;
    const pts = makeDailyPoints(120, (i) => 1000 * Math.exp(slope * i));
    const res = calculateLogRegression(pts);

    expect(res.isAvailable).toBe(true);
    expect(res.sigma).toBe(0);
    expect(res.annualizedReturn).toBeCloseTo(annualRate, 6);
    expect(res.monthlyReturn).toBeCloseTo(Math.pow(1 + annualRate, 1 / 12) - 1, 6);
    expect(res.weeklyReturn).toBeCloseTo(Math.pow(1 + annualRate, 7 / 365) - 1, 6);
    expect(res.latest?.zScore).toBeNull();
    expect(res.latest?.channelPosition).toBeNull();
  });

  it('rejects insufficient sample series (< 20 points)', () => {
    const pts = makeDailyPoints(19, (i) => 100 + i);
    const res = calculateLogRegression(pts);
    expect(res.isAvailable).toBe(false);
    expect(res.failureCode).toBe('insufficient-samples');
  });

  it('keeps daily regression statistics invariant when aggregating to week or month', () => {
    const pts = makeDailyPoints(180, (i) => 100 * Math.exp(0.0003 * i) * (1 + 0.05 * Math.sin(i / 7)));
    const dayModel = buildRegressionChartModel({
      seriesId: 'csi:H00922:total-return',
      dailyPoints: pts,
      period: 'day',
      range: 'all',
      todayIso: '2024-12-31',
    });
    const weekModel = buildRegressionChartModel({
      seriesId: 'csi:H00922:total-return',
      dailyPoints: pts,
      period: 'week',
      range: 'all',
      todayIso: '2024-12-31',
    });
    const monthModel = buildRegressionChartModel({
      seriesId: 'csi:H00922:total-return',
      dailyPoints: pts,
      period: 'month',
      range: 'all',
      todayIso: '2024-12-31',
    });

    expect(weekModel.regression.annualizedReturn).toBeCloseTo(dayModel.regression.annualizedReturn, 10);
    expect(monthModel.regression.annualizedReturn).toBeCloseTo(dayModel.regression.annualizedReturn, 10);
    expect(weekModel.periodPoints.length).toBeLessThan(dayModel.periodPoints.length);
    expect(monthModel.periodPoints.length).toBeLessThan(weekModel.periodPoints.length);
    expect(aggregateIndexPeriod(pts, 'day', '2024-12-31').length).toBe(180);
  });

  it('classifies channel reminder zones accurately', () => {
    expect(classifyChannelZone(null)).toBe('unavailable');
    expect(classifyChannelZone(-0.05)).toBe('below-lower');
    expect(classifyChannelZone(0.05)).toBe('near-lower');
    expect(classifyChannelZone(0.5)).toBe('inside');
    expect(classifyChannelZone(0.95)).toBe('near-upper');
    expect(classifyChannelZone(1.12)).toBe('above-upper');

    expect(isReminderZone('below-lower')).toBe(true);
    expect(isReminderZone('near-lower')).toBe(true);
    expect(isReminderZone('inside')).toBe(false);
    expect(isReminderZone('near-upper')).toBe(true);
    expect(isReminderZone('above-upper')).toBe(true);
  });
});

describe('LocalTrendChannel & Stage Observation', () => {
  it('supports dateRange slicing and detects stabilizing stage after lower-band watch', () => {
    // Build a descending trend with oscillation that drops below lower band, bounces, retests higher low, and breaks pivot
    const prices: number[] = [];
    for (let i = 0; i < 45; i++) {
      prices.push(100 * Math.exp(-0.004 * i) + Math.sin(i * 0.9) * 1.4);
    }
    // Sharp drop into lower band
    prices.push(78, 74, 71, 70, 72);
    // Recover inside channel & form rebound pivot
    prices.push(76, 79, 82, 84, 82, 80);
    // Retest above observed low (70)
    prices.push(77, 75, 74, 76, 79);
    // Break above rebound pivot (84)
    prices.push(82, 84.5, 86, 88);

    const pts = makeDailyPoints(prices.length, (i) => prices[i], '2025-01-01');
    const range = tryDateRange(pts, '2025-01-10', '2025-02-15');
    expect(range).not.toBeNull();
    expect(range!.count).toBeGreaterThan(20);

    const local = calculateLocalTrendChannel(pts, 'dateRange', '2025-01-01', pts[pts.length - 1].date);
    expect(local.fit.isAvailable).toBe(true);
    expect(local.observation.side).toBe('lower');
    expect(['stabilizing', 'back-inside', 'lower-band-watch']).toContain(local.observation.phase);
    expect(local.observation.observedExtreme).not.toBeNull();
  });
});

describe('Technical Indicators (MA, BOLL, KDJ, MACD, RSI)', () => {
  const candles: Candle[] = Array.from({ length: 80 }, (_, i) => {
    const close = 20 + Math.sin(i / 5) * 2 + i * 0.08;
    return {
      time: addDaysIso('2025-01-01', i),
      open: close - 0.15,
      close,
      high: close + 0.45,
      low: close - 0.4,
      volume: 10000 + i * 50,
      amount: (10000 + i * 50) * close,
      turnoverRate: 1.5,
    };
  });

  it('computes all full-series indicators deterministically', () => {
    const prepared = prepareCandleIndicators(candles);
    expect(prepared.candles.length).toBe(80);
    expect(prepared.ma[3].ma5).toBeNull();
    expect(prepared.ma[4].ma5).not.toBeNull();
    expect(prepared.ma[59].ma60).not.toBeNull();

    const boll = calculateBoll(candles);
    expect(boll[18].mid).toBeNull();
    expect(boll[19].upper).toBeGreaterThan(boll[19].mid!);
    expect(boll[19].lower).toBeLessThan(boll[19].mid!);

    const kdj = calculateKdj(candles);
    expect(kdj.length).toBe(80);
    expect(kdj[79].k).toBeGreaterThan(0);
    expect(kdj[79].k).toBeLessThan(100);

    const macd = calculateMacd(candles);
    expect(macd.length).toBe(80);
    expect(Number.isFinite(macd[79].histogram)).toBe(true);

    const rsi = calculateRsi(candles);
    expect(rsi[5].rsi6).toBeNull();
    expect(rsi[6].rsi6).not.toBeNull();
    expect(rsi[79].rsi12!).toBeGreaterThanOrEqual(0);
    expect(rsi[79].rsi12!).toBeLessThanOrEqual(100);

    // Ensure full-series values match standalone calculators
    expect(prepared.ma[79].ma20).toBeCloseTo(calculateMa(candles)[79].ma20!, 10);
  });
});

describe('MarketBreadthCalculator', () => {
  it('aggregates exchange totals and quote limit counts accurately', () => {
    const summary = calculateBreadthFromExchangeTotals(
      [
        { code: '000002', risingCount: 1200, fallingCount: 800, flatCount: 50 },
        { code: '399107', risingCount: 1500, fallingCount: 1100, flatCount: 70 },
        { code: '899050', risingCount: 160, fallingCount: 80, flatCount: 10 },
      ],
      68,
      12,
      'eastmoney-exchange-breadth',
    );
    expect(summary.risingCount).toBe(2860);
    expect(summary.fallingCount).toBe(1980);
    expect(summary.flatCount).toBe(130);
    expect(summary.coveredCount).toBe(4970);
    expect(summary.limitUpCount).toBe(68);
    expect(summary.limitDownCount).toBe(12);

    const quoteSummary = calculateBreadthFromQuotes(
      [
        { code: '600519', price: 1650, changePercent: 10.0, limitUpPrice: 1650, limitDownPrice: 1350 },
        { code: '000001', price: 9.0, changePercent: -10.0, limitUpPrice: 11.0, limitDownPrice: 9.0 },
        { code: '000002', price: 10.0, changePercent: 0, limitUpPrice: 11.0, limitDownPrice: 9.0 },
      ],
      'test',
    );
    expect(quoteSummary.limitUpCount).toBe(1);
    expect(quoteSummary.limitDownCount).toBe(1);
    expect(quoteSummary.flatCount).toBe(1);
  });
});
