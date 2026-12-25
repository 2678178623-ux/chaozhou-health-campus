$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

function Invoke-GitCommand {
  param([Parameter(Mandatory)][string[]]$Arguments)
  & git -C $projectRoot @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "Git 命令失败：git $($Arguments -join ' ')"
  }
}

try {
  if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    throw '没有检测到 Git。请先安装 Git for Windows，然后重新双击此文件。'
  }
  if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'package.json')) -or
      -not (Test-Path -LiteralPath (Join-Path $projectRoot '.github\workflows\deploy-pages.yml'))) {
    throw '请在源码包最外层运行此助手。这里需要同时看见 package.json 和 .github 文件夹。'
  }

  Write-Host ''
  Write-Host '云上校园 GitHub 上传助手' -ForegroundColor Cyan
  Write-Host '它会把当前源码包提交到你自己的 GitHub 仓库。' -ForegroundColor Cyan
  Write-Host '请先在 GitHub 建仓库。若仓库有初始 README，助手会保留提交历史并合并源码。'
  Write-Host ''

  $repoUrl = Read-Host '粘贴仓库地址，例如 https://github.com/用户名/仓库名.git'
  if ([string]::IsNullOrWhiteSpace($repoUrl)) {
    throw '仓库地址不能为空。'
  }
  $repoUrl = $repoUrl.Trim()
  if ($repoUrl -notmatch '^https://github\.com/[^/\s]+/[^/\s]+(?:\.git)?/?$') {
    throw '请使用 GitHub HTTPS 仓库地址，例如 https://github.com/用户名/仓库名.git'
  }

  $repoRoot = & git -C $projectRoot rev-parse --show-toplevel 2>$null
  if ($LASTEXITCODE -ne 0) {
    Invoke-GitCommand -Arguments @('init')
    Invoke-GitCommand -Arguments @('branch', '-M', 'main')
  } elseif ([IO.Path]::GetFullPath($repoRoot.Trim()) -ne [IO.Path]::GetFullPath($projectRoot)) {
    throw '当前文件夹位于另一个 Git 仓库中。请把源码包解压到单独的新文件夹后再运行。'
  }

  $existingOrigin = & git -C $projectRoot remote get-url origin 2>$null
  if ($LASTEXITCODE -eq 0) {
    if ($existingOrigin.Trim() -ne $repoUrl) {
      Invoke-GitCommand -Arguments @('remote', 'set-url', 'origin', $repoUrl)
    }
  } else {
    Invoke-GitCommand -Arguments @('remote', 'add', 'origin', $repoUrl)
  }

  $gitName = & git -C $projectRoot config user.name 2>$null
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace(($gitName -join ''))) {
    $gitName = Read-Host 'Git 提交显示的名字'
    if ([string]::IsNullOrWhiteSpace($gitName)) { throw '提交名字不能为空。' }
    Invoke-GitCommand -Arguments @('config', 'user.name', $gitName.Trim())
  }
  $gitEmail = & git -C $projectRoot config user.email 2>$null
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace(($gitEmail -join ''))) {
    $gitEmail = Read-Host 'Git 提交邮箱，可填写 GitHub 邮箱'
    if ([string]::IsNullOrWhiteSpace($gitEmail)) { throw '提交邮箱不能为空。' }
    Invoke-GitCommand -Arguments @('config', 'user.email', $gitEmail.Trim())
  }

  Write-Host ''
  Write-Host '即将上传源码、网页资源、测试、文档和自动部署工作流。' -ForegroundColor Yellow
  Write-Host '大型原始素材、旧构建、node_modules 和交付包会按 .gitignore 排除。'
  $confirmation = Read-Host '确认继续并上传全部项目文件吗？输入 Y 继续'
  if ($confirmation -notmatch '^(?i:y|yes)$') {
    Write-Host '已取消上传。'
    exit 0
  }

  Invoke-GitCommand -Arguments @('add', '-A')
  & git -C $projectRoot diff --cached --quiet
  if ($LASTEXITCODE -eq 0) {
    Write-Host '当前没有新的文件需要提交。'
  } elseif ($LASTEXITCODE -eq 1) {
    Invoke-GitCommand -Arguments @('commit', '-m', 'Publish campus project source')
  } else {
    throw '检查待提交文件时 Git 返回错误。'
  }

  $remoteMain = & git -C $projectRoot ls-remote --heads origin main
  if ($LASTEXITCODE -ne 0) {
    throw '无法读取 GitHub 仓库。请确认仓库地址正确并检查网络或登录状态。'
  }
  if (-not [string]::IsNullOrWhiteSpace(($remoteMain -join ''))) {
    Invoke-GitCommand -Arguments @('fetch', 'origin', 'main')
    Invoke-GitCommand -Arguments @('merge', '--allow-unrelated-histories', '--no-edit', '-X', 'ours', 'origin/main')
  }

  Invoke-GitCommand -Arguments @('push', '-u', 'origin', 'main')
  $repoParts = [regex]::Match($repoUrl, '^https://github\.com/([^/]+)/([^/]+?)(?:\.git)?/?$')
  if ($repoParts.Success) {
    $settingsUrl = 'https://github.com/{0}/{1}/settings/pages' -f $repoParts.Groups[1].Value, $repoParts.Groups[2].Value
    Write-Host ''
    Write-Host '源码已推送。接下来打开这个页面，把 Pages 来源设为 GitHub Actions：' -ForegroundColor Green
    Write-Host $settingsUrl -ForegroundColor Green
    Write-Host '保存后，在仓库 Actions 页面查看自动构建和发布结果。'
  }
} catch {
  Write-Host ''
  Write-Host $_.Exception.Message -ForegroundColor Red
  Write-Host '如果 GitHub 要求登录，请按提示在浏览器完成登录后再试。' -ForegroundColor Yellow
  Write-Host '如果需要登录，请使用 Git Credential Manager 或 GitHub Desktop 完成 GitHub 登录。' -ForegroundColor Yellow
  exit 1
}
