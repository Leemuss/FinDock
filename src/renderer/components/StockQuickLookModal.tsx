import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  AdjustMode,
  AmountUnit,
  Candle,
  ChartPeriodKey,
  IntradaySeries,
  RealtimeIntradayTick,
  RealtimeStreamStatus,
  StockQuote,
  SubIndicatorKey,
} from '../../shared/types';
import {
  displayAssetCode,
  getAssetMarketMeta,
  isIndexId,
} from '../../shared/domain/assetIdentifier';
import {
  changeClass,
  formatAmount,
  formatPrice,
  formatSigned,
  formatVolume,
} from '../utils/format';
import { MarketChart } from './MarketChart';
import { DayRangeBar, TrendPill } from './QuoteVisuals';

interface StockQuickLookModalProps {
  code: string;
  siblingCodes?: string[];
  contextLabel?: string;
  quote?: StockQuote;
  inWatchlist: boolean;
  onChangeCode?: (nextCode: string) => void;
  onAddWatchlist: (code: string, name?: string) => Promise<void>;
  onRefreshQuote: (code: string) => Promise<void>;
  onClose: () => void;
  adjust: AdjustMode;
  onAdjustChange: (adj: AdjustMode) => void;
  subIndicator: SubIndicatorKey;
  onSubIndicatorChange: (sub: SubIndicatorKey) => void;
  showBoll: boolean;
  onToggleBoll: () => void;
  amountUnit: AmountUnit;
  resolvedTheme: 'light' | 'dark';
  streamStatus?: RealtimeStreamStatus | null;
  liveIntraday?: RealtimeIntradayTick | null;
  onPeriodNotify?: (period: ChartPeriodKey) => void;
}

export const StockQuickLookModal: React.FC<StockQuickLookModalProps> = ({
  code,
  siblingCodes,
  contextLabel,
  quote,
  inWatchlist,
  onChangeCode,
  onAddWatchlist,
  onRefreshQuote,
  onClose,
  adjust,
  onAdjustChange,
  subIndicator,
  onSubIndicatorChange,
  showBoll,
  onToggleBoll,
  amountUnit,
  resolvedTheme,
  streamStatus,
  liveIntraday,
  onPeriodNotify,
}) => {
  const [period, setPeriod] = useState<ChartPeriodKey>('day');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [intraday, setIntraday] = useState<IntradaySeries | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const meta = getAssetMarketMeta(code);
  const isIndex = isIndexId(code);
  const priceDigits = meta.priceDecimals ?? 2;
  const currencyPrefix = meta.isGlobal && meta.currencySymbol ? meta.currencySymbol : '';

  const siblings = siblingCodes && siblingCodes.length > 1 ? siblingCodes : [];
  const siblingIdx = siblings.indexOf(code);
  const hasPrev = siblingIdx > 0;
  const hasNext = siblingIdx >= 0 && siblingIdx < siblings.length - 1;

  // Close on Escape key (macOS Quick Look convention)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const loadChart = useCallback(
    async (force = false) => {
      setChartLoading(true);
      try {
        if (period === 'intraday' || period === 'fiveDay') {
          const res = await window.finDockApi.getIntraday({
            code,
            days: period === 'fiveDay' ? 5 : 1,
            forceRefresh: force,
          });
          setIntraday(res.data);
        } else {
          const res = await window.finDockApi.getCandles({
            code,
            period,
            adjust,
            count: 360,
            forceRefresh: force,
          });
          setCandles(res.data);
        }
      } finally {
        setChartLoading(false);
      }
    },
    [code, period, adjust],
  );

  useEffect(() => {
    void loadChart(false);
  }, [loadChart]);

  useEffect(() => {
    onPeriodNotify?.(period);
  }, [period, onPeriodNotify]);

  useEffect(() => {
    if (
      liveIntraday &&
      liveIntraday.code === code &&
      ((period === 'intraday' && liveIntraday.days === 1) ||
        (period === 'fiveDay' && liveIntraday.days === 5))
    ) {
      setIntraday(liveIntraday.series);
    }
  }, [liveIntraday, code, period]);

  const isStreamingThis = Boolean(
    streamStatus?.connected && streamStatus.activeCode === code,
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([onRefreshQuote(code), loadChart(true)]);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="quicklook-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="quicklook-sheet" onClick={(e) => e.stopPropagation()}>
        {/* macOS Quick-Look Frosted Header Bar */}
        <header className="quicklook-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
            {contextLabel && <span className="badge badge-muted">{contextLabel}</span>}
            <span style={{ fontSize: 16.5, fontWeight: 700 }}>
              {quote?.name || displayAssetCode(code)}
            </span>
            <span className="badge badge-muted mono">{displayAssetCode(code)}</span>
            <span className={`badge ${meta.isGlobal ? 'badge-accent' : 'badge-muted'}`}>
              {meta.label}
              {meta.isGlobal && meta.currency && meta.currency !== '点' ? ` · ${meta.currency}` : ''}
            </span>
            {isStreamingThis && (
              <span className="badge badge-live" title="已建立单焦点 SSE 实时增量推送连接">
                <span className="live-pulse-dot" />
                {streamStatus?.mode === 'fallback-poll' ? '实时刷新' : 'SSE 实时'}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {siblings.length > 1 && siblingIdx >= 0 && onChangeCode && (
              <div className="quicklook-stepper" title="快速切换当前列表中的上一只 / 下一只股票">
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 24, height: 24 }}
                  disabled={!hasPrev}
                  onClick={() => hasPrev && onChangeCode(siblings[siblingIdx - 1])}
                  title="上一只"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="tabular text-muted" style={{ fontSize: 11.5, padding: '0 6px' }}>
                  {siblingIdx + 1} / {siblings.length}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 24, height: 24 }}
                  disabled={!hasNext}
                  onClick={() => hasNext && onChangeCode(siblings[siblingIdx + 1])}
                  title="下一只"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}

            <button
              type="button"
              className={`btn btn-sm ${inWatchlist ? '' : 'btn-primary'}`}
              disabled={inWatchlist}
              onClick={() => void onAddWatchlist(code, quote?.name)}
            >
              {inWatchlist ? <Check size={12.5} /> : <Plus size={12.5} />}
              {inWatchlist ? '已在自选' : '加入自选'}
            </button>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleRefresh()}
              disabled={refreshing || chartLoading}
            >
              <RefreshCw size={12.5} className={refreshing || chartLoading ? 'spin' : ''} />
              刷新
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              title="关闭悬浮窗 (Esc)"
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                background: 'var(--bg-segmented)',
              }}
            >
              <X size={14.5} />
            </button>
          </div>
        </header>

        {/* Scrollable Sheet Content: Compact Quote Hero + Full-Width MarketChart */}
        <div className="quicklook-body">
          <div className="card-tight">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div className="quote-hero" style={{ alignItems: 'center' }}>
                <span className="quote-price-lg tabular">
                  {quote ? `${currencyPrefix}${formatPrice(quote.price, priceDigits)}` : '--'}
                </span>
                <TrendPill value={quote?.changePercent} size="md" />
                <span
                  className={`tabular ${changeClass(quote?.change)}`}
                  style={{ fontSize: 13.5, fontWeight: 600 }}
                >
                  {quote ? `${formatSigned(quote.change, priceDigits)} 今日` : '--'}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                {quote && (
                  <DayRangeBar
                    low={quote.low}
                    high={quote.high}
                    price={quote.price}
                    previousClose={quote.previousClose}
                  />
                )}
                <span className="quicklook-kbd" title="按 Esc 键可随时关闭">
                  ESC 关闭
                </span>
              </div>
            </div>

            <div className="quote-metrics-grid" style={{ marginTop: 10, paddingTop: 9 }}>
              <div className="metric-cell">
                <span className="metric-label">今开</span>
                <span className="metric-value tabular">{formatPrice(quote?.open, priceDigits)}</span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">昨收</span>
                <span className="metric-value tabular">
                  {formatPrice(quote?.previousClose, priceDigits)}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">最高</span>
                <span className="metric-value tabular text-rise">
                  {formatPrice(quote?.high, priceDigits)}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">最低</span>
                <span className="metric-value tabular text-fall">
                  {formatPrice(quote?.low, priceDigits)}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">成交量</span>
                <span className="metric-value tabular">{formatVolume(quote?.volume)}</span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">成交额</span>
                <span className="metric-value tabular">
                  {formatAmount(quote?.amount, amountUnit)}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">换手率</span>
                <span className="metric-value tabular">
                  {quote?.turnoverRate !== null && quote?.turnoverRate !== undefined
                    ? `${quote.turnoverRate.toFixed(2)}%`
                    : '--'}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">市盈率 (动)</span>
                <span className="metric-value tabular">
                  {quote?.peRatio !== null && quote?.peRatio !== undefined
                    ? quote.peRatio.toFixed(2)
                    : '--'}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">市净率</span>
                <span className="metric-value tabular">
                  {quote?.pbRatio !== null && quote?.pbRatio !== undefined
                    ? quote.pbRatio.toFixed(2)
                    : '--'}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">总市值</span>
                <span className="metric-value tabular">
                  {formatAmount(quote?.totalMarketCap, amountUnit)}
                </span>
              </div>
            </div>
          </div>

          <MarketChart
            code={code}
            isIndex={isIndex}
            period={period}
            onPeriodChange={setPeriod}
            adjust={adjust}
            onAdjustChange={onAdjustChange}
            subIndicator={subIndicator}
            onSubIndicatorChange={onSubIndicatorChange}
            showBoll={showBoll}
            onToggleBoll={onToggleBoll}
            candles={candles}
            intraday={intraday}
            loading={chartLoading}
            height={425}
            resolvedTheme={resolvedTheme}
          />
        </div>
      </div>
    </div>
  );
};
