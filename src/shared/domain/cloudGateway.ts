import type {
  AppSettings,
  CloudGatewayTestResult,
  DatasetResult,
} from '../types';
import type { HttpClient } from '../../main/httpClient';
import type { DiagnosticLogger } from '../../main/logger';

export function normalizeCloudGatewayUrl(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export interface CloudGatewaySettingsSnapshot {
  enabled: boolean;
  url: string;
  token: string;
}

/**
 * Open-Core optional private cloud acceleration gateway client.
 * - Defaults to disabled when unconfigured (no private IP or credentials bundled).
 * - Never writes API tokens to diagnostic logs.
 * - Any failure returns null so callers transparently fall back to local public feeds.
 */
export class CloudGatewayClient {
  private readonly getConfig: () => CloudGatewaySettingsSnapshot;
  private cooldownUntil = 0;

  constructor(
    private readonly http: HttpClient,
    getSettings: () => Pick<AppSettings, 'cloudApiEnabled' | 'cloudApiUrl' | 'cloudApiToken'>,
    private readonly logger?: Pick<DiagnosticLogger, 'info' | 'warn'>,
  ) {
    this.getConfig = () => {
      const s = getSettings();
      return {
        enabled: Boolean(s.cloudApiEnabled),
        url: normalizeCloudGatewayUrl(s.cloudApiUrl),
        token: (s.cloudApiToken ?? '').trim(),
      };
    };
  }

  isActive(): boolean {
    const cfg = this.getConfig();
    if (!cfg.enabled || !cfg.url || !cfg.token) return false;
    if (Date.now() < this.cooldownUntil) return false;
    return true;
  }

  resetCooldown(): void {
    this.cooldownUntil = 0;
  }

  async fetchDataset<T>(pathAndQuery: string, timeoutMs = 6500): Promise<DatasetResult<T> | null> {
    if (!this.isActive()) return null;
    const cfg = this.getConfig();
    const targetUrl = `${cfg.url}${pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`}`;

    try {
      const doc = await this.http.getJson<{
        ok?: boolean;
        data?: T;
        meta?: DatasetResult<T>['meta'];
      }>(targetUrl, {
        timeoutMs,
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'X-FinDock-Token': cfg.token,
        },
      });
      if (!doc || doc.ok !== true || doc.data === undefined) {
        return null;
      }
      return {
        data: doc.data,
        meta: doc.meta ?? {
          freshness: 'live',
          source: 'cloud.gateway',
          observedAt: new Date().toISOString(),
        },
      };
    } catch (err) {
      // Brief 15s cooldown on connection errors so local fallback activates smoothly without double timeouts
      this.cooldownUntil = Date.now() + 15_000;
      const msg = err instanceof Error ? err.message : String(err);
      this.logger?.warn('cloud', `Cloud gateway fallback (${pathAndQuery.split('?')[0]}): ${msg}`);
      return null;
    }
  }

  async testConnection(rawUrl: string, rawToken: string): Promise<CloudGatewayTestResult> {
    const baseUrl = normalizeCloudGatewayUrl(rawUrl);
    const token = (rawToken ?? '').trim();
    if (!baseUrl) {
      return {
        ok: false,
        latencyMs: 0,
        message: '请输入合法的 HTTP 或 HTTPS 服务器地址',
      };
    }
    if (!token) {
      return {
        ok: false,
        latencyMs: 0,
        message: '请输入私有云端 API Token',
      };
    }

    const started = Date.now();
    try {
      const health = await this.http.getJson<Record<string, unknown>>(`${baseUrl}/health`, {
        timeoutMs: 6500,
      });
      if (!health || health.ok !== true) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          message: '服务器 /health 未返回正常状态',
        };
      }

      const stats = await this.http.getJson<{
        ok?: boolean;
        data?: {
          retentionDays?: number;
          totalSizeMb?: number;
          counts?: Record<string, unknown>;
        };
      }>(`${baseUrl}/api/v1/stats`, {
        timeoutMs: 6500,
        headers: {
          Authorization: `Bearer ${token}`,
          'X-FinDock-Token': token,
        },
      });

      const latencyMs = Date.now() - started;
      if (!stats || stats.ok !== true || !stats.data) {
        return {
          ok: false,
          latencyMs,
          message: 'Token 鉴权未通过，请检查 API Token 是否正确',
        };
      }

      this.resetCooldown();
      const counts = stats.data.counts ?? {};
      const snapshotRows = Number(counts.snapshotCount ?? health.snapshotRows ?? 0);
      const lhbRows = Number(counts.lhbCount ?? health.lhbRows ?? 0);
      const capitalFlowRows = Number(counts.capitalFlowCount ?? health.capitalFlowRows ?? 0);
      const retentionDays = Number(stats.data.retentionDays ?? health.retentionDays ?? 30);
      const totalSizeMb = Number(stats.data.totalSizeMb ?? 0);
      const latestTradeDate = String(
        counts.snapshotLatest ?? health.latestTradeDate ?? '--',
      );

      this.logger?.info(
        'cloud',
        `Cloud gateway verified (${latencyMs}ms, db=up, retention=${retentionDays}d, size=${totalSizeMb}MB)`,
      );
      return {
        ok: true,
        latencyMs,
        retentionDays,
        totalSizeMb,
        latestTradeDate,
        snapshotRows,
        capitalFlowRows,
        lhbRows,
        message: `连接成功 (${latencyMs}ms) · 保留 ${retentionDays} 天 · 最新交易日 ${latestTradeDate} · 占用 ${totalSizeMb} MB`,
      };
    } catch (err) {
      const latencyMs = Date.now() - started;
      const msg = err instanceof Error ? err.message : String(err);
      const friendly = msg.includes('HTTP 401')
        ? 'API Token 鉴权失败（HTTP 401），请核对密钥'
        : `连接失败：${msg}`;
      this.logger?.warn('cloud', `Cloud gateway test failed (${latencyMs}ms): ${msg}`);
      return {
        ok: false,
        latencyMs,
        message: friendly,
      };
    }
  }
}
