import { GlobalRegion } from '../types';

const MUTUAL_FUND_PREFIX = 'fund:';
const INDEX_PREFIX = 'index:';
const GLOBAL_PREFIX = 'global:';

// Markets whose ticker symbols are canonically uppercase (US, US OTC Pink Sheets, UK, Germany)
const UPPERCASE_TICKER_MARKETS = new Set([105, 106, 107, 153, 155, 185]);
const FUTURES_MARKETS = new Set([101, 102, 103, 104, 112, 113, 114, 115, 130, 131, 142, 220, 225]);
const FX_MARKETS = new Set([119, 120, 133]);

function normalizeMarketTicker(marketStr: string, rawCode: string): string {
  const m = Number(marketStr);
  const trimmed = rawCode.trim();
  return UPPERCASE_TICKER_MARKETS.has(m) ? trimmed.toUpperCase() : trimmed;
}

export function isSixDigitCode(code: string | null | undefined): code is string {
  return typeof code === 'string' && /^\d{6}$/.test(code);
}

export function normalizeAshareCode(code: string | null | undefined): string | null {
  const value = code?.trim();
  if (!isSixDigitCode(value)) {
    return null;
  }
  const first = value[0];
  return ['0', '1', '2', '3', '5', '6', '8', '9'].includes(first) ? value : null;
}

export function isListedFundCode(code: string | null | undefined): boolean {
  const normalized = normalizeAshareCode(code);
  return normalized !== null && (normalized[0] === '1' || normalized[0] === '5');
}

export function makeMutualFundId(code: string): string {
  return `${MUTUAL_FUND_PREFIX}${code}`;
}

export function makeGlobalStockId(market: number | string, code: string): string {
  const marketStr = String(market).trim();
  return `${GLOBAL_PREFIX}${marketStr}.${normalizeMarketTicker(marketStr, code)}`;
}

export function makeIndexId(secId: string): string {
  return `${INDEX_PREFIX}${secId.trim()}`;
}

export function isMutualFundId(identifier: string | null | undefined): boolean {
  return typeof identifier === 'string' && identifier.toLowerCase().startsWith(MUTUAL_FUND_PREFIX);
}

export function isGlobalStockId(identifier: string | null | undefined): boolean {
  return typeof identifier === 'string' && identifier.toLowerCase().startsWith(GLOBAL_PREFIX);
}

export function isIndexId(identifier: string | null | undefined): boolean {
  return typeof identifier === 'string' && identifier.toLowerCase().startsWith(INDEX_PREFIX);
}

export function displayAssetCode(identifier: string): string {
  if (isMutualFundId(identifier)) {
    return identifier.slice(MUTUAL_FUND_PREFIX.length);
  }
  if (isIndexId(identifier)) {
    const rest = identifier.slice(INDEX_PREFIX.length);
    const dot = rest.indexOf('.');
    return dot >= 0 ? rest.slice(dot + 1) : rest;
  }
  if (isGlobalStockId(identifier)) {
    const rest = identifier.slice(GLOBAL_PREFIX.length);
    const dot = rest.indexOf('.');
    return dot >= 0 ? rest.slice(dot + 1) : rest;
  }
  return identifier;
}

export function tryGetGlobalSecId(identifier: string | null | undefined): string | null {
  const value = identifier?.trim();
  if (!value || !isGlobalStockId(value)) return null;
  const rest = value.slice(GLOBAL_PREFIX.length);
  if (/^\d{1,3}\.[A-Za-z0-9._-]{1,24}$/.test(rest)) {
    const dot = rest.indexOf('.');
    const market = rest.slice(0, dot);
    const code = normalizeMarketTicker(market, rest.slice(dot + 1));
    return `${market}.${code}`;
  }
  return null;
}

export function tryGetIndexSecId(code: string | null | undefined): string | null {
  const value = code?.trim();
  if (!value) return null;
  if (isIndexId(value)) {
    const rest = value.slice(INDEX_PREFIX.length);
    if (/^\d{1,3}\.[A-Za-z0-9._-]{1,24}$/.test(rest)) {
      return rest;
    }
    return null;
  }
  if (/^(0|1|2|100|124)\.[A-Za-z0-9._-]{2,20}$/.test(value)) {
    return value;
  }
  return null;
}

export function normalizeAssetIdentifier(identifier: string | null | undefined): string | null {
  const value = identifier?.trim();
  if (!value) {
    return null;
  }
  if (isMutualFundId(value)) {
    const fundCode = value.slice(MUTUAL_FUND_PREFIX.length);
    return isSixDigitCode(fundCode) ? makeMutualFundId(fundCode) : null;
  }
  if (isGlobalStockId(value)) {
    const secId = tryGetGlobalSecId(value);
    return secId ? `${GLOBAL_PREFIX}${secId}` : null;
  }
  if (isIndexId(value)) {
    const secId = tryGetIndexSecId(value);
    return secId ? `${INDEX_PREFIX}${secId}` : null;
  }
  return normalizeAshareCode(value);
}

export function toEastMoneySecId(code: string): string {
  const globalSecId = tryGetGlobalSecId(code);
  if (globalSecId) return globalSecId;
  const indexSecId = tryGetIndexSecId(code);
  if (indexSecId) return indexSecId;
  const normalized = normalizeAshareCode(code);
  if (!normalized) {
    throw new Error(`Invalid asset code: ${code}`);
  }
  const market =
    normalized.startsWith('920')
      ? '0'
      : normalized.startsWith('11') ||
          normalized[0] === '5' ||
          normalized[0] === '6' ||
          normalized[0] === '9'
        ? '1'
        : '0';
  return `${market}.${normalized}`;
}

export function toTencentSymbol(secIdOrCode: string): string {
  const trimmed = secIdOrCode.trim();
  const dot = trimmed.indexOf('.');
  if (dot >= 0 && dot + 1 < trimmed.length) {
    const market = trimmed.slice(0, dot);
    const code = trimmed.slice(dot + 1);
    return market === '1' ? `sh${code}` : `sz${code}`;
  }
  if (trimmed.startsWith('920') || trimmed.startsWith('8') || trimmed.startsWith('4')) {
    return `bj${trimmed}`;
  }
  if (trimmed.startsWith('6') || trimmed.startsWith('5') || trimmed.startsWith('9')) {
    return `sh${trimmed}`;
  }
  return `sz${trimmed}`;
}

export interface AssetMarketMeta {
  label: string;
  currency: string;
  currencySymbol: string;
  region: GlobalRegion;
  isGlobal: boolean;
  priceDecimals?: number;
}

export function getAssetMarketMeta(identifier: string): AssetMarketMeta {
  if (isMutualFundId(identifier)) {
    return { label: '场外基金', currency: 'CNY', currencySymbol: '¥', region: 'cn', isGlobal: false };
  }
  if (isIndexId(identifier)) {
    const secId = tryGetIndexSecId(identifier) ?? '';
    const found = ALL_WORLD_INDEX_CATALOG.find((x) => x.secId === secId);
    if (found) {
      return {
        label: found.region === 'cn' ? 'A股指数' : '国际指数',
        currency: '点',
        currencySymbol: '',
        region: found.region,
        isGlobal: found.region !== 'cn',
      };
    }
    const mkt = Number(secId.split('.')[0]);
    const isIntl = mkt === 100 || mkt === 124;
    return {
      label: isIntl ? '国际指数' : '指数',
      currency: '点',
      currencySymbol: '',
      region: isIntl ? 'americas' : 'cn',
      isGlobal: isIntl,
    };
  }
  if (isGlobalStockId(identifier)) {
    const secId = tryGetGlobalSecId(identifier) ?? '';
    const dot = secId.indexOf('.');
    const market = Number(dot >= 0 ? secId.slice(0, dot) : secId);
    const code = dot >= 0 ? secId.slice(dot + 1) : '';
    if (market === 105 || market === 106 || market === 107) {
      return { label: '美股', currency: 'USD', currencySymbol: '$', region: 'americas', isGlobal: true };
    }
    if (market === 153) {
      return { label: '美股粉单', currency: 'USD', currencySymbol: '$', region: 'americas', isGlobal: true };
    }
    if (market === 116 || market === 128) {
      return { label: '港股', currency: 'HKD', currencySymbol: 'HK$', region: 'apac', isGlobal: true };
    }
    if (market === 155) {
      return { label: '英股', currency: 'GBP', currencySymbol: '£', region: 'europe', isGlobal: true };
    }
    if (market === 176) {
      return { label: '日股', currency: 'JPY', currencySymbol: '¥', region: 'apac', isGlobal: true };
    }
    if (market === 177) {
      return { label: '韩股', currency: 'KRW', currencySymbol: '₩', region: 'apac', isGlobal: true };
    }
    if (market === 178) {
      return { label: '台股', currency: 'TWD', currencySymbol: 'NT$', region: 'apac', isGlobal: true };
    }
    if (market === 185) {
      return { label: '德股', currency: 'EUR', currencySymbol: '€', region: 'europe', isGlobal: true };
    }
    if (market === 122) {
      return { label: '现货', currency: 'USD', currencySymbol: '$', region: 'americas', isGlobal: true };
    }
    if (FX_MARKETS.has(market)) {
      return {
        label: '外汇',
        currency: '',
        currencySymbol: '',
        region: 'americas',
        isGlobal: true,
        priceDecimals: 4,
      };
    }
    if (FUTURES_MARKETS.has(market)) {
      return { label: '期货', currency: '', currencySymbol: '', region: 'americas', isGlobal: true };
    }
    if (market === 1) {
      if (code.startsWith('900')) {
        return { label: '沪B', currency: 'USD', currencySymbol: '$', region: 'cn', isGlobal: true, priceDecimals: 3 };
      }
      if (code.startsWith('11')) {
        return { label: '沪债/转债', currency: 'CNY', currencySymbol: '¥', region: 'cn', isGlobal: false, priceDecimals: 3 };
      }
      return { label: '沪市', currency: 'CNY', currencySymbol: '¥', region: 'cn', isGlobal: false };
    }
    if (market === 0) {
      if (code.startsWith('200')) {
        return { label: '深B', currency: 'HKD', currencySymbol: 'HK$', region: 'cn', isGlobal: true };
      }
      if (code.startsWith('12')) {
        return { label: '深债/转债', currency: 'CNY', currencySymbol: '¥', region: 'cn', isGlobal: false, priceDecimals: 3 };
      }
      if (code.startsWith('4') || code.startsWith('8')) {
        return { label: '新三板', currency: 'CNY', currencySymbol: '¥', region: 'cn', isGlobal: false };
      }
      return { label: '深市', currency: 'CNY', currencySymbol: '¥', region: 'cn', isGlobal: false };
    }
    return { label: '国际市场', currency: '', currencySymbol: '', region: 'americas', isGlobal: true };
  }
  if (isListedFundCode(identifier)) {
    return { label: '场内基金', currency: 'CNY', currencySymbol: '¥', region: 'cn', isGlobal: false };
  }
  return { label: 'A股', currency: 'CNY', currencySymbol: '¥', region: 'cn', isGlobal: false };
}

export interface WorldIndexCatalogItem {
  secId: string;
  code: string;
  fallbackName: string;
  region: GlobalRegion;
  country: string;
}

export const MAJOR_INDEX_SECIDS: ReadonlyArray<WorldIndexCatalogItem> = [
  { secId: '1.000001', code: '000001', fallbackName: '上证指数', region: 'cn', country: '中国' },
  { secId: '0.399001', code: '399001', fallbackName: '深证成指', region: 'cn', country: '中国' },
  { secId: '0.399006', code: '399006', fallbackName: '创业板指', region: 'cn', country: '中国' },
  { secId: '1.000688', code: '000688', fallbackName: '科创50', region: 'cn', country: '中国' },
  { secId: '1.000300', code: '000300', fallbackName: '沪深300', region: 'cn', country: '中国' },
  { secId: '1.000016', code: '000016', fallbackName: '上证50', region: 'cn', country: '中国' },
  { secId: '1.000905', code: '000905', fallbackName: '中证500', region: 'cn', country: '中国' },
  { secId: '1.000852', code: '000852', fallbackName: '中证1000', region: 'cn', country: '中国' },
  { secId: '1.000680', code: '000680', fallbackName: '科创综指', region: 'cn', country: '中国' },
  { secId: '1.000510', code: '000510', fallbackName: '中证A500', region: 'cn', country: '中国' },
];

export const GLOBAL_INDEX_CATALOG: ReadonlyArray<WorldIndexCatalogItem> = [
  // 美洲 Americas (7)
  { secId: '100.DJIA', code: 'DJIA', fallbackName: '道琼斯', region: 'americas', country: '美国' },
  { secId: '100.SPX', code: 'SPX', fallbackName: '标普500', region: 'americas', country: '美国' },
  { secId: '100.NDX', code: 'NDX', fallbackName: '纳斯达克', region: 'americas', country: '美国' },
  { secId: '100.NDX100', code: 'NDX100', fallbackName: '纳斯达克100', region: 'americas', country: '美国' },
  { secId: '100.TSX', code: 'TSX', fallbackName: '加拿大S&P/TSX', region: 'americas', country: '加拿大' },
  { secId: '100.BVSP', code: 'BVSP', fallbackName: '巴西BOVESPA', region: 'americas', country: '巴西' },
  { secId: '100.MXX', code: 'MXX', fallbackName: '墨西哥BOLSA', region: 'americas', country: '墨西哥' },

  // 亚太与港台 APAC & HK/TW (11)
  { secId: '100.HSI', code: 'HSI', fallbackName: '恒生指数', region: 'apac', country: '中国香港' },
  { secId: '124.HSTECH', code: 'HSTECH', fallbackName: '恒生科技指数', region: 'apac', country: '中国香港' },
  { secId: '100.HSCEI', code: 'HSCEI', fallbackName: '国企指数', region: 'apac', country: '中国香港' },
  { secId: '100.N225', code: 'N225', fallbackName: '日经225', region: 'apac', country: '日本' },
  { secId: '100.KS11', code: 'KS11', fallbackName: '韩国KOSPI', region: 'apac', country: '韩国' },
  { secId: '100.TWII', code: 'TWII', fallbackName: '台湾加权', region: 'apac', country: '中国台湾' },
  { secId: '100.SENSEX', code: 'SENSEX', fallbackName: '印度孟买SENSEX', region: 'apac', country: '印度' },
  { secId: '100.STI', code: 'STI', fallbackName: '富时新加坡海峡时报', region: 'apac', country: '新加坡' },
  { secId: '100.AS51', code: 'AS51', fallbackName: '澳大利亚标普200', region: 'apac', country: '澳大利亚' },
  { secId: '100.VNINDEX', code: 'VNINDEX', fallbackName: '越南胡志明', region: 'apac', country: '越南' },
  { secId: '100.JKSE', code: 'JKSE', fallbackName: '印尼雅加达综合', region: 'apac', country: '印尼' },

  // 欧洲 Europe (9)
  { secId: '100.FTSE', code: 'FTSE', fallbackName: '英国富时100', region: 'europe', country: '英国' },
  { secId: '100.GDAXI', code: 'GDAXI', fallbackName: '德国DAX30', region: 'europe', country: '德国' },
  { secId: '100.FCHI', code: 'FCHI', fallbackName: '法国CAC40', region: 'europe', country: '法国' },
  { secId: '100.SX5E', code: 'SX5E', fallbackName: '欧洲斯托克50', region: 'europe', country: '欧元区' },
  { secId: '100.SSMI', code: 'SSMI', fallbackName: '瑞士SMI', region: 'europe', country: '瑞士' },
  { secId: '100.AEX', code: 'AEX', fallbackName: '荷兰AEX', region: 'europe', country: '荷兰' },
  { secId: '100.IBEX', code: 'IBEX', fallbackName: '西班牙IBEX35', region: 'europe', country: '西班牙' },
  { secId: '100.MIB', code: 'MIB', fallbackName: '富时意大利MIB', region: 'europe', country: '意大利' },
  { secId: '100.RTS', code: 'RTS', fallbackName: '俄罗斯RTS', region: 'europe', country: '俄罗斯' },
];

export const ALL_WORLD_INDEX_CATALOG: ReadonlyArray<WorldIndexCatalogItem> = [
  ...MAJOR_INDEX_SECIDS,
  ...GLOBAL_INDEX_CATALOG,
];

export const CURATED_US_LEADERS: ReadonlyArray<string> = [
  'global:105.AAPL',
  'global:105.NVDA',
  'global:105.MSFT',
  'global:105.GOOGL',
  'global:105.AMZN',
  'global:105.META',
  'global:105.TSLA',
  'global:105.AVGO',
  'global:106.TSM',
  'global:106.LLY',
  'global:106.JPM',
  'global:107.SPY',
  'global:105.QQQ',
];

export const CURATED_HK_LEADERS: ReadonlyArray<string> = [
  'global:116.00700',
  'global:116.09988',
  'global:116.03690',
  'global:116.01810',
  'global:116.01211',
  'global:116.00941',
  'global:116.01398',
  'global:116.00939',
  'global:116.00005',
  'global:116.00883',
  'global:116.09618',
  'global:116.09999',
];

export const CURATED_CHINA_ADR: ReadonlyArray<string> = [
  'global:106.BABA',
  'global:105.PDD',
  'global:105.JD',
  'global:105.NTES',
  'global:105.BIDU',
  'global:105.LI',
  'global:106.NIO',
  'global:106.XPEV',
  'global:105.FUTU',
  'global:105.BILI',
  'global:105.TCOM',
  'global:106.BEKE',
];
