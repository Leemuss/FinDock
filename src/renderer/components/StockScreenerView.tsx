import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CandlestickChart,
  Check,
  ChevronLeft,
  ChevronRight,
  Filter,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AmountUnit,
  DatasetResult,
  ScreenerIndexScope,
  ScreenerMarketBoard,
  ScreenerSortField,
  StockScreenerCriteria,
  StockScreenerPage,
} from '../../shared/types';
import {
  changeClass,
  formatAmount,
  formatClockTime,
  formatPeRatio,
  formatPrice,
} from '../utils/format';
import { TrendPill } from './QuoteVisuals';

interface StockScreenerViewProps {
  watchlist: string[];
  amountUnit: AmountUnit;
  onInspectStock: (code: string, siblingCodes?: string[], contextLabel?: string) => void;
  onAddWatchlist: (code: string, name?: string) => Promise<void>;
}

interface ScreenerPreset {
  id: string;
  label: string;
  desc: string;
  criteria: StockScreenerCriteria;
}

const PRESETS: ReadonlyArray<ScreenerPreset> = [
  {
    id: 'main-inflow',
    label: '主力抢筹',
    desc: '主力净流入 ≥ 3000万 · 当日收红',
    criteria: { netInflowMinWan: 3000, changeMin: 0, sortBy: 'NET_INFLOW', sortOrder: 'desc' },
  },
  {
    id: 'volume-breakout',
    label: '放量强势',
    desc: '涨幅 ≥ 3% · 量比 ≥ 1.8 · 换手 ≥ 3% · 主力净流入',
    criteria: {
      changeMin: 3,
      volumeRatioMin: 1.8,
      turnoverMin: 3,
      netInflowMinWan: 1,
      sortBy: 'CHANGE_RATE',
      sortOrder: 'desc',
    },
  },
  {
    id: 'high-dividend',
    label: '高股息红利',
    desc: '股息率 ≥ 3% · PE 0~20 · ROE ≥ 10%',
    criteria: {
      dividendMin: 3,
      peMin: 0.01,
      peMax: 20,
      roeMin: 10,
      sortBy: 'ZXGXL',
      sortOrder: 'desc',
    },
  },
  {
    id: 'high-growth',
    label: '高成长白马',
    desc: '净利润增速 ≥ 20% · 营收增速 ≥ 15% · ROE ≥ 10%',
    criteria: {
      profitGrowthMin: 20,
      revenueGrowthMin: 15,
      roeMin: 10,
      sortBy: 'NETPROFIT_YOY_RATIO',
      sortOrder: 'desc',
    },
  },
  {
    id: 'low-valuation',
    label: '低估蓝筹',
    desc: 'PE 0~15 · PB ≤ 1.5 · 总市值 ≥ 100亿',
    criteria: {
      peMin: 0.01,
      peMax: 15,
      pbMin: 0.01,
      pbMax: 1.5,
      marketCapMinYi: 100,
      sortBy: 'TOTAL_MARKET_CAP',
      sortOrder: 'desc',
    },
  },
  {
    id: 'hs300-flow',
    label: '沪深300主力',
    desc: '沪深300成分 · 主力资金净流入',
    criteria: {
      indexScope: 'hs300',
      netInflowMinWan: 1,
      sortBy: 'NET_INFLOW',
      sortOrder: 'desc',
    },
  },
  {
    id: 'kcb-cyb',
    label: '科创/创业活跃',
    desc: '创业板 · 量比 ≥ 1.5 · 主力净流入',
    criteria: {
      market: 'cyb',
      volumeRatioMin: 1.5,
      netInflowMinWan: 1,
      sortBy: 'DEAL_AMOUNT',
      sortOrder: 'desc',
    },
  },
  {
    id: 'active-turnover',
    label: '全市场成交榜',
    desc: '全市场按日成交额由高到低',
    criteria: { sortBy: 'DEAL_AMOUNT', sortOrder: 'desc' },
  },
];

const HOT_INDUSTRIES = ['半导体', '通信设备', '银行', '汽车', '电力', '消费电子', '医药生物', '光伏设备'];
const HOT_CONCEPTS = ['人工智能', '机器人概念', '芯片概念', '华为概念', '新能源车', '低空经济', '储能概念', '算力概念'];

const SORT_OPTIONS: ReadonlyArray<{ key: ScreenerSortField; label: string }> = [
  { key: 'NET_INFLOW', label: '主力净流入' },
  { key: 'CHANGE_RATE', label: '涨跌幅' },
  { key: 'DEAL_AMOUNT', label: '成交额' },
  { key: 'TURNOVERRATE', label: '换手率' },
  { key: 'VOLUME_RATIO', label: '量比' },
  { key: 'ZXGXL', label: '股息率' },
  { key: 'ROE_WEIGHT', label: 'ROE' },
  { key: 'NETPROFIT_YOY_RATIO', label: '净利增速' },
  { key: 'PE9', label: '市盈率' },
  { key: 'TOTAL_MARKET_CAP', label: '总市值' },
];

function parseOptionalNumber(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function numToInput(n: number | null | undefined): string {
  return n !== null && n !== undefined && Number.isFinite(n) ? String(n) : '';
}

export const StockScreenerView: React.FC<StockScreenerViewProps> = ({
  watchlist,
  amountUnit,
  onInspectStock,
  onAddWatchlist,
}) => {
  const [activePreset, setActivePreset] = useState<string>('main-inflow');
  const [showFilters, setShowFilters] = useState(true);
  const [draft, setDraft] = useState<StockScreenerCriteria>({
    ...PRESETS[0].criteria,
    market: 'all',
    indexScope: 'all',
    page: 1,
    pageSize: 20,
  });
  const [applied, setApplied] = useState<StockScreenerCriteria>({
    ...PRESETS[0].criteria,
    market: 'all',
    indexScope: 'all',
    page: 1,
    pageSize: 20,
  });
  const [result, setResult] = useState<DatasetResult<StockScreenerPage> | null>(null);
  const [loading, setLoading] = useState(false);

  const runQuery = useCallback(async (criteria: StockScreenerCriteria, force = false) => {
    setLoading(true);
    try {
      const res = await window.finDockApi.screenStocks(criteria, force);
      setResult(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runQuery(applied, false);
  }, [applied, runQuery]);

  const applyPreset = (preset: ScreenerPreset) => {
    setActivePreset(preset.id);
    const next: StockScreenerCriteria = {
      market: 'all',
      indexScope: 'all',
      industry: '',
      concept: '',
      ...preset.criteria,
      page: 1,
      pageSize: applied.pageSize ?? 20,
    };
    setDraft(next);
    setApplied(next);
  };

  const handleSubmitFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setActivePreset('custom');
    setApplied({ ...draft, page: 1 });
  };

  const handleReset = () => {
    applyPreset(PRESETS[0]);
  };

  const handleSortChange = (field: ScreenerSortField) => {
    const nextOrder: 'desc' | 'asc' =
      applied.sortBy === field ? (applied.sortOrder === 'desc' ? 'asc' : 'desc') : 'desc';
    const next: StockScreenerCriteria = { ...applied, sortBy: field, sortOrder: nextOrder, page: 1 };
    setDraft((prev) => ({ ...prev, sortBy: field, sortOrder: nextOrder }));
    setApplied(next);
  };

  const pageData = result?.data;
  const items = pageData?.items ?? [];
  const total = pageData?.total ?? 0;
  const currentPage = pageData?.page ?? applied.page ?? 1;
  const totalPages = pageData?.totalPages ?? 1;
  const pageSize = applied.pageSize ?? 20;
  const pageCodes = useMemo(() => items.map((x) => x.code), [items]);
  const presetMeta = PRESETS.find((p) => p.id === activePreset);
  const contextLabel = `综合选股 · ${presetMeta ? presetMeta.label : '自定义组合'} · 第 ${currentPage} 页`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Built-in Objective Strategy Presets */}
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
            <Filter size={15} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: 15, fontWeight: 700 }}>综合选股策略预设</span>
            <span className="badge badge-muted">客观因子实时服务端筛选</span>
            {pageData?.tradeDate && (
              <span className="badge badge-muted tabular">数据日期 {pageData.tradeDate}</span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowFilters((s) => !s)}
            >
              <SlidersHorizontal size={12.5} />
              {showFilters ? '收起条件面板' : '展开自由条件'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void runQuery(applied, true)}
              disabled={loading}
            >
              <RefreshCw size={12.5} className={loading ? 'spin' : ''} />
              刷新结果
            </button>
          </div>
        </div>

        <div className="screener-presets">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`screener-preset-chip ${activePreset === preset.id ? 'active' : ''}`}
              onClick={() => applyPreset(preset)}
              title={preset.desc}
            >
              <span style={{ fontWeight: 650 }}>{preset.label}</span>
              <span className="screener-preset-desc">{preset.desc}</span>
            </button>
          ))}
        </div>

        {/* Custom Multi-Dimensional Filter Panel */}
        {showFilters && (
          <form onSubmit={handleSubmitFilters} className="screener-filter-form">
            <div className="screener-filter-grid">
              <div className="screener-field">
                <label>市场板块</label>
                <select
                  className="input input-sm"
                  value={draft.market ?? 'all'}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, market: e.target.value as ScreenerMarketBoard }))
                  }
                >
                  <option value="all">全部 A 股</option>
                  <option value="sh-main">上交所主板</option>
                  <option value="sz-main">深交所主板</option>
                  <option value="cyb">深交所创业板</option>
                  <option value="kcb">上交所科创板</option>
                </select>
              </div>

              <div className="screener-field">
                <label>指数成分</label>
                <select
                  className="input input-sm"
                  value={draft.indexScope ?? 'all'}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, indexScope: e.target.value as ScreenerIndexScope }))
                  }
                >
                  <option value="all">不限成分</option>
                  <option value="hs300">沪深 300</option>
                  <option value="sz50">上证 50</option>
                  <option value="zz500">中证 500</option>
                  <option value="zz1000">中证 1000</option>
                  <option value="cy50">创业板 50</option>
                </select>
              </div>

              <div className="screener-field">
                <label>所属行业</label>
                <input
                  className="input input-sm"
                  placeholder="如 半导体 / 银行"
                  value={draft.industry ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, industry: e.target.value }))}
                />
              </div>

              <div className="screener-field">
                <label>热门概念</label>
                <input
                  className="input input-sm"
                  placeholder="如 人工智能 / 机器人概念"
                  value={draft.concept ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, concept: e.target.value }))}
                />
              </div>

              <div className="screener-field">
                <label>涨跌幅 (%)</label>
                <div className="screener-range">
                  <input
                    className="input input-sm tabular"
                    placeholder="最小"
                    value={numToInput(draft.changeMin)}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, changeMin: parseOptionalNumber(e.target.value) }))
                    }
                  />
                  <span>~</span>
                  <input
                    className="input input-sm tabular"
                    placeholder="最大"
                    value={numToInput(draft.changeMax)}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, changeMax: parseOptionalNumber(e.target.value) }))
                    }
                  />
                </div>
              </div>

              <div className="screener-field">
                <label>换手率 (%)</label>
                <div className="screener-range">
                  <input
                    className="input input-sm tabular"
                    placeholder="最小"
                    value={numToInput(draft.turnoverMin)}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, turnoverMin: parseOptionalNumber(e.target.value) }))
                    }
                  />
                  <span>~</span>
                  <input
                    className="input input-sm tabular"
                    placeholder="最大"
                    value={numToInput(draft.turnoverMax)}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, turnoverMax: parseOptionalNumber(e.target.value) }))
                    }
                  />
                </div>
              </div>

              <div className="screener-field">
                <label>市盈率 PE(TTM)</label>
                <div className="screener-range">
                  <input
                    className="input input-sm tabular"
                    placeholder="最小"
                    value={numToInput(draft.peMin)}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, peMin: parseOptionalNumber(e.target.value) }))
                    }
                  />
                  <span>~</span>
                  <input
                    className="input input-sm tabular"
                    placeholder="最大"
                    value={numToInput(draft.peMax)}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, peMax: parseOptionalNumber(e.target.value) }))
                    }
                  />
                </div>
              </div>

              <div className="screener-field">
                <label>市净率 PB</label>
                <div className="screener-range">
                  <input
                    className="input input-sm tabular"
                    placeholder="最小"
                    value={numToInput(draft.pbMin)}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, pbMin: parseOptionalNumber(e.target.value) }))
                    }
                  />
                  <span>~</span>
                  <input
                    className="input input-sm tabular"
                    placeholder="最大"
                    value={numToInput(draft.pbMax)}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, pbMax: parseOptionalNumber(e.target.value) }))
                    }
                  />
                </div>
              </div>

              <div className="screener-field">
                <label>总市值 (亿元)</label>
                <div className="screener-range">
                  <input
                    className="input input-sm tabular"
                    placeholder="最小"
                    value={numToInput(draft.marketCapMinYi)}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        marketCapMinYi: parseOptionalNumber(e.target.value),
                      }))
                    }
                  />
                  <span>~</span>
                  <input
                    className="input input-sm tabular"
                    placeholder="最大"
                    value={numToInput(draft.marketCapMaxYi)}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        marketCapMaxYi: parseOptionalNumber(e.target.value),
                      }))
                    }
                  />
                </div>
              </div>

              <div className="screener-field">
                <label>量比 ≥ / 股息率 ≥ (%)</label>
                <div className="screener-range">
                  <input
                    className="input input-sm tabular"
                    placeholder="量比"
                    value={numToInput(draft.volumeRatioMin)}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        volumeRatioMin: parseOptionalNumber(e.target.value),
                      }))
                    }
                  />
                  <span>/</span>
                  <input
                    className="input input-sm tabular"
                    placeholder="股息%"
                    value={numToInput(draft.dividendMin)}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, dividendMin: parseOptionalNumber(e.target.value) }))
                    }
                  />
                </div>
              </div>

              <div className="screener-field">
                <label>ROE ≥ (%) / 净利增速 ≥ (%)</label>
                <div className="screener-range">
                  <input
                    className="input input-sm tabular"
                    placeholder="ROE%"
                    value={numToInput(draft.roeMin)}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, roeMin: parseOptionalNumber(e.target.value) }))
                    }
                  />
                  <span>/</span>
                  <input
                    className="input input-sm tabular"
                    placeholder="增速%"
                    value={numToInput(draft.profitGrowthMin)}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        profitGrowthMin: parseOptionalNumber(e.target.value),
                      }))
                    }
                  />
                </div>
              </div>

              <div className="screener-field">
                <label>主力净流入 ≥ (万元)</label>
                <input
                  className="input input-sm tabular"
                  placeholder="如 3000"
                  value={numToInput(draft.netInflowMinWan)}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      netInflowMinWan: parseOptionalNumber(e.target.value),
                    }))
                  }
                />
              </div>
            </div>

            {/* Quick Tag Pickers + Action Row */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                marginTop: 10,
                paddingTop: 10,
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                <span className="text-muted" style={{ fontSize: 11.5 }}>
                  快捷行业:
                </span>
                {HOT_INDUSTRIES.map((ind) => (
                  <button
                    key={ind}
                    type="button"
                    className={`market-chart-mini-pill ${draft.industry === ind ? 'active' : ''}`}
                    onClick={() =>
                      setDraft((p) => ({ ...p, industry: p.industry === ind ? '' : ind }))
                    }
                  >
                    {ind}
                  </button>
                ))}
                <span className="text-muted" style={{ fontSize: 11.5, marginLeft: 6 }}>
                  快捷概念:
                </span>
                {HOT_CONCEPTS.slice(0, 5).map((cpt) => (
                  <button
                    key={cpt}
                    type="button"
                    className={`market-chart-mini-pill ${draft.concept === cpt ? 'active' : ''}`}
                    onClick={() =>
                      setDraft((p) => ({ ...p, concept: p.concept === cpt ? '' : cpt }))
                    }
                  >
                    {cpt}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={handleReset}>
                  <RotateCcw size={12} />
                  重置
                </button>
                <button type="submit" className="btn btn-sm btn-primary" disabled={loading}>
                  <Filter size={12} />
                  执行选股
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Results Table Card */}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700, fontSize: 14.5 }}>
              筛选结果（共 <span className="tabular">{total}</span> 只）
            </span>
            {result?.meta.observedAt && result.meta.source !== 'none' && (
              <span className="badge badge-muted tabular">
                {formatClockTime(result.meta.observedAt)}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="segmented" style={{ flexWrap: 'wrap' }}>
              {SORT_OPTIONS.map((opt) => {
                const isAct = applied.sortBy === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    className={`segmented-btn ${isAct ? 'active' : ''}`}
                    onClick={() => handleSortChange(opt.key)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}
                  >
                    <span>{opt.label}</span>
                    {isAct &&
                      (applied.sortOrder === 'asc' ? (
                        <ArrowUp size={11} />
                      ) : (
                        <ArrowDown size={11} />
                      ))}
                  </button>
                );
              })}
            </div>

            <div className="segmented">
              {[20, 30, 50].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={`segmented-btn ${pageSize === sz ? 'active' : ''}`}
                  onClick={() => setApplied((p) => ({ ...p, pageSize: sz, page: 1 }))}
                >
                  {sz}条
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="empty-state" style={{ padding: '48px 16px' }}>
            <RefreshCw size={18} className="spin" />
            <span>正在按多维因子条件筛选全市场标的...</span>
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state" style={{ padding: '48px 16px' }}>
            <span>
              {result?.meta.error || '当前组合条件无匹配股票，请适当放宽筛选区间后重试'}
            </span>
          </div>
        ) : (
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
                  <th className="text-right">换手 / 量比</th>
                  <th className="text-right">PE(TTM)</th>
                  <th className="text-right">股息率</th>
                  <th className="text-right">ROE / 净利增速</th>
                  <th className="text-right">总市值</th>
                  <th className="text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((stock, idx) => {
                  const rank = (currentPage - 1) * pageSize + idx + 1;
                  const inWl = watchlist.includes(stock.code);
                  return (
                    <tr
                      key={stock.code}
                      style={{ cursor: 'pointer' }}
                      onClick={() => onInspectStock(stock.code, pageCodes, contextLabel)}
                      title="点击以 Quick Look 悬浮窗查看分时成交、主力资金流与 14 周期 K 线"
                    >
                      <td className="text-center tabular text-muted">{rank}</td>
                      <td>
                        <div style={{ fontWeight: 650 }}>{stock.name}</div>
                        <div className="text-muted" style={{ fontSize: 11 }}>
                          <span className="mono">{stock.code}</span> · {stock.industry}
                        </div>
                      </td>
                      <td className="text-right tabular" style={{ fontWeight: 700 }}>
                        {formatPrice(stock.price)}
                      </td>
                      <td className="text-right">
                        <TrendPill value={stock.changePercent} size="sm" />
                      </td>
                      <td className={`text-right tabular ${changeClass(stock.netInflow)}`} style={{ fontWeight: 600 }}>
                        {stock.netInflow !== null ? formatAmount(stock.netInflow, amountUnit, true) : '--'}
                      </td>
                      <td className="text-right tabular text-secondary">
                        {formatAmount(stock.amount, amountUnit)}
                      </td>
                      <td className="text-right tabular text-secondary">
                        {stock.turnoverRate !== null ? `${stock.turnoverRate.toFixed(2)}%` : '--'} /{' '}
                        {stock.volumeRatio !== null ? stock.volumeRatio.toFixed(2) : '--'}
                      </td>
                      <td className="text-right tabular text-secondary">
                        {formatPeRatio(stock.peTtm)}
                      </td>
                      <td className="text-right tabular text-secondary">
                        {stock.dividendYield !== null && stock.dividendYield > 0
                          ? `${stock.dividendYield.toFixed(2)}%`
                          : '--'}
                      </td>
                      <td className="text-right tabular text-secondary">
                        {stock.roe !== null ? `${stock.roe.toFixed(1)}%` : '--'} /{' '}
                        <span className={changeClass(stock.profitGrowth)}>
                          {stock.profitGrowth !== null
                            ? `${stock.profitGrowth > 0 ? '+' : ''}${stock.profitGrowth.toFixed(1)}%`
                            : '--'}
                        </span>
                      </td>
                      <td className="text-right tabular text-secondary">
                        {formatAmount(stock.totalMarketCap, amountUnit)}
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
                            onClick={() => onInspectStock(stock.code, pageCodes, contextLabel)}
                          >
                            <CandlestickChart size={12} />
                            看盘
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

        {/* Pagination + Attribution Footnote */}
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
            第 {currentPage} / {totalPages} 页 · 共 {total} 只 · 选股筛选结构参考开源项目 myhhub/stock，仅供客观条件检索，不构成投资建议
          </span>

          {totalPages > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={currentPage <= 1 || loading}
                onClick={() => setApplied((p) => ({ ...p, page: Math.max(1, currentPage - 1) }))}
              >
                <ChevronLeft size={13} />
                上一页
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={currentPage >= totalPages || loading}
                onClick={() =>
                  setApplied((p) => ({ ...p, page: Math.min(totalPages, currentPage + 1) }))
                }
              >
                下一页
                <ChevronRight size={13} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
