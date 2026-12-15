# Universal Wireless Android Deployer & Build System

A cross-platform (**Windows & macOS**) Antigravity Plugin, Antigravity IDE Activity Bar extension, Model Context Protocol (MCP) server, and Unity UPM package for building and wirelessly deploying **Unity**, **Android Studio (Gradle)**, **Capacitor**, and **Flutter** apps to Android devices.

---

## 1. Cross-Platform Installation (Windows & macOS)

> **Prerequisites:** **Node.js 18+** (`node` & `npm`), plus **Android SDK / ADB** (auto-detected from Android Studio, `ANDROID_HOME`, Homebrew, or Unity Hub) and **JDK 17/21** (auto-detected from system JDKs, Android Studio JBR, Homebrew OpenJDK, or Unity's bundled OpenJDK).

### Windows (PowerShell)
```powershell
git clone <YOUR_GITHUB_REPO_URL> "$env:USERPROFILE\.gemini\config\plugins\unity-wireless-deployer"
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\unity-wireless-deployer\Install-Plugin.ps1"
```

### macOS / Linux (Terminal)
```bash
git clone <YOUR_GITHUB_REPO_URL> "${HOME}/.gemini/config/plugins/unity-wireless-deployer"
chmod +x "${HOME}/.gemini/config/plugins/unity-wireless-deployer/install.sh"
"${HOME}/.gemini/config/plugins/unity-wireless-deployer/install.sh"
```

After running the installer:
1. **Reload Antigravity IDE** (`Ctrl+Shift+P` on Windows / `Cmd+Shift+P` on macOS → **Developer: Reload Window**) to see the **Wireless Android Deployer** icon on the left **Activity Bar** next to **Explorer** and **Search**.
2. In **Antigravity Chat / App**, ensure the `unity-wireless-deployer` plugin is enabled in **Plugins / Customizations**.

---

## 2. How to Open the Deployer UI

All surfaces share the exact same single-file HTML/TS bundle (`mcp-server/dist/ui/app.html`) and talk to the same backend (`mcp-server/dist/services/tool-runner.js`):

1. **Antigravity IDE Left Activity Bar:** Click the **Wireless Android Deployer** phone-and-signal icon in the left sidebar (next to Explorer & Search). Installed by `Install-To-AntigravityIDE.ps1` / `install.sh` into `~/.antigravity-ide/extensions/`.
2. **Antigravity Chat:** Ask *"Open the wireless deployer window"* — invokes `open_wireless_deployer` in the **Side Pane** (`aux_pane`).
3. **Antigravity Side Pane `+` / Plugins Sidebar:** Click **`+`** in the Side Pane → **Wireless Android Deployer**, or **Plugins** → **Wireless Android Deployer** (`global` full-page view).
4. **Standalone Browser:** Ask Antigravity to run `launch_ui_window` (opens `http://localhost:48921`).
5. **Unity Editor Window (UPM):** Link via **Link UPM** or `Packages/manifest.json`, then open **Tools → Universal Wireless Android Deployer**.

---

## 3. How It Works Internally

### A. Cross-Platform Tool & SDK Discovery
The backend automatically resolves platform-specific paths without hardcoding Windows-only locations:

| Tool / Path | Windows Discovery | macOS Discovery |
| :--- | :--- | :--- |
| **ADB & Android SDK** | `PlatformTools~`, `ANDROID_HOME`, `%LOCALAPPDATA%\Android\Sdk`, Unity Hub `Editor\Data\PlaybackEngines\AndroidPlayer\SDK`, `PATH` | `PlatformTools~`, `ANDROID_HOME`, `~/Library/Android/sdk`, `/opt/homebrew/share/android-commandlinetools`, Unity Hub `PlaybackEngines/AndroidPlayer/SDK`, `/opt/homebrew/bin`, `PATH` |
| **JDK (`JAVA_HOME`)** | `JAVA_HOME`, Microsoft / Adoptium / Oracle JDKs, `~/.jdks`, `~/.gradle/jdks`, Android Studio `jbr`, Unity Hub `OpenJDK` | `JAVA_HOME`, Android Studio `jbr/Contents/Home`, `/Library/Java/JavaVirtualMachines`, Homebrew `openjdk@21`/`17`, `~/.jdks`, Unity Hub `OpenJDK` |
| **Unity Editor & Hub** | `%APPDATA%\UnityHub\projects-v1.json`, `C:\Program Files\Unity\Hub\Editor\<ver>\Editor\Unity.exe` | `~/Library/Application Support/UnityHub/projects-v1.json`, `/Applications/Unity/Hub/Editor/<ver>/Unity.app/Contents/MacOS/Unity` |
| **Flutter CLI** | `PATH`, `FLUTTER_ROOT`, `D:\android\Flutter`, `C:\src\flutter`, `C:\flutter` | `PATH`, `FLUTTER_ROOT`, `/opt/homebrew/bin`, `~/development/flutter`, `~/flutter`, `~/fvm/default` |
| **Projects Scan** | `ANDROID_PROJECTS_DIR`, `D:\android`, `D:\AndroidProjects`, `~/AndroidStudioProjects`, `~/Projects`, `~/Documents/Projects`, `~/Documents/GitHub`, Unity Hub | `ANDROID_PROJECTS_DIR`, `~/AndroidStudioProjects`, `~/Projects`, `~/Developer`, `~/Documents/Projects`, `~/Documents/GitHub`, Unity Hub |

### B. Build & Deploy Pipeline (`build_and_deploy` / Build & Run)
Every time you trigger **Build** or **Build & Run**, the plugin determines the project type (`inspect_project`) and executes the full build chain from source to running app:

1. **Capacitor Projects (`capacitor.config.ts` / `.json`):**
   - Runs `npm run build` inside the Capacitor root (when `package.json` defines `scripts.build`) to compile the latest web bundle (e.g., `dist/`).
   - Runs `cap sync android` (`node_modules/.bin/cap` or `npx --no-install cap`) to copy updated web assets into `android/app/src/main/assets/public/` and update native plugins.
   - Runs Gradle (`gradlew :app:assembleDebug` / `assembleRelease` / `bundle...`, automatically marking `gradlew` executable on macOS/Linux).
2. **Native Android Studio (Gradle):**
   - Runs `gradlew :<appModule>:assembleDebug|Release` (or `bundleDebug|Release` for AAB) and picks the signed artifact from the matching variant directory.
3. **Flutter Projects (`pubspec.yaml` + `android/`):**
   - Runs `flutter build apk --debug|--release` (or `appbundle`).
4. **Unity Projects (`Assets/` + `ProjectSettings/`):**
   - Checks `Temp/UnityLockfile` first so it never corrupts an open Unity Editor session.
   - Runs `Unity -batchmode -quit -executeMethod UniversalWirelessDeployment.UniversalWirelessAndroidDeployer.BuildAndroidFromCommandLine` and verifies the output APK/AAB timestamp advanced.
5. **Wireless Install & Cold Launch (`deploy_apk`):**
   - Runs `adb install -r -d <apk>` (automatically uninstalling and retrying on `INSTALL_FAILED_UPDATE_INCOMPATIBLE` signature conflicts).
   - Runs `adb shell am force-stop <packageId>` before launching via `monkey` so the phone always cold-starts the newly installed build instead of resuming an old background task.

### C. Wireless ADB Modes
- **1-Click USB-to-Wireless (`usb_to_wireless`):** Detects USB phone → reads Wi-Fi IP (`ip addr show wlan0` / `ip route`) → enables `adb tcpip 5555` → runs `adb connect <ip>:5555`.
- **QR Code Pairing (`start_qr_pairing` + `poll_qr_pairing`):** Generates a `WIFI:T:ADB;...` QR code and polls `adb mdns services` for `_adb-tls-pairing._tcp` and `_adb-tls-connect._tcp`.
- **6-Digit PIN Pairing (`pair_device` + `connect_device`):** Pairs with Android 11+ Wireless Debugging IP/Port/PIN without a USB cable.

### D. Architecture Across Host Surfaces
```
┌─────────────────────────────────────────────────────────────────────────┐
│  Shared UI (mcp-server/ui-src -> mcp-server/dist/ui/app.html)           │
├──────────────────┬───────────────────┬──────────────────┬───────────────┤
│ Antigravity IDE  │ Antigravity Chat  │ Sidecar Panel    │ Browser       │
│ Left ActivityBar │ MCP App (ui://)   │ (server.mjs)     │ (HTTP :48921) │
│ acquireVsCodeApi │ ext-apps postMsg  │ /api/call-tool   │ /api/call-tool│
└────────┬─────────┴─────────┬─────────┴────────┬─────────┴───────┬───────┘
         │                   │                  │                 │
         ▼                   ▼                  ▼                 ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  tool-runner.ts -> AdbService / UnityService / AndroidProjectService /  │
│                    DeployService                                        │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Installing into Unity (UPM Package)

In your Unity project's `Packages/manifest.json`:
```json
"com.universal.wireless-android-deployer": "file:/path/to/unity-wireless-deployer"
```
Or click **Link UPM** inside the Deployer window. In Unity, open **Tools → Universal Wireless Android Deployer**.
