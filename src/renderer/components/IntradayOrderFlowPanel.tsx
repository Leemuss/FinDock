import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Flame, RefreshCw } from 'lucide-react';
import {
  AmountUnit,
  DatasetResult,
  IntradayFlowPoint,
  StockCapitalFlowSnapshot,
  StockDealsSnapshot,
  StockLhbHistoryBundle,
} from '../../shared/types';
import { isGlobalStockId, isIndexId, isMutualFundId } from '../../shared/domain/assetIdentifier';
import { SEAT_CATEGORY_META, shortenSeatName } from '../../shared/domain/hotMoneySeats';
import { getAshareTradingSession } from '../../shared/domain/marketBreadth';
import {
  changeClass,
  formatAmount,
  formatClockTime,
  formatPercent,
  formatPrice,
  priceVsPrevClass,
} from '../utils/format';

interface IntradayOrderFlowPanelProps {
  code: string;
  amountUnit: AmountUnit;
  resolvedTheme: 'light' | 'dark';
  compact?: boolean;
}

type FlowPanelTab = 'deals' | 'capital-flow' | 'lhb-seats';
type CapitalFlowRangeKey = '5d' | '30d' | '120d' | 'all';

const CAPITAL_FLOW_RANGE_OPTIONS: ReadonlyArray<{
  key: CapitalFlowRangeKey;
  label: string;
  limit: number;
}> = [
  { key: '5d', label: '近5日', limit: 5 },
  { key: '30d', label: '近30日', limit: 30 },
  { key: '120d', label: '近半年', limit: 120 },
  { key: 'all', label: '近1年', limit: 365 },
];

function readCssVar(name: string, fallback: string): string {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

const IntradayFlowCanvas: React.FC<{
  points: IntradayFlowPoint[];
  amountUnit: AmountUnit;
  resolvedTheme: 'light' | 'dark';
}> = ({ points, amountUnit, resolvedTheme }) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [width, setWidth] = useState(640);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const height = 176;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const e of entries) {
        const w = Math.floor(e.contentRect.width);
        if (w > 120) setWidth(w);
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cBg = readCssVar('--chart-bg', resolvedTheme === 'dark' ? '#1e1e22' : '#ffffff');
    const cGrid = readCssVar('--chart-grid', 'rgba(128,128,136,0.12)');
    const cAxis = readCssVar('--chart-axis', '#8e8e96');
    const cRise = readCssVar('--rise', '#e53935');
    const cFall = readCssVar('--fall', '#00a854');
    const cMain = '#e11d48';
    const cSuper = '#f59e0b';
    const cLarge = '#3b82f6';

    ctx.fillStyle = cBg;
    ctx.fillRect(0, 0, width, height);

    const padLeft = 10;
    const padRight = 72;
    const padTop = 14;
    const padBottom = 22;
    const plotW = Math.max(80, width - padLeft - padRight);
    const plotH = Math.max(80, height - padTop - padBottom);
    const fontMono = "10.5px 'SF Mono', 'JetBrains Mono', Menlo, Consolas, monospace";

    if (points.length === 0) {
      ctx.fillStyle = cAxis;
      ctx.font = fontMono;
      ctx.textAlign = 'center';
      ctx.fillText('暂无盘中分钟资金流数据', width / 2, height / 2);
      return;
    }

    let maxAbs = 1e5;
    for (const pt of points) {
      maxAbs = Math.max(maxAbs, Math.abs(pt.main), Math.abs(pt.superLarge), Math.abs(pt.large));
    }
    maxAbs *= 1.15;

    const xOf = (i: number) =>
      points.length <= 1
        ? padLeft + plotW / 2
        : padLeft + (i / (points.length - 1)) * plotW;
    const yOf = (v: number) => padTop + ((maxAbs - v) / (2 * maxAbs)) * plotH;

    ctx.font = fontMono;
    for (let row = 0; row <= 4; row++) {
      const y = Math.round(padTop + (plotH * row) / 4) + 0.5;
      const val = maxAbs - ((2 * maxAbs) * row) / 4;
      ctx.strokeStyle = cGrid;
      ctx.lineWidth = 1;
      ctx.setLineDash(row === 2 ? [4, 4] : []);
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = row < 2 ? cRise : row > 2 ? cFall : cAxis;
      ctx.textAlign = 'left';
      ctx.fillText(
        row === 2 ? '0' : formatAmount(val, amountUnit, true),
        padLeft + plotW + 6,
        y + 3.5,
      );
    }

    const drawSeries = (pick: (p: IntradayFlowPoint) => number, color: string, lineWidth: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      points.forEach((p, idx) => {
        const x = xOf(idx);
        const y = yOf(pick(p));
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };

    drawSeries((p) => p.large, cLarge, 1.25);
    drawSeries((p) => p.superLarge, cSuper, 1.35);
    drawSeries((p) => p.main, cMain, 2.0);

    // X-axis time ticks (collision-free)
    ctx.fillStyle = cAxis;
    ctx.font = fontMono;
    const endLabel = points[points.length - 1].time.slice(11, 16);
    const endW = ctx.measureText(endLabel).width;
    const step = Math.max(1, Math.floor(points.length / 4));
    let lastRight = -Infinity;
    for (let i = 0; i < points.length; i += step) {
      const label = points[i].time.slice(11, 16);
      const w = ctx.measureText(label).width;
      const x = xOf(i);
      const left = i === 0 ? x : x - w / 2;
      const right = i === 0 ? x + w : x + w / 2;
      if (left < lastRight + 14) continue;
      if (right > padLeft + plotW - endW - 14) continue;
      ctx.textAlign = i === 0 ? 'left' : 'center';
      ctx.fillText(label, x, height - 6);
      lastRight = right;
    }
    ctx.textAlign = 'right';
    ctx.fillText(endLabel, padLeft + plotW, height - 6);

    if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < points.length) {
      const cx = Math.round(xOf(hoverIdx)) + 0.5;
      ctx.strokeStyle = cAxis;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, padTop + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [points, width, amountUnit, resolvedTheme, hoverIdx]);

  const activePoint =
    hoverIdx !== null && points[hoverIdx]
      ? points[hoverIdx]
      : points.length > 0
        ? points[points.length - 1]
        : null;

  return (
    <div>
      {activePoint && (
        <div
          className="tabular"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            fontSize: 11.5,
            marginBottom: 6,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span className="text-muted">{activePoint.time.slice(11, 16)}</span>
            <span style={{ color: '#e11d48', fontWeight: 600 }}>
              主力 {formatAmount(activePoint.main, amountUnit, true)}
            </span>
            <span style={{ color: '#f59e0b', fontWeight: 600 }}>
              超大单 {formatAmount(activePoint.superLarge, amountUnit, true)}
            </span>
            <span style={{ color: '#3b82f6', fontWeight: 600 }}>
              大单 {formatAmount(activePoint.large, amountUnit, true)}
            </span>
          </div>
          <span className="text-muted">分钟级累计净流入</span>
        </div>
      )}

      <div
        ref={wrapRef}
        style={{
          width: '100%',
          height,
          borderRadius: 'var(--radius-sm)',
          overflow: 'hidden',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <canvas
          ref={canvasRef}
          style={{ display: 'block', width: '100%', height: '100%', cursor: 'crosshair' }}
          onPointerMove={(e) => {
            if (points.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left - 10) / Math.max(1, rect.width - 82)));
            setHoverIdx(Math.round(ratio * (points.length - 1)));
          }}
          onPointerLeave={() => setHoverIdx(null)}
        />
      </div>
    </div>
  );
};

export const IntradayOrderFlowPanel: React.FC<IntradayOrderFlowPanelProps> = ({
  code,
  amountUnit,
  resolvedTheme,
  compact = false,
}) => {
  const isFund = isMutualFundId(code);
  const isIdx = isIndexId(code);
  const isGlobal = isGlobalStockId(code);

  const [tab, setTab] = useState<FlowPanelTab>('deals');
  const [flowRange, setFlowRange] = useState<CapitalFlowRangeKey>('5d');
  const [largeOnly, setLargeOnly] = useState(false);
  const [dealsRes, setDealsRes] = useState<DatasetResult<StockDealsSnapshot> | null>(null);
  const [flowRes, setFlowRes] = useState<DatasetResult<StockCapitalFlowSnapshot> | null>(null);
  const [lhbRes, setLhbRes] = useState<DatasetResult<StockLhbHistoryBundle> | null>(null);
  const [lhbDateIdx, setLhbDateIdx] = useState(0);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(
    async (force = false) => {
      if (isFund || isIdx) return;
      setLoading(true);
      try {
        if (tab === 'deals') {
          const res = await window.finDockApi.getStockDeals(code, 80, force);
          setDealsRes(res);
        } else if (tab === 'capital-flow' && !isGlobal) {
          const res = await window.finDockApi.getStockCapitalFlow(code, force);
          setFlowRes(res);
        } else if (tab === 'lhb-seats' && !isGlobal) {
          const res = await window.finDockApi.getStockLhbSeats(code, force);
          setLhbRes(res);
          setLhbDateIdx(0);
        }
      } finally {
        setLoading(false);
      }
    },
    [code, tab, isFund, isIdx, isGlobal],
  );

  useEffect(() => {
    if (isGlobal && (tab === 'capital-flow' || tab === 'lhb-seats')) {
      setTab('deals');
      return;
    }
    void loadData(false);
  }, [loadData, isGlobal, tab]);

  // Gentle live refresh during A-share hours while visible (skip end-of-day LHB tab)
  useEffect(() => {
    if (isFund || isIdx || tab === 'lhb-seats') return;
    const timer = window.setInterval(() => {
      if (document.hidden || !getAshareTradingSession().isLive) return;
      void loadData(true);
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [loadData, isFund, isIdx, tab]);

  const deals = dealsRes?.data;
  const visibleDeals = useMemo(() => {
    const list = deals?.items ?? [];
    return largeOnly ? list.filter((d) => d.tier !== 'normal') : list;
  }, [deals, largeOnly]);

  const flow = flowRes?.data;
  const latestFlow = flow?.latest ?? null;
  const visibleDailyFlow = useMemo(() => {
    const all = flow?.daily ?? [];
    const opt = CAPITAL_FLOW_RANGE_OPTIONS.find((o) => o.key === flowRange);
    return opt ? all.slice(0, opt.limit) : all;
  }, [flow, flowRange]);
  const windowMainSum = useMemo(
    () => visibleDailyFlow.reduce((acc, r) => acc + (Number.isFinite(r.main) ? r.main : 0), 0),
    [visibleDailyFlow],
  );
  const buyTotal = deals?.buyAmount ?? 0;
  const sellTotal = deals?.sellAmount ?? 0;
  const totalSide = buyTotal + sellTotal;
  const buyPct = totalSide > 0 ? (buyTotal / totalSide) * 100 : 50;

  if (isFund || isIdx) return null;

  return (
    <div className={compact ? 'card-tight' : 'card'}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${tab === 'deals' ? 'active' : ''}`}
              onClick={() => setTab('deals')}
            >
              分时成交明细 (手数/金额)
            </button>
            {!isGlobal && (
              <>
                <button
                  type="button"
                  className={`segmented-btn ${tab === 'capital-flow' ? 'active' : ''}`}
                  onClick={() => setTab('capital-flow')}
                >
                  主力资金流
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${tab === 'lhb-seats' ? 'active' : ''}`}
                  onClick={() => setTab('lhb-seats')}
                >
                  龙虎榜席位
                </button>
              </>
            )}
          </div>

          {tab === 'deals' && (
            <button
              type="button"
              className={`market-chart-mini-pill ${largeOnly ? 'active' : ''}`}
              onClick={() => setLargeOnly((v) => !v)}
              title="仅筛选单笔成交额 ≥ 50万元的大单/超大单"
            >
              <Flame size={11} style={{ marginRight: 3, verticalAlign: '-1px' }} />
              仅看大单 (≥50万)
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {(tab === 'deals'
            ? dealsRes?.meta.observedAt
            : tab === 'capital-flow'
              ? flowRes?.meta.observedAt
              : lhbRes?.meta.observedAt) && (
            <span className="text-muted tabular" style={{ fontSize: 11 }}>
              {formatClockTime(
                tab === 'deals'
                  ? dealsRes?.meta.observedAt
                  : tab === 'capital-flow'
                    ? flowRes?.meta.observedAt
                    : lhbRes?.meta.observedAt,
              )}
            </span>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void loadData(true)}
            disabled={loading}
          >
            <RefreshCw size={12} className={loading ? 'spin' : ''} />
            刷新
          </button>
        </div>
      </div>

      {tab === 'deals' ? (
        <>
          {deals && deals.items.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <div
                className="tabular"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                  fontSize: 12,
                  marginBottom: 6,
                }}
              >
                <span>
                  近 {deals.items.length} 笔主买{' '}
                  <strong className="text-rise">{formatAmount(buyTotal, amountUnit)}</strong>
                  <span className="text-muted" style={{ margin: '0 8px' }}>|</span>
                  主卖 <strong className="text-fall">{formatAmount(sellTotal, amountUnit)}</strong>
                </span>
                <span className="text-muted">
                  大单 (≥50万)：<strong style={{ color: 'var(--text-primary)' }}>{deals.largeOrderCount} 笔</strong>
                </span>
              </div>
              <div className="breadth-bar" style={{ height: 6 }}>
                <div style={{ width: `${buyPct.toFixed(1)}%`, background: 'var(--rise)', borderRadius: 99 }} />
                <div style={{ width: `${(100 - buyPct).toFixed(1)}%`, background: 'var(--fall)', borderRadius: 99 }} />
              </div>
            </div>
          )}

          {loading && visibleDeals.length === 0 ? (
            <div className="empty-state" style={{ padding: '26px 12px' }}>
              <RefreshCw size={15} className="spin" />
              <span>正在加载逐笔成交明细...</span>
            </div>
          ) : visibleDeals.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 12px' }}>
              <span>
                {largeOnly
                  ? '最近 80 笔成交中暂无 ≥ 50万元的大单记录'
                  : dealsRes?.meta.error || '当前标的暂无逐笔成交明细'}
              </span>
            </div>
          ) : (
            <div style={{ maxHeight: compact ? 220 : 270, overflowY: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th className="text-right">成交价</th>
                    <th className="text-right">{isGlobal ? '股数' : '手数'}</th>
                    <th className="text-right">成交金额</th>
                    <th className="text-center">方向</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleDeals.map((d, idx) => (
                    <tr
                      key={`${d.time}-${idx}`}
                      style={
                        d.tier === 'super'
                          ? { background: 'var(--rise-soft)' }
                          : d.tier === 'large'
                            ? { background: 'var(--accent-soft)' }
                            : undefined
                      }
                    >
                      <td className="mono text-secondary">{d.time}</td>
                      <td
                        className={`text-right tabular ${priceVsPrevClass(d.price, deals?.preClose)}`}
                        style={{ fontWeight: 650 }}
                      >
                        {formatPrice(d.price)}
                      </td>
                      <td className="text-right tabular">
                        {d.lots.toLocaleString('zh-CN')}
                        <span className="text-muted" style={{ fontSize: 11, marginLeft: 2 }}>
                          {isGlobal ? '股' : '手'}
                        </span>
                      </td>
                      <td className="text-right tabular" style={{ fontWeight: d.tier !== 'normal' ? 700 : 500 }}>
                        {d.tier === 'super' && (
                          <span className="badge badge-rise" style={{ marginRight: 6, fontSize: 10 }}>
                            超大单
                          </span>
                        )}
                        {d.tier === 'large' && (
                          <span className="badge badge-accent" style={{ marginRight: 6, fontSize: 10 }}>
                            大单
                          </span>
                        )}
                        {formatAmount(d.amount, amountUnit)}
                      </td>
                      <td className="text-center">
                        <span
                          className={
                            d.side === 'buy'
                              ? 'text-rise'
                              : d.side === 'sell'
                                ? 'text-fall'
                                : 'text-muted'
                          }
                          style={{ fontWeight: 700, fontSize: 12 }}
                        >
                          {d.side === 'buy' ? 'B 主买' : d.side === 'sell' ? 'S 主卖' : '—'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : tab === 'capital-flow' ? (
        <>
          {loading && !flow ? (
            <div className="empty-state" style={{ padding: '26px 12px' }}>
              <RefreshCw size={15} className="spin" />
              <span>正在加载主力/超大单/大单资金流向...</span>
            </div>
          ) : !flow || (flow.intraday.length === 0 && flow.daily.length === 0) ? (
            <div className="empty-state" style={{ padding: '24px 12px' }}>
              <Activity size={16} />
              <span>{flowRes?.meta.error || '暂无该股盘中主力资金流向数据'}</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {latestFlow && (
                <div className="quote-grid-3x3" style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }}>
                  <div className="quote-grid-cell">
                    <span className="quote-grid-label">今日主力净流入</span>
                    <span className={`quote-grid-val tabular ${changeClass(latestFlow.main)}`}>
                      {formatAmount(latestFlow.main, amountUnit, true)}
                    </span>
                  </div>
                  <div className="quote-grid-cell">
                    <span className="quote-grid-label">超大单净流入</span>
                    <span className={`quote-grid-val tabular ${changeClass(latestFlow.superLarge)}`}>
                      {formatAmount(latestFlow.superLarge, amountUnit, true)}
                    </span>
                  </div>
                  <div className="quote-grid-cell">
                    <span className="quote-grid-label">大单净流入</span>
                    <span className={`quote-grid-val tabular ${changeClass(latestFlow.large)}`}>
                      {formatAmount(latestFlow.large, amountUnit, true)}
                    </span>
                  </div>
                  <div className="quote-grid-cell">
                    <span className="quote-grid-label">中单净流入</span>
                    <span className={`quote-grid-val tabular ${changeClass(latestFlow.medium)}`}>
                      {formatAmount(latestFlow.medium, amountUnit, true)}
                    </span>
                  </div>
                  <div className="quote-grid-cell">
                    <span className="quote-grid-label">小单净流入</span>
                    <span className={`quote-grid-val tabular ${changeClass(latestFlow.small)}`}>
                      {formatAmount(latestFlow.small, amountUnit, true)}
                    </span>
                  </div>
                  <div className="quote-grid-cell">
                    <span className="quote-grid-label">主力占比 (最新日)</span>
                    <span className={`quote-grid-val tabular ${changeClass(flow.daily[0]?.mainRatio)}`}>
                      {flow.daily[0]?.mainRatio !== null && flow.daily[0]?.mainRatio !== undefined
                        ? formatPercent(flow.daily[0].mainRatio)
                        : '--'}
                    </span>
                  </div>
                </div>
              )}

              {flow.intraday.length > 0 && (
                <IntradayFlowCanvas
                  points={flow.intraday}
                  amountUnit={amountUnit}
                  resolvedTheme={resolvedTheme}
                />
              )}

              {flow.daily.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
                      {CAPITAL_FLOW_RANGE_OPTIONS.map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          className={`segmented-btn ${flowRange === opt.key ? 'active' : ''}`}
                          onClick={() => setFlowRange(opt.key)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <div
                      className="tabular text-muted"
                      style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5, flexWrap: 'wrap' }}
                    >
                      <span>
                        显示 {visibleDailyFlow.length}/{flow.daily.length} 个交易日
                        {visibleDailyFlow.length > 1
                          ? `（${visibleDailyFlow[visibleDailyFlow.length - 1].date} ~ ${visibleDailyFlow[0].date}）`
                          : ''}
                      </span>
                      <span>
                        区间主力合计{' '}
                        <strong className={changeClass(windowMainSum)}>
                          {formatAmount(windowMainSum, amountUnit, true)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      overflowX: 'auto',
                      maxHeight: flowRange === '5d' ? undefined : 340,
                      overflowY: flowRange === '5d' ? 'visible' : 'auto',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <table className="data-table">
                      <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: 'var(--bg-surface)' }}>
                        <tr>
                          <th>日期</th>
                          <th className="text-right">收盘价</th>
                          <th className="text-right">涨跌幅</th>
                          <th className="text-right">主力净流入</th>
                          <th className="text-right">超大单</th>
                          <th className="text-right">大单</th>
                          <th className="text-right">主力净占比</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleDailyFlow.map((row) => (
                          <tr key={row.date}>
                            <td className="mono text-secondary">{row.date}</td>
                            <td className="text-right tabular">{formatPrice(row.close)}</td>
                            <td className={`text-right tabular ${changeClass(row.changePercent)}`}>
                              {formatPercent(row.changePercent)}
                            </td>
                            <td className={`text-right tabular ${changeClass(row.main)}`} style={{ fontWeight: 650 }}>
                              {formatAmount(row.main, amountUnit, true)}
                            </td>
                            <td className={`text-right tabular ${changeClass(row.superLarge)}`}>
                              {formatAmount(row.superLarge, amountUnit, true)}
                            </td>
                            <td className={`text-right tabular ${changeClass(row.large)}`}>
                              {formatAmount(row.large, amountUnit, true)}
                            </td>
                            <td className={`text-right tabular ${changeClass(row.mainRatio)}`}>
                              {row.mainRatio !== null ? formatPercent(row.mainRatio) : '--'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          {loading && !lhbRes ? (
            <div className="empty-state" style={{ padding: '26px 12px' }}>
              <RefreshCw size={15} className="spin" />
              <span>正在加载个股近期龙虎榜席位...</span>
            </div>
          ) : !lhbRes || lhbRes.data.days.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 12px' }}>
              <span>该标的近期未登上交易所龙虎榜（或暂无公开席位明细）</span>
            </div>
          ) : (
            (() => {
              const activeDay = lhbRes.data.days[Math.min(lhbDateIdx, lhbRes.data.days.length - 1)];
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      {lhbRes.data.days.map((d, idx) => (
                        <button
                          key={d.tradeDate}
                          type="button"
                          className={`market-chart-mini-pill tabular ${idx === lhbDateIdx ? 'active' : ''}`}
                          onClick={() => setLhbDateIdx(idx)}
                        >
                          {d.tradeDate}
                        </button>
                      ))}
                    </div>
                    <div className="tabular" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                      <span>
                        席位净额{' '}
                        <strong className={changeClass(activeDay.netTotal)}>
                          {formatAmount(activeDay.netTotal, amountUnit, true)}
                        </strong>
                      </span>
                      {activeDay.hotMoneyCount > 0 && (
                        <span className="badge badge-rise">游资 {activeDay.hotMoneyCount} 席</span>
                      )}
                      {activeDay.institutionCount > 0 && (
                        <span className="badge badge-accent">机构 {activeDay.institutionCount} 席</span>
                      )}
                    </div>
                  </div>

                  {activeDay.explanation && (
                    <div className="text-muted" style={{ fontSize: 11.5 }}>
                      上榜原因：{activeDay.explanation}
                    </div>
                  )}

                  <div className="lhb-seats-grid">
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 650, color: 'var(--rise)', marginBottom: 6 }}>
                        买入前五席位
                      </div>
                      <div style={{ overflowX: 'auto' }}>
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>营业部 / 标签</th>
                              <th className="text-right">买入额</th>
                              <th className="text-right">卖出额</th>
                              <th className="text-right">净买额</th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeDay.buySeats.map((s, idx) => (
                              <tr key={`buy-${s.deptCode}-${idx}`}>
                                <td>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                                    {s.tag.isKnown && (
                                      <span className={`badge ${SEAT_CATEGORY_META[s.tag.category].badgeClass}`}>
                                        {s.tag.label}
                                      </span>
                                    )}
                                    <span style={{ fontSize: 12 }}>{shortenSeatName(s.deptName)}</span>
                                  </div>
                                </td>
                                <td className="text-right tabular text-rise">
                                  {formatAmount(s.buyAmount, amountUnit)}
                                </td>
                                <td className="text-right tabular text-fall">
                                  {formatAmount(s.sellAmount, amountUnit)}
                                </td>
                                <td className={`text-right tabular ${changeClass(s.netAmount)}`} style={{ fontWeight: 600 }}>
                                  {formatAmount(s.netAmount, amountUnit, true)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 12, fontWeight: 650, color: 'var(--fall)', marginBottom: 6 }}>
                        卖出前五席位
                      </div>
                      <div style={{ overflowX: 'auto' }}>
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>营业部 / 标签</th>
                              <th className="text-right">买入额</th>
                              <th className="text-right">卖出额</th>
                              <th className="text-right">净买额</th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeDay.sellSeats.map((s, idx) => (
                              <tr key={`sell-${s.deptCode}-${idx}`}>
                                <td>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                                    {s.tag.isKnown && (
                                      <span className={`badge ${SEAT_CATEGORY_META[s.tag.category].badgeClass}`}>
                                        {s.tag.label}
                                      </span>
                                    )}
                                    <span style={{ fontSize: 12 }}>{shortenSeatName(s.deptName)}</span>
                                  </div>
                                </td>
                                <td className="text-right tabular text-rise">
                                  {formatAmount(s.buyAmount, amountUnit)}
                                </td>
                                <td className="text-right tabular text-fall">
                                  {formatAmount(s.sellAmount, amountUnit)}
                                </td>
                                <td className={`text-right tabular ${changeClass(s.netAmount)}`} style={{ fontWeight: 600 }}>
                                  {formatAmount(s.netAmount, amountUnit, true)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()
          )}
        </>
      )}
    </div>
  );
};
