# KNOWN_ISSUES.md

## Known Issues, Edge Cases & Mitigations

### 1. Unity Project File Lock (`Temp/UnityLockfile`)
- **Issue:** Unity acquires an exclusive file lock on `Temp/UnityLockfile` while the Editor GUI is open. If an automated script attempts to run `Unity.exe -batchmode` on an open project, Unity displays an error or fails immediately.
- **Mitigation:** The system detects `Temp/UnityLockfile` beforehand. It warns the user/agent and offers to either deploy the existing APK or wait for the Editor to close.

### 2. Android Keystore / Signature Incompatibility
- **Issue:** If an APK is deployed over an existing app built with a different keystore (e.g. debug vs release or different machines), `adb install -r -d` fails with `INSTALL_FAILED_UPDATE_INCOMPATIBLE`.
- **Mitigation:** `Deploy-APK.ps1` and the MCP server catch this error code, prompt for or perform an uninstallation of the old package, and retry the installation.

### 3. Subnet Isolation on Guest / Corporate Wi-Fi
- **Issue:** Some Wi-Fi routers enable AP client isolation, preventing the PC from reaching the Android device over port 5555.
- **Mitigation:** The system displays the host's local IP address and phone IP, advising check of network isolation or use of 1-Click USB conversion.

### 4. Android 11+ Pairing Port Expiration
- **Issue:** In Android 11+, the 6-digit pairing code and port expire as soon as the pairing dialog on the phone is dismissed.
- **Mitigation:** The UI clearly instructs the user to keep the pairing dialog open until the pairing response is received.

