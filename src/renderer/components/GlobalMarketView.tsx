import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickChart,
  Check,
  Globe,
  Plus,
  RefreshCw,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  AmountUnit,
  GlobalHotMarket,
  GlobalMarketBundle,
  GlobalRegion,
  MarketIndex,
  StockQuote,
  StockSuggestion,
} from '../../shared/types';
import {
  displayAssetCode,
  getAssetMarketMeta,
  GLOBAL_INDEX_CATALOG,
  isIndexId,
  tryGetIndexSecId,
} from '../../shared/domain/assetIdentifier';
import {
  changeClass,
  formatAmount,
  formatClockTime,
  formatPrice,
  formatSigned,
} from '../utils/format';
import { TrendPill } from './QuoteVisuals';

interface GlobalMarketViewProps {
  bundle: GlobalMarketBundle | null;
  loading: boolean;
  watchlist: string[];
  amountUnit: AmountUnit;
  onRefresh: () => void;
  onInspectIndex: (index: MarketIndex) => void;
  onInspectStock: (identifier: string, siblingCodes?: string[], contextLabel?: string) => void;
  onAddWatchlist: (identifier: string, label?: string) => Promise<void>;
}

type RegionFilter = 'all' | Exclude<GlobalRegion, 'cn'>;

const REGION_TABS: ReadonlyArray<{ key: RegionFilter; label: string }> = [
  { key: 'all', label: '全球全部' },
  { key: 'americas', label: '美洲市场' },
  { key: 'apac', label: '亚太港台' },
  { key: 'europe', label: '欧洲市场' },
];

const HOT_MARKET_TABS: ReadonlyArray<{ key: GlobalHotMarket; label: string; currency: string }> = [
  { key: 'us', label: '美股热门成交', currency: '$' },
  { key: 'hk', label: '港股核心活跃', currency: 'HK$' },
  { key: 'china-adr', label: '热门中概股', currency: '$' },
];

const COUNTRY_BY_SECID = new Map(GLOBAL_INDEX_CATALOG.map((item) => [item.secId, item.country]));

export const GlobalMarketView: React.FC<GlobalMarketViewProps> = ({
  bundle,
  loading,
  watchlist,
  amountUnit,
  onRefresh,
  onInspectIndex,
  onInspectStock,
  onAddWatchlist,
}) => {
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [hotMarket, setHotMarket] = useState<GlobalHotMarket>('us');
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<StockSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  const globalIndices = bundle?.indices.data ?? [];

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
    if (!q) {
      setSuggestions([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const list = await window.finDockApi.searchAssets(q).catch(() => []);
        if (!cancelled) setSuggestions(list);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 240);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchInput]);

  const filteredIndices = useMemo(() => {
    if (regionFilter === 'all') return globalIndices;
    return globalIndices.filter((item) => item.region === regionFilter);
  }, [globalIndices, regionFilter]);

  const regionCounts = useMemo(() => {
    const counts: Record<RegionFilter, number> = {
      all: globalIndices.length,
      americas: 0,
      apac: 0,
      europe: 0,
    };
    for (const idx of globalIndices) {
      if (idx.region === 'americas' || idx.region === 'apac' || idx.region === 'europe') {
        counts[idx.region] += 1;
      }
    }
    return counts;
  }, [globalIndices]);

  const activeHotDataset = useMemo(() => {
    if (!bundle) return null;
    if (hotMarket === 'us') return bundle.usHot;
    if (hotMarket === 'hk') return bundle.hkHot;
    return bundle.chinaAdr;
  }, [bundle, hotMarket]);

  const hotRows: StockQuote[] = activeHotDataset?.data ?? [];
  const activeTabMeta = HOT_MARKET_TABS.find((t) => t.key === hotMarket) ?? HOT_MARKET_TABS[0];

  const handleSelectSuggestion = (s: StockSuggestion) => {
    setDropdownOpen(false);
    setSearchInput('');
    if (isIndexId(s.identifier)) {
      const secId = tryGetIndexSecId(s.identifier);
      if (secId) {
        const matched = globalIndices.find((idx) => idx.secId === secId);
        onInspectIndex(
          matched ?? {
            code: s.code,
            secId,
            name: s.name,
            price: 0,
            change: 0,
            changePercent: 0,
            open: 0,
            high: 0,
            low: 0,
            previousClose: 0,
            volume: 0,
            amount: 0,
          },
        );
        return;
      }
    }
    onInspectStock(s.identifier, undefined, '全球检索');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Global Omni-Search Bar */}
      <div
        className="card-tight"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div className="search-box-wrap" ref={searchWrapRef} style={{ flex: 1, minWidth: 220 }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: 11,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: 32, paddingRight: searchInput ? 30 : 11 }}
            placeholder="全球全市场检索：美股/粉单 (NVDA / LKNCY / 瑞幸)、港股 (00700)、日/韩/台/德/英股、黄金外汇期货、全球股指或 A 股..."
            value={searchInput}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setDropdownOpen(true);
            }}
          />
          {searchInput && (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => {
                setSearchInput('');
                setSuggestions([]);
                setDropdownOpen(false);
              }}
              style={{
                position: 'absolute',
                right: 7,
                top: '50%',
                transform: 'translateY(-50%)',
                border: 'none',
                background: 'transparent',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'inline-flex',
                padding: 4,
              }}
            >
              <X size={14} />
            </button>
          )}
          {dropdownOpen && searchInput.trim().length > 0 && (
            <div className="search-dropdown">
              {searching && suggestions.length === 0 ? (
                <div className="text-muted" style={{ padding: '10px 12px', fontSize: 12 }}>
                  正在检索全球全市场标的...
                </div>
              ) : suggestions.length === 0 ? (
                <div className="text-muted" style={{ padding: '10px 12px', fontSize: 12 }}>
                  未找到匹配标的，请检查代码或切换关键词重试
                </div>
              ) : (
                suggestions.map((s) => {
                  const inWl = watchlist.includes(s.identifier);
                  return (
                    <div
                      key={s.identifier}
                      className="search-option"
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectSuggestion(s)}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                          {s.name}{' '}
                          <span className="mono text-muted" style={{ fontWeight: 500 }}>
                            {s.code}
                          </span>
                        </div>
                        <div className="text-muted" style={{ fontSize: 11 }}>
                          {s.marketName} · 点击查看多周期 K 线
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="badge badge-muted">{s.marketName}</span>
                        {!isIndexId(s.identifier) && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={inWl}
                            onClick={(e) => {
                              e.stopPropagation();
                              void onAddWatchlist(s.identifier, s.name);
                            }}
                          >
                            {inWl ? <Check size={12} /> : <Plus size={12} />}
                            {inWl ? '已自选' : '自选'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        <button type="button" className="btn btn-sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw size={12.5} className={loading ? 'spin' : ''} />
          刷新全球行情
        </button>
      </div>

      {/* World Stock Indices Bento Section */}
      <section>
        <div className="card-header" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
          <div className="card-title">
            <Globe size={15} />
            <span>全球主要股票指数</span>
            <span className="badge badge-accent">{globalIndices.length} 个国际股指</span>
            {bundle?.indices.meta && (
              <span className="badge badge-muted">
                {bundle.indices.meta.source} · {formatClockTime(bundle.indices.meta.observedAt)}
              </span>
            )}
          </div>

          <div className="segmented">
            {REGION_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`segmented-btn ${regionFilter === tab.key ? 'active' : ''}`}
                onClick={() => setRegionFilter(tab.key)}
              >
                {tab.label} ({regionCounts[tab.key]})
              </button>
            ))}
          </div>
        </div>

        {filteredIndices.length === 0 ? (
          <div className="card empty-state">
            <span>{loading ? '正在拉取全球主要股指行情...' : '暂无国际指数数据，请检查网络后重试'}</span>
          </div>
        ) : (
          <div className="grid-indices">
            {filteredIndices.map((idx) => {
              const country = COUNTRY_BY_SECID.get(idx.secId) ?? '';
              return (
                <div
                  key={idx.secId}
                  className="index-tile"
                  onClick={() => onInspectIndex(idx)}
                  title="点击查看该国际股指分时与多周期 K 线"
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 650,
                          fontSize: 13,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {idx.name}
                      </div>
                      <div className="text-muted mono" style={{ fontSize: 10.5 }}>
                        {country ? `${country} · ` : ''}
                        {idx.code}
                      </div>
                    </div>
                    <TrendPill value={idx.changePercent} size="sm" />
                  </div>

                  <div
                    className="tabular"
                    style={{
                      fontSize: 20,
                      fontWeight: 700,
                      marginTop: 7,
                      letterSpacing: '-0.02em',
                    }}
                  >
                    {formatPrice(idx.price)}
                  </div>

                  <div
                    className="tabular"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 11.5,
                      marginTop: 5,
                    }}
                  >
                    <span className={changeClass(idx.change)}>{formatSigned(idx.change)}</span>
                    <span className="text-muted">
                      {idx.low > 0 && idx.high > 0
                        ? `${formatPrice(idx.low)}–${formatPrice(idx.high)}`
                        : `昨收 ${formatPrice(idx.previousClose)}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Global Hot Stocks Leaderboard */}
      <section className="card">
        <div className="card-header" style={{ flexWrap: 'wrap' }}>
          <div className="card-title">
            <TrendingUp size={15} />
            <span>全球股票活跃榜</span>
            {activeHotDataset?.meta.observedAt && (
              <span className="badge badge-muted">
                {activeHotDataset.meta.source} · {formatClockTime(activeHotDataset.meta.observedAt)}
              </span>
            )}
          </div>

          <div className="segmented">
            {HOT_MARKET_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`segmented-btn ${hotMarket === tab.key ? 'active' : ''}`}
                onClick={() => setHotMarket(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {hotRows.length === 0 ? (
          <div className="empty-state">
            <span>{loading ? '正在拉取全球热门股票列表...' : '暂无全球股票数据，请点击刷新重试'}</span>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>股票名称 / 代码</th>
                  <th className="text-right">最新价</th>
                  <th className="text-right">涨跌幅</th>
                  <th className="text-right">涨跌额</th>
                  <th className="text-right">成交额</th>
                  <th className="text-right">市盈率</th>
                  <th className="text-right">总市值</th>
                  <th className="text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {hotRows.map((row) => {
                  const meta = getAssetMarketMeta(row.code);
                  const ticker = displayAssetCode(row.code);
                  const currencyPrefix = meta.currencySymbol || activeTabMeta.currency;
                  const inWatchlist = watchlist.includes(row.code);
                  return (
                    <tr
                      key={row.code}
                      style={{ cursor: 'pointer' }}
                      onClick={() =>
                        onInspectStock(
                          row.code,
                          hotRows.map((r) => r.code),
                          activeTabMeta.label,
                        )
                      }
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <div>
                            <div style={{ fontWeight: 650 }}>{row.name}</div>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 5,
                                marginTop: 2,
                              }}
                            >
                              <span className="mono text-muted" style={{ fontSize: 11 }}>
                                {ticker}
                              </span>
                              <span className="badge badge-muted">{meta.label}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="text-right tabular" style={{ fontWeight: 700 }}>
                        {currencyPrefix}
                        {formatPrice(row.price)}
                      </td>
                      <td className="text-right">
                        <TrendPill value={row.changePercent} size="sm" />
                      </td>
                      <td className={`text-right tabular ${changeClass(row.change)}`}>
                        {formatSigned(row.change)}
                      </td>
                      <td className="text-right tabular text-secondary">
                        {row.amount > 0 ? formatAmount(row.amount, amountUnit) : '--'}
                      </td>
                      <td className="text-right tabular text-secondary">
                        {row.peRatio !== null && row.peRatio !== undefined
                          ? row.peRatio.toFixed(1)
                          : '--'}
                      </td>
                      <td className="text-right tabular text-secondary">
                        {row.totalMarketCap ? formatAmount(row.totalMarketCap, amountUnit) : '--'}
                      </td>
                      <td
                        className="text-right"
                        onClick={(e) => e.stopPropagation()}
                        style={{ whiteSpace: 'nowrap' }}
                      >
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            title="在悬浮窗打开分时与多周期 K 线"
                            onClick={() =>
                              onInspectStock(
                                row.code,
                                hotRows.map((r) => r.code),
                                activeTabMeta.label,
                              )
                            }
                          >
                            <CandlestickChart size={12} />
                            K线
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${inWatchlist ? '' : 'btn-primary'}`}
                            disabled={inWatchlist}
                            onClick={() => void onAddWatchlist(row.code, row.name)}
                          >
                            {inWatchlist ? <Check size={12} /> : <Plus size={12} />}
                            {inWatchlist ? '已自选' : '自选'}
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
      </section>
    </div>
  );
};
