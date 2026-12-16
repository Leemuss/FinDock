import { ActiveSeatStockRef, SeatCategory, SeatTagInfo } from '../types';

interface SeatRule {
  category: SeatCategory;
  label: string;
  styleNote: string;
  /** All keywords in a group must appear in the broker seat name (OR across groups) */
  patterns: string[][];
}

/**
 * Objective market-recognized A-share Dragon-Tiger trading seat reference tags.
 * Covers major active hot-money seats (supporting both pre/post broker mergers such as 国泰君安/国泰海通),
 * institution seats, Stock Connect channels, active quant/foreign desks, and retail hubs.
 */
const SEAT_RULES: ReadonlyArray<SeatRule> = [
  // Institution & Northbound
  {
    category: 'institution',
    label: '机构专用',
    styleNote: '公募/私募/社保/险资等机构专用席位',
    patterns: [['机构专用']],
  },
  {
    category: 'northbound',
    label: '沪股通',
    styleNote: '北向互联互通（沪股通）席位',
    patterns: [['沪股通专用']],
  },
  {
    category: 'northbound',
    label: '深股通',
    styleNote: '北向互联互通（深股通）席位',
    patterns: [['深股通专用']],
  },

  // Well-known active hot-money seats
  {
    category: 'hot-money',
    label: '章盟主',
    styleNote: '大资金主升浪与核心龙头主封席位',
    patterns: [
      ['上海江苏路'],
      ['宁波彩虹北路'],
      ['杭州延安路'],
      ['宁波解放南路'],
      ['上海长宁区江苏路'],
    ],
  },
  {
    category: 'hot-money',
    label: '陈小群',
    styleNote: '连板情绪龙头与高辨识度题材接力',
    patterns: [['中国银河', '大连黄河路'], ['中国银河', '大连金马路']],
  },
  {
    category: 'hot-money',
    label: '作手新一',
    styleNote: '主线龙头强势突破与情绪周期博弈',
    patterns: [['南京太平南路']],
  },
  {
    category: 'hot-money',
    label: '消闲派',
    styleNote: '短线人气主线打板与加速接力',
    patterns: [['宜昌珍珠路'], ['宜昌沿江大道']],
  },
  {
    category: 'hot-money',
    label: '呼家楼',
    styleNote: '大成交中军与趋势核心标的波段进攻',
    patterns: [
      ['中信建投', '北京东城'],
      ['中信建投', '北京朝外大街'],
      ['广发证券', '北京建外大街'],
      ['中信证券', '北京呼家楼'],
    ],
  },
  {
    category: 'hot-money',
    label: '方新侠',
    styleNote: '趋势龙头与大容量人气核心席位',
    patterns: [['兴业证券', '陕西分公司'], ['中信证券', '西安朱雀大街']],
  },
  {
    category: 'hot-money',
    label: '六一中路',
    styleNote: '情绪龙头格局锁仓与人气反包',
    patterns: [['招商证券', '福州六一中路'], ['华泰证券', '天津东丽开发区']],
  },
  {
    category: 'hot-money',
    label: '炒股养家',
    styleNote: '情绪周期低吸与龙头溢价席位',
    patterns: [['华鑫证券', '上海宛平南路'], ['华鑫证券', '上海红宝石路'], ['华鑫证券', '上海茅台路']],
  },
  {
    category: 'hot-money',
    label: '毛老板',
    styleNote: '大容量主线趋势与题材核心进攻',
    patterns: [['北京光华路']],
  },
  {
    category: 'hot-money',
    label: '曲江池',
    styleNote: '强势趋势中军与龙头主升席位',
    patterns: [['西安曲江池南路']],
  },
  {
    category: 'hot-money',
    label: '孙哥',
    styleNote: '老牌一线游资龙头打板席位',
    patterns: [['中信证券', '上海溧阳路'], ['中信证券', '上海牡丹江路']],
  },
  {
    category: 'hot-money',
    label: '小鳄鱼',
    styleNote: '新生代大资金接力与主升浪席位',
    patterns: [
      ['南京证券', '南京大钟亭'],
      ['中建投', '南京王府大街'],
      ['中国中金财富', '南京太平南路'],
    ],
  },
  {
    category: 'hot-money',
    label: '上塘路',
    styleNote: '高频短线打板与次日快进快出',
    patterns: [['财通证券', '杭州上塘路'], ['财通证券', '杭州新业路']],
  },
  {
    category: 'hot-money',
    label: '桑田路',
    styleNote: '短线热门题材打板与连板博弈',
    patterns: [['宁波桑田路']],
  },
  {
    category: 'hot-money',
    label: '赵老哥',
    styleNote: '老牌龙头连板与题材接力席位',
    patterns: [['中国银河', '绍兴'], ['浙商证券', '绍兴解放北路']],
  },
  {
    category: 'hot-money',
    label: '佛山系',
    styleNote: '独食首板/反包大额封单席位',
    patterns: [['光大证券', '佛山绿景路'], ['湘财证券', '佛山祖庙路'], ['光大证券', '佛山季华六路']],
  },
  {
    category: 'hot-money',
    label: '北京中关村',
    styleNote: '科技主线波段与题材活跃席位',
    patterns: [['中信建投', '北京中关村'], ['中信证券', '北京中关村']],
  },
  {
    category: 'hot-money',
    label: '咸宁大道',
    styleNote: '短线高弹性主线活跃席位',
    patterns: [['咸宁咸宁大道']],
  },
  {
    category: 'hot-money',
    label: '余哥',
    styleNote: '主线大成交弹性标的波段活跃',
    patterns: [['甬兴证券', '宁波和源路'], ['宁波和源路']],
  },
  {
    category: 'hot-money',
    label: '湖州劳动路',
    styleNote: '短线情绪龙头与低位首板博弈',
    patterns: [['湖州劳动路']],
  },
  {
    category: 'hot-money',
    label: '益田路',
    styleNote: '深圳活跃游资强势接力席位',
    patterns: [['华泰证券', '深圳益田路荣超商务中心'], ['深圳益田路']],
  },
  {
    category: 'hot-money',
    label: '流沙河',
    styleNote: '题材情绪接力与次日兑现风格',
    patterns: [['中国银河', '北京中关村大街']],
  },
  {
    category: 'hot-money',
    label: '杭州帮',
    styleNote: '杭州系大资金联动波段席位',
    patterns: [['中信证券', '杭州延安路'], ['中信证券', '杭州凤起路'], ['华泰证券', '杭州解放东路']],
  },
  {
    category: 'hot-money',
    label: '低位挖掘',
    styleNote: '低位题材首板与轮动潜伏席位',
    patterns: [['华鑫证券', '成都交子大道'], ['国盛证券', '宁波桑田路']],
  },

  // Quant & Foreign active desks
  {
    category: 'quant',
    label: '量化席位',
    styleNote: '高频量化 / 算法交易活跃通道（次日筹码交换快）',
    patterns: [
      ['华鑫证券', '上海分公司'],
      ['中国国际金融', '上海分公司'],
      ['瑞银证券', '上海花园石桥路'],
      ['摩根大通', '上海银城中路'],
      ['高盛(中国)', '世纪大道'],
      ['高盛', '世纪大道'],
      ['开源证券', '西安西大街'],
      ['开源证券', '西安太华路'],
      ['东亚前海', '上海分公司'],
      ['国泰海通', '总部'],
      ['国泰君安', '总部'],
      ['中信证券', '上海分公司'],
    ],
  },

  // Retail concentration hubs
  {
    category: 'retail',
    label: '拉萨散户',
    styleNote: '东方财富拉萨系席位（个人投资者集中通道）',
    patterns: [['东方财富', '拉萨']],
  },
];

export const SEAT_CATEGORY_META: Record<
  SeatCategory,
  { label: string; badgeClass: string }
> = {
  'hot-money': { label: '知名游资', badgeClass: 'badge-rise' },
  institution: { label: '机构专用', badgeClass: 'badge-accent' },
  northbound: { label: '北向通道', badgeClass: 'badge-accent' },
  quant: { label: '量化席位', badgeClass: 'badge-warning' },
  retail: { label: '散户集中', badgeClass: 'badge-fall' },
  broker: { label: '活跃营业部', badgeClass: 'badge-muted' },
};

export function classifyTradingSeat(deptName: string): SeatTagInfo {
  const clean = (deptName || '').trim();
  for (const rule of SEAT_RULES) {
    for (const group of rule.patterns) {
      if (group.every((kw) => clean.includes(kw))) {
        return {
          category: rule.category,
          label: rule.label,
          styleNote: rule.styleNote,
          isKnown: true,
        };
      }
    }
  }
  return {
    category: 'broker',
    label: '普通营业部',
    styleNote: '交易所龙虎榜披露券商营业部',
    isKnown: false,
  };
}

/**
 * Shorten verbose Chinese broker seat name for compact mobile/table display while preserving city/road identity.
 */
export function shortenSeatName(deptName: string): string {
  return (deptName || '')
    .replace(/股份有限公司/g, '')
    .replace(/有限责任公司/g, '')
    .replace(/证券营业部$/g, '')
    .replace(/营业部$/g, '')
    .trim();
}

/**
 * Parse Eastmoney RPT_OPERATEDEPT_ACTIVE `BUY_STOCK` + `SECURITY_NAME_ABBR` parallel space-delimited lists.
 */
export function parseBoughtStocksList(
  buyStockRaw: string | null | undefined,
  namesRaw: string | null | undefined,
): ActiveSeatStockRef[] {
  const codes = (buyStockRaw || '')
    .trim()
    .split(/\s+/)
    .map((s) => s.replace(/\.(SH|SZ|BJ)$/i, '').trim())
    .filter((s) => /^\d{6}$/.test(s));
  const names = (namesRaw || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const seen = new Set<string>();
  const out: ActiveSeatStockRef[] = [];
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i];
    if (seen.has(code)) continue;
    seen.add(code);
    out.push({
      code,
      name: names[i] || code,
    });
  }
  return out;
}
