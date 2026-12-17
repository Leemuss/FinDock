export const FINDOCK_GITHUB_OWNER = 'Leemuss';
export const FINDOCK_GITHUB_REPO = 'FinDock';
export const FINDOCK_RELEASES_PAGE_URL = `https://github.com/${FINDOCK_GITHUB_OWNER}/${FINDOCK_GITHUB_REPO}/releases`;
export const FINDOCK_LATEST_RELEASE_API = `https://api.github.com/repos/${FINDOCK_GITHUB_OWNER}/${FINDOCK_GITHUB_REPO}/releases/latest`;
export const FINDOCK_STATIC_VERSION_URL = `https://${FINDOCK_GITHUB_OWNER.toLowerCase()}.github.io/${FINDOCK_GITHUB_REPO}/version.json`;

export interface ReleaseAssetDescriptor {
  name: string;
  browser_download_url: string;
  size: number;
}

export interface NormalizedReleaseInfo {
  version: string;
  minCoreVersion: string | null;
  publishedAt: string | null;
  releaseUrl: string;
  releaseNotes: string;
  assets: ReleaseAssetDescriptor[];
  source: 'cloud-mirror' | 'github-api' | 'static-manifest';
}

export function normalizeSemver(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

export function compareVersions(a: string, b: string): number {
  const pa = normalizeSemver(a)
    .split(/[.+-]/)
    .slice(0, 3)
    .map((n) => Number.parseInt(n, 10) || 0);
  const pb = normalizeSemver(b)
    .split(/[.+-]/)
    .slice(0, 3)
    .map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export function selectHotBundleAsset(
  assets: ReleaseAssetDescriptor[],
): ReleaseAssetDescriptor | null {
  return (
    assets.find((a) => /^findock-hot-bundle-.*\.json\.gz$/i.test(a.name)) ??
    assets.find((a) => /^findock-hot-bundle-.*\.json$/i.test(a.name)) ??
    null
  );
}

export function selectAndroidApkAsset(
  assets: ReleaseAssetDescriptor[],
): ReleaseAssetDescriptor | null {
  return (
    assets.find((a) => /FinDock-.*-android\.apk$/i.test(a.name)) ??
    assets.find((a) => /\.apk$/i.test(a.name)) ??
    null
  );
}

export function parseGitHubReleasePayload(
  raw: Record<string, unknown>,
): NormalizedReleaseInfo | null {
  const tag = typeof raw.tag_name === 'string' ? raw.tag_name : typeof raw.name === 'string' ? raw.name : '';
  const version = normalizeSemver(tag);
  if (!version) return null;

  const rawAssets = Array.isArray(raw.assets) ? (raw.assets as Record<string, unknown>[]) : [];
  const assets: ReleaseAssetDescriptor[] = rawAssets
    .filter(
      (a) =>
        a &&
        typeof a.name === 'string' &&
        typeof a.browser_download_url === 'string' &&
        a.name.trim().length > 0,
    )
    .map((a) => ({
      name: String(a.name),
      browser_download_url: String(a.browser_download_url),
      size: Number(a.size) || 0,
    }));

  return {
    version,
    minCoreVersion: null,
    publishedAt: typeof raw.published_at === 'string' ? raw.published_at : null,
    releaseUrl: typeof raw.html_url === 'string' && raw.html_url ? raw.html_url : FINDOCK_RELEASES_PAGE_URL,
    releaseNotes: typeof raw.body === 'string' ? raw.body.trim() : '',
    assets,
    source: 'github-api',
  };
}

export function parseStaticVersionManifest(
  raw: Record<string, unknown>,
): NormalizedReleaseInfo | null {
  const version = normalizeSemver(typeof raw.version === 'string' ? raw.version : '');
  if (!version) return null;

  const assetsObj = raw.assets && typeof raw.assets === 'object' ? (raw.assets as Record<string, unknown>) : {};
  const assets: ReleaseAssetDescriptor[] = [];
  for (const val of Object.values(assetsObj)) {
    if (!val || typeof val !== 'object') continue;
    const rec = val as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const url = typeof rec.url === 'string' ? rec.url.trim() : '';
    if (name && url) {
      assets.push({
        name,
        browser_download_url: url,
        size: Number(rec.size) || 0,
      });
    }
  }

  return {
    version,
    minCoreVersion: typeof raw.minCoreVersion === 'string' ? normalizeSemver(raw.minCoreVersion) : null,
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt : null,
    releaseUrl:
      typeof raw.releaseUrl === 'string' && raw.releaseUrl
        ? raw.releaseUrl
        : `${FINDOCK_RELEASES_PAGE_URL}/tag/v${version}`,
    releaseNotes: typeof raw.releaseNotes === 'string' ? raw.releaseNotes.trim() : '',
    assets,
    source: 'static-manifest',
  };
}
