export interface HttpRequestOptions {
  timeoutMs?: number;
  referer?: string;
  maxBytes?: number;
  encoding?: 'utf-8' | 'gbk';
  headers?: Record<string, string>;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

function resolveDefaultFetch(): FetchLike {
  if (typeof window === 'undefined' && typeof process !== 'undefined' && process.versions?.electron) {
    try {
      const dynamicRequire = Function('return require')() as (id: string) => unknown;
      const electron = dynamicRequire('electron') as { net?: { fetch?: FetchLike } };
      if (electron?.net?.fetch) {
        return electron.net.fetch.bind(electron.net);
      }
    } catch {
      // Fallback to global fetch
    }
  }
  return globalThis.fetch.bind(globalThis);
}

export class HttpClient {
  private readonly fetchImpl: FetchLike;

  constructor(fetchImpl?: FetchLike) {
    this.fetchImpl = fetchImpl ?? resolveDefaultFetch();
  }

  async getText(url: string, options: HttpRequestOptions = {}): Promise<string> {
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        ...(options.headers ?? {}),
      };
      if (options.referer) {
        try {
          // Chromium electron.net.fetch enforces strict-origin-when-cross-origin and rejects
          // cross-origin Referer headers with subpaths (net::ERR_BLOCKED_BY_CLIENT).
          headers.Referer = `${new URL(options.referer).origin}/`;
        } catch {
          headers.Referer = options.referer;
        }
      }

      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${new URL(url).hostname}`);
      }

      const contentLengthHeader = response.headers.get('content-length');
      if (contentLengthHeader) {
        const len = Number(contentLengthHeader);
        if (Number.isFinite(len) && len > maxBytes) {
          throw new Error(`Response too large (${len} bytes)`);
        }
      }

      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength > maxBytes) {
        throw new Error(`Response body exceeded limit (${arrayBuffer.byteLength} bytes)`);
      }

      const encoding = options.encoding ?? 'utf-8';
      const decoder = new TextDecoder(encoding, { fatal: false });
      return decoder.decode(arrayBuffer).replace(/^\uFEFF/, '');
    } finally {
      clearTimeout(timer);
    }
  }

  async getJson<T = unknown>(url: string, options: HttpRequestOptions = {}): Promise<T> {
    const text = await this.getText(url, options);
    const trimmed = text.trim();
    if (!trimmed) {
      throw new Error('Empty JSON response');
    }
    // Some EastMoney JSONP endpoints wrap payloads in callback(...)
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      return JSON.parse(trimmed) as T;
    }
    const startIdx = trimmed.indexOf('(');
    const endIdx = trimmed.lastIndexOf(')');
    if (startIdx > 0 && endIdx > startIdx) {
      const inner = trimmed.slice(startIdx + 1, endIdx).trim();
      return JSON.parse(inner) as T;
    }
    throw new Error('Unexpected non-JSON payload');
  }
}

export function buildEastMoneyHostVariants(url: string): string[] {
  if (url.startsWith('https://push2.eastmoney.com/')) {
    const rest = url.slice('https://push2.eastmoney.com/'.length);
    return [
      url,
      `https://82.push2.eastmoney.com/${rest}`,
      `https://33.push2.eastmoney.com/${rest}`,
    ];
  }
  if (url.startsWith('https://push2his.eastmoney.com/')) {
    const rest = url.slice('https://push2his.eastmoney.com/'.length);
    return [
      `https://82.push2his.eastmoney.com/${rest}`,
      `https://33.push2his.eastmoney.com/${rest}`,
      `https://66.push2his.eastmoney.com/${rest}`,
      url,
    ];
  }
  return [url];
}
