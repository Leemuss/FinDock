import { AmountUnit } from '../../shared/types';

export function formatPrice(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value === 0) {
    return '--';
  }
  return value.toFixed(digits);
}

export function formatNav(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return '--';
  }
  return value.toFixed(4);
}

export function formatSigned(value: number | null | undefined, digits = 2, suffix = ''): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '--';
  }
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}${suffix}`;
}

export function formatPercent(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '--';
  }
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}%`;
}

export function formatRatioPercent(ratio: number | null | undefined, digits = 2): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) {
    return '--';
  }
  return formatPercent(ratio * 100, digits);
}

export function formatAmount(
  yuan: number | null | undefined,
  unit: AmountUnit = 'auto',
  signed = false,
): string {
  if (yuan === null || yuan === undefined || !Number.isFinite(yuan)) {
    return '--';
  }
  const sign = signed && yuan > 0 ? '+' : yuan < 0 ? '-' : '';
  const abs = Math.abs(yuan);

  if (unit === 'yuan') {
    return `${sign}${abs.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}元`;
  }
  if (unit === 'wan') {
    return `${sign}${(abs / 1e4).toFixed(2)}万`;
  }
  if (abs >= 1e8) {
    return `${sign}${(abs / 1e8).toFixed(2)}亿`;
  }
  if (abs >= 1e4) {
    return `${sign}${(abs / 1e4).toFixed(2)}万`;
  }
  return `${sign}${abs.toFixed(2)}`;
}

export function formatVolume(vol: number | null | undefined, unit = ''): string {
  if (vol === null || vol === undefined || !Number.isFinite(vol) || vol <= 0) {
    return '--';
  }
  if (vol >= 1e8) return `${(vol / 1e8).toFixed(2)}亿${unit}`;
  if (vol >= 1e4) return `${(vol / 1e4).toFixed(2)}万${unit}`;
  return `${Math.round(vol).toLocaleString('zh-CN')}${unit}`;
}

export function formatPeRatio(pe: number | null | undefined): string {
  if (pe === null || pe === undefined || !Number.isFinite(pe)) {
    return '--';
  }
  if (pe < 0) {
    return '亏损';
  }
  return pe.toFixed(2);
}

export function priceVsPrevClass(
  value: number | null | undefined,
  previousClose: number | null | undefined,
): 'text-rise' | 'text-fall' | 'text-flat' {
  if (
    value === null ||
    value === undefined ||
    previousClose === null ||
    previousClose === undefined ||
    !Number.isFinite(value) ||
    !Number.isFinite(previousClose) ||
    value <= 0 ||
    previousClose <= 0
  ) {
    return 'text-flat';
  }
  return changeClass(value - previousClose);
}

export function formatBeijingTimestamp(iso: string | null | undefined): string {
  const dt = iso ? new Date(iso) : new Date();
  if (Number.isNaN(dt.getTime())) return '--';
  const bj = new Date(dt.getTime() + 8 * 3600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(bj.getUTCMonth() + 1)}-${pad(bj.getUTCDate())} ${pad(bj.getUTCHours())}:${pad(bj.getUTCMinutes())}:${pad(bj.getUTCSeconds())}`;
}

export function formatTimeShort(iso: string | null | undefined): string {
  if (!iso) return '--';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '--';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function formatClockTime(iso: string | null | undefined): string {
  if (!iso) return '--';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '--';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
}

export function changeClass(value: number | null | undefined): 'text-rise' | 'text-fall' | 'text-flat' {
  if (value === null || value === undefined || !Number.isFinite(value) || Math.abs(value) < 1e-6) {
    return 'text-flat';
  }
  return value > 0 ? 'text-rise' : 'text-fall';
}
