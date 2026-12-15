import React, { useMemo, useState } from 'react';
import { ExternalLink, Globe, Newspaper, RefreshCw, Search } from 'lucide-react';
import { DatasetResult, MarketNewsItem } from '../../shared/types';
import { formatTimeShort } from '../utils/format';

interface NewsViewProps {
  newsResult: DatasetResult<MarketNewsItem[]> | null;
  loading: boolean;
  onRefresh: () => void;
}

type NewsFilter = 'all' | 'finance' | 'domestic' | 'international';

export const NewsView: React.FC<NewsViewProps> = ({ newsResult, loading, onRefresh }) => {
  const [filter, setFilter] = useState<NewsFilter>('all');
  const [keyword, setKeyword] = useState('');

  const items = newsResult?.data ?? [];

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'finance' && !item.isFinancial) return false;
      if (filter === 'domestic' && item.isInternational) return false;
      if (filter === 'international' && !item.isInternational) return false;
      if (kw && !item.title.toLowerCase().includes(kw) && !item.summary.toLowerCase().includes(kw)) {
        return false;
      }
      return true;
    });
  }, [items, filter, keyword]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card-tight" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div className="segmented">
          {(
            [
              { key: 'all', label: '全部消息' },
              { key: 'finance', label: '财经快讯' },
              { key: 'domestic', label: '国内动态' },
              { key: 'international', label: '国际局势' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`segmented-btn ${filter === tab.key ? 'active' : ''}`}
              onClick={() => setFilter(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ position: 'relative', width: 210 }}>
            <Search
              size={13.5}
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
              style={{ paddingLeft: 28 }}
              placeholder="筛选标题或摘要..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>
          <button type="button" className="btn btn-sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={12.5} className={loading ? 'spin' : ''} />
            刷新
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card empty-state">
          <Newspaper size={26} />
          <span>{loading ? '正在聚合东方财富快讯与公开 RSS 新闻...' : '当前筛选条件下暂无消息'}</span>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filtered.map((item) => (
            <div
              key={item.id}
              className="card-tight"
              style={{
                cursor: 'pointer',
                borderLeft: item.isFinancial ? '3px solid var(--rise)' : '3px solid transparent',
              }}
              onClick={() => void window.finDockApi.openExternalUrl(item.url)}
              title="点击在默认浏览器中打开原文"
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {item.isFinancial && <span className="badge badge-rise">财经</span>}
                    {item.isInternational && (
                      <span className="badge badge-accent">
                        <Globe size={10.5} />
                        国际
                      </span>
                    )}
                    {!item.isFinancial && !item.isInternational && (
                      <span className="badge badge-muted">{item.category}</span>
                    )}
                    <span style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--text-primary)' }}>
                      {item.title}
                    </span>
                  </div>
                  {item.summary && (
                    <p
                      className="text-secondary"
                      style={{
                        fontSize: 12,
                        lineHeight: 1.55,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {item.summary}
                    </p>
                  )}
                  <div className="text-muted tabular" style={{ fontSize: 11, display: 'flex', gap: 12 }}>
                    <span>{item.source}</span>
                    <span>{formatTimeShort(item.publishedAt)}</span>
                  </div>
                </div>
                <ExternalLink size={14} className="text-muted" style={{ flexShrink: 0, marginTop: 2 }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
