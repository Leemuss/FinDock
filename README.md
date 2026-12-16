<div align="center">

<img src="./docs/assets/findock-icon.svg" alt="FinDock Logo" width="96" height="96" />

# FinDock（财坞）

**克制、顺滑的跨平台全球股市、A 股与基金只读行情工作台 · SSE 实时推送 · 14 周期专业 K 线 · 逐笔主力资金流 · 多因子综合选股 · ±1.5σ 对数回归通道**

*Open-source, read-only macOS, Windows & Android global stock, world index, A-share & mutual fund workbench featuring SSE real-time streaming, 14-period K-line charts, intraday tape & main-force capital flow, multi-factor stock screener, 7-tab daily market data center & ±1.5σ log-regression channels.*

<p>
  <a href="https://leemuss.github.io/FinDock/">
    <img src="https://img.shields.io/badge/Official_Website-官网主页-007aff?style=for-the-badge&logo=safari&logoColor=white" alt="Official Website" />
  </a>
  <a href="https://github.com/Leemuss/FinDock/releases/latest">
    <img src="https://img.shields.io/github/v/release/Leemuss/FinDock?style=for-the-badge&label=Latest%20Release&color=16a34a" alt="Latest Release" />
  </a>
  <a href="https://github.com/Leemuss/FinDock/releases">
    <img src="https://img.shields.io/github/downloads/Leemuss/FinDock/total?style=for-the-badge&label=Downloads&color=0ea5e9" alt="Downloads" />
  </a>
  <a href="https://github.com/Leemuss/FinDock/blob/main/package.json">
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Android-1d4ed8?style=for-the-badge&logo=apple&logoColor=white" alt="Platform" />
  </a>
  <a href="https://github.com/Leemuss/FinDock">
    <img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge" alt="MIT License" />
  </a>
</p>

<p>
  <a href="https://leemuss.github.io/FinDock/">🌐 官方宣传主页</a>
  &nbsp;·&nbsp;
  <a href="#-实机界面一览">🖼️ 实机截图</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Leemuss/FinDock/releases/latest">📦 下载最新版本</a>
  &nbsp;·&nbsp;
  <a href="#-专业多周期-k-线与交互图表">📈 专业图表</a>
  &nbsp;·&nbsp;
  <a href="#-完整-11-大核心模块">🧩 十一大模块</a>
  &nbsp;·&nbsp;
  <a href="#-english-overview">🇺🇸 English</a>
</p>

<br />

<img src="./docs/screenshots/02-watchlist-kline.png" alt="FinDock 自选股 · 14 周期专业 K 线与紧凑 3×3 盘口头部" width="100%" />

</div>

---

## 🖼️ 实机界面一览

FinDock 原生适配 **Apple HIG 独立明暗双主题**（浅色 / 深色 / 跟随系统）及 **Android 移动端触控交互**，以下均为实机运行截图：

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/01-market-overview.png" alt="市场概览与全球股指" width="100%" />
      <br />
      <sub><b>市场概览</b> · A 股 10 大指数、27 个全球股指速览、全市场广度与行业主力资金流</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/03-intraday-orderflow.png" alt="盘中主力资金流与逐笔成交" width="100%" />
      <br />
      <sub><b>分时逐笔 &amp; 主力资金流</b> · 手数/金额大单高亮 + 分钟级超大单/大单资金流向曲线</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/04-stock-screener.png" alt="多因子综合选股工作台" width="100%" />
      <br />
      <sub><b>综合选股工作台</b> · 8 套客观因子策略预设 + 多维行情/估值/盈利/资金自由筛选</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/05-daily-data.png" alt="股票每日数据中心" width="100%" />
      <br />
      <sub><b>股票每日数据中心</b> · 每日股票、主力资金流、涨停复盘、龙虎榜、大宗、分红与 ETF</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/06-index-channel-dark.png" alt="深色模式 · H00922 指数对数回归通道" width="100%" />
      <br />
      <sub><b>深色模式 · 指数分析</b> · 中证红利全收益 H00922 与全球基准 ±1.5σ 对数回归通道</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/07-quicklook-dark.png" alt="深色模式 · macOS Quick Look 悬浮看盘窗" width="100%" />
      <br />
      <sub><b>深色模式 · Quick Look 悬浮窗</b> · 不打断榜单分页上下文，支持 ‹ 1 / 25 › 连看与 Esc 关闭</sub>
    </td>
  </tr>
</table>

---

## ✨ 为什么选择 FinDock（财坞）？

传统看盘软件往往充斥广告弹窗、推销消息、强制登录与陈旧的控件；而网页看盘又缺乏系统级的快捷切换、本地持仓隐私保护与长周期量化通道分析。

**FinDock（财坞）** 回归金融信息工具的本质——**零广告、零账号、纯本地只读、原生桌面质感**：

| 维度 | 传统行情软件 / 网页看盘 | **FinDock（财坞）** |
| :--- | :--- | :--- |
| **全球覆盖** | 多数桌面工具仅限单一市场 | **全球 37 大股指 + 全市场检索**：美股/美股粉单 OTC/港股/日韩台德英股/A股/基金/黄金外汇期货，行业板块支持点击钻取分页成分股与主力资金分类排序 |
| **选股与每日数据** | 需切换多个网页或昂贵终端 | **多因子综合选股 + 7 大每日数据中心**：8 套客观预设 + 自由组合选股；一站聚合每日股票、主力资金流、涨停复盘池、龙虎榜、大宗交易、分红配送与每日 ETF |
| **实时推送与盘口** | 全量秒级轮询易被风控、缺逐笔资金 | **L1 SSE 实时直连 + 逐笔/主力资金流**：单焦点 SSE 实时增量推送（断线退避 + 休眠挂起）与 L2/L3 分层刷新；内置分时逐笔手数/金额大单高亮及分钟级超大单/大单资金流向图 |
| **热更新体验** | 每次小改动都要重装安装包 | **双模式版本热更新**：轻量级 SHA-256 校验热补丁秒级免重装生效（加载失败自动回退），内核升级自动带进度条下载安装包 |
| **桌面体验** | 界面臃肿、弹窗多、macOS 适配差 | **原生级跨平台设计语言**：macOS 毛玻璃交通灯侧栏 + Windows 融合无边框顶栏 + Quick Look 悬浮看盘窗 + 独立明暗双主题 + 严格表格列对齐 |
| **K 线看盘** | 周期少、指标遮挡或缩放卡顿 | **14 周期高分 Canvas 图表引擎**：分时/五日/日/周/月/季/半年/年及 1~120 分钟 K 线、独立均线与复权条、3×3 动态着色盘口、防遮挡浮窗与全序列 VOL/MACD/KDJ/RSI/BOLL |
| **长周期量化** | 少有全收益对数回归通道工具 | **内置中证红利全收益 H00922 与核验目录**：±1.5σ 对数回归通道、复利年化/月化/周化、个股局部通道与双侧阶段观察 |
| **隐私与安全** | 强制注册、持仓上传云端 | **100% 本地只读**：不连券商、不传云端、支持份额/金额/盈亏/合计分别掩码、脱敏日志、原子 JSON 落盘 |
| **多端覆盖** | 电脑与手机端数据割裂、需中转服务器 | **macOS + Windows + Android 三端纯本地直连**：桌面原生毛玻璃窗口 + Android 原生 Capacitor APK（底层直连行情源无跨域/无代理、底部导航栏、双指捏合缩放 K 线、与桌面端 100% 互通的 SHA-256 备份） |
| **开放透明** | 闭源收费插件 | **MIT 开源免费**：Electron + Capacitor + React + TypeScript 构建，数据完全掌握在用户本机 |

---

## 📦 全平台下载（v1.6.2）

> 官网直链与 GitHub Releases 同步发布，桌面端与 Android 端均内置 **自动新版本检测与弹窗提示**（支持桌面端极速热补丁 / 安装包升级与 Android APK 一键直装覆盖升级）。也可直接前往 [GitHub Releases](https://github.com/Leemuss/FinDock/releases) 查看全部构建产物。

| 操作系统 | 架构 / 版本 | 下载链接 | 说明 |
| :--- | :--- | :--- | :--- |
| **macOS** | Apple Silicon (M1 / M2 / M3 / M4) | [FinDock-1.6.2-mac-arm64.dmg](https://github.com/Leemuss/FinDock/releases/download/v1.6.2/FinDock-1.6.2-mac-arm64.dmg) | 推荐 M 系列芯片 Mac |
| **macOS** | Intel (x64) | [FinDock-1.6.2-mac-x64.dmg](https://github.com/Leemuss/FinDock/releases/download/v1.6.2/FinDock-1.6.2-mac-x64.dmg) | 适配 Intel 处理器 Mac |
| **Windows** | Windows 10 / 11 标准安装版 (x64) | [FinDock-Setup-1.6.2.exe](https://github.com/Leemuss/FinDock/releases/download/v1.6.2/FinDock-Setup-1.6.2.exe) | NSIS 向导安装，支持自定义目录 |
| **Windows** | Windows 10 / 11 绿色便携版 (x64) | [FinDock-Portable-1.6.2.exe](https://github.com/Leemuss/FinDock/releases/download/v1.6.2/FinDock-Portable-1.6.2.exe) | 免安装单文件，双击即用 |
| **Android** | Android 5.1+ 通用签名直装版 (APK) | [FinDock-1.6.2-android.apk](https://github.com/Leemuss/FinDock/releases/download/v1.6.2/FinDock-1.6.2-android.apk) | 纯本地直连、新版本自动提示、缩略图滑块与游资追踪 |

> **macOS 首次启动提示**：由于开源构建未使用付费 Apple Developer 证书公证，首次拖入「应用程序」后若系统提示无法验证开发者，在终端执行一次：
> ```bash
> xattr -cr /Applications/FinDock.app
> ```

---

## 📈 专业多周期 K 线与交互图表

股票自选详情与指数行情统一搭载自研高分 DPR Canvas 图表引擎 [MarketChart.tsx](src/renderer/components/MarketChart.tsx)：

- **顶部 14 周期完整切换**：`分时 / 五日 / 日K / 周K / 月K / 季K / 年K` 搭配可展开 `分钟 ▾` 菜单（`1分 / 5分 / 15分 / 30分 / 60分 / 120分` 与 `半年K`）；独立均线信息条实时展示 `MA5 / MA10 / MA20 / MA60` 与右侧 `BOLL(20,2)`、`前复权 / 不复权 / 后复权` 切换，绝不遮挡 K 线。
- **紧凑 3×3 专业盘口头部**：大字号涨跌语义主价与北京时间交易状态条，搭配 3 列 × 3 行对齐核心指标（今开/最高/最低按昨收动态着色、成交量带手/股单位、负市盈率自动标注「亏损」），支持按需展开市净率、振幅、量比与流通市值。
- **主图均线动态联动**：左上角实时显示彩色 `MA5 / MA10 / MA20 / MA60` 数值并随十字光标刷新；可见区间高低极值标注 + 最新价水平虚线与右侧价格胶囊。
- **分时 & 五日双轴**：平滑分时曲线 + 渐变面积填充 + 琥珀色均价线（VWAP）+ 昨收 0 轴虚线 + 左价格 / 右涨跌幅 `%` 对称三色刻度。
- **全景缩略图滑块与物理惯性滑行**：K 线与对数回归通道底部内置 34px 迷你全景走势缩略导航条，单指拖滑块 0.3 秒遍历 100% 历史区间、拖动手柄缩放或点击瞬移；主图支持物理阻尼惯性滑行、`30/60/120/全部` 快捷视野档位与双指捏合缩放。
- **防遮挡十字光标浮窗**：毛玻璃信息浮窗按光标左右象限自动避让，绝不遮挡正在观察的蜡烛；支持滚轮锚定缩放、左键拖拽平移、双击复位、日期定位与键盘方向键逐柱查看。
- **全序列副图指标**：`成交量 (VOL) / MACD / KDJ / RSI` 一键切换，所有指标基于完整已加载序列预计算，缩放平移绝不改变历史数值。

---

## 🧩 完整 12 大核心模块

1. **市场概览 & 行业成分股分页钻取** (`⌘/Ctrl+1`)：A 股十大主要指数 Bento 卡片、全球 8 大核心股指速览条、沪深京全市场涨跌分布与涨跌停统计、领涨行业速览与行业板块主力资金流排行；**点击任意行业即可进入成分股详情页**，支持 `15/20/30条/页` 分页浏览、板块内即时筛选，以及按 `涨幅 / 跌幅 / 主力净流入 / 主力净流出 / 净占比 / 成交额 / 换手率 / 总市值` 8 种维度一键分类排序；**点击任意个股以 macOS Quick Look 悬浮看盘窗就地弹出满宽 K 线与逐笔资金流**，支持上一只/下一只连看与 `Esc` 瞬时关闭，不打断原分页上下文。
2. **全球市场** (`⌘/Ctrl+2`)：收录 **27 个国际主要股指** + **美股热门成交 / 港股核心活跃 / 热门中概股**榜单 + 全市场检索（支持美股、**美股粉单 OTC 如 LKNCY**、港股、日/韩/台/德/英股、沪深 B 股、可转债、现货黄金、主要外汇与国内外期货）。
3. **实时消息** (`⌘/Ctrl+3`)：7×24 财经快讯与国内外公开资讯实时聚合，财经要闻醒目标识，点击在系统浏览器打开原文。
4. **指数行情** (`⌘/Ctrl+4`)：覆盖中国 A 股与全球共 **37 个主要股指**，支持按地区一键切换，查看完整分时、五日与 14 周期 K 线及技术指标。
5. **综合选股** (`⌘/Ctrl+5`)：参考开源项目 [myhhub/stock](https://github.com/myhhub/stock) 选股结构，内置「主力抢筹 / 放量强势 / 高股息红利 / 高成长白马 / 低估蓝筹 / 沪深300主力 / 科创创业活跃 / 全市场成交榜」8 套客观因子策略预设，支持市场板块、指数成分、行业/概念、涨跌幅、换手率、量比、PE(TTM)、PB、股息率、ROE、净利增速、市值与主力净流入自由组合实时筛选。
6. **股票每日数据中心** (`⌘/Ctrl+6`)：参考开源项目 [myhhub/stock](https://github.com/myhhub/stock) 每日数据栏目，一站式聚合 **每日股票行情榜、个股主力资金流向、每日涨停复盘池（连板/首封/封板资金/炸板）、每日龙虎榜明细、大宗交易、分红配送与每日 ETF 排行**，任意行点击直接弹出 Quick Look 悬浮看盘。
7. **游资与机构席位追踪** (`⌘/Ctrl+Y`)：纯本地直连交易所公开盘后龙虎榜与营业部统计，提供 **每日活跃游资榜（内置知名游资/机构/北向/量化/拉萨席位标签图谱及当日扫货个股直达）、营业部历史 1/3/5 日胜率与溢价回测、每日机构专用席位追踪、席位近 90 日买卖轨迹穿透抽屉**，并在个股详情页新增「龙虎榜席位」买五/卖五透视。
8. **指数分析** (`⌘/Ctrl+7`)：内置中证红利全收益 `H00922`（含 `000922` 交易日历复核）与 `000922`，个人核验目录支持扩展 A 股与全球核心基准，绘制 `±1.5σ` 对数回归通道并提供 H00922 通道位置提醒。
9. **个股分析** (`⌘/Ctrl+8`)：支持沪深京 A 股、美股（NASDAQ/NYSE/AMEX）、港股、场内 ETF/LOF（前复权已收盘日线）与场外公募基金（单位净值严格隔离不混用），支持 `60日 / 120日 / 图上选起点 / 起止日期` 局部通道与双侧结构阶段观察。
10. **自选股 & 盘中逐笔/主力资金流/龙虎榜席位** (`⌘/Ctrl+9`)：支持 A 股、美股、港股、英股、ETF、全球股指与场外基金混合搜索添加（东财+腾讯双源兜底），自动标注市场与原币种（`$` / `HK$` / `£`），内置 **14 周期专业 K 线 + 分时逐笔成交明细 + 盘中分钟级主力资金流向曲线 + 个股近期龙虎榜席位透视**。
11. **持有统计 & 独立基金详情页** (`⌘/Ctrl+0`)：份额、估算市值与当日盈亏汇总，支持四项独立隐私掩码与多币种原币标注；点击股票就地弹出 Quick Look 看盘，点击场外基金打开独立详情页，严格区分「盘中估算」与「官方确认净值」。
12. **应用设置、实时推送与数据备份** (`⌘/Ctrl+,`)：浅色/深色/跟随系统主题、三档字体密度、金额单位、**L1 单焦点 SSE 实时直连开关与 L2 列表刷新频率（3秒 / 5秒 / 10秒 / 15秒）**、双模式版本热更新、脱敏诊断日志、桌面端与 Android 100% 互通的 SHA-256 校验备份导入导出及开源参考致谢。

---

## 🚀 本地开发与构建

> Windows PowerShell 建议使用 `npm.cmd` 执行命令。

```bash
# 1. 克隆仓库并安装依赖
git clone https://github.com/Leemuss/FinDock.git
cd FinDock
npm install

# 2. 运行类型检查与离线单元测试（Vitest）
npm run typecheck
npm test

# 3. 启动桌面端开发模式或打包安装包
npm run dev          # 热重载开发模式
npm run start        # 构建并直接启动桌面应用
npm run package:win  # 打包 Windows NSIS 安装版 + Portable 绿色版
npm run package:mac  # 打包 macOS Apple Silicon + Intel DMG / ZIP
npm run cap:sync     # 同步前端构建到 android/ 原生 Capacitor 工程（可通过 Android Studio / GitHub Actions 编译 APK）
```

---

## ❓ 常见问题 (FAQ)

- **Q：会上传我的自选股或持仓金额吗？**
  A：不会。FinDock 无任何后端服务器与用户账号体系，所有用户文件仅通过原子写入保存在本机数据目录，诊断日志经过严格脱敏。
- **Q：网络波动或接口限流时会清空我的数据吗？**
  A：不会。内置 `SingleFlight` 并发去重、多源回退与空响应防护，接口异常时自动保留最近一次有效本地缓存。
- **Q：通道位置提醒和阶段观察可以当作买卖信号吗？**
  A：不可以。对数回归通道与阶段观察是纯历史统计学描述工具，不预测未来走势，亦不构成任何投资建议。

---

## 🇺🇸 English Overview

**FinDock** is an open-source, cross-platform (**macOS, Windows & Android**) read-only workstation for **37 world stock indices, US/HK/global equities, China A-shares, ETFs, and mutual funds**, built with **Electron 34 + Capacitor 6 + React 18 + TypeScript 5.7 + Vite 6 + Vitest 3**.

- **Global Markets & 37 World Indices**: Americas (DJIA, S&P 500, NASDAQ, NDX100, TSX, BVSP, MXX), APAC & HK/TW (HSI, HSTECH, N225, KOSPI, TWII, SENSEX, STI, AS51, VNINDEX, JKSE), Europe (FTSE 100, DAX 30, CAC 40, Euro Stoxx 50, SMI, AEX, IBEX 35, FTSE MIB, RTS), China A-shares, plus US/HK/China ADR leaderboards and global ticker search.

- **Native-Inspired Financial UI**: macOS `hiddenInset` + `vibrancy`, frameless Windows chrome with Win32 dialog freeze guards, independent Light/Dark/System palettes, directional trend pills, intraday range indicators, and strict `tabular-nums` alignment.
- **High-DPI 14-Period Market Chart & Intraday Order Flow**: Intraday, 5-day, daily/weekly/monthly/quarterly/semi-annual/annual and `1/5/15/30/60/120m` candlestick Canvas charts with dedicated hover-synced MA5/10/20/60 & adjust bar, compact 3×3 previous-close colored quote header, tick-by-tick deal tape (large-order highlights), minute-level main-force/super-large/large capital flow curves, and full-series `VOL / MACD / KDJ / RSI / BOLL`.
- **SSE Real-Time Focus Streaming & Tiered Anti-Rate-Limit Refresh**: Sub-second L1 single-focus SSE streaming for quotes & intraday curves with exponential backoff, fallback polling, and minimize/sleep suspension, paired with visibility-aware L2/L3 batched refresh.
- **Multi-Factor Stock Screener & 7-Tab Daily Data Center**: 8 built-in objective presets + custom server-side screener across boards, indices, industries, concepts, valuation, ROE, dividend yield & capital flow, plus daily stocks, capital-flow rankings, limit-up pool, dragon-tiger list (龙虎榜), block trades, dividends & daily ETFs.
- **Quantitative Log-Regression Channels**: Calendar-day natural-log regression (`±1.5σ`) for CSI Dividend Total Return (`H00922`), verified global benchmark catalog, A-shares/US/HK/ETFs, and OTC mutual funds with local trend channels & causal stage observations.
- **macOS Quick Look Inspector, Sector Drill-Down & Dual-Mode Hot Updates**: Click any stock in screener, daily data, or sector constituents to inspect in a frosted Quick Look sheet (`‹ 1 / N ›` stepper & `Esc` close) without losing pagination/scroll context; SHA-256 verified hot patches & installer downloader built in.
- **Privacy First & Zero Cloud**: 100% local atomic JSON storage, granular holding privacy masks, SHA-256 verified backups, and zero telemetry.

> **Search Keywords / 标签**：`FinDock` `财坞` `开源看盘软件` `macOS股票软件` `Windows行情客户端` `Android看盘APK` `A股看盘` `美股行情` `港股行情` `美股粉单` `全球股指` `SSE实时行情` `14周期K线图` `分时逐笔成交` `主力资金流向` `综合选股` `涨停复盘` `龙虎榜` `大宗交易` `每日ETF` `中证红利全收益` `对数回归通道` `公募基金净值` `桌面热更新` `Electron Finance` `Android Stock App` `Stock Screener` `Open-Source Stock Workbench`

---

## 🙏 参考与致谢 / Acknowledgements

- **[myhhub/stock (InStock)](https://github.com/myhhub/stock)**：FinDock 的「综合选股」多维筛选模型与「股票每日数据中心（每日股票、主力资金流、涨停复盘、龙虎榜、大宗交易、分红配送、每日 ETF）」栏目设计参考借鉴了开源项目 [myhhub/stock](https://github.com/myhhub/stock) 的优秀思路，特此向原作者及开源社区致谢！

---

## ⚠️ 免责声明

FinDock（财坞）仅提供公开市场信息的本地只读展示与统计学计算参考，不连接任何券商交易接口，不构成任何投资建议。行情与资讯均来自公开第三方网络端点，可能存在延迟、缺失或结构调整，请以交易所及基金管理人正式披露为准。
