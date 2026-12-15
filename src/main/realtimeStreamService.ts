import https from 'node:https';
import type { ClientRequest } from 'node:http';
import {
  IntradayPoint,
  IntradaySeries,
  RealtimeIntradayTick,
  RealtimeQuoteTick,
  RealtimeStreamStatus,
  StockQuote,
} from '../shared/types';
import {
  displayAssetCode,
  getAssetMarketMeta,
  isMutualFundId,
  normalizeAssetIdentifier,
  toEastMoneySecId,
} from '../shared/domain/assetIdentifier';
import { buildEastMoneyHostVariants } from './httpClient';
import { DiagnosticLogger } from './logger';
import { MarketDataService } from './marketDataService';

const SSE_STOCK_FIELDS =
  'f43,f44,f45,f46,f47,f48,f50,f57,f58,f60,f116,f117,f162,f167,f168,f169,f170,f171';
const SSE_UT = 'fa5fd1943c7b386f172d6893dbfba10b';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function finiteNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '' || val === '-') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function validStr(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const t = val.trim();
  return t && t !== '-' ? t : null;
}

export function extractSseEvents(buffer: string): { events: string[]; remainder: string } {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const remainder = blocks.pop() ?? '';
  const events: string[] = [];
  for (const block of blocks) {
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length > 0) {
      events.push(dataLines.join('\n'));
    }
  }
  return { events, remainder };
}

export function mergeSseQuoteFrame(
  prev: StockQuote | null,
  identifier: string,
  root: Record<string, unknown>,
  observedAt = new Date().toISOString(),
): StockQuote | null {
  const d = root.data as Record<string, unknown> | undefined;
  if (!d || typeof d !== 'object') return prev;

  const meta = getAssetMarketMeta(identifier);
  const price = finiteNum(d.f43) ?? prev?.price ?? 0;
  if (price <= 0) return prev;

  const previousClose = finiteNum(d.f60) ?? prev?.previousClose ?? 0;
  const rawChange = finiteNum(d.f169);
  const rawPct = finiteNum(d.f170);

  const change =
    rawChange !== null
      ? rawChange
      : previousClose > 0
        ? Number((price - previousClose).toFixed(4))
        : (prev?.change ?? 0);
  const changePercent =
    rawPct !== null
      ? rawPct
      : previousClose > 0
        ? Number((((price - previousClose) / previousClose) * 100).toFixed(2))
        : (prev?.changePercent ?? 0);

  const name = validStr(d.f58) ?? prev?.name ?? displayAssetCode(identifier);
  return {
    code: identifier,
    name,
    price,
    change,
    changePercent,
    open: finiteNum(d.f46) ?? prev?.open ?? 0,
    high: finiteNum(d.f44) ?? prev?.high ?? 0,
    low: finiteNum(d.f45) ?? prev?.low ?? 0,
    previousClose,
    volume: finiteNum(d.f47) ?? prev?.volume ?? 0,
    amount: finiteNum(d.f48) ?? prev?.amount ?? 0,
    valueKind: 'market',
    observedAt,
    source: 'eastmoney-sse',
    marketName: meta.label,
    currency: meta.currency,
    peRatio: finiteNum(d.f162) ?? prev?.peRatio ?? null,
    pbRatio: finiteNum(d.f167) ?? prev?.pbRatio ?? null,
    turnoverRate: finiteNum(d.f168) ?? prev?.turnoverRate ?? null,
    volumeRatio: finiteNum(d.f50) ?? prev?.volumeRatio ?? null,
    amplitude: finiteNum(d.f171) ?? prev?.amplitude ?? null,
    totalMarketCap: finiteNum(d.f116) ?? prev?.totalMarketCap ?? null,
    floatMarketCap: finiteNum(d.f117) ?? prev?.floatMarketCap ?? null,
  };
}

export function mergeSseIntradayFrame(
  prev: IntradaySeries | null,
  root: Record<string, unknown>,
): IntradaySeries | null {
  const d = root.data as Record<string, unknown> | undefined;
  if (!d || typeof d !== 'object') return prev;

  const isFull = Number(root.full) === 1;
  const previousClose = finiteNum(d.preClose) ?? prev?.previousClose ?? 0;
  const rawTrends = Array.isArray(d.trends) ? (d.trends as string[]) : [];
  if (rawTrends.length === 0 && !isFull) return prev;

  const byTime = new Map<string, IntradayPoint>();
  if (!isFull && prev) {
    for (const pt of prev.points) {
      byTime.set(pt.time, pt);
    }
  }

  for (const row of rawTrends) {
    if (typeof row !== 'string') continue;
    const cols = row.split(',');
    if (cols.length < 3) continue;
    const time = cols[0].trim();
    const price = finiteNum(cols[2]) ?? finiteNum(cols[1]);
    if (!time || price === null || price <= 0) continue;
    const avg = (cols.length > 7 ? finiteNum(cols[7]) : null) ?? price;
    const change = previousClose > 0 ? price - previousClose : 0;
    const changePercent = previousClose > 0 ? (change / previousClose) * 100 : 0;
    byTime.set(time, {
      time,
      price,
      change,
      changePercent,
      averagePrice: avg > 0 ? avg : price,
      volume: (cols.length > 5 ? finiteNum(cols[5]) : null) ?? 0,
      amount: (cols.length > 6 ? finiteNum(cols[6]) : null) ?? 0,
    });
  }

  const points = Array.from(byTime.values()).sort((a, b) => a.time.localeCompare(b.time));
  if (points.length === 0) return prev;
  return { previousClose, points };
}

interface StreamTarget {
  code: string;
  secId: string;
  includeIntraday: boolean;
  days: 1 | 5;
}

export interface RealtimeStreamCallbacks {
  onQuote: (tick: RealtimeQuoteTick) => void;
  onIntraday: (tick: RealtimeIntradayTick) => void;
  onStatus: (status: RealtimeStreamStatus) => void;
}

export class RealtimeStreamService {
  private target: StreamTarget | null = null;
  private paused = false;
  private disposed = false;

  private quoteReq: ClientRequest | null = null;
  private intradayReq: ClientRequest | null = null;
  private quoteReconnectTimer: NodeJS.Timeout | null = null;
  private intradayReconnectTimer: NodeJS.Timeout | null = null;
  private fallbackPollTimer: NodeJS.Timeout | null = null;
  private sseRetryFromFallbackTimer: NodeJS.Timeout | null = null;

  private quoteHostIdx = 0;
  private intradayHostIdx = 0;
  private quoteConsecutiveErrors = 0;
  private intradayConsecutiveErrors = 0;

  private lastQuote: StockQuote | null = null;
  private lastIntraday: IntradaySeries | null = null;
  private status: RealtimeStreamStatus = {
    mode: 'idle',
    activeCode: null,
    includeIntraday: false,
    days: 1,
    connected: false,
    lastTickAt: null,
    tickCount: 0,
  };

  constructor(
    private readonly market: MarketDataService,
    private readonly logger: DiagnosticLogger,
    private readonly callbacks: RealtimeStreamCallbacks,
  ) {}

  getStatus(): RealtimeStreamStatus {
    return { ...this.status };
  }

  private emitStatus(patch: Partial<RealtimeStreamStatus>): RealtimeStreamStatus {
    this.status = { ...this.status, ...patch };
    this.callbacks.onStatus(this.getStatus());
    return this.getStatus();
  }

  subscribe(params: {
    code: string;
    includeIntraday?: boolean;
    days?: 1 | 5;
  }): RealtimeStreamStatus {
    if (this.disposed) return this.getStatus();
    const normalized = normalizeAssetIdentifier(params.code);
    if (!normalized || isMutualFundId(normalized)) {
      return this.unsubscribe();
    }

    let secId: string;
    try {
      secId = toEastMoneySecId(normalized);
    } catch {
      return this.unsubscribe();
    }

    const includeIntraday = Boolean(params.includeIntraday);
    const days: 1 | 5 = params.days === 5 ? 5 : 1;

    // Avoid tearing down an identical active stream
    if (
      this.target &&
      this.target.code === normalized &&
      this.target.includeIntraday === includeIntraday &&
      this.target.days === days &&
      !this.paused &&
      (this.quoteReq || this.fallbackPollTimer)
    ) {
      return this.getStatus();
    }

    const sameSymbol = this.target?.code === normalized;
    this.teardownConnections();
    this.target = { code: normalized, secId, includeIntraday, days };
    if (!sameSymbol) {
      this.lastQuote = null;
      this.lastIntraday = null;
      this.quoteConsecutiveErrors = 0;
      this.intradayConsecutiveErrors = 0;
    } else if (!includeIntraday) {
      this.lastIntraday = null;
    }

    if (this.paused) {
      return this.emitStatus({
        mode: 'paused',
        activeCode: normalized,
        includeIntraday,
        days,
        connected: false,
      });
    }

    this.emitStatus({
      mode: 'sse',
      activeCode: normalized,
      includeIntraday,
      days,
      connected: false,
    });
    this.openQuoteSse();
    if (includeIntraday) {
      this.openIntradaySse();
    }
    return this.getStatus();
  }

  unsubscribe(): RealtimeStreamStatus {
    this.teardownConnections();
    this.target = null;
    this.lastQuote = null;
    this.lastIntraday = null;
    return this.emitStatus({
      mode: 'idle',
      activeCode: null,
      includeIntraday: false,
      days: 1,
      connected: false,
    });
  }

  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.teardownConnections();
    if (this.target) {
      this.emitStatus({ mode: 'paused', connected: false });
      this.logger.info('stream', `Paused realtime stream for ${this.target.code}`);
    }
  }

  resume(): void {
    if (!this.paused || this.disposed) return;
    this.paused = false;
    if (!this.target) return;
    this.quoteConsecutiveErrors = 0;
    this.intradayConsecutiveErrors = 0;
    this.emitStatus({ mode: 'sse', connected: false });
    this.openQuoteSse();
    if (this.target.includeIntraday) {
      this.openIntradaySse();
    }
    this.logger.info('stream', `Resumed realtime stream for ${this.target.code}`);
  }

  dispose(): void {
    this.disposed = true;
    this.teardownConnections();
    this.target = null;
  }

  private teardownConnections(): void {
    if (this.quoteReconnectTimer) {
      clearTimeout(this.quoteReconnectTimer);
      this.quoteReconnectTimer = null;
    }
    if (this.intradayReconnectTimer) {
      clearTimeout(this.intradayReconnectTimer);
      this.intradayReconnectTimer = null;
    }
    if (this.fallbackPollTimer) {
      clearInterval(this.fallbackPollTimer);
      this.fallbackPollTimer = null;
    }
    if (this.sseRetryFromFallbackTimer) {
      clearTimeout(this.sseRetryFromFallbackTimer);
      this.sseRetryFromFallbackTimer = null;
    }
    if (this.quoteReq) {
      const r = this.quoteReq;
      this.quoteReq = null;
      r.removeAllListeners();
      r.destroy();
    }
    if (this.intradayReq) {
      const r = this.intradayReq;
      this.intradayReq = null;
      r.removeAllListeners();
      r.destroy();
    }
  }

  private openQuoteSse(): void {
    const target = this.target;
    if (!target || this.paused || this.disposed) return;

    const baseUrl =
      `https://push2.eastmoney.com/api/qt/stock/sse?fltt=2&invt=2&ut=${SSE_UT}` +
      `&fields=${SSE_STOCK_FIELDS}&secid=${encodeURIComponent(target.secId)}`;
    const variants = buildEastMoneyHostVariants(baseUrl);
    const url = variants[this.quoteHostIdx % variants.length];
    this.quoteHostIdx += 1;

    let buffer = '';
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': USER_AGENT,
          Referer: 'https://quote.eastmoney.com/',
          Accept: 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
      },
      (res) => {
        if (this.quoteReq !== req || this.paused || this.disposed) {
          res.destroy();
          return;
        }
        if ((res.statusCode ?? 0) >= 400) {
          res.resume();
          this.handleQuoteSseDrop(`HTTP ${res.statusCode}`);
          return;
        }

        this.quoteConsecutiveErrors = 0;
        this.emitStatus({ mode: 'sse', connected: true });

        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          if (this.quoteReq !== req || this.paused || this.disposed) return;
          buffer += chunk;
          const { events, remainder } = extractSseEvents(buffer);
          buffer = remainder;
          for (const raw of events) {
            try {
              const parsed = JSON.parse(raw) as Record<string, unknown>;
              const prevPrice = this.lastQuote?.price ?? null;
              const merged = mergeSseQuoteFrame(this.lastQuote, target.code, parsed);
              if (merged) {
                const direction: 'up' | 'down' | 'flat' =
                  prevPrice === null
                    ? 'flat'
                    : merged.price > prevPrice
                      ? 'up'
                      : merged.price < prevPrice
                        ? 'down'
                        : 'flat';
                this.lastQuote = merged;
                this.emitStatus({
                  mode: 'sse',
                  connected: true,
                  lastTickAt: merged.observedAt,
                  tickCount: this.status.tickCount + 1,
                });
                this.callbacks.onQuote({
                  code: target.code,
                  quote: merged,
                  direction,
                  mode: 'sse',
                });
              }
            } catch {
              // Ignore malformed heartbeat frames
            }
          }
        });

        res.on('end', () => {
          if (this.quoteReq === req) {
            this.handleQuoteSseDrop('stream-ended');
          }
        });
        res.on('error', (err) => {
          if (this.quoteReq === req) {
            this.handleQuoteSseDrop(err.message);
          }
        });
      },
    );

    this.quoteReq = req;
    req.on('error', (err) => {
      if (this.quoteReq === req) {
        this.handleQuoteSseDrop(err.message);
      }
    });
    req.setTimeout(35_000, () => {
      if (this.quoteReq === req) {
        req.destroy(new Error('sse-idle-timeout'));
      }
    });
  }

  private handleQuoteSseDrop(reason: string): void {
    if (this.quoteReq) {
      const r = this.quoteReq;
      this.quoteReq = null;
      r.removeAllListeners();
      r.destroy();
    }
    if (!this.target || this.paused || this.disposed) return;

    this.quoteConsecutiveErrors += 1;
    if (this.quoteConsecutiveErrors >= 3) {
      this.logger.warn(
        'stream',
        `Quote SSE dropped (${reason}) 3x for ${this.target.code}, falling back to 3.5s poll`,
      );
      this.startFallbackPolling();
      return;
    }

    const delayMs = Math.min(15_000, 2000 * Math.pow(2, this.quoteConsecutiveErrors - 1));
    this.emitStatus({ connected: false });
    this.quoteReconnectTimer = setTimeout(() => {
      this.quoteReconnectTimer = null;
      this.openQuoteSse();
    }, delayMs);
  }

  private startFallbackPolling(): void {
    if (!this.target || this.paused || this.disposed) return;
    if (this.fallbackPollTimer) return;

    this.emitStatus({ mode: 'fallback-poll', connected: true });
    const tick = async () => {
      const target = this.target;
      if (!target || this.paused || this.disposed) return;
      try {
        const res = await this.market.getQuotes([target.code], true);
        const q = res.data[0];
        if (q) {
          const prevPrice = this.lastQuote?.price ?? null;
          const direction: 'up' | 'down' | 'flat' =
            prevPrice === null
              ? 'flat'
              : q.price > prevPrice
                ? 'up'
                : q.price < prevPrice
                  ? 'down'
                  : 'flat';
          this.lastQuote = q;
          this.emitStatus({
            mode: 'fallback-poll',
            connected: true,
            lastTickAt: q.observedAt,
            tickCount: this.status.tickCount + 1,
          });
          this.callbacks.onQuote({
            code: target.code,
            quote: q,
            direction,
            mode: 'fallback-poll',
          });
        }
      } catch {
        // Keep silent during transient network dips
      }
    };

    void tick();
    this.fallbackPollTimer = setInterval(() => void tick(), 3500);

    // Retry upgrading back to native SSE after 60 seconds
    this.sseRetryFromFallbackTimer = setTimeout(() => {
      this.sseRetryFromFallbackTimer = null;
      if (!this.target || this.paused || this.disposed) return;
      if (this.fallbackPollTimer) {
        clearInterval(this.fallbackPollTimer);
        this.fallbackPollTimer = null;
      }
      this.quoteConsecutiveErrors = 0;
      this.openQuoteSse();
    }, 60_000);
  }

  private openIntradaySse(): void {
    const target = this.target;
    if (!target || !target.includeIntraday || this.paused || this.disposed) return;

    const baseUrl =
      'https://push2his.eastmoney.com/api/qt/stock/trends2/sse' +
      `?secid=${encodeURIComponent(target.secId)}&ndays=${target.days}&iscr=0&iscca=0` +
      '&fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11&fields2=f51,f52,f53,f54,f55,f56,f57,f58';
    const variants = buildEastMoneyHostVariants(baseUrl);
    const url = variants[this.intradayHostIdx % variants.length];
    this.intradayHostIdx += 1;

    let buffer = '';
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': USER_AGENT,
          Referer: 'https://quote.eastmoney.com/',
          Accept: 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
      },
      (res) => {
        if (this.intradayReq !== req || this.paused || this.disposed) {
          res.destroy();
          return;
        }
        if ((res.statusCode ?? 0) >= 400) {
          res.resume();
          this.handleIntradaySseDrop();
          return;
        }

        this.intradayConsecutiveErrors = 0;
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          if (this.intradayReq !== req || this.paused || this.disposed) return;
          buffer += chunk;
          const { events, remainder } = extractSseEvents(buffer);
          buffer = remainder;
          for (const raw of events) {
            try {
              const parsed = JSON.parse(raw) as Record<string, unknown>;
              const merged = mergeSseIntradayFrame(this.lastIntraday, parsed);
              if (merged) {
                this.lastIntraday = merged;
                this.callbacks.onIntraday({
                  code: target.code,
                  days: target.days,
                  series: merged,
                });
              }
            } catch {
              // Ignore non-JSON heartbeat
            }
          }
        });

        res.on('end', () => {
          if (this.intradayReq === req) this.handleIntradaySseDrop();
        });
        res.on('error', () => {
          if (this.intradayReq === req) this.handleIntradaySseDrop();
        });
      },
    );

    this.intradayReq = req;
    req.on('error', () => {
      if (this.intradayReq === req) this.handleIntradaySseDrop();
    });
    req.setTimeout(70_000, () => {
      if (this.intradayReq === req) {
        req.destroy(new Error('intraday-sse-timeout'));
      }
    });
  }

  private handleIntradaySseDrop(): void {
    if (this.intradayReq) {
      const r = this.intradayReq;
      this.intradayReq = null;
      r.removeAllListeners();
      r.destroy();
    }
    if (!this.target || !this.target.includeIntraday || this.paused || this.disposed) return;
    this.intradayConsecutiveErrors += 1;
    const delayMs = Math.min(20_000, 3000 * Math.pow(2, Math.min(3, this.intradayConsecutiveErrors - 1)));
    this.intradayReconnectTimer = setTimeout(() => {
      this.intradayReconnectTimer = null;
      this.openIntradaySse();
    }, delayMs);
  }
}
