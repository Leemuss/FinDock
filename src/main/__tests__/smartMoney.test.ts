import { describe, expect, it } from 'vitest';
import {
  classifyTradingSeat,
  parseBoughtStocksList,
  shortenSeatName,
} from '../../shared/domain/hotMoneySeats';
import { parseTencentSmartbox } from '../marketDataService';
import {
  buildSafeResponseHeaders,
  decodeCapacitorHttpBody,
} from '../../renderer/mobile/capacitorRuntime';
import { HttpClient } from '../httpClient';
import { SmartMoneyService } from '../smartMoneyService';
import type { DiagnosticLogger } from '../logger';

function createStubLogger(): DiagnosticLogger {
  return {
    info: () => {},
    warn: () => {},
    error: () => {},
    getRecent: () => [],
  } as unknown as DiagnosticLogger;
}

describe('Smart Money Seat Classification & Android Search Resilience', () => {
  it('classifies well-known hot-money, institution, northbound, quant and retail seats accurately', () => {
    expect(classifyTradingSeat('国泰海通证券股份有限公司上海江苏路证券营业部')).toMatchObject({
      category: 'hot-money',
      label: '章盟主',
      isKnown: true,
    });
    expect(classifyTradingSeat('中国银河证券股份有限公司大连黄河路证券营业部')).toMatchObject({
      category: 'hot-money',
      label: '陈小群',
      isKnown: true,
    });
    expect(classifyTradingSeat('机构专用')).toMatchObject({
      category: 'institution',
      label: '机构专用',
    });
    expect(classifyTradingSeat('沪股通专用')).toMatchObject({
      category: 'northbound',
      label: '沪股通',
    });
    expect(classifyTradingSeat('高盛(中国)证券有限责任公司上海浦东新区世纪大道证券营业部')).toMatchObject({
      category: 'quant',
      label: '量化席位',
    });
    expect(classifyTradingSeat('东方财富证券股份有限公司拉萨东环路第二证券营业部')).toMatchObject({
      category: 'retail',
      label: '拉萨散户',
    });
    expect(classifyTradingSeat('某地方券商普通营业部')).toMatchObject({
      category: 'broker',
      isKnown: false,
    });
    expect(shortenSeatName('开源证券股份有限公司西安西大街证券营业部')).toBe('开源证券西安西大街');
  });

  it('zips and deduplicates RPT_OPERATEDEPT_ACTIVE bought stocks list', () => {
    const stocks = parseBoughtStocksList(
      '600519.SH 000001.SZ 600519.SH 300750.SZ',
      '贵州茅台 平安银行 贵州茅台 宁德时代',
    );
    expect(stocks).toEqual([
      { code: '600519', name: '贵州茅台' },
      { code: '000001', name: '平安银行' },
      { code: '300750', name: '宁德时代' },
    ]);
  });

  it('parses Tencent smartbox fallback across A-shares, indices, ETFs, funds, HK and US tickers', () => {
    const raw =
      'v_hint="sh~600519~\\u8d35\\u5dde\\u8305\\u53f0~gzmt~GP-A^' +
      'sh~000001~\\u4e0a\\u8bc1\\u6307\\u6570~szzs~ZS^' +
      'sh~510300~\\u6caa\\u6df1300ETF~hs300~ETF^' +
      'jj~110011~\\u6613\\u65b9\\u8fbe\\u4e2d\\u5c0f\\u76d8~yfd~KJ^' +
      'hk~00700~\\u817e\\u8baf\\u63a7\\u80a1~txkg~GP^' +
      'us~nvda.oq~\\u82f1\\u4f1f\\u8fbe~ywd~GP^' +
      'us~lkncy.pk~\\u745e\\u5e78\\u5496\\u5561~rxkf~GP"';

    const items = parseTencentSmartbox(raw);
    expect(items.map((x) => [x.identifier, x.name, x.marketName])).toEqual([
      ['600519', '贵州茅台', '沪A'],
      ['index:1.000001', '上证指数', 'A股指数'],
      ['510300', '沪深300ETF', '场内基金'],
      ['fund:110011', '易方达中小盘', '场外基金'],
      ['global:116.00700', '腾讯控股', '港股'],
      ['global:105.NVDA', '英伟达', '美股'],
      ['global:153.LKNCY', '瑞幸咖啡', '美股粉单'],
    ]);
  });

  it('hardens CapacitorHttp response decoding and invalid header filtering', () => {
    // Base64 UTF-8 JSON (like search-codetable text/javascript response on Android)
    const sampleJson = JSON.stringify({ code: '0', result: [{ code: '600519', shortName: '贵州茅台' }] });
    const b64 = Buffer.from(sampleJson, 'utf8').toString('base64');
    const decoded = new TextDecoder('utf-8').decode(decodeCapacitorHttpBody(b64));
    expect(JSON.parse(decoded).result[0].shortName).toBe('贵州茅台');

    // Plain JSON string fallback (must not corrupt via atob)
    const rawDecoded = new TextDecoder('utf-8').decode(decodeCapacitorHttpBody(sampleJson));
    expect(JSON.parse(rawDecoded).code).toBe('0');

    // Already-parsed JS object (application/json path in CapacitorHttp)
    const objDecoded = new TextDecoder('utf-8').decode(decodeCapacitorHttpBody({ ok: true }));
    expect(JSON.parse(objDecoded)).toEqual({ ok: true });

    // Invalid Android HttpURLConnection headers must never throw TypeError
    const headers = buildSafeResponseHeaders({
      '': 'bad-empty-key',
      null: 'HTTP/1.1 200 OK',
      ':status': '200',
      'X-Bad-Value': '中文非ASCII值',
      'Content-Type': 'text/javascript;charset=utf-8',
      'Content-Length': '361',
    });
    expect(headers.get('content-type')).toBe('text/javascript;charset=utf-8');
    expect(headers.get('content-length')).toBe('361');
    expect(Array.from(headers.keys()).sort()).toEqual(['content-length', 'content-type']);
  });

  it('aggregates active hot-money seats and per-stock LHB buy/sell seats cleanly', async () => {
    const mockFetch = async (url: string): Promise<Response> => {
      if (url.includes('RPT_OPERATEDEPT_ACTIVE')) {
        return new Response(
          JSON.stringify({
            result: {
              count: 2,
              data: [
                {
                  OPERATEDEPT_CODE: '1001',
                  OPERATEDEPT_NAME: '国泰海通证券股份有限公司上海江苏路证券营业部',
                  ONLIST_DATE: '2026-12-15 00:00:00',
                  BUYER_APPEAR_NUM: 3,
                  SELLER_APPEAR_NUM: 1,
                  TOTAL_BUYAMT: 250_000_000,
                  TOTAL_SELLAMT: 30_000_000,
                  TOTAL_NETAMT: 220_000_000,
                  BUY_STOCK: '600519.SH 000001.SZ',
                  SECURITY_NAME_ABBR: '贵州茅台 平安银行',
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('RPT_BILLBOARD_DAILYDETAILSBUY')) {
        return new Response(
          JSON.stringify({
            result: {
              count: 2,
              data: [
                {
                  SECURITY_CODE: '603991',
                  TRADE_DATE: '2026-12-15 00:00:00',
                  TRADE_ID: 'T1',
                  OPERATEDEPT_CODE: '0',
                  OPERATEDEPT_NAME: '机构专用',
                  EXPLANATION: '涨幅偏离值达7%',
                  CLOSE_PRICE: 136,
                  CHANGE_RATE: 10.0,
                  BUY: 120_000_000,
                  SELL: 0,
                  NET: 120_000_000,
                  TOTAL_BUYRIO: 0.08,
                },
                {
                  SECURITY_CODE: '603991',
                  TRADE_DATE: '2026-12-15 00:00:00',
                  TRADE_ID: 'T1',
                  OPERATEDEPT_CODE: '1002',
                  OPERATEDEPT_NAME: '中国银河证券股份有限公司大连黄河路证券营业部',
                  EXPLANATION: '涨幅偏离值达7%',
                  CLOSE_PRICE: 136,
                  CHANGE_RATE: 10.0,
                  BUY: 80_000_000,
                  SELL: 5_000_000,
                  NET: 75_000_000,
                  TOTAL_BUYRIO: 0.05,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ result: { count: 0, data: [] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const svc = new SmartMoneyService(new HttpClient(mockFetch), createStubLogger());
    const active = await svc.getActiveHotMoneySeats({ category: 'hot-money' });
    expect(active.data.items).toHaveLength(1);
    expect(active.data.items[0].tag.label).toBe('章盟主');
    expect(active.data.items[0].boughtStocks[0]).toEqual({ code: '600519', name: '贵州茅台' });

    const stockLhb = await svc.getStockLhbSeats('603991');
    expect(stockLhb.data.days).toHaveLength(1);
    expect(stockLhb.data.days[0].institutionCount).toBe(1);
    expect(stockLhb.data.days[0].hotMoneyCount).toBe(1);
    expect(stockLhb.data.days[0].buySeats[1].tag.label).toBe('陈小群');
  });

  it('resolves stock names via Tencent qt.gtimg.cn when LHB seat trail omits SECURITY_NAME_ABBR', async () => {
    const mockFetch = async (url: string): Promise<Response> => {
      if (url.includes('RPT_BILLBOARD_DAILYDETAILSBUY')) {
        return new Response(
          JSON.stringify({
            result: {
              count: 2,
              data: [
                {
                  SECURITY_CODE: '000158',
                  TRADE_DATE: '2026-12-15 00:00:00',
                  TRADE_ID: 'T1',
                  CLOSE_PRICE: 22.66,
                  CHANGE_RATE: -10.01,
                  BUY: 151_000_000,
                  SELL: 366_000_000,
                  NET: -215_000_000,
                  EXPLANATION: '日跌幅偏离值达到7%的前5只证券',
                },
                {
                  SECURITY_CODE: '300258',
                  TRADE_DATE: '2026-12-15 00:00:00',
                  TRADE_ID: 'T2',
                  CLOSE_PRICE: 12.8,
                  CHANGE_RATE: 10.0,
                  BUY: 80_000_000,
                  SELL: 10_000_000,
                  NET: 70_000_000,
                  EXPLANATION: '日涨幅偏离值达到7%的前5只证券',
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('RPT_BILLBOARD_DAILYDETAILSSELL')) {
        return new Response(JSON.stringify({ result: { count: 0, data: [] } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('qt.gtimg.cn')) {
        // Encode pure ASCII + UTF-8 test names (GBK compatible for ASCII; test uses Latin-safe or real GBK bytes)
        const payload = 'v_sz000158="51~ChangShanBM~000158~22.66";v_sz300258="51~JingDuanKJ~300258~12.80";';
        return new Response(payload, { status: 200 });
      }
      throw new Error('EastMoney ulist down');
    };

    const svc = new SmartMoneyService(new HttpClient(mockFetch), createStubLogger());
    const trail = await svc.getSeatTradeHistory({
      deptCode: '80568173',
      deptName: '深股通专用',
    });
    expect(trail.data.records).toHaveLength(2);
    expect(trail.data.records.find((r) => r.code === '000158')?.name).toBe('ChangShanBM');
    expect(trail.data.records.find((r) => r.code === '300258')?.name).toBe('JingDuanKJ');
    expect(trail.data.topStocks.find((s) => s.code === '000158')?.name).toBe('ChangShanBM');
  });
});
