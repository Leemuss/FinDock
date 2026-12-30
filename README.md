<div align="center">

<img src="./docs/assets/findock-icon.svg" alt="FinDock Logo" width="96" height="96" />

# FinDock（财坞）

**跨平台 macOS / Windows / Android / Web 全球股市、A 股与公募基金只读看盘工作台**

*Cross-platform (macOS, Windows, Android & Web) read-only global stock, world index, A-share & mutual fund workbench featuring 37 world indices, 14-period K-line charts, SSE live streaming, full-market turnover analytics, Auto-DCA backtesting, 5-year financial reports & chip dispersion, 19-column customizable watchlist, hot-money seat tracking, ±1.5σ log-regression channels & zero-config 4-device cloud sync.*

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
  <a href="#-全平台下载v1150">
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Android%20%7C%20Web-1d4ed8?style=for-the-badge&logo=apple&logoColor=white" alt="Platform" />
  </a>
</p>

<p>
  <a href="https://leemuss.github.io/FinDock/">🌐 官方主页</a>
  &nbsp;·&nbsp;
  <a href="#-实机界面一览">🖼️ 实机截图</a>
  &nbsp;·&nbsp;
  <a href="#-功能一览">✨ 功能一览</a>
  &nbsp;·&nbsp;
  <a href="#-全平台下载v1150">📦 全平台下载</a>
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

FinDock 遵循 **Apple HIG 原生设计语言**，独立打磨 **浅色 / 深色 / 跟随系统** 双套语义色阶，并深度适配 **Android 触控交互与毛玻璃缩放视图**：

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/01-market-overview.png" alt="市场概览与全球股指" width="100%" />
      <br />
      <sub><b>市场概览</b> · A 股 10 大指数、全市场成交额波动图、27 个全球股指速览与行业主力资金流</sub>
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
      <sub><b>深色模式 · 毛玻璃 Quick Look 看盘</b> · 多层堆栈返回、基本面四分栏体检与财报毛玻璃缩放图</sub>
    </td>
  </tr>
</table>

---

## ✨ 功能一览

FinDock（财坞）集成 **12 大专业模块**，桌面端与 Android 端**不登录即可纯本地永久免费使用**；注册免费云账号（免填服务器地址、零配置直连）即享 **Web / macOS / Windows / Android 四端不限量云同步**：

### 一、行情概览、全市场成交额与全球市场

| 模块 | 快捷键 | 功能说明 |
| :--- | :---: | :--- |
| **市场概览 & 市场成交额** | `⌘/Ctrl+1` | 展示 A 股 10 大核心指数 Bento 卡片、**沪深北全市场成交额与历史波动图**（盘中线性推算全天量能 + 毛玻璃全屏放大 + K 线级惯性滑动/双指缩放/缩略图导览 + 区间联动明细）、全球股指速览、市场广度及行业成分股 8 维排序钻取与滚动位置记忆。 |
| **全球市场** | `⌘/Ctrl+2` | 收录美洲、亚太港台、欧洲共 **27 个国际主要股指**，内置 **美股热门 / 港股核心活跃 / 热门中概股** 榜单；支持双源检索 A 股、北交所、ETF/LOF、公募基金、美股、美股粉单 OTC（如 `LKNCY`）、港股、日韩台欧股、外汇与期货。 |
| **实时消息 & 个股公告** | `⌘/Ctrl+3` | 实时聚合 7×24 财经快讯与 **自选/持仓个股交易所官方公告**，支持后台静默监测、顶部「有 N 条新消息/新公告，点击显示」悬浮提醒胶囊、新条目高亮、公告风险标红与侧栏/移动导航未读角标。 |
| **指数行情** | `⌘/Ctrl+4` | 覆盖 A 股 10 大指数与全球 27 大股指（共 **37 个主要股指**），按地区分组查看完整分时、五日与 14 周期专业 K 线及副图指标。 |

### 二、14 周期专业图表、基本面深度体检与盘中资金流

- **14 周期高分 DPR Canvas K 线引擎**：支持 `分时 / 五日 / 日K / 周K / 月K / 季K / 半年K / 年K` 与 `1/5/15/30/60/120分`，独立 `MA5/MA10/MA20/MA60` 动态均线与复权条、`BOLL(20,2)`、全序列 `VOL / MACD / KDJ / RSI` 副图联动、34px 全景缩略图滑块、阻尼惯性滑行与三源自动容灾回退。
- **L1 单焦点 SSE 实时推送 & 分层刷新**：焦点标的毫秒级 SSE 增量推送报价与分时曲线，窗口后台自动休眠节流；自选与持仓列表支持 `3 / 5 / 10 / 15 秒` 合并批量刷新。
- **分时逐笔成交 & 盘中主力资金流**：大单/超大单高亮筛选，分钟级主力/超大单/大单累计净流入曲线与多日历史流向明细。
- **基本面深度体检五分栏 & 资金席位档案**：顶栏展开/收起与横向可滑分栏胶囊彻底解耦，提供 **亮点与风险点**、**近 5 年（24 期）完整财报趋势（营收/净利/同比/毛利率/ROE/EPS）**、**近 16 期股东户数与 5 级筹码分散度评估**、**十大流通股东持股详情** 及 **个股资金与席位全景档案**（近 5/10/20/60 日主力累计净流入、连续流向天数、近 1 年高频龙虎榜游资/机构席位与大宗交易折溢价）；财报与股东户数图表支持 1:1 像素响应式画布与全屏毛玻璃双指捏合缩放/平移。
- **智能条件提醒 & 自动风控哨兵**：支持 **目标价涨破/跌破**、**对数回归通道 `±1.5σ` 触及**、**关注游资/机构席位盘后上榜**，以及一键开启 **持仓与自选自动风控哨兵**（官方红线公告监测、交易所两融标的调出告警、单日重挫跌停与 ST 戴帽红线提醒）；全端内置 **多平台下载与本机 SVG 二维码扫码中心**。

### 三、选股、每日数据、游资追踪与量化通道

| 模块 | 快捷键 | 功能说明 |
| :--- | :---: | :--- |
| **市场情绪（独立工作台）** | `⌘/Ctrl+E` | 极速预聚合全景情绪中心：内置 Apple 风格 **0–100° 五维市场温度计**、全市场涨跌分布与涨跌幅中位数赚钱效应条、近 7/30/90/250 日温度/涨停/上涨占比三轨联动图、涨停主线行业 Top 8、连板梯队、跌停风险监控与两融风向摘要。 |
| **综合选股** | `⌘/Ctrl+5` | 内置 **10 套客观多因子策略预设** + 自由条件组合实时筛选，支持一键批量加入指定自选分组并自动记录加入基准价。 |
| **股票每日数据中心 & 融资融券** | `⌘/Ctrl+6` | 一站聚合 **12 大栏目**（桌面宽屏横向胶囊切换，手机端升级为紧凑分类触发条 + 4 格高频快捷栏 + 双分组 2 列原生底栏选择器）：含全市场实时人气热度榜 Top 100、**全市场融资融券全景（近 5 年两融余额/融资净买入走势、个股两融排行与标的调入/调出异动）**、情绪复盘、连续主力异动榜、机构大宗扫描，以及每日股票、主力资金流、涨停复盘池、龙虎榜、大宗交易、分红配送与每日 ETF。 |
| **游资与机构席位追踪** | `⌘/Ctrl+Y` | 支持**免费体验**最新交易日 Top 5 活跃游资、营业部胜率回测、机构专用席位排行及单席位最新 3 条轨迹穿透；Pro 解锁任意历史交易日切换、全量分页与近 5 年完整买卖轨迹回溯。 |
| **指数与个股对数回归通道** | `⌘/Ctrl+7/8` | 中证红利全收益 `H00922` 与全球核验基准 `±1.5σ` 对数回归通道；个股/ETF 与场外公募基金单位净值严格隔离计算。 |

### 四、19 列专业自选、模拟定投自动记账与零配置四端同步

- **专业自选列表（19 项可自定义列 + 自选后收益追踪）** (`⌘/Ctrl+9`)：支持自定义彩色分组、任意表头排序、**19 项实时行情与自选复盘字段**（最新、涨幅、涨跌、自选后收益、自选价差、加入价、换手、成交额、量比、振幅、市盈率、市净率、总市值、流通市值、今开、最高、最低、昨收、加入日期）及 4 套快捷列方案；点击任意标的弹出毛玻璃多层 Quick Look 悬浮看盘窗。
- **模拟定投引擎 & 持有统计自动记账** (`⌘/Ctrl+0`)：内置类支付宝基金定投规则（支持 **每日 / 每周指定星期 / 每双周 / 每月指定日期**），提供 **定投中 / 定投暂停 / 已关闭** 三态生命周期管理与原持仓金额/股数/成本价自由修改（补投与定投严格在原有持仓基础上累加计算），支持 **近 1 年 / 近 3 年 / 近 5 年 / 成立以来** 全历史定投回测对比一次性买入；持有统计支持份额、金额、当日盈亏、合计四项独立隐私掩码保护，场外基金严格区分盘中估算与官方确认净值。
- **零配置四端云同步（免费版不限量 & 可选 Pro 增强版）**：不登录即可纯本地永久免费使用；打开账号窗口免填服务器地址、仅输入邮箱密码即可免费注册登录，享受 **Web / Windows / macOS / Android 四端不限量自选股 / 分组 / 持仓 / 定投自动云同步**（并保留高级自建节点折叠入口）。可选 **云服务增强版 Pro（¥8/月服务器托管分摊）** 解锁近 5 年云端历史归档与游资席位追踪。
- **全端秒级热更新 & 原生备份**：macOS / Windows / Android 均支持 SHA-256 校验轻量热更新包秒级免重装生效（异常自动回退）；Android 导出备份直写 `/storage/emulated/0/Download/FinDock/`（卸载不丢失）并支持一键分享。

---

## 📦 全平台下载（v1.15.1）

> 官网直链与 GitHub Releases 同步发布，桌面端与 Android 端均内置自动检测与秒级热更新。也可前往 [GitHub Releases](https://github.com/Leemuss/FinDock/releases) 查看全部历史版本。

| 操作系统 | 架构 / 版本 | 下载链接 | 说明 |
| :--- | :--- | :--- | :--- |
| **macOS** | Apple Silicon (M1 / M2 / M3 / M4) | [FinDock-1.15.1-mac-arm64.dmg](https://github.com/Leemuss/FinDock/releases/download/v1.15.1/FinDock-1.15.1-mac-arm64.dmg) | 适配 M 系列芯片 Mac，原生毛玻璃交通灯顶栏 |
| **macOS** | Intel (x64) | [FinDock-1.15.1-mac-x64.dmg](https://github.com/Leemuss/FinDock/releases/download/v1.15.1/FinDock-1.15.1-mac-x64.dmg) | 适配 Intel 处理器 Mac |
| **Windows** | Windows 10 / 11 标准安装版 (x64) | [FinDock-Setup-1.15.1.exe](https://github.com/Leemuss/FinDock/releases/download/v1.15.1/FinDock-Setup-1.15.1.exe) | NSIS 向导安装，支持自定义目录与秒级热更新 |
| **Windows** | Windows 10 / 11 绿色便携版 (x64) | [FinDock-Portable-1.15.1.exe](https://github.com/Leemuss/FinDock/releases/download/v1.15.1/FinDock-Portable-1.15.1.exe) | 免安装单文件，双击即用 |
| **Android** | Android 5.1+ 永久签名直装版 (APK) | [FinDock-1.15.1-android.apk](https://github.com/Leemuss/FinDock/releases/download/v1.15.1/FinDock-1.15.1-android.apk) | 支持本地直连、原生下载目录备份、秒级热更新与直接覆盖升级 |

> **macOS 首次启动提示**：首次拖入「应用程序」后若系统提示无法验证开发者，在终端执行一次：
> ```bash
> xattr -cr /Applications/FinDock.app
> ```

---

## ❓ 常见问题 (FAQ)

- **Q：不登录账号可以使用吗？注册登录需要自己配置服务器吗？**
  A：不需要。桌面端与 Android 端默认采用**纯本地原子存储模式**，不登录即可永久免费使用看盘、K 线、选股、定投与本地持仓统计；如需跨设备同步，直接输入邮箱与密码即可**零配置免费注册**并直连官方云服务，自动同步不限量自选股、分组、持仓与定投计划（高级自建用户亦可展开「自定义节点」切换自建地址）。
- **Q：免费版与 Pro 云服务增强版有什么区别？**
  A：基础看盘、14 周期 K 线、综合选股、基本面体检、模拟定投、以及 **四端不限量自选/分组/持仓云同步** 全部永久免费；Pro 增强版（¥8/月，仅用于分摊云端 5 年历史归档存储与席位聚合算力成本）额外解锁 **近 5 年云端历史归档**、**游资与机构席位追踪** 及更多并发配额。
- **Q：Android 端导出的备份保存在哪里？**
  A：导出后直接写入手机公共目录 `/storage/emulated/0/Download/FinDock/findock-backup-YYYYMMDD-HHmmss.json`（手机「文件管理 → 下载 / Download → FinDock」可直接查看，卸载重装不丢失），并支持一键系统分享转发。
- **Q：网络波动或某一历史接口异常时图表会空白吗？**
  A：不会。图表与回归分析内置多源自动回退与空响应防护，异常时自动切换可用源或保留有效本地缓存。
- **Q：亮点/风险点体检、筹码分散度、通道位置提醒或游资追踪可以当作买卖信号吗？**
  A：不可以。上述功能均属于公开数据的客观展示与统计学规则整理，不预测未来走势，亦不构成任何投资或买卖建议。

---

## 🇺🇸 English Overview

**FinDock** is a cross-platform (**macOS, Windows, Android & Web**) read-only financial workstation built with an Apple HIG / macOS native-inspired design language.

- **Global Markets, 37 World Indices & Full-Market Turnover**: 10 China A-share indices + 27 Americas/APAC/Europe indices, A-share full-market turnover trend with frosted-glass zoom sheet, US/HK/China ADR leaderboards, sector constituent 8-way sorting, and dual-source global search (including US OTC Pink Sheets like `LKNCY`).
- **14-Period Interactive Charts & SSE Streaming**: High-DPI Canvas K-line charts (`intraday` through `year` and `1–120m`), bottom overview minimap scrubber, damped inertial fling, full-series `VOL / MACD / KDJ / RSI / BOLL`, multi-source failover, and L1 SSE focus streaming.
- **Deep Fundamentals, Auto-DCA & 19-Column Watchlist**: Decoupled 4-tab stock diagnostics (Highlights/Risks, 5-year 24-period Financials with pinch-zoom frosted-glass lightbox, 16-period Shareholder Count & 5-level Chip Dispersion, Top-10 Shareholders); Alipay-style Auto-DCA engine with automatic holdings accounting & 1/3/5-year lump-sum backtesting; and 19 customizable sortable watchlist metrics with post-add return tracking.
- **Screener, Daily Data Center, Hot-Money Seats & Log-Regression Channels**: 10-preset multi-factor screener, 7-tab daily data center, Pro LHB hot-money seat & millisecond institution tracking with 5-year trail pagination, plus `±1.5σ` log-regression channels.
- **Zero-Config 4-Device Sync & Instant Hot Updates**: Works 100% locally without sign-in; zero-config email sign-up unlocks unlimited 4-device sync across Web, macOS, Windows & Android, backed by SHA-256 verified instant hot updates and native Android Downloads backups.

> **Keywords**：`FinDock` `财坞` `macOS股票软件` `Windows行情客户端` `Android看盘APK` `A股看盘` `美股行情` `港股行情` `全球股指` `市场成交额` `SSE实时行情` `14周期K线图` `分时逐笔成交` `主力资金流向` `综合选股` `模拟定投` `近5年财报` `股东户数` `筹码分散度` `十大股东` `涨停复盘` `龙虎榜` `游资追踪` `对数回归通道` `公募基金净值` `四端云同步` `全端热更新`

---

## 🙏 参考与致谢 / Acknowledgements

- **[myhhub/stock (InStock)](https://github.com/myhhub/stock)**：FinDock 的「综合选股」多维筛选模型与「股票每日数据中心（每日股票、主力资金流、涨停复盘、龙虎榜、大宗交易、分红配送、每日 ETF）」栏目设计参考借鉴了开源项目 [myhhub/stock](https://github.com/myhhub/stock) 的优秀思路，特此向原作者及开源社区致谢！

---

## ⚠️ 免责声明

FinDock（财坞）仅提供公开市场信息的只读展示、统计学整理与跨端同步效率工具，不连接任何券商交易接口，不构成任何投资或买卖建议。行情与资讯均来自公开第三方网络端点，可能存在延迟、缺失或结构调整，请以交易所及基金管理人正式披露为准。
