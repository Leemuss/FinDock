<div align="center">

<img src="./docs/assets/findock-icon.svg" alt="FinDock Logo" width="96" height="96" />

# FinDock（财坞）

**跨平台 macOS / Windows / Android 全球股市、A 股与公募基金纯本地只读行情工作台**

*Open-source, read-only macOS, Windows & Android global stock, world index, A-share & mutual fund workbench featuring multi-source 14-period K-line charts, SSE live streaming, intraday tape & capital flow, multi-factor stock screener, 7-tab daily data center, hot-money LHB seat tracking & ±1.5σ log-regression channels.*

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
    <img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge&logoColor=white" alt="MIT License" />
  </a>
</p>

<p>
  <a href="https://leemuss.github.io/FinDock/">🌐 官方主页</a>
  &nbsp;·&nbsp;
  <a href="#-实机界面一览">🖼️ 实机截图</a>
  &nbsp;·&nbsp;
  <a href="#-功能详细说明">📋 功能详细说明</a>
  &nbsp;·&nbsp;
  <a href="#-全平台下载v164">📦 全平台下载</a>
  &nbsp;·&nbsp;
  <a href="#-本地开发与构建">🚀 本地开发</a>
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
      <img src="./docs/screenshots/07-quicklook-dark.png" alt="深色模式 · macOS Quick Look 多层悬浮看盘窗" width="100%" />
      <br />
      <sub><b>深色模式 · Quick Look 悬浮窗</b> · 支持多层堆栈「← 返回上一级」、‹ 1 / N › 连看与 Esc 逐层退回</sub>
    </td>
  </tr>
</table>

---

## 📋 功能详细说明

FinDock（财坞）共包含 **12 大业务模块** 与 **三端原生基础设施**，全量功能均以纯本地只读方式直连公开行情端点运行：

### 一、行情概览与全球市场

| 模块 | 快捷键 | 详细功能说明 |
| :--- | :---: | :--- |
| **市场概览 & 行业钻取** | `⌘/Ctrl+1` | 展示 A 股 10 大核心指数 Bento 卡片、全球 8 大主要股指速览条、沪深京全市场涨跌家数分布与涨跌停统计、领涨行业及行业板块主力资金流排行。<br>• **行业成分股钻取**：点击任意行业进入成分股列表，支持 `15 / 20 / 30 条/页` 分页、板块内关键词筛选，以及按 `涨幅 / 跌幅 / 主力净流入 / 主力净流出 / 净占比 / 成交额 / 换手率 / 总市值` 8 维排序。<br>• **滚动上下文记忆**：返回市场概览时自动恢复原有滚动条位置与筛选状态。 |
| **全球市场** | `⌘/Ctrl+2` | 收录美洲、亚太港台、欧洲共 **27 个国际主要股指**，内置 **美股热门成交 / 港股核心活跃 / 热门中概股** 榜单。<br>• **全市场检索（东财 + 腾讯双源兜底）**：支持按代码、中文名、拼音检索 A 股（沪/深/京）、场内 ETF/LOF、场外公募基金、美股、**美股粉单 OTC（如 `LKNCY`）**、港股、日/韩/台/德/英股、沪深 B 股、可转债、现货黄金、主要外汇与国内外期货。 |
| **实时消息** | `⌘/Ctrl+3` | 实时聚合 7×24 财经快讯与国内外公开财经 RSS 资讯，支持分类筛选与财经要闻标识，点击直接调用系统浏览器打开原文。 |
| **指数行情** | `⌘/Ctrl+4` | 覆盖中国 A 股 10 大指数与全球 27 大股指（共 **37 个主要股指**），按地区快捷分组切换，直接查看完整分时、五日与 14 周期专业 K 线及副图指标。 |

### 二、专业多周期图表、多源回退与盘中资金流

- **14 周期高分 DPR Canvas K 线引擎**（[MarketChart.tsx](src/renderer/components/MarketChart.tsx)）：
  - **周期体系**：顶部 `分时 / 五日 / 日K / 周K / 月K / 季K / 年K` + 可展开 `分钟 ▾` 菜单（`1分 / 5分 / 15分 / 30分 / 60分 / 120分`、`半年K`）。
  - **独立均线与复权条**：顶部独立条实时联动 `MA5 / MA10 / MA20 / MA60` 彩色数值，右侧支持 `BOLL(20,2)` 与 `前复权 / 不复权 / 后复权` 一键切换，不遮挡 K 线区域。
  - **3×3 紧凑盘口头部**：大字号涨跌语义主价 + 北京时间交易状态条，3×3 对齐核心指标（今开/最高/最低按昨收动态着色，成交量区分手/股，负市盈率自动标注「亏损」），按需展开市净率、振幅、量比与流通市值。
  - **分时 & 五日双轴**：平滑曲线 + 渐变面积填充 + 琥珀色均价线（VWAP）+ 昨收基准虚线 + 左价格 / 右涨跌幅 `%` 对称三色刻度。
  - **全序列副图指标**：支持 `成交量 (VOL) / MACD / KDJ / RSI` 切换，所有指标基于完整已加载序列计算，缩放或平移绝不改变历史柱数值。
- **多源高可用图表回退引擎**（[chartFallbacks.ts](src/shared/domain/chartFallbacks.ts)）：
  - 桌面端与 Android 共享同一套零 Node 依赖回退链路：**东财数字分片（带 60 秒断连熔断）→ 腾讯 `proxy.finance.qq.com`（`newfqkline` / `mkline` / `minute` / `day` / `dayus`）→ 新浪 `CN_MarketDataService` / `US_MinKService`**。
  - 支持月 K 线精确聚合为季/半年/年 K 线、5 日分时聚合为 1~60 分钟 K 线，覆盖 A 股、北交所、ETF、港股、美股及粉单（`LKNCY`）与主流股指；前端具备请求序号防竞态覆盖与空态一键重试按钮。
- **全景缩略图滑块与流畅触控**：
  - K 线与对数回归通道底部内置 34px 全景走势缩略导航条，单指拖滑块即可快速遍历 100% 历史区间，支持左右手柄缩放、点击瞬移、物理阻尼惯性滑行、双指捏合缩放、滚轮锚定缩放、双击复位、日期跳转与方向键逐柱查看；十字光标浮窗按左右象限自动避让。
- **L1 单焦点 SSE 实时直连 & 分层刷新**：
  - 当前焦点个股 / 指数 / 悬浮窗通过 SSE 实时增量推送报价与分时曲线（断线自动指数退避并降级轮询，窗口最小化、系统休眠或 App 切后台时自动挂起）；可见自选/持仓列表按 `3 / 5 / 10 / 15 秒` 合并批量刷新，宏观大盘采用安全间隔刷新。
- **分时逐笔成交 & 盘中主力资金流**：
  - **逐笔成交明细**：按时间展示最新成交价、手数、金额与主动买/卖性质，支持一键仅看大单（`≥ 50 万` / `≥ 100 万` 超大单高亮）。
  - **分钟级主力资金流向**：绘制盘中主力、超大单、大单累计净流入曲线，下方汇总近 5 日主力净流入明细。

### 三、选股、每日数据与游资追踪

| 模块 | 快捷键 | 详细功能说明 |
| :--- | :---: | :--- |
| **综合选股** | `⌘/Ctrl+5` | 内置 **8 套客观多因子预设**（主力抢筹 / 放量强势 / 高股息红利 / 高成长白马 / 低估蓝筹 / 沪深300主力 / 科创创业活跃 / 全市场成交榜），并支持按市场板块、指数成分、行业/概念、涨跌幅、换手率、量比、PE(TTM)、PB、股息率、ROE、净利增速、总市值与主力净流入自由组合实时筛选。 |
| **股票每日数据中心** | `⌘/Ctrl+6` | 一站聚合 **7 大每日复盘栏目**：每日股票行情榜、个股主力资金流向、每日涨停复盘池（连板数 / 首封时间 / 封板资金 / 炸板统计）、每日龙虎榜明细、大宗交易、分红配送与每日 ETF 排行；任意行点击弹出 Quick Look 悬浮看盘。 |
| **游资与机构席位追踪** | `⌘/Ctrl+Y` | 直连交易所公开盘后龙虎榜与营业部统计：<br>• **每日活跃游资榜**：内置知名游资、机构专用、北向通道、量化席位与拉萨散户分类标签图谱及当日扫货标的直达；<br>• **营业部胜率回测**：按近 1 月 / 3 月 / 6 月 / 1 年统计上榜次数及 1/3/5/10 日胜率与平均涨幅；<br>• **机构专用席位追踪**：追踪每日机构净买入排行及后 1/3/5 日表现；<br>• **整行点击轨迹穿透 & 三源中文名补全**：点击任意席位整行弹出近 90 日买卖轨迹抽屉（三源批量补全股票中文简称 + 高频标的聚合），个股详情页同步内置「龙虎榜席位」买五/卖五透视。 |

### 四、量化对数回归通道分析（纯历史统计学参考）

| 模块 | 快捷键 | 详细功能说明 |
| :--- | :---: | :--- |
| **指数分析** | `⌘/Ctrl+7` | 内置中证红利全收益 `H00922`（自动用 `000922` 交易日历复核完整性）与 `000922`，支持在个人核验目录扩展沪深 300、中证 500、恒生、恒生科技、标普 500、纳指 100、日经 225、德国 DAX30 等基准；绘制自然日 `±1.5σ` 对数回归通道，计算复利年化/月化/周化增速并提供 H00922 通道位置提醒（东财异常时自动切换腾讯/新浪多年分片历史）。 |
| **个股分析** | `⌘/Ctrl+8` | 支持沪深京 A 股、美股（NASDAQ/NYSE/AMEX 及粉单）、港股、场内 ETF/LOF（前复权已收盘日线）与场外公募基金（官方单位净值），**严格隔离场外净值与场内价格绝不混用**；提供 `60日 / 120日 / 图上选起点 / 起止日期` 局部回归通道与双侧结构阶段观察。 |

### 五、自选、持仓、多层悬浮窗与三端系统能力

- **自选股** (`⌘/Ctrl+9`)：混合管理 A 股、ETF、美股、美股粉单、港股、英股、全球股指与场外基金，自动标注市场与原币种（`¥ / $ / HK$ / £`），内置 14 周期图表 + 分时逐笔 + 主力资金流 + 个股龙虎榜席位。
- **持有统计 & 场外基金详情** (`⌘/Ctrl+0`)：记录持仓份额与持仓金额，汇总估算市值与当日盈亏，支持**份额 / 金额 / 盈亏 / 合计四项独立隐私掩码**；点击场外基金打开独立详情页，严格区分「盘中估算」与「官方确认净值」及确认净值历史曲线。
- **多层 Quick Look 悬浮看盘窗**：在板块成分股、综合选股、每日数据或游资轨迹中点击标的，就地弹出毛玻璃满宽看盘窗；从第一层席位轨迹悬浮窗继续点开标的时**保留第一层不销毁**，第二层左上角提供「`← 返回上一级`」，同时支持 `‹ 1 / N ›` 上下切换、`Esc` / 遮罩点击 / Android 物理返回键逐层回退，点击右上角 `×` 一键关闭全部浮层。
- **应用设置、跨平台备份与自动更新** (`⌘/Ctrl+,`)：
  - **界面与排版**：Apple HIG 浅色 / 深色 / 跟随系统主题、三档字体密度、金额单位（自动/万元/亿元）、全应用表格严格列对齐与 `tabular-nums` 等宽数字。
  - **纯本地存储与三端互通备份**：100% 本地原子 JSON 落盘、脱敏运行诊断日志、含 SHA-256 校验和的备份导出导入（支持只读导入历史 `data/` 目录）。**Android 端内置原生 `FinDockBackup` 插件**：导出直接写入手机公共目录 `/storage/emulated/0/Download/FinDock/`（免存储权限弹窗、卸载重装不丢失，手机文件管理器直接可见），设置页常驻展示完整路径并提供「复制路径」与一键「转发 / 分享到微信」。
  - **全平台自动更新**：桌面端与 Android 端均支持「GitHub Releases API → 官网静态清单 `version.json`」双源高可用检测，首次发现新版本自动弹窗提醒（支持暂忽略此版本）；桌面端支持轻量 SHA-256 热补丁秒级生效（异常自动回退内置版）与安装包下载，Android 端采用仓库永久签名证书，安装 `v1.6.3+` 后后续版本均可直接无损覆盖升级。

---

## 📦 全平台下载（v1.6.4）

> 官网直链与 GitHub Releases 同步发布，内置自动新版本检测与更新提示。也可前往 [GitHub Releases](https://github.com/Leemuss/FinDock/releases) 查看全部历史版本。

| 操作系统 | 架构 / 版本 | 下载链接 | 说明 |
| :--- | :--- | :--- | :--- |
| **macOS** | Apple Silicon (M1 / M2 / M3 / M4) | [FinDock-1.6.4-mac-arm64.dmg](https://github.com/Leemuss/FinDock/releases/download/v1.6.4/FinDock-1.6.4-mac-arm64.dmg) | 适配 M 系列芯片 Mac，原生毛玻璃交通灯顶栏 |
| **macOS** | Intel (x64) | [FinDock-1.6.4-mac-x64.dmg](https://github.com/Leemuss/FinDock/releases/download/v1.6.4/FinDock-1.6.4-mac-x64.dmg) | 适配 Intel 处理器 Mac |
| **Windows** | Windows 10 / 11 标准安装版 (x64) | [FinDock-Setup-1.6.4.exe](https://github.com/Leemuss/FinDock/releases/download/v1.6.4/FinDock-Setup-1.6.4.exe) | NSIS 向导安装，支持自定义目录与热补丁更新 |
| **Windows** | Windows 10 / 11 绿色便携版 (x64) | [FinDock-Portable-1.6.4.exe](https://github.com/Leemuss/FinDock/releases/download/v1.6.4/FinDock-Portable-1.6.4.exe) | 免安装单文件，双击即用 |
| **Android** | Android 5.1+ 永久签名直装版 (APK) | [FinDock-1.6.4-android.apk](https://github.com/Leemuss/FinDock/releases/download/v1.6.4/FinDock-1.6.4-android.apk) | 纯本地直连、原生下载目录备份、后续直接覆盖升级 |

> **macOS 首次启动提示**：由于开源构建未使用付费 Apple Developer 证书公证，首次拖入「应用程序」后若系统提示无法验证开发者，在终端执行一次：
> ```bash
> xattr -cr /Applications/FinDock.app
> ```

---

## 🚀 本地开发与构建

> Windows PowerShell 建议使用 `npm.cmd` 执行命令。

```bash
# 1. 克隆仓库并安装依赖
git clone https://github.com/Leemuss/FinDock.git
cd FinDock
npm install

# 2. 运行类型检查与单元测试（Vitest）
npm run typecheck
npm test

# 3. 启动桌面端开发模式或打包安装包
npm run dev          # 热重载开发模式
npm run start        # 构建并启动桌面应用
npm run package:win  # 打包 Windows NSIS 安装版 + Portable 绿色版
npm run package:mac  # 打包 macOS Apple Silicon + Intel DMG / ZIP
npm run cap:sync     # 同步前端构建到 android/ 原生 Capacitor 工程
```

---

## ❓ 常见问题 (FAQ)

- **Q：会上传我的自选股或持仓金额吗？**
  A：不会。FinDock 无任何后端服务器与账号体系，所有数据仅通过原子写入保存在本机，诊断日志严格脱敏。
- **Q：Android 端导出的备份保存在哪里？**
  A：导出后直接写入手机公共目录 `/storage/emulated/0/Download/FinDock/findock-backup-YYYYMMDD-HHmmss.json`（手机「文件管理 → 下载 / Download → FinDock」可直接查看，卸载重装不丢失），并在设置页常驻显示完整路径，同时支持一键系统分享转发到微信或网盘。
- **Q：网络波动或某一历史接口异常时图表会空白吗？**
  A：不会。图表与回归分析内置「东财分片 → 腾讯 → 新浪」多源自动回退与空响应防护，异常时自动切换可用源或保留有效本地缓存。
- **Q：通道位置提醒、阶段观察或游资追踪数据可以当作买卖信号吗？**
  A：不可以。上述功能均属于公开数据的客观展示与统计学规则描述，不预测未来走势，亦不构成任何投资建议。

---

## 🇺🇸 English Overview

**FinDock** is an open-source, cross-platform (**macOS, Windows & Android**) read-only financial workstation built with **Electron 34 + Capacitor 6 + React 18 + TypeScript 5.7 + Vite 6 + Vitest 3**.

### Core Feature Summary
- **Global Markets & 37 World Indices**: 10 China A-share indices + 27 Americas/APAC/Europe indices, US/HK/China ADR leaderboards, sector constituent pagination & 8-way sorting, plus dual-source search across A-shares, BJ stocks, ETFs, mutual funds, US equities (including OTC Pink Sheets like `LKNCY`), HK/JP/KR/TW/DE/UK equities, FX & futures.
- **Multi-Source 14-Period K-Line & Interactive Charts**: High-DPI Canvas charts covering `intraday / 5-day / day / week / month / quarter / half-year / year` and `1/5/15/30/60/120m`, bottom overview minimap scrubber & momentum fling, full-series `VOL / MACD / KDJ / RSI / BOLL`, and automatic failover across EastMoney shards, Tencent (`proxy.finance.qq.com`), and Sina Finance.
- **SSE Live Focus Streaming & Intraday Order Flow**: Sub-second L1 SSE quote & intraday streaming with backoff/suspension, tick-by-tick deal tape (large-order highlights), and minute-level main-force / super-large / large capital flow curves.
- **Stock Screener, 7-Tab Daily Data & Hot-Money Seat Tracking**: 8 factor presets + custom multi-factor screener; daily stocks, capital flow, limit-up pool, dragon-tiger list (LHB), block trades, dividends & ETFs; full-row clickable active hot-money seats, 1/3/5/10-day seat win-rate backtests, institution tracking, and 90-day seat trade trails with multi-source stock name resolution.
- **Layered Quick Look Sheets & Log-Regression Channels**: Stacked frosted Quick Look modal with `← Back` navigation (`Esc` / Android Back unwind), `±1.5σ` calendar-day log-regression channels for `H00922` and verified global benchmarks, plus isolated stock/ETF vs. OTC mutual fund unit-NAV analysis.
- **Local-Only Storage, Native Android Backup & Auto Updates**: Atomic local JSON storage, granular holding privacy masks, SHA-256 verified cross-platform backups (native Android `MediaStore.Downloads` to `/storage/emulated/0/Download/FinDock/` + system share sheet), dual-source release checks (`GitHub API` + static `version.json`), desktop hot patches, and permanently signed Android APK in-place upgrades.

> **Keywords**：`FinDock` `财坞` `开源看盘软件` `macOS股票软件` `Windows行情客户端` `Android看盘APK` `A股看盘` `美股行情` `港股行情` `美股粉单` `全球股指` `SSE实时行情` `14周期K线图` `分时逐笔成交` `主力资金流向` `综合选股` `涨停复盘` `龙虎榜` `游资追踪` `大宗交易` `每日ETF` `中证红利全收益` `对数回归通道` `公募基金净值` `桌面热更新` `Electron Finance` `Android Stock App` `Open-Source Stock Workbench`

---

## 🙏 参考与致谢 / Acknowledgements

- **[myhhub/stock (InStock)](https://github.com/myhhub/stock)**：FinDock 的「综合选股」多维筛选模型与「股票每日数据中心（每日股票、主力资金流、涨停复盘、龙虎榜、大宗交易、分红配送、每日 ETF）」栏目设计参考借鉴了开源项目 [myhhub/stock](https://github.com/myhhub/stock) 的优秀思路，特此向原作者及开源社区致谢！

---

## ⚠️ 免责声明

FinDock（财坞）仅提供公开市场信息的本地只读展示与统计学计算参考，不连接任何券商交易接口，不构成任何投资建议。行情与资讯均来自公开第三方网络端点，可能存在延迟、缺失或结构调整，请以交易所及基金管理人正式披露为准。
