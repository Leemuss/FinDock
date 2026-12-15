import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  AdjustMode,
  AmountUnit,
  Candle,
  ChartPeriodKey,
  GlobalRegion,
  IntradaySeries,
  MarketIndex,
  RealtimeIntradayTick,
  RealtimeStreamStatus,
  SubIndicatorKey,
} from '../../shared/types';
import { ALL_WORLD_INDEX_CATALOG, MAJOR_INDEX_SECIDS } from '../../shared/domain/assetIdentifier';
import {
  changeClass,
  formatAmount,
  formatPrice,
  formatSigned,
  formatVolume,
} from '../utils/format';
import { MarketChart } from './MarketChart';
import { DayRangeBar, TrendPill } from './QuoteVisuals';

interface IndexQuotesViewProps {
  indices: MarketIndex[];
  globalIndices: MarketIndex[];
  selectedSecId: string;
  onSelectSecId: (secId: string) => void;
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

type IndexRegionTab = GlobalRegion | 'all';

const REGION_TABS: ReadonlyArray<{ key: IndexRegionTab; label: string }> = [
  { key: 'cn', label: '中国 A 股' },
  { key: 'americas', label: '美洲股指' },
  { key: 'apac', label: '亚太港台' },
  { key: 'europe', label: '欧洲股指' },
  { key: 'all', label: '全球全部' },
];

export const IndexQuotesView: React.FC<IndexQuotesViewProps> = ({
  indices,
  globalIndices,
  selectedSecId,
  onSelectSecId,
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
  const [regionTab, setRegionTab] = useState<IndexRegionTab>('cn');
  const [period, setPeriod] = useState<ChartPeriodKey>('day');
  const [adjust, setAdjust] = useState<AdjustMode>('none');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [intraday, setIntraday] = useState<IntradaySeries | null>(null);
  const [loading, setLoading] = useState(false);

  const allLiveIndices = useMemo(() => {
    const map = new Map<string, MarketIndex>();
    for (const item of indices) map.set(item.secId, item);
    for (const item of globalIndices) map.set(item.secId, item);
    return map;
  }, [indices, globalIndices]);

  // Keep region tab synced when caller navigates directly to a global index
  useEffect(() => {
    const meta = ALL_WORLD_INDEX_CATALOG.find((item) => item.secId === selectedSecId);
    if (meta) {
      setRegionTab((prev) => (prev === 'all' || prev === meta.region ? prev : meta.region));
    }
  }, [selectedSecId]);

  const visibleCatalog = useMemo(() => {
    if (regionTab === 'all') return ALL_WORLD_INDEX_CATALOG;
    return ALL_WORLD_INDEX_CATALOG.filter((item) => item.region === regionTab);
  }, [regionTab]);

  const selectedMeta =
    ALL_WORLD_INDEX_CATALOG.find((m) => m.secId === selectedSecId) ?? MAJOR_INDEX_SECIDS[0];
  const selected =
    allLiveIndices.get(selectedSecId) ??
    allLiveIndices.get(selectedMeta.secId) ?? {
      code: selectedMeta.code,
      secId: selectedMeta.secId,
      name: selectedMeta.fallbackName,
      price: 0,
      change: 0,
      changePercent: 0,
      open: 0,
      high: 0,
      low: 0,
      previousClose: 0,
      volume: 0,
      amount: 0,
      region: selectedMeta.region,
      currency: '点',
    };

  const loadChart = useCallback(
    async (force = false) => {
      setLoading(true);
      try {
        const indexCode = `index:${selected.secId}`;
        if (period === 'intraday' || period === 'fiveDay') {
          const res = await window.finDockApi.getIntraday({
            code: indexCode,
            days: period === 'fiveDay' ? 5 : 1,
            forceRefresh: force,
          });
          setIntraday(res.data);
        } else {
          const res = await window.finDockApi.getCandles({
            code: indexCode,
            period,
            adjust: 'none',
            count: 360,
            forceRefresh: force,
          });
          setCandles(res.data);
        }
      } finally {
        setLoading(false);
      }
    },
    [selected.secId, period],
  );

  useEffect(() => {
    void loadChart(false);
  }, [loadChart]);

  useEffect(() => {
    onPeriodNotify?.(period);
  }, [period, onPeriodNotify]);

  const activeIndexCode = `index:${selected.secId}`;

  useEffect(() => {
    if (
      liveIntraday &&
      liveIntraday.code === activeIndexCode &&
      ((period === 'intraday' && liveIntraday.days === 1) ||
        (period === 'fiveDay' && liveIntraday.days === 5))
    ) {
      setIntraday(liveIntraday.series);
    }
  }, [liveIntraday, activeIndexCode, period]);

  const isStreamingThis = Boolean(
    streamStatus?.connected && streamStatus.activeCode === activeIndexCode,
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Region Filter Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <div className="segmented">
          {REGION_TABS.map((tab) => {
            const count =
              tab.key === 'all'
                ? ALL_WORLD_INDEX_CATALOG.length
                : ALL_WORLD_INDEX_CATALOG.filter((m) => m.region === tab.key).length;
            return (
              <button
                key={tab.key}
                type="button"
                className={`segmented-btn ${regionTab === tab.key ? 'active' : ''}`}
                onClick={() => {
                  setRegionTab(tab.key);
                  const first =
                    tab.key === 'all'
                      ? ALL_WORLD_INDEX_CATALOG[0]
                      : ALL_WORLD_INDEX_CATALOG.find((m) => m.region === tab.key);
                  if (first && (tab.key !== 'all' && selectedMeta.region !== tab.key)) {
                    onSelectSecId(first.secId);
                  }
                }}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>
        <span className="text-muted" style={{ fontSize: 11.5 }}>
          支持中国 A 股与全球主要股指的分时、五日与多周期技术分析
        </span>
      </div>

      {/* Compact Ticker Strip */}
      <div className="ticker-ribbon">
        {visibleCatalog.map((meta) => {
          const live = allLiveIndices.get(meta.secId);
          const isSelected = selected.secId === meta.secId;
          return (
            <button
              key={meta.secId}
              type="button"
              className={`ticker-card ${isSelected ? 'selected' : ''}`}
              onClick={() => onSelectSecId(meta.secId)}
            >
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 650, fontSize: 12.5 }}>{live?.name ?? meta.fallbackName}</div>
                <div className="tabular" style={{ fontSize: 14.5, fontWeight: 700, marginTop: 2 }}>
                  {live ? formatPrice(live.price) : '--'}
                </div>
              </div>
              <TrendPill value={live?.changePercent} size="sm" />
            </button>
          );
        })}
      </div>

      {/* Selected Index Hero Card */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 14,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 18, fontWeight: 700 }}>{selected.name}</span>
              <span className="badge badge-muted mono">{selected.secId}</span>
              <span className="badge badge-accent">{selectedMeta.country}</span>
              {isStreamingThis && (
                <span className="badge badge-live" title="该指数已接入 SSE 实时推送">
                  <span className="live-pulse-dot" />
                  {streamStatus?.mode === 'fallback-poll' ? '实时刷新' : 'SSE 实时'}
                </span>
              )}
            </div>
            <div className="quote-hero" style={{ marginTop: 8, alignItems: 'center' }}>
              <span className="quote-price-lg tabular">{formatPrice(selected.price)}</span>
              <TrendPill value={selected.changePercent} size="md" />
              <span className={`tabular ${changeClass(selected.change)}`} style={{ fontSize: 13.5, fontWeight: 600 }}>
                {formatSigned(selected.change)} 今日
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <DayRangeBar
              low={selected.low}
              high={selected.high}
              price={selected.price}
              previousClose={selected.previousClose}
            />
            <button type="button" className="btn btn-sm" onClick={() => void loadChart(true)} disabled={loading}>
              <RefreshCw size={12.5} className={loading ? 'spin' : ''} />
              刷新图表
            </button>
          </div>
        </div>

        <div className="quote-metrics-grid">
          <div className="metric-cell">
            <span className="metric-label">今开</span>
            <span className="metric-value tabular">{formatPrice(selected.open)}</span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">昨收</span>
            <span className="metric-value tabular">{formatPrice(selected.previousClose)}</span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">最高</span>
            <span className="metric-value tabular text-rise">{formatPrice(selected.high)}</span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">最低</span>
            <span className="metric-value tabular text-fall">{formatPrice(selected.low)}</span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">成交量</span>
            <span className="metric-value tabular">
              {selected.volume > 0 ? formatVolume(selected.volume) : '--'}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">成交额</span>
            <span className="metric-value tabular">
              {selected.amount > 0 ? formatAmount(selected.amount, amountUnit) : '--'}
            </span>
          </div>
        </div>
      </div>

      {/* Multi-Period K-Line & Intraday Chart */}
      <MarketChart
        code={`index:${selected.secId}`}
        isIndex
        period={period}
        onPeriodChange={setPeriod}
        adjust={adjust}
        onAdjustChange={setAdjust}
        subIndicator={subIndicator}
        onSubIndicatorChange={onSubIndicatorChange}
        showBoll={showBoll}
        onToggleBoll={onToggleBoll}
        candles={candles}
        intraday={intraday}
        loading={loading}
        height={440}
        resolvedTheme={resolvedTheme}
      />
    </div>
  );
};
