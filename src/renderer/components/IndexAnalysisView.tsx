import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, CheckCircle2, Plus, RefreshCw, Settings2, Trash2, X } from 'lucide-react';
import {
  IndexAnalysisPeriod,
  IndexAnalysisRange,
  IndexCandidate,
  IndexCatalogEntry,
  IndexInstrumentDefinition,
  IndexSeriesSnapshot,
  IndexVerification,
} from '../../shared/types';
import {
  buildRegressionChartModel,
  classifyChannelZone,
  getChinaTodayIso,
  isReminderZone,
} from '../../shared/domain/logRegression';
import { DIVIDEND_TOTAL_RETURN, isBuiltInIndex } from '../../shared/domain/verifiedIndices';
import { changeClass, formatPrice, formatRatioPercent } from '../utils/format';
import { RegressionChannelChart } from './RegressionChannelChart';

interface IndexAnalysisViewProps {
  h00922LastKnownDate: string | null;
  onUpdateH00922KnownDate: (date: string) => void;
  onToast: (type: 'success' | 'danger' | 'info', text: string) => void;
  resolvedTheme: 'light' | 'dark';
}

const ZONE_COPY: Record<string, { label: string; cls: string }> = {
  'below-lower': { label: '越过下轨 (<0%)', cls: 'badge-fall' },
  'near-lower': { label: '接近下轨 (0%–10%)', cls: 'badge-fall' },
  inside: { label: '通道内部 (10%–90%)', cls: 'badge-muted' },
  'near-upper': { label: '接近上轨 (90%–100%)', cls: 'badge-rise' },
  'above-upper': { label: '越过上轨 (>100%)', cls: 'badge-rise' },
  unavailable: { label: '样本不足', cls: 'badge-muted' },
};

export const IndexAnalysisView: React.FC<IndexAnalysisViewProps> = ({
  h00922LastKnownDate,
  onUpdateH00922KnownDate,
  onToast,
  resolvedTheme,
}) => {
  const [instruments, setInstruments] = useState<IndexInstrumentDefinition[]>([]);
  const [customEntries, setCustomEntries] = useState<IndexCatalogEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string>(DIVIDEND_TOTAL_RETURN.id);
  const [snapshot, setSnapshot] = useState<IndexSeriesSnapshot | null>(null);
  const [metaText, setMetaText] = useState('');
  const [loading, setLoading] = useState(false);

  const [period, setPeriod] = useState<IndexAnalysisPeriod>('day');
  const [range, setRange] = useState<IndexAnalysisRange>('all');
  const [customStart, setCustomStart] = useState('2016-01-04');
  const [customEnd, setCustomEnd] = useState('');
  const [showBands, setShowBands] = useState(true);
  const [isNewCloseHighlight, setIsNewCloseHighlight] = useState(false);

  // Catalog Add / Manage Modal
  const [catalogModal, setCatalogModal] = useState<'none' | 'add' | 'manage'>('none');
  const [searchQuery, setSearchQuery] = useState('');
  const [candidates, setCandidates] = useState<IndexCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [verifyingKey, setVerifyingKey] = useState<string | null>(null);
  const [verification, setVerification] = useState<IndexVerification | null>(null);

  const loadCatalog = useCallback(async () => {
    const res = await window.finDockApi.getIndexCatalog();
    setInstruments(res.allInstruments);
    setCustomEntries(res.customEntries);
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const loadHistory = useCallback(
    async (id: string, force = false) => {
      setLoading(true);
      try {
        const res = await window.finDockApi.getIndexHistory(id, force);
        setSnapshot(res.data);
        setMetaText(
          res.data
            ? `${res.meta.source} · 覆盖至 ${res.data.dataThrough}${res.data.isCalendarVerified ? ' · 交易日历已复核' : ' · 日历待复核'}`
            : res.meta.error || '暂无历史数据',
        );

        // H00922 channel position new-close reminder rule
        if (id === DIVIDEND_TOTAL_RETURN.id && res.data && res.meta.freshness === 'live') {
          const latestDate = res.data.dataThrough;
          if (h00922LastKnownDate && latestDate > h00922LastKnownDate) {
            setIsNewCloseHighlight(true);
            onUpdateH00922KnownDate(latestDate);
          } else if (!h00922LastKnownDate) {
            onUpdateH00922KnownDate(latestDate);
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [h00922LastKnownDate, onUpdateH00922KnownDate],
  );

  useEffect(() => {
    setIsNewCloseHighlight(false);
    void loadHistory(selectedId, false);
  }, [selectedId, loadHistory]);

  const activeInstrument = useMemo(
    () => instruments.find((i) => i.id === selectedId) ?? instruments[0] ?? DIVIDEND_TOTAL_RETURN,
    [instruments, selectedId],
  );

  const chartModel = useMemo(() => {
    if (!snapshot) return null;
    return buildRegressionChartModel({
      seriesId: snapshot.instrumentId,
      dailyPoints: snapshot.points,
      period,
      range,
      todayIso: getChinaTodayIso(),
      customStart: range === 'custom' ? customStart : null,
      customEnd: range === 'custom' ? customEnd || null : null,
    });
  }, [snapshot, period, range, customStart, customEnd]);

  const reg = chartModel?.regression;
  const pos = reg?.latest;
  const zone = classifyChannelZone(pos?.channelPosition);
  const zoneInfo = ZONE_COPY[zone] ?? ZONE_COPY.unavailable;
  const showReminderBanner =
    activeInstrument.id === DIVIDEND_TOTAL_RETURN.id && isReminderZone(zone);

  // Close floating catalog sheet on Escape (macOS Quick Look convention)
  useEffect(() => {
    if (catalogModal === 'none') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setCatalogModal('none');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [catalogModal]);

  // Search candidates when add modal opens or query changes
  useEffect(() => {
    if (catalogModal !== 'add') return;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await window.finDockApi.searchIndexCandidates(searchQuery);
        setCandidates(res);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [catalogModal, searchQuery]);

  const handleVerifyCandidate = async (candidate: IndexCandidate) => {
    setVerifyingKey(candidate.key);
    setVerification(null);
    try {
      const result = await window.finDockApi.verifyIndexCandidate(candidate.key);
      setVerification(result);
    } catch (err) {
      onToast('danger', err instanceof Error ? err.message : '核验失败');
    } finally {
      setVerifyingKey(null);
    }
  };

  const handleConfirmAdd = async () => {
    if (!verification) return;
    await window.finDockApi.addVerifiedIndex(verification);
    await loadCatalog();
    setSelectedId(verification.entry.instrumentId);
    setCatalogModal('none');
    setVerification(null);
    onToast('success', `已将 ${verification.candidate.name} 加入个人指数目录`);
  };

  const handleRemoveCustom = async (instrumentId: string) => {
    await window.finDockApi.removeCustomIndex(instrumentId);
    await loadCatalog();
    if (selectedId === instrumentId) {
      setSelectedId(DIVIDEND_TOTAL_RETURN.id);
    }
    onToast('info', '已从目录移除关注（历史缓存已保留）');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Instrument Selector & Catalog Buttons */}
      <div className="card-tight" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {instruments.map((inst) => (
            <button
              key={inst.id}
              type="button"
              className={`btn btn-sm ${selectedId === inst.id ? 'btn-primary' : ''}`}
              onClick={() => setSelectedId(inst.id)}
            >
              <span>{inst.nameZh}</span>
              <span className="mono" style={{ opacity: 0.78, fontSize: 10.5 }}>
                {inst.code}
              </span>
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setVerification(null);
              setSearchQuery('');
              setCatalogModal('add');
            }}
          >
            <Plus size={13} />
            添加指数
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setCatalogModal('manage')}>
            <Settings2 size={13} />
            管理目录
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void loadHistory(selectedId, true)}
            disabled={loading}
          >
            <RefreshCw size={12.5} className={loading ? 'spin' : ''} />
            刷新
          </button>
        </div>
      </div>

      {/* H00922 Channel Position Reminder Card */}
      {showReminderBanner && pos?.channelPosition !== null && pos?.channelPosition !== undefined && (
        <div
          className="card-tight"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            borderLeft: `3.5px solid ${zone.includes('lower') ? 'var(--fall)' : 'var(--rise)'}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bell size={15} className={zone.includes('lower') ? 'text-fall' : 'text-rise'} />
            <span style={{ fontWeight: 650 }}>中证红利全收益通道位置提醒：</span>
            <span className={`badge ${zoneInfo.cls}`}>{zoneInfo.label}</span>
            {isNewCloseHighlight && <span className="badge badge-accent">新收盘</span>}
            <span className="text-secondary tabular">
              当前通道位置 {(pos.channelPosition * 100).toFixed(1)}% · 样本截至 {chartModel?.fitEnd}
            </span>
          </div>
          <span className="text-muted" style={{ fontSize: 11 }}>
            仅作历史统计学位置观察，不构成买卖信号
          </span>
        </div>
      )}

      {/* Regression Summary Stats */}
      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap' }}>
          <div className="card-title">
            <span>{activeInstrument.nameZh}</span>
            <span className="badge badge-accent">
              {activeInstrument.kind === 'total-return' ? '全收益 · 日终' : '价格指数 · 盘中'}
            </span>
            <span className={`badge ${zoneInfo.cls}`}>{zoneInfo.label}</span>
          </div>
          <span className="text-muted" style={{ fontSize: 11.5 }}>
            {metaText}
          </span>
        </div>

        {/* Range & Period Controls */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="segmented">
              {(
                [
                  { k: 'all', l: '全部' },
                  { k: '5y', l: '近5年' },
                  { k: '3y', l: '近3年' },
                  { k: '1y', l: '近1年' },
                  { k: '1m', l: '近1月' },
                  { k: 'custom', l: '自定义' },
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

            {range === 'custom' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  className="input input-sm mono"
                  style={{ width: 112 }}
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  placeholder="起始 yyyy-MM-dd"
                />
                <span className="text-muted">至</span>
                <input
                  className="input input-sm mono"
                  style={{ width: 112 }}
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  placeholder="留空=最新"
                />
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
                  onClick={() => setPeriod(p.k)}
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
              ±1.5σ 轨道
            </button>
          </div>
        </div>

        <div className="quote-metrics-grid" style={{ marginTop: 4 }}>
          <div className="metric-cell">
            <span className="metric-label">实际区间涨幅</span>
            <span className={`metric-value tabular ${changeClass(chartModel?.actualIntervalReturn)}`}>
              {formatRatioPercent(chartModel?.actualIntervalReturn)}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">拟合年化 (复利)</span>
            <span className={`metric-value tabular ${changeClass(reg?.isAvailable ? reg.annualizedReturn : null)}`}>
              {reg?.isAvailable ? formatRatioPercent(reg.annualizedReturn) : '--'}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">拟合月化 / 周化</span>
            <span className="metric-value tabular">
              {reg?.isAvailable
                ? `${formatRatioPercent(reg.monthlyReturn)} / ${formatRatioPercent(reg.weeklyReturn)}`
                : '--'}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">当前通道位置</span>
            <span className="metric-value tabular">
              {pos?.channelPosition !== null && pos?.channelPosition !== undefined
                ? `${(pos.channelPosition * 100).toFixed(1)}%`
                : '--'}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">偏离回归中轨</span>
            <span className={`metric-value tabular ${changeClass(pos?.deviation)}`}>
              {pos ? formatRatioPercent(pos.deviation) : '--'}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">Z-Score / σ</span>
            <span className="metric-value tabular">
              {pos?.zScore !== null && pos?.zScore !== undefined
                ? `${pos.zScore.toFixed(2)}σ`
                : '--'}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">距上轨 / 距下轨</span>
            <span className="metric-value tabular">
              {pos ? `${formatRatioPercent(pos.upperDistance)} / ${formatRatioPercent(pos.lowerDistance)}` : '--'}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">拟合样本</span>
            <span className="metric-value tabular">
              {chartModel ? `${chartModel.sampleCount} 交易日` : '--'}
            </span>
          </div>
        </div>
      </div>

      {/* Regression Channel Chart */}
      <RegressionChannelChart
        model={chartModel}
        showBands={showBands}
        resolvedTheme={resolvedTheme}
        height={420}
      />

      {/* macOS Quick-Look Frosted Floating Sheet for Index Catalog Add & Manage */}
      {catalogModal !== 'none' && (
        <div
          className="quicklook-backdrop"
          onClick={() => setCatalogModal('none')}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="quicklook-sheet quicklook-sheet-md"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="quicklook-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700, fontSize: 15 }}>个人指数目录</span>
                <div className="segmented">
                  <button
                    type="button"
                    className={`segmented-btn ${catalogModal === 'add' ? 'active' : ''}`}
                    onClick={() => setCatalogModal('add')}
                  >
                    <Plus size={12} style={{ marginRight: 3, verticalAlign: '-1px' }} />
                    添加核验指数
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${catalogModal === 'manage' ? 'active' : ''}`}
                    onClick={() => setCatalogModal('manage')}
                  >
                    <Settings2 size={12} style={{ marginRight: 3, verticalAlign: '-1px' }} />
                    管理目录 ({instruments.length})
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="quicklook-kbd" title="按 Esc 键可随时关闭">
                  ESC 关闭
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setCatalogModal('none')}
                  title="关闭悬浮窗 (Esc)"
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: 'var(--bg-segmented)',
                  }}
                >
                  <X size={14.5} />
                </button>
              </div>
            </header>

            {catalogModal === 'add' ? (
              <>
                {/* Pinned Top Zone: Search + Instant Verification & Confirm Card (Never Scrolled Out of View) */}
                <div className="quicklook-pinned-zone">
                  <input
                    className="input"
                    placeholder="搜索代码或名称（红利低波 H30269、沪深300、标普500 SPX、纳指100 NDX100、恒生 HSI、日经225 N225...）"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    autoFocus
                  />
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      fontSize: 11.5,
                    }}
                    className="text-muted"
                  >
                    <span>
                      所有待加入指数均须通过官方身份口径与历史探测，绝不使用同代码股票或 ETF 冒充。
                    </span>
                    {searching && <span style={{ whiteSpace: 'nowrap' }}>搜索中...</span>}
                  </div>

                  {verifyingKey && (
                    <div
                      className="card-tight"
                      style={{
                        border: '1px solid var(--border-strong)',
                        background: 'var(--bg-card)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 12.5,
                      }}
                    >
                      <RefreshCw size={14} className="spin" style={{ color: 'var(--accent)' }} />
                      <span>
                        正在探测核验「
                        {candidates.find((c) => c.key === verifyingKey)?.name ?? verifyingKey}
                        」官方历史交易序列，请稍候...
                      </span>
                    </div>
                  )}

                  {verification && !verifyingKey && (
                    <div
                      className="card-tight"
                      style={{
                        border: '1.5px solid var(--accent)',
                        background: 'var(--accent-soft)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                          <CheckCircle2 size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                          <span>
                            历史核验通过：{verification.candidate.name} ({verification.candidate.code})
                          </span>
                        </div>
                        <div className="text-secondary tabular" style={{ fontSize: 12 }}>
                          实际覆盖：{verification.entry.historyStart} 至 {verification.entry.historyEnd}
                          （共 {verification.entry.sampleCount} 个交易日）· 最新收盘{' '}
                          {formatPrice(
                            verification.snapshot.points[verification.snapshot.points.length - 1]?.close,
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setVerification(null)}
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => void handleConfirmAdd()}
                        >
                          <CheckCircle2 size={13} />
                          确认加入目录
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Independently Scrollable Candidate List */}
                <div className="quicklook-body" style={{ flex: 1, minHeight: 0 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {candidates.map((c) => {
                      const alreadyAdded = instruments.some((i) => i.id === c.key);
                      const isVerifiedThis = verification?.candidate.key === c.key;
                      return (
                        <div
                          key={c.key}
                          className="card-tight"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            border: isVerifiedThis ? '1px solid var(--accent)' : undefined,
                            background: isVerifiedThis ? 'var(--accent-soft)' : undefined,
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 600 }}>
                              {c.name} <span className="mono text-muted">{c.code}</span>
                            </div>
                            <div className="text-muted" style={{ fontSize: 11.5 }}>
                              {c.canVerify
                                ? c.kind === 'total-return'
                                  ? '官方核验 · 全收益口径'
                                  : '官方核验 · 价格指数口径'
                                : '未核实收益口径（不支持直接加入）'}
                            </div>
                          </div>
                          {alreadyAdded ? (
                            <span className="badge badge-muted">已在目录</span>
                          ) : isVerifiedThis ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => void handleConfirmAdd()}
                            >
                              <CheckCircle2 size={12.5} />
                              确认加入目录
                            </button>
                          ) : c.canVerify ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={verifyingKey === c.key}
                              onClick={() => void handleVerifyCandidate(c)}
                            >
                              {verifyingKey === c.key ? '核验中...' : '探测并预览'}
                            </button>
                          ) : (
                            <span className="badge badge-warning">不支持</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="quicklook-body" style={{ flex: 1, minHeight: 0 }}>
                <div className="text-muted" style={{ fontSize: 12 }}>
                  内置中证红利全收益与价格指数不可移除；移除自定义指数仅取消关注，保留本地历史缓存。
                </div>
                {instruments.map((inst) => {
                  const builtIn = isBuiltInIndex(inst.id);
                  const entry = customEntries.find((e) => e.instrumentId === inst.id);
                  return (
                    <div
                      key={inst.id}
                      className="card-tight"
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {inst.nameZh} <span className="mono text-muted">{inst.code}</span>
                        </div>
                        <div className="text-muted" style={{ fontSize: 11.5 }}>
                          {builtIn
                            ? '内置基准指数'
                            : entry
                              ? `覆盖 ${entry.historyStart} ~ ${entry.historyEnd} (${entry.sampleCount}日)`
                              : '个人关注指数'}
                        </div>
                      </div>
                      {builtIn ? (
                        <span className="badge badge-muted">内置</span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => void handleRemoveCustom(inst.id)}
                        >
                          <Trash2 size={12.5} />
                          移除
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
