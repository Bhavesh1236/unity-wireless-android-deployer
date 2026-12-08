# Universal Wireless Android Deployer Agent Rules

When managing Android devices, building Unity or Android/Flutter projects, or deploying apps/games:

1. **Pre-flight Device Check**:
   - Always run `list_devices` before attempting to deploy an APK.
   - If no device is connected, check if a phone is plugged in via USB and invoke `usb_to_wireless`.
   - Never assume a wireless connection is active without verifying device state (`device` vs `offline` / `unauthorized`).

2. **Project Inspection & Unity Lockfile Guard**:
   - Always check `inspect_project` (or `get_unity_project_info`) before triggering headless builds.
   - For Unity projects, if `isEditorOpen` is true (`Temp/UnityLockfile` exists), DO NOT run `build_unity_android` or `build_and_deploy` blindly. Alert the user that the Unity Editor is currently open with this project and offer to either deploy the latest existing APK or wait for the Editor to close.

3. **Package & Signature Hygiene**:
   - If `deploy_apk` encounters `INSTALL_FAILED_UPDATE_INCOMPATIBLE`, automatically trigger an uninstallation of the old signature and retry installation.
   - Validate that the target path points to a valid `.apk` file (or a folder containing a built `.apk`) before starting deployment.

4. **Debugging & Diagnostics**:
   - Use `capture_device_logs` with `filter: "Unity"` or `"CRASH"` to diagnose gameplay errors or runtime exceptions immediately after deploying.
   - Use `take_device_screenshot` when visual verification of game UI or screen rendering is needed.

