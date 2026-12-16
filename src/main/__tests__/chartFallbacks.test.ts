import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  aggregateCandlesByPeriod,
  aggregateIntradayToMinuteCandles,
  buildTwoYearDateChunks,
  parseSinaCnKline,
  parseSinaUsKline,
  parseTencentFqKline,
  parseTencentIntraday,
  parseTencentMkline,
  toSinaCnSymbol,
  toSinaUsSymbol,
  toTencentChartTarget,
} from '../../shared/domain/chartFallbacks';
import { buildEastMoneyHostVariants, HttpClient } from '../httpClient';
import { MarketDataService } from '../marketDataService';
import type { DiagnosticLogger } from '../logger';
import type { StorageService } from '../storageService';

describe('chartFallbacks multi-source mapping, parsing & aggregation', () => {
  it('maps A-shares, BJ stocks, ETFs, HK, US, OTC pink sheets, and global indices accurately', () => {
    expect(toTencentChartTarget('600519')).toEqual({
      symbols: ['sh600519'],
      marketKind: 'cn-stock',
      isIndex: false,
    });
    expect(toTencentChartTarget('000001')).toEqual({
      symbols: ['sz000001'],
      marketKind: 'cn-stock',
      isIndex: false,
    });
    expect(toTencentChartTarget('920002')).toEqual({
      symbols: ['bj920002'],
      marketKind: 'cn-stock',
      isIndex: false,
    });
    expect(toTencentChartTarget('index:1.000001')).toEqual({
      symbols: ['sh000001'],
      marketKind: 'cn-index',
      isIndex: true,
    });
    expect(toTencentChartTarget('index:100.DJIA')).toEqual({
      symbols: ['us.DJI'],
      marketKind: 'us',
      isIndex: true,
    });
    expect(toTencentChartTarget('index:100.NDX')).toEqual({
      symbols: ['us.IXIC'],
      marketKind: 'us',
      isIndex: true,
    });
    expect(toTencentChartTarget('index:100.NDX100')).toEqual({
      symbols: ['us.NDX'],
      marketKind: 'us',
      isIndex: true,
    });
    expect(toTencentChartTarget('index:124.HSTECH')).toEqual({
      symbols: ['hkHSTECH'],
      marketKind: 'hk',
      isIndex: true,
    });
    expect(toTencentChartTarget('global:116.00700')).toEqual({
      symbols: ['hk00700'],
      marketKind: 'hk',
      isIndex: false,
    });
    expect(toTencentChartTarget('global:105.AAPL').symbols).toEqual(['usAAPL.OQ', 'usAAPL']);
    expect(toTencentChartTarget('global:106.BABA').symbols).toEqual(['usBABA.N', 'usBABA']);
    expect(toTencentChartTarget('global:153.LKNCY').symbols).toEqual(['usLKNCY.OQ', 'usLKNCY']);

    expect(toSinaCnSymbol('830799')).toBe('bj830799');
    expect(toSinaUsSymbol('global:153.LKNCY')).toBe('LKNCY');
    expect(toSinaUsSymbol('index:100.SPX')).toBe('.INX');
  });

  it('parses Tencent fqkline, mkline, Sina CN & US klines and aggregates higher periods', () => {
    const fqDoc = {
      data: {
        sh600519: {
          qfqmonth: [
            ['2026-01-30', '1400', '1450', '1480', '1390', '1000'],
            ['2026-02-27', '1455', '1500', '1520', '1440', '1200'],
            ['2026-03-31', '1505', '1490', '1550', '1470', '1100'],
            ['2026-04-30', '1492', '1560', '1570', '1485', '900'],
          ],
        },
      },
    };
    const monthly = parseTencentFqKline(fqDoc, 'sh600519', 'month', 'qfq');
    expect(monthly).toHaveLength(4);

    const quarterly = aggregateCandlesByPeriod(monthly, 'quarter');
    expect(quarterly).toHaveLength(2);
    expect(quarterly[0]).toMatchObject({
      time: '2026-03-31',
      open: 1400,
      close: 1490,
      high: 1550,
      low: 1390,
      volume: 3300,
    });

    const yearly = aggregateCandlesByPeriod(monthly, 'year');
    expect(yearly).toHaveLength(1);
    expect(yearly[0]).toMatchObject({ open: 1400, close: 1560, high: 1570, low: 1390, volume: 4200 });

    const mk = parseTencentMkline(
      {
        data: {
          sh600519: {
            m5: [['202612161345', '1521.98', '1518.84', '1522.10', '1517.00', '435.00']],
          },
        },
      },
      'sh600519',
      'm5',
    );
    expect(mk[0]).toMatchObject({ time: '2026-12-16 13:45', open: 1521.98, close: 1518.84, volume: 435 });

    const sinaCn = parseSinaCnKline([
      { day: '2026-12-16 13:10:00', open: '10.0', high: '10.5', low: '9.9', close: '10.2', volume: '500' },
    ]);
    expect(sinaCn[0]).toMatchObject({ time: '2026-12-16 13:10', open: 10, close: 10.2 });

    const sinaUs = parseSinaUsKline([
      { d: '2026-12-15', o: '36.90', h: '37.03', l: '35.92', c: '36.07', v: '928685' },
    ]);
    expect(sinaUs[0]).toMatchObject({ time: '2026-12-15', open: 36.9, close: 36.07, volume: 928685 });
  });

  it('parses Tencent 1-day & 5-day intraday with accurate VWAP, delta volume & minute aggregation', () => {
    // A-share hand-based VWAP (cumAmt / (cumVol * 100))
    const aDoc = {
      data: {
        sh600519: {
          qt: { sh600519: ['1', '贵州茅台', '600519', '1522.30', '1525.00'] },
          data: {
            date: '20261216',
            data: [
              '0930 1521.11 131 19926541.00',
              '0931 1522.30 599 91251564.97',
              '0935 1525.00 800 121901564.97',
            ],
          },
        },
      },
    };
    const aSeries = parseTencentIntraday(aDoc, 'sh600519', 1, false);
    expect(aSeries.previousClose).toBe(1525);
    expect(aSeries.points).toHaveLength(3);
    expect(aSeries.points[0].volume).toBe(131);
    expect(aSeries.points[1].volume).toBe(468);
    expect(aSeries.points[0].averagePrice).toBeCloseTo(1521.11, 1);

    // 5-day US dayus chronological ordering & 1-day slicing
    const us5d = {
      data: {
        'usAAPL.OQ': {
          qt: { 'usAAPL.OQ': ['200', 'Apple', 'AAPL', '332', '332.67'] },
          data: [
            { date: '20261215', prec: '332.67', data: ['0930 331.93 1000', '0931 332.50 2500'] },
            { date: '20261214', prec: '338.65', data: ['0930 338.91 900', '0935 337.00 2000'] },
          ],
        },
      },
    };
    const oneDayUs = parseTencentIntraday(us5d, 'usAAPL.OQ', 1, false);
    expect(oneDayUs.previousClose).toBe(332.67);
    expect(oneDayUs.points[0].time).toBe('2026-12-15 09:30');

    const fiveDayUs = parseTencentIntraday(us5d, 'usAAPL.OQ', 5, false);
    expect(fiveDayUs.previousClose).toBe(338.65);
    expect(fiveDayUs.points[0].time).toBe('2026-12-14 09:30');
    expect(fiveDayUs.points[fiveDayUs.points.length - 1].time).toBe('2026-12-15 09:31');

    const m5FromIntraday = aggregateIntradayToMinuteCandles(fiveDayUs, 5);
    expect(m5FromIntraday).toHaveLength(3);
    expect(m5FromIntraday[2]).toMatchObject({ open: 331.93, close: 332.5, high: 332.5, low: 331.93, volume: 2500 });
  });

  it('builds non-overlapping 2-year chunks and prioritizes numbered push2his shards', () => {
    expect(buildTwoYearDateChunks('2021-12-16', '2026-12-15')).toEqual([
      { start: '2021-12-16', end: '2022-12-31' },
      { start: '2023-01-01', end: '2024-12-31' },
      { start: '2025-01-01', end: '2026-12-15' },
    ]);
    const variants = buildEastMoneyHostVariants('https://push2his.eastmoney.com/api/qt/stock/kline/get?x=1');
    expect(variants[0]).toContain('82.push2his.eastmoney.com');
    expect(variants[variants.length - 1]).toContain('https://push2his.eastmoney.com/');
  });

  it('falls back seamlessly to Tencent when EastMoney push2his drops all connections', async () => {
    const fakeFetch = async (url: string): Promise<Response> => {
      if (url.includes('push2his.eastmoney.com')) {
        throw new Error('UND_ERR_SOCKET');
      }
      if (url.includes('newfqkline/get')) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: {
              sh600519: {
                qfqday: [
                  ['2026-12-15', '1535.80', '1525.00', '1558.73', '1520.90', '36887'],
                  ['2026-12-16', '1521.11', '1518.00', '1526.00', '1515.00', '22100'],
                ],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('minute/query')) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: {
              sh600519: {
                qt: { sh600519: ['1', '贵州茅台', '600519', '1518.00', '1525.00'] },
                data: { date: '20261216', data: ['0930 1521.11 131 19926541.00'] },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    };

    const marketCache: Record<string, unknown> = {};
    const storage = {
      getMarketCache: () => marketCache,
      updateMarketCache: (fn: (c: Record<string, unknown>) => void) => fn(marketCache),
    } as unknown as StorageService;
    const logger = {
      info: () => {},
      warn: () => {},
      error: () => {},
    } as unknown as DiagnosticLogger;

    const svc = new MarketDataService(new HttpClient(fakeFetch), storage, logger);
    const kRes = await svc.getCandles({ code: '600519', period: 'day', adjust: 'qfq', forceRefresh: true });
    expect(kRes.meta.source).toBe('tencent');
    expect(kRes.data).toHaveLength(2);
    expect(kRes.data[1].close).toBe(1518);

    const iRes = await svc.getIntraday({ code: '600519', days: 1, forceRefresh: true });
    expect(iRes.meta.source).toBe('tencent');
    expect(iRes.data.previousClose).toBe(1525);
    expect(iRes.data.points).toHaveLength(1);
  });

  it('contains zero thank-you or third-party acknowledgement wording in renderer UI', () => {
    const rendererDir = path.resolve(process.cwd(), 'src/renderer');
    const forbidden = /(感谢|致谢|鸣谢|myhhub)/i;
    const leaks: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const content = fs.readFileSync(full, 'utf8');
          if (forbidden.test(content)) {
            leaks.push(path.relative(process.cwd(), full));
          }
        }
      }
    };
    walk(rendererDir);
    expect(leaks).toEqual([]);
  });
});
