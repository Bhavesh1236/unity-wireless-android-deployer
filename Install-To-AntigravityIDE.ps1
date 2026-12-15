param(
  [string]$ExtensionsDir = (Join-Path ([Environment]::GetFolderPath('UserProfile')) '.antigravity-ide/extensions')
)

$ErrorActionPreference = 'Stop'

$pluginRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$extSource = Join-Path $pluginRoot 'vscode-extension'

if (-not (Test-Path (Join-Path $extSource 'package.json'))) {
  throw "Extension source not found at '$extSource'."
}

$pkg = Get-Content (Join-Path $extSource 'package.json') -Raw | ConvertFrom-Json
$extId = "$($pkg.publisher).$($pkg.name)-$($pkg.version)"
$targetDir = Join-Path $ExtensionsDir $extId

if (-not (Test-Path $ExtensionsDir)) {
  New-Item -ItemType Directory -Path $ExtensionsDir -Force | Out-Null
}

# Remove older installed versions of this extension if present
Get-ChildItem -Path $ExtensionsDir -Directory -Filter "$($pkg.publisher).$($pkg.name)-*" -ErrorAction SilentlyContinue | ForEach-Object {
  Remove-Item -Path $_.FullName -Recurse -Force
}

Copy-Item -Path $extSource -Destination $targetDir -Recurse -Force

# Record exact plugin root so the installed extension always loads the live mcp-server/dist build
@{ pluginRoot = $pluginRoot } | ConvertTo-Json | Set-Content -Path (Join-Path $targetDir 'plugin-root.json') -Encoding UTF8

Write-Host "Installed '$($pkg.displayName)' ($extId) -> $targetDir" -ForegroundColor Green
Write-Host "Reload Antigravity IDE (Ctrl+Shift+P / Cmd+Shift+P -> 'Developer: Reload Window') to see the Wireless Android Deployer icon on the left Activity Bar." -ForegroundColor Cyan
