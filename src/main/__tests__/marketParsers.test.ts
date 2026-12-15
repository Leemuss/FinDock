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
  parseRssItems,
  parseTencentQuotes,
  parseTongHuaShunSectors,
} from '../marketDataService';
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

  it('parses TongHuaShun HTML fallback sectors table', () => {
    const html = `
      <table>
        <tr><td>1</td><td>半导体</td><td>+2.85%</td><td>420.5</td><td>36.2</td><td>85</td><td>12</td><td>3.1</td><td>中芯国际</td></tr>
      </table>
    `;
    const sectors = parseTongHuaShunSectors(html);
    expect(sectors.length).toBe(1);
    expect(sectors[0].name).toBe('半导体');
    expect(sectors[0].changePercent).toBeCloseTo(2.85, 2);
    expect(sectors[0].netInflow).toBeCloseTo(36.2e8, 0);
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
});
