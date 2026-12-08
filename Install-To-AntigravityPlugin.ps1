<#
.SYNOPSIS
    Installs/Syncs Universal Wireless Android Deployer as an Antigravity Plugin.
.DESCRIPTION
    Builds the MCP server + bundled UI and copies the complete plugin bundle
    (plugin.json, mcp_config.json, skills, rules, sidecars, assets, mcp-server,
    PlatformTools~, docs, and Editor scripts) to ~/.gemini/config/plugins/unity-wireless-deployer.
#>

[CmdletBinding()]
param(
    [string]$TargetDir = "$env:USERPROFILE\.gemini\config\plugins\unity-wireless-deployer",
    [switch]$SkipBuild
)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   Installing to Antigravity Plugin Directory" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "Source: $PSScriptRoot" -ForegroundColor DarkGray
Write-Host "Target: $TargetDir" -ForegroundColor DarkGray

if (-not (Test-Path $TargetDir)) {
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
    Write-Host "[Created] Target directory $TargetDir" -ForegroundColor Green
}

# 1. Build MCP server TypeScript & single-file MCP App UI bundle
if (-not $SkipBuild) {
    Write-Host "`nBuilding MCP server and MCP App UI bundle..." -ForegroundColor Cyan
    Push-Location (Join-Path $PSScriptRoot "mcp-server")
    npm run build
    $buildCode = $LASTEXITCODE
    Pop-Location
    if ($buildCode -ne 0) {
        Write-Host "[ERROR] MCP server build failed with exit code $buildCode." -ForegroundColor Red
        exit $buildCode
    }
}

# 2. Copy core plugin metadata, configurations, sidecars, and server
$itemsToCopy = @(
    "plugin.json",
    "mcp_config.json",
    "README.md",
    "package.json",
    "assets",
    "rules",
    "skills",
    "sidecars",
    "docs",
    "Editor",
    "PlatformTools~",
    "mcp-server"
)

foreach ($item in $itemsToCopy) {
    $src = Join-Path $PSScriptRoot $item
    if (Test-Path $src) {
        $dest = Join-Path $TargetDir $item
        Write-Host "Syncing $item..." -ForegroundColor White
        if (Test-Path -PathType Container $src) {
            robocopy $src $dest /MIR /R:1 /W:1 /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
            if ($LASTEXITCODE -ge 8) {
                Write-Host "[WARNING] Robocopy reported code $LASTEXITCODE while syncing $item (a binary like adb.exe may be in use)." -ForegroundColor Yellow
            }
        } else {
            Copy-Item $src $dest -Force
        }
    }
}

Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host "   PLUGIN SUCCESSFULLY INSTALLED!" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "Plugin Directory: $TargetDir" -ForegroundColor White
Write-Host "MCP Server Path:  $TargetDir\mcp-server\dist\index.js" -ForegroundColor White
Write-Host "`nAntigravity will now automatically detect and load 'unity-wireless-deployer'!" -ForegroundColor Yellow
exit 0
