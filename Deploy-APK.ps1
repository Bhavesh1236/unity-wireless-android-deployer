<#
.SYNOPSIS
    Universal Android APK Deployment & Launch Tool.

.DESCRIPTION
    Installs or updates an Android APK wirelessly or via USB, and automatically launches the app.
    Works with ANY Unity APK and any Android device.
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [string]$ApkPath,

    [Parameter(Mandatory = $false)]
    [string]$PackageId,

    [Parameter(Mandatory = $false)]
    [string]$DeviceId,

    [Parameter(Mandatory = $false)]
    [switch]$CleanInstall,

    [Parameter(Mandatory = $false)]
    [switch]$NoLaunch,

    [Parameter(Mandatory = $false)]
    [string]$AdbPath
)

# -----------------------------------------------------------------------------
# 1. Locate ADB and AAPT Tools (Prioritizes D:\MCP\Unity Build APK root)
# -----------------------------------------------------------------------------
function Find-AdbExecutable {
    param([string]$CustomPath)
    if (-not [string]::IsNullOrWhiteSpace($CustomPath) -and (Test-Path $CustomPath)) {
        return (Resolve-Path $CustomPath).Path
    }

    # Check in PlatformTools~ or script directory
    $bundledAdb = Join-Path $PSScriptRoot "PlatformTools~\adb.exe"
    if (Test-Path $bundledAdb) { return (Resolve-Path $bundledAdb).Path }

    $localAdb = Join-Path $PSScriptRoot "adb.exe"
    if (Test-Path $localAdb) { return (Resolve-Path $localAdb).Path }

    if (Test-Path "D:\MCP\Unity Build APK\PlatformTools~\adb.exe") {
        return "D:\MCP\Unity Build APK\PlatformTools~\adb.exe"
    }

    if (Test-Path "D:\MCP\Unity Build APK\adb.exe") {
        return "D:\MCP\Unity Build APK\adb.exe"
    }

    $subfolderAdb = Join-Path $PSScriptRoot "platform-tools-latest-windows\adb.exe"
    if (Test-Path $subfolderAdb) { return (Resolve-Path $subfolderAdb).Path }

    $envSdk = $env:ANDROID_HOME, $env:ANDROID_SDK_ROOT | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    foreach ($sdk in $envSdk) {
        $candidate = Join-Path $sdk "platform-tools\adb.exe"
        if (Test-Path $candidate) { return $candidate }
    }
    $localAppSdk = Join-Path $env:LOCALAPPDATA "Android\Sdk\platform-tools\adb.exe"
    if (Test-Path $localAppSdk) { return $localAppSdk }

    $unityEditors = "C:\Program Files\Unity\Hub\Editor\*\Editor\Data\PlaybackEngines\AndroidPlayer\SDK\platform-tools\adb.exe"
    $unityAdb = Get-Item $unityEditors -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($unityAdb) { return $unityAdb.FullName }

    $cmd = Get-Command adb.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

function Find-AaptExecutable {
    $buildTools = Join-Path $env:LOCALAPPDATA "Android\Sdk\build-tools\*\aapt.exe"
    $aapt = Get-Item $buildTools -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
    if ($aapt) { return $aapt.FullName }
    $cmd = Get-Command aapt.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

$Adb = Find-AdbExecutable -CustomPath $AdbPath
if (-not $Adb) {
    Write-Host "[ERROR] ADB executable could not be found!" -ForegroundColor Red
    exit 1
}

$Aapt = Find-AaptExecutable

# -----------------------------------------------------------------------------
# 2. Resolve APK File
# -----------------------------------------------------------------------------
if (-not [string]::IsNullOrWhiteSpace($ApkPath) -and (Test-Path $ApkPath -PathType Container)) {
    Write-Host "Target path '$ApkPath' is a folder; searching for newest .apk inside..." -ForegroundColor Cyan
    $folderApk = Get-ChildItem -Path $ApkPath -Filter "*.apk" -Recurse -Depth 3 -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -notlike "*-unsigned.apk" } |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $folderApk) {
        $folderApk = Get-ChildItem -Path $ApkPath -Filter "*.apk" -Recurse -Depth 3 -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending | Select-Object -First 1
    }
    if ($folderApk) {
        $ApkPath = $folderApk.FullName
        Write-Host "Resolved APK inside folder: $ApkPath" -ForegroundColor Green
    } else {
        Write-Host "[ERROR] Folder '$ApkPath' contains no .apk files." -ForegroundColor Red
        $ApkPath = $null
    }
}

if ([string]::IsNullOrWhiteSpace($ApkPath) -or -not (Test-Path $ApkPath -PathType Leaf)) {
    Write-Host "Searching for latest built APK..." -ForegroundColor Cyan

    $searchRoots = @(
        "D:\Build",
        (Join-Path $PSScriptRoot "..\..\Builds"),
        (Join-Path $PSScriptRoot "..\.."),
        (Join-Path $env:USERPROFILE "Desktop"),
        (Join-Path $env:USERPROFILE "Downloads")
    )

    $candidateApks = @()
    foreach ($root in $searchRoots) {
        if (Test-Path $root) {
            $found = Get-ChildItem -Path $root -Filter "*.apk" -Recurse -Depth 3 -ErrorAction SilentlyContinue |
                Sort-Object LastWriteTime -Descending
            if ($found) { $candidateApks += $found }
        }
    }

    if ($candidateApks.Count -eq 0) {
        Write-Host "[ERROR] No APK file found automatically." -ForegroundColor Red
        $ApkPath = Read-Host "Please enter the full path to your .apk file"
        if (-not (Test-Path $ApkPath)) {
            Write-Host "[ERROR] File does not exist: $ApkPath" -ForegroundColor Red
            exit 1
        }
    } else {
        $latestApk = $candidateApks | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        Write-Host "Found latest APK: $($latestApk.FullName) ($([Math]::Round($latestApk.Length / 1MB, 2)) MB, $($latestApk.LastWriteTime))" -ForegroundColor Green
        $confirm = Read-Host "Use this APK? (Y/n or enter custom path)"
        if ($confirm -eq "" -or $confirm -match "^[yY]") {
            $ApkPath = $latestApk.FullName
        } elseif (Test-Path $confirm) {
            $ApkPath = (Resolve-Path $confirm).Path
        } else {
            $ApkPath = Read-Host "Enter full path to .apk"
        }
    }
}

$ApkFile = Get-Item $ApkPath
if ($ApkFile.Extension -ne ".apk") {
    Write-Host "[ERROR] Target file '$($ApkFile.FullName)' is not an .apk file." -ForegroundColor Red
    exit 1
}
Write-Host "`nTarget APK: $($ApkFile.FullName) ($([Math]::Round($ApkFile.Length / 1MB, 2)) MB)" -ForegroundColor White

# -----------------------------------------------------------------------------
# 3. Resolve Android Package Identifier
# -----------------------------------------------------------------------------
if ([string]::IsNullOrWhiteSpace($PackageId)) {
    if ($Aapt -and (Test-Path $Aapt)) {
        $dump = & $Aapt dump badging "$($ApkFile.FullName)" 2>$null | Select-String "package: name="
        if ($dump -match "package: name='([^']+)'") {
            $PackageId = $matches[1]
            Write-Host "Detected Package ID (via aapt): $PackageId" -ForegroundColor Green
        }
    }

    if ([string]::IsNullOrWhiteSpace($PackageId)) {
        $PackageId = Read-Host "Enter Android Package ID (e.g. com.company.game)"
    }
}

# -----------------------------------------------------------------------------
# 4. Resolve Target Device
# -----------------------------------------------------------------------------
$rawDevices = & $Adb devices -l
$deviceLines = $rawDevices -split "`r?`n" | Where-Object { -not [string]::IsNullOrWhiteSpace($_) -and $_ -notmatch '^List of devices' }

$readyDevices = @()
foreach ($dLine in $deviceLines) {
    $parts = -split $dLine
    if ($parts.Length -ge 2 -and $parts[1] -eq "device") {
        $readyDevices += $parts[0]
    }
}

if ($readyDevices.Count -eq 0) {
    Write-Host "`n[ERROR] No ready Android devices connected!" -ForegroundColor Red
    Write-Host "Please connect your device first using Connect-WirelessDevice.bat" -ForegroundColor Yellow
    exit 1
}

$TargetSerial = $DeviceId
if ([string]::IsNullOrWhiteSpace($TargetSerial)) {
    if ($readyDevices.Count -eq 1) {
        $TargetSerial = $readyDevices[0]
    } else {
        Write-Host "`nMultiple devices detected. Select target device:" -ForegroundColor Cyan
        for ($i = 0; $i -lt $readyDevices.Count; $i++) {
            $devModel = (& $Adb -s $readyDevices[$i] shell getprop ro.product.model).Trim()
            Write-Host "  [$($i+1)] $($readyDevices[$i]) - $devModel"
        }
        $selection = Read-Host "Enter number (1-$($readyDevices.Count))"
        $idx = [int]$selection - 1
        if ($idx -ge 0 -and $idx -lt $readyDevices.Count) {
            $TargetSerial = $readyDevices[$idx]
        } else {
            $TargetSerial = $readyDevices[0]
        }
    }
}

$deviceModel = (& $Adb -s $TargetSerial shell getprop ro.product.model).Trim()
$androidVer = (& $Adb -s $TargetSerial shell getprop ro.build.version.release).Trim()
Write-Host "Target Device: $TargetSerial ($deviceModel, Android $androidVer)" -ForegroundColor Cyan

# -----------------------------------------------------------------------------
# 5. Clean Install (Optional)
# -----------------------------------------------------------------------------
if ($CleanInstall) {
    Write-Host "`nUninstalling existing package '$PackageId'..." -ForegroundColor Yellow
    & $Adb -s $TargetSerial uninstall $PackageId | Out-Null
}

# -----------------------------------------------------------------------------
# 6. Install / Update APK
# -----------------------------------------------------------------------------
Write-Host "`nDeploying APK to $TargetSerial using 'adb install -r -d'..." -ForegroundColor Cyan
$installOutput = & $Adb -s $TargetSerial install -r -d "$($ApkFile.FullName)" 2>&1
Write-Host "$installOutput"

if ($installOutput -notmatch "Success") {
    Write-Host "`n[ERROR] Installation failed!" -ForegroundColor Red
    if ($installOutput -match "INSTALL_FAILED_UPDATE_INCOMPATIBLE" -or $installOutput -match "INSTALL_FAILED_SHARED_USER_INCOMPATIBLE") {
        Write-Host "Signature/keystore mismatch with installed version." -ForegroundColor Yellow
        $reinstall = Read-Host "Uninstall old version and reinstall? (y/N)"
        if ($reinstall -match "^[yY]") {
            Write-Host "Uninstalling..." -ForegroundColor Cyan
            & $Adb -s $TargetSerial uninstall $PackageId
            Write-Host "Retrying install..." -ForegroundColor Cyan
            $retryOutput = & $Adb -s $TargetSerial install "$($ApkFile.FullName)" 2>&1
            Write-Host "$retryOutput"
            if ($retryOutput -notmatch "Success") { exit 1 }
        } else {
            exit 1
        }
    } elseif ($installOutput -match "INSTALL_FAILED_INSUFFICIENT_STORAGE") {
        Write-Host "Device storage is full. Free up storage space on the Android device." -ForegroundColor Yellow
        exit 1
    } else {
        exit 1
    }
}

Write-Host "[SUCCESS] APK installed successfully!" -ForegroundColor Green

# -----------------------------------------------------------------------------
# 7. Launch Application
# -----------------------------------------------------------------------------
if (-not $NoLaunch) {
    Write-Host "`nLaunching application ($PackageId)..." -ForegroundColor Cyan
    $launchOutput = & $Adb -s $TargetSerial shell monkey -p $PackageId -c android.intent.category.LAUNCHER 1 2>&1
    if ($launchOutput -match "Events injected: 1") {
        Write-Host "[SUCCESS] Application launched successfully on $TargetSerial!" -ForegroundColor Green
    } else {
        Write-Host "[WARNING] Application launch command output:" -ForegroundColor Yellow
        Write-Host "$launchOutput"
    }
}
