# Changelog

All notable changes to this package are documented in this file.

## [1.0.0] - 2026-11-17

### Added
- Standard Unity Package Manager (UPM) support with `package.json` and Assembly Definition (`UniversalWirelessDeployment.Editor.asmdef`).
- Dynamic package path resolution via `UnityEditor.PackageManager.PackageInfo` for bundled Android SDK Platform-Tools.
- Relocated platform tools binaries to `PlatformTools~` to prevent Unity Asset Importer DLL collisions and project bloat.
- 1-Click USB-to-wireless switching with automatic IP discovery.
- Android 11+ Wi-Fi 6-digit code pairing and connection UI.
- Direct wireless APK build, install, update, and launch workflow.
- Updated 1-Click installer script to automatically register package into `Packages/manifest.json`.

