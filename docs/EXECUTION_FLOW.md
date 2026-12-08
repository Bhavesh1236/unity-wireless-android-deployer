# EXECUTION_FLOW.md

## Control and Execution Flows

This document details the exact execution pathways for device connection, 1-click USB-to-wireless conversion, Unity batchmode building, and APK deployment.

---

## 1. One-Click USB-to-Wireless Conversion Flow

```mermaid
sequenceDiagram
    autonumber
    actor User as Developer / AI Agent
    participant Script as USB-To-Wireless Engine
    participant ADB as adb.exe (PlatformTools~)
    participant Phone as Android Device

    User->>Script: Run OneClick-USB-To-Wireless
    Script->>ADB: adb devices -l
    ADB-->>Script: Returns connected devices list

    alt No USB device detected
        Script-->>User: Prompt to connect phone via USB (30s timeout loop)
    end

    Phone-->>ADB: USB connection detected
    Script->>ADB: adb -s <serial> getprop ro.product.model
    ADB-->>Script: Device model (e.g. Pixel 8)

    Script->>ADB: adb -s <serial> shell ip -f inet addr show wlan0
    ADB-->>Script: Extracts Wi-Fi IP (e.g. 192.168.1.45)

    Script->>ADB: adb -s <serial> tcpip 5555
    ADB->>Phone: Rebind ADB daemon to TCP/IP port 5555
    Phone-->>ADB: Restarting in TCP mode

    Script->>ADB: adb connect 192.168.1.45:5555
    ADB-->>Script: connected to 192.168.1.45:5555
    Script-->>User: Success! You can now unplug USB cable. Phone is wireless.
```

---

## 2. Complete Build & Wireless Deploy Pipeline

```mermaid
sequenceDiagram
    autonumber
    actor Client as AI Agent / MCP Client
    participant Server as MCP Server / Build Pipeline
    participant LockCheck as Unity Lockfile Checker
    participant Unity as Unity.exe (-batchmode)
    participant ADB as adb.exe
    participant Phone as Android Device (Wi-Fi)

    Client->>Server: Invoke build_and_deploy(projectPath, deviceId)
    Server->>LockCheck: Check <projectPath>/Temp/UnityLockfile
    
    alt Unity Editor is open
        LockCheck-->>Server: Lockfile exists!
        Server-->>Client: Report warning: Editor is open (can deploy existing APK or wait)
    else Editor is closed
        Server->>Unity: Start-Process Unity.exe -batchmode -quit -executeMethod UniversalWirelessAndroidDeployer.BuildAndroidFromCommandLine -customBuildPath <outPath>
        Unity-->>Server: Build completed with exit code 0
    end

    Server->>ADB: aapt dump badging <outPath> / Read ProjectSettings
    ADB-->>Server: Returns Package ID (e.g. com.studio.game)

    Server->>ADB: adb -s <deviceId> install -r -d <outPath>
    ADB->>Phone: Push & install APK
    Phone-->>ADB: Success

    alt Signature Incompatible
        Server->>ADB: adb -s <deviceId> uninstall <packageId>
        Server->>ADB: adb -s <deviceId> install <outPath>
    end

    Server->>ADB: adb -s <deviceId> shell monkey -p <packageId> -c android.intent.category.LAUNCHER 1
    ADB->>Phone: Launch main game activity
    Phone-->>Server: Events injected: 1
    Server-->>Client: Build & Deploy Success! Game is running on phone.
```

---

## 3. Package Integration Flow (Any Unity Project)

```mermaid
sequenceDiagram
    autonumber
    actor User as Developer / AI Agent
    participant Installer as install_to_unity_project
    participant TargetProj as Target Unity Project (manifest.json)
    participant UnityEditor as Unity Editor Package Manager

    User->>Installer: targetProjectPath: "D:/UnityProjects/MyGame"
    Installer->>Installer: Check TargetProj/Assets existence
    Installer->>TargetProj: Read Packages/manifest.json
    Installer->>TargetProj: Check & remove legacy Assets/Editor/UniversalWirelessAndroidDeployer.cs
    Installer->>TargetProj: Add "com.universal.wireless-android-deployer": "file:/path/to/unity-wireless-android-deployer"
    TargetProj-->>Installer: File updated (UTF-8)
    UnityEditor->>TargetProj: Detects manifest change, resolves UPM package
    UnityEditor-->>User: Menu item available: Tools -> Universal Wireless Android Deployer
```

