import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  CandlestickChart,
  Compass,
  Database,
  Filter,
  Flame,
  Globe,
  LineChart,
  Minus,
  Monitor,
  Moon,
  Newspaper,
  Power,
  RefreshCw,
  Settings,
  Sparkles,
  Square,
  Star,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppPage,
  AppSettings,
  ChartPeriodKey,
  DatasetResult,
  GlobalMarketBundle,
  HoldingRecord,
  MarketIndex,
  MarketNewsItem,
  OverviewBundle,
  PrivacySettings,
  RealtimeIntradayTick,
  RealtimeStreamStatus,
  SectorPerformance,
  StockQuote,
  ThemeMode,
  UpdateState,
} from '../shared/types';
import { isMutualFundId, MAJOR_INDEX_SECIDS } from '../shared/domain/assetIdentifier';
import { getAshareTradingSession } from '../shared/domain/marketBreadth';
import { DailyDataView } from './components/DailyDataView';
import { FinDockLogo } from './components/FinDockLogo';
import { FundDetailView } from './components/FundDetailView';
import { GlobalMarketView } from './components/GlobalMarketView';
import { HoldingsView } from './components/HoldingsView';
import { IndexAnalysisView } from './components/IndexAnalysisView';
import { IndexQuotesView } from './components/IndexQuotesView';
import { MarketOverviewView } from './components/MarketOverviewView';
import { MobileNavBar } from './components/MobileNavBar';
import { NewsView } from './components/NewsView';
import { SectorDetailView } from './components/SectorDetailView';
import { SecurityAnalysisView } from './components/SecurityAnalysisView';
import { SettingsView } from './components/SettingsView';
import { SmartMoneyView } from './components/SmartMoneyView';
import { StockQuickLookModal } from './components/StockQuickLookModal';
import { StockScreenerView } from './components/StockScreenerView';
import { UpdateModal } from './components/UpdateModal';
import { WatchlistView } from './components/WatchlistView';
import { registerAndroidBackHandler, syncNativeStatusBar } from './mobile/capacitorRuntime';
import { formatClockTime } from './utils/format';

interface ToastState {
  type: 'success' | 'danger' | 'info';
  text: string;
}

const DEFAULT_CLIENT_SETTINGS: AppSettings = {
  theme: 'system',
  fontDensity: 'standard',
  amountUnit: 'auto',
  privacy: { hideShares: false, hideAmount: false, hidePnl: false, hideTotal: false },
  chartAdjust: 'qfq',
  chartSubIndicator: 'vol',
  chartShowBoll: false,
  refreshIntervalSeconds: 15,
  listRefreshSeconds: 5,
  realtimeStreamEnabled: true,
  h00922LastKnownDate: null,
  autoCheckUpdate: true,
  ignoredUpdateVersion: null,
  cloudApiEnabled: false,
  cloudApiUrl: '',
  cloudApiToken: '',
};

const NAV_ITEMS: ReadonlyArray<{
  key: AppPage;
  label: string;
  subtitle: string;
  section: 'market' | 'screener' | 'analysis' | 'portfolio';
  shortcut: string;
  icon: React.ComponentType<{ size?: number | string }>;
}> = [
  {
    key: 'overview',
    label: '市场概览',
    subtitle: 'A 股主要指数、全球股指速览、全市场广度与行业主力资金流',
    section: 'market',
    shortcut: '1',
    icon: BarChart3,
  },
  {
    key: 'global',
    label: '全球市场',
    subtitle: '27 个国际主要股指与美股 / 港股 / 中概股实时行情检索',
    section: 'market',
    shortcut: '2',
    icon: Globe,
  },
  {
    key: 'news',
    label: '实时消息',
    subtitle: '东方财富 7×24 快讯与国内外公开资讯聚合',
    section: 'market',
    shortcut: '3',
    icon: Newspaper,
  },
  {
    key: 'indices',
    label: '指数行情',
    subtitle: '中国 A 股与全球 37 个股指 · 分时、五日与多周期 K 线指标',
    section: 'market',
    shortcut: '4',
    icon: CandlestickChart,
  },
  {
    key: 'screener',
    label: '综合选股',
    subtitle: '多维基本面、行情与主力资金实时条件组合选股',
    section: 'screener',
    shortcut: '5',
    icon: Filter,
  },
  {
    key: 'daily-data',
    label: '每日数据',
    subtitle: '每日股票、主力资金流、涨停复盘、龙虎榜、大宗交易、分红与 ETF 全景',
    section: 'screener',
    shortcut: '6',
    icon: Database,
  },
  {
    key: 'smart-money',
    label: '游资追踪',
    subtitle: '每日活跃游资、营业部历史胜率回测、机构专用席位与个股龙虎榜轨迹穿透',
    section: 'screener',
    shortcut: 'Y',
    icon: Flame,
  },
  {
    key: 'index-analysis',
    label: '指数分析',
    subtitle: '中证红利全收益与全球核验基准 · 对数回归通道 (±1.5σ)',
    section: 'analysis',
    shortcut: '7',
    icon: LineChart,
  },
  {
    key: 'security-analysis',
    label: '个股分析',
    subtitle: 'A 股 / 美股 / 港股 / ETF 前复权与基金净值 · 局部通道观察',
    section: 'analysis',
    shortcut: '8',
    icon: Compass,
  },
  {
    key: 'watchlist',
    label: '自选股',
    subtitle: 'A 股 / 美股 / 港股 / 全球股指与基金实时报价、逐笔成交与 K 线',
    section: 'portfolio',
    shortcut: '9',
    icon: Star,
  },
  {
    key: 'holdings',
    label: '持有统计',
    subtitle: '份额市值统计、隐私掩码与基金估值/确认净值钻取',
    section: 'portfolio',
    shortcut: '0',
    icon: Wallet,
  },
  {
    key: 'settings',
    label: '应用设置',
    subtitle: '外观密度、实时推送、数据备份与版本更新',
    section: 'portfolio',
    shortcut: ',',
    icon: Settings,
  },
];

const THEME_CYCLE: ThemeMode[] = ['system', 'light', 'dark'];

export const App: React.FC = () => {
  const [page, setPage] = useState<AppPage>('overview');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_CLIENT_SETTINGS);
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('dark');
  const [appVersion, setAppVersion] = useState('1.6.8');
  const [isMaximized, setIsMaximized] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const autoPromptedVersionRef = useRef<string | null>(null);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [quickLookStack, setQuickLookStack] = useState<
    Array<{
      code: string;
      siblingCodes?: string[];
      contextLabel?: string;
      parentSheetLabel?: string;
      onCloseParentSheet?: () => void;
    }>
  >([]);
  const quickLook = quickLookStack[quickLookStack.length - 1] ?? null;
  const closeChildSheetRef = useRef<(() => void) | null>(null);
  const [streamStatus, setStreamStatus] = useState<RealtimeStreamStatus | null>(null);
  const [streamIntraday, setStreamIntraday] = useState<RealtimeIntradayTick | null>(null);
  const [quickLookPeriod, setQuickLookPeriod] = useState<ChartPeriodKey>('day');
  const [watchlistPeriod, setWatchlistPeriod] = useState<ChartPeriodKey>('day');
  const [indexPeriod, setIndexPeriod] = useState<ChartPeriodKey>('day');

  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [holdings, setHoldings] = useState<HoldingRecord[]>([]);
  const [overview, setOverview] = useState<OverviewBundle | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [globalBundle, setGlobalBundle] = useState<GlobalMarketBundle | null>(null);
  const [globalLoading, setGlobalLoading] = useState(false);
  const [newsResult, setNewsResult] = useState<DatasetResult<MarketNewsItem[]> | null>(null);
  const [newsLoading, setNewsLoading] = useState(false);
  const [quotes, setQuotes] = useState<Record<string, StockQuote>>({});
  const [lastUpdatedIso, setLastUpdatedIso] = useState<string | null>(null);

  const [selectedIndexSecId, setSelectedIndexSecId] = useState<string>(MAJOR_INDEX_SECIDS[0].secId);
  const [selectedWatchlistCode, setSelectedWatchlistCode] = useState<string | null>(null);
  const [activeFundDetailId, setActiveFundDetailId] = useState<string | null>(null);
  const [activeSector, setActiveSector] = useState<SectorPerformance | null>(null);
  const [sessionTick, setSessionTick] = useState(0);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const overviewScrollTopRef = useRef<number>(0);
  const holdingsScrollTopRef = useRef<number>(0);

  const platform = useMemo(() => window.finDockApi.getPlatform(), []);
  const isMac = platform === 'darwin';
  const isWindows = platform === 'win32';
  const modKey = isMac ? '⌘' : 'Ctrl+';

  const tradingSession = useMemo(() => {
    void sessionTick;
    return getAshareTradingSession();
  }, [sessionTick]);

  const showToast = useCallback((type: ToastState['type'], text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const saved = await window.finDockApi.saveSettings(patch);
    setSettings(saved);
  }, []);

  const refreshOverview = useCallback(async (force = false) => {
    setOverviewLoading(true);
    try {
      const res = await window.finDockApi.getOverview(force);
      setOverview(res);
      setLastUpdatedIso(res.indices.meta.observedAt);
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const refreshGlobalMarket = useCallback(async (force = false) => {
    setGlobalLoading(true);
    try {
      const res = await window.finDockApi.getGlobalMarket(force);
      setGlobalBundle(res);
      setLastUpdatedIso(res.indices.meta.observedAt);
    } finally {
      setGlobalLoading(false);
    }
  }, []);

  const refreshNews = useCallback(async (force = false) => {
    setNewsLoading(true);
    try {
      const res = await window.finDockApi.getNews(50, force);
      setNewsResult(res);
    } finally {
      setNewsLoading(false);
    }
  }, []);

  const refreshQuotes = useCallback(
    async (extraCodes?: string[], force = false) => {
      const allCodes = Array.from(
        new Set([
          ...watchlist,
          ...holdings.map((h) => h.code),
          ...(selectedWatchlistCode ? [selectedWatchlistCode] : []),
          ...(extraCodes ?? []),
        ]),
      );
      if (allCodes.length === 0) return;
      const res = await window.finDockApi.getQuotes(allCodes, force);
      setQuotes((prev) => {
        const next = { ...prev };
        for (const q of res.data) {
          next[q.code] = q;
        }
        return next;
      });
      setLastUpdatedIso(res.meta.observedAt);
    },
    [watchlist, holdings, selectedWatchlistCode],
  );

  const reloadUserData = useCallback(async () => {
    const [loadedSettings, wl, pf] = await Promise.all([
      window.finDockApi.getSettings(),
      window.finDockApi.getWatchlist(),
      window.finDockApi.getHoldings(),
    ]);
    setSettings(loadedSettings);
    setWatchlist(wl);
    setHoldings(pf);
    const codes = Array.from(new Set([...wl, ...pf.map((h) => h.code)]));
    if (codes.length > 0) {
      const qRes = await window.finDockApi.getQuotes(codes, true);
      const map: Record<string, StockQuote> = {};
      for (const q of qRes.data) map[q.code] = q;
      setQuotes(map);
    }
  }, []);

  // Window-first boot: load local settings/user lists immediately, then kick off async network fetches
  useEffect(() => {
    void (async () => {
      const [loadedSettings, wl, pf, ver, maximized, initUpdate, initStream] = await Promise.all([
        window.finDockApi.getSettings(),
        window.finDockApi.getWatchlist(),
        window.finDockApi.getHoldings(),
        window.finDockApi.getAppVersion().catch(() => '1.6.1'),
        window.finDockApi.isWindowMaximized().catch(() => false),
        window.finDockApi.getUpdateState().catch(() => null),
        window.finDockApi.getRealtimeStatus().catch(() => null),
      ]);
      setSettings(loadedSettings);
      setWatchlist(wl);
      setHoldings(pf);
      setAppVersion(ver);
      setIsMaximized(maximized);
      if (initUpdate) setUpdateState(initUpdate);
      if (initStream) setStreamStatus(initStream);
      if (wl.length > 0) setSelectedWatchlistCode((prev) => prev ?? wl[0]);

      // Background asynchronous market fetch (non-blocking)
      void refreshOverview(false);
      const initialCodes = Array.from(new Set([...wl, ...pf.map((h) => h.code)]));
      if (initialCodes.length > 0) {
        void window.finDockApi.getQuotes(initialCodes, false).then((res) => {
          const map: Record<string, StockQuote> = {};
          for (const q of res.data) map[q.code] = q;
          setQuotes(map);
        });
      }
    })();

    const offMax = window.finDockApi.onWindowMaximizedChanged((max) => setIsMaximized(max));
    const offUpdate = window.finDockApi.onUpdateStateChanged((st) => {
      setUpdateState(st);
      if (st.currentVersion) setAppVersion(st.currentVersion);
    });
    const offStreamStatus = window.finDockApi.onRealtimeStatus((st) => {
      setStreamStatus(st);
    });
    const offStreamQuote = window.finDockApi.onRealtimeQuote((tick) => {
      setQuotes((prev) => ({ ...prev, [tick.code]: tick.quote }));
      if (tick.quote.observedAt) setLastUpdatedIso(tick.quote.observedAt);
      if (tick.code.startsWith('index:')) {
        const targetSecId = tick.code.slice(6);
        const patchIndexList = (list: MarketIndex[]): MarketIndex[] => {
          let changed = false;
          const next = list.map((item) => {
            if (item.secId !== targetSecId) return item;
            changed = true;
            return {
              ...item,
              price: tick.quote.price,
              change: tick.quote.change,
              changePercent: tick.quote.changePercent,
              open: tick.quote.open || item.open,
              high: tick.quote.high || item.high,
              low: tick.quote.low || item.low,
              previousClose: tick.quote.previousClose || item.previousClose,
              volume: tick.quote.volume || item.volume,
              amount: tick.quote.amount || item.amount,
            };
          });
          return changed ? next : list;
        };
        setOverview((prev) => {
          if (!prev) return prev;
          const nextDomestic = patchIndexList(prev.indices.data);
          const nextGlobal = prev.globalIndices
            ? patchIndexList(prev.globalIndices.data)
            : undefined;
          if (
            nextDomestic === prev.indices.data &&
            (!prev.globalIndices || nextGlobal === prev.globalIndices.data)
          ) {
            return prev;
          }
          return {
            ...prev,
            indices: { ...prev.indices, data: nextDomestic },
            globalIndices:
              prev.globalIndices && nextGlobal
                ? { ...prev.globalIndices, data: nextGlobal }
                : prev.globalIndices,
          };
        });
        setGlobalBundle((prev) => {
          if (!prev) return prev;
          const nextGlobal = patchIndexList(prev.indices.data);
          if (nextGlobal === prev.indices.data) return prev;
          return {
            ...prev,
            indices: { ...prev.indices, data: nextGlobal },
          };
        });
      }
    });
    const offStreamIntraday = window.finDockApi.onRealtimeIntraday((tick) => {
      setStreamIntraday(tick);
    });
    const sessionTimer = window.setInterval(() => setSessionTick((t) => t + 1), 60_000);
    return () => {
      offMax();
      offUpdate();
      offStreamStatus();
      offStreamQuote();
      offStreamIntraday();
      window.clearInterval(sessionTimer);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [refreshOverview]);

  // L1 Single-Focus SSE Subscription (priority: StockQuickLookModal > Watchlist > IndexQuotes)
  const activeWlCode = selectedWatchlistCode ?? watchlist[0] ?? null;
  useEffect(() => {
    if (!settings.realtimeStreamEnabled) {
      void window.finDockApi.unsubscribeRealtime();
      return;
    }

    let focusCode: string | null = null;
    let focusPeriod: ChartPeriodKey = 'day';

    if (quickLook && !isMutualFundId(quickLook.code)) {
      focusCode = quickLook.code;
      focusPeriod = quickLookPeriod;
    } else if (page === 'watchlist' && activeWlCode && !isMutualFundId(activeWlCode)) {
      focusCode = activeWlCode;
      focusPeriod = watchlistPeriod;
    } else if (page === 'indices' && selectedIndexSecId) {
      focusCode = `index:${selectedIndexSecId}`;
      focusPeriod = indexPeriod;
    }

    if (focusCode) {
      void window.finDockApi.subscribeRealtime({
        code: focusCode,
        includeIntraday: focusPeriod === 'intraday' || focusPeriod === 'fiveDay',
        days: focusPeriod === 'fiveDay' ? 5 : 1,
      });
    } else {
      void window.finDockApi.unsubscribeRealtime();
    }
  }, [
    settings.realtimeStreamEnabled,
    quickLook,
    quickLookPeriod,
    page,
    activeWlCode,
    watchlistPeriod,
    selectedIndexSecId,
    indexPeriod,
  ]);

  // Lazy load news & global market when entering those pages
  useEffect(() => {
    if (page === 'news' && !newsResult) {
      void refreshNews(false);
    }
    if (page === 'global' && !globalBundle) {
      void refreshGlobalMarket(false);
    }
  }, [page, newsResult, globalBundle, refreshNews, refreshGlobalMarket]);

  // L2 Visible List Auto-Refresh (batched quote request, visibility-aware)
  useEffect(() => {
    const intervalMs = Math.max(3, settings.listRefreshSeconds || 5) * 1000;
    const timer = window.setInterval(() => {
      if (document.hidden || !getAshareTradingSession().isLive) return;
      if (page === 'watchlist' || page === 'holdings') {
        void refreshQuotes(undefined, false);
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [page, settings.listRefreshSeconds, refreshQuotes]);

  // L3 Macro Overview Auto-Refresh (visibility-aware, safe anti-rate-limit cadence)
  useEffect(() => {
    const intervalMs = Math.max(15, settings.refreshIntervalSeconds || 15) * 1000;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      if (page === 'global') {
        void refreshGlobalMarket(false);
        return;
      }
      if (!getAshareTradingSession().isLive) return;
      if ((page === 'overview' && !activeSector) || page === 'indices') {
        void refreshOverview(false);
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [page, activeSector, settings.refreshIntervalSeconds, refreshOverview, refreshGlobalMarket]);

  // Independent Apple HIG Light/Dark & Font Density application
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const next =
        settings.theme === 'system' ? (media.matches ? 'dark' : 'light') : settings.theme;
      document.documentElement.dataset.theme = next;
      document.documentElement.dataset.density = settings.fontDensity;
      setResolvedTheme(next);
      void syncNativeStatusBar(next);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [settings.theme, settings.fontDensity]);

  // Android hardware back button layered unwind (Sheet -> QuickLook -> SubView -> Overview -> Minimize)
  useEffect(() => {
    return registerAndroidBackHandler(() => {
      if (mobileMoreOpen) {
        setMobileMoreOpen(false);
        return true;
      }
      if (quickLookStack.length > 0) {
        setQuickLookStack((prev) => prev.slice(0, -1));
        return true;
      }
      if (closeChildSheetRef.current) {
        closeChildSheetRef.current();
        return true;
      }
      if (updateModalOpen) {
        setUpdateModalOpen(false);
        return true;
      }
      if (activeFundDetailId) {
        setActiveFundDetailId(null);
        return true;
      }
      if (activeSector) {
        setActiveSector(null);
        return true;
      }
      if (page !== 'overview') {
        setPage('overview');
        return true;
      }
      return false;
    });
  }, [mobileMoreOpen, quickLookStack.length, updateModalOpen, activeFundDetailId, activeSector, page]);

  // Desktop keyboard shortcuts (Cmd/Ctrl+1..9, 0, ,, R)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const matched = NAV_ITEMS.find(
        (item) => item.shortcut.toLowerCase() === e.key.toLowerCase(),
      );
      if (matched) {
        e.preventDefault();
        setActiveFundDetailId(null);
        setActiveSector(null);
        setPage(matched.key);
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        if (page === 'overview' || page === 'indices') void refreshOverview(true);
        else if (page === 'global') void refreshGlobalMarket(true);
        else if (page === 'news') void refreshNews(true);
        else if (page === 'watchlist' || page === 'holdings') void refreshQuotes(undefined, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [page, refreshOverview, refreshGlobalMarket, refreshNews, refreshQuotes]);

  const handleCycleTheme = () => {
    const next = THEME_CYCLE[(THEME_CYCLE.indexOf(settings.theme) + 1) % THEME_CYCLE.length];
    void updateSettings({ theme: next });
    showToast(
      'info',
      `外观已切换为：${next === 'system' ? '跟随系统' : next === 'light' ? '浅色模式' : '深色模式'}`,
    );
  };

  const handleInspectIndex = (index: MarketIndex) => {
    setSelectedIndexSecId(index.secId);
    setActiveFundDetailId(null);
    setPage('indices');
  };

  const handleOpenSector = (sec: SectorPerformance) => {
    if (contentScrollRef.current) {
      overviewScrollTopRef.current = contentScrollRef.current.scrollTop;
    }
    setActiveSector(sec);
    requestAnimationFrame(() => {
      if (contentScrollRef.current) {
        contentScrollRef.current.scrollTop = 0;
      }
    });
  };

  const handleCloseSector = () => {
    const savedScrollTop = overviewScrollTopRef.current;
    setActiveSector(null);
    requestAnimationFrame(() => {
      if (contentScrollRef.current) {
        contentScrollRef.current.scrollTop = savedScrollTop;
      }
    });
  };

  const handleOpenFundDetail = (fundId: string) => {
    if (page === 'holdings' && contentScrollRef.current) {
      holdingsScrollTopRef.current = contentScrollRef.current.scrollTop;
    }
    setQuickLookStack([]);
    closeChildSheetRef.current?.();
    setActiveFundDetailId(fundId);
    setPage('holdings');
    requestAnimationFrame(() => {
      if (contentScrollRef.current) {
        contentScrollRef.current.scrollTop = 0;
      }
    });
  };

  const handleCloseFundDetail = () => {
    const savedScrollTop = holdingsScrollTopRef.current;
    setActiveFundDetailId(null);
    requestAnimationFrame(() => {
      if (contentScrollRef.current) {
        contentScrollRef.current.scrollTop = savedScrollTop;
      }
    });
  };

  const handleOpenQuickLook = (
    identifier: string,
    siblingCodes?: string[],
    contextLabel?: string,
    parentSheet?: { label: string; onCloseParent: () => void },
  ) => {
    if (isMutualFundId(identifier)) {
      handleOpenFundDetail(identifier);
      return;
    }
    setQuickLookStack((prev) => {
      const top = prev[prev.length - 1];
      if (top && top.code === identifier) return prev;
      return [
        ...prev,
        {
          code: identifier,
          siblingCodes,
          contextLabel,
          parentSheetLabel: parentSheet?.label,
          onCloseParentSheet: parentSheet?.onCloseParent,
        },
      ];
    });
    void refreshQuotes([identifier], false);
  };

  const handleQuickLookBack = () => {
    setQuickLookStack((prev) => prev.slice(0, -1));
  };

  const handleQuickLookCloseAll = () => {
    const parentClose = quickLook?.onCloseParentSheet;
    setQuickLookStack([]);
    parentClose?.();
  };

  const handleInspectHoldingAsset = (identifier: string) => {
    if (isMutualFundId(identifier)) {
      handleOpenFundDetail(identifier);
    } else {
      handleOpenQuickLook(
        identifier,
        holdings.filter((h) => !isMutualFundId(h.code)).map((h) => h.code),
        '持有统计',
      );
    }
  };

  const handleAddWatchlistFromGlobal = async (identifier: string, label?: string) => {
    if (watchlist.includes(identifier)) {
      showToast('info', `${label || identifier} 已在自选列表中`);
      return;
    }
    const saved = await window.finDockApi.saveWatchlist([identifier, ...watchlist]);
    setWatchlist(saved);
    void refreshQuotes([identifier], false);
    showToast('success', `已添加 ${label || identifier} 到自选股`);
  };

  const handleCheckUpdateManual = async () => {
    const st = await window.finDockApi.checkForUpdates(true);
    setUpdateState(st);
    if (st.status === 'available' && st.latestVersion) {
      if (settings.ignoredUpdateVersion === st.latestVersion) {
        void updateSettings({ ignoredUpdateVersion: null });
      }
      setUpdateModalOpen(true);
    } else if (st.status === 'up-to-date') {
      showToast('info', `当前已是最新版本 v${st.currentVersion}`);
    } else if (st.status === 'error' && st.error) {
      showToast('danger', st.error);
    }
  };

  const handleDownloadUpdate = async () => {
    const st = await window.finDockApi.downloadUpdate();
    setUpdateState(st);
    const isMobilePlatform = platform === 'android' || platform === 'ios' || platform === 'web';
    if (st.status === 'ready') {
      showToast(
        'success',
        isMobilePlatform
          ? '已拉起浏览器下载新版 Android APK，下载完成后点击通知栏即可直接覆盖安装'
          : st.mode === 'hot'
            ? '热更新包已校验就绪，点击即可一键生效'
            : '新版本安装包已下载完成',
      );
    } else if (st.error) {
      showToast('danger', st.error);
    }
  };

  // Auto-open update prompt once per session when an unignored newer release is discovered
  useEffect(() => {
    if (!updateState || !updateState.latestVersion) return;
    if (updateState.status !== 'available' && updateState.status !== 'ready') return;
    if (settings.ignoredUpdateVersion === updateState.latestVersion) return;
    if (autoPromptedVersionRef.current === updateState.latestVersion) return;
    autoPromptedVersionRef.current = updateState.latestVersion;
    setUpdateModalOpen(true);
  }, [updateState, settings.ignoredUpdateVersion]);

  const handleApplyUpdate = async () => {
    const res = await window.finDockApi.applyUpdate();
    if (res.applied) {
      setUpdateModalOpen(false);
      showToast('success', res.message);
    } else {
      showToast('danger', res.message);
    }
  };

  const handleRollbackHotUpdate = async () => {
    const st = await window.finDockApi.rollbackHotUpdate();
    setUpdateState(st);
    setUpdateModalOpen(false);
    showToast('info', `已回退至内置版本 v${st.coreVersion}`);
  };

  const showTopbarUpdatePill = Boolean(
    updateState &&
      ['available', 'downloading', 'ready'].includes(updateState.status) &&
      (!updateState.latestVersion || settings.ignoredUpdateVersion !== updateState.latestVersion),
  );

  const activeNav = NAV_ITEMS.find((n) => n.key === page) ?? NAV_ITEMS[0];

  const renderNavSection = (
    section: 'market' | 'screener' | 'analysis' | 'portfolio',
    title: string,
  ) => (
    <div key={section}>
      <div className="nav-section-label">{title}</div>
      {NAV_ITEMS.filter((item) => item.section === section).map((item) => {
        const Icon = item.icon;
        const isActive = page === item.key;
        return (
          <button
            key={item.key}
            type="button"
            className={`nav-item ${isActive ? 'active' : ''}`}
            onClick={() => {
              setActiveFundDetailId(null);
              setActiveSector(null);
              setPage(item.key);
            }}
          >
            <Icon size={15.5} />
            <span>{item.label}</span>
            <span className="nav-shortcut">
              {modKey}
              {item.shortcut}
            </span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="app-shell">
      {/* Translucent macOS-inspired Sidebar */}
      <aside className={`sidebar platform-${platform}`}>
        <div className="sidebar-drag-head" />
        <div className="brand">
          <FinDockLogo size={32} />
          <div className="brand-meta">
            <span className="brand-name">FinDock 财坞</span>
            <span className="brand-sub">全球股市与基金看盘工作台</span>
          </div>
        </div>

        <nav className="nav-list" aria-label="主导航">
          {renderNavSection('market', '行情与资讯')}
          {renderNavSection('screener', '选股与每日数据')}
          {renderNavSection('analysis', '量化通道分析')}
          {renderNavSection('portfolio', '资产与偏好')}
        </nav>

        <div className="sidebar-footer">
          <div
            className="sidebar-status-pill"
            title={
              streamStatus?.connected && streamStatus.activeCode
                ? `${streamStatus.mode === 'sse' ? '单标的 SSE 实时直连推送中' : '自动降级单标的快速刷新中'}（已接收 ${streamStatus.tickCount} 次推送）`
                : '当前市场交易时段状态'
            }
          >
            {streamStatus?.connected && streamStatus.activeCode ? (
              <>
                <span className="live-pulse-dot" />
                <span style={{ fontWeight: 600 }}>
                  {streamStatus.mode === 'sse' ? 'SSE 实时推送' : '快速轮询中'}
                </span>
                <span className="text-muted tabular" style={{ marginLeft: 'auto', fontSize: 10.5 }}>
                  {streamStatus.lastTickAt
                    ? formatClockTime(streamStatus.lastTickAt)
                    : lastUpdatedIso
                      ? formatClockTime(lastUpdatedIso)
                      : '--'}
                </span>
              </>
            ) : (
              <>
                <span className={`status-dot ${tradingSession.isLive ? 'live' : 'idle'}`} />
                <span style={{ fontWeight: 550 }}>{tradingSession.label}</span>
                <span className="text-muted tabular" style={{ marginLeft: 'auto', fontSize: 10.5 }}>
                  {lastUpdatedIso ? formatClockTime(lastUpdatedIso) : '--'}
                </span>
              </>
            )}
          </div>

          <div className="sidebar-quick-bar">
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={handleCycleTheme}
              title="切换外观主题（跟随系统 / 浅色 / 深色）"
              style={{ flex: 1, justifyContent: 'flex-start' }}
            >
              {settings.theme === 'system' ? (
                <Monitor size={13.5} />
              ) : settings.theme === 'light' ? (
                <Sun size={13.5} />
              ) : (
                <Moon size={13.5} />
              )}
              <span>
                {settings.theme === 'system'
                  ? '系统外观'
                  : settings.theme === 'light'
                    ? '浅色外观'
                    : '深色外观'}
              </span>
            </button>

            <button
              type="button"
              className="icon-btn"
              title="退出 FinDock"
              onClick={() => void window.finDockApi.quitApp()}
            >
              <Power size={13.5} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <span className="mobile-brand-mark">
              <FinDockLogo size={24} />
            </span>
            <Activity size={16} className="desktop-topbar-icon" style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <span className="topbar-title">
              {activeFundDetailId
                ? '场外基金详情'
                : page === 'overview' && activeSector
                  ? `${activeSector.name} · 成分股`
                  : activeNav.label}
            </span>
            <span className="topbar-sub">{activeNav.subtitle}</span>
          </div>

          <div className="topbar-actions">
            {showTopbarUpdatePill && updateState && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => setUpdateModalOpen(true)}
                title="点击查看版本热更新详情"
              >
                <Sparkles size={12.5} />
                {updateState.status === 'ready'
                  ? '更新就绪'
                  : updateState.status === 'downloading'
                    ? `更新中 ${updateState.downloadProgress}%`
                    : `新版本 v${updateState.latestVersion}`}
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              title={`刷新当前视图 (${modKey}R)`}
              onClick={() => {
                if (page === 'overview' || page === 'indices') void refreshOverview(true);
                else if (page === 'global') void refreshGlobalMarket(true);
                else if (page === 'news') void refreshNews(true);
                else if (page === 'watchlist' || page === 'holdings')
                  void refreshQuotes(undefined, true);
              }}
            >
              <RefreshCw
                size={14}
                className={overviewLoading || globalLoading || newsLoading ? 'spin' : ''}
              />
            </button>

            {isWindows && (
              <div className="win-controls">
                <button
                  type="button"
                  className="win-btn"
                  title="最小化"
                  onClick={() => void window.finDockApi.minimizeWindow()}
                >
                  <Minus size={14} />
                </button>
                <button
                  type="button"
                  className="win-btn"
                  title={isMaximized ? '还原窗口' : '最大化'}
                  onClick={() => void window.finDockApi.toggleMaximizeWindow()}
                >
                  <Square size={11.5} />
                </button>
                <button
                  type="button"
                  className="win-btn close"
                  title="隐藏到系统托盘"
                  onClick={() => void window.finDockApi.closeWindow()}
                >
                  <X size={14} />
                </button>
              </div>
            )}
          </div>
        </header>

        <div className="content-scroll" ref={contentScrollRef}>
          {page === 'overview' && (
            <>
              <div style={{ display: activeSector ? 'none' : 'block' }}>
                <MarketOverviewView
                  overview={overview}
                  loading={overviewLoading}
                  amountUnit={settings.amountUnit}
                  onRefresh={() => void refreshOverview(true)}
                  onInspectIndex={handleInspectIndex}
                  onOpenGlobalMarket={() => setPage('global')}
                  onInspectSector={handleOpenSector}
                />
              </div>
              {activeSector && (
                <SectorDetailView
                  sector={activeSector}
                  watchlist={watchlist}
                  amountUnit={settings.amountUnit}
                  listRefreshSeconds={settings.listRefreshSeconds}
                  onBack={handleCloseSector}
                  onInspectStock={handleOpenQuickLook}
                  onAddWatchlist={handleAddWatchlistFromGlobal}
                />
              )}
            </>
          )}

          {page === 'global' && (
            <GlobalMarketView
              bundle={globalBundle}
              loading={globalLoading}
              watchlist={watchlist}
              amountUnit={settings.amountUnit}
              onRefresh={() => void refreshGlobalMarket(true)}
              onInspectIndex={handleInspectIndex}
              onInspectStock={handleOpenQuickLook}
              onAddWatchlist={handleAddWatchlistFromGlobal}
            />
          )}

          {page === 'news' && (
            <NewsView
              newsResult={newsResult}
              loading={newsLoading}
              onRefresh={() => void refreshNews(true)}
            />
          )}

          {page === 'indices' && (
            <IndexQuotesView
              indices={overview?.indices.data ?? []}
              globalIndices={globalBundle?.indices.data ?? overview?.globalIndices?.data ?? []}
              selectedSecId={selectedIndexSecId}
              onSelectSecId={setSelectedIndexSecId}
              subIndicator={settings.chartSubIndicator}
              onSubIndicatorChange={(sub) => void updateSettings({ chartSubIndicator: sub })}
              showBoll={settings.chartShowBoll}
              onToggleBoll={() => void updateSettings({ chartShowBoll: !settings.chartShowBoll })}
              amountUnit={settings.amountUnit}
              resolvedTheme={resolvedTheme}
              streamStatus={streamStatus}
              liveIntraday={streamIntraday}
              onPeriodNotify={setIndexPeriod}
            />
          )}

          {page === 'screener' && (
            <StockScreenerView
              watchlist={watchlist}
              amountUnit={settings.amountUnit}
              onInspectStock={handleOpenQuickLook}
              onAddWatchlist={handleAddWatchlistFromGlobal}
            />
          )}

          {page === 'daily-data' && (
            <DailyDataView
              watchlist={watchlist}
              amountUnit={settings.amountUnit}
              onInspectStock={handleOpenQuickLook}
              onAddWatchlist={handleAddWatchlistFromGlobal}
            />
          )}

          {page === 'smart-money' && (
            <SmartMoneyView
              amountUnit={settings.amountUnit}
              hasOverlayAbove={Boolean(quickLook)}
              onRegisterCloseSheet={(fn) => {
                closeChildSheetRef.current = fn;
              }}
              onInspectStock={handleOpenQuickLook}
              onToast={showToast}
            />
          )}

          {page === 'index-analysis' && (
            <IndexAnalysisView
              h00922LastKnownDate={settings.h00922LastKnownDate}
              onUpdateH00922KnownDate={(date) => void updateSettings({ h00922LastKnownDate: date })}
              onToast={showToast}
              resolvedTheme={resolvedTheme}
            />
          )}

          {page === 'security-analysis' && (
            <SecurityAnalysisView resolvedTheme={resolvedTheme} onToast={showToast} />
          )}

          {page === 'watchlist' && (
            <WatchlistView
              watchlist={watchlist}
              quotes={quotes}
              selectedCode={selectedWatchlistCode}
              onSelectCode={(code) => {
                setSelectedWatchlistCode(code || null);
                if (code) void refreshQuotes([code], false);
              }}
              onSaveWatchlist={async (next) => {
                const saved = await window.finDockApi.saveWatchlist(next);
                setWatchlist(saved);
              }}
              onRefreshQuotes={(extra) => refreshQuotes(extra, true)}
              onOpenFundDetail={handleOpenFundDetail}
              adjust={settings.chartAdjust}
              onAdjustChange={(adj) => void updateSettings({ chartAdjust: adj })}
              subIndicator={settings.chartSubIndicator}
              onSubIndicatorChange={(sub) => void updateSettings({ chartSubIndicator: sub })}
              showBoll={settings.chartShowBoll}
              onToggleBoll={() => void updateSettings({ chartShowBoll: !settings.chartShowBoll })}
              amountUnit={settings.amountUnit}
              resolvedTheme={resolvedTheme}
              onToast={showToast}
              streamStatus={streamStatus}
              liveIntraday={streamIntraday}
              onPeriodNotify={setWatchlistPeriod}
            />
          )}

          {page === 'holdings' && (
            <>
              <div style={{ display: activeFundDetailId ? 'none' : 'block' }}>
                <HoldingsView
                  holdings={holdings}
                  quotes={quotes}
                  privacy={settings.privacy}
                  amountUnit={settings.amountUnit}
                  onSaveHoldings={async (next) => {
                    const saved = await window.finDockApi.saveHoldings(next);
                    setHoldings(saved);
                  }}
                  onUpdatePrivacy={async (patch: Partial<PrivacySettings>) => {
                    await updateSettings({ privacy: { ...settings.privacy, ...patch } });
                  }}
                  onRefreshQuotes={() => refreshQuotes(undefined, true)}
                  onInspectAsset={handleInspectHoldingAsset}
                  onToast={showToast}
                />
              </div>
              {activeFundDetailId && (
                <FundDetailView
                  fundId={activeFundDetailId}
                  holding={holdings.find((h) => h.code === activeFundDetailId)}
                  privacy={settings.privacy}
                  amountUnit={settings.amountUnit}
                  resolvedTheme={resolvedTheme}
                  onBack={handleCloseFundDetail}
                />
              )}
            </>
          )}

          {page === 'settings' && (
            <SettingsView
              settings={settings}
              appVersion={appVersion}
              updateState={updateState}
              streamStatus={streamStatus}
              onCheckUpdate={handleCheckUpdateManual}
              onOpenUpdateModal={() => setUpdateModalOpen(true)}
              onRollbackHotUpdate={handleRollbackHotUpdate}
              onUpdateSettings={updateSettings}
              onDataImported={reloadUserData}
              onToast={showToast}
            />
          )}
        </div>
      </main>

      {quickLook && (
        <StockQuickLookModal
          code={quickLook.code}
          siblingCodes={quickLook.siblingCodes}
          contextLabel={quickLook.contextLabel}
          quote={quotes[quickLook.code]}
          inWatchlist={watchlist.includes(quickLook.code)}
          onChangeCode={(nextCode) => {
            setQuickLookStack((prev) =>
              prev.length === 0
                ? prev
                : [...prev.slice(0, -1), { ...prev[prev.length - 1], code: nextCode }],
            );
            void refreshQuotes([nextCode], false);
          }}
          onAddWatchlist={handleAddWatchlistFromGlobal}
          onRefreshQuote={(c) => refreshQuotes([c], true)}
          onBack={
            quickLookStack.length > 1 || Boolean(quickLook.parentSheetLabel)
              ? handleQuickLookBack
              : undefined
          }
          backLabel={
            quickLookStack.length > 1
              ? quotes[quickLookStack[quickLookStack.length - 2].code]?.name ||
                quickLookStack[quickLookStack.length - 2].code
              : quickLook.parentSheetLabel
          }
          onClose={handleQuickLookCloseAll}
          zIndex={quickLook.parentSheetLabel || quickLookStack.length > 1 ? 58 : 55}
          adjust={settings.chartAdjust}
          onAdjustChange={(adj) => void updateSettings({ chartAdjust: adj })}
          subIndicator={settings.chartSubIndicator}
          onSubIndicatorChange={(sub) => void updateSettings({ chartSubIndicator: sub })}
          showBoll={settings.chartShowBoll}
          onToggleBoll={() => void updateSettings({ chartShowBoll: !settings.chartShowBoll })}
          amountUnit={settings.amountUnit}
          resolvedTheme={resolvedTheme}
          streamStatus={streamStatus}
          liveIntraday={streamIntraday}
          onPeriodNotify={setQuickLookPeriod}
        />
      )}

      {updateModalOpen && updateState && (
        <UpdateModal
          state={updateState}
          platform={platform}
          onClose={() => setUpdateModalOpen(false)}
          onCheck={handleCheckUpdateManual}
          onDownload={handleDownloadUpdate}
          onApply={handleApplyUpdate}
          onIgnoreVersion={async (ver) => {
            await updateSettings({ ignoredUpdateVersion: ver });
            setUpdateModalOpen(false);
            showToast('info', `已暂忽略 v${ver} 提醒，后续仍可在「应用设置」中手动检查更新`);
          }}
          onRollback={handleRollbackHotUpdate}
        />
      )}

          {toast && (
        <div className="toast-container">
          <div className="toast-pill">
            <span
              className="status-dot"
              style={{
                background:
                  toast.type === 'danger'
                    ? 'var(--rise)'
                    : toast.type === 'success'
                      ? 'var(--fall)'
                      : 'var(--accent)',
              }}
            />
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      <MobileNavBar
        page={page}
        moreOpen={mobileMoreOpen}
        onToggleMore={setMobileMoreOpen}
        onSelectPage={(nextPage) => {
          setActiveFundDetailId(null);
          setActiveSector(null);
          setPage(nextPage);
          if (contentScrollRef.current) contentScrollRef.current.scrollTop = 0;
        }}
        theme={settings.theme}
        onCycleTheme={handleCycleTheme}
        statusLabel={
          streamStatus?.connected && streamStatus.activeCode
            ? streamStatus.mode === 'sse'
              ? 'SSE 实时'
              : '实时刷新'
            : tradingSession.label
        }
        isLive={Boolean(
          (streamStatus?.connected && streamStatus.activeCode) || tradingSession.isLive,
        )}
      />
    </div>
  );
};
