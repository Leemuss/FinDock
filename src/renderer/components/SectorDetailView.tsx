import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  CandlestickChart,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  AmountUnit,
  DatasetResult,
  SectorConstituentsPage,
  SectorPerformance,
  SectorStockItem,
  SectorStockSort,
} from '../../shared/types';
import { getAshareTradingSession } from '../../shared/domain/marketBreadth';
import {
  changeClass,
  formatAmount,
  formatClockTime,
  formatPercent,
  formatPrice,
  formatSigned,
} from '../utils/format';
import { TrendPill } from './QuoteVisuals';

interface SectorDetailViewProps {
  sector: SectorPerformance;
  watchlist: string[];
  amountUnit: AmountUnit;
  listRefreshSeconds?: number;
  onBack: () => void;
  onInspectStock: (code: string, siblingCodes?: string[], contextLabel?: string) => void;
  onAddWatchlist: (code: string, name?: string) => Promise<void>;
}

const SORT_TABS: ReadonlyArray<{ key: SectorStockSort; label: string }> = [
  { key: 'changeDesc', label: '涨幅排行' },
  { key: 'changeAsc', label: '跌幅排行' },
  { key: 'inflowDesc', label: '主力净流入' },
  { key: 'inflowAsc', label: '主力净流出' },
  { key: 'inflowRatioDesc', label: '净流入占比' },
  { key: 'amountDesc', label: '成交额' },
  { key: 'turnoverDesc', label: '换手率' },
  { key: 'marketCapDesc', label: '总市值' },
];

const PAGE_SIZES = [15, 20, 30] as const;

function buildPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p++) pages.push(p);
  if (right < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export const SectorDetailView: React.FC<SectorDetailViewProps> = ({
  sector,
  watchlist,
  amountUnit,
  listRefreshSeconds = 5,
  onBack,
  onInspectStock,
  onAddWatchlist,
}) => {
  const [sort, setSort] = useState<SectorStockSort>('changeDesc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(15);
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [result, setResult] = useState<DatasetResult<SectorConstituentsPage> | null>(null);
  const [loading, setLoading] = useState(false);
  const inFlightRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedKeyword(keyword.trim());
      setPage(1);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  const loadPage = useCallback(
    async (force = false, silent = false) => {
      if (silent && inFlightRef.current) return;
      inFlightRef.current = true;
      if (!silent) setLoading(true);
      try {
        const res = await window.finDockApi.getSectorConstituents({
          sectorCode: sector.code,
          sectorName: sector.name,
          sort,
          page,
          pageSize,
          keyword: debouncedKeyword || undefined,
          forceRefresh: force,
        });
        setResult(res);
        if (res.data.page !== page) {
          setPage(res.data.page);
        }
      } finally {
        inFlightRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [sector.code, sector.name, sort, page, pageSize, debouncedKeyword],
  );

  useEffect(() => {
    void loadPage(false);
  }, [loadPage]);

  // Visibility-aware gentle L2 refresh during A-share live trading hours
  useEffect(() => {
    const intervalMs = Math.max(15, listRefreshSeconds * 3) * 1000;
    const timer = window.setInterval(() => {
      if (document.hidden || !getAshareTradingSession().isLive) return;
      void loadPage(true, true);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [listRefreshSeconds, loadPage]);

  const data = result?.data;
  const items: SectorStockItem[] = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const currentPage = data?.page ?? page;
  const rangeStart = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const rangeEnd = Math.min(total, currentPage * pageSize);

  const pageButtons = useMemo(
    () => buildPageNumbers(currentPage, totalPages),
    [currentPage, totalPages],
  );

  const pageStockCodes = useMemo(() => items.map((s) => s.code), [items]);
  const contextLabel = `${sector.name} · 第 ${currentPage} 页`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Breadcrumb + Sector Summary Header */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={onBack}>
              <ArrowLeft size={13} />
              返回市场概览
            </button>
            <span style={{ fontSize: 18, fontWeight: 700 }}>{sector.name}</span>
            <TrendPill value={sector.changePercent} size="md" />
            <span className="badge badge-muted">共 {total} 只成分股</span>
            {result?.meta.observedAt && result.meta.source !== 'none' && (
              <span className="badge badge-muted">
                {result.meta.source} · {formatClockTime(result.meta.observedAt)}
              </span>
            )}
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void loadPage(true)}
            disabled={loading}
          >
            <RefreshCw size={12.5} className={loading ? 'spin' : ''} />
            刷新成分股
          </button>
        </div>

        <div className="quote-metrics-grid">
          <div className="metric-cell">
            <span className="metric-label">板块主力净流入</span>
            <span className={`metric-value tabular ${changeClass(sector.netInflow)}`}>
              {formatAmount(sector.netInflow, amountUnit, true)}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">主力净占比</span>
            <span className={`metric-value tabular ${changeClass(sector.netInflowRatio)}`}>
              {formatPercent(sector.netInflowRatio)}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">板块成交额</span>
            <span className="metric-value tabular">
              {formatAmount(sector.turnoverAmount, amountUnit)}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">涨 / 跌家数</span>
            <span className="metric-value tabular">
              <span className="text-rise">{sector.risingCount}</span>
              <span className="text-muted"> / </span>
              <span className="text-fall">{sector.fallingCount}</span>
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">领涨代表股</span>
            <span className="metric-value">{sector.representativeStock || '--'}</span>
          </div>
        </div>
      </div>

      {/* Classification Sort Bar + In-Sector Filter & Page Size */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div className="segmented" style={{ flexWrap: 'wrap' }}>
            {SORT_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`segmented-btn ${sort === tab.key ? 'active' : ''}`}
                onClick={() => {
                  setSort(tab.key);
                  setPage(1);
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="search-box-wrap" style={{ width: 205 }}>
              <Search
                size={13}
                style={{
                  position: 'absolute',
                  left: 9,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                className="input input-sm"
                style={{ paddingLeft: 27, paddingRight: keyword ? 24 : 8 }}
                placeholder="板块内筛选代码/名称..."
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
              {keyword && (
                <button
                  type="button"
                  className="icon-btn"
                  style={{
                    position: 'absolute',
                    right: 2,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 22,
                    height: 22,
                  }}
                  onClick={() => setKeyword('')}
                  title="清空筛选"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="segmented">
              {PAGE_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={`segmented-btn ${pageSize === sz ? 'active' : ''}`}
                  onClick={() => {
                    setPageSize(sz);
                    setPage(1);
                  }}
                >
                  {sz}条/页
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Constituent Stocks Table */}
        {loading && items.length === 0 ? (
          <div className="empty-state" style={{ padding: '48px 16px' }}>
            <RefreshCw size={18} className="spin" />
            <span>正在加载「{sector.name}」成分股与主力资金流...</span>
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state" style={{ padding: '48px 16px' }}>
            <span>
              {debouncedKeyword
                ? `未在「${sector.name}」中找到匹配“${debouncedKeyword}”的成分股`
                : result?.meta.error || '暂无该板块成分股数据，请点击刷新重试'}
            </span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th className="text-center" style={{ width: 42 }}>#</th>
                  <th>股票名称 / 代码</th>
                  <th className="text-right">最新价</th>
                  <th className="text-right">涨跌幅</th>
                  <th className="text-right">主力净流入</th>
                  <th className="text-right">净占比</th>
                  <th className="text-right">成交额</th>
                  <th className="text-right">换手率</th>
                  <th className="text-right">市盈率</th>
                  <th className="text-right">总市值</th>
                  <th className="text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((stock, idx) => {
                  const rank = rangeStart + idx;
                  const inWl = watchlist.includes(stock.code);
                  return (
                    <tr
                      key={stock.code}
                      style={{ cursor: 'pointer' }}
                      onClick={() => onInspectStock(stock.code, pageStockCodes, contextLabel)}
                      title="点击在悬浮窗中查看该股分时与多周期 K 线"
                    >
                      <td className="text-center tabular text-muted">{rank}</td>
                      <td>
                        <div style={{ fontWeight: 650 }}>{stock.name}</div>
                        <div className="mono text-muted" style={{ fontSize: 11 }}>
                          {stock.code}
                        </div>
                      </td>
                      <td className="text-right tabular" style={{ fontWeight: 700 }}>
                        {formatPrice(stock.price)}
                      </td>
                      <td className="text-right">
                        <TrendPill value={stock.changePercent} size="sm" />
                      </td>
                      <td className={`text-right tabular ${changeClass(stock.netInflow)}`}>
                        {stock.netInflow !== null ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                            {stock.netInflow > 0 ? (
                              <ArrowUpRight size={12.5} />
                            ) : stock.netInflow < 0 ? (
                              <ArrowDownRight size={12.5} />
                            ) : null}
                            {formatAmount(stock.netInflow, amountUnit, true)}
                          </span>
                        ) : (
                          '--'
                        )}
                      </td>
                      <td className={`text-right tabular ${changeClass(stock.netInflowRatio)}`}>
                        {stock.netInflowRatio !== null ? formatPercent(stock.netInflowRatio) : '--'}
                      </td>
                      <td className="text-right tabular text-secondary">
                        {formatAmount(stock.amount, amountUnit)}
                      </td>
                      <td className="text-right tabular text-secondary">
                        {stock.turnoverRate !== null ? `${stock.turnoverRate.toFixed(2)}%` : '--'}
                      </td>
                      <td className="text-right tabular text-secondary">
                        {stock.peRatio !== null ? stock.peRatio.toFixed(1) : '--'}
                      </td>
                      <td className="text-right tabular text-secondary">
                        {stock.totalMarketCap !== null
                          ? formatAmount(stock.totalMarketCap, amountUnit)
                          : '--'}
                      </td>
                      <td
                        className="text-right"
                        onClick={(e) => e.stopPropagation()}
                        style={{ whiteSpace: 'nowrap' }}
                      >
                        <div style={{ display: 'inline-flex', gap: 5 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onInspectStock(stock.code, pageStockCodes, contextLabel)}
                            title={`在悬浮窗查看 ${stock.name} K 线`}
                          >
                            <CandlestickChart size={12} />
                            K线
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${inWl ? '' : 'btn-primary'}`}
                            disabled={inWl}
                            onClick={() => void onAddWatchlist(stock.code, stock.name)}
                          >
                            {inWl ? <Check size={12} /> : <Plus size={12} />}
                            {inWl ? '已自选' : '自选'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Controls */}
        {total > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              marginTop: 14,
              paddingTop: 12,
              borderTop: '1px solid var(--border)',
            }}
          >
            <div className="text-muted tabular" style={{ fontSize: 12 }}>
              显示第 {rangeStart}–{rangeEnd} 条，共 {total} 只成分股 · 第 {currentPage} / {totalPages} 页
              {items[0] && (
                <span style={{ marginLeft: 10 }}>
                  本页首条涨跌：{formatSigned(items[0].change)}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={currentPage <= 1 || loading}
                onClick={() => setPage(1)}
              >
                首页
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={currentPage <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={13} />
                上一页
              </button>

              {pageButtons.map((entry, i) =>
                entry === 'ellipsis' ? (
                  <span key={`e-${i}`} className="text-muted" style={{ padding: '0 4px' }}>
                    …
                  </span>
                ) : (
                  <button
                    key={entry}
                    type="button"
                    className={`btn btn-sm tabular ${entry === currentPage ? 'btn-primary' : ''}`}
                    disabled={loading}
                    onClick={() => setPage(entry)}
                    style={{ minWidth: 30 }}
                  >
                    {entry}
                  </button>
                ),
              )}

              <button
                type="button"
                className="btn btn-sm"
                disabled={currentPage >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                下一页
                <ChevronRight size={13} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={currentPage >= totalPages || loading}
                onClick={() => setPage(totalPages)}
              >
                末页
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
