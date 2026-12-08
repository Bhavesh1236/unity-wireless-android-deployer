<#
.SYNOPSIS
    1-Click UPM Package Installer for Universal Wireless Android Deployer into any Unity Project.
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [string]$TargetProjectPath
)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   Install Wireless Deployer Package to Unity Project" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

if ([string]::IsNullOrWhiteSpace($TargetProjectPath)) {
    # Scan for recent Unity projects
    $unityHubProjects = "$env:APPDATA\UnityHub\projects-v1.json"
    $foundProjects = @()
    if (Test-Path $unityHubProjects) {
        try {
            $json = Get-Content $unityHubProjects -Raw | ConvertFrom-Json
            $foundProjects = $json.data.PSObject.Properties | ForEach-Object { $_.Value.path } | Where-Object { Test-Path $_ }
        } catch { }
    }

    if ($foundProjects.Count -gt 0) {
        Write-Host "Detected Unity Projects on this PC:" -ForegroundColor Yellow
        for ($i = 0; $i -lt $foundProjects.Count; $i++) {
            Write-Host "  [$($i+1)] $($foundProjects[$i])"
        }
        $sel = Read-Host "`nChoose project number (1-$($foundProjects.Count)) or type full path"
        $idx = [int]$sel - 1
        if ($idx -ge 0 -and $idx -lt $foundProjects.Count) {
            $TargetProjectPath = $foundProjects[$idx]
        } elseif (Test-Path $sel) {
            $TargetProjectPath = (Resolve-Path $sel).Path
        }
    }

    if ([string]::IsNullOrWhiteSpace($TargetProjectPath)) {
        $TargetProjectPath = Read-Host "Enter full path to target Unity Project"
    }
}

if (-not (Test-Path (Join-Path $TargetProjectPath "Assets"))) {
    Write-Host "[ERROR] Target path '$TargetProjectPath' is not a valid Unity project (no 'Assets' folder)." -ForegroundColor Red
    exit 1
}

$packagesDir = Join-Path $TargetProjectPath "Packages"
$manifestPath = Join-Path $packagesDir "manifest.json"

if (-not (Test-Path $manifestPath)) {
    Write-Host "[ERROR] Packages/manifest.json not found in '$TargetProjectPath'." -ForegroundColor Red
    exit 1
}

# 1. Clean up legacy loose file in Assets/Editor if it exists to avoid duplicate class conflicts
$legacyCs = Join-Path $TargetProjectPath "Assets\Editor\UniversalWirelessAndroidDeployer.cs"
if (Test-Path $legacyCs) {
    Remove-Item $legacyCs -Force
    $legacyMeta = "$legacyCs.meta"
    if (Test-Path $legacyMeta) { Remove-Item $legacyMeta -Force }
    Write-Host "[Cleanup] Removed legacy loose Assets\Editor\UniversalWirelessAndroidDeployer.cs" -ForegroundColor Yellow
}

# 2. Register package in Packages/manifest.json
$packageUri = "file:$($PSScriptRoot -replace '\\', '/')"
$packageName = "com.universal.wireless-android-deployer"

try {
    $manifestContent = Get-Content $manifestPath -Raw | ConvertFrom-Json
    
    if ($null -eq $manifestContent.dependencies) {
        $manifestContent | Add-Member -NotePropertyName "dependencies" -NotePropertyValue ([PSCustomObject]@{})
    }
    
    $existing = $manifestContent.dependencies.PSObject.Properties[$packageName]
    if ($null -ne $existing) {
        $manifestContent.dependencies.$packageName = $packageUri
        Write-Host "`n[UPDATED] Existing package dependency updated to: $packageUri" -ForegroundColor Green
    } else {
        $manifestContent.dependencies | Add-Member -NotePropertyName $packageName -NotePropertyValue $packageUri
        Write-Host "`n[INSTALLED] Added package to Packages/manifest.json:" -ForegroundColor Green
        Write-Host "  `"$packageName`": `"$packageUri`"" -ForegroundColor White
    }

    $manifestContent | ConvertTo-Json -Depth 10 | Set-Content $manifestPath -Encoding UTF8

    Write-Host "`n[SUCCESS] Package successfully linked to your Unity project!" -ForegroundColor Green
    Write-Host "In Unity, Package Manager will automatically load the package." -ForegroundColor White
    Write-Host "Open Unity and access:" -ForegroundColor Yellow
    Write-Host "  Tools -> Universal Wireless Android Deployer`n" -ForegroundColor Yellow
} catch {
    Write-Host "[ERROR] Failed to update Packages/manifest.json: $_" -ForegroundColor Red
    exit 1
}
