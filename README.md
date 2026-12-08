# Universal Wireless Android Deployer & Unity Build System (Antigravity Plugin)

A complete, built-in **Antigravity Window Plugin (MCP App)** and **Unity Package Manager (UPM) Package**:
1. **Antigravity Native Window (`aux_pane` Side Panel & `global` Full-Page View):** Implements the exact 5-section Unity EditorWindow (`UniversalWirelessAndroidDeployer.cs`) directly inside Antigravity using `@modelcontextprotocol/ext-apps` — no external browser tab required!
2. **Model Context Protocol (MCP) Server (`uwd`):** Exposes all deployment, device, Unity inspection, build, logcat, and environment tools cleanly within Antigravity's tool-name limits.
3. **Unity Package Manager (UPM) Package:** Can also be linked directly into any Unity project for an in-Editor GUI (`Tools → Universal Wireless Android Deployer`).

---

## 🪟 1. Opening the Window in Antigravity

### Method 1: Ask Antigravity in Chat
Simply ask in any workspace:
> *"Open the wireless deployer window"*

Antigravity invokes `open_wireless_deployer` and opens the Unity-style interactive window directly in your **Side Pane** (`aux_pane`).

### Method 2: Antigravity IDE Left Activity Bar (Next to Explorer & Search)
Run `Install-To-AntigravityIDE.ps1` once, then reload Antigravity IDE (`Ctrl+Shift+P` → **Developer: Reload Window**). A **Wireless Android Deployer** icon appears directly on the left Activity Bar alongside **Explorer** and **Search**.

### Method 3: Side Pane `+` Menu or Plugins Sidebar (Antigravity App)
- **Side Pane:** Click **`+`** at the top of Antigravity's Side Pane → **Wireless Android Deployer**.
- **Full-Page Window:** Click **Plugins** in Antigravity's left sidebar → **Wireless Android Deployer**.

---

## 📱 2. Unity-Parity Window Sections

1. **Header & Universal Project Switcher:** Unity Hub dropdown, custom project path, `Inspect`, `Link UPM`, build scenes count, `Editor Closed / Open (Locked)` indicator, and `UPM: Linked` status.
2. **1. Environment & Platform Tools:** SDK Root override + `Apply`, ADB Path + `Redetect`, and detected Unity Hub `Unity.exe` installations.
3. **2. Connected Android Devices:** Device list (USB, TCP/IP Wi-Fi, and Android 11+ mDNS wireless), OS/API/Battery telemetry, `Disconnect Device`, and `Reconnect`.
4. **3. Wireless Debugging Connection:**
   - **Method 1:** 1-Click `⚡ Convert Connected USB Phone to Wireless (Port 5555)`
   - **Method 2:** 6-Digit PIN Pairing (`Device IP`, `Pairing Port`, `6-digit Code`)
   - **Direct Connect:** `Device IP` + `Connect Port` (`5555`)
5. **4. Build & Deployment Operations:** `Build Output`, `Development Build`, `Script Debugging`, `App Bundle (AAB)`, `Auto-Install`, `Auto-Launch`, `Clean Reinstall`, `🔨 Build APK/AAB`, `🚀 Build & Run (Wireless)`, `📦 Install Existing APK`, `🔄 Update Existing APK (-r -d)`, `▶ Launch App`, `⏹ Force Stop`, `🗑 Uninstall`, and `📸 Screenshot` with inline preview.
6. **5. Activity Log & Device Logcat Console:** Segmented tabs for `Activity Log` and `Device Logcat` (`[Unity]`, `[Crash]`, `[Exception]`, `[All]` filters).

---

## 📦 3. Installing into Unity (UPM Package)

In your Unity project's `Packages/manifest.json`:
```json
"com.universal.wireless-android-deployer": "file:/path/to/unity-wireless-android-deployer"
```
Or click **Link UPM** inside the Antigravity window, or run `Install-To-UnityProject.bat`. In Unity, it appears under **Tools → Universal Wireless Android Deployer**.
