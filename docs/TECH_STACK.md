# TECH_STACK.md

## Technical Stack & Runtime Environment

### Host Operating System
- **OS:** Windows 10/11 x64 (PowerShell 5.1 / PowerShell 7, Windows Command Shell)
- **Primary Scripting:** PowerShell (`.ps1`), Batch (`.bat`)

### MCP Server Stack (Mode 2 Target)
- **Runtime:** Node.js v22.19.0 / npm 10.9.3
- **Protocol SDK:** `@modelcontextprotocol/sdk` (v1.x)
- **Language:** TypeScript 5.x / JavaScript ES2022
- **Validation Engine:** `zod` schema validator
- **Transport:** Stdio (Standard Input/Output) JSON-RPC 2.0

### Unity Development & Assembly
- **Target Unity Versions:** Unity 2021.1+ (LTS 2021, 2022, 6000+)
- **Language:** C# 9.0+ (.NET Standard 2.1 / .NET Framework 4.8)
- **Packaging Standard:** Unity Package Manager (UPM)
- **Assembly Definition:** `UniversalWirelessDeployment.Editor.asmdef` (Editor-only execution platform)
- **Compilation Context:** `#if UNITY_EDITOR` guarded, zero runtime engine footprint

### Android Platform Tools & Debugging
- **ADB Binary:** Android Debug Bridge version 34.0.5+
- **Bundled Location:** `PlatformTools~/adb.exe`
- **Driver Layer:** WinUSB (`AdbWinApi.dll`, `AdbWinUsbApi.dll`)
- **Package Inspector:** `aapt` (Android Asset Packaging Tool) via Android SDK build-tools
- **Protocol Modes:** USB Debugging, TCP/IP Port 5555, Wi-Fi Pairing (Android 11+ TLS pairing)

