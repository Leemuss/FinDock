import { describe, expect, it } from 'vitest';
import {
  DIVIDEND_PRICE,
  DIVIDEND_TOTAL_RETURN,
  findVerifiedIndex,
} from '../../shared/domain/verifiedIndices';
import {
  parseCsIndexHistory,
  parseEastMoneyIndexHistory,
  validateTotalReturnCalendar,
} from '../indexAnalysisService';
import {
  KLINE_PERIOD_MAP,
  parseRssItems,
  parseTencentQuotes,
  parseTongHuaShunSectors,
  sortAndPaginateSectorStocks,
} from '../marketDataService';
import {
  formatBeijingTimestamp,
  formatPeRatio,
  formatVolume,
  priceVsPrevClass,
} from '../../renderer/utils/format';
import {
  isValidSecurityAsset,
  makeSecurityAssetKey,
  parseFundUnitNavJs,
  parseSecurityPrices,
} from '../securityAnalysisService';
import { SingleFlight } from '../singleFlight';
import { SecurityAnalysisAsset } from '../../shared/types';

describe('Market & Analysis Parsers', () => {
  it('parses Tencent GBK quote rows accurately', () => {
    const sample =
      'v_sh000001="1~上证指数~000001~3350.25~3320.10~3325.00~123456~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~20261215150000~30.15~0.91~3360.00~3318.00~3350.25/123456/45000000~123456~45000000";';
    const rows = parseTencentQuotes(sample);
    expect(rows.length).toBe(1);
    expect(rows[0].symbol).toBe('sh000001');
    expect(rows[0].fields[1]).toBe('上证指数');
    expect(rows[0].fields[3]).toBe('3350.25');
  });

  it('parses live 12-column TongHuaShun HTML fallback sectors table accurately', () => {
    const html = `
      <table>
        <tr>
          <td>1</td>
          <td><a href="http://q.10jqka.com.cn/thshy/detail/code/881121/">半导体</a></td>
          <td>+2.85%</td>
          <td>824.34</td>
          <td>420.50</td>
          <td>36.20</td>
          <td>85</td>
          <td>12</td>
          <td>18.75</td>
          <td>中芯国际</td>
          <td>92.50</td>
          <td>10.01</td>
        </tr>
        <tr>
          <td>2</td>
          <td><a href="http://q.10jqka.com.cn/thshy/detail/code/881125/">汽车整车</a></td>
          <td>+1.54%</td>
          <td>512.10</td>
          <td>108.22</td>
          <td>-5.12</td>
          <td>12</td>
          <td>8</td>
          <td>9.73</td>
          <td>江淮汽车</td>
          <td>38.40</td>
          <td>4.20</td>
        </tr>
      </table>
    `;
    const sectors = parseTongHuaShunSectors(html);
    expect(sectors.length).toBe(2);
    expect(sectors[0].code).toBe('ths:881121');
    expect(sectors[0].name).toBe('半导体');
    expect(sectors[0].changePercent).toBeCloseTo(2.85, 2);
    expect(sectors[0].turnoverAmount).toBeCloseTo(420.5e8, 0);
    expect(sectors[0].netInflow).toBeCloseTo(36.2e8, 0);
    expect(sectors[0].risingCount).toBe(85);
    expect(sectors[0].fallingCount).toBe(12);
    expect(sectors[0].representativeStock).toBe('中芯国际');

    expect(sectors[1].netInflow).toBeCloseTo(-5.12e8, 0);
    expect(sectors[1].risingCount).toBe(12);
    expect(sectors[1].fallingCount).toBe(8);
    expect(sectors[1].representativeStock).toBe('江淮汽车');
  });

  it('sorts and paginates sector constituent stocks across change, inflow, outflow, and keyword filters', () => {
    const sample = Array.from({ length: 22 }, (_, i) => ({
      code: String(600001 + i),
      name: `测试股${i + 1}`,
      price: 10 + i,
      change: i - 10,
      changePercent: i - 10,
      netInflow: (i - 8) * 1e7,
      netInflowRatio: (i - 8) * 0.5,
      amount: (25 - i) * 1e8,
      turnoverRate: 1 + i * 0.3,
      peRatio: 15 + i,
      totalMarketCap: (100 + i * 10) * 1e8,
      floatMarketCap: (80 + i * 10) * 1e8,
    }));

    const page1 = sortAndPaginateSectorStocks(sample, {
      sectorCode: 'ths:881121',
      sectorName: '半导体',
      sort: 'changeDesc',
      page: 1,
      pageSize: 15,
    });
    expect(page1.total).toBe(22);
    expect(page1.totalPages).toBe(2);
    expect(page1.items.length).toBe(15);
    expect(page1.items[0].changePercent).toBe(11);

    const page2 = sortAndPaginateSectorStocks(sample, {
      sectorCode: 'ths:881121',
      sectorName: '半导体',
      sort: 'changeDesc',
      page: 2,
      pageSize: 15,
    });
    expect(page2.items.length).toBe(7);

    const outflow = sortAndPaginateSectorStocks(sample, {
      sectorCode: 'ths:881121',
      sectorName: '半导体',
      sort: 'inflowAsc',
      page: 1,
      pageSize: 5,
    });
    expect(outflow.items[0].netInflow).toBe(-8e7);

    const filtered = sortAndPaginateSectorStocks(sample, {
      sectorCode: 'ths:881121',
      sectorName: '半导体',
      sort: 'amountDesc',
      page: 1,
      pageSize: 15,
      keyword: '600003',
    });
    expect(filtered.total).toBe(1);
    expect(filtered.items[0].code).toBe('600003');
  });

  it('parses RSS feed XML items cleanly', () => {
    const xml = `<?xml version="1.0"?><rss><channel>
      <item><title><![CDATA[央行开展公开市场操作]]></title><link>https://example.com/1</link><description>流动性合理充裕</description><pubDate>Tue, 15 Dec 2026 09:30:00 +0800</pubDate></item>
    </channel></rss>`;
    const items = parseRssItems(xml, {
      url: 'https://example.com/rss',
      source: '测试源',
      isInternational: false,
      category: '财经',
      isFinancial: true,
    });
    expect(items.length).toBe(1);
    expect(items[0].title).toBe('央行开展公开市场操作');
    expect(items[0].isFinancial).toBe(true);
  });

  it('parses H00922 CSIndex total return and filters holiday points via 000922 calendar', () => {
    const triJson = {
      code: '200',
      data: [
        { indexCode: 'H00922', tradeDate: '20260617', close: 6200.5 },
        { indexCode: 'H00922', tradeDate: '20260618', close: 6200.5 }, // holiday fill
        { indexCode: 'H00922', tradeDate: '20260619', close: 6250.2 },
      ],
    };
    const priceJson = {
      data: {
        code: '000922',
        market: 1,
        name: '中证红利',
        klines: [
          '2026-06-17,5000,5020,5030,4990,1000,500000',
          '2026-06-19,5025,5060,5070,5010,1200,600000',
        ],
      },
    };
    const tri = parseCsIndexHistory(triJson, DIVIDEND_TOTAL_RETURN, '2026-01-01', '2026-12-31', '2026-06-20T00:00:00Z');
    const cal = parseEastMoneyIndexHistory(priceJson, DIVIDEND_PRICE, '2026-01-01', '2026-12-31', '2026-06-20T00:00:00Z');
    const validated = validateTotalReturnCalendar(tri, cal);

    expect(tri.points.length).toBe(3);
    expect(validated.points.length).toBe(2);
    expect(validated.points.map((p) => p.date)).toEqual(['2026-06-17', '2026-06-19']);
    expect(validated.isCalendarVerified).toBe(true);
  });

  it('excludes unconfirmed same-day stock closes and parses OTC fund unit NAV JS cleanly', () => {
    const stockAsset: SecurityAnalysisAsset = {
      code: '600519',
      name: '贵州茅台',
      market: 'Shanghai',
      kind: 'Stock',
      quoteId: '1.600519',
      key: makeSecurityAssetKey('Shanghai', 'Stock', '600519'),
    };
    const snap = parseSecurityPrices(
      {
        data: {
          code: '600519',
          market: 1,
          klines: [
            '2026-12-14,1500,1520,1530,1495,10000,15000000',
            '2026-12-15,1522,1540,1545,1518,5000,7600000', // same China day -> excluded
          ],
        },
      },
      stockAsset,
      '2026-12-15T04:00:00Z',
      '2021-12-15',
    );
    expect(snap.points.length).toBe(1);
    expect(snap.dataThrough).toBe('2026-12-14');

    const fundAsset: SecurityAnalysisAsset = {
      code: '110011',
      name: '易方达中小盘',
      market: 'OffExchange',
      kind: 'UnitNav',
      quoteId: '',
      key: makeSecurityAssetKey('OffExchange', 'UnitNav', '110011'),
    };
    const js = `var fS_code = "110011"; var Data_netWorthTrend = [{"x":1765555200000,"y":5.4321},{"x":1765641600000,"y":5.5102}];`;
    const navSnap = parseFundUnitNavJs(js, fundAsset, '2026-12-15T04:00:00Z', '2021-12-15');
    expect(navSnap.points.length).toBe(2);
    expect(navSnap.source).toBe('eastmoney.unit-nav');
  });

  it('validates and parses US, HK stocks and global benchmark indices cleanly', () => {
    const nvda: SecurityAnalysisAsset = {
      code: 'NVDA',
      name: '英伟达',
      market: 'US',
      kind: 'Stock',
      quoteId: '105.NVDA',
      key: makeSecurityAssetKey('US', 'Stock', 'NVDA'),
    };
    const tencent: SecurityAnalysisAsset = {
      code: '00700',
      name: '腾讯控股',
      market: 'HK',
      kind: 'Stock',
      quoteId: '116.00700',
      key: makeSecurityAssetKey('HK', 'Stock', '00700'),
    };
    const luckin: SecurityAnalysisAsset = {
      code: 'LKNCY',
      name: '瑞幸咖啡(ADR)',
      market: 'USOTC',
      kind: 'Stock',
      quoteId: '153.LKNCY',
      key: makeSecurityAssetKey('USOTC', 'Stock', 'LKNCY'),
    };
    const tsmcTw: SecurityAnalysisAsset = {
      code: '2330',
      name: '台积电',
      market: 'Global',
      kind: 'Stock',
      quoteId: '178.2330',
      key: makeSecurityAssetKey('Global', 'Stock', '2330', '178.2330'),
    };
    expect(isValidSecurityAsset(nvda)).toBe(true);
    expect(isValidSecurityAsset(tencent)).toBe(true);
    expect(isValidSecurityAsset(luckin)).toBe(true);
    expect(isValidSecurityAsset(tsmcTw)).toBe(true);
    expect(isValidSecurityAsset({ ...tencent, quoteId: '105.00700' })).toBe(false);
    expect(isValidSecurityAsset({ ...luckin, quoteId: '105.LKNCY' })).toBe(false);

    const usSnap = parseSecurityPrices(
      {
        data: {
          code: 'NVDA',
          market: 105,
          klines: [
            '2026-12-11,135.2,138.4,140.1,134.8,32000000,4400000000',
            '2026-12-14,139.0,142.5,143.2,138.1,28000000,3950000000',
          ],
        },
      },
      nvda,
      '2026-12-15T04:00:00Z',
      '2021-12-15',
    );
    expect(usSnap.points.length).toBe(2);
    expect(usSnap.dataThrough).toBe('2026-12-14');

    const spxDef = findVerifiedIndex('global:SPX:price')!;
    const spxSnap = parseEastMoneyIndexHistory(
      {
        data: {
          code: 'SPX',
          market: 100,
          name: '标普500',
          klines: [
            '2026-12-11,6050,6080,6090,6040,1000,0',
            '2026-12-14,6082,6105,6115,6075,1100,0',
          ],
        },
      },
      spxDef,
      '2015-01-01',
      '2026-12-15',
      '2026-12-15T04:00:00Z',
    );
    expect(spxSnap.points.length).toBe(2);
    expect(spxSnap.points[1].close).toBeCloseTo(6105, 2);
  });

  it('deduplicates concurrent requests with SingleFlight', async () => {
    const sf = new SingleFlight();
    let calls = 0;
    const work = () =>
      sf.run('same-key', async () => {
        calls++;
        await new Promise((r) => setTimeout(r, 20));
        return 42;
      });
    const [a, b, c] = await Promise.all([work(), work(), work()]);
    expect(a).toBe(42);
    expect(b).toBe(42);
    expect(c).toBe(42);
    expect(calls).toBe(1);
    expect(sf.size).toBe(0);
  });

  it('maps all 12 K-line candle periods accurately and formats pro quote metrics', () => {
    expect(KLINE_PERIOD_MAP).toEqual({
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
    });

    expect(formatPeRatio(-12.34)).toBe('亏损');
    expect(formatPeRatio(22.456)).toBe('22.46');
    expect(formatPeRatio(null)).toBe('--');

    expect(formatVolume(459300, '手')).toBe('45.93万手');
    expect(formatVolume(125000000, '股')).toBe('1.25亿股');
    expect(formatVolume(0, '手')).toBe('--');

    // Open/high/low below previousClose must be colored fall (green), above rise (red)
    expect(priceVsPrevClass(3.1, 3.3)).toBe('text-fall');
    expect(priceVsPrevClass(3.13, 3.3)).toBe('text-fall');
    expect(priceVsPrevClass(3.45, 3.3)).toBe('text-rise');
    expect(priceVsPrevClass(3.3, 3.3)).toBe('text-flat');

    expect(formatBeijingTimestamp('2026-12-15T06:16:00.000Z')).toBe('12-15 14:16:00');
  });
});
