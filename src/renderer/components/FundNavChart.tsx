import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FundHistoryRange, FundNavPoint } from '../../shared/types';
import { changeClass, formatNav, formatPercent } from '../utils/format';

interface FundNavChartProps {
  points: FundNavPoint[];
  range: FundHistoryRange;
  onRangeChange: (r: FundHistoryRange) => void;
  resolvedTheme: 'light' | 'dark';
  height?: number;
}

const RANGE_TABS: ReadonlyArray<{ key: FundHistoryRange; label: string; days: number }> = [
  { key: '1m', label: '近1月', days: 31 },
  { key: '3m', label: '近3月', days: 93 },
  { key: '6m', label: '近6月', days: 186 },
  { key: '1y', label: '近1年', days: 366 },
];

export const FundNavChart: React.FC<FundNavChartProps> = ({
  points,
  range,
  onRangeChange,
  resolvedTheme,
  height = 290,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [width, setWidth] = useState(720);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const visible = useMemo(() => {
    if (points.length === 0) return [];
    const days = RANGE_TABS.find((t) => t.key === range)?.days ?? 93;
    const lastMs = Date.parse(points[points.length - 1].navDate);
    const cutoffMs = lastMs - days * 86_400_000;
    const sliced = points.filter((p) => Date.parse(p.navDate) >= cutoffMs);
    return sliced.length >= 2 ? sliced : points;
  }, [points, range]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 120) setWidth(w);
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const padLeft = 16;
  const padRight = 68;
  const padTop = 22;
  const padBottom = 26;
  const plotW = Math.max(80, width - padLeft - padRight);
  const plotH = Math.max(100, height - padTop - padBottom);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const style = getComputedStyle(document.documentElement);
    const cBg = style.getPropertyValue('--chart-bg').trim() || '#ffffff';
    const cGrid = style.getPropertyValue('--chart-grid').trim() || 'rgba(128,128,136,0.12)';
    const cAxis = style.getPropertyValue('--chart-axis').trim() || '#8e8e96';
    const cLine = style.getPropertyValue('--chart-intraday-line').trim() || '#2979ff';
    const cTop = style.getPropertyValue('--chart-intraday-fill-top').trim() || 'rgba(41,121,255,0.22)';
    const cBot = style.getPropertyValue('--chart-intraday-fill-bottom').trim() || 'rgba(41,121,255,0.01)';
    const cCross = style.getPropertyValue('--chart-crosshair').trim() || 'rgba(128,128,136,0.5)';

    ctx.fillStyle = cBg;
    ctx.fillRect(0, 0, width, height);

    if (visible.length === 0) {
      ctx.fillStyle = cAxis;
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('暂无确认净值历史序列', width / 2, height / 2);
      return;
    }

    const navs = visible.map((p) => p.unitNav);
    let minV = Math.min(...navs);
    let maxV = Math.max(...navs);
    const span = Math.max((maxV - minV) * 0.1, maxV * 0.004);
    minV -= span;
    maxV += span;

    const xOf = (i: number) =>
      visible.length <= 1 ? padLeft + plotW / 2 : padLeft + (i / (visible.length - 1)) * plotW;
    const yOf = (v: number) => padTop + ((maxV - v) / Math.max(1e-9, maxV - minV)) * plotH;

    ctx.font = "11px 'SF Mono', Consolas, monospace";
    for (let row = 0; row <= 4; row++) {
      const y = Math.round(padTop + (plotH * row) / 4) + 0.5;
      const val = maxV - ((maxV - minV) * row) / 4;
      ctx.strokeStyle = cGrid;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
      ctx.fillStyle = cAxis;
      ctx.textAlign = 'left';
      ctx.fillText(val.toFixed(4), padLeft + plotW + 6, y + 3.5);
    }

    const grad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
    grad.addColorStop(0, cTop);
    grad.addColorStop(1, cBot);
    ctx.beginPath();
    visible.forEach((p, i) => {
      const x = xOf(i);
      const y = yOf(p.unitNav);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(xOf(visible.length - 1), padTop + plotH);
    ctx.lineTo(xOf(0), padTop + plotH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = cLine;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    visible.forEach((p, i) => {
      const x = xOf(i);
      const y = yOf(p.unitNav);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = cAxis;
    ctx.textAlign = 'left';
    ctx.fillText(visible[0].navDate, padLeft, height - 8);
    ctx.textAlign = 'right';
    ctx.fillText(visible[visible.length - 1].navDate, padLeft + plotW, height - 8);

    if (hoverIdx !== null && visible[hoverIdx]) {
      const cx = Math.round(xOf(hoverIdx)) + 0.5;
      const cy = Math.round(yOf(visible[hoverIdx].unitNav)) + 0.5;
      ctx.strokeStyle = cCross;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, padTop + plotH);
      ctx.moveTo(padLeft, cy);
      ctx.lineTo(padLeft + plotW, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = cLine;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [visible, width, height, resolvedTheme, hoverIdx, padLeft, padRight, padTop, padBottom, plotW, plotH]);

  const hovered = hoverIdx !== null ? visible[hoverIdx] : null;
  const dockRight = hoverIdx !== null && hoverIdx < visible.length / 2;

  return (
    <div className="market-chart-shell">
      <div className="market-chart-topbar" style={{ padding: '7px 14px' }}>
        <div className="market-chart-period-tabs">
          {RANGE_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`market-chart-tab ${range === t.key ? 'active' : ''}`}
              onClick={() => onRangeChange(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="text-muted" style={{ fontSize: 11.5 }}>
          仅使用官方确认单位净值 · 本地区间裁剪
        </span>
      </div>

      <div ref={containerRef} className="market-chart-canvas-wrap" style={{ height }}>
        <canvas
          ref={canvasRef}
          onPointerMove={(e) => {
            if (visible.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientX - rect.left - padLeft) / plotW;
            if (ratio < 0 || ratio > 1) {
              setHoverIdx(null);
              return;
            }
            setHoverIdx(Math.round(ratio * (visible.length - 1)));
          }}
          onPointerLeave={() => setHoverIdx(null)}
        />
        {hovered && (
          <div
            className="market-chart-tooltip"
            style={dockRight ? { right: padRight + 10 } : { left: padLeft + 10 }}
          >
            <div className="market-chart-tooltip-title">{hovered.navDate}</div>
            <div className="market-chart-tooltip-row">
              <span className="market-chart-tooltip-label">单位净值</span>
              <span className="market-chart-tooltip-val">{formatNav(hovered.unitNav)}</span>
            </div>
            <div className="market-chart-tooltip-row">
              <span className="market-chart-tooltip-label">累计净值</span>
              <span className="market-chart-tooltip-val">{formatNav(hovered.cumulativeNav)}</span>
            </div>
            <div className="market-chart-tooltip-row">
              <span className="market-chart-tooltip-label">日涨跌幅</span>
              <span className={`market-chart-tooltip-val ${changeClass(hovered.dailyChangePercent)}`}>
                {formatPercent(hovered.dailyChangePercent)}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
