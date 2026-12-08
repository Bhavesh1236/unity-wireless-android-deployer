# DATABASE.md

## Database & Persistence Architecture

### Overview
This project does not require an external SQL or NoSQL database. State persistence and environment discovery are handled via file-based configuration, environment variables, and in-memory caches.

---

## 1. File-Based State & Configuration

| File | Purpose | Read/Write Pattern |
|---|---|---|
| `<UnityProject>/ProjectSettings/ProjectSettings.asset` | Extracts `productName` and `applicationIdentifier` (Package ID) for Android. | Read-only. |
| `<UnityProject>/ProjectSettings/ProjectVersion.txt` | Extracts the exact Unity Editor version (e.g. `2022.3.21f1`). | Read-only. |
| `<UnityProject>/Temp/UnityLockfile` | Indicates whether Unity Editor is currently running with the project open. | Read-only lock check. |
| `<UnityProject>/Packages/manifest.json` | Registers the UPM package dependency `com.universal.wireless-android-deployer`. | Atomic read-modify-write. |
| `%APPDATA%\UnityHub\projects-v1.json` | Catalogs all Unity projects known to Unity Hub on the local PC. | Read-only discovery. |

---

## 2. In-Memory Session State
- **Connected Device Cache:** Temporary list of serials, models, battery levels, and connection types (USB vs Wi-Fi).
- **Pairing PIN:** Strictly in-memory during pairing exchange; never written to disk or logs.
- **Active Process Handles:** Pointers to active Unity batchmode builds or logcat streams.

