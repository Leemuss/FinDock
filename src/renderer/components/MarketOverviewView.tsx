import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  ChevronRight,
  Flame,
  Globe,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { AmountUnit, MarketIndex, OverviewBundle, SectorPerformance } from '../../shared/types';
import {
  changeClass,
  formatAmount,
  formatClockTime,
  formatPercent,
  formatPrice,
  formatSigned,
} from '../utils/format';
import { TrendPill } from './QuoteVisuals';

interface MarketOverviewViewProps {
  overview: OverviewBundle | null;
  loading: boolean;
  amountUnit: AmountUnit;
  onRefresh: () => void;
  onInspectIndex: (index: MarketIndex) => void;
  onOpenGlobalMarket: () => void;
  onInspectSector: (sector: SectorPerformance) => void;
}

type SectorSort = 'changeDesc' | 'inflowDesc' | 'inflowAsc';

const OVERVIEW_GLOBAL_HIGHLIGHTS = [
  '100.DJIA',
  '100.SPX',
  '100.NDX100',
  '100.HSI',
  '124.HSTECH',
  '100.N225',
  '100.FTSE',
  '100.GDAXI',
];

export const MarketOverviewView: React.FC<MarketOverviewViewProps> = ({
  overview,
  loading,
  amountUnit,
  onRefresh,
  onInspectIndex,
  onOpenGlobalMarket,
  onInspectSector,
}) => {
  const [sectorSort, setSectorSort] = useState<SectorSort>('changeDesc');

  const indices = overview?.indices.data ?? [];
  const globalIndices = overview?.globalIndices?.data ?? [];
  const breadth = overview?.breadth.data ?? null;
  const sectors = overview?.sectors.data ?? [];

  const highlightedGlobalIndices = useMemo(() => {
    const byId = new Map(globalIndices.map((g) => [g.secId, g]));
    return OVERVIEW_GLOBAL_HIGHLIGHTS.map((id) => byId.get(id)).filter(
      (item): item is MarketIndex => Boolean(item),
    );
  }, [globalIndices]);

  const sortedSectors = useMemo(() => {
    const copy = [...sectors];
    if (sectorSort === 'changeDesc') {
      copy.sort((a, b) => b.changePercent - a.changePercent);
    } else if (sectorSort === 'inflowDesc') {
      copy.sort((a, b) => b.netInflow - a.netInflow);
    } else {
      copy.sort((a, b) => a.netInflow - b.netInflow);
    }
    return copy.slice(0, 30);
  }, [sectors, sectorSort]);

  const topMovers = useMemo(() => {
    return [...sectors].sort((a, b) => b.changePercent - a.changePercent).slice(0, 4);
  }, [sectors]);

  const totalBreadth = breadth
    ? Math.max(1, breadth.risingCount + breadth.fallingCount + breadth.flatCount)
    : 1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Clean Compact Ticker Ribbon + Bento Index Grid */}
      <section>
        <div className="card-header" style={{ marginBottom: 10 }}>
          <div className="card-title">
            <BarChart3 size={15} />
            <span>主要市场指数</span>
            {overview?.indices.meta && (
              <span className="badge badge-muted">
                {overview.indices.meta.source} · {formatClockTime(overview.indices.meta.observedAt)}
              </span>
            )}
          </div>
          <button type="button" className="btn btn-sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={12.5} className={loading ? 'spin' : ''} />
            刷新概览
          </button>
        </div>

        {indices.length === 0 ? (
          <div className="card empty-state">
            <span>{loading ? '正在拉取主要市场指数...' : '暂无指数行情数据，请检查网络后重试'}</span>
          </div>
        ) : (
          <div className="grid-indices">
            {indices.map((idx) => (
              <div
                key={idx.secId}
                className="index-tile"
                onClick={() => onInspectIndex(idx)}
                title="点击查看该指数分时与多周期 K 线"
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 650, fontSize: 13 }}>{idx.name}</span>
                  <TrendPill value={idx.changePercent} size="sm" />
                </div>
                <div
                  className="tabular"
                  style={{ fontSize: 21, fontWeight: 700, marginTop: 7, letterSpacing: '-0.02em' }}
                >
                  {formatPrice(idx.price)}
                </div>
                <div
                  className="tabular"
                  style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginTop: 5 }}
                >
                  <span className={changeClass(idx.change)}>{formatSigned(idx.change)}</span>
                  <span className="text-muted">额 {formatAmount(idx.amount, amountUnit)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Compact Global Benchmark Indices Ribbon */}
      {highlightedGlobalIndices.length > 0 && (
        <section>
          <div className="card-header" style={{ marginBottom: 8 }}>
            <div className="card-title">
              <Globe size={15} />
              <span>全球主要股指速览</span>
              <span className="badge badge-muted">共收录 {globalIndices.length} 个国际股指</span>
            </div>
            <button type="button" className="btn btn-sm btn-ghost" onClick={onOpenGlobalMarket}>
              <span>进入全球市场</span>
              <ArrowRight size={12.5} />
            </button>
          </div>
          <div className="ticker-ribbon">
            {highlightedGlobalIndices.map((idx) => (
              <button
                key={idx.secId}
                type="button"
                className="ticker-card"
                onClick={() => onInspectIndex(idx)}
                title="点击查看该国际股指分时与多周期 K 线"
              >
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontWeight: 650, fontSize: 12.5 }}>{idx.name}</div>
                  <div className="tabular" style={{ fontSize: 14.5, fontWeight: 700, marginTop: 2 }}>
                    {formatPrice(idx.price)}
                  </div>
                </div>
                <TrendPill value={idx.changePercent} size="sm" />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Two-Column Bento: Market Breadth + Leading Sectors Snapshot */}
      <div className="overview-bento-row">
        <section className="card">
          <div className="card-header">
            <div className="card-title">
              <Flame size={15} />
              <span>沪深京全市场涨跌分布</span>
              {breadth && (
                <span className="badge badge-muted">
                  覆盖 {breadth.coveredCount.toLocaleString('zh-CN')} 家
                </span>
              )}
            </div>
            {overview?.breadth.meta.freshness === 'stale' && (
              <span className="badge badge-warning">缓存回退</span>
            )}
          </div>

          {breadth && breadth.coveredCount > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="breadth-bar">
                <div
                  style={{
                    width: `${(breadth.risingCount / totalBreadth) * 100}%`,
                    background: 'var(--rise)',
                    borderRadius: '99px 0 0 99px',
                  }}
                />
                <div
                  style={{
                    width: `${(breadth.flatCount / totalBreadth) * 100}%`,
                    background: 'var(--flat)',
                  }}
                />
                <div
                  style={{
                    width: `${(breadth.fallingCount / totalBreadth) * 100}%`,
                    background: 'var(--fall)',
                    borderRadius: '0 99px 99px 0',
                  }}
                />
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
                  gap: 8,
                }}
              >
                <div className="metric-cell">
                  <span className="metric-label">上涨</span>
                  <span className="metric-value tabular text-rise" style={{ fontSize: 16 }}>
                    {breadth.risingCount}
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">平盘</span>
                  <span className="metric-value tabular text-flat" style={{ fontSize: 16 }}>
                    {breadth.flatCount}
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">下跌</span>
                  <span className="metric-value tabular text-fall" style={{ fontSize: 16 }}>
                    {breadth.fallingCount}
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">涨停</span>
                  <span className="metric-value tabular text-rise" style={{ fontSize: 16 }}>
                    {breadth.limitUpCount}
                  </span>
                </div>
                <div className="metric-cell">
                  <span className="metric-label">跌停</span>
                  <span className="metric-value tabular text-fall" style={{ fontSize: 16 }}>
                    {breadth.limitDownCount}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-muted" style={{ fontSize: 12.5 }}>
              {loading ? '正在统计全市场涨跌分布...' : '当前暂无全市场涨跌分布数据'}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div className="card-title">
              <TrendingUp size={15} />
              <span>领涨行业速览</span>
            </div>
            <span className="text-muted" style={{ fontSize: 11 }}>
              按涨幅排名前 4
            </span>
          </div>
          {topMovers.length === 0 ? (
            <div className="text-muted" style={{ fontSize: 12.5 }}>
              {loading ? '加载行业板块中...' : '暂无领涨板块数据'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {topMovers.map((sec) => (
                <div
                  key={sec.code}
                  role="button"
                  tabIndex={0}
                  onClick={() => onInspectSector(sec)}
                  title={`点击查看「${sec.name}」成分股分页列表`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '5px 8px',
                    borderRadius: 'var(--radius-xs)',
                    cursor: 'pointer',
                    transition: 'background 140ms ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--bg-hover)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span style={{ fontWeight: 600 }}>{sec.name}</span>
                    {sec.representativeStock && (
                      <span className="text-muted" style={{ fontSize: 11.5 }}>
                        {sec.representativeStock}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className={`tabular ${changeClass(sec.netInflow)}`} style={{ fontSize: 11.5 }}>
                      {formatAmount(sec.netInflow, amountUnit, true)}
                    </span>
                    <TrendPill value={sec.changePercent} size="sm" />
                    <ChevronRight size={13} className="text-muted" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Industry Sectors & Capital Flow Table */}
      <section className="card">
        <div className="card-header" style={{ flexWrap: 'wrap' }}>
          <div className="card-title">
            <span>行业板块涨幅与主力资金流</span>
            {overview?.sectors.meta.source && overview.sectors.meta.source !== 'none' && (
              <span className="badge badge-muted">{overview.sectors.meta.source}</span>
            )}
          </div>
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${sectorSort === 'changeDesc' ? 'active' : ''}`}
              onClick={() => setSectorSort('changeDesc')}
            >
              涨幅排行
            </button>
            <button
              type="button"
              className={`segmented-btn ${sectorSort === 'inflowDesc' ? 'active' : ''}`}
              onClick={() => setSectorSort('inflowDesc')}
            >
              资金净流入
            </button>
            <button
              type="button"
              className={`segmented-btn ${sectorSort === 'inflowAsc' ? 'active' : ''}`}
              onClick={() => setSectorSort('inflowAsc')}
            >
              资金净流出
            </button>
          </div>
        </div>

        {sortedSectors.length === 0 ? (
          <div className="empty-state">
            <span>{loading ? '正在获取行业板块资金流...' : '暂无行业板块数据'}</span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>行业板块</th>
                  <th className="text-right">涨跌幅</th>
                  <th className="text-right">主力净流入</th>
                  <th className="text-right">净占比</th>
                  <th className="text-right">成交额</th>
                  <th className="text-right">涨 / 跌家数</th>
                  <th>领涨股</th>
                  <th className="text-right">成分股</th>
                </tr>
              </thead>
              <tbody>
                {sortedSectors.map((sec: SectorPerformance) => (
                  <tr
                    key={sec.code}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onInspectSector(sec)}
                    title={`点击进入「${sec.name}」查看分页成分股与资金流排行`}
                  >
                    <td style={{ fontWeight: 600, color: 'var(--accent)' }}>{sec.name}</td>
                    <td className="text-right">
                      <TrendPill value={sec.changePercent} size="sm" />
                    </td>
                    <td className={`text-right tabular ${changeClass(sec.netInflow)}`}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                        {sec.netInflow > 0 ? (
                          <ArrowUpRight size={13} />
                        ) : sec.netInflow < 0 ? (
                          <ArrowDownRight size={13} />
                        ) : null}
                        {formatAmount(sec.netInflow, amountUnit, true)}
                      </span>
                    </td>
                    <td className={`text-right tabular ${changeClass(sec.netInflowRatio)}`}>
                      {formatPercent(sec.netInflowRatio)}
                    </td>
                    <td className="text-right tabular text-secondary">
                      {formatAmount(sec.turnoverAmount, amountUnit)}
                    </td>
                    <td className="text-right tabular">
                      <span className="text-rise">{sec.risingCount}</span>
                      <span className="text-muted"> / </span>
                      <span className="text-fall">{sec.fallingCount}</span>
                    </td>
                    <td className="text-secondary">{sec.representativeStock || '--'}</td>
                    <td className="text-right">
                      <span
                        className="text-muted"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 11.5 }}
                      >
                        查看
                        <ChevronRight size={13} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
