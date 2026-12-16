import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Crosshair, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import {
  IndexRegressionChartModel,
  LocalChannelObservation,
} from '../../shared/types';
import { formatPrice, formatRatioPercent } from '../utils/format';
import { ChartMiniMap } from './ChartMiniMap';

export interface RegressionChannelChartProps {
  model: IndexRegressionChartModel | null;
  showBands: boolean;
  isPickingAnchor?: boolean;
  onPickAnchorDate?: (date: string) => void;
  observation?: LocalChannelObservation | null;
  resolvedTheme: 'light' | 'dark';
  height?: number;
}

function readCssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

export const RegressionChannelChart: React.FC<RegressionChannelChartProps> = ({
  model,
  showBands,
  isPickingAnchor = false,
  onPickAnchorDate,
  observation,
  resolvedTheme,
  height = 410,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 780, height });
  const total = model?.periodPoints.length ?? 0;

  const [viewport, setViewport] = useState({ start: 0, count: Math.max(1, total) });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [locateOpen, setLocateOpen] = useState(false);
  const [locateText, setLocateText] = useState('');
  const [locateMsg, setLocateMsg] = useState('');
  const dragRef = useRef({
    active: false,
    startX: 0,
    origStart: 0,
    lastX: 0,
    lastTs: 0,
    velocityPxPerMs: 0,
  });
  const inertiaRafRef = useRef<number | null>(null);
  const pinchRef = useRef<{ active: boolean; startDist: number }>({ active: false, startDist: 0 });

  const stopInertia = useCallback(() => {
    if (inertiaRafRef.current !== null) {
      cancelAnimationFrame(inertiaRafRef.current);
      inertiaRafRef.current = null;
    }
  }, []);

  useEffect(() => () => stopInertia(), [stopInertia]);

  const miniMapSeries = useMemo(() => {
    const pts = model?.periodPoints ?? [];
    return {
      closes: pts.map((p) => p.close),
      labels: pts.map((p) => p.date),
    };
  }, [model?.periodPoints]);

  useEffect(() => {
    setViewport({ start: 0, count: Math.max(1, total) });
    setHoverIdx(null);
    setLocateMsg('');
  }, [model?.instrumentId, model?.period, model?.analysisRange, model?.fitStart, model?.fitEnd, total]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 120) setSize({ width: w, height });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [height]);

  const vStart = Math.max(0, Math.min(viewport.start, Math.max(0, total - 1)));
  const vCount = Math.max(1, Math.min(viewport.count, Math.max(1, total - vStart)));
  const vEnd = Math.min(total, vStart + vCount);

  const padLeft = 16;
  const padRight = 76;
  const padTop = 32;
  const padBottom = 28;
  const plotW = Math.max(80, size.width - padLeft - padRight);
  const plotH = Math.max(120, size.height - padTop - padBottom);

  const idxToX = useCallback(
    (idx: number) => {
      if (vCount <= 1) return padLeft + plotW / 2;
      return padLeft + ((idx - vStart) / (vCount - 1)) * plotW;
    },
    [padLeft, plotW, vCount, vStart],
  );

  const zoom = useCallback(
    (factor: number, anchor = 0.5) => {
      if (total <= 20) return;
      setViewport((prev) => {
        const cur = Math.min(prev.count, total);
        const next = Math.max(20, Math.min(total, Math.round(cur * factor)));
        if (next === cur) return prev;
        const center = prev.start + cur * anchor;
        const nextStart = Math.max(0, Math.min(total - next, Math.round(center - next * anchor)));
        return { start: nextStart, count: next };
      });
    },
    [total],
  );

  const reset = useCallback(() => {
    setViewport({ start: 0, count: Math.max(1, total) });
    setHoverIdx(null);
  }, [total]);

  const handleLocate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!model || total === 0) return;
    const q = locateText.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(q)) {
      setLocateMsg('请输入 yyyy-MM-dd 日期');
      return;
    }
    const pts = model.periodPoints;
    if (q < pts[0].date || q > pts[pts.length - 1].date) {
      setLocateMsg(`超出已加载范围（${pts[0].date} ~ ${pts[pts.length - 1].date}）`);
      return;
    }
    let idx = 0;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i].date >= q) {
        idx = i;
        break;
      }
      idx = i;
    }
    const nextCount = Math.min(total, Math.max(40, vCount));
    const nextStart = Math.max(0, Math.min(total - nextCount, idx - Math.floor(nextCount / 2)));
    setViewport({ start: nextStart, count: nextCount });
    setHoverIdx(idx);
    setLocateMsg(`已定位至 ${pts[idx].date}`);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cBg = readCssVar('--chart-bg', resolvedTheme === 'dark' ? '#202024' : '#ffffff');
    const cGrid = readCssVar('--chart-grid', 'rgba(128,128,136,0.12)');
    const cAxis = readCssVar('--chart-axis', '#8e8e96');
    const cCross = readCssVar('--chart-crosshair', 'rgba(128,128,136,0.5)');
    const cAccent = readCssVar('--accent', '#007aff');
    const cRise = readCssVar('--rise', '#e53935');
    const cFall = readCssVar('--fall', '#00a854');
    const cWarn = readCssVar('--warning', '#ff9500');
    const cTextPrimary = readCssVar('--text-primary', '#1d1d1f');

    ctx.fillStyle = cBg;
    ctx.fillRect(0, 0, size.width, size.height);

    const fontMono = "11px 'SF Mono', 'JetBrains Mono', Menlo, Consolas, monospace";
    const fontUi = "11px -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Segoe UI', sans-serif";

    if (!model || total === 0) {
      ctx.fillStyle = cAxis;
      ctx.font = fontUi;
      ctx.textAlign = 'center';
      ctx.fillText('暂无可分析的历史数据', size.width / 2, size.height / 2);
      return;
    }

    const pts = model.periodPoints;
    const chMap = new Map(model.channelPoints.map((c) => [c.date, c]));
    const localPts = model.localChannelPoints;

    // Compute visible log bounds
    let minLog = Infinity;
    let maxLog = -Infinity;
    for (let i = vStart; i < vEnd; i++) {
      const p = pts[i];
      const lo = p.low ?? p.close;
      const hi = p.high ?? p.close;
      if (lo > 0) minLog = Math.min(minLog, Math.log(lo));
      if (hi > 0) maxLog = Math.max(maxLog, Math.log(hi));
      if (showBands) {
        const ch = chMap.get(p.date);
        if (ch) {
          minLog = Math.min(minLog, Math.log(ch.lower));
          maxLog = Math.max(maxLog, Math.log(ch.upper));
        }
        const lc = localPts[i];
        if (lc) {
          minLog = Math.min(minLog, Math.log(lc.lower));
          maxLog = Math.max(maxLog, Math.log(lc.upper));
        }
      }
    }
    const pad = Math.max((maxLog - minLog) * 0.08, 0.008);
    minLog -= pad;
    maxLog += pad;
    const yOfVal = (v: number) =>
      padTop + ((maxLog - Math.log(Math.max(1e-6, v))) / Math.max(1e-6, maxLog - minLog)) * plotH;

    // Grid & Log-Scale Right Y-Axis
    ctx.font = fontMono;
    for (let row = 0; row <= 4; row++) {
      const y = Math.round(padTop + (plotH * row) / 4) + 0.5;
      const val = Math.exp(maxLog - ((maxLog - minLog) * row) / 4);
      ctx.strokeStyle = cGrid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();

      ctx.fillStyle = cAxis;
      ctx.textAlign = 'left';
      const digits = model.securityKind === 'UnitNav' ? 4 : 2;
      ctx.fillText(val.toFixed(digits), padLeft + plotW + 7, y + 3.5);
    }

    // Scale badge top-left
    ctx.font = fontUi;
    ctx.fillStyle = cAxis;
    ctx.textAlign = 'left';
    const scaleTag =
      model.securityKind === 'UnitNav'
        ? '对数坐标 · 场外基金单位净值'
        : model.securityKind !== null
          ? '对数坐标 · 前复权收盘价'
          : '对数坐标 · 长期对数回归通道 (±1.5σ)';
    ctx.fillText(
      isPickingAnchor ? '图上选起点模式：点击任意日线设为局部通道起点（Esc 取消）' : scaleTag,
      padLeft,
      19,
    );

    ctx.save();
    ctx.beginPath();
    ctx.rect(padLeft, padTop, plotW, plotH);
    ctx.clip();

    // Long-term channel band fill & lines
    if (showBands && model.regression.isAvailable) {
      ctx.fillStyle = resolvedTheme === 'dark' ? 'rgba(10,132,255,0.11)' : 'rgba(0,122,255,0.08)';
      ctx.beginPath();
      let started = false;
      for (let i = vStart; i < vEnd; i++) {
        const ch = chMap.get(pts[i].date);
        if (!ch) continue;
        const x = idxToX(i);
        const y = yOfVal(ch.upper);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      for (let i = vEnd - 1; i >= vStart; i--) {
        const ch = chMap.get(pts[i].date);
        if (!ch) continue;
        ctx.lineTo(idxToX(i), yOfVal(ch.lower));
      }
      ctx.closePath();
      ctx.fill();

      const drawBandLine = (pick: (c: { middle: number; upper: number; lower: number }) => number, color: string, width: number, dash: number[] = []) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash(dash);
        ctx.beginPath();
        let on = false;
        for (let i = vStart; i < vEnd; i++) {
          const ch = chMap.get(pts[i].date);
          if (!ch) continue;
          const x = idxToX(i);
          const y = yOfVal(pick(ch));
          if (!on) {
            ctx.moveTo(x, y);
            on = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      };

      drawBandLine((c) => c.upper, cRise, 1.15, [5, 4]);
      drawBandLine((c) => c.middle, cAccent, 1.6);
      drawBandLine((c) => c.lower, cFall, 1.15, [5, 4]);
    }

    // Optional Local Channel Overlay (dash-dot amber middle + dotted upper/lower)
    if (showBands && localPts.length > 0) {
      const drawLocal = (pick: (c: { middle: number; upper: number; lower: number }) => number, dash: number[], width: number) => {
        ctx.strokeStyle = cWarn;
        ctx.lineWidth = width;
        ctx.setLineDash(dash);
        ctx.beginPath();
        let on = false;
        for (let i = vStart; i < vEnd; i++) {
          const lc = localPts[i];
          if (!lc) {
            on = false;
            continue;
          }
          const x = idxToX(i);
          const y = yOfVal(pick(lc));
          if (!on) {
            ctx.moveTo(x, y);
            on = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      };
      drawLocal((c) => c.middle, [7, 3, 2, 3], 1.6);
      drawLocal((c) => c.upper, [2, 3], 1.15);
      drawLocal((c) => c.lower, [2, 3], 1.15);
    }

    // Price / NAV Series (Candles when OHLC exists and zoomed enough, else crisp line)
    const hasOhlc = pts.slice(vStart, vEnd).every((p) => (p.open ?? 0) > 0 && (p.high ?? 0) > 0 && (p.low ?? 0) > 0);
    if (hasOhlc && vCount <= 180) {
      const barW = Math.max(2, Math.min(12, (plotW / vCount) * 0.65));
      for (let i = vStart; i < vEnd; i++) {
        const p = pts[i];
        const x = Math.round(idxToX(i)) + 0.5;
        const isUp = p.close >= (p.open ?? p.close);
        const col = isUp ? cRise : cFall;
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, yOfVal(p.high!));
        ctx.lineTo(x, yOfVal(p.low!));
        ctx.stroke();
        const yO = yOfVal(p.open!);
        const yC = yOfVal(p.close);
        ctx.fillStyle = col;
        ctx.fillRect(Math.round(x - barW / 2), Math.min(yO, yC), Math.max(1.5, Math.round(barW)), Math.max(1.4, Math.abs(yC - yO)));
      }
    } else {
      ctx.strokeStyle = cTextPrimary;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      for (let i = vStart; i < vEnd; i++) {
        const x = idxToX(i);
        const y = yOfVal(pts[i].close);
        if (i === vStart) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Stage observation markers
    if (observation) {
      const markers: Array<{ point: typeof observation.observedExtreme; label: string; color: string }> = [
        { point: observation.observedExtreme, label: '观察极值', color: cWarn },
        { point: observation.reactionPivot, label: '枢轴', color: cAccent },
        { point: observation.retest, label: '回踩/反抽', color: '#a855f7' },
        { point: observation.trigger, label: '触发', color: observation.phase === 'stabilizing' ? cRise : cFall },
      ];
      const dateIndexMap = new Map<string, number>();
      for (let i = vStart; i < vEnd; i++) dateIndexMap.set(pts[i].date, i);
      for (const m of markers) {
        if (!m.point) continue;
        const idx = dateIndexMap.get(m.point.date);
        if (idx === undefined) continue;
        const mx = idxToX(idx);
        const my = yOfVal(m.point.close);
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.arc(mx, my, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = cBg;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    ctx.restore();

    // Bottom X-axis dates (collision-free against right-aligned end date)
    ctx.fillStyle = cAxis;
    ctx.font = fontMono;
    const endDateStr = pts[vEnd - 1].date;
    const endDateW = ctx.measureText(endDateStr).width;
    const step = Math.max(1, Math.floor(vCount / 5));
    let lastRight = -Infinity;
    for (let i = vStart; i < vEnd; i += step) {
      const label = pts[i].date;
      const w = ctx.measureText(label).width;
      const x = idxToX(i);
      const left = i === vStart ? x : x - w / 2;
      const right = i === vStart ? x + w : x + w / 2;
      if (left < lastRight + 16) continue;
      if (right > padLeft + plotW - endDateW - 16) continue;
      ctx.textAlign = i === vStart ? 'left' : 'center';
      ctx.fillText(label, x, size.height - 8);
      lastRight = right;
    }
    ctx.textAlign = 'right';
    ctx.fillText(endDateStr, padLeft + plotW, size.height - 8);

    // Crosshair
    if (hoverIdx !== null && hoverIdx >= vStart && hoverIdx < vEnd) {
      const cx = Math.round(idxToX(hoverIdx)) + 0.5;
      const cy = Math.round(yOfVal(pts[hoverIdx].close)) + 0.5;
      ctx.strokeStyle = isPickingAnchor ? cWarn : cCross;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, padTop + plotH);
      ctx.moveTo(padLeft, cy);
      ctx.lineTo(padLeft + plotW, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      const digits = model.securityKind === 'UnitNav' ? 4 : 2;
      ctx.fillStyle = isPickingAnchor ? cWarn : cAccent;
      ctx.fillRect(padLeft + plotW + 3, cy - 9, padRight - 6, 18);
      ctx.fillStyle = '#ffffff';
      ctx.font = fontMono;
      ctx.textAlign = 'center';
      ctx.fillText(pts[hoverIdx].close.toFixed(digits), padLeft + plotW + padRight / 2, cy + 4);
    }
  }, [
    size,
    model,
    showBands,
    isPickingAnchor,
    observation,
    resolvedTheme,
    total,
    vStart,
    vCount,
    vEnd,
    hoverIdx,
    padLeft,
    padRight,
    padTop,
    padBottom,
    plotW,
    plotH,
    idxToX,
  ]);

  const xToIdx = (clientX: number): number | null => {
    const canvas = canvasRef.current;
    if (!canvas || total === 0) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    if (x < padLeft || x > padLeft + plotW) return null;
    const ratio = (x - padLeft) / plotW;
    return Math.max(vStart, Math.min(vEnd - 1, vStart + Math.round(ratio * Math.max(0, vCount - 1))));
  };

  const tooltip = useMemo(() => {
    if (!model || hoverIdx === null || hoverIdx < vStart || hoverIdx >= vEnd) return null;
    const pt = model.periodPoints[hoverIdx];
    if (!pt) return null;
    const ch = model.channelPoints.find((c) => c.date === pt.date);
    const lc = model.localChannelPoints[hoverIdx] ?? null;
    const digits = model.securityKind === 'UnitNav' ? 4 : 2;
    const dockRight = hoverIdx - vStart < vCount / 2;

    const rows: Array<{ label: string; value: string; cls?: string }> = [
      { label: model.securityKind === 'UnitNav' ? '单位净值' : '收盘', value: formatPrice(pt.close, digits) },
    ];
    if (ch) {
      const dev = pt.close / ch.middle - 1;
      rows.push(
        { label: '回归中轨', value: formatPrice(ch.middle, digits) },
        { label: '上轨 (+1.5σ)', value: formatPrice(ch.upper, digits), cls: 'text-rise' },
        { label: '下轨 (-1.5σ)', value: formatPrice(ch.lower, digits), cls: 'text-fall' },
        { label: '偏离中轨', value: formatRatioPercent(dev), cls: dev >= 0 ? 'text-rise' : 'text-fall' },
      );
    }
    if (lc) {
      rows.push({ label: '局部中轨', value: formatPrice(lc.middle, digits) });
    }
    return { dockRight, title: pt.date, rows };
  }, [model, hoverIdx, vStart, vEnd, vCount]);

  return (
    <div className="market-chart-shell">
      <div className="market-chart-topbar" style={{ padding: '7px 14px' }}>
        <div className="text-muted tabular" style={{ fontSize: 11.5 }}>
          {model && total > 0
            ? `视口: ${model.periodPoints[vStart]?.date} ~ ${model.periodPoints[vEnd - 1]?.date} (${vCount}/${total})`
            : '对数回归通道图表'}
        </div>
        <div className="market-chart-tools">
          <button type="button" className="icon-btn" title="放大" onClick={() => zoom(0.72)} disabled={total <= 20}>
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="缩小"
            onClick={() => zoom(1.35)}
            disabled={vCount >= total}
          >
            <ZoomOut size={14} />
          </button>
          <button type="button" className="icon-btn" title="复位视口" onClick={reset}>
            <RotateCcw size={13.5} />
          </button>
          <button
            type="button"
            className={`icon-btn ${locateOpen ? 'text-rise' : ''}`}
            title="日期定位"
            onClick={() => setLocateOpen((o) => !o)}
          >
            <Calendar size={14} />
          </button>
        </div>
      </div>

      {locateOpen && (
        <form
          onSubmit={handleLocate}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '7px 14px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
          }}
        >
          <Crosshair size={13} className="text-muted" />
          <input
            className="input input-sm mono"
            style={{ width: 150 }}
            value={locateText}
            onChange={(e) => setLocateText(e.target.value)}
            placeholder="yyyy-MM-dd"
          />
          <button type="submit" className="btn btn-sm btn-primary">
            定位
          </button>
          {locateMsg && <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{locateMsg}</span>}
        </form>
      )}

      <div
        ref={containerRef}
        className="market-chart-canvas-wrap"
        style={{ height }}
        onDoubleClick={reset}
      >
        <canvas
          ref={canvasRef}
          style={{ touchAction: 'pan-y' }}
          onPointerMove={(e) => {
            if (dragRef.current.active && total > 0) {
              const now = performance.now();
              const dt = Math.max(1, now - dragRef.current.lastTs);
              const instantV = (e.clientX - dragRef.current.lastX) / dt;
              dragRef.current.velocityPxPerMs = dragRef.current.velocityPxPerMs * 0.6 + instantV * 0.4;
              dragRef.current.lastX = e.clientX;
              dragRef.current.lastTs = now;

              const dx = e.clientX - dragRef.current.startX;
              const pxPerBar = plotW / Math.max(1, vCount);
              const delta = Math.round(-dx / Math.max(1.5, pxPerBar));
              const nextStart = Math.max(0, Math.min(total - vCount, dragRef.current.origStart + delta));
              setViewport((prev) => (prev.start === nextStart ? prev : { ...prev, start: nextStart }));
              return;
            }
            setHoverIdx(xToIdx(e.clientX));
          }}
          onPointerDown={(e) => {
            stopInertia();
            if (isPickingAnchor && onPickAnchorDate && model) {
              const idx = xToIdx(e.clientX);
              if (idx !== null && model.periodPoints[idx]) {
                onPickAnchorDate(model.periodPoints[idx].date);
              }
              return;
            }
            if (e.button !== 0 || vCount >= total) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const now = performance.now();
            dragRef.current = {
              active: true,
              startX: e.clientX,
              origStart: vStart,
              lastX: e.clientX,
              lastTs: now,
              velocityPxPerMs: 0,
            };
          }}
          onPointerUp={(e) => {
            if (!dragRef.current.active) return;
            const rawVelocity = dragRef.current.velocityPxPerMs;
            const staleMs = performance.now() - dragRef.current.lastTs;
            dragRef.current.active = false;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
            if (staleMs > 90 || Math.abs(rawVelocity) < 0.22 || vCount >= total) return;
            const pxPerBar = Math.max(1.5, plotW / Math.max(1, vCount));
            const boost = Math.min(3.2, 1.15 + Math.abs(rawVelocity) * 1.45);
            let barsPerFrame = (-rawVelocity * 16 * boost) / pxPerBar;
            let carry = 0;
            const step = () => {
              barsPerFrame *= 0.91;
              if (Math.abs(barsPerFrame) < 0.12) {
                inertiaRafRef.current = null;
                return;
              }
              carry += barsPerFrame;
              const whole = carry > 0 ? Math.floor(carry) : Math.ceil(carry);
              if (whole !== 0) {
                carry -= whole;
                let hitEdge = false;
                setViewport((prev) => {
                  const maxStart = Math.max(0, total - prev.count);
                  const nextStart = Math.max(0, Math.min(maxStart, prev.start + whole));
                  if (nextStart === prev.start) hitEdge = true;
                  return nextStart === prev.start ? prev : { ...prev, start: nextStart };
                });
                if (hitEdge) {
                  inertiaRafRef.current = null;
                  return;
                }
              }
              inertiaRafRef.current = requestAnimationFrame(step);
            };
            inertiaRafRef.current = requestAnimationFrame(step);
          }}
          onPointerCancel={(e) => {
            if (!dragRef.current.active) return;
            dragRef.current.active = false;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
          }}
          onPointerLeave={() => {
            if (!dragRef.current.active) setHoverIdx(null);
          }}
          onWheel={(e) => {
            if (total <= 20) return;
            e.preventDefault();
            const rect = e.currentTarget.getBoundingClientRect();
            const anchor = Math.max(0, Math.min(1, (e.clientX - rect.left - padLeft) / plotW));
            zoom(e.deltaY < 0 ? 0.8 : 1.25, anchor);
          }}
          onTouchStart={(e) => {
            if (e.touches.length === 2 && total > 20) {
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              pinchRef.current = { active: true, startDist: Math.max(12, Math.hypot(dx, dy)) };
              dragRef.current.active = false;
            }
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 2 && pinchRef.current.active && total > 20) {
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              const dist = Math.max(12, Math.hypot(dx, dy));
              const ratio = pinchRef.current.startDist / dist;
              if (Math.abs(ratio - 1) >= 0.08) {
                const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                const rect = e.currentTarget.getBoundingClientRect();
                const anchor = Math.max(0, Math.min(1, (midX - rect.left - padLeft) / plotW));
                zoom(ratio, anchor);
                pinchRef.current.startDist = dist;
              }
            }
          }}
          onTouchEnd={(e) => {
            if (e.touches.length < 2) {
              pinchRef.current.active = false;
            }
          }}
        />

        {tooltip && (
          <div
            className="market-chart-tooltip"
            style={tooltip.dockRight ? { right: padRight + 10 } : { left: padLeft + 10 }}
          >
            <div className="market-chart-tooltip-title">{tooltip.title}</div>
            {tooltip.rows.map((r) => (
              <div key={r.label} className="market-chart-tooltip-row">
                <span className="market-chart-tooltip-label">{r.label}</span>
                <span className={`market-chart-tooltip-val ${r.cls ?? ''}`}>{r.value}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {total > 20 && (
        <ChartMiniMap
          closes={miniMapSeries.closes}
          labels={miniMapSeries.labels}
          visibleStart={vStart}
          visibleCount={vCount}
          minCount={20}
          resolvedTheme={resolvedTheme}
          onChangeViewport={(next) => {
            stopInertia();
            setViewport(next);
          }}
        />
      )}
    </div>
  );
};
