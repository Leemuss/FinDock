import React from 'react';
import {
  BarChart3,
  CandlestickChart,
  Compass,
  Database,
  Filter,
  Flame,
  Globe,
  LayoutGrid,
  LineChart,
  Monitor,
  Moon,
  Newspaper,
  Settings,
  Star,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import { AppPage, ThemeMode } from '../../shared/types';

interface MobileNavBarProps {
  page: AppPage;
  moreOpen: boolean;
  onToggleMore: (open: boolean) => void;
  onSelectPage: (page: AppPage) => void;
  theme: ThemeMode;
  onCycleTheme: () => void;
  statusLabel: string;
  isLive: boolean;
}

const PRIMARY_MOBILE_TABS: ReadonlyArray<{
  key: AppPage;
  label: string;
  icon: React.ComponentType<{ size?: number | string }>;
}> = [
  { key: 'overview', label: '概览', icon: BarChart3 },
  { key: 'screener', label: '选股', icon: Filter },
  { key: 'daily-data', label: '每日', icon: Database },
  { key: 'watchlist', label: '自选', icon: Star },
];

const MORE_MOBILE_PAGES: ReadonlyArray<{
  key: AppPage;
  label: string;
  desc: string;
  icon: React.ComponentType<{ size?: number | string }>;
}> = [
  { key: 'smart-money', label: '游资追踪', desc: '活跃游资、胜率回测与机构席位', icon: Flame },
  { key: 'global', label: '全球市场', desc: '27 国际股指与美港股', icon: Globe },
  { key: 'news', label: '实时消息', desc: '7×24 财经快讯聚合', icon: Newspaper },
  { key: 'indices', label: '指数行情', desc: '37 股指 14 周期 K 线', icon: CandlestickChart },
  { key: 'index-analysis', label: '指数分析', desc: 'H00922 ±1.5σ 通道', icon: LineChart },
  { key: 'security-analysis', label: '个股分析', desc: '局部通道与阶段观察', icon: Compass },
  { key: 'holdings', label: '持有统计', desc: '市值盈亏与隐私掩码', icon: Wallet },
  { key: 'settings', label: '应用设置', desc: '主题、刷新、备份与致谢', icon: Settings },
];

const PRIMARY_KEYS = new Set<AppPage>(PRIMARY_MOBILE_TABS.map((t) => t.key));

export const MobileNavBar: React.FC<MobileNavBarProps> = ({
  page,
  moreOpen,
  onToggleMore,
  onSelectPage,
  theme,
  onCycleTheme,
  statusLabel,
  isLive,
}) => {
  const isMoreActive = moreOpen || !PRIMARY_KEYS.has(page);

  return (
    <>
      {moreOpen && (
        <div
          className="mobile-more-backdrop"
          onClick={() => onToggleMore(false)}
          role="dialog"
          aria-modal="true"
        >
          <div className="mobile-more-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="mobile-more-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontWeight: 700, fontSize: 15 }}>全部功能模块</span>
                <span className="badge badge-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span className={isLive ? 'live-pulse-dot' : 'status-dot idle'} />
                  {statusLabel}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onCycleTheme}
                  title="切换深浅主题"
                >
                  {theme === 'system' ? (
                    <Monitor size={13} />
                  ) : theme === 'light' ? (
                    <Sun size={13} />
                  ) : (
                    <Moon size={13} />
                  )}
                  <span>{theme === 'system' ? '跟随系统' : theme === 'light' ? '浅色' : '深色'}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onToggleMore(false)}
                  aria-label="关闭菜单"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="mobile-more-grid">
              {MORE_MOBILE_PAGES.map((item) => {
                const Icon = item.icon;
                const active = page === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`mobile-more-tile ${active ? 'active' : ''}`}
                    onClick={() => {
                      onSelectPage(item.key);
                      onToggleMore(false);
                    }}
                  >
                    <Icon size={18} />
                    <span className="mobile-more-tile-title">{item.label}</span>
                    <span className="mobile-more-tile-desc">{item.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <nav className="mobile-bottom-nav" aria-label="移动底部导航">
        {PRIMARY_MOBILE_TABS.map((item) => {
          const Icon = item.icon;
          const active = !moreOpen && page === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={`mobile-nav-btn ${active ? 'active' : ''}`}
              onClick={() => {
                onToggleMore(false);
                onSelectPage(item.key);
              }}
            >
              <Icon size={19} />
              <span>{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          className={`mobile-nav-btn ${isMoreActive ? 'active' : ''}`}
          onClick={() => onToggleMore(!moreOpen)}
        >
          <LayoutGrid size={19} />
          <span>更多</span>
        </button>
      </nav>
    </>
  );
};
