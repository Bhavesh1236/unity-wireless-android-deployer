# CHANGELOG.md

All notable changes to the Universal Wireless Android Deployer & MCP Server are documented in this file.

## [1.2.0] - 2026-11-27

### Added
- **Antigravity IDE Left Activity Bar Extension (`vscode-extension/` + `Install-To-AntigravityIDE.ps1`):**
  - Added a dedicated Antigravity IDE / VS Code sidebar extension (`bhavesh.wireless-android-deployer`) contributing a top-level Activity Bar icon right alongside **Explorer** and **Search**, plus `uwd.refresh`, `uwd.openFullTab`, and `uwd.openPanel` commands.
  - Added VS Code Webview transport (`acquireVsCodeApi`) and `--vscode-*` theme token integration to `mcp-server/ui-src/main.ts` and `styles.css` with responsive single-column sidebar styling (`<= 350px`).
- **Multi-Stack Android Build Support (`AndroidProjectService`):**
  - Added project discovery (`list_android_projects`, `list_projects`), inspection (`inspect_project`), and headless builds (`build_android_app`, `build_and_deploy`) for **Android Studio / Gradle** (Kotlin DSL & Groovy), **Capacitor**, and **Flutter** projects alongside Unity projects.
  - Added automatic multi-target detection (e.g. `android-native` vs `android` Capacitor wrapper inside `D:\android\LocalShare`) with a target selector in the Antigravity UI.
  - Added `Release Build (Gradle)` toggle (defaulting to Debug so unsigned release configs don't block local testing) plus JDK, Flutter, and `aapt` environment detection.
- **Standalone APK Metadata Inspection:** Added `AdbService.extractPackageIdFromApk()` using SDK `aapt`/`aapt2` so standalone `.apk` deployments auto-detect package IDs for launch.

### Fixed
- **Folder Output & Directory Path Handling (`adb.exe: filename doesn't end .apk or .apex`):**
  - `DeployService.deployApk`, `Deploy-APK.ps1`, and `UniversalWirelessAndroidDeployer.InstallApk` now detect folder paths passed as `apkPath`, search for the newest signed `.apk` inside, or fail with a clear actionable message instead of invoking `adb install` on a directory.
  - `resolveBuildOutputPath` in `mcp-server/src/utils/path-helpers.ts`, `Build-And-Deploy.ps1`, and `UniversalWirelessAndroidDeployer.BuildProject` automatically turn folder `Build Output` paths (such as `D:\Build\Local Share`) into `<folder>\<ProductName>.apk` (or `.aab`) and copy Gradle/Flutter build artifacts there.
  - Fixed `ui-src/main.ts` so `App Bundle (AAB)` builds do not erroneously trigger `build_and_deploy` over ADB, and custom `Build Output` edits are preserved after a build completes.

## [1.1.0] - 2026-11-27

### Added
- **Unity-Style Native Antigravity Window (`ui://wireless-deployer/app.html`):**
  - Built with official `@modelcontextprotocol/ext-apps` SDK and bundled into a single self-contained HTML file (CSP-clean, zero external CDN scripts).
  - Supports Antigravity **Side Pane (`aux_pane`)**, **Full-Page View (`global` from Left Sidebar Plugins)**, **Sidecar (`sidecar_sdk`)**, and **Standalone HTTP** fallback.
  - Full 1:1 parity with `Editor/UniversalWirelessAndroidDeployer.cs`, including **1. Environment & Platform Tools** (`SDK Root`, `ADB Path`, `Redetect`, `Unity.exe`), **2. Connected Android Devices**, **3. Wireless Debugging Connection** (1-Click USB-to-Wireless, 6-Digit Code Pairing, Direct Connect), **4. Build & Deployment Operations** (with `Update Existing APK (-r -d)` and live inline screenshot preview), and **5. Activity Log & Device Logcat Console**.
  - Automatic Light/Dark host theme sync via `applyDocumentTheme` & `applyHostStyleVariables`, plus in-window Unity modal dialogs (replacing browser `alert`/`confirm`).
- **New MCP Tools:** `get_window_state`, `get_environment_info`, `set_adb_path`.

### Fixed
- Shortened `mcp_config.json` server key to `"uwd"` so all 22 qualified tool names stay well under Antigravity's 64-character limit (eliminating disabled tools).
- Added Android 11+ mDNS wireless debugging detection (`_adb-tls-connect` / `._tcp`) in `AdbService`.
- Shared tool dispatch logic via `mcp-server/src/services/tool-runner.ts` across MCP server, sidecar server, and standalone server.
- Updated `Install-To-AntigravityPlugin.ps1` to always rebuild `mcp-server` and mirror `sidecars/`.

## [1.0.0] - 2026-11-17

### Added
- Standard Unity Package Manager (UPM) support with `package.json` and Assembly Definition (`UniversalWirelessDeployment.Editor.asmdef`).
- Dynamic package path resolution via `UnityEditor.PackageManager.PackageInfo` for bundled Android SDK Platform-Tools.
- Relocated platform tools binaries to `PlatformTools~` to prevent Unity Asset Importer DLL collisions.
- 1-Click USB-to-wireless switching with automatic IP discovery.
- Android 11+ Wi-Fi 6-digit code pairing and connection UI.
- Direct wireless APK build, install, update, and launch workflow.
- Updated 1-Click installer script to automatically register package into `Packages/manifest.json`.
