# ARCHITECTURE.md

## System Architecture: Universal Wireless Android Deployer & MCP Server

The system operates across three primary layers:
1. **Project & Build Engine Layer** (Unity C# Editor Scripts / Headless Batchmode, Android Studio Gradle Wrapper, Capacitor, and Flutter CLI)
2. **Android Hardware & ADB Bridge Layer** (USB/TCP/IP ADB Protocol, `aapt` Metadata Extraction, Intent Dispatch, Logcat)
3. **Model Context Protocol (MCP) Server Layer** (Node.js/TypeScript JSON-RPC stdio server & embedded `@modelcontextprotocol/ext-apps` UI)

---

## Architectural Block Diagram

```mermaid
graph TD
    subgraph AI Assistant Clients
        ClientAntigravity["Antigravity / Gemini CLI"]
        ClientClaude["Claude Desktop"]
        ClientCursor["Cursor / Windsurf"]
    end

    subgraph MCP Server Gateway [Node.js / TypeScript Stdio Server]
        MCPServer["MCP Protocol Engine (@modelcontextprotocol/sdk)"]
        ToolRouter["Tool Dispatcher & Schema Validator (Zod)"]
        ResourceProvider["Live Resources (Connected Devices, Hub Projects)"]
    end

    subgraph Core Automation Services
        ProjectService["Unity & Android Project Analyzers (UnityService + AndroidProjectService)"]
        ADBService["ADB Discovery, aapt Inspector, Wi-Fi Pairing & Connect Engine"]
        DeployService["APK Resolver, Folder/Extension Guard, Installer & Intent Launcher"]
        LogcatService["Logcat Crash Analyzer & Screen Capture"]
    end

    subgraph Host Infrastructure & Runtimes
        UnityHub["Unity Hub & Unity.exe Installations"]
        GradleFlutter["Gradle Wrapper (JDK) & Flutter CLI"]
        TargetProject["Target Unity (Assets/) or Android/Flutter Project"]
        BundledADB["PlatformTools~/adb.exe or System Android SDK"]
    end

    subgraph Android Hardware Layer
        AndroidUSB["Android Device (USB Mode)"]
        AndroidWifi["Android Device (Wi-Fi TCP/IP Mode - Port 5555/Pairing Port)"]
    end

    ClientAntigravity -->|Stdio JSON-RPC| MCPServer
    ClientClaude -->|Stdio JSON-RPC| MCPServer
    ClientCursor -->|Stdio JSON-RPC| MCPServer

    MCPServer --> ToolRouter
    MCPServer --> ResourceProvider

    ToolRouter --> ProjectService
    ToolRouter --> ADBService
    ToolRouter --> DeployService
    ToolRouter --> LogcatService

    ProjectService -->|Batchmode CLI & manifest.json| TargetProject
    ProjectService -->|Spawns| UnityHub
    ADBService -->|Executes| BundledADB
    DeployService -->|adb install & shell monkey| BundledADB
    LogcatService -->|adb logcat & exec-out screencap| BundledADB

    BundledADB -.->|USB Protocol| AndroidUSB
    BundledADB -.->|TCP/IP Wi-Fi Protocol| AndroidWifi
```

---

## Architectural Patterns Applied

1. **Adapter / Façade Pattern:**
   The MCP server acts as an abstracted façade over Unity Editor CLI commands and Android ADB low-level shell commands, shielding AI clients from subprocess spawning, regex parsing, and environment discrepancies.

2. **Self-Contained Dependency Isolation:**
   By bundling `PlatformTools~/adb.exe` and maintaining an ADB Discovery priority chain (Custom Path -> Bundled -> Script Local -> `ANDROID_HOME` -> `LOCALAPPDATA` -> Unity Editor Internal SDK -> System `PATH`), the system guarantees out-of-the-box operation on any machine.

3. **Non-Destructive Package Injection:**
   Integration into external Unity projects is accomplished via standard Unity Package Manager (UPM) local file references (`file:/path/to/unity-wireless-android-deployer`) in `Packages/manifest.json`. It does not overwrite user source assets and cleanly uninstalls whenever required.

4. **Safety & Concurrency Checks:**
   Before invoking Unity headless batchmode builds, the system inspects `Temp/UnityLockfile` to prevent corrupting active Editor sessions or failing due to file lock collisions.

