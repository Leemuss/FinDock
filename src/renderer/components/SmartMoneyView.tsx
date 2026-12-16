import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Building2,
  CandlestickChart,
  ChevronLeft,
  ChevronRight,
  Flame,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ActiveHotMoneyPage,
  AmountUnit,
  DatasetResult,
  InstitutionTradePage,
  SeatCategory,
  SeatReturnCycle,
  SeatReturnRankingPage,
  SeatTradeHistoryBundle,
} from '../../shared/types';
import { SEAT_CATEGORY_META, shortenSeatName } from '../../shared/domain/hotMoneySeats';
import {
  changeClass,
  formatAmount,
  formatClockTime,
  formatPercent,
  formatPrice,
} from '../utils/format';

interface SmartMoneyViewProps {
  amountUnit: AmountUnit;
  hasOverlayAbove?: boolean;
  onRegisterCloseSheet?: (closeFn: (() => void) | null) => void;
  onInspectStock: (
    code: string,
    siblingCodes?: string[],
    contextLabel?: string,
    parentSheet?: { label: string; onCloseParent: () => void },
  ) => void;
  onToast: (type: 'success' | 'danger' | 'info', text: string) => void;
}

type SmartMoneyTab = 'active-seats' | 'win-rate' | 'institution';

const CATEGORY_FILTERS: ReadonlyArray<{ key: SeatCategory | 'all'; label: string }> = [
  { key: 'all', label: '全部席位' },
  { key: 'hot-money', label: '知名游资' },
  { key: 'quant', label: '量化席位' },
  { key: 'institution', label: '机构专用' },
  { key: 'northbound', label: '北向通道' },
  { key: 'retail', label: '拉萨散户' },
];

const RETURN_CYCLES: ReadonlyArray<{ key: SeatReturnCycle; label: string }> = [
  { key: '01', label: '近1月' },
  { key: '02', label: '近3月' },
  { key: '03', label: '近6月' },
  { key: '04', label: '近1年' },
];

function fmtNullablePct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '--';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}

function fmtWinRate(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '--';
  return `${val.toFixed(1)}%`;
}

export const SmartMoneyView: React.FC<SmartMoneyViewProps> = ({
  amountUnit,
  hasOverlayAbove = false,
  onRegisterCloseSheet,
  onInspectStock,
  onToast,
}) => {
  const [tab, setTab] = useState<SmartMoneyTab>('active-seats');
  const [category, setCategory] = useState<SeatCategory | 'all'>('all');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [cycle, setCycle] = useState<SeatReturnCycle>('01');
  const [onlyKnown, setOnlyKnown] = useState(false);

  const [activeRes, setActiveRes] = useState<DatasetResult<ActiveHotMoneyPage> | null>(null);
  const [rankRes, setRankRes] = useState<DatasetResult<SeatReturnRankingPage> | null>(null);
  const [instRes, setInstRes] = useState<DatasetResult<InstitutionTradePage> | null>(null);
  const [loading, setLoading] = useState(false);

  // Seat Historical Trail Quick-Look Sheet
  const [selectedSeat, setSelectedSeat] = useState<{ deptCode: string; deptName: string } | null>(
    null,
  );
  const [seatTrailRes, setSeatTrailRes] = useState<DatasetResult<SeatTradeHistoryBundle> | null>(
    null,
  );
  const [trailLoading, setTrailLoading] = useState(false);

  // Sync Layer-1 seat sheet with Android back handler & Escape key (only when no Layer-2 sheet is above)
  useEffect(() => {
    onRegisterCloseSheet?.(selectedSeat ? () => setSelectedSeat(null) : null);
    return () => onRegisterCloseSheet?.(null);
  }, [selectedSeat, onRegisterCloseSheet]);

  useEffect(() => {
    if (!selectedSeat || hasOverlayAbove) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSelectedSeat(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedSeat, hasOverlayAbove]);

  const loadTabData = useCallback(
    async (force = false) => {
      setLoading(true);
      try {
        if (tab === 'active-seats') {
          const res = await window.finDockApi.getActiveHotMoneySeats({
            category,
            keyword,
            page,
            pageSize: 25,
            forceRefresh: force,
          });
          setActiveRes(res);
          if (res.meta.error && res.data.items.length === 0) {
            onToast('danger', `活跃席位拉取失败：${res.meta.error}`);
          }
        } else if (tab === 'win-rate') {
          const res = await window.finDockApi.getSeatReturnRankings({
            cycle,
            onlyKnown,
            page,
            pageSize: 25,
            forceRefresh: force,
          });
          setRankRes(res);
          if (res.meta.error && res.data.items.length === 0) {
            onToast('danger', `席位胜率回测拉取失败：${res.meta.error}`);
          }
        } else {
          const res = await window.finDockApi.getInstitutionTrades({
            page,
            pageSize: 25,
            forceRefresh: force,
          });
          setInstRes(res);
          if (res.meta.error && res.data.items.length === 0) {
            onToast('danger', `机构席位追踪拉取失败：${res.meta.error}`);
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [tab, category, keyword, page, cycle, onlyKnown, onToast],
  );

  useEffect(() => {
    void loadTabData(false);
  }, [loadTabData]);

  const openSeatTrail = useCallback(
    async (deptCode: string, deptName: string, force = false) => {
      setSelectedSeat({ deptCode, deptName });
      setTrailLoading(true);
      try {
        const res = await window.finDockApi.getSeatTradeHistory({
          deptCode,
          deptName,
          limit: 40,
          forceRefresh: force,
        });
        setSeatTrailRes(res);
      } catch (err) {
        onToast('danger', `加载席位历史轨迹失败：${String(err)}`);
      } finally {
        setTrailLoading(false);
      }
    },
    [onToast],
  );

  useEffect(() => {
    if (!selectedSeat) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedSeat(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedSeat]);

  const currentTotal =
    tab === 'active-seats'
      ? (activeRes?.data.total ?? 0)
      : tab === 'win-rate'
        ? (rankRes?.data.total ?? 0)
        : (instRes?.data.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(currentTotal / 25));

  const instSiblings = useMemo(
    () => (instRes?.data.items ?? []).map((x) => x.code),
    [instRes?.data.items],
  );

  const trailSiblings = useMemo(
    () => Array.from(new Set((seatTrailRes?.data.records ?? []).map((r) => r.code))),
    [seatTrailRes?.data.records],
  );

  const observedAt =
    tab === 'active-seats'
      ? activeRes?.meta.observedAt
      : tab === 'win-rate'
        ? rankRes?.meta.observedAt
        : instRes?.meta.observedAt;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Toolbar Card */}
      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="card-title">
            <Flame size={15.5} style={{ color: 'var(--rise)' }} />
            <span>游资与机构席位追踪</span>
            {tab === 'active-seats' && activeRes?.data.tradeDate && (
              <span className="badge badge-accent tabular">榜单日 {activeRes.data.tradeDate}</span>
            )}
            {observedAt && (
              <span className="badge badge-muted tabular">
                东财龙虎榜 · {formatClockTime(observedAt)}
              </span>
            )}
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void loadTabData(true)}
            disabled={loading}
          >
            <RefreshCw size={12.5} className={loading ? 'spin' : ''} />
            刷新数据
          </button>
        </div>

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
          <div className="segmented">
            <button
              type="button"
              className={`segmented-btn ${tab === 'active-seats' ? 'active' : ''}`}
              onClick={() => {
                setTab('active-seats');
                setPage(1);
              }}
            >
              <Flame size={12.5} style={{ marginRight: 4, verticalAlign: '-2px' }} />
              每日活跃游资
            </button>
            <button
              type="button"
              className={`segmented-btn ${tab === 'win-rate' ? 'active' : ''}`}
              onClick={() => {
                setTab('win-rate');
                setPage(1);
              }}
            >
              <Award size={12.5} style={{ marginRight: 4, verticalAlign: '-2px' }} />
              席位胜率回测
            </button>
            <button
              type="button"
              className={`segmented-btn ${tab === 'institution' ? 'active' : ''}`}
              onClick={() => {
                setTab('institution');
                setPage(1);
              }}
            >
              <Building2 size={12.5} style={{ marginRight: 4, verticalAlign: '-2px' }} />
              机构席位追踪
            </button>
          </div>

          <span className="text-muted" style={{ fontSize: 11.5 }}>
            基于交易所盘后龙虎榜公开披露，存在滞后性，仅作客观资金轨迹参考，不构成投资建议
          </span>
        </div>

        {/* Sub-filters */}
        {tab === 'active-seats' && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              {CATEGORY_FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className={`market-chart-mini-pill ${category === f.key ? 'active' : ''}`}
                  onClick={() => {
                    setCategory(f.key);
                    setPage(1);
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="search-box-wrap" style={{ width: 220, maxWidth: '100%' }}>
              <Search
                size={13}
                style={{
                  position: 'absolute',
                  left: 9,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                className="input input-sm"
                style={{ paddingLeft: 27, paddingRight: keyword ? 24 : 8 }}
                placeholder="筛选游资名 / 营业部 / 股票..."
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value);
                  setPage(1);
                }}
              />
              {keyword && (
                <button
                  type="button"
                  aria-label="清空筛选"
                  onClick={() => {
                    setKeyword('');
                    setPage(1);
                  }}
                  style={{
                    position: 'absolute',
                    right: 5,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                  }}
                >
                  <X size={12.5} />
                </button>
              )}
            </div>
          </div>
        )}

        {tab === 'win-rate' && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div className="segmented">
              {RETURN_CYCLES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`segmented-btn ${cycle === c.key ? 'active' : ''}`}
                  onClick={() => {
                    setCycle(c.key);
                    setPage(1);
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`market-chart-mini-pill ${onlyKnown ? 'active' : ''}`}
              onClick={() => {
                setOnlyKnown((v) => !v);
                setPage(1);
              }}
            >
              <Sparkles size={11} style={{ marginRight: 4, verticalAlign: '-1px' }} />
              仅看知名游资 / 机构 / 量化席位
            </button>
          </div>
        )}
      </div>

      {/* Main Data Card */}
      <div className="card">
        {loading &&
        ((tab === 'active-seats' && (activeRes?.data.items.length ?? 0) === 0) ||
          (tab === 'win-rate' && (rankRes?.data.items.length ?? 0) === 0) ||
          (tab === 'institution' && (instRes?.data.items.length ?? 0) === 0)) ? (
          <div className="empty-state">
            <RefreshCw size={18} className="spin" />
            <span>正在加载交易所公开龙虎榜席位数据...</span>
          </div>
        ) : tab === 'active-seats' ? (
          (activeRes?.data.items.length ?? 0) === 0 ? (
            <div className="empty-state">
              <span>当前筛选条件下暂无活跃席位记录</span>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="text-center">#</th>
                    <th>营业部 / 知名游资标签</th>
                    <th className="text-right">买/卖次</th>
                    <th className="text-right">买入额</th>
                    <th className="text-right">卖出额</th>
                    <th className="text-right">净买额</th>
                    <th>当日上榜买入标的（点击看 K 线）</th>
                    <th className="text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeRes?.data.items ?? []).map((item, idx) => {
                    const catMeta = SEAT_CATEGORY_META[item.tag.category];
                    const rowSiblings = item.boughtStocks.map((s) => s.code);
                    return (
                      <tr
                        key={`${item.deptCode}-${idx}`}
                        style={{ cursor: 'pointer' }}
                        onClick={() => void openSeatTrail(item.deptCode, item.deptName)}
                      >
                        <td className="text-center tabular text-muted">{(page - 1) * 25 + idx + 1}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {item.tag.isKnown && (
                              <span className={`badge ${catMeta.badgeClass}`} title={item.tag.styleNote}>
                                {item.tag.label}
                              </span>
                            )}
                            <span style={{ fontWeight: 600 }}>{shortenSeatName(item.deptName)}</span>
                          </div>
                          {item.tag.isKnown && (
                            <div className="text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                              {item.tag.styleNote}
                            </div>
                          )}
                        </td>
                        <td className="text-right tabular">
                          <span className="text-rise">{item.buyCount}</span>
                          <span className="text-muted"> / </span>
                          <span className="text-fall">{item.sellCount}</span>
                        </td>
                        <td className="text-right tabular text-rise">
                          {formatAmount(item.buyAmount, amountUnit)}
                        </td>
                        <td className="text-right tabular text-fall">
                          {formatAmount(item.sellAmount, amountUnit)}
                        </td>
                        <td className={`text-right tabular ${changeClass(item.netAmount)}`} style={{ fontWeight: 650 }}>
                          {formatAmount(item.netAmount, amountUnit, true)}
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, maxWidth: 320 }}>
                            {item.boughtStocks.length === 0 ? (
                              <span className="text-muted" style={{ fontSize: 11.5 }}>当日以卖出为主</span>
                            ) : (
                              item.boughtStocks.slice(0, 6).map((s) => (
                                <button
                                  key={s.code}
                                  type="button"
                                  className="seat-stock-chip"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onInspectStock(
                                      s.code,
                                      rowSiblings,
                                      `${item.tag.isKnown ? item.tag.label : shortenSeatName(item.deptName)} 当日扫货`,
                                    );
                                  }}
                                >
                                  {s.name}
                                </button>
                              ))
                            )}
                            {item.boughtStocks.length > 6 && (
                              <span className="text-muted" style={{ fontSize: 11 }}>
                                +{item.boughtStocks.length - 6}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              void openSeatTrail(item.deptCode, item.deptName);
                            }}
                          >
                            轨迹穿透
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : tab === 'win-rate' ? (
          (rankRes?.data.items.length ?? 0) === 0 ? (
            <div className="empty-state">
              <span>暂无营业部胜率回测数据</span>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="text-center">#</th>
                    <th>营业部 / 席位标签</th>
                    <th className="text-right">上榜次数</th>
                    <th className="text-right">1日胜率</th>
                    <th className="text-right">1日均涨</th>
                    <th className="text-right">3日胜率</th>
                    <th className="text-right">3日均涨</th>
                    <th className="text-right">5日均涨</th>
                    <th className="text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {(rankRes?.data.items ?? []).map((item, idx) => {
                    const catMeta = SEAT_CATEGORY_META[item.tag.category];
                    return (
                      <tr
                        key={`${item.deptCode}-${idx}`}
                        style={{ cursor: 'pointer' }}
                        onClick={() => void openSeatTrail(item.deptCode, item.deptName)}
                      >
                        <td className="text-center tabular text-muted">{(page - 1) * 25 + idx + 1}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {item.tag.isKnown && (
                              <span className={`badge ${catMeta.badgeClass}`}>{item.tag.label}</span>
                            )}
                            <span style={{ fontWeight: 600 }}>{shortenSeatName(item.deptName)}</span>
                          </div>
                        </td>
                        <td className="text-right tabular">{item.appearTimes3d || item.appearTimes1d}</td>
                        <td className={`text-right tabular ${(item.winRate1d ?? 0) >= 50 ? 'text-rise' : 'text-secondary'}`}>
                          {fmtWinRate(item.winRate1d)}
                        </td>
                        <td className={`text-right tabular ${changeClass(item.avgGain1d)}`}>
                          {fmtNullablePct(item.avgGain1d)}
                        </td>
                        <td className={`text-right tabular ${(item.winRate3d ?? 0) >= 50 ? 'text-rise' : 'text-secondary'}`} style={{ fontWeight: 650 }}>
                          {fmtWinRate(item.winRate3d)}
                        </td>
                        <td className={`text-right tabular ${changeClass(item.avgGain3d)}`} style={{ fontWeight: 650 }}>
                          {fmtNullablePct(item.avgGain3d)}
                        </td>
                        <td className={`text-right tabular ${changeClass(item.avgGain5d)}`}>
                          {fmtNullablePct(item.avgGain5d)}
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              void openSeatTrail(item.deptCode, item.deptName);
                            }}
                          >
                            轨迹穿透
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : (instRes?.data.items.length ?? 0) === 0 ? (
          <div className="empty-state">
            <span>暂无机构专用席位龙虎榜记录</span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th className="text-center">#</th>
                  <th>上榜日期</th>
                  <th>股票名称 / 代码</th>
                  <th className="text-right">收盘价</th>
                  <th className="text-right">当日涨跌</th>
                  <th className="text-right">机构买/卖</th>
                  <th className="text-right">机构净买入</th>
                  <th className="text-right">后1日</th>
                  <th className="text-right">后3日</th>
                  <th className="text-right">后5日</th>
                  <th className="text-right">看盘</th>
                </tr>
              </thead>
              <tbody>
                {(instRes?.data.items ?? []).map((item, idx) => (
                  <tr
                    key={`${item.tradeDate}-${item.code}-${idx}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onInspectStock(item.code, instSiblings, '机构专用席位追踪')}
                  >
                    <td className="text-center tabular text-muted">{(page - 1) * 25 + idx + 1}</td>
                    <td className="mono text-secondary">{item.tradeDate}</td>
                    <td>
                      <div style={{ fontWeight: 650, color: 'var(--accent)' }}>{item.name}</div>
                      <div className="mono text-muted" style={{ fontSize: 11 }}>{item.code}</div>
                    </td>
                    <td className="text-right tabular">{formatPrice(item.closePrice)}</td>
                    <td className={`text-right tabular ${changeClass(item.changePercent)}`}>
                      {formatPercent(item.changePercent)}
                    </td>
                    <td className="text-right tabular">
                      <span className="text-rise">{item.buyTimes}买</span>
                      <span className="text-muted"> / </span>
                      <span className="text-fall">{item.sellTimes}卖</span>
                    </td>
                    <td className={`text-right tabular ${changeClass(item.netBuyAmount)}`} style={{ fontWeight: 650 }}>
                      {formatAmount(item.netBuyAmount, amountUnit, true)}
                    </td>
                    <td className={`text-right tabular ${changeClass(item.d1Return)}`}>
                      {fmtNullablePct(item.d1Return)}
                    </td>
                    <td className={`text-right tabular ${changeClass(item.d3Return)}`}>
                      {fmtNullablePct(item.d3Return)}
                    </td>
                    <td className={`text-right tabular ${changeClass(item.d5Return)}`}>
                      {fmtNullablePct(item.d5Return)}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectStock(item.code, instSiblings, '机构专用席位追踪');
                        }}
                      >
                        <CandlestickChart size={12.5} />
                        K线
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {currentTotal > 25 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: 12,
              paddingTop: 10,
              borderTop: '1px solid var(--border)',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <span className="text-muted tabular" style={{ fontSize: 12 }}>
              共 {currentTotal} 条 · 第 {page} / {totalPages} 页
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={13} />
                上一页
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                下一页
                <ChevronRight size={13} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Seat Historical Trade Trajectory Quick-Look Sheet */}
      {selectedSeat && (
        <div
          className="quicklook-backdrop"
          onClick={() => setSelectedSeat(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="quicklook-sheet"
            style={{ width: 'min(920px, calc(100vw - 32px))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="quicklook-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {seatTrailRes?.data.tag.isKnown && (
                  <span className={`badge ${SEAT_CATEGORY_META[seatTrailRes.data.tag.category].badgeClass}`}>
                    {seatTrailRes.data.tag.label}
                  </span>
                )}
                <span style={{ fontWeight: 700, fontSize: 14.5 }}>
                  {shortenSeatName(selectedSeat.deptName)}
                </span>
                <span className="text-muted" style={{ fontSize: 11.5 }}>
                  近期龙虎榜买卖轨迹
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={trailLoading}
                  onClick={() => void openSeatTrail(selectedSeat.deptCode, selectedSeat.deptName, true)}
                >
                  <RefreshCw size={12} className={trailLoading ? 'spin' : ''} />
                  刷新
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setSelectedSeat(null)}
                  aria-label="关闭轨迹窗口"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="quicklook-body">
              {trailLoading && !seatTrailRes ? (
                <div className="empty-state">
                  <RefreshCw size={18} className="spin" />
                  <span>正在穿透该席位近期龙虎榜交易轨迹...</span>
                </div>
              ) : !seatTrailRes || seatTrailRes.data.records.length === 0 ? (
                <div className="empty-state">
                  <span>暂无该席位近期龙虎榜买卖记录</span>
                </div>
              ) : (
                <>
                  {/* Summary metrics & top repeat stocks */}
                  <div className="card-tight" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div
                      className="tabular"
                      style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap', fontSize: 12.5 }}
                    >
                      <span>
                        近 {seatTrailRes.data.records.length} 笔累计买入{' '}
                        <strong className="text-rise">{formatAmount(seatTrailRes.data.totalBuy, amountUnit)}</strong>
                      </span>
                      <span>
                        累计卖出{' '}
                        <strong className="text-fall">{formatAmount(seatTrailRes.data.totalSell, amountUnit)}</strong>
                      </span>
                      <span>
                        净额{' '}
                        <strong className={changeClass(seatTrailRes.data.totalNet)}>
                          {formatAmount(seatTrailRes.data.totalNet, amountUnit, true)}
                        </strong>
                      </span>
                    </div>

                    {seatTrailRes.data.topStocks.length > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span className="text-muted" style={{ fontSize: 11.5 }}>近期高频标的：</span>
                        {seatTrailRes.data.topStocks.map((st) => (
                          <button
                            key={st.code}
                            type="button"
                            className="seat-stock-chip"
                            onClick={() => {
                              const seatTitle = seatTrailRes.data.tag.isKnown
                                ? seatTrailRes.data.tag.label
                                : shortenSeatName(selectedSeat.deptName);
                              onInspectStock(
                                st.code,
                                trailSiblings,
                                `${seatTitle} 历史轨迹`,
                                {
                                  label: `${seatTitle} 轨迹`,
                                  onCloseParent: () => setSelectedSeat(null),
                                },
                              );
                            }}
                          >
                            {st.name} · {st.appearances}次
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ overflowX: 'auto' }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>日期</th>
                          <th>标的</th>
                          <th className="text-right">收盘</th>
                          <th className="text-right">涨跌幅</th>
                          <th className="text-right">买入额</th>
                          <th className="text-right">卖出额</th>
                          <th className="text-right">净买额</th>
                          <th>上榜原因</th>
                        </tr>
                      </thead>
                      <tbody>
                        {seatTrailRes.data.records.map((rec, i) => (
                          <tr
                            key={`${rec.tradeDate}-${rec.code}-${i}`}
                            style={{ cursor: 'pointer' }}
                            onClick={() => {
                              const seatTitle = seatTrailRes.data.tag.isKnown
                                ? seatTrailRes.data.tag.label
                                : shortenSeatName(selectedSeat.deptName);
                              onInspectStock(
                                rec.code,
                                trailSiblings,
                                `${seatTitle} 历史轨迹`,
                                {
                                  label: `${seatTitle} 轨迹`,
                                  onCloseParent: () => setSelectedSeat(null),
                                },
                              );
                            }}
                          >
                            <td className="mono text-secondary">{rec.tradeDate}</td>
                            <td>
                              <div style={{ fontWeight: 650, color: 'var(--accent)' }}>{rec.name}</div>
                              {rec.name !== rec.code && (
                                <div className="mono text-muted" style={{ fontSize: 10.5 }}>{rec.code}</div>
                              )}
                            </td>
                            <td className="text-right tabular">{formatPrice(rec.closePrice)}</td>
                            <td className={`text-right tabular ${changeClass(rec.changePercent)}`}>
                              {formatPercent(rec.changePercent)}
                            </td>
                            <td className="text-right tabular text-rise">
                              {formatAmount(rec.buyAmount, amountUnit)}
                            </td>
                            <td className="text-right tabular text-fall">
                              {formatAmount(rec.sellAmount, amountUnit)}
                            </td>
                            <td className={`text-right tabular ${changeClass(rec.netAmount)}`} style={{ fontWeight: 650 }}>
                              {formatAmount(rec.netAmount, amountUnit, true)}
                            </td>
                            <td style={{ maxWidth: 220, fontSize: 11.5, color: 'var(--text-secondary)' }}>
                              {rec.explanation || '--'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
