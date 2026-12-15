import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import {
  AmountUnit,
  FundDetailBundle,
  FundHistoryRange,
  HoldingRecord,
  PrivacySettings,
} from '../../shared/types';
import { displayAssetCode } from '../../shared/domain/assetIdentifier';
import {
  changeClass,
  formatAmount,
  formatClockTime,
  formatNav,
  formatPercent,
} from '../utils/format';
import { FundNavChart } from './FundNavChart';

interface FundDetailViewProps {
  fundId: string;
  holding?: HoldingRecord;
  privacy: PrivacySettings;
  amountUnit: AmountUnit;
  resolvedTheme: 'light' | 'dark';
  onBack: () => void;
}

export const FundDetailView: React.FC<FundDetailViewProps> = ({
  fundId,
  holding,
  privacy,
  amountUnit,
  resolvedTheme,
  onBack,
}) => {
  const [bundle, setBundle] = useState<FundDetailBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [range, setRange] = useState<FundHistoryRange>('3m');

  const loadDetail = useCallback(
    async (force = false) => {
      setLoading(true);
      try {
        const res = await window.finDockApi.getFundDetail(fundId, force);
        setBundle(res);
      } finally {
        setLoading(false);
      }
    },
    [fundId],
  );

  useEffect(() => {
    void loadDetail(false);
  }, [loadDetail]);

  const est = bundle?.estimate.data ?? null;
  const confirmed = bundle?.confirmedNav.data ?? null;
  const profile = bundle?.profile.data ?? null;
  const history = bundle?.history.data ?? [];
  const fundName = profile?.name || confirmed?.name || est?.name || displayAssetCode(fundId);

  const navBasis = est?.estimatedNav ?? confirmed?.unitNav ?? 0;
  const estimatedValue =
    holding && navBasis > 0 && holding.quantity > 0
      ? holding.quantity * navBasis
      : holding?.holdingAmount ?? 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card-tight" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" className="btn btn-sm" onClick={onBack}>
            <ArrowLeft size={13.5} />
            返回持有统计
          </button>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{fundName}</div>
            <div className="mono text-muted" style={{ fontSize: 11 }}>
              场外公募基金 · {displayAssetCode(fundId)}
            </div>
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void loadDetail(true)} disabled={loading}>
          <RefreshCw size={12.5} className={loading ? 'spin' : ''} />
          强制探测刷新
        </button>
      </div>

      {/* Honest Dual-Basis Cards: Intraday Estimate vs Official Confirmed NAV */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 650 }}>盘中估值（估算口径）</span>
            <span className="badge badge-warning">估算</span>
          </div>
          {est ? (
            <div style={{ marginTop: 10 }}>
              <div className={`tabular ${changeClass(est.estimatedChangePercent)}`} style={{ fontSize: 26, fontWeight: 700 }}>
                {formatNav(est.estimatedNav)}
              </div>
              <div className={`tabular ${changeClass(est.estimatedChangePercent)}`} style={{ fontSize: 13.5, fontWeight: 600 }}>
                {formatPercent(est.estimatedChangePercent)}
              </div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 6 }}>
                观测时间：{formatClockTime(est.observedAtUtc)} · 来源：{est.source}
              </div>
            </div>
          ) : (
            <div className="text-muted" style={{ marginTop: 12, fontSize: 12.5 }}>
              当前暂无可用盘中估算（非交易时段或该基金不发布实时估值，绝不以确认净值冒充）。
            </div>
          )}
        </div>

        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 650 }}>最近确认净值（官方口径）</span>
            <span className="badge badge-accent">{confirmed?.navDate || '--'}</span>
          </div>
          {confirmed ? (
            <div style={{ marginTop: 10 }}>
              <div className="tabular" style={{ fontSize: 26, fontWeight: 700 }}>
                {formatNav(confirmed.unitNav)}
              </div>
              <div style={{ display: 'flex', gap: 14, fontSize: 12.5, marginTop: 2 }}>
                <span className={`tabular ${changeClass(confirmed.dailyChangePercent)}`} style={{ fontWeight: 600 }}>
                  日涨跌 {formatPercent(confirmed.dailyChangePercent)}
                </span>
                <span className="text-secondary tabular">
                  累计净值 {formatNav(confirmed.cumulativeNav)}
                </span>
              </div>
              <div className="text-muted" style={{ fontSize: 11, marginTop: 6 }}>
                净值日期：{confirmed.navDate} · 来源：{confirmed.source}
              </div>
            </div>
          ) : (
            <div className="text-muted" style={{ marginTop: 12, fontSize: 12.5 }}>
              {loading ? '正在拉取确认净值...' : '暂无确认净值记录'}
            </div>
          )}
        </div>

        {holding && (
          <div className="card">
            <span style={{ fontWeight: 650 }}>我的持有</span>
            <div className="quote-metrics-grid" style={{ marginTop: 10, borderTop: 'none', paddingTop: 0 }}>
              <div className="metric-cell">
                <span className="metric-label">持有份额</span>
                <span className="metric-value tabular">
                  {privacy.hideShares ? '****' : holding.quantity.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-label">估算市值</span>
                <span className="metric-value tabular">
                  {privacy.hideAmount ? '****' : formatAmount(estimatedValue, amountUnit)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Historical Confirmed Unit NAV Curve */}
      <FundNavChart
        points={history}
        range={range}
        onRangeChange={setRange}
        resolvedTheme={resolvedTheme}
        height={300}
      />

      {/* Fund Profile Card */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">基金档案资料</span>
          {profile?.profileDate && <span className="text-muted" style={{ fontSize: 11.5 }}>更新日期 {profile.profileDate}</span>}
        </div>
        <div className="quote-metrics-grid" style={{ marginTop: 0, borderTop: 'none', paddingTop: 0 }}>
          <div className="metric-cell">
            <span className="metric-label">基金类型</span>
            <span className="metric-value">{profile?.category ?? '--'}</span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">风险等级</span>
            <span className="metric-value">{profile?.riskLevel ?? '--'}</span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">基金管理人</span>
            <span className="metric-value">{profile?.company ?? '--'}</span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">基金经理</span>
            <span className="metric-value">{profile?.managers.length ? profile.managers.join('、') : '--'}</span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">成立日期</span>
            <span className="metric-value tabular">{profile?.inceptionDate ?? '--'}</span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">最新规模</span>
            <span className="metric-value tabular">
              {profile?.latestScaleYuan ? formatAmount(profile.latestScaleYuan, amountUnit) : '--'}
            </span>
          </div>
        </div>
        {profile?.benchmark && (
          <div style={{ marginTop: 10, fontSize: 12 }} className="text-secondary">
            <span className="text-muted">业绩比较基准：</span>
            {profile.benchmark}
          </div>
        )}
      </div>
    </div>
  );
};
