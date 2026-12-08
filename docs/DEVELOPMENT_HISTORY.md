# DEVELOPMENT_HISTORY.md

## Chronological Development & Architectural Decision Log

### 2026-11-14: Initial Shell & Batch Automation
- Created initial PowerShell scripts (`Build-And-Deploy.ps1`, `Connect-WirelessDevice.ps1`, `Deploy-APK.ps1`, `OneClick-USB-To-Wireless.ps1`).
- Added double-click batch wrappers for rapid manual desktop execution.
- Added support for 1-click USB-to-wireless conversion by fetching IP from `ip addr show wlan0`.

### 2026-11-17: Unity Package Manager (UPM) Transition
- Structured repository as a valid UPM package with `package.json` (`com.bhavesh.wirelessdeployer`).
- Added `UniversalWirelessDeployment.Editor.asmdef` for isolated compilation.
- Renamed platform-tools folder to `PlatformTools~` with trailing tilde so Unity Asset Importer ignores native DLLs and EXEs, preventing duplicate symbol collisions.
- Created `Install-To-UnityProject.ps1` to link package into `Packages/manifest.json`.

### 2026-11-18: Unity Editor Window GUI & Batchmode CLI Method
- Implemented `UniversalWirelessAndroidDeployer.cs` Editor Window with tabbed UI for device management, wireless pairing, and one-click build & deploy.
- Added static `BuildAndroidFromCommandLine` entry point parsing `-customBuildPath`, `-developmentBuild`, `-allowDebugging`, and `-buildAppBundle`.

### 2026-11-27 (v1.2.0): Multi-Stack Android Build Support & Folder Path Guardrails
- Added `AndroidProjectService` (`mcp-server/src/services/android-project-service.ts`) and shared `path-helpers.ts` to inspect and build Android Studio Gradle (Kotlin/Groovy DSL), Capacitor, and Flutter projects alongside Unity projects.
- Added `list_android_projects`, `list_projects`, `inspect_project`, and `build_android_app` MCP tools and grouped project selection in the Antigravity UI.
- Fixed folder-path handling (`adb.exe: filename doesn't end .apk or .apex`) across `DeployService`, `UnityService`, `Deploy-APK.ps1`, `Build-And-Deploy.ps1`, and `UniversalWirelessAndroidDeployer.cs`, plus `aapt` package ID extraction for standalone APK installs.

### 2026-11-23: MCP Server Transformation Initiative
- User requested converting the entire project into a Model Context Protocol (MCP) server usable across any project and AI client.
- Mode 1 Understanding documentation generated.
- Architectural design established for dual-purpose repository: Standalone MCP Server + Unity UPM Package.

