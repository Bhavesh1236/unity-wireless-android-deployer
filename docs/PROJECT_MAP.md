# PROJECT_MAP.md

## Repository Overview: Universal Wireless Android Deployer (Unity & Android Studio / Flutter)

This repository provides an automated build, wireless ADB pairing, and instant deployment pipeline for Unity, Android Studio (Gradle), Capacitor, and Flutter Android projects. It functions as an Antigravity MCP App plugin (`uwd`), an in-editor Unity Package Manager (UPM) package, and a standalone CLI automation suite.

---

## Directory Hierarchy & Modules

```text
unity-wireless-android-deployer\
├── Editor/                                      # Unity Editor Extension & Assembly
│   ├── UniversalWirelessAndroidDeployer.cs     # Main EditorWindow GUI & batchmode build engine
│   ├── UniversalWirelessAndroidDeployer.cs.meta
│   ├── UniversalWirelessAndroidDeployer.Editor.asmdef # Unity assembly definition
│   └── UniversalWirelessAndroidDeployer.Editor.asmdef.meta
│
├── PlatformTools~/                              # Dedicated Android SDK Platform-Tools (Bundled)
│   ├── adb.exe                                 # Android Debug Bridge v34+ Windows binary
│   ├── AdbWinApi.dll                           # WinUSB driver interface
│   ├── AdbWinUsbApi.dll                        # WinUSB helper library
│   ├── fastboot.exe                            # Bootloader interface tool
│   ├── etc1tool.exe, hprof-conv.exe, etc.       # Diagnostic tools
│   └── source.properties                       # Platform-tools version information
│
├── docs/                                        # Standard Factory Project Documentation
│   ├── PROJECT_MAP.md                          # Repository structure and module map
│   ├── ARCHITECTURE.md                         # Architecture layers and subsystem designs
│   ├── EXECUTION_FLOW.md                       # Mermaid sequence and control flow diagrams
│   ├── TECH_STACK.md                           # Runtimes, compilers, frameworks, SDKs
│   ├── DATABASE.md                             # State and storage architecture
│   ├── API_REFERENCE.md                        # CLI parameters, editor methods, MCP tools
│   ├── DEPENDENCIES.md                         # Internal and external dependencies
│   ├── DEVELOPMENT_HISTORY.md                  # Chronological feature & design decisions
│   ├── KNOWN_ISSUES.md                         # Technical debt and edge-case behaviors
│   └── CHANGELOG.md                            # Release notes and version history
│
├── Build-And-Deploy.ps1                        # Powershell pipeline: Unity batchmode build -> wireless deploy
├── Build-And-Deploy.bat                        # Double-click wrapper for Build-And-Deploy.ps1
├── Connect-WirelessDevice.ps1                  # Interactive & automated wireless ADB connect / pair
├── Connect-WirelessDevice.bat                  # Double-click wrapper for Connect-WirelessDevice.ps1
├── Deploy-APK.ps1                              # APK install, update, signature conflict fix, and monkey launch
├── Deploy-APK.bat                              # Double-click wrapper for Deploy-APK.ps1
├── Install-To-UnityProject.ps1                 # Links package into target Unity project Packages/manifest.json
├── Install-To-UnityProject.bat                 # Double-click wrapper for Install-To-UnityProject.ps1
├── OneClick-USB-To-Wireless.ps1                # Automatically converts USB-connected phone to Wi-Fi mode
├── OneClick-USB-To-Wireless.bat                # Double-click wrapper for OneClick-USB-To-Wireless.ps1
│
├── package.json                                # UPM package manifest (com.bhavesh.wirelessdeployer)
├── CHANGELOG.md                                # Package changelog
└── README.md                                   # Package installation and user guide
```

---

## Component Roles & Responsibilities

| Path | Primary Language | Role & Responsibility |
|---|---|---|
| `Editor/UniversalWirelessAndroidDeployer.cs` | C# | Implements the Unity Editor Window GUI, auto-detection of Android SDK / ADB, project settings reader, and batchmode build method `BuildAndroidFromCommandLine`. |
| `PlatformTools~/adb.exe` | Binary (C++) | Local fallback ADB binary ensuring reliable execution regardless of whether user has Android Studio or system PATH configured. |
| `Build-And-Deploy.ps1` | PowerShell | Detects Unity Editor locks, triggers headless `Unity.exe -batchmode` build, tracks build log, and hands off to `Deploy-APK.ps1`. |
| `Connect-WirelessDevice.ps1` | PowerShell | Provides device discovery, pairing code entry, TCP/IP connection, host subnet inspection, and disconnection handling. |
| `Deploy-APK.ps1` | PowerShell | Finds latest APK, inspects `aapt` package name, handles reinstall on signature mismatch, and injects Android launcher intent. |
| `OneClick-USB-To-Wireless.ps1` | PowerShell | One-touch workflow: detects USB device, enables `tcpip 5555`, detects phone Wi-Fi IP via `ip addr show wlan0`, and executes wireless connect. |
| `Install-To-UnityProject.ps1` | PowerShell | Scans Unity Hub projects and writes the package dependency (`file:...`) into the target project's `Packages/manifest.json`. |
| `mcp-server/src/services/android-project-service.ts` | TypeScript | Discovers, inspects, and builds Android Studio Gradle, Capacitor, and Flutter projects via `gradlew.bat` / `gradle` / `flutter.bat`. |
| `mcp-server/src/services/unity-service.ts` | TypeScript | Discovers Unity Hub projects, inspects Unity configs, links UPM, and triggers headless `Unity.exe -batchmode` builds. |
| `mcp-server/src/services/deploy-service.ts` | TypeScript | Validates `.apk` vs directory inputs, resolves newest APKs in folders, extracts package IDs via `aapt`, and runs `adb install` + launch. |
| `mcp-server/src/utils/path-helpers.ts` | TypeScript | Shared build output path normalization (turning directory outputs into `<folder>/<ProductName>.apk`) and APK discovery helpers. |
| `vscode-extension/src/extension.ts` | TypeScript | Antigravity IDE / VS Code Activity Bar extension placing Wireless Android Deployer alongside Explorer & Search. |
| `Install-To-AntigravityIDE.ps1` | PowerShell | Builds `mcp-server`, bundles `vscode-extension`, and registers it in `%USERPROFILE%\.antigravity-ide\extensions`. |

