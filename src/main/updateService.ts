import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { UpdateMode, UpdateState } from '../shared/types';
import {
  compareVersions,
  FINDOCK_LATEST_RELEASE_API,
  FINDOCK_RELEASES_PAGE_URL,
  FINDOCK_STATIC_VERSION_URL,
  normalizeSemver,
  NormalizedReleaseInfo,
  parseGitHubReleasePayload,
  parseStaticVersionManifest,
  ReleaseAssetDescriptor,
} from '../shared/domain/versionCheck';
import { DiagnosticLogger } from './logger';
import { writeAtomicJson } from './storageService';

export { compareVersions, normalizeSemver };

const RELEASES_PAGE_URL = FINDOCK_RELEASES_PAGE_URL;
const LATEST_RELEASE_API = FINDOCK_LATEST_RELEASE_API;

export type GitHubReleaseAsset = ReleaseAssetDescriptor;

export interface GitHubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  assets?: GitHubReleaseAsset[];
}

export interface HotBundleManifest {
  version: string;
  minCoreVersion: string;
  builtAtUtc: string;
  sha256: string;
  files: Record<string, string>; // relative path under renderer -> base64 content
}

export interface ActiveHotPatchRecord {
  version: string;
  coreVersion: string;
  sha256: string;
  installedAtUtc: string;
}

export function computeHotFilesSha256(files: Record<string, string>): string {
  const hash = crypto.createHash('sha256');
  const sortedKeys = Object.keys(files).sort();
  for (const key of sortedKeys) {
    hash.update(key, 'utf-8');
    hash.update('\0', 'utf-8');
    hash.update(files[key], 'utf-8');
    hash.update('\n', 'utf-8');
  }
  return hash.digest('hex').toLowerCase();
}

export function selectHotBundleAsset(assets: GitHubReleaseAsset[]): GitHubReleaseAsset | null {
  return (
    assets.find((a) => /^findock-hot-bundle-.*\.json\.gz$/i.test(a.name)) ??
    assets.find((a) => /^findock-hot-bundle-.*\.json$/i.test(a.name)) ??
    null
  );
}

export function selectPlatformInstallerAsset(
  assets: GitHubReleaseAsset[],
  platform: NodeJS.Platform,
  arch: string,
): GitHubReleaseAsset | null {
  if (platform === 'win32') {
    return (
      assets.find((a) => /FinDock-Setup-.*\.exe$/i.test(a.name)) ??
      assets.find((a) => /FinDock-Portable-.*\.exe$/i.test(a.name)) ??
      null
    );
  }
  if (platform === 'darwin') {
    const prefer = arch === 'arm64' ? 'arm64' : 'x64';
    return (
      assets.find((a) => new RegExp(`mac-${prefer}\\.dmg$`, 'i').test(a.name)) ??
      assets.find((a) => /\.dmg$/i.test(a.name)) ??
      assets.find((a) => new RegExp(`mac-${prefer}\\.zip$`, 'i').test(a.name)) ??
      null
    );
  }
  return null;
}

export function isSafeRelativeBundlePath(relPath: string): boolean {
  if (!relPath || relPath.startsWith('/') || relPath.startsWith('\\') || /^[a-zA-Z]:/.test(relPath)) {
    return false;
  }
  const normalized = path.posix.normalize(relPath.replace(/\\/g, '/'));
  if (normalized === '.' || normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    return false;
  }
  return true;
}

export async function verifyAndExtractHotBundle(
  rawBuffer: Buffer,
  isGzip: boolean,
  targetDir: string,
): Promise<HotBundleManifest> {
  const jsonText = isGzip ? zlib.gunzipSync(rawBuffer).toString('utf-8') : rawBuffer.toString('utf-8');
  const parsed = JSON.parse(jsonText) as Partial<HotBundleManifest>;
  if (
    !parsed ||
    typeof parsed.version !== 'string' ||
    typeof parsed.minCoreVersion !== 'string' ||
    typeof parsed.sha256 !== 'string' ||
    !parsed.files ||
    typeof parsed.files !== 'object'
  ) {
    throw new Error('热更新包格式无效。');
  }

  const files = parsed.files as Record<string, string>;
  const fileEntries = Object.entries(files);
  if (fileEntries.length === 0 || !('index.html' in files)) {
    throw new Error('热更新包缺少入口文件 index.html。');
  }

  const computed = computeHotFilesSha256(files);
  if (computed !== parsed.sha256.toLowerCase()) {
    throw new Error('热更新包 SHA-256 校验失败，已拒绝应用。');
  }

  for (const [relPath] of fileEntries) {
    if (!isSafeRelativeBundlePath(relPath)) {
      throw new Error(`热更新包包含非法路径: ${relPath}`);
    }
  }

  const stagingDir = `${targetDir}.staging-${Date.now()}`;
  await fsp.rm(stagingDir, { recursive: true, force: true });
  await fsp.mkdir(stagingDir, { recursive: true });

  try {
    const resolvedStageRoot = path.resolve(stagingDir);
    for (const [relPath, b64] of fileEntries) {
      const dest = path.resolve(stagingDir, relPath);
      if (!dest.startsWith(resolvedStageRoot + path.sep)) {
        throw new Error(`越界写入拦截: ${relPath}`);
      }
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await fsp.writeFile(dest, Buffer.from(b64, 'base64'));
    }

    await fsp.rm(targetDir, { recursive: true, force: true });
    await fsp.rename(stagingDir, targetDir);
  } catch (err) {
    await fsp.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }

  return {
    version: normalizeSemver(parsed.version),
    minCoreVersion: normalizeSemver(parsed.minCoreVersion),
    builtAtUtc: parsed.builtAtUtc ?? new Date().toISOString(),
    sha256: computed,
    files,
  };
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

function resolveFetch(): FetchLike {
  try {
    // Prefer Electron net.fetch inside main process so Windows/macOS system proxy is honored automatically
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { net?: { fetch?: FetchLike } };
    if (electron?.net?.fetch) {
      return electron.net.fetch.bind(electron.net);
    }
  } catch {
    // Fallback outside Electron (Vitest / Node CLI)
  }
  return globalThis.fetch.bind(globalThis);
}

export class UpdateService {
  private readonly hotDir: string;
  private readonly downloadDir: string;
  private readonly activeManifestPath: string;
  private state: UpdateState;
  private pendingHotAsset: GitHubReleaseAsset | null = null;
  private pendingInstallerAsset: GitHubReleaseAsset | null = null;
  private stagedHotRecord: ActiveHotPatchRecord | null = null;
  private checkInFlight: Promise<UpdateState> | null = null;
  private downloadInFlight: Promise<UpdateState> | null = null;

  constructor(
    private readonly userDataDir: string,
    private readonly coreVersion: string,
    private readonly logger: DiagnosticLogger,
    private readonly onStateChange?: (state: UpdateState) => void,
    private readonly getMirrorBaseUrl?: () => string,
  ) {
    this.hotDir = path.join(userDataDir, 'hot-updates');
    this.downloadDir = path.join(userDataDir, 'updates');
    this.activeManifestPath = path.join(this.hotDir, 'active.json');

    const active = this.readValidActiveHotPatch();
    this.state = {
      status: 'idle',
      currentVersion: active ? active.version : normalizeSemver(coreVersion),
      coreVersion: normalizeSemver(coreVersion),
      hotVersion: active ? active.version : null,
      latestVersion: null,
      mode: 'none',
      releaseNotes: '',
      publishedAt: null,
      releaseUrl: RELEASES_PAGE_URL,
      assetName: null,
      assetSize: null,
      downloadProgress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      downloadedFilePath: null,
      error: null,
      checkedAtUtc: null,
    };
  }

  private emit(patch: Partial<UpdateState>): UpdateState {
    this.state = { ...this.state, ...patch };
    this.onStateChange?.(this.getState());
    return this.getState();
  }

  getState(): UpdateState {
    return { ...this.state };
  }

  private readValidActiveHotPatch(): ActiveHotPatchRecord | null {
    try {
      if (!fs.existsSync(this.activeManifestPath)) return null;
      const raw = JSON.parse(fs.readFileSync(this.activeManifestPath, 'utf-8')) as Partial<ActiveHotPatchRecord>;
      if (!raw || typeof raw.version !== 'string' || typeof raw.coreVersion !== 'string') {
        return null;
      }
      // If user installed a newer base binary >= hot version, retire stale hot patch automatically
      if (
        normalizeSemver(raw.coreVersion) !== normalizeSemver(this.coreVersion) ||
        compareVersions(raw.version, this.coreVersion) <= 0
      ) {
        fs.rmSync(this.activeManifestPath, { force: true });
        return null;
      }
      const entry = path.join(this.hotDir, normalizeSemver(raw.version), 'index.html');
      if (!fs.existsSync(entry)) {
        fs.rmSync(this.activeManifestPath, { force: true });
        return null;
      }
      return {
        version: normalizeSemver(raw.version),
        coreVersion: normalizeSemver(raw.coreVersion),
        sha256: String(raw.sha256 ?? ''),
        installedAtUtc: String(raw.installedAtUtc ?? ''),
      };
    } catch {
      return null;
    }
  }

  getActiveRendererEntry(builtInHtmlPath: string): { filePath: string; isHotPatch: boolean; version: string } {
    const active = this.readValidActiveHotPatch();
    if (active) {
      return {
        filePath: path.join(this.hotDir, active.version, 'index.html'),
        isHotPatch: true,
        version: active.version,
      };
    }
    return {
      filePath: builtInHtmlPath,
      isHotPatch: false,
      version: normalizeSemver(this.coreVersion),
    };
  }

  private async fetchLatestReleaseInfo(): Promise<NormalizedReleaseInfo> {
    const fetchFn = resolveFetch();
    // Optional user-configured private cloud hot-update mirror (fast domestic HTTPS)
    const mirrorBase = (this.getMirrorBaseUrl?.() ?? '').trim().replace(/\/+$/, '');
    if (mirrorBase) {
      try {
        const mirrorRes = await fetchFn(`${mirrorBase}/hot/version.json`, {
          headers: {
            Accept: 'application/json',
            'User-Agent': `FinDock/${this.state.currentVersion}`,
          },
        });
        if (mirrorRes.ok) {
          const mirrorRaw = (await mirrorRes.json()) as Record<string, unknown>;
          const parsedMirror = parseStaticVersionManifest(mirrorRaw);
          if (parsedMirror) {
            return { ...parsedMirror, source: 'cloud-mirror' };
          }
        }
      } catch {
        // Silently fall through to GitHub Releases API
      }
    }

    let apiError = '';
    try {
      const res = await fetchFn(LATEST_RELEASE_API, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `FinDock/${this.state.currentVersion}`,
        },
      });
      if (!res.ok) {
        throw new Error(`GitHub Release 接口返回 HTTP ${res.status}`);
      }
      const raw = (await res.json()) as Record<string, unknown>;
      const parsed = parseGitHubReleasePayload(raw);
      if (parsed) return parsed;
      throw new Error('未解析到有效发布版本号');
    } catch (err) {
      apiError = err instanceof Error ? err.message : String(err);
      this.logger.warn('update', `GitHub API release check failed, trying static manifest: ${apiError}`);
    }

    const fallbackRes = await fetchFn(FINDOCK_STATIC_VERSION_URL, {
      headers: {
        Accept: 'application/json',
        'User-Agent': `FinDock/${this.state.currentVersion}`,
      },
    });
    if (!fallbackRes.ok) {
      throw new Error(apiError || `官网版本清单返回 HTTP ${fallbackRes.status}`);
    }
    const manifestRaw = (await fallbackRes.json()) as Record<string, unknown>;
    const parsedManifest = parseStaticVersionManifest(manifestRaw);
    if (!parsedManifest) {
      throw new Error(apiError || '官网版本清单格式无效');
    }
    return parsedManifest;
  }

  async checkForUpdates(manual = false): Promise<UpdateState> {
    if (this.checkInFlight) return this.checkInFlight;

    this.checkInFlight = (async () => {
      this.emit({ status: 'checking', error: null });
      const started = Date.now();
      try {
        const release = await this.fetchLatestReleaseInfo();
        const latestVer = release.version;
        const assets = release.assets;
        const hotAsset = selectHotBundleAsset(assets);
        const installerAsset = selectPlatformInstallerAsset(assets, process.platform, process.arch);

        this.pendingHotAsset = hotAsset;
        this.pendingInstallerAsset = installerAsset;
        this.stagedHotRecord = null;

        const hasNewer = compareVersions(latestVer, this.state.currentVersion) > 0;
        const hotCompatible =
          !release.minCoreVersion ||
          compareVersions(this.state.coreVersion, release.minCoreVersion) >= 0;
        const mode: UpdateMode = !hasNewer
          ? 'none'
          : hotAsset && hotCompatible
            ? 'hot'
            : installerAsset
              ? 'installer'
              : 'none';
        const chosenAsset = mode === 'hot' ? hotAsset : mode === 'installer' ? installerAsset : null;

        this.logger.info(
          'update',
          `Checked latest=${latestVer} current=${this.state.currentVersion} mode=${mode} source=${release.source} (manual=${manual})`,
          Date.now() - started,
        );

        return this.emit({
          status: hasNewer ? 'available' : 'up-to-date',
          latestVersion: latestVer,
          mode,
          releaseNotes: release.releaseNotes,
          publishedAt: release.publishedAt,
          releaseUrl: release.releaseUrl || RELEASES_PAGE_URL,
          assetName: chosenAsset?.name ?? null,
          assetSize: chosenAsset?.size ?? null,
          downloadProgress: 0,
          downloadedBytes: 0,
          totalBytes: chosenAsset?.size ?? 0,
          downloadedFilePath: null,
          error: null,
          checkedAtUtc: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn('update', `Check failed: ${msg}`);
        return this.emit({
          status: manual ? 'error' : 'idle',
          error: manual ? `检查更新失败：${msg}` : null,
          checkedAtUtc: new Date().toISOString(),
        });
      } finally {
        this.checkInFlight = null;
      }
    })();

    return this.checkInFlight;
  }

  private async streamDownloadBuffer(url: string, expectedSize: number): Promise<Buffer> {
    const fetchFn = resolveFetch();
    const res = await fetchFn(url, {
      headers: { 'User-Agent': `FinDock/${this.state.currentVersion}` },
      redirect: 'follow',
    });
    if (!res.ok) {
      throw new Error(`下载失败 (HTTP ${res.status})`);
    }
    const total = Number(res.headers.get('content-length')) || expectedSize || 0;
    if (!res.body) {
      const buf = Buffer.from(await res.arrayBuffer());
      this.emit({ downloadProgress: 100, downloadedBytes: buf.length, totalBytes: buf.length });
      return buf;
    }

    const reader = res.body.getReader();
    const chunks: Buffer[] = [];
    let received = 0;
    let lastEmit = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(Buffer.from(value));
        received += value.byteLength;
        const now = Date.now();
        if (now - lastEmit > 120) {
          lastEmit = now;
          const pct = total > 0 ? Math.min(99, Math.round((received / total) * 100)) : 50;
          this.emit({ downloadProgress: pct, downloadedBytes: received, totalBytes: total });
        }
      }
    }

    const combined = Buffer.concat(chunks);
    this.emit({
      downloadProgress: 100,
      downloadedBytes: combined.length,
      totalBytes: total || combined.length,
    });
    return combined;
  }

  async downloadUpdate(): Promise<UpdateState> {
    if (this.downloadInFlight) return this.downloadInFlight;

    this.downloadInFlight = (async () => {
      try {
        if (this.state.mode === 'hot' && this.pendingHotAsset) {
          const asset = this.pendingHotAsset;
          this.emit({
            status: 'downloading',
            downloadProgress: 0,
            downloadedBytes: 0,
            totalBytes: asset.size,
            assetName: asset.name,
            error: null,
          });
          const rawBuf = await this.streamDownloadBuffer(asset.browser_download_url, asset.size);
          const targetVer = this.state.latestVersion || 'latest';
          const targetDir = path.join(this.hotDir, targetVer);
          const manifest = await verifyAndExtractHotBundle(
            rawBuf,
            asset.name.toLowerCase().endsWith('.gz'),
            targetDir,
          );

          // Check whether the hot bundle requires a newer Electron/main core binary
          if (compareVersions(manifest.minCoreVersion, this.state.coreVersion) > 0) {
            await fsp.rm(targetDir, { recursive: true, force: true }).catch(() => {});
            if (this.pendingInstallerAsset) {
              this.logger.info(
                'update',
                `Hot bundle requires core >= ${manifest.minCoreVersion}; switching to full installer`,
              );
              this.emit({
                mode: 'installer',
                assetName: this.pendingInstallerAsset.name,
                assetSize: this.pendingInstallerAsset.size,
              });
              return await this.downloadInstallerAsset(this.pendingInstallerAsset);
            }
            throw new Error(
              `此版本包含底层内核升级（需基础版本 >= v${manifest.minCoreVersion}），请前往 Release 页面下载完整安装包。`,
            );
          }

          this.stagedHotRecord = {
            version: manifest.version,
            coreVersion: this.state.coreVersion,
            sha256: manifest.sha256,
            installedAtUtc: new Date().toISOString(),
          };
          this.logger.info('update', `Hot update v${manifest.version} verified and staged`);
          return this.emit({
            status: 'ready',
            downloadProgress: 100,
            downloadedFilePath: path.join(targetDir, 'index.html'),
            error: null,
          });
        }

        if (this.pendingInstallerAsset) {
          return await this.downloadInstallerAsset(this.pendingInstallerAsset);
        }

        throw new Error('未找到适用于当前系统的更新包，请点击前往 Release 页面手动下载。');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn('update', `Download failed: ${msg}`);
        return this.emit({
          status: 'error',
          error: msg,
        });
      } finally {
        this.downloadInFlight = null;
      }
    })();

    return this.downloadInFlight;
  }

  private async downloadInstallerAsset(asset: GitHubReleaseAsset): Promise<UpdateState> {
    this.emit({
      status: 'downloading',
      mode: 'installer',
      assetName: asset.name,
      assetSize: asset.size,
      downloadProgress: 0,
      downloadedBytes: 0,
      totalBytes: asset.size,
      error: null,
    });
    const rawBuf = await this.streamDownloadBuffer(asset.browser_download_url, asset.size);
    await fsp.mkdir(this.downloadDir, { recursive: true });
    const safeName = path.basename(asset.name);
    const dest = path.join(this.downloadDir, safeName);
    const tmp = `${dest}.${Date.now()}.tmp`;
    await fsp.writeFile(tmp, rawBuf);
    await fsp.rename(tmp, dest);
    this.logger.info('update', `Installer downloaded: ${safeName} (${rawBuf.length} bytes)`);
    return this.emit({
      status: 'ready',
      mode: 'installer',
      downloadProgress: 100,
      downloadedFilePath: dest,
      error: null,
    });
  }

  async applyHotUpdate(reloadRenderer: (indexHtmlPath: string) => Promise<void>): Promise<{
    applied: boolean;
    message: string;
  }> {
    if (this.state.mode !== 'hot' || !this.stagedHotRecord || !this.state.downloadedFilePath) {
      return { applied: false, message: '暂无已就绪的热更新补丁。' };
    }
    await writeAtomicJson(this.activeManifestPath, this.stagedHotRecord);
    const ver = this.stagedHotRecord.version;
    const entry = this.state.downloadedFilePath;
    this.stagedHotRecord = null;
    this.emit({
      status: 'up-to-date',
      currentVersion: ver,
      hotVersion: ver,
      mode: 'none',
      downloadProgress: 100,
      error: null,
    });
    await reloadRenderer(entry);
    this.logger.info('update', `Activated hot update v${ver}`);
    return { applied: true, message: `已热更新至 v${ver} 并即时生效` };
  }

  async rollbackHotUpdate(reloadBuiltIn: () => Promise<void>): Promise<UpdateState> {
    await fsp.rm(this.activeManifestPath, { force: true }).catch(() => {});
    this.stagedHotRecord = null;
    const next = this.emit({
      status: 'idle',
      currentVersion: this.state.coreVersion,
      hotVersion: null,
      mode: 'none',
      downloadedFilePath: null,
      error: null,
    });
    await reloadBuiltIn();
    this.logger.info('update', `Rolled back to built-in v${this.state.coreVersion}`);
    return next;
  }
}
