import React, { useEffect, useState } from 'react';
import {
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderInput,
  FolderOpen,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AmountUnit,
  AppSettings,
  CloudGatewayTestResult,
  DiagnosticLogEntry,
  FontDensity,
  RealtimeStreamStatus,
  ThemeMode,
  UpdateState,
} from '../../shared/types';
import { formatTimeShort } from '../utils/format';

interface SettingsViewProps {
  settings: AppSettings;
  appVersion: string;
  updateState: UpdateState | null;
  streamStatus: RealtimeStreamStatus | null;
  onCheckUpdate: () => Promise<void>;
  onOpenUpdateModal: () => void;
  onRollbackHotUpdate: () => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onDataImported: () => Promise<void>;
  onToast: (type: 'success' | 'danger' | 'info', text: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  appVersion,
  updateState,
  streamStatus,
  onCheckUpdate,
  onOpenUpdateModal,
  onRollbackHotUpdate,
  onUpdateSettings,
  onDataImported,
  onToast,
}) => {
  const [dataDir, setDataDir] = useState('');
  const [logs, setLogs] = useState<DiagnosticLogEntry[]>([]);
  const [lastExportedPath, setLastExportedPath] = useState<string | null>(null);
  const [cloudUrlDraft, setCloudUrlDraft] = useState(settings.cloudApiUrl ?? '');
  const [cloudTokenDraft, setCloudTokenDraft] = useState(settings.cloudApiToken ?? '');
  const [showCloudToken, setShowCloudToken] = useState(false);
  const [cloudTesting, setCloudTesting] = useState(false);
  const [cloudTestResult, setCloudTestResult] = useState<CloudGatewayTestResult | null>(null);
  const isMobileRuntime = ['android', 'ios', 'web'].includes(window.finDockApi.getPlatform());

  useEffect(() => {
    setCloudUrlDraft(settings.cloudApiUrl ?? '');
    setCloudTokenDraft(settings.cloudApiToken ?? '');
  }, [settings.cloudApiUrl, settings.cloudApiToken]);

  const handleSaveCloudConfig = async (enableOverride?: boolean) => {
    const cleanUrl = cloudUrlDraft.trim().replace(/\/+$/, '');
    const cleanToken = cloudTokenDraft.trim();
    const nextEnabled =
      enableOverride !== undefined ? enableOverride : settings.cloudApiEnabled;
    if (nextEnabled && (!cleanUrl || !cleanToken)) {
      onToast('danger', '请先填写私有云端地址与 API Token 再启用加速通道');
      return;
    }
    await onUpdateSettings({
      cloudApiUrl: cleanUrl,
      cloudApiToken: cleanToken,
      cloudApiEnabled: nextEnabled,
    });
    onToast(
      'success',
      nextEnabled ? '已保存并启用私有云端加速通道' : '已保存私有云端配置（当前为本地直连模式）',
    );
  };

  const handleTestCloudGateway = async () => {
    if (!window.finDockApi.testCloudGateway) {
      onToast('danger', '当前核心版本不支持云端通道测试，请升级至最新版本');
      return;
    }
    setCloudTesting(true);
    setCloudTestResult(null);
    try {
      const res = await window.finDockApi.testCloudGateway(
        cloudUrlDraft.trim(),
        cloudTokenDraft.trim(),
      );
      setCloudTestResult(res);
      onToast(res.ok ? 'success' : 'danger', res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '连通性测试失败';
      setCloudTestResult({ ok: false, latencyMs: 0, message: msg });
      onToast('danger', msg);
    } finally {
      setCloudTesting(false);
    }
  };

  const loadDiagnostics = async () => {
    const [dir, entries] = await Promise.all([
      window.finDockApi.getDataDirectory(),
      window.finDockApi.getDiagnostics(),
    ]);
    setDataDir(dir);
    setLogs(entries);
  };

  useEffect(() => {
    void loadDiagnostics();
  }, []);

  const handleExport = async () => {
    try {
      const res = await window.finDockApi.exportBackup();
      if (!res.canceled && res.filePath) {
        setLastExportedPath(res.filePath);
        onToast('success', `备份已保存至 ${res.filePath}`);
      }
    } catch (err) {
      onToast('danger', err instanceof Error ? err.message : '导出备份失败');
    }
  };

  const handleShareBackup = async () => {
    if (!window.finDockApi.shareBackup) return;
    try {
      await window.finDockApi.shareBackup();
    } catch (err) {
      onToast('danger', err instanceof Error ? err.message : '拉起系统分享失败');
    }
  };

  const handleCopyExportPath = async () => {
    if (!lastExportedPath) return;
    try {
      await navigator.clipboard.writeText(lastExportedPath);
      onToast('info', '已复制备份文件路径');
    } catch {
      onToast('info', lastExportedPath);
    }
  };

  const handleImportBackup = async () => {
    try {
      const res = await window.finDockApi.importBackup();
      if (!res.canceled && res.summary) {
        await onDataImported();
        onToast(
          'success',
          `已导入 ${res.summary.sourceLabel}：自选 ${res.summary.watchlistImported}、持仓 ${res.summary.holdingsImported}、指数目录 ${res.summary.catalogImported}`,
        );
      }
    } catch (err) {
      onToast('danger', err instanceof Error ? err.message : '导入备份失败');
    }
  };

  const handleImportLegacyDir = async () => {
    try {
      const res = await window.finDockApi.importLegacyDataDir();
      if (!res.canceled && res.summary) {
        await onDataImported();
        onToast(
          'success',
          `已从历史数据目录导入：自选 ${res.summary.watchlistImported}、持仓 ${res.summary.holdingsImported}、指数目录 ${res.summary.catalogImported}`,
        );
      }
    } catch (err) {
      onToast('danger', err instanceof Error ? err.message : '导入历史数据目录失败');
    }
  };

  const handleClearCache = async () => {
    await window.finDockApi.clearCache();
    await loadDiagnostics();
    onToast('info', '已清空可重建行情缓存（自选、持仓与设置未受影响）');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 820 }}>
      {/* Appearance & Typography */}
      <section>
        <div className="nav-section-label" style={{ paddingLeft: 4 }}>
          外观与排版（Apple HIG 独立明暗语义色系）
        </div>
        <div className="settings-group">
          <div className="settings-row">
            <div>
              <div className="settings-label">外观主题</div>
              <div className="settings-desc">独立设计的浅色与深色语义色阶，A 股保持红涨绿跌</div>
            </div>
            <div className="segmented">
              {(
                [
                  { k: 'system', l: '跟随系统' },
                  { k: 'light', l: '浅色' },
                  { k: 'dark', l: '深色' },
                ] as Array<{ k: ThemeMode; l: string }>
              ).map((item) => (
                <button
                  key={item.k}
                  type="button"
                  className={`segmented-btn ${settings.theme === item.k ? 'active' : ''}`}
                  onClick={() => void onUpdateSettings({ theme: item.k })}
                >
                  {item.l}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">字体密度</div>
              <div className="settings-desc">根据屏幕尺寸和看盘密度微调全局字号</div>
            </div>
            <div className="segmented">
              {(
                [
                  { k: 'compact', l: '紧凑' },
                  { k: 'standard', l: '标准' },
                  { k: 'comfortable', l: '舒适' },
                ] as Array<{ k: FontDensity; l: string }>
              ).map((item) => (
                <button
                  key={item.k}
                  type="button"
                  className={`segmented-btn ${settings.fontDensity === item.k ? 'active' : ''}`}
                  onClick={() => void onUpdateSettings({ fontDensity: item.k })}
                >
                  {item.l}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">金额显示单位</div>
              <div className="settings-desc">控制行情成交额、资金流与持仓市值的展示格式</div>
            </div>
            <div className="segmented">
              {(
                [
                  { k: 'auto', l: '智能 (万/亿)' },
                  { k: 'wan', l: '万元' },
                  { k: 'yuan', l: '元' },
                ] as Array<{ k: AmountUnit; l: string }>
              ).map((item) => (
                <button
                  key={item.k}
                  type="button"
                  className={`segmented-btn ${settings.amountUnit === item.k ? 'active' : ''}`}
                  onClick={() => void onUpdateSettings({ amountUnit: item.k })}
                >
                  {item.l}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Real-Time Streaming & Tiered Refresh */}
      <section>
        <div className="nav-section-label" style={{ paddingLeft: 4 }}>
          实时行情推送与分层防风控刷新
        </div>
        <div className="settings-group">
          <div className="settings-row">
            <div>
              <div className="settings-label" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>焦点标的 SSE 实时推送</span>
                {settings.realtimeStreamEnabled ? (
                  <span className={`badge ${streamStatus?.connected ? 'badge-live' : 'badge-accent'}`}>
                    {streamStatus?.connected
                      ? streamStatus.mode === 'fallback-poll'
                        ? '已开启 · 自动降级刷新'
                        : '已开启 · SSE 推送中'
                      : '已开启 · 看盘时自动连接'}
                  </span>
                ) : (
                  <span className="badge badge-muted">已关闭</span>
                )}
              </div>
              <div className="settings-desc">
                仅对当前打开的 1 只股票 / 指数 / Quick Look 悬浮窗建立单条长连接推送盘口与分时，窗口最小化或托盘隐藏时自动休眠
              </div>
            </div>
            <button
              type="button"
              className={`mac-switch ${settings.realtimeStreamEnabled ? 'on' : ''}`}
              onClick={() =>
                void onUpdateSettings({ realtimeStreamEnabled: !settings.realtimeStreamEnabled })
              }
              aria-label="焦点标的 SSE 实时推送"
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">可视列表批量刷新间隔（L2）</div>
              <div className="settings-desc">
                仅在交易时段刷新当前可见的自选、持仓与成分股列表（单次合并请求）；全市场宏观概览固定 15 秒低频保护防限流
              </div>
            </div>
            <div className="segmented">
              {[3, 5, 10, 15].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className={`segmented-btn ${(settings.listRefreshSeconds || 5) === sec ? 'active' : ''}`}
                  onClick={() => void onUpdateSettings({ listRefreshSeconds: sec })}
                >
                  {sec}秒{sec === 5 ? ' (推荐)' : ''}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Optional Private Cloud Acceleration Gateway (Open Core) */}
      <section>
        <div className="nav-section-label" style={{ paddingLeft: 4 }}>
          私有云端加速通道（可选 · 30 天历史库与防限流代理）
        </div>
        <div className="settings-group">
          <div className="settings-row">
            <div>
              <div className="settings-label" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Cloud size={14} style={{ color: 'var(--accent)' }} />
                <span>启用私有云端加速</span>
                {settings.cloudApiEnabled ? (
                  <span className="badge badge-live">已启用 · 优先走私有云端</span>
                ) : (
                  <span className="badge badge-muted">未启用 · 纯本地直连</span>
                )}
              </div>
              <div className="settings-desc">
                接入自建私有数据服务后，分时成交、30 日主力资金流、龙虎榜、游资轨迹与综合选股将优先从云端秒级读取，断网或异常时自动回退本地公开源
              </div>
            </div>
            <button
              type="button"
              className={`mac-switch ${settings.cloudApiEnabled ? 'on' : ''}`}
              onClick={() => void handleSaveCloudConfig(!settings.cloudApiEnabled)}
              aria-label="启用私有云端加速"
            />
          </div>

          <div
            className="settings-row"
            style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <label className="text-muted" style={{ fontSize: 11.5, fontWeight: 600 }}>
                  云端网关地址（HTTP / HTTPS）
                </label>
                <input
                  className="input input-sm"
                  placeholder="例如 https://api.yourdomain.com 或 http://IP"
                  value={cloudUrlDraft}
                  onChange={(e) => setCloudUrlDraft(e.target.value)}
                  autoComplete="off"
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <label className="text-muted" style={{ fontSize: 11.5, fontWeight: 600 }}>
                  私有 API Token（仅存本机，不写入诊断日志）
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="input input-sm"
                    style={{ flex: 1 }}
                    type={showCloudToken ? 'text' : 'password'}
                    placeholder="填入服务端 API_TOKEN"
                    value={cloudTokenDraft}
                    onChange={(e) => setCloudTokenDraft(e.target.value)}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setShowCloudToken((v) => !v)}
                    title={showCloudToken ? '隐藏密钥' : '显示密钥'}
                    aria-label={showCloudToken ? '隐藏密钥' : '显示密钥'}
                  >
                    {showCloudToken ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => void handleSaveCloudConfig()}
                >
                  保存配置
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={cloudTesting}
                  onClick={() => void handleTestCloudGateway()}
                >
                  <PlugZap size={13} className={cloudTesting ? 'spin' : ''} />
                  {cloudTesting ? '正在检测...' : '测试连通性'}
                </button>
              </div>
              {cloudTestResult && (
                <span
                  className={`badge ${cloudTestResult.ok ? 'badge-live' : 'badge-muted'}`}
                  style={{
                    color: cloudTestResult.ok ? undefined : 'var(--danger, #e53935)',
                    maxWidth: '100%',
                    whiteSpace: 'normal',
                  }}
                >
                  {cloudTestResult.message}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Privacy Defaults */}
      <section>
        <div className="nav-section-label" style={{ paddingLeft: 4 }}>
          持仓隐私保护
        </div>
        <div className="settings-group">
          {(
            [
              { key: 'hideShares', title: '默认隐藏持有份额', desc: '在持有统计与基金详情中隐藏具体股数/份额' },
              { key: 'hideAmount', title: '默认隐藏持有金额', desc: '使用 **** 遮盖单只标的的估算市值' },
              { key: 'hidePnl', title: '默认隐藏当日涨跌额', desc: '仅展示百分比涨跌幅，隐藏具体盈亏金额' },
              { key: 'hideTotal', title: '默认隐藏顶部合计市值', desc: '适合在公开屏幕或会议中看盘' },
            ] as const
          ).map((row) => (
            <div key={row.key} className="settings-row">
              <div>
                <div className="settings-label">{row.title}</div>
                <div className="settings-desc">{row.desc}</div>
              </div>
              <button
                type="button"
                className={`mac-switch ${settings.privacy[row.key] ? 'on' : ''}`}
                onClick={() =>
                  void onUpdateSettings({
                    privacy: { ...settings.privacy, [row.key]: !settings.privacy[row.key] },
                  })
                }
                aria-label={row.title}
              />
            </div>
          ))}
        </div>
      </section>

      {/* Backup & Local History Migration */}
      <section>
        <div className="nav-section-label" style={{ paddingLeft: 4 }}>
          数据备份、历史目录导入与缓存管理
        </div>
        <div className="settings-group">
          <div className="settings-row">
            <div>
              <div className="settings-label">用户数据备份（导出 / 导入）</div>
              <div className="settings-desc">
                支持 FinDock 备份（含 SHA-256 校验）与兼容格式历史 JSON 备份，不含行情缓存与日志
                {isMobileRuntime ? '；Android 导出直接写入公共「下载 / Download / FinDock」目录，卸载重装不丢失' : ''}
              </div>
              {lastExportedPath && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fall)' }}>
                    最近导出路径（文件管理器中可直接查看）：
                  </div>
                  <div
                    className="mono"
                    style={{
                      fontSize: 11.5,
                      color: 'var(--text-primary)',
                      wordBreak: 'break-all',
                      userSelect: 'text',
                    }}
                  >
                    {lastExportedPath}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void handleCopyExportPath()}
                    >
                      <Copy size={12} />
                      复制路径
                    </button>
                    {isMobileRuntime && window.finDockApi.shareBackup && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => void handleShareBackup()}
                      >
                        <Share2 size={12} />
                        转发 / 分享到微信
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm" onClick={() => void handleExport()}>
                <Download size={13} />
                导出备份
              </button>
              {isMobileRuntime && window.finDockApi.shareBackup && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleShareBackup()}
                >
                  <Share2 size={13} />
                  分享备份
                </button>
              )}
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleImportBackup()}>
                <Upload size={13} />
                导入备份
              </button>
            </div>
          </div>

          {!isMobileRuntime && (
            <div className="settings-row">
              <div>
                <div className="settings-label">导入历史本地 data/ 目录</div>
                <div className="settings-desc">
                  只读扫描本地 `watchlist.json`、`portfolio.json` 与 `index-analysis/catalog.v1.json`，绝不修改原目录
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => void handleImportLegacyDir()}>
                <FolderInput size={13} />
                选择历史 data 目录
              </button>
            </div>
          )}

          <div className="settings-row">
            <div>
              <div className="settings-label">本机数据目录</div>
              <div className="settings-desc mono" style={{ wordBreak: 'break-all' }}>
                {dataDir || '--'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {!isMobileRuntime && (
                <button type="button" className="btn btn-sm" onClick={() => void window.finDockApi.openDataDirectory()}>
                  <FolderOpen size={13} />
                  打开目录
                </button>
              )}
              <button type="button" className="btn btn-sm btn-danger" onClick={() => void handleClearCache()}>
                <Trash2 size={13} />
                清理缓存
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Software Updates & Hot Patch */}
      <section>
        <div className="nav-section-label" style={{ paddingLeft: 4 }}>
          版本与热更新（极速热补丁 + 完整安装包）
        </div>
        <div className="settings-group">
          <div className="settings-row">
            <div>
              <div className="settings-label" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>当前版本 v{updateState?.currentVersion || appVersion}</span>
                {updateState?.hotVersion && (
                  <span className="badge badge-accent">
                    热补丁 v{updateState.hotVersion}（内核 v{updateState.coreVersion}）
                  </span>
                )}
                {updateState?.status === 'available' && updateState.latestVersion && (
                  <span className="badge badge-rise">可更新至 v{updateState.latestVersion}</span>
                )}
                {updateState?.status === 'ready' && (
                  <span className="badge badge-fall">更新已就绪</span>
                )}
                {updateState?.status === 'up-to-date' && (
                  <span className="badge badge-muted">已是最新</span>
                )}
              </div>
              <div className="settings-desc">
                支持轻量级 SHA-256 校验热补丁秒级免重装生效，内核升级时自动切换下载完整安装包
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {updateState?.hotVersion && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void onRollbackHotUpdate()}
                >
                  <RotateCcw size={12.5} />
                  回退内置版
                </button>
              )}
              {updateState &&
              ['available', 'downloading', 'ready'].includes(updateState.status) ? (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={onOpenUpdateModal}
                >
                  <Sparkles size={12.5} />
                  {updateState.status === 'ready'
                    ? '立即应用更新'
                    : updateState.status === 'downloading'
                      ? `下载中 ${updateState.downloadProgress}%`
                      : '查看更新详情'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={updateState?.status === 'checking'}
                  onClick={() => void onCheckUpdate()}
                >
                  <RefreshCw
                    size={12.5}
                    className={updateState?.status === 'checking' ? 'spin' : ''}
                  />
                  {updateState?.status === 'checking' ? '检查中...' : '检查更新'}
                </button>
              )}
            </div>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">启动时自动检查新版本</div>
              <div className="settings-desc">
                窗口首帧加载完成后于后台静默检测 GitHub Releases，不阻塞启动速度
              </div>
            </div>
            <button
              type="button"
              className={`mac-switch ${settings.autoCheckUpdate ? 'on' : ''}`}
              onClick={() => void onUpdateSettings({ autoCheckUpdate: !settings.autoCheckUpdate })}
              aria-label="启动时自动检查新版本"
            />
          </div>
        </div>
      </section>

      {/* Diagnostics */}
      <section className="card">
        <div className="card-header">
          <div className="card-title">
            <ShieldCheck size={15} />
            <span>脱敏运行诊断日志</span>
            <span className="badge badge-muted">FinDock v{appVersion}</span>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void loadDiagnostics()}>
            <RefreshCw size={12.5} />
            刷新日志
          </button>
        </div>
        <div className="text-muted" style={{ fontSize: 11.5, marginBottom: 8 }}>
          仅记录接口耗时与错误摘要，绝不记录持有份额、金额或自选列表。FinDock 为纯本地只读工具，不连接券商账户，数据不构成投资建议。
        </div>
        <div
          style={{
            maxHeight: 190,
            overflowY: 'auto',
            background: 'var(--bg-subtle)',
            borderRadius: 'var(--radius-sm)',
            padding: '8px 10px',
            fontFamily: 'var(--font-mono)',
            fontSize: 11,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {logs.length === 0 ? (
            <span className="text-muted">暂无诊断记录</span>
          ) : (
            logs.slice(0, 40).map((entry, idx) => (
              <div key={`${entry.timestamp}-${idx}`} style={{ display: 'flex', gap: 8 }}>
                <span className="text-muted">{formatTimeShort(entry.timestamp)}</span>
                <span
                  style={{
                    fontWeight: 600,
                    color:
                      entry.level === 'error'
                        ? 'var(--rise)'
                        : entry.level === 'warn'
                          ? 'var(--warning)'
                          : 'var(--accent)',
                  }}
                >
                  [{entry.scope}]
                </span>
                <span style={{ color: 'var(--text-secondary)' }}>
                  {entry.message}
                  {entry.durationMs !== undefined ? ` (${entry.durationMs}ms)` : ''}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
