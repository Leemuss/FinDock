import { describe, expect, it } from 'vitest';
import {
  applyNumericDraftToCriteria,
  criteriaToNumericDraft,
  parseOptionalNumber,
  sanitizeDecimalInput,
  SCREENER_PRESETS,
} from '../../renderer/components/StockScreenerView';
import {
  buildXuanguFilter,
  parseBlockTradeItems,
  parseDailyCapitalFlow,
  parseDividendItems,
  parseIntradayCapitalFlow,
  parseLhbItems,
  parseSinaEtfItems,
  parseStockDeals,
  parseTencentStockDeals,
  parseXuanguItems,
  parseZtPoolItems,
  ScreenerAndDailyService,
} from '../screenerAndDailyService';
import { CloudGatewayClient, normalizeCloudGatewayUrl } from '../../shared/domain/cloudGateway';
import { HttpClient } from '../httpClient';
import type { DiagnosticLogger } from '../logger';

describe('Screener, Daily Data & Intraday Order Flow Parsers', () => {
  it('parses tick-by-tick intraday deals with buy/sell classification and large-order tiers', () => {
    const snap = parseStockDeals(
      '600519',
      [
        '14:56:13,1525.86,2,2,2', // 305,172 -> normal buy
        '14:56:43,1525.80,4,3,1', // 610,320 -> large sell
        '15:00:01,1525.00,10,6,2', // 1,525,000 -> super buy
      ],
      1539.8,
      false,
    );

    expect(snap.items).toHaveLength(3);
    // Latest first
    expect(snap.items[0].time).toBe('15:00:01');
    expect(snap.items[0].side).toBe('buy');
    expect(snap.items[0].tier).toBe('super');
    expect(snap.items[0].amount).toBeCloseTo(1_525_000, 1);

    expect(snap.items[1].side).toBe('sell');
    expect(snap.items[1].tier).toBe('large');
    expect(snap.largeOrderCount).toBe(2);
    expect(snap.buyAmount).toBeCloseTo(1_830_172, 1);
    expect(snap.sellAmount).toBeCloseTo(610_320, 1);
  });

  it('parses minute-level and daily main-force capital flow rows cleanly', () => {
    const intraday = parseIntradayCapitalFlow([
      '2026-12-15 09:31,-287759.0,0.0,133559.0,-5534866.0,5247107.0',
      '2026-12-15 09:34,16678656.0,-92523.0,-16586134.0,235144.0,16443512.0',
    ]);
    expect(intraday).toHaveLength(2);
    expect(intraday[1].main).toBe(16678656);
    expect(intraday[1].superLarge).toBe(16443512);
    expect(intraday[1].large).toBe(235144);
    expect(intraday[1].superLarge + intraday[1].large).toBe(intraday[1].main);

    const daily = parseDailyCapitalFlow([
      '2026-12-14,-332713760.0,-268490.0,332982240.0,-335135888.0,2422128.0,-7.81,-0.01,7.81,-7.86,0.06,1539.80,-0.14,0,0',
      '2026-12-15,155544736.0,-291750.0,-155252976.0,123548256.0,31996480.0,3.52,-0.01,-3.51,2.79,0.72,1525.00,-0.96,0,0',
    ]);
    expect(daily).toHaveLength(2);
    // Latest trading day first
    expect(daily[0].date).toBe('2026-12-15');
    expect(daily[0].mainRatio).toBe(3.52);
    expect(daily[0].close).toBe(1525);
  });

  it('builds sanitized server-side xuangu filter expressions accurately', () => {
    const filter = buildXuanguFilter({
      market: 'kcb',
      indexScope: 'hs300',
      industry: '半导体");DROP',
      concept: '人工智能',
      changeMin: 2,
      peMin: 0.01,
      peMax: 30,
      dividendMin: 3,
      roeMin: 10,
      marketCapMinYi: 100,
      netInflowMinWan: 3000,
    });
    expect(filter).toContain('(NEW_PRICE>0)');
    expect(filter).toContain('(MARKET in ("上交所科创板"))');
    expect(filter).toContain('(IS_HS300="是")');
    // Quotes, parens, and semicolons must be stripped from literal strings
    expect(filter).toContain('(INDUSTRY="半导体DROP")');
    expect(filter).toContain('(CONCEPT in ("人工智能"))');
    expect(filter).toContain('(CHANGE_RATE>=2)');
    expect(filter).toContain('(PE9>=0.01)(PE9<=30)');
    expect(filter).toContain('(ZXGXL>=3)');
    expect(filter).toContain('(ROE_WEIGHT>=10)');
    expect(filter).toContain('(TOTAL_MARKET_CAP>=10000000000)');
    expect(filter).toContain('(NET_INFLOW>=30000000)');
  });

  it('parses xuangu screener rows, limit-up pool, LHB, block trades, dividends and Sina ETFs', () => {
    const screened = parseXuanguItems([
      {
        SECURITY_CODE: '300502',
        SECURITY_NAME_ABBR: '新易盛',
        NEW_PRICE: 189,
        CHANGE_RATE: 2.81,
        TURNOVERRATE: 5.26,
        VOLUME_RATIO: 0.92,
        DEAL_AMOUNT: 12264471342.64,
        NET_INFLOW: 1363325472,
        PE9: 18.08,
        PBNEWMRQ: 9.43,
        ZXGXL: 0.38,
        ROE_WEIGHT: 49.22,
        NETPROFIT_YOY_RATIO: 79.74,
        TOI_YOY_RATIO: 85.1,
        TOTAL_MARKET_CAP: 263605345164,
        FREE_CAP: 240000000000,
        INDUSTRY: '通信设备',
        CONCEPT: ['CPO概念', '算力概念'],
        MAX_TRADE_DATE: '2026-12-15',
      },
    ]);
    expect(screened[0].code).toBe('300502');
    expect(screened[0].concepts).toEqual(['CPO概念', '算力概念']);

    const zt = parseZtPoolItems([
      {
        c: '600719',
        n: '大连热电',
        p: 7460,
        zdp: 10.03,
        amount: 83501899,
        ltsz: 3018313016,
        hs: 2.77,
        lbc: 3,
        fbt: 92502,
        lbt: 92502,
        fund: 108386026,
        zbc: 0,
        hybk: '电力',
        zttj: { days: 3, ct: 3 },
      },
    ]);
    expect(zt[0].price).toBeCloseTo(7.46, 2);
    expect(zt[0].firstSealTime).toBe('09:25:02');
    expect(zt[0].limitStats).toBe('3天3板');

    const lhb = parseLhbItems([
      {
        TRADE_DATE: '2026-12-14 00:00:00',
        SECURITY_CODE: '000555',
        SECURITY_NAME_ABBR: '神州信息',
        CLOSE_PRICE: 15,
        CHANGE_RATE: 3.31,
        TURNOVERRATE: 19.38,
        BILLBOARD_NET_AMT: 299037276.81,
        BILLBOARD_BUY_AMT: 494091869.67,
        BILLBOARD_SELL_AMT: 195054592.86,
        DEAL_AMOUNT_RATIO: 25.17,
        EXPLANATION: '日振幅值达到15%的前5只证券',
        EXPLAIN: '普通席位买入',
      },
    ]);
    expect(lhb[0].tradeDate).toBe('2026-12-14');
    expect(lhb[0].netBuyAmount).toBeCloseTo(299037276.81, 2);

    const blocks = parseBlockTradeItems([
      {
        TRADE_DATE: '2026-12-14 00:00:00',
        SECURITY_CODE: '511990',
        SECURITY_NAME_ABBR: '华宝添益A',
        DEAL_PRICE: 100,
        CLOSE_PRICE: 100,
        PREMIUM_RATIO: -0.025,
        DEAL_VOLUME: 10000000,
        DEAL_AMT: 1000000000,
        BUYER_NAME: '中信证券北京天通苑营业部',
        SELLER_NAME: '中信证券北京分公司',
      },
    ]);
    expect(blocks[0].premiumRatio).toBe(-2.5);

    const divs = parseDividendItems([
      {
        SECURITY_CODE: '600163',
        SECURITY_NAME_ABBR: '中闽能源',
        IMPL_PLAN_PROFILE: '10派0.47元(含税)',
        PRETAX_BONUS_RMB: 0.47,
        ASSIGN_PROGRESS: '董事会决议通过',
        REPORT_DATE: '2026-09-30 00:00:00',
        PLAN_NOTICE_DATE: '2026-12-15 00:00:00',
      },
    ]);
    expect(divs[0].planProfile).toBe('10派0.47元(含税)');
    expect(divs[0].noticeDate).toBe('2026-12-15');

    const etfs = parseSinaEtfItems([
      {
        code: '511360',
        name: '短融ETF海富通',
        trade: '114.298',
        pricechange: '0.005',
        changepercent: '0.004',
        open: '114.298',
        high: '114.299',
        low: '114.297',
        settlement: '114.293',
        volume: 328946176,
        amount: 37597862168,
        ticktime: '15:31:05',
      },
    ]);
    expect(etfs[0].code).toBe('511360');
    expect(etfs[0].price).toBeCloseTo(114.298, 3);
  });

  it('preserves decimal/negative typing states and ships steady-launch & swing-inflection presets', () => {
    expect(sanitizeDecimalInput('0.', true)).toBe('0.');
    expect(sanitizeDecimalInput('0.5', true)).toBe('0.5');
    expect(sanitizeDecimalInput('-', true)).toBe('-');
    expect(sanitizeDecimalInput('-0.5', true)).toBe('-0.5');
    expect(sanitizeDecimalInput('－0。5', true)).toBe('-0.5');
    expect(sanitizeDecimalInput('1.2.3abc', false)).toBe('1.23');
    expect(sanitizeDecimalInput('-3.5', false)).toBe('3.5');
    expect(parseOptionalNumber('0.')).toBe(0);
    expect(parseOptionalNumber('-')).toBeNull();
    expect(parseOptionalNumber('-0.5')).toBe(-0.5);

    const steady = SCREENER_PRESETS.find((p) => p.id === 'steady-launch');
    const swing = SCREENER_PRESETS.find((p) => p.id === 'swing-inflection');
    expect(steady?.label).toBe('稳健温和启动');
    expect(swing?.label).toBe('波段放量拐点');

    const numDraft = criteriaToNumericDraft(steady!.criteria);
    expect(numDraft.changeMin).toBe('0.5');
    expect(numDraft.changeMax).toBe('3.8');
    expect(numDraft.pbMin).toBe('0.6');
    expect(numDraft.volumeRatioMin).toBe('1.2');

    const resolved = applyNumericDraftToCriteria(steady!.criteria, {
      ...numDraft,
      changeMin: '-0.5',
    });
    expect(resolved.changeMin).toBe(-0.5);
    expect(buildXuanguFilter(resolved)).toContain('(CHANGE_RATE>=-0.5)(CHANGE_RATE<=3.8)');
    expect(buildXuanguFilter(swing!.criteria)).toContain('(VOLUME_RATIO>=1.5)');
  });

  it('parses Tencent tick deals fallback and preserves cached daily capital flow on partial drop', async () => {
    const tencentRaw =
      'v_detail_data_sh600104=[0,"1/14:58:03/14.82/0.01/600/889200/B|2/15:00:01/14.80/-0.02/1200/1776000/S"]';
    const parsed = parseTencentStockDeals('600104', tencentRaw, 40);
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0].time).toBe('15:00:01');
    expect(parsed.items[0].side).toBe('sell');
    expect(parsed.items[0].tier).toBe('super');
    expect(parsed.items[1].side).toBe('buy');
    expect(parsed.items[1].tier).toBe('large');
    expect(parsed.largeOrderCount).toBe(2);

    // Simulate EastMoney details failing -> Tencent fallback succeeds; and daykline failing on 2nd call -> daily preserved
    let dayCall = 0;
    const mockFetch = async (url: string) => {
      if (url.includes('/details/get')) {
        throw new Error('unexpected end of stream on com.android.okhttp.Address@test');
      }
      if (url.includes('stock.gtimg.cn')) {
        return new Response(tencentRaw, { status: 200 });
      }
      if (url.includes('/fflow/kline/get')) {
        return new Response(
          JSON.stringify({
            data: {
              name: '上汽集团',
              klines: ['2026-12-17 14:58,-40489700,16623700,23871500,3826100,-44315900'],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/fflow/daykline/get')) {
        dayCall += 1;
        if (dayCall === 1) {
          return new Response(
            JSON.stringify({
              data: {
                name: '上汽集团',
                klines: [
                  '2026-12-17,-40489700,16623700,23871500,3826100,-44315900,-16.37,0,0,0,0,14.82,-1.07',
                ],
              },
            }),
            { status: 200 },
          );
        }
        throw new Error('daykline timeout');
      }
      return new Response('{}', { status: 404 });
    };

    const noopLogger = { info: () => {}, warn: () => {}, error: () => {} } as unknown as DiagnosticLogger;
    const svc = new ScreenerAndDailyService(new HttpClient(mockFetch), noopLogger);

    const dealsRes = await svc.getStockDeals('600104', 40, true);
    expect(dealsRes.meta.source).toBe('tencent.deals');
    expect(dealsRes.data.items).toHaveLength(2);

    const cf1 = await svc.getStockCapitalFlow('600104', true);
    expect(cf1.data.daily).toHaveLength(1);
    expect(cf1.data.daily[0].mainRatio).toBe(-16.37);

    // Second force refresh where daykline drops: previously cached daily must remain intact
    const cf2 = await svc.getStockCapitalFlow('600104', true);
    expect(cf2.data.intraday).toHaveLength(1);
    expect(cf2.data.daily).toHaveLength(1);
    expect(cf2.data.daily[0].mainRatio).toBe(-16.37);
  });

  it('routes through optional cloud gateway with token auth and falls back cleanly without logging secrets', async () => {
    expect(normalizeCloudGatewayUrl('example.com/')).toBe('http://example.com');
    expect(normalizeCloudGatewayUrl('https://api.example.com///')).toBe('https://api.example.com');
    expect(normalizeCloudGatewayUrl('javascript:alert(1)')).toBe('');

    const logs: string[] = [];
    const seenAuth: string[] = [];
    const mockFetch = async (url: string, init?: RequestInit) => {
      const hdrs = (init?.headers ?? {}) as Record<string, string>;
      if (hdrs.Authorization) seenAuth.push(hdrs.Authorization);
      if (url.endsWith('/health')) {
        return new Response(JSON.stringify({ ok: true, retentionDays: 30 }), { status: 200 });
      }
      if (url.endsWith('/api/v1/stats')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              retentionDays: 30,
              totalSizeMb: 16.6,
              counts: { snapshotCount: 5500, capitalFlowCount: 5700, lhbCount: 1500, snapshotLatest: '2026-12-17' },
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/v1/stocks/600104/deals')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              code: '600104',
              preClose: 14.9,
              items: [{ time: '14:59:00', price: 14.82, lots: 500, dealCount: 10, amount: 741000, side: 'buy', tier: 'large' }],
              buyAmount: 741000,
              sellAmount: 0,
              largeOrderCount: 1,
            },
            meta: { freshness: 'live', source: 'cloud.eastmoney.deals', observedAt: '2026-12-17T07:00:00Z' },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 500 });
    };

    const secretToken = 'fdk_super_secret_unit_test_token_12345';
    const logger = {
      info: (_s: string, m: string) => logs.push(m),
      warn: (_s: string, m: string) => logs.push(m),
      error: (_s: string, m: string) => logs.push(m),
    } as unknown as DiagnosticLogger;
    const http = new HttpClient(mockFetch);
    const gateway = new CloudGatewayClient(
      http,
      () => ({ cloudApiEnabled: true, cloudApiUrl: 'https://api.example.com/', cloudApiToken: secretToken }),
      logger,
    );

    const probe = await gateway.testConnection('https://api.example.com', secretToken);
    expect(probe.ok).toBe(true);
    expect(probe.retentionDays).toBe(30);
    expect(probe.totalSizeMb).toBe(16.6);
    expect(seenAuth).toContain(`Bearer ${secretToken}`);

    const svc = new ScreenerAndDailyService(http, logger, gateway);
    const deals = await svc.getStockDeals('600104', 40, true);
    expect(deals.meta.source).toBe('cloud.eastmoney.deals');
    expect(deals.data.items).toHaveLength(1);
    expect(logs.join('\n')).not.toContain(secretToken);
  });
});
