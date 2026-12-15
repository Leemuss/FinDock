import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { formatPercent, formatPrice } from '../utils/format';

interface TrendPillProps {
  value: number | null | undefined;
  size?: 'sm' | 'md';
}

export const TrendPill: React.FC<TrendPillProps> = ({ value, size = 'md' }) => {
  const valid = value !== null && value !== undefined && Number.isFinite(value);
  const state = !valid || Math.abs(value) < 1e-6 ? 'flat' : value > 0 ? 'rise' : 'fall';
  const iconSize = size === 'sm' ? 12 : 14;

  return (
    <span className={`trend-pill trend-pill-${state} trend-pill-${size} tabular`}>
      {state === 'rise' ? (
        <ArrowUpRight size={iconSize} strokeWidth={2.4} />
      ) : state === 'fall' ? (
        <ArrowDownRight size={iconSize} strokeWidth={2.4} />
      ) : (
        <Minus size={iconSize} strokeWidth={2.2} />
      )}
      <span>{valid ? formatPercent(value) : '--'}</span>
    </span>
  );
};

interface DayRangeBarProps {
  low: number;
  high: number;
  price: number;
  previousClose?: number;
}

export const DayRangeBar: React.FC<DayRangeBarProps> = ({
  low,
  high,
  price,
  previousClose,
}) => {
  if (!Number.isFinite(low) || !Number.isFinite(high) || low <= 0 || high <= 0 || high < low) {
    return null;
  }
  const span = high - low;
  const pct = span > 0 ? Math.max(0, Math.min(100, ((price - low) / span) * 100)) : 50;
  const prevPct =
    previousClose && previousClose >= low && previousClose <= high && span > 0
      ? ((previousClose - low) / span) * 100
      : null;
  const isUp = previousClose ? price >= previousClose : true;

  return (
    <div className="day-range-box">
      <div className="day-range-head">
        <span className="metric-label">日内波动区间</span>
        <span className="tabular text-muted" style={{ fontSize: 11 }}>
          低 {formatPrice(low)} — 高 {formatPrice(high)}
        </span>
      </div>
      <div className="day-range-track">
        <div
          className="day-range-fill"
          style={{
            width: `${pct}%`,
            background: isUp ? 'var(--rise)' : 'var(--fall)',
          }}
        />
        {prevPct !== null && (
          <span
            className="day-range-prev-tick"
            style={{ left: `${prevPct}%` }}
            title={`昨收 ${formatPrice(previousClose)}`}
          />
        )}
        <span
          className="day-range-dot"
          style={{
            left: `${pct}%`,
            background: isUp ? 'var(--rise)' : 'var(--fall)',
          }}
        />
      </div>
    </div>
  );
};
