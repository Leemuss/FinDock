import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  AdjustMode,
  AmountUnit,
  Candle,
  ChartPeriodKey,
  IntradaySeries,
  MarketIndex,
  SubIndicatorKey,
} from '../../shared/types';
import { MAJOR_INDEX_SECIDS } from '../../shared/domain/assetIdentifier';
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
  selectedSecId: string;
  onSelectSecId: (secId: string) => void;
  subIndicator: SubIndicatorKey;
  onSubIndicatorChange: (sub: SubIndicatorKey) => void;
  showBoll: boolean;
  onToggleBoll: () => void;
  amountUnit: AmountUnit;
  resolvedTheme: 'light' | 'dark';
}

export const IndexQuotesView: React.FC<IndexQuotesViewProps> = ({
  indices,
  selectedSecId,
  onSelectSecId,
  subIndicator,
  onSubIndicatorChange,
  showBoll,
  onToggleBoll,
  amountUnit,
  resolvedTheme,
}) => {
  const [period, setPeriod] = useState<ChartPeriodKey>('day');
  const [adjust, setAdjust] = useState<AdjustMode>('none');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [intraday, setIntraday] = useState<IntradaySeries | null>(null);
  const [loading, setLoading] = useState(false);

  const selected =
    indices.find((i) => i.secId === selectedSecId) ??
    indices[0] ?? {
      code: MAJOR_INDEX_SECIDS[0].code,
      secId: MAJOR_INDEX_SECIDS[0].secId,
      name: MAJOR_INDEX_SECIDS[0].fallbackName,
      price: 0,
      change: 0,
      changePercent: 0,
      open: 0,
      high: 0,
      low: 0,
      previousClose: 0,
      volume: 0,
      amount: 0,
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Compact Ticker Strip */}
      <div className="ticker-ribbon">
        {MAJOR_INDEX_SECIDS.map((meta) => {
          const live = indices.find((x) => x.secId === meta.secId);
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 18, fontWeight: 700 }}>{selected.name}</span>
              <span className="badge badge-muted mono">{selected.secId}</span>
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
            <span className="metric-value tabular">{formatVolume(selected.volume)}</span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">成交额</span>
            <span className="metric-value tabular">{formatAmount(selected.amount, amountUnit)}</span>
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
