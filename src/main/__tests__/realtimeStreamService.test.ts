import { describe, expect, it } from 'vitest';
import {
  extractSseEvents,
  mergeSseIntradayFrame,
  mergeSseQuoteFrame,
} from '../realtimeStreamService';

describe('realtimeStreamService pure protocol helpers', () => {
  it('extracts fragmented and CRLF-delimited SSE data blocks cleanly', () => {
    const chunk1 = 'event: message\r\ndata: {"full":1,"data":{"f43":10.5}}\r\n\r\ndata: {"full":0,';
    const first = extractSseEvents(chunk1);
    expect(first.events).toEqual(['{"full":1,"data":{"f43":10.5}}']);
    expect(first.remainder).toBe('data: {"full":0,');

    const chunk2 = `${first.remainder}"data":{"f43":10.6}}\n\n: keepalive\n\ndata: {"full":0,"data":{"f43":10.7}}\n\n`;
    const second = extractSseEvents(chunk2);
    expect(second.events).toEqual([
      '{"full":0,"data":{"f43":10.6}}',
      '{"full":0,"data":{"f43":10.7}}',
    ]);
    expect(second.remainder).toBe('');
  });

  it('merges full snapshot and sparse delta quote frames without losing static metadata', () => {
    const snapshot = mergeSseQuoteFrame(
      null,
      '600519',
      {
        full: 1,
        data: {
          f43: 1510.5,
          f44: 1520.0,
          f45: 1498.0,
          f46: 1500.0,
          f47: 18500,
          f48: 2780000000,
          f50: 1.15,
          f58: '贵州茅台',
          f60: 1500.0,
          f116: 1890000000000,
          f117: 1890000000000,
          f162: 22.4,
          f167: 8.1,
          f168: 0.15,
          f169: 10.5,
          f170: 0.7,
          f171: 1.47,
        },
      },
      '2026-12-15T06:30:00.000Z',
    );

    expect(snapshot).not.toBeNull();
    expect(snapshot?.name).toBe('贵州茅台');
    expect(snapshot?.price).toBe(1510.5);
    expect(snapshot?.change).toBe(10.5);
    expect(snapshot?.changePercent).toBe(0.7);
    expect(snapshot?.source).toBe('eastmoney-sse');

    // Sparse delta only sends f43 (new price) and f47 (updated volume)
    const delta = mergeSseQuoteFrame(
      snapshot,
      '600519',
      {
        full: 0,
        data: {
          f43: 1515.0,
          f47: 19200,
        },
      },
      '2026-12-15T06:30:02.000Z',
    );

    expect(delta).not.toBeNull();
    expect(delta?.price).toBe(1515.0);
    expect(delta?.volume).toBe(19200);
    // Derived change & changePercent against preserved previousClose = 1500
    expect(delta?.change).toBe(15);
    expect(delta?.changePercent).toBe(1);
    // Preserved fields from snapshot
    expect(delta?.name).toBe('贵州茅台');
    expect(delta?.open).toBe(1500.0);
    expect(delta?.previousClose).toBe(1500.0);
    expect(delta?.peRatio).toBe(22.4);
    expect(delta?.totalMarketCap).toBe(1890000000000);
    expect(delta?.observedAt).toBe('2026-12-15T06:30:02.000Z');
  });

  it('supports global OTC Pink Sheet quotes and preserves previous quote on invalid delta', () => {
    const lkncy = mergeSseQuoteFrame(
      null,
      'global:153.LKNCY',
      {
        full: 1,
        data: {
          f43: 27.45,
          f58: '瑞幸咖啡(ADR)',
          f60: 27.0,
          f46: 27.1,
          f44: 27.8,
          f45: 26.9,
        },
      },
      '2026-12-15T06:31:00.000Z',
    );
    expect(lkncy?.currency).toBe('USD');
    expect(lkncy?.marketName).toContain('粉单');
    expect(lkncy?.price).toBe(27.45);

    // Empty / heartbeat frame must not overwrite valid quote
    const untouched = mergeSseQuoteFrame(lkncy, 'global:153.LKNCY', { full: 0, data: null });
    expect(untouched).toBe(lkncy);
  });

  it('merges full intraday snapshot and upserts/appends incremental trends2 delta bars in order', () => {
    const initial = mergeSseIntradayFrame(null, {
      full: 1,
      data: {
        preClose: 100.0,
        trends: [
          '2026-12-15 09:30,100.5,100.5,100.8,100.2,1200,120600,100.5',
          '2026-12-15 09:31,100.5,101.0,101.2,100.4,1500,151200,100.78',
        ],
      },
    });

    expect(initial).not.toBeNull();
    expect(initial?.previousClose).toBe(100);
    expect(initial?.points).toHaveLength(2);
    expect(initial?.points[1].price).toBe(101.0);
    expect(initial?.points[1].averagePrice).toBe(100.78);

    // Delta updates 09:31 in place AND appends 09:32
    const updated = mergeSseIntradayFrame(initial, {
      full: 0,
      data: {
        trends: [
          '2026-12-15 09:31,100.5,101.5,101.6,100.4,1900,192000,101.05',
          '2026-12-15 09:32,101.5,102.0,102.1,101.4,2100,213500,101.42',
        ],
      },
    });

    expect(updated?.previousClose).toBe(100);
    expect(updated?.points).toHaveLength(3);
    expect(updated?.points[0].time).toBe('2026-12-15 09:30');
    expect(updated?.points[1].time).toBe('2026-12-15 09:31');
    expect(updated?.points[1].price).toBe(101.5);
    expect(updated?.points[1].averagePrice).toBe(101.05);
    expect(updated?.points[2].time).toBe('2026-12-15 09:32');
    expect(updated?.points[2].price).toBe(102.0);
    expect(updated?.points[2].changePercent).toBeCloseTo(2.0, 4);

    // Empty delta heartbeat returns previous reference unchanged
    const heartbeat = mergeSseIntradayFrame(updated, { full: 0, data: { trends: [] } });
    expect(heartbeat).toBe(updated);
  });
});
