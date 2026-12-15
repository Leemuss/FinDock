<#
.SYNOPSIS
  FinDock（财坞）GitHub 一键发布脚本：
  1) 检查并引导创建公开仓库 Leemuss/FinDock（如提供 $env:GITHUB_TOKEN 则自动通过 API 创建）；
  2) 推送 main 分支与版本 Tag（自动触发 GitHub Actions 构建 macOS DMG + Windows EXE Release 与部署 GitHub Pages 官网）；
  3) 如提供 $env:GITHUB_TOKEN，自动配置仓库中英双语 Description、Homepage 与 20 个高检索 Topics，并直接上传本地已打包的 Windows 安装包。
#>

param(
  [string]$Owner = 'Leemuss',
  [string]$Repo = 'FinDock',
  [string]$Tag = 'v1.1.0',
  [string]$Proxy = 'http://127.0.0.1:7897'
)

$ErrorActionPreference = 'Stop'

$RepoUrl = "https://github.com/$Owner/$Repo"
$GitRemote = "$RepoUrl.git"
$PagesUrl = "https://$($Owner.ToLower()).github.io/$Repo/"
$Description = 'FinDock（财坞）— 开源跨平台 macOS/Windows 全球股市、国际股指、A股与基金只读行情工作台｜37个全球主要股指、美股/港股/A股多周期K线、对数回归通道(±1.5σ)与持仓隐私统计 | Cross-platform Global Stocks, Indices & Fund Workbench'
$Topics = @(
  'global-stocks', 'world-indices', 'a-share', 'us-stocks', 'hk-stocks',
  'stock-market', 'mutual-fund', 'kline-chart', 'candlestick-chart', 'quantitative-analysis',
  'log-regression', 'electron', 'react', 'typescript', 'macos-app',
  'windows-app', 'desktop-app', 'finance', 'open-source', 'findock'
)

if ($Proxy) {
  $env:HTTP_PROXY = $Proxy
  $env:HTTPS_PROXY = $Proxy
}

$Token = if ($env:GITHUB_TOKEN) { $env:GITHUB_TOKEN } elseif ($env:GH_TOKEN) { $env:GH_TOKEN } else { '' }
$Headers = @{
  'User-Agent' = 'FinDock-Publisher'
  'Accept'     = 'application/vnd.github+json'
}
if ($Token) {
  $Headers['Authorization'] = "Bearer $Token"
}

Write-Host ''
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host "  FinDock（财坞）GitHub 仓库 / Release / 官网 发布工具" -ForegroundColor Cyan
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host "目标仓库: $RepoUrl"
Write-Host "官网地址: $PagesUrl"
Write-Host "发布标签: $Tag"
Write-Host ''

# 1. Check whether repository exists
$repoExists = $false
try {
  Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo" -Headers $Headers -Method Get | Out-Null
  $repoExists = $true
} catch {
  $repoExists = $false
}

if (-not $repoExists) {
  if ($Token) {
    Write-Host "[1/4] 使用 GITHUB_TOKEN 自动创建公开仓库 $Owner/$Repo..." -ForegroundColor Green
    $createBody = @{
      name        = $Repo
      description = $Description
      homepage    = $PagesUrl
      private     = $false
      has_issues  = $true
      has_wiki    = $false
    } | ConvertTo-Json -Depth 4
    Invoke-RestMethod -Uri 'https://api.github.com/user/repos' -Headers $Headers -Method Post -Body ([System.Text.Encoding]::UTF8.GetBytes($createBody)) -ContentType 'application/json; charset=utf-8' | Out-Null
    $repoExists = $true
  } else {
    Write-Host "[1/4] 检测到 GitHub 尚未创建仓库 $Owner/$Repo，正在为你打开预填好的新建仓库页面..." -ForegroundColor Yellow
    $encodedDesc = [System.Uri]::EscapeDataString($Description)
    Start-Process "https://github.com/new?name=$Repo&visibility=public&description=$encodedDesc"
    Write-Host '      请在浏览器中点击 "Create repository"（保持空仓库，不要勾选 Add a README file）。' -ForegroundColor Yellow
    Read-Host '完成创建后，按 [回车键] 继续自动推送代码、官网与 Tag'
  }
}

# 2. Push main & tag
Write-Host '[2/4] 推送 main 分支到 GitHub...' -ForegroundColor Green
git remote set-url origin $GitRemote
git push -u origin main
if ($LASTEXITCODE -ne 0) {
  throw "git push origin main 失败 (ExitCode=$LASTEXITCODE)"
}

Write-Host "[3/4] 创建并推送标签 $Tag（将自动触发 GitHub Actions 构建 macOS DMG 与 Windows EXE Release）..." -ForegroundColor Green
$existingTag = git tag -l $Tag
if (-not $existingTag) {
  git tag -a $Tag -m "FinDock $Tag - Cross-platform macOS & Windows Release"
}
git push origin $Tag --force
if ($LASTEXITCODE -ne 0) {
  throw "git push origin $Tag 失败 (ExitCode=$LASTEXITCODE)"
}

# 3. Optional GitHub API SEO metadata + Pages activation
if ($Token) {
  Write-Host '[4/4] 通过 GitHub API 自动写入 Description、Homepage、20 个 SEO Topics 并启用 GitHub Pages...' -ForegroundColor Green
  $metaBody = @{ description = $Description; homepage = $PagesUrl } | ConvertTo-Json
  Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo" -Headers $Headers -Method Patch -Body ([System.Text.Encoding]::UTF8.GetBytes($metaBody)) -ContentType 'application/json; charset=utf-8' | Out-Null

  $topicsBody = @{ names = $Topics } | ConvertTo-Json
  Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/topics" -Headers $Headers -Method Put -Body ([System.Text.Encoding]::UTF8.GetBytes($topicsBody)) -ContentType 'application/json; charset=utf-8' | Out-Null

  try {
    $pagesBody = @{ build_type = 'workflow' } | ConvertTo-Json
    Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/pages" -Headers $Headers -Method Post -Body ([System.Text.Encoding]::UTF8.GetBytes($pagesBody)) -ContentType 'application/json; charset=utf-8' | Out-Null
  } catch {
    Write-Host '      Pages 已存在或待在仓库 Settings -> Pages 中将 Source 设为 GitHub Actions。' -ForegroundColor Yellow
  }
} else {
  Write-Host '[4/4] 代码与 Tag 已推送！请在 GitHub 网页端完成以下 2 项收尾（约 30 秒）：' -ForegroundColor Cyan
  Write-Host "  1) 开启官网 Pages: $RepoUrl/settings/pages -> Build and deployment Source 选择 'GitHub Actions'（或 Deploy from branch: main /docs）"
  Write-Host "  2) 填写仓库 About (右侧齿轮): Homepage 填 $PagesUrl ，Topics 粘贴 20 个推荐标签"
  Write-Host "  3) 查看自动构建的 Windows + macOS Release: $RepoUrl/actions"
}

Write-Host ''
Write-Host "完成！官网地址: $PagesUrl" -ForegroundColor Green
