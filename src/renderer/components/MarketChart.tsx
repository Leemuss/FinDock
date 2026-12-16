import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Check, ChevronDown, RefreshCw, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import {
  AdjustMode,
  Candle,
  ChartPeriodKey,
  IntradaySeries,
  SubIndicatorKey,
} from '../../shared/types';
import { prepareCandleIndicators } from '../../shared/domain/indicators';
import { changeClass, formatAmount, formatPercent, formatPrice, formatVolume } from '../utils/format';
import { ChartMiniMap } from './ChartMiniMap';

export interface MarketChartProps {
  code: string;
  isIndex?: boolean;
  period: ChartPeriodKey;
  onPeriodChange: (period: ChartPeriodKey) => void;
  adjust: AdjustMode;
  onAdjustChange: (adjust: AdjustMode) => void;
  subIndicator: SubIndicatorKey;
  onSubIndicatorChange: (sub: SubIndicatorKey) => void;
  showBoll: boolean;
  onToggleBoll: () => void;
  candles: Candle[];
  intraday: IntradaySeries | null;
  loading?: boolean;
  onRetry?: () => void;
  height?: number;
  resolvedTheme: 'light' | 'dark';
}

const PRIMARY_PERIOD_TABS: ReadonlyArray<{ key: ChartPeriodKey; label: string }> = [
  { key: 'intraday', label: '分时' },
  { key: 'fiveDay', label: '五日' },
  { key: 'day', label: '日K' },
  { key: 'week', label: '周K' },
  { key: 'month', label: '月K' },
  { key: 'quarter', label: '季K' },
  { key: 'year', label: '年K' },
];

const MINUTE_PERIOD_OPTIONS: ReadonlyArray<{ key: ChartPeriodKey; label: string }> = [
  { key: 'min1', label: '1分' },
  { key: 'min5', label: '5分' },
  { key: 'min15', label: '15分' },
  { key: 'min30', label: '30分' },
  { key: 'min60', label: '60分' },
  { key: 'min120', label: '120分' },
];

const EXTRA_PERIOD_OPTIONS: ReadonlyArray<{ key: ChartPeriodKey; label: string }> = [
  { key: 'halfYear', label: '半年K' },
];

const DROPDOWN_PERIOD_MAP = new Map<ChartPeriodKey, string>([
  ...MINUTE_PERIOD_OPTIONS.map((o) => [o.key, o.label] as [ChartPeriodKey, string]),
  ...EXTRA_PERIOD_OPTIONS.map((o) => [o.key, o.label] as [ChartPeriodKey, string]),
]);

const SUB_TABS: ReadonlyArray<{ key: SubIndicatorKey; label: string }> = [
  { key: 'vol', label: '成交量' },
  { key: 'macd', label: 'MACD' },
  { key: 'kdj', label: 'KDJ' },
  { key: 'rsi', label: 'RSI' },
];

const ADJUST_LABELS: Record<AdjustMode, string> = {
  qfq: '前复权',
  none: '不复权',
  hfq: '后复权',
};

const MA_COLORS = {
  ma5: '#f59e0b',
  ma10: '#3b82f6',
  ma20: '#a855f7',
  ma60: '#06b6d4',
};

const DEFAULT_VISIBLE_CANDLES = 84;

function readCssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

export const MarketChart: React.FC<MarketChartProps> = ({
  code,
  isIndex = false,
  period,
  onPeriodChange,
  adjust,
  onAdjustChange,
  subIndicator,
  onSubIndicatorChange,
  showBoll,
  onToggleBoll,
  candles,
  intraday,
  loading = false,
  onRetry,
  height = 435,
  resolvedTheme,
}) => {
  const isTimeShare = period === 'intraday' || period === 'fiveDay';
  const prepared = useMemo(() => prepareCandleIndicators(candles), [candles]);
  const totalCount = isTimeShare ? (intraday?.points.length ?? 0) : prepared.candles.length;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 780, height });

  const [viewport, setViewport] = useState<{ start: number; count: number }>({
    start: 0,
    count: DEFAULT_VISIBLE_CANDLES,
  });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverY, setHoverY] = useState<number | null>(null);
  const [locateOpen, setLocateOpen] = useState(false);
  const [locateInput, setLocateInput] = useState('');
  const [locateHint, setLocateHint] = useState('');
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const [adjustMenuOpen, setAdjustMenuOpen] = useState(false);
  const periodMenuRef = useRef<HTMLDivElement | null>(null);
  const adjustMenuRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    origStart: number;
    lastX: number;
    lastTs: number;
    velocityPxPerMs: number;
  }>({
    active: false,
    startX: 0,
    origStart: 0,
    lastX: 0,
    lastTs: 0,
    velocityPxPerMs: 0,
  });
  const inertiaRafRef = useRef<number | null>(null);
  const pinchRef = useRef<{ active: boolean; lastDist: number }>({ active: false, lastDist: 0 });

  const stopInertia = useCallback(() => {
    if (inertiaRafRef.current !== null) {
      cancelAnimationFrame(inertiaRafRef.current);
      inertiaRafRef.current = null;
    }
  }, []);

  useEffect(() => () => stopInertia(), [stopInertia]);

  const miniMapSeries = useMemo(() => {
    if (isTimeShare) return { closes: [] as number[], labels: [] as string[] };
    return {
      closes: prepared.candles.map((c) => c.close),
      labels: prepared.candles.map((c) => c.time),
    };
  }, [isTimeShare, prepared.candles]);

  useEffect(() => {
    if (!periodMenuOpen && !adjustMenuOpen) return;
    const onPointerDownOutside = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (periodMenuRef.current && target && !periodMenuRef.current.contains(target)) {
        setPeriodMenuOpen(false);
      }
      if (adjustMenuRef.current && target && !adjustMenuRef.current.contains(target)) {
        setAdjustMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDownOutside);
    return () => window.removeEventListener('mousedown', onPointerDownOutside);
  }, [periodMenuOpen, adjustMenuOpen]);

  useEffect(() => {
    setHoverIdx(null);
    setHoverY(null);
    setLocateHint('');
    if (isTimeShare) {
      setViewport({ start: 0, count: Math.max(1, totalCount) });
    } else {
      const count = Math.min(totalCount, DEFAULT_VISIBLE_CANDLES);
      setViewport({ start: Math.max(0, totalCount - count), count: Math.max(1, count) });
    }
  }, [code, period, totalCount, isTimeShare]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 120) {
          setSize({ width: w, height });
        }
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [height]);

  const visibleStart = Math.max(0, Math.min(viewport.start, Math.max(0, totalCount - 1)));
  const visibleCount = Math.max(1, Math.min(viewport.count, Math.max(1, totalCount - visibleStart)));
  const visibleEnd = Math.min(totalCount, visibleStart + visibleCount);

  const zoom = useCallback(
    (factor: number, anchorRatio = 0.5) => {
      if (totalCount <= 12) return;
      setViewport((prev) => {
        const curCount = Math.min(prev.count, totalCount);
        const minBars = isTimeShare ? 24 : 20;
        const nextCount = Math.max(minBars, Math.min(totalCount, Math.round(curCount * factor)));
        if (nextCount === curCount) return prev;
        const anchorIndex = prev.start + curCount * anchorRatio;
        const nextStart = Math.max(
          0,
          Math.min(totalCount - nextCount, Math.round(anchorIndex - nextCount * anchorRatio)),
        );
        return { start: nextStart, count: nextCount };
      });
    },
    [totalCount, isTimeShare],
  );

  const resetViewport = useCallback(() => {
    setHoverIdx(null);
    setHoverY(null);
    if (isTimeShare) {
      setViewport({ start: 0, count: Math.max(1, totalCount) });
    } else {
      const count = Math.min(totalCount, DEFAULT_VISIBLE_CANDLES);
      setViewport({ start: Math.max(0, totalCount - count), count: Math.max(1, count) });
    }
  }, [isTimeShare, totalCount]);

  const handleLocateSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const target = locateInput.trim();
      if (!target || totalCount === 0) return;
      const times = isTimeShare
        ? (intraday?.points ?? []).map((p) => p.time)
        : prepared.candles.map((c) => c.time);
      const first = times[0];
      const last = times[times.length - 1];
      if (target < first.slice(0, target.length) || target > last) {
        setLocateHint(`超出已加载区间（${first.slice(0, 10)} ~ ${last.slice(0, 10)}）`);
        return;
      }
      let bestIdx = 0;
      for (let i = 0; i < times.length; i++) {
        if (times[i] >= target) {
          bestIdx = i;
          break;
        }
        bestIdx = i;
      }
      const nextCount = Math.min(totalCount, Math.max(30, visibleCount));
      const nextStart = Math.max(
        0,
        Math.min(totalCount - nextCount, bestIdx - Math.floor(nextCount / 2)),
      );
      setViewport({ start: nextStart, count: nextCount });
      setHoverIdx(bestIdx);
      setLocateHint(`已定位至 ${times[bestIdx]}`);
    },
    [locateInput, totalCount, isTimeShare, intraday, prepared.candles, visibleCount],
  );

  const padLeft = isTimeShare ? 64 : 14;
  const padRight = 68;
  const padTop = 14;
  const padBottom = 24;
  const plotWidth = Math.max(80, size.width - padLeft - padRight);
  const totalPlotH = Math.max(160, size.height - padTop - padBottom);
  const subGap = 24;
  const subHeight = Math.round(totalPlotH * 0.25);
  const mainHeight = Math.max(96, totalPlotH - subHeight - subGap);
  const subTop = padTop + mainHeight + subGap;

  const indexToX = useCallback(
    (idx: number) => {
      if (visibleCount <= 1) return padLeft + plotWidth / 2;
      const step = plotWidth / visibleCount;
      return padLeft + (idx - visibleStart + 0.5) * step;
    },
    [padLeft, plotWidth, visibleCount, visibleStart],
  );

  const xToIndex = useCallback(
    (clientX: number): number | null => {
      if (totalCount === 0) return null;
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      if (x < padLeft || x > padLeft + plotWidth) return null;
      const ratio = (x - padLeft) / plotWidth;
      const local = Math.floor(ratio * visibleCount);
      return Math.max(visibleStart, Math.min(visibleEnd - 1, visibleStart + local));
    },
    [totalCount, padLeft, plotWidth, visibleCount, visibleStart, visibleEnd],
  );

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
    const cGrid = readCssVar('--chart-grid', 'rgba(128,128,136,0.1)');
    const cAxis = readCssVar('--chart-axis', '#8e8e96');
    const cCross = readCssVar('--chart-crosshair', 'rgba(128,128,136,0.5)');
    const cRise = readCssVar('--rise', '#e53935');
    const cFall = readCssVar('--fall', '#00a854');
    const cAccent = readCssVar('--accent', '#007aff');
    const cIntradayLine = readCssVar('--chart-intraday-line', '#2979ff');
    const cIntradayTop = readCssVar('--chart-intraday-fill-top', 'rgba(41,121,255,0.22)');
    const cIntradayBottom = readCssVar('--chart-intraday-fill-bottom', 'rgba(41,121,255,0.01)');
    const cVwap = readCssVar('--chart-vwap', '#f59e0b');
    const cTextPrimary = readCssVar('--text-primary', '#1d1d1f');

    ctx.fillStyle = cBg;
    ctx.fillRect(0, 0, size.width, size.height);

    const fontMono = "11px 'SF Mono', 'JetBrains Mono', Menlo, Consolas, monospace";
    const fontUi = "11px -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Segoe UI', sans-serif";

    if (totalCount === 0) {
      if (loading || !onRetry) {
        ctx.fillStyle = cAxis;
        ctx.font = fontUi;
        ctx.textAlign = 'center';
        ctx.fillText(loading ? '正在加载行情数据...' : '暂无可用图表数据', size.width / 2, size.height / 2);
      }
      return;
    }

    const activeIdx =
      hoverIdx !== null && hoverIdx >= visibleStart && hoverIdx < visibleEnd
        ? hoverIdx
        : visibleEnd - 1;

    // MODE A: INTRADAY & 5-DAY TIME-SHARE
    if (isTimeShare && intraday) {
      const pts = intraday.points;
      const basis = intraday.previousClose > 0 ? intraday.previousClose : pts[0]?.price || 1;

      let maxDev = basis * 0.004;
      let maxVol = 1;
      for (let i = visibleStart; i < visibleEnd; i++) {
        const p = pts[i];
        maxDev = Math.max(maxDev, Math.abs(p.price - basis) * 1.12);
        if (p.averagePrice > 0) {
          maxDev = Math.max(maxDev, Math.abs(p.averagePrice - basis) * 1.12);
        }
        if (p.volume > maxVol) maxVol = p.volume;
      }
      const minP = basis - maxDev;
      const maxP = basis + maxDev;
      const yOfPrice = (p: number) =>
        padTop + ((maxP - p) / Math.max(1e-9, maxP - minP)) * mainHeight;

      ctx.font = fontMono;
      for (let row = 0; row <= 4; row++) {
        const y = Math.round(padTop + (mainHeight * row) / 4) + 0.5;
        const priceVal = maxP - ((maxP - minP) * row) / 4;
        const pctVal = ((priceVal - basis) / basis) * 100;

        ctx.strokeStyle = row === 2 ? cCross : cGrid;
        ctx.lineWidth = 1;
        ctx.setLineDash(row === 2 ? [4, 4] : []);
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(padLeft + plotWidth, y);
        ctx.stroke();
        ctx.setLineDash([]);

        const labelColor = row < 2 ? cRise : row > 2 ? cFall : cAxis;
        ctx.fillStyle = labelColor;
        ctx.textAlign = 'right';
        ctx.fillText(priceVal.toFixed(2), padLeft - 7, y + 3.5);
        ctx.textAlign = 'left';
        ctx.fillText(`${pctVal > 0 ? '+' : ''}${pctVal.toFixed(2)}%`, padLeft + plotWidth + 7, y + 3.5);
      }

      if (period === 'fiveDay') {
        let prevDay = pts[visibleStart]?.time.slice(0, 10);
        for (let i = visibleStart + 1; i < visibleEnd; i++) {
          const curDay = pts[i].time.slice(0, 10);
          if (curDay !== prevDay) {
            const dx = Math.round(indexToX(i)) + 0.5;
            ctx.strokeStyle = cGrid;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(dx, padTop);
            ctx.lineTo(dx, subTop + subHeight);
            ctx.stroke();
            ctx.setLineDash([]);
            prevDay = curDay;
          }
        }
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(padLeft, padTop, plotWidth, mainHeight);
      ctx.clip();

      const grad = ctx.createLinearGradient(0, padTop, 0, padTop + mainHeight);
      grad.addColorStop(0, cIntradayTop);
      grad.addColorStop(1, cIntradayBottom);

      ctx.beginPath();
      for (let i = visibleStart; i < visibleEnd; i++) {
        const x = indexToX(i);
        const y = yOfPrice(pts[i].price);
        if (i === visibleStart) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineTo(indexToX(visibleEnd - 1), padTop + mainHeight);
      ctx.lineTo(indexToX(visibleStart), padTop + mainHeight);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      for (let i = visibleStart; i < visibleEnd; i++) {
        const x = indexToX(i);
        const y = yOfPrice(pts[i].averagePrice > 0 ? pts[i].averagePrice : pts[i].price);
        if (i === visibleStart) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = cVwap;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.beginPath();
      for (let i = visibleStart; i < visibleEnd; i++) {
        const x = indexToX(i);
        const y = yOfPrice(pts[i].price);
        if (i === visibleStart) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = cIntradayLine;
      ctx.lineWidth = 1.85;
      ctx.stroke();

      const lastPt = pts[visibleEnd - 1];
      const lastX = indexToX(visibleEnd - 1);
      const lastY = yOfPrice(lastPt.price);
      ctx.fillStyle = cIntradayTop;
      ctx.beginPath();
      ctx.arc(lastX, lastY, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = cIntradayLine;
      ctx.beginPath();
      ctx.arc(lastX, lastY, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const curPt = pts[activeIdx];

      ctx.strokeStyle = cGrid;
      ctx.beginPath();
      ctx.moveTo(padLeft, Math.round(subTop) + 0.5);
      ctx.lineTo(padLeft + plotWidth, Math.round(subTop) + 0.5);
      ctx.stroke();

      const barW = Math.max(1.2, Math.min(8, (plotWidth / visibleCount) * 0.65));
      for (let i = visibleStart; i < visibleEnd; i++) {
        const p = pts[i];
        const prevP = i > 0 ? pts[i - 1].price : basis;
        const h = (p.volume / maxVol) * (subHeight - 4);
        ctx.fillStyle = p.price >= prevP ? cRise : cFall;
        ctx.globalAlpha = 0.72;
        ctx.fillRect(indexToX(i) - barW / 2, subTop + subHeight - h, barW, Math.max(1, h));
      }
      ctx.globalAlpha = 1;

      ctx.fillStyle = cAxis;
      ctx.font = fontUi;
      ctx.textAlign = 'left';
      ctx.fillText(`成交量 ${formatVolume(curPt.volume)}`, padLeft, subTop - 6);

      ctx.fillStyle = cAxis;
      ctx.font = fontMono;
      const endLabel =
        period === 'fiveDay'
          ? pts[visibleEnd - 1].time.slice(5, 10)
          : pts[visibleEnd - 1].time.slice(11, 16);
      const endLabelW = ctx.measureText(endLabel).width;
      const tickStep = Math.max(1, Math.floor(visibleCount / 5));
      let lastDrawnRight = -Infinity;
      for (let i = visibleStart; i < visibleEnd; i += tickStep) {
        const label = period === 'fiveDay' ? pts[i].time.slice(5, 10) : pts[i].time.slice(11, 16);
        const w = ctx.measureText(label).width;
        const x = indexToX(i);
        const leftEdge = i === visibleStart ? x : x - w / 2;
        const rightEdge = i === visibleStart ? x + w : x + w / 2;
        if (leftEdge < lastDrawnRight + 14) continue;
        if (rightEdge > padLeft + plotWidth - endLabelW - 14) continue;
        ctx.textAlign = i === visibleStart ? 'left' : 'center';
        ctx.fillText(label, x, size.height - 7);
        lastDrawnRight = rightEdge;
      }
      ctx.textAlign = 'right';
      ctx.fillText(endLabel, padLeft + plotWidth, size.height - 7);

      if (hoverIdx !== null && hoverIdx >= visibleStart && hoverIdx < visibleEnd) {
        const cx = Math.round(indexToX(hoverIdx)) + 0.5;
        const cy =
          hoverY !== null && hoverY >= padTop && hoverY <= padTop + mainHeight
            ? Math.round(hoverY) + 0.5
            : Math.round(yOfPrice(pts[hoverIdx].price)) + 0.5;

        ctx.strokeStyle = cCross;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, padTop);
        ctx.lineTo(cx, subTop + subHeight);
        ctx.moveTo(padLeft, cy);
        ctx.lineTo(padLeft + plotWidth, cy);
        ctx.stroke();
        ctx.setLineDash([]);

        const hPrice = maxP - ((cy - padTop) / mainHeight) * (maxP - minP);
        const hPct = ((hPrice - basis) / basis) * 100;
        ctx.fillStyle = cAccent;
        ctx.fillRect(2, cy - 9, padLeft - 6, 18);
        ctx.fillRect(padLeft + plotWidth + 3, cy - 9, padRight - 6, 18);
        ctx.fillStyle = '#ffffff';
        ctx.font = fontMono;
        ctx.textAlign = 'center';
        ctx.fillText(hPrice.toFixed(2), (padLeft - 4) / 2, cy + 4);
        ctx.fillText(`${hPct >= 0 ? '+' : ''}${hPct.toFixed(2)}%`, padLeft + plotWidth + padRight / 2, cy + 4);
      }
      return;
    }

    // MODE B: MULTI-PERIOD CANDLESTICK + MA + BOLL + SUB-INDICATORS
    const data = prepared.candles;
    let maxP = -Infinity;
    let minP = Infinity;
    let maxIdx = visibleStart;
    let minIdx = visibleStart;
    let maxVol = 1;

    for (let i = visibleStart; i < visibleEnd; i++) {
      const c = data[i];
      if (c.high > maxP) {
        maxP = c.high;
        maxIdx = i;
      }
      if (c.low < minP) {
        minP = c.low;
        minIdx = i;
      }
      if (c.volume > maxVol) maxVol = c.volume;

      const ma = prepared.ma[i];
      for (const v of [ma.ma5, ma.ma10, ma.ma20, ma.ma60]) {
        if (v !== null) {
          if (v > maxP) maxP = v;
          if (v < minP) minP = v;
        }
      }
      if (showBoll) {
        const b = prepared.boll[i];
        if (b.upper !== null && b.upper > maxP) maxP = b.upper;
        if (b.lower !== null && b.lower < minP) minP = b.lower;
      }
    }

    const padSpan = Math.max((maxP - minP) * 0.09, maxP * 0.005);
    maxP += padSpan;
    minP = Math.max(0, minP - padSpan);
    const yOfPrice = (p: number) =>
      padTop + ((maxP - p) / Math.max(1e-9, maxP - minP)) * mainHeight;

    ctx.font = fontMono;
    for (let row = 0; row <= 4; row++) {
      const y = Math.round(padTop + (mainHeight * row) / 4) + 0.5;
      const pVal = maxP - ((maxP - minP) * row) / 4;
      ctx.strokeStyle = cGrid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotWidth, y);
      ctx.stroke();

      ctx.fillStyle = cAxis;
      ctx.textAlign = 'left';
      ctx.fillText(pVal.toFixed(2), padLeft + plotWidth + 7, y + 3.5);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(padLeft, padTop, plotWidth, mainHeight);
    ctx.clip();

    if (showBoll) {
      ctx.fillStyle = resolvedTheme === 'dark' ? 'rgba(56,189,248,0.06)' : 'rgba(14,165,233,0.06)';
      ctx.beginPath();
      let started = false;
      for (let i = visibleStart; i < visibleEnd; i++) {
        const up = prepared.boll[i].upper;
        if (up === null) continue;
        const x = indexToX(i);
        const y = yOfPrice(up);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      for (let i = visibleEnd - 1; i >= visibleStart; i--) {
        const lo = prepared.boll[i].lower;
        if (lo === null) continue;
        ctx.lineTo(indexToX(i), yOfPrice(lo));
      }
      ctx.closePath();
      ctx.fill();

      const drawBollLine = (pick: (i: number) => number | null, color: string, dash: number[] = []) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.1;
        ctx.setLineDash(dash);
        ctx.beginPath();
        let on = false;
        for (let i = visibleStart; i < visibleEnd; i++) {
          const val = pick(i);
          if (val === null) continue;
          const x = indexToX(i);
          const y = yOfPrice(val);
          if (!on) {
            ctx.moveTo(x, y);
            on = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      };
      drawBollLine((i) => prepared.boll[i].upper, '#0ea5e9', [3, 3]);
      drawBollLine((i) => prepared.boll[i].mid, '#eab308');
      drawBollLine((i) => prepared.boll[i].lower, '#0ea5e9', [3, 3]);
    }

    const stepW = plotWidth / Math.max(1, visibleCount);
    const bodyW = Math.max(1.8, Math.min(18, stepW * 0.68));
    for (let i = visibleStart; i < visibleEnd; i++) {
      const c = data[i];
      const x = Math.round(indexToX(i)) + 0.5;
      const isUp = c.close >= c.open;
      const color = isUp ? cRise : cFall;
      const yHigh = yOfPrice(c.high);
      const yLow = yOfPrice(c.low);
      const yOpen = yOfPrice(c.open);
      const yClose = yOfPrice(c.close);
      const bodyTop = Math.min(yOpen, yClose);
      const bodyH = Math.max(1.2, Math.abs(yClose - yOpen));

      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, yHigh);
      ctx.lineTo(x, yLow);
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.fillRect(
        Math.round(x - bodyW / 2),
        Math.round(bodyTop),
        Math.max(1.5, Math.round(bodyW)),
        Math.max(1.5, Math.round(bodyH)),
      );
    }

    const drawMa = (pick: (i: number) => number | null, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      let on = false;
      for (let i = visibleStart; i < visibleEnd; i++) {
        const v = pick(i);
        if (v === null) continue;
        const x = indexToX(i);
        const y = yOfPrice(v);
        if (!on) {
          ctx.moveTo(x, y);
          on = true;
        } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    drawMa((i) => prepared.ma[i].ma5, MA_COLORS.ma5);
    drawMa((i) => prepared.ma[i].ma10, MA_COLORS.ma10);
    drawMa((i) => prepared.ma[i].ma20, MA_COLORS.ma20);
    drawMa((i) => prepared.ma[i].ma60, MA_COLORS.ma60);

    const drawExtreme = (idx: number, price: number, isHigh: boolean) => {
      const ex = indexToX(idx);
      const ey = yOfPrice(price);
      const toRight = ex < padLeft + plotWidth * 0.65;
      ctx.font = fontMono;
      ctx.fillStyle = cTextPrimary;
      ctx.textAlign = toRight ? 'left' : 'right';
      const label = toRight ? `← ${price.toFixed(2)}` : `${price.toFixed(2)} →`;
      ctx.fillText(label, toRight ? ex + 3 : ex - 3, isHigh ? ey + 3 : ey + 5);
    };
    drawExtreme(maxIdx, data[maxIdx].high, true);
    drawExtreme(minIdx, data[minIdx].low, false);

    const lastBar = data[visibleEnd - 1];
    const lastCloseY = Math.round(yOfPrice(lastBar.close)) + 0.5;
    const lastUp = lastBar.close >= lastBar.open;
    ctx.strokeStyle = lastUp ? cRise : cFall;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(padLeft, lastCloseY);
    ctx.lineTo(padLeft + plotWidth, lastCloseY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.fillStyle = lastUp ? cRise : cFall;
    ctx.fillRect(padLeft + plotWidth + 3, lastCloseY - 9, padRight - 6, 18);
    ctx.fillStyle = '#ffffff';
    ctx.font = fontMono;
    ctx.textAlign = 'center';
    ctx.fillText(lastBar.close.toFixed(2), padLeft + plotWidth + padRight / 2, lastCloseY + 4);

    ctx.strokeStyle = cGrid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, Math.round(subTop) + 0.5);
    ctx.lineTo(padLeft + plotWidth, Math.round(subTop) + 0.5);
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.rect(padLeft, subTop, plotWidth, subHeight);
    ctx.clip();

    if (subIndicator === 'vol') {
      for (let i = visibleStart; i < visibleEnd; i++) {
        const c = data[i];
        const h = (c.volume / maxVol) * (subHeight - 6);
        ctx.fillStyle = c.close >= c.open ? cRise : cFall;
        ctx.globalAlpha = 0.78;
        ctx.fillRect(
          Math.round(indexToX(i) - bodyW / 2),
          Math.round(subTop + subHeight - h),
          Math.max(1.5, Math.round(bodyW)),
          Math.max(1, Math.round(h)),
        );
      }
      ctx.globalAlpha = 1;
    } else if (subIndicator === 'macd') {
      let maxAbs = 0.001;
      for (let i = visibleStart; i < visibleEnd; i++) {
        const m = prepared.macd[i];
        maxAbs = Math.max(maxAbs, Math.abs(m.dif), Math.abs(m.dea), Math.abs(m.histogram));
      }
      maxAbs *= 1.15;
      const zeroY = subTop + subHeight / 2;
      const mapM = (v: number) => zeroY - (v / maxAbs) * (subHeight / 2 - 4);

      ctx.strokeStyle = cGrid;
      ctx.beginPath();
      ctx.moveTo(padLeft, zeroY);
      ctx.lineTo(padLeft + plotWidth, zeroY);
      ctx.stroke();

      for (let i = visibleStart; i < visibleEnd; i++) {
        const hist = prepared.macd[i].histogram;
        const y = mapM(hist);
        ctx.fillStyle = hist >= 0 ? cRise : cFall;
        ctx.globalAlpha = 0.75;
        ctx.fillRect(
          Math.round(indexToX(i) - bodyW / 2),
          Math.min(zeroY, y),
          Math.max(1.4, Math.round(bodyW * 0.8)),
          Math.max(1, Math.abs(y - zeroY)),
        );
      }
      ctx.globalAlpha = 1;

      const drawSubLine = (pick: (i: number) => number, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        for (let i = visibleStart; i < visibleEnd; i++) {
          const x = indexToX(i);
          const y = mapM(pick(i));
          if (i === visibleStart) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      drawSubLine((i) => prepared.macd[i].dif, '#3b82f6');
      drawSubLine((i) => prepared.macd[i].dea, '#f59e0b');
    } else if (subIndicator === 'kdj') {
      let lo = 0;
      let hi = 100;
      for (let i = visibleStart; i < visibleEnd; i++) {
        const k = prepared.kdj[i];
        lo = Math.min(lo, k.k, k.d, k.j);
        hi = Math.max(hi, k.k, k.d, k.j);
      }
      const mapK = (v: number) => subTop + 4 + ((hi - v) / Math.max(1, hi - lo)) * (subHeight - 8);
      for (const ref of [20, 80]) {
        const ry = Math.round(mapK(ref)) + 0.5;
        ctx.strokeStyle = cGrid;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(padLeft, ry);
        ctx.lineTo(padLeft + plotWidth, ry);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const drawK = (pick: (i: number) => number, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        for (let i = visibleStart; i < visibleEnd; i++) {
          const x = indexToX(i);
          const y = mapK(pick(i));
          if (i === visibleStart) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      drawK((i) => prepared.kdj[i].k, '#f59e0b');
      drawK((i) => prepared.kdj[i].d, '#3b82f6');
      drawK((i) => prepared.kdj[i].j, '#a855f7');
    } else if (subIndicator === 'rsi') {
      const mapR = (v: number) => subTop + 4 + ((100 - v) / 100) * (subHeight - 8);
      for (const ref of [30, 70]) {
        const ry = Math.round(mapR(ref)) + 0.5;
        ctx.strokeStyle = cGrid;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(padLeft, ry);
        ctx.lineTo(padLeft + plotWidth, ry);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const drawR = (pick: (i: number) => number | null, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        let on = false;
        for (let i = visibleStart; i < visibleEnd; i++) {
          const v = pick(i);
          if (v === null) continue;
          const x = indexToX(i);
          const y = mapR(v);
          if (!on) {
            ctx.moveTo(x, y);
            on = true;
          } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      drawR((i) => prepared.rsi[i].rsi6, '#f59e0b');
      drawR((i) => prepared.rsi[i].rsi12, '#3b82f6');
      drawR((i) => prepared.rsi[i].rsi24, '#a855f7');
    }
    ctx.restore();

    ctx.font = fontMono;
    ctx.textAlign = 'left';
    if (subIndicator === 'vol') {
      ctx.fillStyle = cAxis;
      ctx.fillText(
        `VOL: ${formatVolume(data[activeIdx].volume)}   成交额: ${formatAmount(data[activeIdx].amount)}`,
        padLeft,
        subTop - 6,
      );
    } else if (subIndicator === 'macd') {
      const m = prepared.macd[activeIdx];
      ctx.fillStyle = cAxis;
      ctx.fillText(
        `MACD(12,26,9)  DIF:${m.dif.toFixed(3)}  DEA:${m.dea.toFixed(3)}  MACD:${m.histogram.toFixed(3)}`,
        padLeft,
        subTop - 6,
      );
    } else if (subIndicator === 'kdj') {
      const k = prepared.kdj[activeIdx];
      ctx.fillStyle = cAxis;
      ctx.fillText(
        `KDJ(9,3,3)  K:${k.k.toFixed(2)}  D:${k.d.toFixed(2)}  J:${k.j.toFixed(2)}`,
        padLeft,
        subTop - 6,
      );
    } else {
      const r = prepared.rsi[activeIdx];
      ctx.fillStyle = cAxis;
      ctx.fillText(
        `RSI(6,12,24)  RSI6:${r.rsi6?.toFixed(2) ?? '--'}  RSI12:${r.rsi12?.toFixed(2) ?? '--'}  RSI24:${r.rsi24?.toFixed(2) ?? '--'}`,
        padLeft,
        subTop - 6,
      );
    }

    const formatCandleAxisLabel = (rawTime: string) => {
      if (period === 'year') return rawTime.slice(0, 4);
      if (period === 'month' || period === 'quarter' || period === 'halfYear') {
        return rawTime.slice(0, 7);
      }
      return rawTime.length > 10 ? rawTime.slice(5) : rawTime;
    };

    ctx.fillStyle = cAxis;
    ctx.font = fontMono;
    const endLabel = formatCandleAxisLabel(data[visibleEnd - 1].time);
    const endLabelW = ctx.measureText(endLabel).width;
    const xStep = Math.max(1, Math.floor(visibleCount / 5));
    let lastDrawnRight = -Infinity;
    for (let i = visibleStart; i < visibleEnd; i += xStep) {
      const label = formatCandleAxisLabel(data[i].time);
      const w = ctx.measureText(label).width;
      const x = indexToX(i);
      const leftEdge = i === visibleStart ? x : x - w / 2;
      const rightEdge = i === visibleStart ? x + w : x + w / 2;
      if (leftEdge < lastDrawnRight + 14) continue;
      if (rightEdge > padLeft + plotWidth - endLabelW - 14) continue;
      ctx.textAlign = i === visibleStart ? 'left' : 'center';
      ctx.fillText(label, x, size.height - 7);
      lastDrawnRight = rightEdge;
    }
    ctx.textAlign = 'right';
    ctx.fillText(endLabel, padLeft + plotWidth, size.height - 7);

    if (hoverIdx !== null && hoverIdx >= visibleStart && hoverIdx < visibleEnd) {
      const cx = Math.round(indexToX(hoverIdx)) + 0.5;
      const cy =
        hoverY !== null && hoverY >= padTop && hoverY <= padTop + mainHeight
          ? Math.round(hoverY) + 0.5
          : Math.round(yOfPrice(data[hoverIdx].close)) + 0.5;

      ctx.strokeStyle = cCross;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, subTop + subHeight);
      ctx.moveTo(padLeft, cy);
      ctx.lineTo(padLeft + plotWidth, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      const hPrice = maxP - ((cy - padTop) / mainHeight) * (maxP - minP);
      ctx.fillStyle = cAccent;
      ctx.fillRect(padLeft + plotWidth + 3, cy - 9, padRight - 6, 18);
      ctx.fillStyle = '#ffffff';
      ctx.font = fontMono;
      ctx.textAlign = 'center';
      ctx.fillText(hPrice.toFixed(2), padLeft + plotWidth + padRight / 2, cy + 4);

      const dateStr = data[hoverIdx].time;
      const pillW = Math.max(76, ctx.measureText(dateStr).width + 14);
      const pillX = Math.max(padLeft, Math.min(padLeft + plotWidth - pillW, cx - pillW / 2));
      ctx.fillStyle = cAccent;
      ctx.fillRect(pillX, size.height - 20, pillW, 17);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(dateStr, pillX + pillW / 2, size.height - 8);
    }
  }, [
    size,
    resolvedTheme,
    totalCount,
    loading,
    isTimeShare,
    intraday,
    prepared,
    period,
    subIndicator,
    showBoll,
    visibleStart,
    visibleCount,
    visibleEnd,
    hoverIdx,
    hoverY,
    padLeft,
    padRight,
    padTop,
    padBottom,
    plotWidth,
    mainHeight,
    subTop,
    subHeight,
    indexToX,
  ]);

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const localY = e.clientY - rect.top;

    if (dragRef.current.active && totalCount > 0) {
      const now = performance.now();
      const dt = Math.max(1, now - dragRef.current.lastTs);
      const stepDx = e.clientX - dragRef.current.lastX;
      const instantV = stepDx / dt;
      dragRef.current.velocityPxPerMs = dragRef.current.velocityPxPerMs * 0.6 + instantV * 0.4;
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastTs = now;

      const dx = e.clientX - dragRef.current.startX;
      const barPx = plotWidth / Math.max(1, visibleCount);
      const deltaBars = Math.round(-dx / Math.max(2, barPx));
      const nextStart = Math.max(
        0,
        Math.min(totalCount - visibleCount, dragRef.current.origStart + deltaBars),
      );
      setViewport((prev) => (prev.start === nextStart ? prev : { ...prev, start: nextStart }));
      return;
    }

    const idx = xToIndex(e.clientX);
    setHoverIdx(idx);
    setHoverY(localY);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    stopInertia();
    if (e.button !== 0 || visibleCount >= totalCount) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    dragRef.current = {
      active: true,
      startX: e.clientX,
      origStart: visibleStart,
      lastX: e.clientX,
      lastTs: now,
      velocityPxPerMs: 0,
    };
  };

  const finishDrag = (e: React.PointerEvent<HTMLCanvasElement>, allowInertia: boolean) => {
    if (!dragRef.current.active) return;
    const rawVelocity = dragRef.current.velocityPxPerMs;
    const staleMs = performance.now() - dragRef.current.lastTs;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (!allowInertia || staleMs > 90 || Math.abs(rawVelocity) < 0.22 || visibleCount >= totalCount) {
      return;
    }

    // Physics damped inertial fling with nonlinear boost for quick flicks across large histories
    const barPx = Math.max(2, plotWidth / Math.max(1, visibleCount));
    const speedBoost = Math.min(3.2, 1.15 + Math.abs(rawVelocity) * 1.45);
    let barsPerFrame = (-rawVelocity * 16 * speedBoost) / barPx;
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
          const maxStart = Math.max(0, totalCount - prev.count);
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
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => finishDrag(e, true);
  const onPointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => finishDrag(e, false);

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (totalCount <= 12) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const anchor = Math.max(0, Math.min(1, (e.clientX - rect.left - padLeft) / plotWidth));
    zoom(e.deltaY < 0 ? 0.82 : 1.22, anchor);
  };

  const onTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { active: true, lastDist: Math.hypot(dx, dy) };
      dragRef.current.active = false;
    }
  };

  const onTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2 && pinchRef.current.active) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (pinchRef.current.lastDist > 12 && Math.abs(dist - pinchRef.current.lastDist) > 10) {
        const factor = pinchRef.current.lastDist / Math.max(12, dist);
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const rect = e.currentTarget.getBoundingClientRect();
        const anchor = Math.max(0, Math.min(1, (midX - rect.left - padLeft) / plotWidth));
        zoom(Math.max(0.75, Math.min(1.3, factor)), anchor);
        pinchRef.current.lastDist = dist;
      }
    }
  };

  const onTouchEnd = () => {
    pinchRef.current.active = false;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (totalCount === 0) return;
    if (e.key === 'Escape') {
      setHoverIdx(null);
      setHoverY(null);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setHoverIdx((prev) => {
        const next = prev === null ? visibleEnd - 1 : Math.max(0, prev - 1);
        if (next < visibleStart) {
          setViewport((v) => ({ ...v, start: Math.max(0, v.start - 1) }));
        }
        return next;
      });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setHoverIdx((prev) => {
        const next = prev === null ? visibleStart : Math.min(totalCount - 1, prev + 1);
        if (next >= visibleEnd) {
          setViewport((v) => ({ ...v, start: Math.min(totalCount - v.count, v.start + 1) }));
        }
        return next;
      });
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHoverIdx(visibleStart);
    } else if (e.key === 'End') {
      e.preventDefault();
      setHoverIdx(visibleEnd - 1);
    }
  };

  const tooltipInfo = useMemo(() => {
    if (hoverIdx === null || hoverIdx < visibleStart || hoverIdx >= visibleEnd) return null;
    const dockRight = hoverIdx - visibleStart < visibleCount / 2;

    if (isTimeShare && intraday) {
      const pt = intraday.points[hoverIdx];
      if (!pt) return null;
      const basis = intraday.previousClose > 0 ? intraday.previousClose : pt.price;
      const chg = pt.price - basis;
      const pct = basis > 0 ? (chg / basis) * 100 : 0;
      return {
        dockRight,
        title: pt.time,
        rows: [
          { label: '最新价', value: formatPrice(pt.price), cls: changeClass(chg) },
          { label: '均价', value: formatPrice(pt.averagePrice), cls: '' },
          { label: '涨跌额', value: `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}`, cls: changeClass(chg) },
          { label: '涨跌幅', value: formatPercent(pct), cls: changeClass(pct) },
          { label: '成交量', value: formatVolume(pt.volume), cls: '' },
          { label: '成交额', value: formatAmount(pt.amount), cls: '' },
        ],
      };
    }

    const bar = prepared.candles[hoverIdx];
    if (!bar) return null;
    const prevClose = hoverIdx > 0 ? prepared.candles[hoverIdx - 1].close : bar.open;
    const chg = bar.close - prevClose;
    const pct = prevClose > 0 ? (chg / prevClose) * 100 : 0;
    const amp = prevClose > 0 ? ((bar.high - bar.low) / prevClose) * 100 : 0;
    return {
      dockRight,
      title: bar.time,
      rows: [
        { label: '开盘', value: formatPrice(bar.open), cls: changeClass(bar.open - prevClose) },
        { label: '最高', value: formatPrice(bar.high), cls: changeClass(bar.high - prevClose) },
        { label: '最低', value: formatPrice(bar.low), cls: changeClass(bar.low - prevClose) },
        { label: '收盘', value: formatPrice(bar.close), cls: changeClass(chg) },
        { label: '涨跌额', value: `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}`, cls: changeClass(chg) },
        { label: '涨跌幅', value: formatPercent(pct), cls: changeClass(pct) },
        { label: '振幅', value: `${amp.toFixed(2)}%`, cls: '' },
        { label: '换手率', value: bar.turnoverRate > 0 ? `${bar.turnoverRate.toFixed(2)}%` : '--', cls: '' },
        { label: '成交量', value: formatVolume(bar.volume), cls: '' },
        { label: '成交额', value: formatAmount(bar.amount), cls: '' },
      ],
    };
  }, [hoverIdx, visibleStart, visibleEnd, visibleCount, isTimeShare, intraday, prepared.candles]);

  const activeReadoutIdx =
    hoverIdx !== null && hoverIdx >= visibleStart && hoverIdx < visibleEnd
      ? hoverIdx
      : Math.max(0, visibleEnd - 1);
  const activeMaReadout =
    !isTimeShare && prepared.ma.length > 0 ? prepared.ma[activeReadoutIdx] ?? null : null;
  const activeBollReadout =
    !isTimeShare && showBoll && prepared.boll.length > 0
      ? prepared.boll[activeReadoutIdx] ?? null
      : null;
  const activeIntradayPt =
    isTimeShare && intraday && intraday.points.length > 0
      ? intraday.points[activeReadoutIdx] ?? null
      : null;
  const activeIntradayBasis =
    intraday && intraday.previousClose > 0
      ? intraday.previousClose
      : (activeIntradayPt?.price ?? 0);
  const activeIntradayPct =
    activeIntradayPt && activeIntradayBasis > 0
      ? ((activeIntradayPt.price - activeIntradayBasis) / activeIntradayBasis) * 100
      : 0;
  const activeDropdownLabel = DROPDOWN_PERIOD_MAP.get(period) ?? null;

  return (
    <div className="market-chart-shell">
      <div className="market-chart-topbar">
        <div className="market-chart-period-tabs" role="tablist" aria-label="图表周期">
          {PRIMARY_PERIOD_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={period === tab.key}
              className={`market-chart-tab ${period === tab.key ? 'active' : ''}`}
              onClick={() => {
                setPeriodMenuOpen(false);
                onPeriodChange(tab.key);
              }}
            >
              {tab.label}
            </button>
          ))}

          {/* Collapsible Minute & Extended Periods Popover (1m / 5m / 15m / 30m / 60m / 120m / halfYear) */}
          <div className="market-chart-dropdown-wrap" ref={periodMenuRef}>
            <button
              type="button"
              className={`market-chart-tab market-chart-dropdown-btn ${activeDropdownLabel ? 'active' : ''}`}
              aria-expanded={periodMenuOpen}
              aria-haspopup="menu"
              onClick={() => {
                setAdjustMenuOpen(false);
                setPeriodMenuOpen((open) => !open);
              }}
            >
              <span>{activeDropdownLabel ?? '分钟'}</span>
              <ChevronDown
                size={13}
                style={{
                  transform: periodMenuOpen ? 'rotate(180deg)' : 'none',
                  transition: 'transform 140ms ease',
                }}
              />
            </button>

            {periodMenuOpen && (
              <div className="market-chart-popover" role="menu" aria-label="分钟与更多K线周期">
                {MINUTE_PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={period === opt.key}
                    className={`market-chart-popover-item ${period === opt.key ? 'active' : ''}`}
                    onClick={() => {
                      onPeriodChange(opt.key);
                      setPeriodMenuOpen(false);
                    }}
                  >
                    <span>{opt.label}</span>
                    {period === opt.key && <Check size={12.5} />}
                  </button>
                ))}
                <div className="market-chart-popover-divider" />
                {EXTRA_PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={period === opt.key}
                    className={`market-chart-popover-item ${period === opt.key ? 'active' : ''}`}
                    onClick={() => {
                      onPeriodChange(opt.key);
                      setPeriodMenuOpen(false);
                    }}
                  >
                    <span>{opt.label}</span>
                    {period === opt.key && <Check size={12.5} />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="market-chart-tools">
          <button
            type="button"
            className="icon-btn"
            title="放大"
            onClick={() => zoom(0.75)}
            disabled={totalCount <= 20}
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="缩小"
            onClick={() => zoom(1.33)}
            disabled={visibleCount >= totalCount}
          >
            <ZoomOut size={14} />
          </button>
          <button type="button" className="icon-btn" title="复位视口（或双击图表）" onClick={resetViewport}>
            <RotateCcw size={13.5} />
          </button>
          <button
            type="button"
            className={`icon-btn ${locateOpen ? 'text-rise' : ''}`}
            title="按日期定位"
            onClick={() => setLocateOpen((o) => !o)}
          >
            <Calendar size={14} />
          </button>
        </div>
      </div>

      {/* Dedicated Moving-Average / Intraday Legend & Adjust Strip (Zero Canvas Overlap) */}
      <div className="market-chart-ma-bar">
        {!isTimeShare ? (
          <>
            <div className="market-chart-ma-list tabular">
              <span className="market-chart-ma-prefix">均线</span>
              <span className="market-chart-ma-item" style={{ color: MA_COLORS.ma5 }}>
                MA5: {activeMaReadout?.ma5 !== null && activeMaReadout?.ma5 !== undefined ? activeMaReadout.ma5.toFixed(2) : '--'}
              </span>
              <span className="market-chart-ma-item" style={{ color: MA_COLORS.ma10 }}>
                MA10: {activeMaReadout?.ma10 !== null && activeMaReadout?.ma10 !== undefined ? activeMaReadout.ma10.toFixed(2) : '--'}
              </span>
              <span className="market-chart-ma-item" style={{ color: MA_COLORS.ma20 }}>
                MA20: {activeMaReadout?.ma20 !== null && activeMaReadout?.ma20 !== undefined ? activeMaReadout.ma20.toFixed(2) : '--'}
              </span>
              <span className="market-chart-ma-item" style={{ color: MA_COLORS.ma60 }}>
                MA60: {activeMaReadout?.ma60 !== null && activeMaReadout?.ma60 !== undefined ? activeMaReadout.ma60.toFixed(2) : '--'}
              </span>
              {showBoll && (
                <span className="market-chart-ma-item" style={{ color: '#eab308' }}>
                  BOLL: {activeBollReadout?.mid !== null && activeBollReadout?.mid !== undefined ? activeBollReadout.mid.toFixed(2) : '--'}
                </span>
              )}
            </div>

            <div className="market-chart-ma-actions">
              <button
                type="button"
                className={`market-chart-mini-pill ${showBoll ? 'active' : ''}`}
                onClick={onToggleBoll}
                title="在主图叠加布林带 BOLL(20,2)"
              >
                BOLL
              </button>

              {isIndex ? (
                <span className="text-muted" style={{ fontSize: 11.5 }} title="指数行情不涉及分红除权">
                  指数不复权
                </span>
              ) : (
                <div className="market-chart-dropdown-wrap" ref={adjustMenuRef}>
                  <button
                    type="button"
                    className="market-chart-adjust-btn"
                    aria-expanded={adjustMenuOpen}
                    aria-haspopup="menu"
                    onClick={() => {
                      setPeriodMenuOpen(false);
                      setAdjustMenuOpen((open) => !open);
                    }}
                    title="切换复权方式"
                  >
                    <span>{ADJUST_LABELS[adjust]}</span>
                    <ChevronDown size={12.5} />
                  </button>
                  {adjustMenuOpen && (
                    <div
                      className="market-chart-popover market-chart-popover-right"
                      role="menu"
                      aria-label="复权方式"
                    >
                      {(['qfq', 'none', 'hfq'] as AdjustMode[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          role="menuitemradio"
                          aria-checked={adjust === mode}
                          className={`market-chart-popover-item ${adjust === mode ? 'active' : ''}`}
                          onClick={() => {
                            onAdjustChange(mode);
                            setAdjustMenuOpen(false);
                          }}
                        >
                          <span>{ADJUST_LABELS[mode]}</span>
                          {adjust === mode && <Check size={12.5} />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="market-chart-ma-list tabular">
              <span className="market-chart-ma-prefix">{period === 'fiveDay' ? '五日' : '分时'}</span>
              <span className={`market-chart-ma-item ${changeClass(activeIntradayPt ? activeIntradayPt.price - activeIntradayBasis : 0)}`}>
                最新: {activeIntradayPt ? activeIntradayPt.price.toFixed(2) : '--'}
              </span>
              <span className={`market-chart-ma-item ${changeClass(activeIntradayPct)}`}>
                涨跌: {activeIntradayPt ? `${activeIntradayPct >= 0 ? '+' : ''}${activeIntradayPct.toFixed(2)}%` : '--'}
              </span>
              <span className="market-chart-ma-item" style={{ color: '#f59e0b' }}>
                均价: {activeIntradayPt ? (activeIntradayPt.averagePrice || activeIntradayPt.price).toFixed(2) : '--'}
              </span>
              <span className="market-chart-ma-item text-muted">
                昨收: {activeIntradayBasis > 0 ? activeIntradayBasis.toFixed(2) : '--'}
              </span>
            </div>
            <span className="text-muted" style={{ fontSize: 11.5 }}>
              {activeIntradayPt ? activeIntradayPt.time : '昨收基准对称刻度'}
            </span>
          </>
        )}
      </div>

      {locateOpen && (
        <form
          onSubmit={handleLocateSubmit}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '7px 14px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
            flexWrap: 'wrap',
          }}
        >
          <span className="text-muted" style={{ fontSize: 11.5 }}>
            日期定位 ({isTimeShare ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd'}):
          </span>
          <input
            className="input input-sm mono"
            style={{ width: 160 }}
            value={locateInput}
            onChange={(e) => setLocateInput(e.target.value)}
            placeholder={isTimeShare ? '2026-12-15 10:30' : '2026-10-15'}
          />
          <button type="submit" className="btn btn-sm btn-primary">
            定位
          </button>
          {locateHint && (
            <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{locateHint}</span>
          )}
        </form>
      )}

      <div
        ref={containerRef}
        className="market-chart-canvas-wrap"
        style={{ height }}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onDoubleClick={resetViewport}
      >
        <canvas
          ref={canvasRef}
          style={{ touchAction: 'pan-y' }}
          onPointerMove={onPointerMove}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onPointerLeave={() => {
            if (!dragRef.current.active) {
              setHoverIdx(null);
              setHoverY(null);
            }
          }}
          onWheel={onWheel}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        />

        {totalCount === 0 && !loading && onRetry && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              pointerEvents: 'none',
            }}
          >
            <span className="text-muted" style={{ fontSize: 12.5 }}>
              暂无可用图表数据（可切换周期或重试加载）
            </span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ pointerEvents: 'auto' }}
              onClick={onRetry}
            >
              <RefreshCw size={12.5} />
              重新加载图表
            </button>
          </div>
        )}

        {tooltipInfo && (
          <div
            className="market-chart-tooltip"
            style={tooltipInfo.dockRight ? { right: padRight + 10 } : { left: padLeft + 10 }}
          >
            <div className="market-chart-tooltip-title">{tooltipInfo.title}</div>
            {tooltipInfo.rows.map((r) => (
              <div key={r.label} className="market-chart-tooltip-row">
                <span className="market-chart-tooltip-label">{r.label}</span>
                <span className={`market-chart-tooltip-val ${r.cls}`}>{r.value}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {!isTimeShare && totalCount > 20 && (
        <ChartMiniMap
          closes={miniMapSeries.closes}
          labels={miniMapSeries.labels}
          visibleStart={visibleStart}
          visibleCount={visibleCount}
          minCount={20}
          resolvedTheme={resolvedTheme}
          onChangeViewport={(next) => {
            stopInertia();
            setViewport(next);
          }}
        />
      )}

      <div className="market-chart-subbar">
        {!isTimeShare ? (
          <div className="market-chart-sub-tabs" role="tablist" aria-label="副图指标">
            <span className="text-muted" style={{ marginRight: 4 }}>
              副图指标:
            </span>
            {SUB_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`market-chart-sub-tab ${subIndicator === t.key ? 'active' : ''}`}
                onClick={() => onSubIndicatorChange(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-muted">分时成交量 · 昨收基准对称刻度</span>
        )}

        <span className="text-muted tabular" style={{ fontSize: 11 }}>
          滚轮缩放 · 拖拽平移 · 双击复位 · 方向键逐柱查看
          {totalCount > 0 ? ` · 显示 ${visibleCount}/${totalCount}` : ''}
        </span>
      </div>
    </div>
  );
};
