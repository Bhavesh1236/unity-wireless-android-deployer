<#
.SYNOPSIS
    Builds and installs the Wireless Android Deployer sidebar extension into Antigravity IDE.
.DESCRIPTION
    Builds mcp-server (TypeScript + single-file UI), bundles the Antigravity IDE Activity Bar extension,
    copies PlatformTools~ and assets, and registers it in %USERPROFILE%\.antigravity-ide\extensions\
    so Wireless Android Deployer appears directly on the left Activity Bar next to Explorer and Search.
#>

[CmdletBinding()]
param(
    [string]$IdeExtensionsRoot = "$env:USERPROFILE\.antigravity-ide\extensions",
    [switch]$SkipMcpBuild
)

$ErrorActionPreference = "Stop"

$repoRoot = $PSScriptRoot
$extSrc = Join-Path $repoRoot "vscode-extension"
$extManifest = Get-Content (Join-Path $extSrc "package.json") -Raw | ConvertFrom-Json
$extId = "$($extManifest.publisher).$($extManifest.name)"
$extVersion = $extManifest.version
$extFolderName = "$extId-$extVersion"
$targetDir = Join-Path $IdeExtensionsRoot $extFolderName

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   Installing Wireless Android Deployer IDE Sidebar" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "Extension ID: $extId v$extVersion" -ForegroundColor DarkGray
Write-Host "Target Dir:   $targetDir" -ForegroundColor DarkGray

if (-not $SkipMcpBuild) {
    Write-Host "`n[1/4] Building MCP server & UI bundle..." -ForegroundColor Cyan
    Push-Location (Join-Path $repoRoot "mcp-server")
    npm run build
    $code = $LASTEXITCODE
    Pop-Location
    if ($code -ne 0) { throw "mcp-server build failed ($code)" }
}

Write-Host "`n[2/4] Bundling Antigravity IDE extension..." -ForegroundColor Cyan
node (Join-Path $extSrc "scripts\build-extension.mjs")
if ($LASTEXITCODE -ne 0) { throw "Extension bundle failed ($LASTEXITCODE)" }

Write-Host "`n[3/4] Copying extension files & PlatformTools~..." -ForegroundColor Cyan
if (-not (Test-Path $targetDir)) {
    New-Item -ItemType Directory -Path $targetDir -Force | Out-Null
}

Copy-Item (Join-Path $extSrc "package.json") (Join-Path $targetDir "package.json") -Force
Copy-Item (Join-Path $repoRoot "README.md") (Join-Path $targetDir "README.md") -Force

foreach ($sub in @("dist", "media", "assets")) {
    $srcSub = Join-Path $extSrc $sub
    $destSub = Join-Path $targetDir $sub
    if (Test-Path $srcSub) {
        robocopy $srcSub $destSub /MIR /R:1 /W:1 /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "Robocopy failed for $sub ($LASTEXITCODE)" }
    }
}

$ptSrc = Join-Path $repoRoot "PlatformTools~"
$ptDest = Join-Path $targetDir "PlatformTools~"
if (Test-Path $ptSrc) {
    robocopy $ptSrc $ptDest /MIR /R:1 /W:1 /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
    if ($LASTEXITCODE -ge 8) {
        Write-Host "[WARNING] Robocopy reported code $LASTEXITCODE for PlatformTools~ (adb.exe may be running)." -ForegroundColor Yellow
    }
}

Write-Host "`n[4/4] Registering extension in extensions.json..." -ForegroundColor Cyan
if (-not (Test-Path $IdeExtensionsRoot)) {
    New-Item -ItemType Directory -Path $IdeExtensionsRoot -Force | Out-Null
}

node (Join-Path $extSrc "scripts\register-extension.mjs") $IdeExtensionsRoot $targetDir $extId $extVersion $extFolderName
if ($LASTEXITCODE -ne 0) { throw "Failed to update extensions.json" }

Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host "   ANTIGRAVITY IDE EXTENSION INSTALLED!" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "Location: $targetDir" -ForegroundColor White
Write-Host "Reload Antigravity IDE (Ctrl+Shift+P -> Developer: Reload Window)" -ForegroundColor Yellow
Write-Host "to see Wireless Android Deployer in the left Activity Bar!" -ForegroundColor Yellow
