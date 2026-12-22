<div align="center">

<img src="./docs/assets/findock-icon.svg" alt="FinDock Logo" width="96" height="96" />

# FinDock（财坞）

**跨平台 macOS / Windows / Android 全球股市、A 股与公募基金纯只读看盘工作台**

*Cross-platform (macOS, Windows & Android) read-only global stock, world index, A-share & mutual fund workbench featuring 14-period K-line charts, SSE live streaming, full-market turnover analytics, intraday tape & capital flow, multi-factor screener, 7-tab daily data center, hot-money LHB seat tracking, objective stock highlights/risks & ±1.5σ log-regression channels.*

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
  <a href="#-全平台下载v180">
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Android-1d4ed8?style=for-the-badge&logo=apple&logoColor=white" alt="Platform" />
  </a>
</p>

<p>
  <a href="https://leemuss.github.io/FinDock/">🌐 官方主页</a>
  &nbsp;·&nbsp;
  <a href="#-实机界面一览">🖼️ 实机截图</a>
  &nbsp;·&nbsp;
  <a href="#-功能一览">✨ 功能一览</a>
  &nbsp;·&nbsp;
  <a href="#-全平台下载v180">📦 全平台下载</a>
  &nbsp;·&nbsp;
  <a href="#-常见问题-faq">❓ FAQ</a>
  &nbsp;·&nbsp;
  <a href="#-english-overview">🇺🇸 English</a>
</p>

<br />

<img src="./docs/screenshots/02-watchlist-kline.png" alt="FinDock 自选股 · 14 周期专业 K 线与紧凑 3×3 盘口头部" width="100%" />

</div>

---

## 🖼️ 实机界面一览

FinDock 适配 **Apple HIG 独立明暗双主题**（浅色 / 深色 / 跟随系统）与 **Android 移动端触控导航**，以下均为实机运行截图：

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/01-market-overview.png" alt="市场概览与全球股指" width="100%" />
      <br />
      <sub><b>市场概览</b> · A 股 10 大指数、市场成交额波动、27 个全球股指速览与行业主力资金流</sub>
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
      <sub><b>综合选股工作台</b> · 10 套客观因子策略预设 + 多维自由筛选 + 一键批量加入自选分组</sub>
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
      <img src="./docs/screenshots/07-quicklook-dark.png" alt="深色模式 · macOS Quick Look 多层悬浮看盘窗" width="100%" />
      <br />
      <sub><b>深色模式 · 毛玻璃 Quick Look 看盘</b> · 支持多层堆栈「← 返回上一级」、亮点风险体检与股东户数</sub>
    </td>
  </tr>
</table>

---

## ✨ 功能一览

FinDock（财坞）共包含 **12 大核心模块**，桌面端与 Android 端不登录亦可纯本地免费直连使用，亦支持可选云账号实现多端自动同步：

### 一、行情概览、市场成交额与全球市场

| 模块 | 快捷键 | 功能说明 |
| :--- | :---: | :--- |
| **市场概览 & 市场成交额** | `⌘/Ctrl+1` | 展示 A 股 10 大核心指数 Bento 卡片、**沪深北全市场成交额与历史波动图**（盘中线性推算全天量能 + 毛玻璃放大窗 + K 线级惯性滑动/双指缩放/缩略图导览 + 区间联动明细）、全球股指速览、市场广度及行业成分股 8 维排序钻取与滚动位置记忆。 |
| **全球市场** | `⌘/Ctrl+2` | 收录美洲、亚太港台、欧洲共 **27 个国际主要股指**，内置 **美股热门 / 港股核心活跃 / 热门中概股** 榜单；支持双源检索 A 股、北交所、ETF/LOF、公募基金、美股、美股粉单 OTC（如 `LKNCY`）、港股、日韩台欧股、外汇与期货。 |
| **实时消息** | `⌘/Ctrl+3` | 实时聚合 7×24 财经快讯与公开财经资讯，支持分类筛选与财经要闻标识。 |
| **指数行情** | `⌘/Ctrl+4` | 覆盖 A 股 10 大指数与全球 27 大股指（共 **37 个主要股指**），按地区分组查看完整分时、五日与 14 周期专业 K 线及副图指标。 |

### 二、专业多周期图表、客观体检与盘中资金流

- **14 周期高分 DPR Canvas K 线引擎**：支持 `分时 / 五日 / 日K / 周K / 月K / 季K / 年K` 与 `1/5/15/30/60/120分`、`半年K`，独立 `MA5/MA10/MA20/MA60` 动态均线与复权条、`BOLL(20,2)`、全序列 `VOL / MACD / KDJ / RSI` 副图联动、34px 全景缩略图滑块与惯性滑动，以及多源自动容灾回退。
- **L1 单焦点 SSE 实时直连 & 分层刷新**：焦点标的毫秒级 SSE 增量推送报价与分时曲线，窗口后台自动休眠节流；自选与持仓列表支持 `3 / 5 / 10 / 15 秒` 批量刷新。
- **分时逐笔成交 & 主力资金流**：大单/超大单高亮筛选，分钟级主力/超大单/大单累计净流入曲线与历史明细。
- **客观亮点、风险点与多期股东户数**：基于公开财报与公告自动提取盈利能力、成长、估值、质押、解禁、违规、涉诉等客观事实标签，并展示近 16 期股东户数与筹码集中度变化曲线。

### 三、选股、每日数据、游资追踪与量化通道

| 模块 | 快捷键 | 功能说明 |
| :--- | :---: | :--- |
| **综合选股** | `⌘/Ctrl+5` | 内置 **10 套客观多因子预设** + 自由条件组合实时筛选，支持一键批量加入指定自选分组并自动记录加入基准价。 |
| **股票每日数据中心** | `⌘/Ctrl+6` | 一站聚合 **7 大每日复盘栏目**：每日股票、主力资金流、涨停复盘池、龙虎榜、大宗交易、分红配送与每日 ETF。 |
| **游资与机构席位追踪** | `⌘/Ctrl+Y` | **Pro 专属**：活跃游资席位图谱、近 1/3/6/12 月营业部胜率回测、机构专用席位追踪、整行点击穿透近 5 年历史买卖轨迹。 |
| **指数与个股对数回归通道** | `⌘/Ctrl+7/8` | 中证红利全收益 `H00922` 与全球基准 `±1.5σ` 对数回归通道；个股/ETF 与场外公募基金单位净值严格隔离计算。 |

### 四、专业自选列表、持有统计与多端能力

- **专业自选列表（19 项可自定义字段 + 自选后收益追踪）** (`⌘/Ctrl+9`)：支持自定义彩色分组、任意表头排序、**19 项实时行情与自选复盘字段**（最新、涨幅、涨跌、自选后收益、自选价差、加入价、换手、成交额、量比、振幅、市盈率、市净率、总市值、流通市值、今开、最高、最低、昨收、加入日期）及 4 套快捷列方案；点击任意标的统一弹出毛玻璃 Quick Look 看盘窗。
- **持有统计 & 场外基金详情** (`⌘/Ctrl+0`)：持仓市值与当日盈亏统计，四项独立隐私掩码保护，场外基金严格区分盘中估算与官方确认净值。
- **全端一键热更新 & 原生备份**：桌面端与 Android 端均支持轻量热更新包秒级在线升级（异常自动回退内置版本）；Android 端备份直接导出至 `/storage/emulated/0/Download/FinDock/` 并支持一键分享。
- **可选云账号与四端同步（免费版 / 云服务增强版 Pro）**：未登录可纯本地免费使用；登录可选云账号后支持跨端同步自选、分组、基准价与持仓，并遵循合规云端存储与服务器资源分摊原则。

---

## 📦 全平台下载（v1.10.1）

> 官网直链与 GitHub Releases 同步发布，桌面端与 Android 端均内置自动更新与热更新。也可前往 [GitHub Releases](https://github.com/Leemuss/FinDock/releases) 查看全部历史版本。

| 操作系统 | 架构 / 版本 | 下载链接 | 说明 |
| :--- | :--- | :--- | :--- |
| **macOS** | Apple Silicon (M1 / M2 / M3 / M4) | [FinDock-1.10.1-mac-arm64.dmg](https://github.com/Leemuss/FinDock/releases/download/v1.10.1/FinDock-1.10.1-mac-arm64.dmg) | 适配 M 系列芯片 Mac，原生毛玻璃交通灯顶栏 |
| **macOS** | Intel (x64) | [FinDock-1.10.1-mac-x64.dmg](https://github.com/Leemuss/FinDock/releases/download/v1.10.1/FinDock-1.10.1-mac-x64.dmg) | 适配 Intel 处理器 Mac |
| **Windows** | Windows 10 / 11 标准安装版 (x64) | [FinDock-Setup-1.10.1.exe](https://github.com/Leemuss/FinDock/releases/download/v1.10.1/FinDock-Setup-1.10.1.exe) | NSIS 向导安装，支持自定义目录与秒级热更新 |
| **Windows** | Windows 10 / 11 绿色便携版 (x64) | [FinDock-Portable-1.10.1.exe](https://github.com/Leemuss/FinDock/releases/download/v1.10.1/FinDock-Portable-1.10.1.exe) | 免安装单文件，双击即用 |
| **Android** | Android 5.1+ 永久签名直装版 (APK) | [FinDock-1.10.1-android.apk](https://github.com/Leemuss/FinDock/releases/download/v1.10.1/FinDock-1.10.1-android.apk) | 支持本地直连、原生下载目录备份、秒级热更新与直接覆盖升级 |

> **macOS 首次启动提示**：首次拖入「应用程序」后若系统提示无法验证开发者，在终端执行一次：
> ```bash
> xattr -cr /Applications/FinDock.app
> ```

---

## ❓ 常见问题 (FAQ)

- **Q：不登录账号可以使用吗？会强行上传我的自选股或持仓吗？**
  A：可以。桌面端与 Android 端默认采用**纯本地原子存储模式**，不登录也能完整使用行情、K 线、选股与本地自选持仓；仅当你主动登录可选云端账号时才会开启跨端同步，诊断日志严格脱敏。
- **Q：Android 端导出的备份保存在哪里？**
  A：导出后直接写入手机公共目录 `/storage/emulated/0/Download/FinDock/findock-backup-YYYYMMDD-HHmmss.json`（手机「文件管理 → 下载 / Download → FinDock」可直接查看，卸载重装不丢失），并支持一键系统分享转发。
- **Q：网络波动或某一历史接口异常时图表会空白吗？**
  A：不会。图表与回归分析内置多源自动回退与空响应防护，异常时自动切换可用源或保留有效本地缓存。
- **Q：亮点/风险点体检、通道位置提醒或游资追踪数据可以当作买卖信号吗？**
  A：不可以。上述功能均属于公开数据的客观展示与统计学规则整理，不预测未来走势，亦不构成任何投资或买卖建议。

---

## 🇺🇸 English Overview

**FinDock** is a cross-platform (**macOS, Windows & Android**) read-only financial workstation designed with an Apple HIG / macOS native-inspired UI.

- **Global Markets & 37 World Indices**: 10 China A-share indices + 27 Americas/APAC/Europe indices, A-share full-market turnover analytics, US/HK/China ADR leaderboards, sector constituent 8-way sorting, and dual-source global search (including US OTC Pink Sheets like `LKNCY`).
- **14-Period Interactive Charts & SSE Streaming**: High-DPI Canvas K-line charts (`intraday` through `year` and `1–120m`), bottom overview minimap scrubber, damped inertial fling, full-series `VOL / MACD / KDJ / RSI / BOLL`, multi-source failover, and L1 SSE focus streaming.
- **Customizable Watchlist, Screener, Daily Data & Hot-Money Tracking**: 19 customizable sortable watchlist metrics with custom color groups and post-add return tracking; 10-preset multi-factor screener; 7-tab daily data center; clickable LHB hot-money seats & institution trails; objective fundamental highlights/risks & shareholder count trends; plus `±1.5σ` log-regression channels.
- **Seamless Cross-Platform Updates & Unlimited Cloud Sync**: One-click SHA-256 hot updates across macOS, Windows & Android, native Android Downloads backups, unlimited multi-device cloud sync, 5-year historical archive & Top-10 shareholder holdings detail.

> **Keywords**：`FinDock` `财坞` `macOS股票软件` `Windows行情客户端` `Android看盘APK` `A股看盘` `美股行情` `港股行情` `全球股指` `市场成交额` `SSE实时行情` `14周期K线图` `分时逐笔成交` `主力资金流向` `综合选股` `涨停复盘` `龙虎榜` `游资追踪` `股东户数` `对数回归通道` `公募基金净值` `全端热更新`

---

## 🙏 参考与致谢 / Acknowledgements

- **[myhhub/stock (InStock)](https://github.com/myhhub/stock)**：FinDock 的「综合选股」多维筛选模型与「股票每日数据中心（每日股票、主力资金流、涨停复盘、龙虎榜、大宗交易、分红配送、每日 ETF）」栏目设计参考借鉴了开源项目 [myhhub/stock](https://github.com/myhhub/stock) 的优秀思路，特此向原作者及开源社区致谢！

---

## ⚠️ 免责声明

FinDock（财坞）仅提供公开市场信息的只读展示、统计学整理与跨端同步效率工具，不连接任何券商交易接口，不构成任何投资或买卖建议。行情与资讯均来自公开第三方网络端点，可能存在延迟、缺失或结构调整，请以交易所及基金管理人正式披露为准。
