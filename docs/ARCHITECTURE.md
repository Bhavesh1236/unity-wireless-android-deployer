# ARCHITECTURE.md

## System Architecture: Universal Wireless Android Deployer

The plugin is built around a single shared TypeScript service core and a single bundled UI (`mcp-server/dist/ui/app.html`) that runs identically on **Windows, macOS, and Linux** across four host surfaces.

---

## 1. Layered Architecture

```mermaid
flowchart TD
    subgraph UI["Shared Single-File UI (mcp-server/dist/ui/app.html)"]
        IDE["Antigravity IDE Left Activity Bar (vscode-extension/extension.js)"]
        MCPApp["Antigravity Chat / Side Pane / Global (ui://wireless-deployer/app.html)"]
        Sidecar["Antigravity Sidecar Web Panel (sidecars/deployer_panel/server.mjs)"]
        Web["Standalone Browser HTTP (:48921)"]
    end

    subgraph Core["Shared Tool & Service Core (mcp-server/dist/)"]
        Runner["tool-runner.ts (Unified Tool Dispatcher)"]
        MCP["index.ts (MCP Stdio Server + Resources + Prompts)"]
        ADB["AdbService (USB, TCP/IP, mDNS QR, PIN Pairing, Logcat, Screenshot)"]
        Unity["UnityService (Unity Hub, Lockfile Guard, UPM Link, Batchmode Build)"]
        Android["AndroidProjectService (Gradle, Capacitor Web+Sync, Flutter, JDK/SDK)"]
        Deploy["DeployService (APK Resolution, Conflict Reinstall, Force-Stop + Launch)"]
    end

    IDE -->|postMessage call-tool| Runner
    MCPApp -->|MCP JSON-RPC| MCP --> Runner
    Sidecar -->|POST /api/call-tool| Runner
    Web -->|POST /api/call-tool| Runner

    Runner --> ADB
    Runner --> Unity
    Runner --> Android
    Runner --> Deploy
    Deploy --> ADB
    Deploy --> Unity
    Deploy --> Android
```

---

## 2. How Each Host Surface Connects

1. **Antigravity IDE Left Activity Bar (`vscode-extension/`):**
   - Contributes `viewsContainers.activitybar` (`unity-wireless-deployer`) and a `webview` view (`unityWirelessDeployer.panel`) alongside Explorer and Search.
   - `extension.js` dynamically imports `mcp-server/dist/services/tool-runner.js` and `mcp-server/dist/ui/app-html.js` from `pluginRoot`, injects the bundled HTML, and bridges `acquireVsCodeApi().postMessage({ type: 'call-tool', ... })` directly to `executeTool(...)`.
   - Automatically detects the open IDE workspace folder and pre-selects it if it is a valid Unity, Gradle, Capacitor, or Flutter project.
2. **Antigravity MCP App (`mcp-server/src/index.ts`):**
   - Exposes `open_wireless_deployer` with `_meta.ui.resourceUri = "ui://wireless-deployer/app.html"` and `aux_pane` + `global` entrypoints.
   - Communicates via `@modelcontextprotocol/ext-apps` over `postMessage`.
3. **Sidecar Panel (`sidecars/deployer_panel/server.mjs`):**
   - Serves `getAppHtml()` with `/preload.js` and routes `/api/call-tool` to `executeTool(...)`.
4. **Standalone Browser (`launch_ui_window`):**
   - Starts a local HTTP server on `127.0.0.1:48921` and launches the system browser (`cmd /c start` on Windows, `open` on macOS, `xdg-open` on Linux).

---

## 3. Build & Deployment Pipeline Details

### Capacitor (`projectType === 'capacitor'`)
1. Locate Capacitor root (`capacitor.config.ts|json|mjs`).
2. If `package.json` defines `scripts.build`, run `npm run build` in the Capacitor root so `webDir` (e.g., `dist/`) is freshly compiled.
3. Run `cap sync android` (`node_modules/.bin/cap` or `npx --no-install cap`) so updated web assets are copied into `android/app/src/main/assets/public/` and native plugins stay in sync.
4. Run Gradle (`gradlew :app:assembleDebug|Release` or `bundleDebug|Release`). On macOS/Linux, `gradlew` is automatically `chmod 0755` before execution.

### Unity (`projectType === 'unity'`)
1. Inspect `Temp/UnityLockfile` (`isEditorOpen`). If open, block batchmode build to prevent lock collisions.
2. Ensure UPM package is linked in `Packages/manifest.json`.
3. Spawn `Unity` (`Unity.exe` on Windows, `Unity.app/Contents/MacOS/Unity` on macOS, `Editor/Unity` on Linux) in `-batchmode -quit` executing `UniversalWirelessDeployment.UniversalWirelessAndroidDeployer.BuildAndroidFromCommandLine`.
4. Verify the output APK/AAB exists and its modification time (`mtimeMs`) is newer than before the build started.

### APK Installation & Launch (`DeployService.deployApk`)
1. Validate target `.apk` (or discover newest signed `.apk` inside a folder; reject `.aab`).
2. Extract `packageId` via `aapt` or project metadata if not supplied.
3. Run `adb install -r -d <apk>`. On `INSTALL_FAILED_UPDATE_INCOMPATIBLE` / `INSTALL_FAILED_SHARED_USER_INCOMPATIBLE`, uninstall the old signature and retry.
4. Run `adb shell am force-stop <packageId>` so any previously running instance is terminated before cold-launching via `adb shell monkey -p <packageId> -c android.intent.category.LAUNCHER 1`.

---

## 4. Cross-Platform Discovery Priority

- **ADB:** Custom Path / SDK Root → `PlatformTools~/` → Plugin Root → `UWD_PLUGIN_ROOT` → `ANDROID_HOME` / `ANDROID_SDK_ROOT` → OS default SDK (`%LOCALAPPDATA%\Android\Sdk`, `~/Library/Android/sdk`, `~/Android/Sdk`, Homebrew command-line tools) → Unity Hub `AndroidPlayer/SDK` → `PATH`.
- **JDK:** `JAVA_HOME` → OS standard JDK folders (Microsoft, Adoptium, Java, `~/.jdks`, `~/.gradle/jdks`, `/Library/Java/JavaVirtualMachines`, Homebrew OpenJDK, `/usr/lib/jvm`, Android Studio JBR) → Unity Hub `AndroidPlayer/OpenJDK`.
- **Node/npm/cap (GUI-safe):** Prepends `path.dirname(process.execPath)` (and `/opt/homebrew/bin`, `/usr/local/bin` on macOS) to subprocess `PATH` so GUI-launched hosts always find `node`, `npm`, and `cap`.
