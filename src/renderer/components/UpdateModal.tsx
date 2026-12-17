import React from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { UpdateState } from '../../shared/types';

interface UpdateModalProps {
  state: UpdateState;
  platform?: string;
  onClose: () => void;
  onCheck: () => Promise<void>;
  onDownload: () => Promise<void>;
  onApply: () => Promise<void>;
  onIgnoreVersion: (version: string) => Promise<void>;
  onRollback: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  state,
  platform,
  onClose,
  onCheck,
  onDownload,
  onApply,
  onIgnoreVersion,
  onRollback,
}) => {
  const isDownloading = state.status === 'downloading';
  const isChecking = state.status === 'checking';
  const isReady = state.status === 'ready';
  const hasUpdate = state.status === 'available' || isDownloading || isReady;
  const isMobile = platform === 'android' || platform === 'ios' || platform === 'web';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={16} style={{ color: 'var(--accent)' }} />
            <span style={{ fontWeight: 650, fontSize: 14 }}>
              {hasUpdate && state.latestVersion
                ? `发现新版本 v${state.latestVersion}`
                : 'FinDock 版本与热更新'}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Version & Mode Summary */}
          <div
            className="card-tight"
            style={{
              background: 'var(--bg-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-muted mono">当前 v{state.currentVersion}</span>
              {state.hotVersion && (
                <span className="badge badge-accent">热补丁生效中（内核 v{state.coreVersion}）</span>
              )}
              {state.latestVersion && hasUpdate && (
                <>
                  <span className="text-muted">→</span>
                  <span className="badge badge-rise mono">最新 v{state.latestVersion}</span>
                </>
              )}
            </div>

            {hasUpdate && (
              <span className={`badge ${state.mode === 'hot' ? 'badge-accent' : 'badge-warning'}`}>
                {state.mode === 'hot'
                  ? '极速热更新 · 秒级生效'
                  : isMobile
                    ? 'Android 签名直装包 (APK)'
                    : state.mode === 'installer'
                      ? '完整安装包升级'
                      : '前往 Release 下载'}
              </span>
            )}
          </div>

          {/* Status Feedback */}
          {state.status === 'up-to-date' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
              <CheckCircle2 size={16} className="text-fall" />
              <span>当前已是最新版本 v{state.currentVersion}。</span>
            </div>
          )}

          {state.error && (
            <div
              className="card-tight"
              style={{
                background: 'var(--rise-soft)',
                color: 'var(--rise)',
                fontSize: 12.5,
              }}
            >
              {state.error}
            </div>
          )}

          {/* Release Notes */}
          {hasUpdate && (
            <div>
              <div className="text-muted" style={{ fontSize: 11.5, marginBottom: 6 }}>
                更新内容{state.assetName ? ` · 资产 ${state.assetName}` : ''}
                {state.assetSize ? ` (${formatBytes(state.assetSize)})` : ''}
              </div>
              <div
                style={{
                  maxHeight: 170,
                  overflowY: 'auto',
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-subtle)',
                  fontSize: 12.5,
                  lineHeight: 1.65,
                  whiteSpace: 'pre-wrap',
                  color: 'var(--text-secondary)',
                }}
              >
                {state.releaseNotes || '包含新功能升级、性能优化与稳定性改进。'}
              </div>
              {isMobile && state.mode !== 'hot' && (
                <div className="text-muted" style={{ fontSize: 11.5, marginTop: 6 }}>
                  提示：点击下方按钮拉起浏览器下载 APK，下载完成后点击系统通知栏即可直接覆盖安装，自选股与持仓数据完整保留。
                </div>
              )}
              {isMobile && state.mode === 'hot' && (
                <div className="text-muted" style={{ fontSize: 11.5, marginTop: 6 }}>
                  提示：本次更新仅需下载约 280 KB 前端热补丁，校验通过后应用内秒级重载生效，无需重新安装 APK。
                </div>
              )}
            </div>
          )}

          {/* Download Progress Bar */}
          {(isDownloading || isReady) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div
                className="tabular"
                style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}
              >
                <span>
                  {isReady
                    ? state.mode === 'hot'
                      ? '热更新包校验通过（SHA-256），随时可一键重载生效'
                      : '安装包下载完成，点击下方按钮立即启动安装'
                    : '正在下载更新包...'}
                </span>
                <span style={{ fontWeight: 650 }}>
                  {state.downloadProgress}%
                  {state.totalBytes > 0
                    ? ` (${formatBytes(state.downloadedBytes)} / ${formatBytes(state.totalBytes)})`
                    : ''}
                </span>
              </div>
              <div
                style={{
                  height: 7,
                  borderRadius: 99,
                  background: 'var(--bg-segmented)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.max(4, Math.min(100, state.downloadProgress))}%`,
                    height: '100%',
                    borderRadius: 99,
                    background: isReady ? 'var(--fall)' : 'var(--accent)',
                    transition: 'width 160ms ease',
                  }}
                />
              </div>
            </div>
          )}

          {/* Footer Action Buttons */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
              paddingTop: 6,
            }}
          >
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => void window.finDockApi.openExternalUrl(state.releaseUrl)}
              >
                <ExternalLink size={12.5} />
                查看 Release
              </button>
              {state.hotVersion && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => void onRollback()}
                  title="恢复到安装包自带的原始内置版本"
                >
                  <RotateCcw size={12.5} />
                  回退内置版
                </button>
              )}
              {state.status === 'available' && state.latestVersion && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => void onIgnoreVersion(state.latestVersion!)}
                >
                  忽略此版本
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              {(!hasUpdate || state.status === 'error') && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={isChecking}
                  onClick={() => void onCheck()}
                >
                  <RefreshCw size={12.5} className={isChecking ? 'spin' : ''} />
                  {isChecking ? '检查中...' : '重新检查'}
                </button>
              )}

              {state.status === 'available' && state.mode !== 'none' && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => void onDownload()}
                >
                  <Download size={12.5} />
                  {state.mode === 'hot'
                    ? '立即热更新'
                    : isMobile
                      ? '下载新版 APK'
                      : '下载安装包'}
                </button>
              )}

              {isDownloading && (
                <button type="button" className="btn btn-sm btn-primary" disabled>
                  <RefreshCw size={12.5} className="spin" />
                  下载中 {state.downloadProgress}%
                </button>
              )}

              {isReady && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => void onApply()}
                >
                  <Sparkles size={12.5} />
                  {state.mode === 'hot'
                    ? '立即热重载生效'
                    : isMobile
                      ? '再次下载 APK'
                      : '立即启动安装'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
