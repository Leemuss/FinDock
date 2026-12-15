const MUTUAL_FUND_PREFIX = 'fund:';
const INDEX_PREFIX = 'index:';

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

export function isMutualFundId(identifier: string | null | undefined): boolean {
  return typeof identifier === 'string' && identifier.toLowerCase().startsWith(MUTUAL_FUND_PREFIX);
}

export function displayAssetCode(identifier: string): string {
  if (isMutualFundId(identifier)) {
    return identifier.slice(MUTUAL_FUND_PREFIX.length);
  }
  if (identifier.toLowerCase().startsWith(INDEX_PREFIX)) {
    const rest = identifier.slice(INDEX_PREFIX.length);
    const dot = rest.indexOf('.');
    return dot >= 0 ? rest.slice(dot + 1) : rest;
  }
  return identifier;
}

export function normalizeAssetIdentifier(identifier: string | null | undefined): string | null {
  const value = identifier?.trim();
  if (!value) {
    return null;
  }
  if (value.toLowerCase().startsWith(MUTUAL_FUND_PREFIX)) {
    const fundCode = value.slice(MUTUAL_FUND_PREFIX.length);
    return isSixDigitCode(fundCode) ? makeMutualFundId(fundCode) : null;
  }
  return normalizeAshareCode(value);
}

export function tryGetIndexSecId(code: string | null | undefined): string | null {
  const value = code?.trim();
  if (!value) return null;
  if (value.toLowerCase().startsWith(INDEX_PREFIX)) {
    const rest = value.slice(INDEX_PREFIX.length);
    if (/^[012]\.\d{6}$/.test(rest) || /^[012]\.[A-Za-z0-9]{4,10}$/.test(rest)) {
      return rest;
    }
    return null;
  }
  if (/^[012]\.\d{6}$/.test(value)) {
    return value;
  }
  return null;
}

export function toEastMoneySecId(code: string): string {
  const indexSecId = tryGetIndexSecId(code);
  if (indexSecId) return indexSecId;
  const normalized = normalizeAshareCode(code);
  if (!normalized) {
    throw new Error(`Invalid A-share code: ${code}`);
  }
  const market = normalized[0] === '5' || normalized[0] === '6' || normalized[0] === '9' ? '1' : '0';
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
  if (trimmed.startsWith('6') || trimmed.startsWith('5') || trimmed.startsWith('9')) {
    return `sh${trimmed}`;
  }
  if (trimmed.startsWith('8') || trimmed.startsWith('4')) {
    return `bj${trimmed}`;
  }
  return `sz${trimmed}`;
}

export const MAJOR_INDEX_SECIDS: ReadonlyArray<{ secId: string; code: string; fallbackName: string }> = [
  { secId: '1.000001', code: '000001', fallbackName: '上证指数' },
  { secId: '0.399001', code: '399001', fallbackName: '深证成指' },
  { secId: '0.399006', code: '399006', fallbackName: '创业板指' },
  { secId: '1.000688', code: '000688', fallbackName: '科创50' },
  { secId: '1.000300', code: '000300', fallbackName: '沪深300' },
  { secId: '1.000016', code: '000016', fallbackName: '上证50' },
  { secId: '1.000905', code: '000905', fallbackName: '中证500' },
  { secId: '1.000852', code: '000852', fallbackName: '中证1000' },
  { secId: '1.000680', code: '000680', fallbackName: '科创综指' },
  { secId: '1.000510', code: '000510', fallbackName: '中证A500' },
];
