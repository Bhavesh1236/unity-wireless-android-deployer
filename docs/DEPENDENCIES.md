# DEPENDENCIES.md

## Dependencies & Environment Requirements

### External Binaries & SDKs

| Dependency | Required Version | Status / Location |
|---|---|---|
| Android Debug Bridge (`adb.exe`) | Version 34.0.5+ | Bundled inside `PlatformTools~/adb.exe` |
| `AdbWinApi.dll` & `AdbWinUsbApi.dll` | Match adb.exe | Bundled inside `PlatformTools~/` |
| Android Asset Packaging Tool (`aapt.exe`) | Any modern Build-Tools | Optional; resolved dynamically from `%LOCALAPPDATA%\Android\Sdk\build-tools\` |
| Unity Editor (`Unity.exe`) | 2021.1 to 6000+ | Resolved dynamically from Unity Hub (`C:\Program Files\Unity\Hub\Editor\`) |
| Unity Hub | v3.x | Used for project catalog discovery (`%APPDATA%\UnityHub\projects-v1.json`) |

---

## Node.js MCP Server Dependencies (Mode 2)

```json
{
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.6.0",
    "zod": "^3.24.2"
  },
  "devDependencies": {
    "@types/node": "^22.13.0",
    "typescript": "^5.7.3"
  }
}
```

