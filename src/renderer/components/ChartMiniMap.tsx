import React, { useEffect, useRef, useState } from 'react';

export interface ChartMiniMapProps {
  closes: number[];
  labels: string[];
  visibleStart: number;
  visibleCount: number;
  minCount?: number;
  resolvedTheme: 'light' | 'dark';
  onChangeViewport: (next: { start: number; count: number }) => void;
}

type DragMode = 'move' | 'left' | 'right' | null;

const SPAN_PRESETS = [30, 60, 120] as const;

export const ChartMiniMap: React.FC<ChartMiniMapProps> = ({
  closes,
  labels,
  visibleStart,
  visibleCount,
  minCount = 20,
  resolvedTheme,
  onChangeViewport,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [width, setWidth] = useState(320);
  const dragRef = useRef<{
    mode: DragMode;
    startX: number;
    origStart: number;
    origCount: number;
  }>({ mode: null, startX: 0, origStart: 0, origCount: 0 });

  const total = closes.length;
  const effectiveMin = Math.min(minCount, total);
  const safeStart = Math.max(0, Math.min(visibleStart, Math.max(0, total - 1)));
  const safeCount = Math.max(1, Math.min(visibleCount, Math.max(1, total - safeStart)));
  const safeEnd = Math.min(total, safeStart + safeCount);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 80) setWidth(w);
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || total < 2) return;
    const h = 34;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, h);

    const isDark = resolvedTheme === 'dark';
    const bgFill = isDark ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.03)';
    const maskFill = isDark ? 'rgba(0,0,0,0.42)' : 'rgba(15,23,42,0.12)';
    const lineColor = isDark ? 'rgba(148,163,184,0.65)' : 'rgba(71,85,105,0.58)';
    const accentColor = isDark ? '#389bff' : '#007aff';
    const windowFill = isDark ? 'rgba(56,155,255,0.16)' : 'rgba(0,122,255,0.12)';

    ctx.fillStyle = bgFill;
    ctx.fillRect(0, 0, width, h);

    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < total; i++) {
      const v = closes[i];
      if (v > 0) {
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }
    if (!Number.isFinite(minV) || !Number.isFinite(maxV)) return;
    const span = Math.max(1e-6, maxV - minV);
    const padY = 5;
    const plotH = h - padY * 2;
    const xOf = (idx: number) => (idx / Math.max(1, total - 1)) * width;
    const yOf = (val: number) => padY + ((maxV - val) / span) * plotH;

    // Subtle sparkline fill & stroke
    const grad = ctx.createLinearGradient(0, padY, 0, h);
    grad.addColorStop(0, isDark ? 'rgba(56,155,255,0.22)' : 'rgba(0,122,255,0.16)');
    grad.addColorStop(1, 'rgba(0,122,255,0)');

    ctx.beginPath();
    for (let i = 0; i < total; i++) {
      const x = xOf(i);
      const y = yOf(closes[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(width, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < total; i++) {
      const x = xOf(i);
      const y = yOf(closes[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.15;
    ctx.stroke();

    // Active viewport window
    const winLeft = (safeStart / total) * width;
    const winRight = Math.max(winLeft + 14, (safeEnd / total) * width);
    const clampedLeft = Math.min(winLeft, width - 14);
    const winW = Math.min(width - clampedLeft, winRight - clampedLeft);

    // Dimmed regions outside viewport
    ctx.fillStyle = maskFill;
    if (clampedLeft > 0) ctx.fillRect(0, 0, clampedLeft, h);
    if (clampedLeft + winW < width) {
      ctx.fillRect(clampedLeft + winW, 0, width - (clampedLeft + winW), h);
    }

    // Active highlight box
    ctx.fillStyle = windowFill;
    ctx.fillRect(clampedLeft, 0, winW, h);

    // Top & bottom hairline border
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(clampedLeft + 0.75, 0.75, Math.max(2, winW - 1.5), h - 1.5);

    // Left & right thumb grip bars
    const drawHandle = (hx: number) => {
      ctx.fillStyle = accentColor;
      ctx.fillRect(hx - 2, 7, 4, h - 14);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(hx - 0.5, 11, 1, h - 22);
    };
    drawHandle(Math.max(2, clampedLeft));
    drawHandle(Math.min(width - 2, clampedLeft + winW));
  }, [closes, total, width, safeStart, safeEnd, resolvedTheme]);

  if (total <= effectiveMin) return null;

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const winLeft = (safeStart / total) * rect.width;
    const winRight = (safeEnd / total) * rect.width;
    const handleZone = 14;

    e.currentTarget.setPointerCapture(e.pointerId);

    if (Math.abs(x - winLeft) <= handleZone && safeCount < total) {
      dragRef.current = {
        mode: 'left',
        startX: e.clientX,
        origStart: safeStart,
        origCount: safeCount,
      };
      return;
    }
    if (Math.abs(x - winRight) <= handleZone && safeCount < total) {
      dragRef.current = {
        mode: 'right',
        startX: e.clientX,
        origStart: safeStart,
        origCount: safeCount,
      };
      return;
    }

    if (x >= winLeft && x <= winRight) {
      dragRef.current = {
        mode: 'move',
        startX: e.clientX,
        origStart: safeStart,
        origCount: safeCount,
      };
      return;
    }

    // Clicked outside active window -> jump center immediately & allow seamless drag
    const targetIdx = Math.round((x / rect.width) * total);
    const nextStart = Math.max(0, Math.min(total - safeCount, Math.round(targetIdx - safeCount / 2)));
    onChangeViewport({ start: nextStart, count: safeCount });
    dragRef.current = {
      mode: 'move',
      startX: e.clientX,
      origStart: nextStart,
      origCount: safeCount,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const state = dragRef.current;
    if (!state.mode || width <= 0) return;
    const dx = e.clientX - state.startX;
    const deltaIdx = Math.round((dx / width) * total);

    if (state.mode === 'move') {
      const nextStart = Math.max(0, Math.min(total - state.origCount, state.origStart + deltaIdx));
      onChangeViewport({ start: nextStart, count: state.origCount });
    } else if (state.mode === 'left') {
      const origEnd = state.origStart + state.origCount;
      const nextStart = Math.max(0, Math.min(origEnd - effectiveMin, state.origStart + deltaIdx));
      onChangeViewport({ start: nextStart, count: origEnd - nextStart });
    } else if (state.mode === 'right') {
      const maxCount = total - state.origStart;
      const nextCount = Math.max(effectiveMin, Math.min(maxCount, state.origCount + deltaIdx));
      onChangeViewport({ start: state.origStart, count: nextCount });
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.mode) return;
    dragRef.current.mode = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const applySpanPreset = (targetCount: number) => {
    const count = Math.min(total, Math.max(effectiveMin, targetCount));
    const currentCenter = safeStart + safeCount / 2;
    const nextStart =
      safeEnd >= total - 2
        ? Math.max(0, total - count)
        : Math.max(0, Math.min(total - count, Math.round(currentCenter - count / 2)));
    onChangeViewport({ start: nextStart, count });
  };

  const startLabel = labels[safeStart]?.slice(0, 10) ?? '';
  const endLabel = labels[safeEnd - 1]?.slice(0, 10) ?? '';

  return (
    <div className="chart-minimap-wrap">
      <div className="chart-minimap-head">
        <span className="chart-minimap-range tabular">
          {startLabel} ~ {endLabel}
          <span className="text-muted"> ({safeCount}/{total})</span>
        </span>
        <div className="chart-minimap-presets">
          {SPAN_PRESETS.filter((n) => n < total).map((n) => (
            <button
              key={n}
              type="button"
              className={`chart-minimap-preset-btn ${Math.abs(safeCount - n) <= 2 ? 'active' : ''}`}
              onClick={() => applySpanPreset(n)}
            >
              {n}根
            </button>
          ))}
          <button
            type="button"
            className={`chart-minimap-preset-btn ${safeCount >= total ? 'active' : ''}`}
            onClick={() => onChangeViewport({ start: 0, count: total })}
          >
            全部
          </button>
        </div>
      </div>

      <div ref={wrapRef} className="chart-minimap-canvas-box">
        <canvas
          ref={canvasRef}
          style={{ display: 'block', touchAction: 'none', cursor: 'grab' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        />
      </div>
    </div>
  );
};
