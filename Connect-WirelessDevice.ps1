<#
.SYNOPSIS
    Universal Wireless Android ADB Connection & Pairing Tool.

.DESCRIPTION
    Pairs and connects Android devices over Wi-Fi for wireless debugging and deployment.
    Supports Android 11+ pairing codes, 1-click USB-to-wireless, and standard adb connect.
    Never stores pairing codes, passwords, or private credentials.
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [string]$DeviceIp,

    [Parameter(Mandatory = $false)]
    [int]$Port = 0,

    [Parameter(Mandatory = $false)]
    [switch]$Pair,

    [Parameter(Mandatory = $false)]
    [switch]$Connect,

    [Parameter(Mandatory = $false)]
    [switch]$Disconnect,

    [Parameter(Mandatory = $false)]
    [switch]$ListOnly,

    [Parameter(Mandatory = $false)]
    [string]$AdbPath
)

# -----------------------------------------------------------------------------
# 1. ADB Discovery Engine
# -----------------------------------------------------------------------------
function Find-AdbExecutable {
    param([string]$CustomPath)

    if (-not [string]::IsNullOrWhiteSpace($CustomPath) -and (Test-Path $CustomPath)) {
        return (Resolve-Path $CustomPath).Path
    }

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

$Adb = Find-AdbExecutable -CustomPath $AdbPath
if (-not $Adb) {
    Write-Host "[ERROR] ADB executable could not be found!" -ForegroundColor Red
    Write-Host "Please ensure Android SDK Platform-Tools are installed or set ANDROID_HOME." -ForegroundColor Yellow
    exit 1
}

# -----------------------------------------------------------------------------
# 2. Host Network Diagnostic
# -----------------------------------------------------------------------------
function Get-HostWifiIps {
    $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notmatch '^127\.' -and $_.IPAddress -notmatch '^169\.254\.' } |
        Select-Object -ExpandProperty IPAddress
    return $ips
}

# -----------------------------------------------------------------------------
# 3. Device Operations
# -----------------------------------------------------------------------------
function Show-ConnectedDevices {
    Write-Host "`n=== Connected Android Devices ===" -ForegroundColor Cyan
    $output = & $Adb devices -l
    $lines = $output -split "`r?`n" | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }

    $deviceCount = 0
    foreach ($line in $lines) {
        if ($line -match '^List of devices') { continue }
        $parts = -split $line
        if ($parts.Length -ge 2) {
            $deviceCount++
            $serial = $parts[0]
            $state = $parts[1]
            $isWifi = ($serial -match ':') -or ($serial -match '^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}')
            $badge = if ($isWifi) { "[Wi-Fi]" } else { "[USB]" }
            $color = if ($state -eq "device") { "Green" } elseif ($state -eq "unauthorized") { "Yellow" } else { "Red" }

            $model = ""
            if ($state -eq "device") {
                $model = (& $Adb -s $serial shell getprop ro.product.model).Trim()
            }
            Write-Host "  $badge $serial `t State: $state `t Model: $model" -ForegroundColor $color
        }
    }

    if ($deviceCount -eq 0) {
        Write-Host "  (No devices currently connected)" -ForegroundColor DarkGray
    }
    Write-Host ""
    return $deviceCount
}

function Invoke-PairDevice {
    param([string]$Ip, [int]$PairPort)

    while ([string]::IsNullOrWhiteSpace($Ip)) {
        $Ip = Read-Host "Enter Android Device IP (e.g. 192.168.1.8)"
    }
    while ($PairPort -le 0 -or $PairPort -gt 65535) {
        $portInput = Read-Host "Enter 5-digit Pairing Port (from 'Pair device with pairing code')"
        [int]::TryParse($portInput, [ref]$PairPort) | Out-Null
    }

    $pinSecure = Read-Host -Prompt "Enter 6-digit Wi-Fi Pairing Code (PIN)" -AsSecureString
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($pinSecure)
    $pin = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)

    Write-Host "`nPairing with $Ip`:$PairPort..." -ForegroundColor Cyan
    $result = & $Adb pair "$Ip`:$PairPort" $pin 2>&1
    $pin = $null
    $pinSecure = $null

    Write-Host "$result"
    if ($result -match "Successfully paired") {
        Write-Host "`n[SUCCESS] Pairing completed successfully!" -ForegroundColor Green
        Write-Host "Next step: In Android 'Wireless debugging', find the main connection port" -ForegroundColor Yellow
        Write-Host "and run Connect with that port (e.g., adb connect $Ip`:PORT)`n" -ForegroundColor Yellow
    } else {
        Write-Host "`n[FAIL] Pairing failed." -ForegroundColor Red
        Write-Host "Tips:" -ForegroundColor Yellow
        Write-Host "  1. Ensure both your PC and phone are on the exact same Wi-Fi network." -ForegroundColor Gray
        Write-Host "  2. The 6-digit pairing code expires quickly. Make sure the pairing dialog stays open." -ForegroundColor Gray
        Write-Host "  3. Verify firewall does not block ADB platform tools." -ForegroundColor Gray
    }
}

function Invoke-ConnectDevice {
    param([string]$Ip, [int]$ConnectPort)

    while ([string]::IsNullOrWhiteSpace($Ip)) {
        $Ip = Read-Host "Enter Android Device IP (e.g. 192.168.1.8)"
    }
    if ($ConnectPort -le 0) {
        $portInput = Read-Host "Enter Connection Port (default 5555, or port shown under 'IP address & Port')"
        if ([string]::IsNullOrWhiteSpace($portInput)) {
            $ConnectPort = 5555
        } else {
            [int]::TryParse($portInput, [ref]$ConnectPort) | Out-Null
        }
    }

    Write-Host "`nConnecting to $Ip`:$ConnectPort..." -ForegroundColor Cyan
    $result = & $Adb connect "$Ip`:$ConnectPort" 2>&1
    Write-Host "$result"

    if ($result -match "connected to") {
        Write-Host "`n[SUCCESS] Device is connected wirelessly!" -ForegroundColor Green
    } else {
        Write-Host "`n[WARNING] Could not establish connection." -ForegroundColor Yellow
        Write-Host "Ensure your phone is on the same Wi-Fi network." -ForegroundColor Gray
    }

    Show-ConnectedDevices
}

function Invoke-DisconnectDevice {
    param([string]$Ip, [int]$DisconnectPort)

    if ([string]::IsNullOrWhiteSpace($Ip)) {
        $target = Read-Host "Enter target device to disconnect (IP:Port or leave blank to disconnect all)"
        if ([string]::IsNullOrWhiteSpace($target)) {
            & $Adb disconnect
            Write-Host "Disconnected all wireless devices." -ForegroundColor Cyan
        } else {
            & $Adb disconnect $target
            Write-Host "Disconnected $target." -ForegroundColor Cyan
        }
    } else {
        $addr = if ($DisconnectPort -gt 0) { "$Ip`:$DisconnectPort" } else { $Ip }
        & $Adb disconnect $addr
        Write-Host "Disconnected $addr." -ForegroundColor Cyan
    }
    Show-ConnectedDevices
}

# -----------------------------------------------------------------------------
# 4. Main Execution Controller
# -----------------------------------------------------------------------------
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   Universal Wireless Android Connection Tool" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "ADB Binary: $Adb" -ForegroundColor DarkGray
$hostIps = Get-HostWifiIps
Write-Host "Host Local IP(s): $($hostIps -join ', ')" -ForegroundColor DarkGray

if ($ListOnly) {
    Show-ConnectedDevices
    exit 0
}

if ($Pair) {
    Invoke-PairDevice -Ip $DeviceIp -PairPort $Port
    exit 0
}

if ($Connect) {
    Invoke-ConnectDevice -Ip $DeviceIp -ConnectPort $Port
    exit 0
}

if ($Disconnect) {
    Invoke-DisconnectDevice -Ip $DeviceIp -DisconnectPort $Port
    exit 0
}

# Interactive Menu Mode
while ($true) {
    Show-ConnectedDevices

    Write-Host "Select an action:" -ForegroundColor White
    Write-Host "  [1] 1-Click USB-to-Wireless (Plug USB for 3 sec, then unplug)" -ForegroundColor Green
    Write-Host "  [2] Pair device with 6-digit Code (Wi-Fi only)"
    Write-Host "  [3] Connect to device (IP and Port)"
    Write-Host "  [4] Disconnect wireless device(s)"
    Write-Host "  [5] Refresh connected devices list"
    Write-Host "  [6] Exit"
    $choice = Read-Host "`nEnter selection (1-6)"

    switch ($choice) {
        "1" {
            $usbScript = Join-Path $PSScriptRoot "OneClick-USB-To-Wireless.ps1"
            if (Test-Path $usbScript) { & $usbScript } else { Write-Host "Script not found: $usbScript" -ForegroundColor Red }
        }
        "2" { Invoke-PairDevice }
        "3" { Invoke-ConnectDevice }
        "4" { Invoke-DisconnectDevice }
        "5" { Show-ConnectedDevices }
        "6" { exit 0 }
        default { Write-Host "Invalid option. Please choose 1-6." -ForegroundColor Yellow }
    }
}
