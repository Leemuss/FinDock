import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Plus, RefreshCw, Search, Trash2, Wallet, X } from 'lucide-react';
import {
  AmountUnit,
  HoldingRecord,
  PrivacySettings,
  StockQuote,
  StockSuggestion,
} from '../../shared/types';
import {
  displayAssetCode,
  getAssetMarketMeta,
  isMutualFundId,
} from '../../shared/domain/assetIdentifier';
import { changeClass, formatAmount, formatNav, formatPercent, formatPrice } from '../utils/format';

interface HoldingsViewProps {
  holdings: HoldingRecord[];
  quotes: Record<string, StockQuote>;
  privacy: PrivacySettings;
  amountUnit: AmountUnit;
  onSaveHoldings: (next: HoldingRecord[]) => Promise<void>;
  onUpdatePrivacy: (patch: Partial<PrivacySettings>) => Promise<void>;
  onRefreshQuotes: () => Promise<void>;
  onInspectAsset: (identifier: string) => void;
  onToast: (type: 'success' | 'danger' | 'info', text: string) => void;
}

export const HoldingsView: React.FC<HoldingsViewProps> = ({
  holdings,
  quotes,
  privacy,
  amountUnit,
  onSaveHoldings,
  onUpdatePrivacy,
  onRefreshQuotes,
  onInspectAsset,
  onToast,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<StockSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedSuggestion, setSelectedSuggestion] = useState<StockSuggestion | null>(null);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const [sharesInput, setSharesInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const onDocDown = (e: PointerEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDocDown);
    return () => document.removeEventListener('pointerdown', onDocDown);
  }, []);

  useEffect(() => {
    const q = searchInput.trim();
    if (!q || selectedSuggestion?.name === q) {
      setSuggestions([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await window.finDockApi.searchAssets(q).catch(() => []);
        if (!cancelled) setSuggestions(res);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 240);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchInput, selectedSuggestion]);

  const handleAddHolding = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = selectedSuggestion?.identifier ?? searchInput.trim();
    const qty = Number(sharesInput || 0);
    const amt = Number(amountInput || 0);
    if (!code || (!Number.isFinite(qty) && !Number.isFinite(amt)) || (qty <= 0 && amt <= 0)) {
      onToast('danger', '请选择标的并输入有效的持有份额或持有金额');
      return;
    }
    const next = holdings.filter((h) => h.code !== code);
    next.push({
      code,
      quantity: Math.max(0, Number.isFinite(qty) ? qty : 0),
      holdingAmount: Math.max(0, Number.isFinite(amt) ? amt : 0),
    });
    await onSaveHoldings(next);
    setSearchInput('');
    setSelectedSuggestion(null);
    setSharesInput('');
    setAmountInput('');
    await onRefreshQuotes();
    onToast('success', `已保存持仓记录：${selectedSuggestion?.name ?? code}`);
  };

  const handleDelete = async (code: string) => {
    await onSaveHoldings(holdings.filter((h) => h.code !== code));
    onToast('info', `已移除持仓 ${displayAssetCode(code)}`);
  };

  const rows = useMemo(() => {
    return holdings.map((h) => {
      const q = quotes[h.code];
      const isFund = isMutualFundId(h.code);
      const liveValue =
        q && q.price > 0 && h.quantity > 0 ? h.quantity * q.price : h.holdingAmount;
      const pct = q?.changePercent ?? 0;
      const dayPnl =
        q && q.price > 0
          ? h.quantity > 0
            ? h.quantity * q.change
            : (liveValue * pct) / (100 + pct)
          : 0;
      const meta = getAssetMarketMeta(h.code);
      return { holding: h, quote: q, isFund, meta, liveValue, pct, dayPnl };
    });
  }, [holdings, quotes]);

  const hasMultiCurrency = useMemo(() => {
    const currencies = new Set(rows.map((r) => r.meta.currency || 'CNY'));
    return currencies.size > 1;
  }, [rows]);

  const totalValue = rows.reduce((sum, r) => sum + r.liveValue, 0);
  const totalDayPnl = rows.reduce((sum, r) => sum + r.dayPnl, 0);
  const totalDayPct =
    totalValue - totalDayPnl > 0 ? (totalDayPnl / (totalValue - totalDayPnl)) * 100 : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Total Summary + Granular Privacy Toggles */}
      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap' }}>
          <div className="card-title">
            <Wallet size={15} />
            <span>持有资产统计</span>
            <span className="badge badge-muted">{holdings.length} 项</span>
            {hasMultiCurrency && (
              <span className="badge badge-warning">含多币种持仓 · 明细按原币种计价</span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                { key: 'hideShares', label: '份额' },
                { key: 'hideAmount', label: '金额' },
                { key: 'hidePnl', label: '涨跌额' },
                { key: 'hideTotal', label: '合计' },
              ] as const
            ).map((item) => {
              const hidden = privacy[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`btn btn-sm ${hidden ? 'btn-primary' : ''}`}
                  onClick={() => void onUpdatePrivacy({ [item.key]: !hidden })}
                  title={`切换隐藏/显示${item.label}`}
                >
                  {hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                setRefreshing(true);
                try {
                  await onRefreshQuotes();
                } finally {
                  setRefreshing(false);
                }
              }}
              disabled={refreshing}
            >
              <RefreshCw size={12.5} className={refreshing ? 'spin' : ''} />
              刷新
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 36, flexWrap: 'wrap' }}>
          <div className="metric-cell">
            <span className="metric-label">估算持有总市值</span>
            <span className="tabular" style={{ fontSize: 24, fontWeight: 700 }}>
              {privacy.hideTotal ? '****' : formatAmount(totalValue, amountUnit)}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">当日估算总涨跌额</span>
            <span className={`tabular ${changeClass(totalDayPnl)}`} style={{ fontSize: 24, fontWeight: 700 }}>
              {privacy.hideTotal || privacy.hidePnl
                ? '****'
                : formatAmount(totalDayPnl, amountUnit, true)}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">当日综合涨跌幅</span>
            <span className={`tabular ${changeClass(totalDayPct)}`} style={{ fontSize: 24, fontWeight: 700 }}>
              {formatPercent(totalDayPct)}
            </span>
          </div>
        </div>
      </div>

      {/* Add / Update Holding Form */}
      <form
        className="card-tight"
        onSubmit={(e) => void handleAddHolding(e)}
        style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
      >
        <div className="search-box-wrap" ref={searchWrapRef} style={{ flex: 2, minWidth: 200 }}>
          <Search
            size={13.5}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            className="input input-sm"
            style={{ paddingLeft: 29, paddingRight: searchInput ? 28 : 8 }}
            placeholder="搜索代码或名称（A 股 / 美股 / 港股 / ETF / 场外基金）"
            value={searchInput}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setSelectedSuggestion(null);
              setDropdownOpen(true);
            }}
          />
          {searchInput && (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => {
                setSearchInput('');
                setSelectedSuggestion(null);
                setSuggestions([]);
                setDropdownOpen(false);
              }}
              style={{
                position: 'absolute',
                right: 6,
                top: '50%',
                transform: 'translateY(-50%)',
                border: 'none',
                background: 'transparent',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'inline-flex',
                padding: 3,
              }}
            >
              <X size={13} />
            </button>
          )}
          {dropdownOpen && searchInput.trim().length > 0 && selectedSuggestion?.name !== searchInput.trim() && (
            <div className="search-dropdown">
              {searching && suggestions.length === 0 ? (
                <div className="text-muted" style={{ padding: '10px 12px', fontSize: 12 }}>
                  正在检索标的...
                </div>
              ) : suggestions.length === 0 ? (
                <div className="text-muted" style={{ padding: '10px 12px', fontSize: 12 }}>
                  未找到匹配标的
                </div>
              ) : (
                suggestions.map((s) => (
                  <button
                    key={s.identifier}
                    type="button"
                    className="search-option"
                    onClick={() => {
                      setSelectedSuggestion(s);
                      setSearchInput(s.name);
                      setSuggestions([]);
                      setDropdownOpen(false);
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: 600 }}>{s.name}</span>{' '}
                      <span className="mono text-muted">{s.code}</span>
                    </div>
                    <span className="badge badge-muted">{s.marketName}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <input
          className="input input-sm tabular"
          style={{ width: 130 }}
          type="number"
          step="any"
          min="0"
          placeholder="持有股数 / 份额"
          value={sharesInput}
          onChange={(e) => setSharesInput(e.target.value)}
        />
        <input
          className="input input-sm tabular"
          style={{ width: 140 }}
          type="number"
          step="any"
          min="0"
          placeholder="参考金额 (元, 可选)"
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
        />
        <button type="submit" className="btn btn-sm btn-primary">
          <Plus size={13} />
          添加 / 更新持仓
        </button>
      </form>

      {/* Holdings Table */}
      <div className="card">
        {rows.length === 0 ? (
          <div className="empty-state">
            <Wallet size={24} />
            <span>暂无持仓记录。可在上方添加，或前往「设置」导入历史备份 / 本地数据目录。</span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>资产名称（点击查看详情）</th>
                  <th className="text-right">最新价 / 净值</th>
                  <th className="text-right">当日涨跌幅</th>
                  <th className="text-right">持有份额</th>
                  <th className="text-right">估算市值</th>
                  <th className="text-right">当日涨跌额</th>
                  <th className="text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ holding, quote, isFund, meta, liveValue, pct, dayPnl }) => {
                  const currPrefix = meta.isGlobal && meta.currencySymbol ? meta.currencySymbol : '';
                  return (
                  <tr key={holding.code}>
                    <td>
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          padding: 0,
                        }}
                        onClick={() => onInspectAsset(holding.code)}
                        title={isFund ? '打开独立基金详情页' : '打开自选股行情与 K 线详情'}
                      >
                        <div style={{ fontWeight: 650, color: 'var(--accent)' }}>
                          {quote?.name || displayAssetCode(holding.code)}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                          <span className="mono text-muted" style={{ fontSize: 11 }}>
                            {displayAssetCode(holding.code)}
                          </span>
                          {meta.isGlobal && (
                            <span className="badge badge-accent">
                              {meta.label} · {meta.currency}
                            </span>
                          )}
                          {quote?.valueKind === 'fund-estimate' && (
                            <span className="badge badge-warning">盘中估算</span>
                          )}
                          {quote?.valueKind === 'fund-confirmed-nav' && (
                            <span className="badge badge-muted">确认 {quote.valueDate}</span>
                          )}
                        </div>
                      </button>
                    </td>
                    <td className="text-right tabular" style={{ fontWeight: 600 }}>
                      {quote
                        ? isFund
                          ? formatNav(quote.price)
                          : `${currPrefix}${formatPrice(quote.price)}`
                        : '--'}
                    </td>
                    <td className={`text-right tabular ${changeClass(pct)}`} style={{ fontWeight: 650 }}>
                      {quote ? formatPercent(pct) : '--'}
                    </td>
                    <td className="text-right tabular">
                      {privacy.hideShares
                        ? '****'
                        : holding.quantity > 0
                          ? holding.quantity.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
                          : '--'}
                    </td>
                    <td className="text-right tabular" style={{ fontWeight: 600 }}>
                      {privacy.hideAmount ? '****' : `${currPrefix}${formatAmount(liveValue, amountUnit)}`}
                    </td>
                    <td className={`text-right tabular ${changeClass(dayPnl)}`} style={{ fontWeight: 650 }}>
                      {privacy.hidePnl ? '****' : `${currPrefix}${formatAmount(dayPnl, amountUnit, true)}`}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="icon-btn text-rise"
                        title="删除持仓"
                        onClick={() => void handleDelete(holding.code)}
                      >
                        <Trash2 size={13.5} />
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
