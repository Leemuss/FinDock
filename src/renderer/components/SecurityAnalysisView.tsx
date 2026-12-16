import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Layers, RefreshCw, Search, X } from 'lucide-react';
import {
  IndexAnalysisPeriod,
  IndexAnalysisRange,
  LocalChannelPhase,
  LocalChannelWindow,
  SecurityAnalysisAsset,
  SecurityAnalysisSnapshot,
} from '../../shared/types';
import { calculateLocalTrendChannel } from '../../shared/domain/localChannel';
import { buildRegressionChartModel, getChinaTodayIso } from '../../shared/domain/logRegression';
import { changeClass, formatPrice, formatRatioPercent } from '../utils/format';
import { RegressionChannelChart } from './RegressionChannelChart';

interface SecurityAnalysisViewProps {
  resolvedTheme: 'light' | 'dark';
  onToast: (type: 'success' | 'danger' | 'info', text: string) => void;
}

const PHASE_COPY: Record<LocalChannelPhase, { label: string; cls: string; desc: string }> = {
  none: { label: '无阶段观察', cls: 'badge-muted', desc: '局部通道内尚未触发外侧 10% 观察条件。' },
  'lower-band-watch': {
    label: '下降通道 · 下轨观察',
    cls: 'badge-fall',
    desc: '收盘触近下降通道下轨外侧 10%，开始记录观察低点。',
  },
  'upper-band-watch': {
    label: '上升通道 · 上轨观察',
    cls: 'badge-rise',
    desc: '收盘触近上升通道上轨外侧 10%，开始记录观察高点。',
  },
  'back-inside': {
    label: '已回到轨内 · 结构验证中',
    cls: 'badge-accent',
    desc: '已脱离外侧 10% 回到轨内，等待回踩/反抽与突破结构确认。',
  },
  stabilizing: {
    label: '阶段性转稳',
    cls: 'badge-rise',
    desc: '回踩不破观察低点且收盘突破反弹枢轴（仅历史观察规则，非底部确认）。',
  },
  weakening: {
    label: '阶段性转弱',
    cls: 'badge-fall',
    desc: '反抽不过观察高点且收盘跌破回落枢轴（仅历史观察规则，非顶部确认）。',
  },
  invalidated: {
    label: '原阶段判断已失效',
    cls: 'badge-warning',
    desc: '后续收盘再次越过关键回踩低点或反抽高点，原结构判断自动失效。',
  },
};

export const SecurityAnalysisView: React.FC<SecurityAnalysisViewProps> = ({
  resolvedTheme,
  onToast,
}) => {
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SecurityAnalysisAsset[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  const [selectedAsset, setSelectedAsset] = useState<SecurityAnalysisAsset | null>(null);
  const [snapshot, setSnapshot] = useState<SecurityAnalysisSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [statusNote, setStatusNote] = useState('');

  const [period, setPeriod] = useState<IndexAnalysisPeriod>('day');
  const [range, setRange] = useState<IndexAnalysisRange>('3y');
  const [showBands, setShowBands] = useState(true);

  // Local channel state
  const [localEnabled, setLocalEnabled] = useState(false);
  const [localWindow, setLocalWindow] = useState<LocalChannelWindow>('sessions60');
  const [anchorDate, setAnchorDate] = useState('');
  const [localEndDate, setLocalEndDate] = useState('');
  const [pickingAnchor, setPickingAnchor] = useState(false);

  useEffect(() => {
    const onDocDown = (e: PointerEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDocDown);
    return () => document.removeEventListener('pointerdown', onDocDown);
  }, []);

  // Debounced search
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await window.finDockApi.searchSecurityAnalysis(q);
        if (!cancelled) {
          setSearchResults(res.assets);
          setHighlightIdx(0);
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 240);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  // Cancel picking anchor on Escape
  useEffect(() => {
    if (!pickingAnchor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickingAnchor(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickingAnchor]);

  const loadAssetHistory = useCallback(
    async (asset: SecurityAnalysisAsset, force = false) => {
      setSelectedAsset(asset);
      setDropdownOpen(false);
      setPickingAnchor(false);
      setLoading(true);
      try {
        const res = await window.finDockApi.getSecurityHistory(asset, force);
        setSnapshot(res.data);
        if (res.data) {
          setStatusNote(
            `${asset.kind === 'UnitNav' ? '已公布单位净值' : '前复权已收盘日线'} · 共 ${res.data.points.length} 日 (${res.data.points[0].date} ~ ${res.data.dataThrough})`,
          );
          if (!anchorDate && res.data.points.length >= 60) {
            setAnchorDate(res.data.points[res.data.points.length - 60].date);
          }
        } else {
          setStatusNote(res.meta.error || '暂无历史数据');
          onToast('danger', res.meta.error || '加载标的历史失败');
        }
      } finally {
        setLoading(false);
      }
    },
    [anchorDate, onToast],
  );

  const localResult = useMemo(() => {
    if (!localEnabled || !snapshot) return null;
    return calculateLocalTrendChannel(
      snapshot.points,
      localWindow,
      anchorDate || null,
      localWindow === 'dateRange' ? localEndDate || null : null,
    );
  }, [localEnabled, snapshot, localWindow, anchorDate, localEndDate]);

  const chartModel = useMemo(() => {
    if (!snapshot || !selectedAsset) return null;
    return buildRegressionChartModel({
      seriesId: selectedAsset.key,
      dailyPoints: snapshot.points,
      period,
      range,
      todayIso: getChinaTodayIso(),
      securityKind: selectedAsset.kind,
      localChannel: localResult,
    });
  }, [snapshot, selectedAsset, period, range, localResult]);

  const reg = chartModel?.regression;
  const pos = reg?.latest;
  const obs = localResult?.observation ?? null;
  const phaseInfo = obs ? PHASE_COPY[obs.phase] : PHASE_COPY.none;
  const digits = selectedAsset?.kind === 'UnitNav' ? 4 : 2;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Search Bar */}
      <div className="card-tight" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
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
            style={{ paddingLeft: 32, paddingRight: query ? 30 : 11 }}
            placeholder="搜索 A 股、美股/粉单 (NVDA/LKNCY)、港股 (00700)、日/韩/台/德/英股、ETF 或场外基金..."
            value={query}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setDropdownOpen(true);
            }}
            onKeyDown={(e) => {
              if (!dropdownOpen || searchResults.length === 0) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setHighlightIdx((i) => Math.min(searchResults.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setHighlightIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const pick = searchResults[highlightIdx];
                if (pick) void loadAssetHistory(pick);
              } else if (e.key === 'Escape') {
                setDropdownOpen(false);
              }
            }}
          />
          {query && (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => {
                setQuery('');
                setSearchResults([]);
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

          {dropdownOpen && query.trim().length > 0 && (
            <div className="search-dropdown">
              {searching && searchResults.length === 0 ? (
                <div className="text-muted" style={{ padding: '10px 12px', fontSize: 12 }}>
                  正在检索标的历史通道...
                </div>
              ) : searchResults.length === 0 ? (
                <div className="text-muted" style={{ padding: '10px 12px', fontSize: 12 }}>
                  未找到匹配的个股、ETF 或场外基金
                </div>
              ) : (
                searchResults.map((asset, idx) => (
                <button
                  key={asset.key}
                  type="button"
                  className={`search-option ${idx === highlightIdx ? 'highlighted' : ''}`}
                  onClick={() => void loadAssetHistory(asset)}
                >
                  <div>
                    <span style={{ fontWeight: 600 }}>{asset.name}</span>{' '}
                    <span className="mono text-muted">{asset.code}</span>
                  </div>
                  <span
                    className={`badge ${asset.kind === 'UnitNav' ? 'badge-warning' : 'badge-accent'}`}
                  >
                    {asset.kind === 'UnitNav'
                      ? '场外基金 · 净值'
                      : asset.market === 'US'
                        ? asset.kind === 'ListedFund'
                          ? '美股ETF · 前复权'
                          : '美股 · 前复权'
                        : asset.market === 'USOTC'
                          ? '美股粉单 · 前复权'
                          : asset.market === 'HK'
                            ? '港股 · 前复权'
                            : asset.market === 'Global'
                              ? `${
                                  asset.quoteId.startsWith('176.')
                                    ? '日股'
                                    : asset.quoteId.startsWith('177.')
                                      ? '韩股'
                                      : asset.quoteId.startsWith('178.')
                                        ? '台股'
                                        : asset.quoteId.startsWith('185.')
                                          ? '德股'
                                          : asset.quoteId.startsWith('155.')
                                            ? '英股'
                                            : '海外股'
                                } · 前复权`
                              : asset.kind === 'ListedFund'
                                ? '场内基金 · 前复权'
                                : `${asset.market === 'Shanghai' ? '沪A' : asset.market === 'Shenzhen' ? '深A' : '京A'} · 前复权`}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {selectedAsset && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void loadAssetHistory(selectedAsset, true)}
            disabled={loading}
          >
            <RefreshCw size={12.5} className={loading ? 'spin' : ''} />
            刷新历史
          </button>
        )}
      </div>

      {!selectedAsset ? (
        <div className="card empty-state" style={{ padding: '64px 20px' }}>
          <Layers size={30} />
          <div style={{ fontWeight: 650, color: 'var(--text-primary)' }}>
            全球个股 / ETF / 场外基金对数回归通道分析
          </div>
          <p style={{ maxWidth: 500, fontSize: 12.5 }}>
            在上方搜索任意 A 股、美股、港股、ETF/LOF 或场外公募基金，即可查看最长近五年（1,500 日）对数回归中轨与 ±1.5σ 上下轨，并叠加局部通道与双侧结构阶段观察。搜索查看不会自动写入自选股或持仓。
          </p>
        </div>
      ) : (
        <>
          {/* Asset Header & Controls */}
          <div className="card">
            <div className="card-header" style={{ flexWrap: 'wrap' }}>
              <div className="card-title">
                <span style={{ fontSize: 16 }}>{selectedAsset.name}</span>
                <span className="mono badge badge-muted">{selectedAsset.code}</span>
                <span className={`badge ${selectedAsset.kind === 'UnitNav' ? 'badge-warning' : 'badge-accent'}`}>
                  {selectedAsset.kind === 'UnitNav' ? '场外单位净值' : '前复权日收盘'}
                </span>
              </div>
              <span className="text-muted" style={{ fontSize: 11.5 }}>
                {statusNote}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div className="segmented">
                {(
                  [
                    { k: '1y', l: '近1年' },
                    { k: '3y', l: '近3年' },
                    { k: '5y', l: '近5年' },
                    { k: 'all', l: '已加载全部' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.k}
                    type="button"
                    className={`segmented-btn ${range === item.k ? 'active' : ''}`}
                    onClick={() => setRange(item.k)}
                  >
                    {item.l}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div className="segmented">
                  {(
                    [
                      { k: 'day', l: '日' },
                      { k: 'week', l: '周' },
                      { k: 'month', l: '月' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.k}
                      type="button"
                      className={`segmented-btn ${period === p.k ? 'active' : ''}`}
                      onClick={() => {
                        setPeriod(p.k);
                        if (p.k !== 'day') setPickingAnchor(false);
                      }}
                    >
                      {p.l}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className={`btn btn-sm ${showBands ? 'btn-primary' : ''}`}
                  onClick={() => setShowBands((v) => !v)}
                >
                  ±1.5σ 通道
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${localEnabled ? 'btn-primary' : ''}`}
                  onClick={() => {
                    setLocalEnabled((v) => !v);
                    setPickingAnchor(false);
                  }}
                >
                  局部通道
                </button>
              </div>
            </div>

            {/* Local Channel Toolbar */}
            {localEnabled && (
              <div
                style={{
                  marginTop: 12,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600, fontSize: 12 }}>局部通道窗口:</span>
                  <div className="segmented">
                    {(
                      [
                        { k: 'sessions60', l: '近60日' },
                        { k: 'sessions120', l: '近120日' },
                        { k: 'fromAnchor', l: '从起点至最新' },
                        { k: 'dateRange', l: '选择起止日期' },
                      ] as const
                    ).map((w) => (
                      <button
                        key={w.k}
                        type="button"
                        className={`segmented-btn ${localWindow === w.k ? 'active' : ''}`}
                        onClick={() => setLocalWindow(w.k)}
                      >
                        {w.l}
                      </button>
                    ))}
                  </div>

                  {(localWindow === 'fromAnchor' || localWindow === 'dateRange') && (
                    <>
                      <input
                        className="input input-sm mono"
                        style={{ width: 112 }}
                        value={anchorDate}
                        onChange={(e) => setAnchorDate(e.target.value)}
                        placeholder="起点 yyyy-MM-dd"
                      />
                      {localWindow === 'dateRange' && (
                        <input
                          className="input input-sm mono"
                          style={{ width: 112 }}
                          value={localEndDate}
                          onChange={(e) => setLocalEndDate(e.target.value)}
                          placeholder="结束(留空=最新)"
                        />
                      )}
                      {period === 'day' && (
                        <button
                          type="button"
                          className={`btn btn-sm ${pickingAnchor ? 'btn-primary' : ''}`}
                          onClick={() => setPickingAnchor((v) => !v)}
                        >
                          <Crosshair size={12.5} />
                          {pickingAnchor ? '点击图表日线选起点...' : '图上选起点'}
                        </button>
                      )}
                    </>
                  )}
                </div>

                {/* Stage Observation Summary */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className={`badge ${phaseInfo.cls}`}>{phaseInfo.label}</span>
                    <span className="text-secondary" style={{ fontSize: 12 }}>
                      {phaseInfo.desc}
                    </span>
                  </div>
                  {localResult?.fit.isAvailable && (
                    <span className="text-muted tabular" style={{ fontSize: 11.5 }}>
                      局部拟合年化: {formatRatioPercent(localResult.fit.annualizedReturn)} ({localResult.start} ~ {localResult.end})
                    </span>
                  )}
                </div>

                {obs && (obs.observedExtreme || obs.reactionPivot || obs.retest || obs.trigger) && (
                  <div className="text-muted tabular" style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 11.5 }}>
                    {obs.observedExtreme && (
                      <span>
                        观察极值: {obs.observedExtreme.date} ({formatPrice(obs.observedExtreme.close, digits)})
                      </span>
                    )}
                    {obs.reactionPivot && (
                      <span>
                        结构枢轴: {obs.reactionPivot.date} ({formatPrice(obs.reactionPivot.close, digits)})
                      </span>
                    )}
                    {obs.retest && (
                      <span>
                        回踩/反抽: {obs.retest.date} ({formatPrice(obs.retest.close, digits)})
                      </span>
                    )}
                    {obs.trigger && (
                      <span>
                        最新触发: {obs.trigger.date} ({formatPrice(obs.trigger.close, digits)})
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="quote-metrics-grid">
              <div className="metric-cell">
                <span className="metric-label">区间实际涨幅</span>
                <span className={`metric-value tabular ${changeClass(chartModel?.actualIntervalReturn)}`}>
                  {formatRatioPercent(chartModel?.actualIntervalReturn)}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">长期拟合年化</span>
                <span className={`metric-value tabular ${changeClass(reg?.isAvailable ? reg.annualizedReturn : null)}`}>
                  {reg?.isAvailable ? formatRatioPercent(reg.annualizedReturn) : '--'}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">通道位置</span>
                <span className="metric-value tabular">
                  {pos?.channelPosition !== null && pos?.channelPosition !== undefined
                    ? `${(pos.channelPosition * 100).toFixed(1)}%`
                    : '--'}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">偏离中轨</span>
                <span className={`metric-value tabular ${changeClass(pos?.deviation)}`}>
                  {pos ? formatRatioPercent(pos.deviation) : '--'}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">Z-Score</span>
                <span className="metric-value tabular">
                  {pos?.zScore !== null && pos?.zScore !== undefined ? `${pos.zScore.toFixed(2)}σ` : '--'}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">有效样本</span>
                <span className="metric-value tabular">{chartModel?.sampleCount ?? 0} 日</span>
              </div>
            </div>
          </div>

          <RegressionChannelChart
            model={chartModel}
            showBands={showBands}
            isPickingAnchor={pickingAnchor}
            onPickAnchorDate={(date) => {
              setAnchorDate(date);
              setLocalWindow((w) => (w === 'dateRange' ? 'dateRange' : 'fromAnchor'));
              setPickingAnchor(false);
              onToast('info', `已将局部通道起点设为 ${date}`);
            }}
            observation={obs}
            resolvedTheme={resolvedTheme}
            height={420}
          />
        </>
      )}
    </div>
  );
};
