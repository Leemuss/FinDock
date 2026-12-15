import { IndexCandidate, IndexInstrumentDefinition } from '../types';

export const DIVIDEND_TOTAL_RETURN: IndexInstrumentDefinition = {
  id: 'csi:H00922:total-return',
  code: 'H00922',
  nameZh: '中证红利全收益',
  nameEn: 'CSI Dividend Total Return',
  kind: 'total-return',
  cadence: 'end-of-day',
  defaultStart: '2016-01-04',
  currency: 'CNY',
  authority: 'csi',
  identitySource:
    'https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/indices/detail/files/zh_CN/000922factsheet.pdf',
  aliases: ['ZZHLQSY', '红利全收益'],
  historyRoute: {
    provider: 'csindex.daily',
    market: null,
    code: 'H00922',
    volumeMultiplier: null,
    amountMultiplier: null,
  },
  latestRoute: null,
  calendarInstrumentId: 'csi:000922:price',
};

export const DIVIDEND_PRICE: IndexInstrumentDefinition = {
  id: 'csi:000922:price',
  code: '000922',
  nameZh: '中证红利',
  nameEn: 'CSI Dividend',
  kind: 'price',
  cadence: 'intraday',
  defaultStart: '2016-01-04',
  currency: 'CNY',
  authority: 'csi',
  identitySource: DIVIDEND_TOTAL_RETURN.identitySource,
  aliases: ['ZZHL', '红利指数'],
  historyRoute: {
    provider: 'eastmoney.daily',
    market: 1,
    code: '000922',
    volumeMultiplier: 100,
    amountMultiplier: 1,
  },
  latestRoute: {
    provider: 'eastmoney.quote',
    market: 1,
    code: '000922',
    volumeMultiplier: 100,
    amountMultiplier: 1,
  },
  calendarInstrumentId: null,
};

function makePriceIndex(
  code: string,
  nameZh: string,
  nameEn: string,
  market: number,
  aliases: string[],
  identitySource?: string,
  authority = 'csi',
): IndexInstrumentDefinition {
  const prefix = authority === 'csi' ? 'csi' : 'global';
  return {
    id: `${prefix}:${code}:price`,
    code,
    nameZh,
    nameEn,
    kind: 'price',
    cadence: 'intraday',
    defaultStart: '2016-01-04',
    currency:
      market === 100 && (code === 'SPX' || code === 'NDX100')
        ? 'USD'
        : code === 'HSI' || code === 'HSTECH'
          ? 'HKD'
          : code === 'N225'
            ? 'JPY'
            : code === 'GDAXI'
              ? 'EUR'
              : 'CNY',
    authority,
    identitySource:
      identitySource ??
      (authority === 'csi'
        ? `https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/indices/detail/files/zh_CN/${code}factsheet.pdf`
        : ''),
    aliases,
    historyRoute: {
      provider: 'eastmoney.daily',
      market,
      code,
      volumeMultiplier: market === 1 ? 100 : null,
      amountMultiplier: market === 1 ? 1 : null,
    },
    latestRoute: {
      provider: 'eastmoney.quote',
      market,
      code,
      volumeMultiplier: market === 1 ? 100 : null,
      amountMultiplier: market === 1 ? 1 : null,
    },
    calendarInstrumentId: null,
  };
}

export const BUILT_IN_INDICES: ReadonlyArray<IndexInstrumentDefinition> = [
  DIVIDEND_TOTAL_RETURN,
  DIVIDEND_PRICE,
];

export const ALL_VERIFIED_INDICES: ReadonlyArray<IndexInstrumentDefinition> = [
  DIVIDEND_TOTAL_RETURN,
  DIVIDEND_PRICE,
  makePriceIndex(
    'H30269',
    '中证红利低波动',
    'CSI Dividend Low Volatility',
    2,
    ['红利低波', 'HLDB'],
    'https://oss-ch.csindex.com.cn/static/html/csindex/public/uploads/indices/detail/files/zh_CN/H30269_Index_Methodology_cn.pdf',
  ),
  makePriceIndex('930955', '中证红利低波动100', 'CSI Dividend Low Volatility 100', 2, [
    '红利低波100',
    'HLDB100',
  ]),
  makePriceIndex('000825', '中证中央企业红利', 'CSI Central SOEs Dividend', 1, ['央企红利', 'YQHL']),
  makePriceIndex('000300', '沪深300', 'CSI 300', 1, ['HS300']),
  makePriceIndex('SPX', '标普500', 'S&P 500', 100, ['标普', 'SP500'], '', 'global'),
  makePriceIndex('NDX100', '纳斯达克100', 'NASDAQ-100', 100, ['纳指100', 'QQQ'], '', 'global'),
  makePriceIndex('HSI', '恒生指数', 'Hang Seng Index', 100, ['恒指', '港股'], '', 'global'),
  makePriceIndex('HSTECH', '恒生科技指数', 'Hang Seng TECH', 124, ['恒生科技', '恒科'], '', 'global'),
  makePriceIndex('N225', '日经225', 'Nikkei 225', 100, ['日经', '日本'], '', 'global'),
  makePriceIndex('GDAXI', '德国DAX30', 'DAX 30', 100, ['德国DAX', 'DAX'], '', 'global'),
];

export function isBuiltInIndex(id: string): boolean {
  return BUILT_IN_INDICES.some((item) => item.id === id);
}

export function findVerifiedIndex(id: string | null | undefined): IndexInstrumentDefinition | null {
  if (!id) return null;
  return ALL_VERIFIED_INDICES.find((item) => item.id === id) ?? null;
}

export function getIndexFingerprintPayload(d: IndexInstrumentDefinition): string {
  const kindLabel = d.kind === 'total-return' ? 'TotalReturn' : 'Price';
  const cadenceLabel = d.cadence === 'end-of-day' ? 'EndOfDay' : 'Intraday';
  const h = d.historyRoute;
  const l = d.latestRoute;
  return [
    'v1',
    d.id,
    d.authority,
    d.code,
    kindLabel,
    cadenceLabel,
    d.currency,
    d.defaultStart,
    h?.provider ?? '',
    h?.market ?? '',
    h?.code ?? '',
    h?.volumeMultiplier ?? '',
    h?.amountMultiplier ?? '',
    l?.provider ?? '',
    l?.market ?? '',
    l?.code ?? '',
    l?.volumeMultiplier ?? '',
    l?.amountMultiplier ?? '',
    d.calendarInstrumentId ?? '',
    d.identitySource,
  ].join('|');
}

export function searchLocalVerifiedIndices(query: string): IndexCandidate[] {
  const q = query.trim().toLowerCase();
  return ALL_VERIFIED_INDICES.filter((d) => {
    if (!q) return true;
    return [d.code, d.nameZh, d.nameEn, ...d.aliases].some((field) =>
      field.toLowerCase().includes(q),
    );
  }).map((d) => ({
    key: d.id,
    code: d.code,
    name: d.nameZh,
    kind: d.kind,
    definition: d,
    failureCode: null,
    canVerify: true,
  }));
}
