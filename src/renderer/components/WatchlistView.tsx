import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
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
  StockSuggestion,
  SubIndicatorKey,
} from '../../shared/types';
import {
  displayAssetCode,
  getAssetMarketMeta,
  isIndexId,
  isMutualFundId,
} from '../../shared/domain/assetIdentifier';
import {
  changeClass,
  formatNav,
  formatPercent,
  formatPrice,
  formatSigned,
} from '../utils/format';
import { IntradayOrderFlowPanel } from './IntradayOrderFlowPanel';
import { MarketChart } from './MarketChart';
import { QuoteStatusLine, StockQuoteMetricsStrip } from './QuoteMetricsStrip';
import { DayRangeBar, TrendPill } from './QuoteVisuals';

interface WatchlistViewProps {
  watchlist: string[];
  quotes: Record<string, StockQuote>;
  selectedCode: string | null;
  onSelectCode: (code: string) => void;
  onSaveWatchlist: (codes: string[]) => Promise<void>;
  onRefreshQuotes: (extraCodes?: string[]) => Promise<void>;
  onOpenFundDetail: (fundId: string) => void;
  adjust: AdjustMode;
  onAdjustChange: (adj: AdjustMode) => void;
  subIndicator: SubIndicatorKey;
  onSubIndicatorChange: (sub: SubIndicatorKey) => void;
  showBoll: boolean;
  onToggleBoll: () => void;
  amountUnit: AmountUnit;
  resolvedTheme: 'light' | 'dark';
  onToast: (type: 'success' | 'danger' | 'info', text: string) => void;
  streamStatus?: RealtimeStreamStatus | null;
  liveIntraday?: RealtimeIntradayTick | null;
  onPeriodNotify?: (period: ChartPeriodKey) => void;
}

export const WatchlistView: React.FC<WatchlistViewProps> = ({
  watchlist,
  quotes,
  selectedCode,
  onSelectCode,
  onSaveWatchlist,
  onRefreshQuotes,
  onOpenFundDetail,
  adjust,
  onAdjustChange,
  subIndicator,
  onSubIndicatorChange,
  showBoll,
  onToggleBoll,
  amountUnit,
  resolvedTheme,
  onToast,
  streamStatus,
  liveIntraday,
  onPeriodNotify,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<StockSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  const [period, setPeriod] = useState<ChartPeriodKey>('day');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [intraday, setIntraday] = useState<IntradaySeries | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const activeCode = selectedCode ?? watchlist[0] ?? null;
  const activeQuote = activeCode ? quotes[activeCode] : undefined;
  const isTemporaryDetail = Boolean(activeCode && !watchlist.includes(activeCode));
  const activeIsFund = isMutualFundId(activeCode);
  const activeIsIndex = isIndexId(activeCode);
  const activeMeta = activeCode ? getAssetMarketMeta(activeCode) : null;

  useEffect(() => {
    const onDocDown = (e: PointerEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDocDown);
    return () => document.removeEventListener('pointerdown', onDocDown);
  }, []);

  useEffect(() => {
    const q = searchInput.trim();
    if (!q) {
      setSuggestions([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const list = await window.finDockApi.searchAssets(q).catch(() => []);
        if (!cancelled) setSuggestions(list);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 240);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchInput]);

  const chartSeqRef = useRef(0);

  const loadChart = useCallback(
    async (force = false) => {
      const seq = ++chartSeqRef.current;
      if (!activeCode || isMutualFundId(activeCode)) {
        setCandles([]);
        setIntraday(null);
        setChartLoading(false);
        return;
      }
      setChartLoading(true);
      try {
        if (period === 'intraday' || period === 'fiveDay') {
          const res = await window.finDockApi.getIntraday({
            code: activeCode,
            days: period === 'fiveDay' ? 5 : 1,
            forceRefresh: force,
          });
          if (seq === chartSeqRef.current) setIntraday(res.data);
        } else {
          const res = await window.finDockApi.getCandles({
            code: activeCode,
            period,
            adjust,
            count: 360,
            forceRefresh: force,
          });
          if (seq === chartSeqRef.current) setCandles(res.data);
        }
      } finally {
        if (seq === chartSeqRef.current) setChartLoading(false);
      }
    },
    [activeCode, period, adjust],
  );

  useEffect(() => {
    void loadChart(false);
  }, [loadChart]);

  useEffect(() => {
    onPeriodNotify?.(period);
  }, [period, onPeriodNotify]);

  useEffect(() => {
    if (
      activeCode &&
      liveIntraday &&
      liveIntraday.code === activeCode &&
      ((period === 'intraday' && liveIntraday.days === 1) ||
        (period === 'fiveDay' && liveIntraday.days === 5))
    ) {
      setIntraday(liveIntraday.series);
    }
  }, [liveIntraday, activeCode, period]);

  const isStreamingActive = Boolean(
    activeCode && streamStatus?.connected && streamStatus.activeCode === activeCode,
  );

  const handleAddAsset = async (identifier: string, label?: string) => {
    setDropdownOpen(false);
    setSearchInput('');
    if (watchlist.includes(identifier)) {
      onSelectCode(identifier);
      onToast('info', `${label || identifier} 已在自选列表中`);
      return;
    }
    await onSaveWatchlist([identifier, ...watchlist]);
    onSelectCode(identifier);
    await onRefreshQuotes([identifier]);
    onToast('success', `已添加 ${label || identifier} 到自选股`);
  };

  const handleRemove = async (code: string) => {
    const next = watchlist.filter((c) => c !== code);
    await onSaveWatchlist(next);
    if (activeCode === code) {
      onSelectCode(next[0] ?? '');
    }
    onToast('info', `已移除 ${displayAssetCode(code)}`);
  };

  const handlePinTop = async (code: string) => {
    const next = [code, ...watchlist.filter((c) => c !== code)];
    await onSaveWatchlist(next);
  };

  const handleMove = async (code: string, delta: -1 | 1) => {
    const idx = watchlist.indexOf(code);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= watchlist.length) return;
    const next = [...watchlist];
    [next[idx], next[target]] = [next[target], next[idx]];
    await onSaveWatchlist(next);
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        onRefreshQuotes(activeCode ? [activeCode] : undefined),
        loadChart(true),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const rows = useMemo(() => watchlist, [watchlist]);

  return (
    <div className="split-layout">
      {/* Left Pane: Search + Watchlist List */}
      <div className="card-tight" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="search-box-wrap" ref={searchWrapRef}>
          <Search
            size={13.5}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            className="input input-sm"
            style={{ paddingLeft: 29, paddingRight: searchInput ? 28 : 10 }}
            placeholder="搜索 A股 / 美股 / 港股 / 指数 / 基金..."
            value={searchInput}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setDropdownOpen(true);
            }}
          />
          {searchInput && (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => {
                setSearchInput('');
                setSuggestions([]);
                setDropdownOpen(false);
              }}
              style={{
                position: 'absolute',
                right: 6,
                top: '50%',
                transform: 'translateY(-50%)',
                border: 'none',
                background: 'transparent',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'inline-flex',
                padding: 3,
              }}
            >
              <X size={13} />
            </button>
          )}
          {dropdownOpen && searchInput.trim().length > 0 && (
            <div className="search-dropdown">
              {searching && suggestions.length === 0 ? (
                <div className="text-muted" style={{ padding: '10px 12px', fontSize: 12 }}>
                  正在检索行情标的...
                </div>
              ) : suggestions.length === 0 ? (
                <div className="text-muted" style={{ padding: '10px 12px', fontSize: 12 }}>
                  未找到匹配标的，可尝试输入 6 位代码或拼音缩写
                </div>
              ) : (
                suggestions.map((s) => (
                  <button
                    key={s.identifier}
                    type="button"
                    className="search-option"
                    onClick={() => void handleAddAsset(s.identifier, s.name)}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>{s.name}</div>
                      <div className="mono text-muted" style={{ fontSize: 11 }}>
                        {s.code} · {s.marketName}
                      </div>
                    </div>
                    <Plus size={14} style={{ color: 'var(--accent)' }} />
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="text-muted" style={{ fontSize: 11.5, fontWeight: 600 }}>
            自选标的 ({rows.length})
          </span>
          <button
            type="button"
            className="icon-btn"
            title="刷新自选行情"
            onClick={() => void handleManualRefresh()}
            disabled={refreshing}
          >
            <RefreshCw size={13} className={refreshing ? 'spin' : ''} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 'calc(100vh - 230px)', overflowY: 'auto' }}>
          {rows.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 8px' }}>
              <Star size={20} />
              <span style={{ fontSize: 12 }}>暂无自选标的，请上方搜索添加</span>
            </div>
          ) : (
            rows.map((code, idx) => {
              const q = quotes[code];
              const isFund = isMutualFundId(code);
              const meta = getAssetMarketMeta(code);
              const isSelected = activeCode === code;
              const currPrefix = meta.isGlobal && meta.currencySymbol ? meta.currencySymbol : '';
              const priceDigits = meta.priceDecimals ?? 2;
              return (
                <div
                  key={code}
                  onClick={() => onSelectCode(code)}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    cursor: 'pointer',
                    background: isSelected ? 'var(--accent-soft)' : 'transparent',
                    border: `1px solid ${isSelected ? 'var(--accent)' : 'transparent'}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {q?.name || displayAssetCode(code)}
                      </div>
                      <div className="mono text-muted" style={{ fontSize: 10.5 }}>
                        {displayAssetCode(code)}
                        {meta.label !== 'A股' ? ` · ${meta.label}` : ''}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div className={`tabular ${changeClass(q?.changePercent)}`} style={{ fontWeight: 700, fontSize: 13 }}>
                        {q
                          ? isFund
                            ? formatNav(q.price)
                            : `${currPrefix}${formatPrice(q.price, priceDigits)}`
                          : '--'}
                      </div>
                      <div className={`tabular ${changeClass(q?.changePercent)}`} style={{ fontSize: 11 }}>
                        {q ? formatPercent(q.changePercent) : '--'}
                      </div>
                    </div>
                  </div>

                  {isSelected && (
                    <div
                      style={{ display: 'flex', justifyContent: 'flex-end', gap: 2, paddingTop: 2 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 22, height: 22 }}
                        title="置顶"
                        disabled={idx === 0}
                        onClick={() => void handlePinTop(code)}
                      >
                        <ArrowUpToLine size={12} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 22, height: 22 }}
                        title="上移"
                        disabled={idx === 0}
                        onClick={() => void handleMove(code, -1)}
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 22, height: 22 }}
                        title="下移"
                        disabled={idx === rows.length - 1}
                        onClick={() => void handleMove(code, 1)}
                      >
                        <ArrowDown size={12} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn text-rise"
                        style={{ width: 22, height: 22 }}
                        title="删除"
                        onClick={() => void handleRemove(code)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Pane: Hero Quote Card + Market Chart */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
        {!activeCode ? (
          <div className="card empty-state" style={{ padding: '72px 20px' }}>
            <span>请从左侧选择或搜索添加一个标的查看实时行情与多周期 K 线</span>
          </div>
        ) : (
          <>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 18, fontWeight: 700 }}>
                      {activeQuote?.name || displayAssetCode(activeCode)}
                    </span>
                    <span className="badge badge-muted mono">{displayAssetCode(activeCode)}</span>
                    {activeMeta && (
                      <span className={`badge ${activeMeta.isGlobal ? 'badge-accent' : 'badge-muted'}`}>
                        {activeMeta.label}
                        {activeMeta.isGlobal && activeMeta.currency && activeMeta.currency !== '点'
                          ? ` · ${activeMeta.currency}`
                          : ''}
                      </span>
                    )}
                    {isStreamingActive && (
                      <span className="badge badge-live" title="当前标的已接入 SSE 实时推送">
                        <span className="live-pulse-dot" />
                        {streamStatus?.mode === 'fallback-poll' ? '实时刷新' : 'SSE 实时'}
                      </span>
                    )}
                    {activeQuote?.valueKind === 'fund-estimate' && (
                      <span className="badge badge-warning">盘中估算</span>
                    )}
                    {activeQuote?.valueKind === 'fund-confirmed-nav' && (
                      <span className="badge badge-accent">确认净值 {activeQuote.valueDate}</span>
                    )}
                    {isTemporaryDetail && (
                      <span className="badge badge-muted">临时详情（未写入自选）</span>
                    )}
                  </div>

                  <div className="quote-hero" style={{ marginTop: 8, alignItems: 'baseline' }}>
                    <span className={`quote-price-lg tabular ${changeClass(activeQuote?.change)}`}>
                      {activeQuote
                        ? activeIsFund
                          ? formatNav(activeQuote.price)
                          : `${activeMeta?.isGlobal ? activeMeta.currencySymbol : ''}${formatPrice(activeQuote.price, activeMeta?.priceDecimals ?? 2)}`
                        : '--'}
                      {!activeIsFund && !activeMeta?.isGlobal && !activeIsIndex && activeQuote ? (
                        <span style={{ fontSize: 13.5, fontWeight: 550, marginLeft: 3 }}>元</span>
                      ) : null}
                    </span>
                    <span
                      className={`tabular ${changeClass(activeQuote?.change)}`}
                      style={{ fontSize: 14, fontWeight: 650 }}
                    >
                      {activeQuote
                        ? formatSigned(activeQuote.change, activeIsFund ? 4 : (activeMeta?.priceDecimals ?? 2))
                        : '--'}
                    </span>
                    <TrendPill value={activeQuote?.changePercent} size="md" />
                  </div>
                  {!activeIsFund && (
                    <QuoteStatusLine
                      observedAt={activeQuote?.observedAt}
                      isGlobal={Boolean(activeMeta?.isGlobal)}
                      isStreaming={isStreamingActive}
                    />
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  {!activeIsFund && activeQuote && (
                    <DayRangeBar
                      low={activeQuote.low}
                      high={activeQuote.high}
                      price={activeQuote.price}
                      previousClose={activeQuote.previousClose}
                    />
                  )}
                  <div style={{ display: 'flex', gap: 6 }}>
                  {isTemporaryDetail && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => void handleAddAsset(activeCode, activeQuote?.name)}
                    >
                      <Plus size={13} />
                      加入自选
                    </button>
                  )}
                  {activeIsFund && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => onOpenFundDetail(activeCode)}
                    >
                      打开基金详情页
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleManualRefresh()}
                    disabled={refreshing}
                  >
                    <RefreshCw size={12.5} className={refreshing ? 'spin' : ''} />
                    刷新
                  </button>
                  </div>
                </div>
              </div>

              {!activeIsFund && (
                <StockQuoteMetricsStrip
                  quote={activeQuote}
                  amountUnit={amountUnit}
                  priceDigits={activeMeta?.priceDecimals ?? 2}
                  volumeUnit={activeMeta?.isGlobal ? '股' : '手'}
                  isIndex={activeIsIndex}
                />
              )}
            </div>

            {activeIsFund ? (
              <div className="card empty-state">
                <span>场外公募基金不生成伪 K 线，请点击上方「打开基金详情页」查看确认净值曲线与盘中估值。</span>
              </div>
            ) : (
              <>
                <MarketChart
                  code={activeCode}
                  isIndex={activeIsIndex}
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
                  onRetry={() => void loadChart(true)}
                  height={445}
                  resolvedTheme={resolvedTheme}
                />
                {!activeIsIndex && (
                  <IntradayOrderFlowPanel
                    code={activeCode}
                    amountUnit={amountUnit}
                    resolvedTheme={resolvedTheme}
                  />
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};
