# Universal Wireless Android Deployer & Unity Build MCP Server
## Complete Multi-Client Integration Guide

This guide explains how to connect and use this Model Context Protocol (MCP) server across **any project** and in **any AI assistant or development environment**.

---

## 🚀 Quick Setup Overview

The MCP server is located at:
```text
<path-to-unity-wireless-android-deployer>\mcp-server\dist\index.js
```
Executable launcher scripts:
- `<path-to-unity-wireless-android-deployer>\unity-mcp-server.cmd`
- `<path-to-unity-wireless-android-deployer>\unity-mcp-server.bat`

---

## 1. Antigravity / Gemini CLI Configuration

In your Antigravity or Gemini CLI MCP configuration file:
- **Location:** `~/.gemini/antigravity/mcp_config.json` (or your project's `.gemini/mcp.json`)

Add the following entry under `"mcpServers"`:

```json
{
  "mcpServers": {
    "unity-android-deployer": {
      "command": "node",
      "args": [
        "<path-to-unity-wireless-android-deployer>/mcp-server/dist/index.js"
      ]
    }
  }
}
```

---

## 2. Claude Desktop Integration

- **Windows Config Location:** `%APPDATA%\Claude\claude_desktop_config.json`

Add the server to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "unity-android-deployer": {
      "command": "node",
      "args": [
        "<path-to-unity-wireless-android-deployer>/mcp-server/dist/index.js"
      ]
    }
  }
}
```

Restart Claude Desktop. A hammer 🔨 icon will appear in the chat input showing all 14 tools available.

---

## 3. Cursor Integration

### Option A: Project-Level Cursor Config
Inside any project repository, create or edit `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "unity-android-deployer": {
      "command": "node",
      "args": [
        "<path-to-unity-wireless-android-deployer>/mcp-server/dist/index.js"
      ]
    }
  }
}
```

### Option B: Global Cursor Settings
1. Open **Cursor Settings** (`Ctrl + ,` or top-right gear icon).
2. Navigate to **Features → MCP**.
3. Click **Add New MCP Server**:
   - **Name:** `unity-android-deployer`
   - **Type:** `command`
   - **Command:** `node "<path-to-unity-wireless-android-deployer>/mcp-server/dist/index.js"`

---

## 4. VS Code (Cline / Roo Code / Continue)

### For Cline / Roo Code:
Open `settings.json` or access the MCP Servers tab in the Cline sidebar, and add:

```json
{
  "mcpServers": {
    "unity-android-deployer": {
      "command": "node",
      "args": [
        "<path-to-unity-wireless-android-deployer>/mcp-server/dist/index.js"
      ]
    }
  }
}
```

### For Continue:
In `~/.continue/config.json`:

```json
{
  "experimental": {
    "modelContextProtocolServers": [
      {
        "name": "unity-android-deployer",
        "command": "node",
        "args": ["<path-to-unity-wireless-android-deployer>/mcp-server/dist/index.js"]
      }
    ]
  }
}
```

---

## 5. Windsurf Integration

- **Config Location:** `~/.codeium/windsurf/mcp_config.json`

Add:

```json
{
  "mcpServers": {
    "unity-android-deployer": {
      "command": "node",
      "args": [
        "<path-to-unity-wireless-android-deployer>/mcp-server/dist/index.js"
      ]
    }
  }
}
```

---

## 🛠️ Available MCP Tools

| Tool Name | Parameters | Purpose |
|---|---|---|
| `list_devices` | `{}` | Lists all connected Android devices (USB & Wi-Fi) with model, OS version, and battery. |
| `usb_to_wireless` | `{ timeoutSeconds?: number }` | 1-Click switch connected USB phone to Wi-Fi mode (port 5555) and connect. |
| `pair_device` | `{ ip, port, pairingCode }` | Pair Android 11+ device using 6-digit Wi-Fi pairing code. |
| `connect_device` | `{ ip, port?: 5555 }` | Connect to device over Wi-Fi. |
| `disconnect_device` | `{ target?: string }` | Disconnect specific IP:Port or all wireless devices. |
| `get_unity_project_info` | `{ projectPath: string }` | Reads project name, package ID, Unity version, build scenes, and lockfile status. |
| `list_unity_projects` | `{}` | Lists all Unity projects registered in Unity Hub on this PC. |
| `install_to_unity_project` | `{ targetProjectPath: string }` | Injects the Deployer UPM package into any Unity project's `Packages/manifest.json`. |
| `build_unity_android` | `{ projectPath, outputPath?, development?, allowDebugging? }` | Headless batchmode build of Unity Android APK/AAB. |
| `deploy_apk` | `{ apkPath, deviceId?, packageId?, cleanInstall?, launch? }` | Installs APK, resolves signature mismatches, and launches app. |
| `build_and_deploy` | `{ projectPath, deviceId?, development? }` | One-shot pipeline: verify, build APK, install wirelessly, launch game. |
| `capture_device_logs` | `{ deviceId?, filter?, maxLines? }` | Captures Android logcat output (filtered for Unity, crashes, etc.). |
| `take_device_screenshot` | `{ deviceId?, destinationPath? }` | Takes Android screenshot and saves locally. |
| `run_adb_command` | `{ args: string[], deviceId? }` | Executes any safe ADB command directly. |

---

## 📡 Live MCP Resources

The MCP server exposes live resources that AI clients can read dynamically:
- `unity-deployer://devices`: Real-time list of connected Android devices in JSON format.
- `unity-deployer://unity-projects`: List of all Unity projects detected in Unity Hub.

---

## 💬 Prompts

- `build-and-run`: Prompts the AI agent to orchestrate checking lockfiles, building the APK, and deploying to phone.
- `diagnose-wireless-connection`: Prompts the AI agent to walk through troubleshooting Wi-Fi pairing and connectivity.

