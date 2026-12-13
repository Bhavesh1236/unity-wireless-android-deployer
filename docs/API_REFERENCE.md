# API_REFERENCE.md

## API & Tooling Reference

This reference covers the CLI/PowerShell parameters, the Unity C# Editor API, and the Model Context Protocol (MCP) tool contracts.

---

## 1. PowerShell Script Interface

### `Build-And-Deploy.ps1`
- `-ProjectPath <string>`: Full path to target Unity project.
- `-OutputPath <string>`: Optional custom path for the generated `.apk` or `.aab`.
- `-UnityExe <string>`: Path to specific `Unity.exe`. Auto-detected if omitted.
- `-DeviceId <string>`: Target Android device serial (USB or IP:Port). Auto-selected if single device.
- `-PackageId <string>`: Target Android package name (e.g. `com.company.game`). Auto-detected if omitted.
- `-Development`: Switch for development build with profiling support.
- `-AllowDebugging`: Switch for script debugging enabled.
- `-BuildAppBundle`: Switch to build Android App Bundle (`.aab`) instead of `.apk`.
- `-DeployOnly`: Skips Unity build and deploys existing latest APK.

### `Connect-WirelessDevice.ps1`
- `-DeviceIp <string>`: Device IP address.
- `-Port <int>`: Port (5555 or Wi-Fi pairing port).
- `-Pair`: Switch to initiate Android 11+ pairing sequence.
- `-Connect`: Switch to initiate standard `adb connect <ip>:<port>`.
- `-Disconnect`: Switch to disconnect specified or all wireless devices.
- `-ListOnly`: Prints connected devices and exits.
- `-AdbPath <string>`: Custom path to `adb.exe`.

### `Deploy-APK.ps1`
- `-ApkPath <string>`: Full path to `.apk` to install.
- `-PackageId <string>`: Android package ID for auto-launching.
- `-DeviceId <string>`: Target device serial.
- `-CleanInstall`: Uninstalls previous version before installing.
- `-NoLaunch`: Skips launching the application after installation.

### `OneClick-USB-To-Wireless.ps1`
- Automatically switches any USB-connected Android phone to Wi-Fi mode without manual argument input.

### `Install-To-UnityProject.ps1`
- `-TargetProjectPath <string>`: Path of target Unity project to register `package.json` into.

---

## 2. Unity C# Editor Methods

- `UniversalWirelessDeployment.UniversalWirelessAndroidDeployer.ShowWindow()`: Opens the Editor Window.
- `UniversalWirelessDeployment.UniversalWirelessAndroidDeployer.BuildAndroidFromCommandLine()`: Static entry point for Unity batchmode builds. Accepts `-customBuildPath`, `-developmentBuild`, `-allowDebugging`, and `-buildAppBundle`.
- `UniversalWirelessDeployment.UniversalWirelessAndroidDeployer.GetCurrentPackageId()`: Extracts active Android package identifier from `PlayerSettings`.
- `UniversalWirelessDeployment.UniversalWirelessAndroidDeployer.GetCurrentProductName()`: Extracts `PlayerSettings.productName`.

---

## 3. MCP Server Tool Specifications (`uwd`)

| MCP Tool Name | Visibility | Parameters | Description |
|---|---|---|---|
| `open_wireless_deployer` | `model`, `app` | `{ projectPath?: string }` | Opens the Unity-style window in Antigravity (`aux_pane` / `global` via `ui://wireless-deployer/app.html`). |
| `get_window_state` | `app` | `{ projectPath?: string }` | Returns full initial window payload (environment, devices, Hub projects, active project). |
| `get_environment_info` | `model`, `app` | `{ unityVersion?: string, redetect?: boolean }` | Returns SDK root, ADB path/validity, JDK (`javaHome`), Flutter CLI, `aapt`, and detected Unity Hub installations. |
| `set_adb_path` | `app` | `{ sdkRoot?: string, adbPath?: string, redetect?: boolean }` | Sets custom SDK/ADB path or resets automatic detection. |
| `list_devices` | `model`, `app` | `{}` | Lists connected Android devices (USB, TCP/IP Wi-Fi, mDNS wireless) with model, OS, and battery. |
| `usb_to_wireless` | `model`, `app` | `{ timeoutSeconds?: number }` | 1-Click switch connected USB phone to Wi-Fi mode (port 5555) and connect. |
| `pair_device` | `model`, `app` | `{ ip: string, port: number, pairingCode: string }` | Pair Android 11+ device using Wi-Fi pairing code. |
| `start_qr_pairing` | `model`, `app` | `{}` | Generates an Android 11+ Wireless Debugging QR code (`WIFI:T:ADB;...`) for zero-typing Wi-Fi pairing. |
| `poll_qr_pairing` | `model`, `app` | `{ sessionId: string }` | Polls ADB mDNS services for a scanned QR pairing session and automatically pairs + connects. |
| `connect_device` | `model`, `app` | `{ ip: string, port?: number }` | Connect to device over Wi-Fi via IP and port (default 5555). |
| `disconnect_device` | `model`, `app` | `{ target?: string }` | Disconnect specific IP:Port or all wireless devices. |
| `get_unity_project_info` | `model`, `app` | `{ projectPath: string }` | Analyzes Unity or Android/Flutter project: product name, package ID, build system, lock status, APK status. |
| `inspect_project` | `model`, `app` | `{ projectPath: string }` | Universal project inspector for Unity, Android Studio (Gradle), Capacitor, and Flutter projects. |
| `list_unity_projects` | `model`, `app` | `{}` | Lists all Unity projects registered in Unity Hub. |
| `list_android_projects` | `model`, `app` | `{}` | Lists Android Gradle, Capacitor, and Flutter projects discovered in local Android workspaces. |
| `list_projects` | `model`, `app` | `{}` | Lists all discovered Unity Hub and Android/Flutter projects. |
| `install_to_unity_project` | `model`, `app` | `{ targetProjectPath: string }` | Injects the Deployer UPM package into target Unity project's `Packages/manifest.json`. |
| `build_unity_android` | `model`, `app` | `{ projectPath: string, outputPath?: string, development?: boolean, allowDebugging?: boolean, buildAppBundle?: boolean, buildVariant?: 'debug' \| 'release', unityExe?: string }` | Builds a Unity or Android/Flutter project to APK or AAB. |
| `build_android_app` | `model`, `app` | `{ projectPath: string, outputPath?: string, buildVariant?: 'debug' \| 'release', buildAppBundle?: boolean, development?: boolean, allowDebugging?: boolean, unityExe?: string }` | Universal headless Android builder for Android Studio Gradle, Capacitor, Flutter, and Unity projects. |
| `deploy_apk` | `model`, `app` | `{ apkPath: string, packageId?: string, deviceId?: string, cleanInstall?: boolean, allowDowngrade?: boolean, launch?: boolean }` | Installs and launches an `.apk` (or resolves newest `.apk` inside a folder) on target Android device. |
| `build_and_deploy` | `model`, `app` | `{ projectPath: string, deviceId?: string, outputPath?: string, buildVariant?: 'debug' \| 'release', development?: boolean, allowDebugging?: boolean, cleanInstall?: boolean, launch?: boolean }` | Full one-shot build and wireless deployment pipeline for Unity, Gradle, Capacitor, and Flutter apps. |
| `launch_app` | `model`, `app` | `{ packageId: string, deviceId?: string }` | Launches Android app via monkey launcher intent. |
| `stop_app` | `model`, `app` | `{ packageId: string, deviceId?: string }` | Force-stops Android app on device. |
| `uninstall_app` | `model`, `app` | `{ packageId: string, deviceId?: string }` | Uninstalls Android package from device. |
| `capture_device_logs` | `model`, `app` | `{ deviceId?: string, filter?: string, maxLines?: number, clearBeforeCapture?: boolean }` | Fetches logcat output filtered for Unity or app errors. |
| `take_device_screenshot` | `model`, `app` | `{ deviceId?: string, destinationPath?: string, includeBase64?: boolean }` | Captures Android device screen and optionally returns inline PNG preview. |
| `run_adb_command` | `model`, `app` | `{ args: string[], deviceId?: string }` | Executes an ADB command directly. |
| `launch_ui_window` | `model` | `{ port?: number }` | Launches standalone web dashboard in default browser on `http://localhost:48921`. |
