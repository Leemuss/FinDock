import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CandlestickChart,
  Check,
  ChevronLeft,
  ChevronRight,
  Database,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  AmountUnit,
  DailyDataPayload,
  DailyDataTab,
  DatasetResult,
} from '../../shared/types';
import {
  changeClass,
  formatAmount,
  formatClockTime,
  formatPeRatio,
  formatPercent,
  formatPrice,
  formatVolume,
} from '../utils/format';
import { TrendPill } from './QuoteVisuals';

interface DailyDataViewProps {
  watchlist: string[];
  amountUnit: AmountUnit;
  onInspectStock: (code: string, siblingCodes?: string[], contextLabel?: string) => void;
  onAddWatchlist: (code: string, name?: string) => Promise<void>;
}

const DAILY_TABS: ReadonlyArray<{ key: DailyDataTab; label: string; desc: string }> = [
  { key: 'stocks', label: '每日股票', desc: '全市场 A 股每日涨幅 / 成交额 / 换手率排行榜' },
  { key: 'capital-flow', label: '主力资金流', desc: '当日全市场个股主力净流入 / 净流出实时榜单' },
  { key: 'zt-pool', label: '涨停复盘', desc: '最近交易日涨停股池 · 连板数、首封时间、封板资金与炸板统计' },
  { key: 'lhb', label: '龙虎榜', desc: '每日交易所龙虎榜异动明细、净买额与上榜原因' },
  { key: 'block-trade', label: '大宗交易', desc: '每日大宗交易成交价、折溢价率及买卖营业部明细' },
  { key: 'dividend', label: '分红配送', desc: '最新上市公司分红送转预案、实施进度与除权除息日' },
  { key: 'etf', label: '每日 ETF', desc: '沪深场内 ETF 每日实时行情与成交额活跃排行' },
];

export const DailyDataView: React.FC<DailyDataViewProps> = ({
  watchlist,
  amountUnit,
  onInspectStock,
  onAddWatchlist,
}) => {
  const [tab, setTab] = useState<DailyDataTab>('stocks');
  const [sortBy, setSortBy] = useState<string>('CHANGE_RATE');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<DatasetResult<DailyDataPayload> | null>(null);
  const [loading, setLoading] = useState(false);

  const pageSize = 25;

  const handleSelectTab = (nextTab: DailyDataTab) => {
    setTab(nextTab);
    setPage(1);
    setSortOrder('desc');
    if (nextTab === 'stocks') setSortBy('CHANGE_RATE');
    else if (nextTab === 'capital-flow') setSortBy('NET_INFLOW');
    else if (nextTab === 'etf') setSortBy('amount');
    else setSortBy('');
  };

  const loadTab = useCallback(
    async (force = false) => {
      setLoading(true);
      try {
        const res = await window.finDockApi.getDailyMarketData({
          tab,
          sortBy: sortBy || undefined,
          sortOrder,
          page,
          pageSize,
          forceRefresh: force,
        });
        setResult(res);
      } finally {
        setLoading(false);
      }
    },
    [tab, sortBy, sortOrder, page],
  );

  useEffect(() => {
    void loadTab(false);
  }, [loadTab]);

  const payload = result?.data?.tab === tab ? result.data : null;
  const activeTabMeta = DAILY_TABS.find((t) => t.key === tab) ?? DAILY_TABS[0];

  const pageCodes = useMemo(() => {
    if (!payload) return [];
    if (payload.tab === 'stocks' || payload.tab === 'capital-flow') {
      return payload.page.items.map((x) => x.code);
    }
    return payload.items.map((x) => x.code);
  }, [payload]);

  const contextLabel = `每日数据 · ${activeTabMeta.label}`;

  const totalCount = useMemo(() => {
    if (!payload) return 0;
    if (payload.tab === 'stocks' || payload.tab === 'capital-flow') return payload.page.total;
    return payload.total;
  }, [payload]);

  const totalPages =
    payload && payload.tab !== 'zt-pool' ? Math.max(1, Math.ceil(totalCount / pageSize)) : 1;

  const renderActionButtons = (code: string, name: string) => {
    const inWl = watchlist.includes(code);
    return (
      <div style={{ display: 'inline-flex', gap: 5 }}>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onInspectStock(code, pageCodes, contextLabel)}
        >
          <CandlestickChart size={12} />
          看盘
        </button>
        <button
          type="button"
          className={`btn btn-sm ${inWl ? '' : 'btn-primary'}`}
          disabled={inWl}
          onClick={() => void onAddWatchlist(code, name)}
        >
          {inWl ? <Check size={12} /> : <Plus size={12} />}
          {inWl ? '已自选' : '自选'}
        </button>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Category Bar */}
      <div className="card">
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Database size={15} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: 15, fontWeight: 700 }}>股票每日数据中心</span>
            <span className="badge badge-muted">{activeTabMeta.desc}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {result?.meta.observedAt && result.meta.source !== 'none' && (
              <span className="badge badge-muted tabular">
                {result.meta.source} · {formatClockTime(result.meta.observedAt)}
              </span>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void loadTab(true)}
              disabled={loading}
            >
              <RefreshCw size={12.5} className={loading ? 'spin' : ''} />
              刷新数据
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div className="segmented" style={{ flexWrap: 'wrap' }}>
            {DAILY_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`segmented-btn ${tab === t.key ? 'active' : ''}`}
                onClick={() => handleSelectTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Sub-Tab Sort Controls */}
          {tab === 'stocks' && (
            <div className="segmented">
              {[
                { key: 'CHANGE_RATE', order: 'desc' as const, label: '涨幅榜' },
                { key: 'CHANGE_RATE', order: 'asc' as const, label: '跌幅榜' },
                { key: 'DEAL_AMOUNT', order: 'desc' as const, label: '成交额榜' },
                { key: 'TURNOVERRATE', order: 'desc' as const, label: '换手率榜' },
                { key: 'VOLUME_RATIO', order: 'desc' as const, label: '量比榜' },
              ].map((s) => (
                <button
                  key={`${s.key}-${s.order}`}
                  type="button"
                  className={`segmented-btn ${sortBy === s.key && sortOrder === s.order ? 'active' : ''}`}
                  onClick={() => {
                    setSortBy(s.key);
                    setSortOrder(s.order);
                    setPage(1);
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          {tab === 'capital-flow' && (
            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${sortOrder === 'desc' ? 'active' : ''}`}
                onClick={() => {
                  setSortBy('NET_INFLOW');
                  setSortOrder('desc');
                  setPage(1);
                }}
              >
                主力净流入榜
              </button>
              <button
                type="button"
                className={`segmented-btn ${sortOrder === 'asc' ? 'active' : ''}`}
                onClick={() => {
                  setSortBy('NET_INFLOW');
                  setSortOrder('asc');
                  setPage(1);
                }}
              >
                主力净流出榜
              </button>
            </div>
          )}

          {tab === 'etf' && (
            <div className="segmented">
              {[
                { key: 'amount', order: 'desc' as const, label: '成交额排行' },
                { key: 'changepercent', order: 'desc' as const, label: '涨幅排行' },
                { key: 'changepercent', order: 'asc' as const, label: '跌幅排行' },
              ].map((s) => (
                <button
                  key={`${s.key}-${s.order}`}
                  type="button"
                  className={`segmented-btn ${sortBy === s.key && sortOrder === s.order ? 'active' : ''}`}
                  onClick={() => {
                    setSortBy(s.key);
                    setSortOrder(s.order);
                    setPage(1);
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Data Table Card */}
      <div className="card">
        {loading && !payload ? (
          <div className="empty-state" style={{ padding: '56px 16px' }}>
            <RefreshCw size={18} className="spin" />
            <span>正在加载「{activeTabMeta.label}」每日数据...</span>
          </div>
        ) : !payload ? (
          <div className="empty-state" style={{ padding: '56px 16px' }}>
            <span>{result?.meta.error || '暂无数据，请点击刷新重试'}</span>
          </div>
        ) : (
          <>
            {/* 1. 每日股票 & 2. 主力资金流 */}
            {(payload.tab === 'stocks' || payload.tab === 'capital-flow') && (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="text-center" style={{ width: 42 }}>#</th>
                      <th>股票 / 行业</th>
                      <th className="text-right">最新价</th>
                      <th className="text-right">涨跌幅</th>
                      <th className="text-right">主力净流入</th>
                      <th className="text-right">成交额</th>
                      <th className="text-right">换手率</th>
                      <th className="text-right">量比</th>
                      <th className="text-right">PE(TTM)</th>
                      <th className="text-right">总市值</th>
                      <th className="text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payload.page.items.map((row, idx) => (
                      <tr
                        key={row.code}
                        style={{ cursor: 'pointer' }}
                        onClick={() => onInspectStock(row.code, pageCodes, contextLabel)}
                      >
                        <td className="text-center tabular text-muted">
                          {(page - 1) * pageSize + idx + 1}
                        </td>
                        <td>
                          <div style={{ fontWeight: 650 }}>{row.name}</div>
                          <div className="text-muted" style={{ fontSize: 11 }}>
                            <span className="mono">{row.code}</span> · {row.industry}
                          </div>
                        </td>
                        <td className="text-right tabular" style={{ fontWeight: 700 }}>
                          {formatPrice(row.price)}
                        </td>
                        <td className="text-right">
                          <TrendPill value={row.changePercent} size="sm" />
                        </td>
                        <td
                          className={`text-right tabular ${changeClass(row.netInflow)}`}
                          style={{ fontWeight: 650 }}
                        >
                          {row.netInflow !== null ? formatAmount(row.netInflow, amountUnit, true) : '--'}
                        </td>
                        <td className="text-right tabular text-secondary">
                          {formatAmount(row.amount, amountUnit)}
                        </td>
                        <td className="text-right tabular text-secondary">
                          {row.turnoverRate !== null ? `${row.turnoverRate.toFixed(2)}%` : '--'}
                        </td>
                        <td className="text-right tabular text-secondary">
                          {row.volumeRatio !== null ? row.volumeRatio.toFixed(2) : '--'}
                        </td>
                        <td className="text-right tabular text-secondary">
                          {formatPeRatio(row.peTtm)}
                        </td>
                        <td className="text-right tabular text-secondary">
                          {formatAmount(row.totalMarketCap, amountUnit)}
                        </td>
                        <td
                          className="text-right"
                          onClick={(e) => e.stopPropagation()}
                          style={{ whiteSpace: 'nowrap' }}
                        >
                          {renderActionButtons(row.code, row.name)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 3. 每日涨停复盘池 */}
            {payload.tab === 'zt-pool' && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <span className="badge badge-rise tabular">
                    交易日 {payload.tradeDate} · 共 {payload.total} 只涨停
                  </span>
                  <span className="text-muted" style={{ fontSize: 12 }}>
                    默认按连板天数倒序排列，点击任意涨停股就地悬浮看盘
                  </span>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="text-center" style={{ width: 42 }}>#</th>
                        <th>股票 / 行业</th>
                        <th className="text-right">最新价</th>
                        <th className="text-right">涨跌幅</th>
                        <th className="text-center">连板 / 统计</th>
                        <th className="text-right">首次封板</th>
                        <th className="text-right">封板资金</th>
                        <th className="text-right">成交额</th>
                        <th className="text-right">换手率</th>
                        <th className="text-right">炸板</th>
                        <th className="text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payload.items.map((row, idx) => (
                        <tr
                          key={row.code}
                          style={{ cursor: 'pointer' }}
                          onClick={() => onInspectStock(row.code, pageCodes, contextLabel)}
                        >
                          <td className="text-center tabular text-muted">{idx + 1}</td>
                          <td>
                            <div style={{ fontWeight: 650 }}>{row.name}</div>
                            <div className="text-muted" style={{ fontSize: 11 }}>
                              <span className="mono">{row.code}</span> · {row.industry}
                            </div>
                          </td>
                          <td className="text-right tabular text-rise" style={{ fontWeight: 700 }}>
                            {formatPrice(row.price)}
                          </td>
                          <td className="text-right">
                            <TrendPill value={row.changePercent} size="sm" />
                          </td>
                          <td className="text-center">
                            <span
                              className={`badge ${row.continuousDays >= 2 ? 'badge-rise' : 'badge-muted'}`}
                            >
                              {row.limitStats}
                            </span>
                          </td>
                          <td className="text-right mono text-secondary">{row.firstSealTime}</td>
                          <td className="text-right tabular text-rise" style={{ fontWeight: 600 }}>
                            {formatAmount(row.sealFunds, amountUnit)}
                          </td>
                          <td className="text-right tabular text-secondary">
                            {formatAmount(row.amount, amountUnit)}
                          </td>
                          <td className="text-right tabular text-secondary">
                            {row.turnoverRate.toFixed(2)}%
                          </td>
                          <td className="text-right tabular text-secondary">{row.openTimes}次</td>
                          <td
                          className="text-right"
                          onClick={(e) => e.stopPropagation()}
                          style={{ whiteSpace: 'nowrap' }}
                        >
                          {renderActionButtons(row.code, row.name)}
                        </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* 4. 每日龙虎榜 */}
            {payload.tab === 'lhb' && (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>上榜日期</th>
                      <th>股票</th>
                      <th className="text-right">收盘价</th>
                      <th className="text-right">涨跌幅</th>
                      <th className="text-right">龙虎榜净买额</th>
                      <th className="text-right">买入 / 卖出</th>
                      <th className="text-right">占比</th>
                      <th>上榜原因</th>
                      <th className="text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payload.items.map((row, idx) => (
                      <tr
                        key={`${row.tradeDate}-${row.code}-${idx}`}
                        style={{ cursor: 'pointer' }}
                        onClick={() => onInspectStock(row.code, pageCodes, contextLabel)}
                      >
                        <td className="mono text-secondary">{row.tradeDate}</td>
                        <td>
                          <div style={{ fontWeight: 650 }}>{row.name}</div>
                          <div className="mono text-muted" style={{ fontSize: 11 }}>{row.code}</div>
                        </td>
                        <td className="text-right tabular" style={{ fontWeight: 650 }}>
                          {formatPrice(row.closePrice)}
                        </td>
                        <td className="text-right">
                          <TrendPill value={row.changePercent} size="sm" />
                        </td>
                        <td
                          className={`text-right tabular ${changeClass(row.netBuyAmount)}`}
                          style={{ fontWeight: 700 }}
                        >
                          {formatAmount(row.netBuyAmount, amountUnit, true)}
                        </td>
                        <td className="text-right tabular text-secondary" style={{ fontSize: 12 }}>
                          <span className="text-rise">{formatAmount(row.buyAmount, amountUnit)}</span>
                          {' / '}
                          <span className="text-fall">{formatAmount(row.sellAmount, amountUnit)}</span>
                        </td>
                        <td className="text-right tabular text-secondary">
                          {row.dealAmountRatio !== null ? `${row.dealAmountRatio.toFixed(1)}%` : '--'}
                        </td>
                        <td style={{ maxWidth: 220, fontSize: 12 }} className="text-secondary">
                          <div>{row.reason}</div>
                          {row.seatSummary && (
                            <div className="text-muted" style={{ fontSize: 11 }}>{row.seatSummary}</div>
                          )}
                        </td>
                        <td
                          className="text-right"
                          onClick={(e) => e.stopPropagation()}
                          style={{ whiteSpace: 'nowrap' }}
                        >
                          {renderActionButtons(row.code, row.name)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 5. 每日大宗交易 */}
            {payload.tab === 'block-trade' && (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>交易日期</th>
                      <th>证券</th>
                      <th className="text-right">成交价</th>
                      <th className="text-right">折溢价率</th>
                      <th className="text-right">成交额</th>
                      <th className="text-right">成交量</th>
                      <th>买方 / 卖方营业部</th>
                      <th className="text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payload.items.map((row, idx) => (
                      <tr
                        key={`${row.tradeDate}-${row.code}-${idx}`}
                        style={{ cursor: 'pointer' }}
                        onClick={() => onInspectStock(row.code, pageCodes, contextLabel)}
                      >
                        <td className="mono text-secondary">{row.tradeDate}</td>
                        <td>
                          <div style={{ fontWeight: 650 }}>{row.name}</div>
                          <div className="mono text-muted" style={{ fontSize: 11 }}>{row.code}</div>
                        </td>
                        <td className="text-right tabular" style={{ fontWeight: 650 }}>
                          {formatPrice(row.dealPrice)}
                        </td>
                        <td className={`text-right tabular ${changeClass(row.premiumRatio)}`}>
                          {row.premiumRatio !== null ? formatPercent(row.premiumRatio) : '--'}
                        </td>
                        <td className="text-right tabular" style={{ fontWeight: 650 }}>
                          {formatAmount(row.amount, amountUnit)}
                        </td>
                        <td className="text-right tabular text-secondary">
                          {formatVolume(row.volume, '股')}
                        </td>
                        <td style={{ maxWidth: 260, fontSize: 11.5 }} className="text-secondary">
                          <div>买: {row.buyer}</div>
                          <div className="text-muted">卖: {row.seller}</div>
                        </td>
                        <td
                          className="text-right"
                          onClick={(e) => e.stopPropagation()}
                          style={{ whiteSpace: 'nowrap' }}
                        >
                          {renderActionButtons(row.code, row.name)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 6. 每日分红配送 */}
            {payload.tab === 'dividend' && (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>股票</th>
                      <th>分红配送方案</th>
                      <th className="text-right">每股派息(元)</th>
                      <th>方案进度</th>
                      <th className="text-right">预案公告日</th>
                      <th className="text-right">股权登记日</th>
                      <th className="text-right">除权除息日</th>
                      <th className="text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payload.items.map((row, idx) => (
                      <tr
                        key={`${row.code}-${row.noticeDate}-${idx}`}
                        style={{ cursor: 'pointer' }}
                        onClick={() => onInspectStock(row.code, pageCodes, contextLabel)}
                      >
                        <td>
                          <div style={{ fontWeight: 650 }}>{row.name}</div>
                          <div className="mono text-muted" style={{ fontSize: 11 }}>{row.code}</div>
                        </td>
                        <td style={{ fontWeight: 600 }}>{row.planProfile}</td>
                        <td className="text-right tabular text-rise" style={{ fontWeight: 650 }}>
                          {row.pretaxBonusRmb !== null ? row.pretaxBonusRmb.toFixed(3) : '--'}
                        </td>
                        <td>
                          <span className="badge badge-muted">{row.progress}</span>
                        </td>
                        <td className="text-right mono text-secondary">{row.noticeDate}</td>
                        <td className="text-right mono text-secondary">{row.recordDate}</td>
                        <td className="text-right mono text-secondary">{row.exDividendDate}</td>
                        <td
                          className="text-right"
                          onClick={(e) => e.stopPropagation()}
                          style={{ whiteSpace: 'nowrap' }}
                        >
                          {renderActionButtons(row.code, row.name)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* 7. 每日 ETF 数据 */}
            {payload.tab === 'etf' && (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="text-center" style={{ width: 42 }}>#</th>
                      <th>ETF 名称 / 代码</th>
                      <th className="text-right">最新价</th>
                      <th className="text-right">涨跌幅</th>
                      <th className="text-right">成交额</th>
                      <th className="text-right">成交量</th>
                      <th className="text-right">今开 / 昨收</th>
                      <th className="text-right">更新时间</th>
                      <th className="text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payload.items.map((row, idx) => (
                      <tr
                        key={row.code}
                        style={{ cursor: 'pointer' }}
                        onClick={() => onInspectStock(row.code, pageCodes, contextLabel)}
                      >
                        <td className="text-center tabular text-muted">
                          {(page - 1) * pageSize + idx + 1}
                        </td>
                        <td>
                          <div style={{ fontWeight: 650 }}>{row.name}</div>
                          <div className="mono text-muted" style={{ fontSize: 11 }}>{row.code}</div>
                        </td>
                        <td className="text-right tabular" style={{ fontWeight: 700 }}>
                          {formatPrice(row.price, 3)}
                        </td>
                        <td className="text-right">
                          <TrendPill value={row.changePercent} size="sm" />
                        </td>
                        <td className="text-right tabular" style={{ fontWeight: 650 }}>
                          {formatAmount(row.amount, amountUnit)}
                        </td>
                        <td className="text-right tabular text-secondary">
                          {formatVolume(row.volume, '股')}
                        </td>
                        <td className="text-right tabular text-secondary">
                          {formatPrice(row.open, 3)} / {formatPrice(row.previousClose, 3)}
                        </td>
                        <td className="text-right mono text-muted">{row.tickTime}</td>
                        <td
                          className="text-right"
                          onClick={(e) => e.stopPropagation()}
                          style={{ whiteSpace: 'nowrap' }}
                        >
                          {renderActionButtons(row.code, row.name)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Footer */}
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
              <span className="text-muted tabular" style={{ fontSize: 11.5 }}>
                {payload.tab === 'zt-pool'
                  ? `当日涨停池共 ${payload.total} 只 · 每日数据栏目结构参考开源项目 myhhub/stock`
                  : `第 ${page} / ${totalPages} 页 · 每日数据栏目结构参考开源项目 myhhub/stock`}
              </span>

              {payload.tab !== 'zt-pool' && totalPages > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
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
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
