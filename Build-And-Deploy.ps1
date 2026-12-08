<#
.SYNOPSIS
    Universal Unity Android Build & Wireless Deploy Pipeline.

.DESCRIPTION
    Builds any Unity project into an Android APK, checks for project file locks safely,
    and deploys wirelessly to your Android device using the dedicated platform tools.
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [string]$ProjectPath,

    [Parameter(Mandatory = $false)]
    [string]$OutputPath,

    [Parameter(Mandatory = $false)]
    [string]$UnityExe,

    [Parameter(Mandatory = $false)]
    [string]$DeviceId,

    [Parameter(Mandatory = $false)]
    [string]$PackageId,

    [Parameter(Mandatory = $false)]
    [switch]$Development,

    [Parameter(Mandatory = $false)]
    [switch]$AllowDebugging,

    [Parameter(Mandatory = $false)]
    [switch]$BuildAppBundle,

    [Parameter(Mandatory = $false)]
    [switch]$DeployOnly
)

# -----------------------------------------------------------------------------
# 1. Project Path Resolution
# -----------------------------------------------------------------------------
if ([string]::IsNullOrWhiteSpace($ProjectPath)) {
    # Check if there is an active running Unity project
    $lockFiles = Get-ChildItem "D:\UnityProject\*\Temp\UnityLockfile" -ErrorAction SilentlyContinue
    if ($lockFiles) {
        $openProj = Split-Path (Split-Path $lockFiles[0].FullName -Parent) -Parent
        Write-Host "Detected currently open Unity Project: $openProj" -ForegroundColor Green
        $confirm = Read-Host "Use this project? (Y/n or enter path)"
        if ($confirm -eq "" -or $confirm -match "^[yY]") {
            $ProjectPath = $openProj
        } elseif (Test-Path $confirm) {
            $ProjectPath = (Resolve-Path $confirm).Path
        }
    }

    if ([string]::IsNullOrWhiteSpace($ProjectPath)) {
        $ProjectPath = Read-Host "Enter Unity Project Path (e.g. D:\UnityProject\MyGame)"
    }
}

$ProjectPath = (Resolve-Path $ProjectPath).Path
if (-not (Test-Path (Join-Path $ProjectPath "Assets"))) {
    Write-Host "[ERROR] '$ProjectPath' does not appear to be a valid Unity project (no 'Assets' folder found)." -ForegroundColor Red
    exit 1
}

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   Universal Unity Android Build & Wireless Deployment" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "Project Root: $ProjectPath" -ForegroundColor White

# Ensure Deployer is installed in the target project (Package Manager or Assets/Editor)
$targetEditorDir = Join-Path $ProjectPath "Assets\Editor"
$targetScript = Join-Path $targetEditorDir "UniversalWirelessAndroidDeployer.cs"
$sourceScript = Join-Path $PSScriptRoot "Editor\UniversalWirelessAndroidDeployer.cs"
$manifestFile = Join-Path $ProjectPath "Packages\manifest.json"

$isPackageInstalled = $false
if (Test-Path $manifestFile) {
    $manifestContent = Get-Content $manifestFile -Raw
    if ($manifestContent -match "com\.universal\.wireless-android-deployer") {
        $isPackageInstalled = $true
    }
}

if (-not $isPackageInstalled -and -not (Test-Path $targetScript)) {
    if (Test-Path $manifestFile) {
        try {
            $manifestJson = Get-Content $manifestFile -Raw | ConvertFrom-Json
            if (-not $manifestJson.dependencies.PSObject.Properties['com.universal.wireless-android-deployer']) {
                $pkgPath = "file:$($PSScriptRoot -replace '\\', '/')"
                $manifestJson.dependencies | Add-Member -NotePropertyName "com.universal.wireless-android-deployer" -NotePropertyValue $pkgPath
                $manifestJson | ConvertTo-Json -Depth 10 | Set-Content $manifestFile -Encoding UTF8
                Write-Host "[Auto-Setup] Added Universal Wireless Android Deployer package to Packages/manifest.json" -ForegroundColor Green
                $isPackageInstalled = $true
            }
        } catch { }
    }
    if (-not $isPackageInstalled -and (Test-Path $sourceScript)) {
        if (-not (Test-Path $targetEditorDir)) {
            New-Item -ItemType Directory -Path $targetEditorDir -Force | Out-Null
        }
        Copy-Item $sourceScript $targetScript -Force
        Write-Host "[Auto-Setup] Installed UniversalWirelessAndroidDeployer.cs into project Assets\Editor\" -ForegroundColor Green
    }
}

# -----------------------------------------------------------------------------
# 2. Extract Project Metadata (Product Name, Version, Package ID)
# -----------------------------------------------------------------------------
$projectVersionFile = Join-Path $ProjectPath "ProjectSettings\ProjectVersion.txt"
$unityVersion = "Unknown"
if (Test-Path $projectVersionFile) {
    $vLine = Get-Content $projectVersionFile | Where-Object { $_ -match "m_EditorVersion:\s*(.+)" } | Select-Object -First 1
    if ($vLine -match "m_EditorVersion:\s*(.+)") {
        $unityVersion = $matches[1].Trim()
    }
}
Write-Host "Project Unity Version: $unityVersion" -ForegroundColor DarkGray

$projectSettingsFile = Join-Path $ProjectPath "ProjectSettings\ProjectSettings.asset"
$productName = "UnityGame"
if (Test-Path $projectSettingsFile) {
    $pLine = Get-Content $projectSettingsFile | Where-Object { $_ -match "productName:\s*(.+)" } | Select-Object -First 1
    if ($pLine -match "productName:\s*(.+)") {
        $productName = $matches[1].Trim()
    }

    if ([string]::IsNullOrWhiteSpace($PackageId)) {
        $pkgMatch = Select-String -Path $projectSettingsFile -Pattern "Android:\s*([a-zA-Z0-9_\.]+)" | Select-Object -First 1
        if ($pkgMatch.Matches.Groups.Count -gt 1) {
            $PackageId = $pkgMatch.Matches.Groups[1].Value
        }
    }
}

Write-Host "Product Name: $productName" -ForegroundColor DarkGray
Write-Host "Package ID:   $PackageId" -ForegroundColor DarkGray

# -----------------------------------------------------------------------------
# 3. Output Path Resolution
# -----------------------------------------------------------------------------
$safeProductName = [System.Text.RegularExpressions.Regex]::Replace($productName, '[^\w\-]', '')
$extension = if ($BuildAppBundle) { "aab" } else { "apk" }

if ([string]::IsNullOrWhiteSpace($OutputPath)) {
    $OutputPath = Join-Path $ProjectPath "Builds\$safeProductName.$extension"
} elseif ((Test-Path $OutputPath -PathType Container) -or ($OutputPath -match '[\\/]$') -or ([string]::IsNullOrWhiteSpace([System.IO.Path]::GetExtension($OutputPath)))) {
    $OutputPath = Join-Path $OutputPath "$safeProductName.$extension"
}

# -----------------------------------------------------------------------------
# 4. Safe Project Lock Detection
# -----------------------------------------------------------------------------
$lockFile = Join-Path $ProjectPath "Temp\UnityLockfile"
$isEditorOpen = Test-Path $lockFile

if ($DeployOnly) {
    Write-Host "`n[DeployOnly Mode] Skipping Unity build. Deploying latest APK directly." -ForegroundColor Yellow
} elseif ($isEditorOpen) {
    Write-Host "`n----------------------------------------------------------" -ForegroundColor Yellow
    Write-Host "[NOTICE] Unity Editor is currently OPEN with this project!" -ForegroundColor Yellow
    Write-Host "Running command-line batchmode now would fail because Unity locks open projects." -ForegroundColor Yellow
    Write-Host "----------------------------------------------------------" -ForegroundColor Yellow
    Write-Host "Options:"
    Write-Host "  [1] Deploy latest existing APK now (Recommended if already built inside Unity)"
    Write-Host "  [2] Wait for you to close Unity Editor, then start fresh build"
    Write-Host "  [3] Cancel"
    $choice = Read-Host "`nEnter selection (1-3)"

    switch ($choice) {
        "1" { $DeployOnly = $true }
        "2" {
            Write-Host "`nPlease close the Unity Editor window now. Waiting for lock release..." -ForegroundColor Cyan
            while (Test-Path $lockFile) {
                Start-Sleep -Seconds 2
                Write-Host "." -NoNewline -ForegroundColor DarkGray
            }
            Write-Host "`nEditor closed! Proceeding with build..." -ForegroundColor Green
        }
        default {
            Write-Host "Build cancelled." -ForegroundColor DarkGray
            exit 0
        }
    }
}

# -----------------------------------------------------------------------------
# 5. Unity CLI Batchmode Build Execution
# -----------------------------------------------------------------------------
if (-not $DeployOnly) {
    if ([string]::IsNullOrWhiteSpace($UnityExe) -or -not (Test-Path $UnityExe)) {
        if ($unityVersion -ne "Unknown") {
            $hubCandidate = "C:\Program Files\Unity\Hub\Editor\$unityVersion\Editor\Unity.exe"
            if (Test-Path $hubCandidate) { $UnityExe = $hubCandidate }
        }

        if (-not $UnityExe) {
            $anyUnity = Get-Item "C:\Program Files\Unity\Hub\Editor\*\Editor\Unity.exe" -ErrorAction SilentlyContinue |
                Sort-Object FullName -Descending | Select-Object -First 1
            if ($anyUnity) { $UnityExe = $anyUnity.FullName }
        }
    }

    if (-not $UnityExe -or -not (Test-Path $UnityExe)) {
        Write-Host "[ERROR] Could not locate Unity.exe. Please specify -UnityExe parameter." -ForegroundColor Red
        exit 1
    }

    Write-Host "`nUnity Executable: $UnityExe" -ForegroundColor Cyan
    Write-Host "Output Target:    $OutputPath" -ForegroundColor Cyan

    $outDir = Split-Path $OutputPath -Parent
    if (-not (Test-Path $outDir)) {
        New-Item -ItemType Directory -Path $outDir -Force | Out-Null
    }

    $buildLog = Join-Path $ProjectPath "Temp\AndroidBuild.log"
    $argsList = @(
        "-batchmode",
        "-quit",
        "-projectPath", "`"$ProjectPath`"",
        "-executeMethod", "UniversalWirelessDeployment.UniversalWirelessAndroidDeployer.BuildAndroidFromCommandLine",
        "-customBuildPath", "`"$OutputPath`"",
        "-logFile", "`"$buildLog`""
    )

    if ($Development) { $argsList += "-developmentBuild" }
    if ($AllowDebugging) { $argsList += "-allowDebugging" }
    if ($BuildAppBundle) { $argsList += "-buildAppBundle" }

    Write-Host "Executing Unity batchmode build (this may take several minutes)..." -ForegroundColor Cyan
    $process = Start-Process -FilePath $UnityExe -ArgumentList $argsList -PassThru -NoNewWindow -Wait

    if ($process.ExitCode -ne 0) {
        Write-Host "`n[ERROR] Unity build failed with exit code $($process.ExitCode)!" -ForegroundColor Red
        if (Test-Path $buildLog) {
            Write-Host "--- Tail of Build Log ($buildLog) ---" -ForegroundColor Yellow
            Get-Content $buildLog -Tail 30
        }
        exit $process.ExitCode
    }

    Write-Host "`n[SUCCESS] Build completed successfully: $OutputPath" -ForegroundColor Green
}

# -----------------------------------------------------------------------------
# 6. Deploy to Connected Wireless Device
# -----------------------------------------------------------------------------
$deployScript = Join-Path $PSScriptRoot "Deploy-APK.ps1"
if (-not (Test-Path $deployScript)) {
    Write-Host "[ERROR] Deploy-APK.ps1 not found in $PSScriptRoot" -ForegroundColor Red
    exit 1
}

Write-Host "`nLaunching wireless deployment pipeline..." -ForegroundColor Cyan
$deployParams = @{
    ApkPath = $OutputPath
}
if (-not [string]::IsNullOrWhiteSpace($DeviceId)) { $deployParams["DeviceId"] = $DeviceId }
if (-not [string]::IsNullOrWhiteSpace($PackageId)) { $deployParams["PackageId"] = $PackageId }

& $deployScript @deployParams

