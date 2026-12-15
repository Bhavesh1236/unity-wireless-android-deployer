param(
  [string]$PluginTarget = (Join-Path $env:USERPROFILE '.gemini\config\plugins\unity-wireless-deployer'),
  [string]$ExtensionsDir = (Join-Path $env:USERPROFILE '.antigravity-ide\extensions')
)

$ErrorActionPreference = 'Stop'
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "==> Universal Wireless Android Deployer Installer (Windows)" -ForegroundColor Cyan

# 1. Copy plugin to ~/.gemini/config/plugins/unity-wireless-deployer if cloned elsewhere
if ($scriptDir.TrimEnd('\').ToLowerInvariant() -ne $PluginTarget.TrimEnd('\').ToLowerInvariant()) {
  if (-not (Test-Path (Split-Path -Parent $PluginTarget))) {
    New-Item -ItemType Directory -Path (Split-Path -Parent $PluginTarget) -Force | Out-Null
  }
  robocopy $scriptDir $PluginTarget /MIR /XD .git node_modules PlatformTools~ | Out-Null
  if ($LASTEXITCODE -ge 8) {
    throw "robocopy failed with exit code $LASTEXITCODE"
  }
  Write-Host "[1/3] Installed Antigravity plugin -> $PluginTarget" -ForegroundColor Green
} else {
  Write-Host "[1/3] Plugin already at $PluginTarget" -ForegroundColor Green
}

# 2. Install MCP Server dependencies (and build dist if missing)
$mcpDir = Join-Path $PluginTarget 'mcp-server'
Push-Location $mcpDir
try {
  if (-not (Test-Path 'dist\index.js') -or -not (Test-Path 'dist\ui\app.html')) {
    Write-Host "[2/3] Installing dependencies & building mcp-server..." -ForegroundColor Yellow
    npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed" }
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "npm run build failed" }
  } else {
    Write-Host "[2/3] Installing mcp-server runtime dependencies..." -ForegroundColor Yellow
    npm.cmd ci --omit=dev
    if ($LASTEXITCODE -ne 0) { throw "npm ci --omit=dev failed" }
  }
} finally {
  Pop-Location
}

# 3. Install Antigravity IDE Left Activity Bar extension
$ideInstaller = Join-Path $PluginTarget 'Install-To-AntigravityIDE.ps1'
if (Test-Path $ideInstaller) {
  & $ideInstaller -ExtensionsDir $ExtensionsDir
}

Write-Host ""
Write-Host "Done! Reload Antigravity IDE (Ctrl+Shift+P -> 'Developer: Reload Window') to see the left Activity Bar icon." -ForegroundColor Cyan
