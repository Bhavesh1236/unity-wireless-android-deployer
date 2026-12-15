---
name: unity-wireless-deployer
description: Universal Wireless Android Deployment & Headless Build System for Unity games, Android Studio (Gradle), Capacitor, and Flutter apps. 1-click USB-to-wireless switching, ADB pairing, headless building, APK deployment, and logcat analysis.
---

# Universal Wireless Android Deployer

The **Universal Wireless Android Deployer** plugin brings the full deployer window (`aux_pane` side panel and `global` full-page window) natively inside Antigravity alongside headless builds for **Unity**, **Android Studio (Gradle / Kotlin / Compose)**, **Capacitor**, and **Flutter** projects, wireless ADB pairing, APK deployment, and runtime diagnostics.

---

## 🪟 Opening the Unity-Style Window in Antigravity

- **Antigravity IDE Left Activity Bar:** Click the **Wireless Android Deployer** icon next to Explorer & Search (installed via `Install-To-AntigravityIDE.ps1` on Windows or `install.sh` on macOS/Linux).
- **In Chat:** Call `open_wireless_deployer` (optionally passing `projectPath`) to open the interactive Unity-style window in Antigravity's **Side Pane (`aux_pane`)**.
- **From Side Pane `+`:** Click **`+`** at the top of the side pane → **Wireless Android Deployer**.
- **Full-Page Window:** Click **Plugins** in the left sidebar → **Wireless Android Deployer** (`global` entrypoint).

> **Cross-Platform & Fresh Build Behavior:** Works on both **Windows** and **macOS** (auto-detecting SDK, ADB, JDK, Unity Hub, and Flutter paths). For **Capacitor** projects, `build_android_app` and `build_and_deploy` automatically run `npm run build` and `cap sync android` before Gradle so every build packages the latest web assets, and `deploy_apk` runs `am force-stop` before launching.

---

## 🛠️ When to Use This Skill

Activate this skill when:
1. You want to open the interactive Unity-style Android Deployer window inside Antigravity (`open_wireless_deployer`).
2. You need to inspect a Unity project's configuration (product name, Android package identifier, Unity version, build scenes, or lockfile status).
3. You need to inspect environment paths (`get_environment_info`) for Android SDK, ADB, or installed Unity versions.
4. You need to connect an Android phone wirelessly over Wi-Fi without manual IP/port configuration (`usb_to_wireless`) or pair an Android 11+ device via 6-digit pairing code (`pair_device`).
5. You need to build a Unity project into an Android APK or AAB headless without opening the Unity Editor GUI.
6. You need to wirelessly install and launch a game on a connected Android phone.
7. You need to capture device logs (`adb logcat`) or take a device screenshot.

---

## 📋 Available MCP Tools & Typical Workflows

### 1. Open Native Antigravity Window & Inspect Environment

```typescript
// Open Unity-style deployer window in Antigravity Side Pane
call_tool("open_wireless_deployer", {
  projectPath: "D:/UnityProject/MyGame"
});

// Check SDK / ADB / Unity Editor paths
call_tool("get_environment_info", {});
```

### 2. Wireless Device Connection

```typescript
// 1. Check currently connected devices
call_tool("list_devices", {});

// 2. 1-Click USB to Wireless Switch (Plug phone in via USB for 3 sec, then unplug)
call_tool("usb_to_wireless", { timeoutSeconds: 15 });

// 3. Or pair via Android 11+ QR Code (zero typing)
const qr = call_tool("start_qr_pairing", {});
// Poll until connected: call_tool("poll_qr_pairing", { sessionId: qr.sessionId });

// 4. Or pair via Android 11+ Wi-Fi Pairing Code
call_tool("pair_device", {
  ip: "192.168.1.50",
  port: 37482,
  pairingCode: "829410"
});

// 4. Connect to wireless phone
call_tool("connect_device", {
  ip: "192.168.1.50",
  port: 5555
});
```

### 3. Project Inspection & Package Injection

```typescript
// Inspect any Unity, Android Gradle, Capacitor, or Flutter project path
call_tool("inspect_project", {
  projectPath: "D:/AndroidProjects/MyApp"
});

// Link deployer into a Unity project's Packages/manifest.json
call_tool("install_to_unity_project", {
  targetProjectPath: "D:/UnityProject/MyGame"
});
```

### 4. Headless Build & Wireless Deploy

```typescript
// One-shot Build & Wireless Run (works for Unity, Gradle, Capacitor, Flutter)
call_tool("build_and_deploy", {
  projectPath: "D:/AndroidProjects/MyApp/android-native",
  buildVariant: "debug",
  outputPath: "D:/Builds/MyApp"
});

// Or build APK/AAB only
call_tool("build_android_app", {
  projectPath: "D:/UnityProject/MyGame",
  development: true
});

// Or deploy an existing APK directly (or folder containing an .apk)
call_tool("deploy_apk", {
  apkPath: "D:/Builds/MyApp/MyApp.apk",
  cleanInstall: false,
  launch: true
});
```

### 5. Diagnostics & Crash Logs

```typescript
// Capture recent Unity engine logs
call_tool("capture_device_logs", {
  filter: "Unity",
  maxLines: 150
});

// Take screen capture
call_tool("take_device_screenshot", {
  destinationPath: "D:/Screenshots/game-preview.png"
});
```
