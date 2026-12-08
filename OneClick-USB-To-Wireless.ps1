<#
.SYNOPSIS
    1-Click Wireless Switcher (Plug USB for 3 seconds -> Instant Wireless Forever).

.DESCRIPTION
    Detects any phone connected via USB, enables wireless ADB mode (port 5555),
    fetches the phone's Wi-Fi IP address automatically, and connects wirelessly.
    After this runs, you unplug the USB cable and stay wireless.
#>

[CmdletBinding()]
param()

$adbCandidates = @(
    (Join-Path $PSScriptRoot "PlatformTools~\adb.exe"),
    (Join-Path $PSScriptRoot "adb.exe"),
    "D:\MCP\Unity Build APK\PlatformTools~\adb.exe",
    "D:\MCP\Unity Build APK\adb.exe"
)
$Adb = $null
foreach ($cand in $adbCandidates) {
    if (Test-Path $cand) { $Adb = (Resolve-Path $cand).Path; break }
}
if (-not $Adb) {
    $Adb = (Get-Command adb.exe -ErrorAction SilentlyContinue).Source
}

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   1-Click USB to Wireless Switcher" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "Searching for USB-connected Android phone..." -ForegroundColor White

$devicesOutput = & $Adb devices -l
$lines = $devicesOutput -split "`r?`n" | Where-Object { -not [string]::IsNullOrWhiteSpace($_) -and $_ -notmatch '^List of devices' }

$usbDevice = $null
foreach ($line in $lines) {
    $parts = -split $line
    if ($parts.Length -ge 2 -and $parts[1] -eq "device" -and $parts[0] -notmatch ':') {
        $usbDevice = $parts[0]
        break
    }
}

if (-not $usbDevice) {
    Write-Host "`n[WAITING] No phone detected via USB." -ForegroundColor Yellow
    Write-Host "Please plug your phone into your PC with a USB cable for 3 seconds..." -ForegroundColor Cyan
    
    $tries = 0
    while ($tries -lt 30 -and -not $usbDevice) {
        Start-Sleep -Seconds 1
        $tries++
        Write-Host "." -NoNewline -ForegroundColor DarkGray

        $devicesOutput = & $Adb devices -l
        $lines = $devicesOutput -split "`r?`n" | Where-Object { -not [string]::IsNullOrWhiteSpace($_) -and $_ -notmatch '^List of devices' }
        foreach ($line in $lines) {
            $parts = -split $line
            if ($parts.Length -ge 2 -and $parts[1] -eq "device" -and $parts[0] -notmatch ':') {
                $usbDevice = $parts[0]
                break
            }
        }
    }
}

if (-not $usbDevice) {
    Write-Host "`n[ERROR] USB connection timed out. Please plug in USB and allow USB debugging." -ForegroundColor Red
    exit 1
}

$model = (& $Adb -s $usbDevice shell getprop ro.product.model).Trim()
Write-Host "`n`n[FOUND] Detected device: $usbDevice ($model)" -ForegroundColor Green

# Fetch phone's Wi-Fi IP address
Write-Host "Retrieving phone's local Wi-Fi IP address..." -ForegroundColor Cyan
$ipOutput = & $Adb -s $usbDevice shell ip -f inet addr show wlan0 2>$null
$phoneIp = $null
if ($ipOutput -match 'inet\s+([0-9\.]+)/') {
    $phoneIp = $matches[1]
}

if (-not $phoneIp) {
    $routeOutput = & $Adb -s $usbDevice shell ip route 2>$null
    if ($routeOutput -match 'src\s+([0-9\.]+)') {
        $phoneIp = $matches[1]
    }
}

if (-not $phoneIp) {
    $phoneIp = Read-Host "Could not auto-detect Wi-Fi IP. Please enter phone's Wi-Fi IP"
}

Write-Host "Phone Wi-Fi IP: $phoneIp" -ForegroundColor Green

# Switch ADB on phone to TCP/IP 5555
Write-Host "Enabling wireless TCP/IP port 5555 on phone..." -ForegroundColor Cyan
& $Adb -s $usbDevice tcpip 5555
Start-Sleep -Seconds 2

# Connect to the phone wirelessly
Write-Host "Connecting to $phoneIp`:5555 wirelessly..." -ForegroundColor Cyan
$connectResult = & $Adb connect "$phoneIp`:5555"
Write-Host "$connectResult"

if ($connectResult -match "connected to") {
    Write-Host "`n==========================================================" -ForegroundColor Green
    Write-Host "   SUCCESS! PHONE IS NOW WIRELESS!" -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "You can now UNPLUG the USB cable." -ForegroundColor Yellow
    Write-Host "Your phone ($model at $phoneIp`:5555) is ready in Unity for Build & Run!" -ForegroundColor White
} else {
    Write-Host "`n[WARNING] Could not connect to $phoneIp`:5555." -ForegroundColor Yellow
    Write-Host "Ensure your PC and phone are on the exact same Wi-Fi network." -ForegroundColor Gray
}
