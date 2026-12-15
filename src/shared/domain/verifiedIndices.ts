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

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** Pure JS FIPS 180-4 SHA-256 returning uppercase hex (works identically in Node, Electron & WebView). */
export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let offset = 0; offset < padLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, '0'))
    .join('')
    .toUpperCase();
}

export function computeIndexFingerprint(instrumentId: string): string {
  const def = findVerifiedIndex(instrumentId);
  if (!def) return '';
  return sha256Hex(getIndexFingerprintPayload(def));
}
