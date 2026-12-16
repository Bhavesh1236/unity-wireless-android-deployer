#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using UnityEditor;
#if UNITY_2021_1_OR_NEWER
using UnityEditor.Build;
#endif
using UnityEngine;
using Debug = UnityEngine.Debug;
using MessageType = UnityEditor.MessageType;

namespace UniversalWirelessDeployment
{
    /// <summary>
    /// Universal Wireless Android Deployment System for Unity.
    /// Provides cross-platform, multi-version wireless ADB pairing, connection,
    /// dynamic project detection, building, installing, and launching on Android devices.
    /// </summary>
    public class UniversalWirelessAndroidDeployer : EditorWindow
    {
        // -------------------------------------------------------------------------
        // Data Structures
        // -------------------------------------------------------------------------
        public class AndroidDeviceInfo
        {
            public string Serial;
            public string State; // "device", "offline", "unauthorized"
            public string Model = "Unknown";
            public string AndroidVersion = "Unknown";
            public string ApiLevel = "Unknown";
            public bool IsWireless => Serial.Contains(":") || Regex.IsMatch(Serial, @"^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}");
            public string DisplayName => $"[{State.ToUpper()}] {(IsWireless ? "📶 " : "🔌 ")}{Model} ({Serial}) - Android {AndroidVersion}";
        }

        // -------------------------------------------------------------------------
        // State Fields
        // -------------------------------------------------------------------------
        private Vector2 _scrollPosition;
        private Vector2 _logScrollPosition;

        // Environment Detection
        private string _detectedSdkPath = string.Empty;
        private string _adbPath = string.Empty;
        private bool _isSdkValid = false;

        // Device Management
        private List<AndroidDeviceInfo> _devices = new List<AndroidDeviceInfo>();
        private int _selectedDeviceIndex = 0;
        private bool _isRefreshingDevices = false;

        // Wireless Pairing (Android 11+ Manual)
        private string _pairIp = "192.168.1.";
        private string _pairPort = "37000";
        private string _pairingPin = string.Empty; // In-memory only, never saved

        // Wireless Connection
        private string _connectIp = "192.168.1.";
        private string _connectPort = "5555";

        // Build & Deploy Settings
        private string _customApkPath = string.Empty;
        private bool _isDevelopmentBuild = false;
        private bool _allowDebugging = false;
        private bool _buildAppBundle = false;
        private bool _autoInstallAfterBuild = true;
        private bool _autoLaunchAfterInstall = true;

        // Console Log
        private readonly StringBuilder _consoleLog = new StringBuilder();

        // -------------------------------------------------------------------------
        // Menu Entry
        // -------------------------------------------------------------------------
        [MenuItem("Tools/Universal Wireless Android Deployer", false, 100)]
        public static void ShowWindow()
        {
            var window = GetWindow<UniversalWirelessAndroidDeployer>("Wireless Android Deployer");
            window.minSize = new Vector2(550, 680);
            window.Show();
        }

        private void OnEnable()
        {
            DetectEnvironment();
            InitializeBuildPath();
            EditorApplication.delayCall += RefreshDeviceList;
        }

        // -------------------------------------------------------------------------
        // Universal Project & Environment Detection
        // -------------------------------------------------------------------------
        public static string GetCurrentPackageId()
        {
#if UNITY_2021_1_OR_NEWER
            try
            {
                string id = PlayerSettings.GetApplicationIdentifier(NamedBuildTarget.Android);
                if (!string.IsNullOrEmpty(id)) return id;
            }
            catch { }
#endif
            return PlayerSettings.applicationIdentifier;
        }

        public static string GetCurrentProductName()
        {
            return string.IsNullOrEmpty(PlayerSettings.productName) ? "UnityGame" : PlayerSettings.productName;
        }

        public static string GetCurrentProjectPath()
        {
            return Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
        }

        private void InitializeBuildPath()
        {
            if (string.IsNullOrEmpty(_customApkPath))
            {
                string safeName = Regex.Replace(GetCurrentProductName(), @"[^\w\-]", "");
                string extension = _buildAppBundle ? "aab" : "apk";
                _customApkPath = Path.Combine(GetCurrentProjectPath(), "Builds", $"{safeName}.{extension}");
            }
        }

        private void DetectEnvironment()
        {
            _detectedSdkPath = string.Empty;
            _adbPath = string.Empty;

            string exeName = Application.platform == RuntimePlatform.WindowsEditor ? "adb.exe" : "adb";

            // 0. Prioritize Dedicated latest platform-tools dynamically resolved from Package or Project
            var preferredTools = new List<string>();

            // A. Dynamically locate package root via PackageInfo (UPM Package resolution)
            try
            {
                var packageInfo = UnityEditor.PackageManager.PackageInfo.FindForAssembly(typeof(UniversalWirelessAndroidDeployer).Assembly);
                if (packageInfo != null && !string.IsNullOrEmpty(packageInfo.resolvedPath))
                {
                    preferredTools.Add(Path.Combine(packageInfo.resolvedPath, "PlatformTools~", exeName));
                    preferredTools.Add(Path.Combine(packageInfo.resolvedPath, "PlatformTools", exeName));
                    preferredTools.Add(Path.Combine(packageInfo.resolvedPath, exeName));
                }
            }
            catch { }

            // B. Check standard UPM package directory in active Unity project
            try
            {
                preferredTools.Add(Path.GetFullPath(Path.Combine("Packages", "com.bhavesh.wirelessdeployer", "PlatformTools~", exeName)));
                preferredTools.Add(Path.GetFullPath(Path.Combine("Packages", "com.bhavesh.wirelessdeployer", exeName)));
                preferredTools.Add(Path.GetFullPath(Path.Combine("Packages", "com.universal.wireless-android-deployer", "PlatformTools~", exeName)));
                preferredTools.Add(Path.GetFullPath(Path.Combine("Packages", "com.universal.wireless-android-deployer", exeName)));
            }
            catch { }

            // C. Check Project root and subfolders
            string projectPath = GetCurrentProjectPath();
            if (!string.IsNullOrEmpty(projectPath))
            {
                preferredTools.Add(Path.Combine(projectPath, "PlatformTools~", exeName));
                preferredTools.Add(Path.Combine(projectPath, "platform-tools-latest-windows", exeName));
                preferredTools.Add(Path.Combine(projectPath, "platform-tools", exeName));
                preferredTools.Add(Path.Combine(projectPath, exeName));
            }

            foreach (var tool in preferredTools)
            {
                if (File.Exists(tool))
                {
                    _adbPath = Path.GetFullPath(tool);
                    _detectedSdkPath = Path.GetDirectoryName(_adbPath);
                    break;
                }
            }

            // 1. Check Unity Editor AndroidSdkRoot preference
            if (string.IsNullOrEmpty(_adbPath))
            {
                string sdkPref = EditorPrefs.GetString("AndroidSdkRoot", string.Empty);
                if (!string.IsNullOrEmpty(sdkPref) && Directory.Exists(sdkPref))
                {
                    _detectedSdkPath = sdkPref;
                }
            }

            // 2. Check ANDROID_HOME environment variable
            if (string.IsNullOrEmpty(_detectedSdkPath))
            {
                string envHome = Environment.GetEnvironmentVariable("ANDROID_HOME");
                if (!string.IsNullOrEmpty(envHome) && Directory.Exists(envHome))
                {
                    _detectedSdkPath = envHome;
                }
            }

            // 3. Check ANDROID_SDK_ROOT environment variable
            if (string.IsNullOrEmpty(_detectedSdkPath))
            {
                string envRoot = Environment.GetEnvironmentVariable("ANDROID_SDK_ROOT");
                if (!string.IsNullOrEmpty(envRoot) && Directory.Exists(envRoot))
                {
                    _detectedSdkPath = envRoot;
                }
            }

            // 4. Check standard AppData location
            if (string.IsNullOrEmpty(_detectedSdkPath))
            {
                string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string candidate = Path.Combine(localApp, "Android", "Sdk");
                if (Directory.Exists(candidate))
                {
                    _detectedSdkPath = candidate;
                }
            }

            // 5. Check Unity Internal PlaybackEngines Android SDK
            if (string.IsNullOrEmpty(_detectedSdkPath))
            {
                string internalSdk = Path.Combine(EditorApplication.applicationContentsPath, "PlaybackEngines", "AndroidPlayer", "SDK");
                if (Directory.Exists(internalSdk))
                {
                    _detectedSdkPath = internalSdk;
                }
            }

            // Find ADB executable if not already set from preferred tools
            if (string.IsNullOrEmpty(_adbPath))
            {
                if (!string.IsNullOrEmpty(_detectedSdkPath))
                {
                    string candidateAdb = Path.Combine(_detectedSdkPath, "platform-tools", exeName);
                    if (File.Exists(candidateAdb))
                    {
                        _adbPath = candidateAdb;
                    }
                    else if (File.Exists(Path.Combine(_detectedSdkPath, exeName)))
                    {
                        _adbPath = Path.Combine(_detectedSdkPath, exeName);
                    }
                }

                // Fallback: Check if adb is on System PATH
                if (string.IsNullOrEmpty(_adbPath))
                {
                    string pathAdb = FindExecutableInPath(exeName);
                    if (!string.IsNullOrEmpty(pathAdb))
                    {
                        _adbPath = pathAdb;
                        if (string.IsNullOrEmpty(_detectedSdkPath))
                        {
                            var dir = Directory.GetParent(Path.GetDirectoryName(pathAdb));
                            if (dir != null) _detectedSdkPath = dir.FullName;
                        }
                    }
                }
            }

            _isSdkValid = !string.IsNullOrEmpty(_adbPath) && File.Exists(_adbPath);

            if (_isSdkValid)
            {
                AppendLog($"[Config] Using ADB Platform Tools: {_adbPath}");
            }
            else
            {
                AppendLog("[Warning] ADB not found automatically. Please configure Android SDK location.");
            }
        }

        private static string FindExecutableInPath(string exeName)
        {
            string envPath = Environment.GetEnvironmentVariable("PATH");
            if (string.IsNullOrEmpty(envPath)) return null;

            foreach (string rawDir in envPath.Split(Path.PathSeparator))
            {
                string dir = rawDir.Trim();
                if (string.IsNullOrEmpty(dir)) continue;

                try
                {
                    string fullPath = Path.Combine(dir, exeName);
                    if (File.Exists(fullPath)) return fullPath;
                }
                catch { }
            }
            return null;
        }

        // -------------------------------------------------------------------------
        // GUI Rendering
        // -------------------------------------------------------------------------
        private void OnGUI()
        {
            using (var scrollView = new EditorGUILayout.ScrollViewScope(_scrollPosition))
            {
                _scrollPosition = scrollView.scrollPosition;

                DrawHeader();
                DrawEnvironmentSection();
                DrawDeviceManagementSection();
                DrawWirelessPairingSection();
                DrawBuildAndDeploySection();
                DrawConsoleLogSection();
            }
        }

        private void DrawHeader()
        {
            EditorGUILayout.Space(6);
            using (new EditorGUILayout.VerticalScope(EditorStyles.helpBox))
            {
                var titleStyle = new GUIStyle(EditorStyles.boldLabel)
                {
                    fontSize = 14,
                    alignment = TextAnchor.MiddleCenter
                };
                EditorGUILayout.LabelField("Universal Wireless Android Deployer", titleStyle);

                EditorGUILayout.LabelField(
                    $"Project: {GetCurrentProductName()} ({GetCurrentPackageId()}) | Unity {Application.unityVersion}",
                    EditorStyles.miniLabel
                );
            }
            EditorGUILayout.Space(4);
        }

        private void DrawEnvironmentSection()
        {
            using (new EditorGUILayout.VerticalScope(EditorStyles.helpBox))
            {
                EditorGUILayout.LabelField("1. Environment & Platform Tools", EditorStyles.boldLabel);

                EditorGUILayout.BeginHorizontal();
                EditorGUILayout.LabelField("SDK Root:", GUILayout.Width(80));
                EditorGUILayout.SelectableLabel(_detectedSdkPath, EditorStyles.textField, GUILayout.Height(18));
                if (GUILayout.Button("Browse...", GUILayout.Width(70)))
                {
                    EditorApplication.delayCall += () =>
                    {
                        string selected = EditorUtility.OpenFolderPanel("Select Android SDK Root", _detectedSdkPath, "");
                        if (!string.IsNullOrEmpty(selected))
                        {
                            _detectedSdkPath = selected;
                            EditorPrefs.SetString("AndroidSdkRoot", selected);
                            DetectEnvironment();
                            Repaint();
                        }
                    };
                }
                EditorGUILayout.EndHorizontal();

                EditorGUILayout.BeginHorizontal();
                EditorGUILayout.LabelField("ADB Path:", GUILayout.Width(80));
                EditorGUILayout.SelectableLabel(_adbPath, EditorStyles.textField, GUILayout.Height(18));
                if (GUILayout.Button("Redetect", GUILayout.Width(70)))
                {
                    EditorApplication.delayCall += () =>
                    {
                        DetectEnvironment();
                        RefreshDeviceList();
                    };
                }
                EditorGUILayout.EndHorizontal();

                if (!_isSdkValid)
                {
                    EditorGUILayout.HelpBox(
                        "ADB executable was not detected. Please ensure Android SDK Platform-Tools are installed and SDK Root is selected.",
                        UnityEditor.MessageType.Error
                    );
                }
            }
            EditorGUILayout.Space(4);
        }

        private void DrawDeviceManagementSection()
        {
            using (new EditorGUILayout.VerticalScope(EditorStyles.helpBox))
            {
                EditorGUILayout.BeginHorizontal();
                EditorGUILayout.LabelField("2. Connected Android Devices", EditorStyles.boldLabel);
                GUI.enabled = !_isRefreshingDevices;
                if (GUILayout.Button(_isRefreshingDevices ? "Refreshing..." : "🔄 Refresh Devices", GUILayout.Width(130)))
                {
                    EditorApplication.delayCall += RefreshDeviceList;
                }
                GUI.enabled = true;
                EditorGUILayout.EndHorizontal();

                if (_devices.Count == 0)
                {
                    EditorGUILayout.HelpBox("No devices currently connected. Pair or connect via Wi-Fi below.", UnityEditor.MessageType.Info);
                }
                else
                {
                    string[] options = _devices.Select(d => d.DisplayName).ToArray();
                    if (_selectedDeviceIndex >= _devices.Count) _selectedDeviceIndex = 0;
                    _selectedDeviceIndex = EditorGUILayout.Popup("Target Device:", _selectedDeviceIndex, options);

                    var currentDevice = _devices[_selectedDeviceIndex];
                    using (new EditorGUILayout.HorizontalScope())
                    {
                        EditorGUILayout.LabelField($"Status: {currentDevice.State.ToUpper()} | Model: {currentDevice.Model} | OS: Android {currentDevice.AndroidVersion} (API {currentDevice.ApiLevel})", EditorStyles.miniLabel);
                    }

                    using (new EditorGUILayout.HorizontalScope())
                    {
                        if (currentDevice.IsWireless)
                        {
                            if (GUILayout.Button("🔌 Disconnect Device", GUILayout.Width(150)))
                            {
                                string serial = currentDevice.Serial;
                                EditorApplication.delayCall += () => DisconnectDevice(serial);
                            }
                        }
                        if (GUILayout.Button("🔄 Reconnect", GUILayout.Width(100)))
                        {
                            string serial = currentDevice.Serial;
                            EditorApplication.delayCall += () => ConnectDevice(serial);
                        }
                    }
                }
            }
            EditorGUILayout.Space(4);
        }

        private void DrawWirelessPairingSection()
        {
            using (new EditorGUILayout.VerticalScope(EditorStyles.helpBox))
            {
                EditorGUILayout.LabelField("3. Wireless Debugging Connection", EditorStyles.boldLabel);

                // --- Method 1: 1-Click USB-to-Wireless (Fastest & 100% Guaranteed) ---
                using (new EditorGUILayout.VerticalScope(GUI.skin.box))
                {
                    EditorGUILayout.LabelField("⚡ Method 1: Instant 1-Click Wireless (Plug USB for 3 sec, then unplug)", EditorStyles.boldLabel);
                    EditorGUILayout.LabelField("Plug your phone in via USB for 3 seconds, click this button, then unplug the cable!", EditorStyles.miniLabel);

                    GUI.enabled = _isSdkValid;
                    var wrapBtnStyle = new GUIStyle(GUI.skin.button) { wordWrap = true };
                    if (GUILayout.Button("⚡ Convert Connected USB Phone to Wireless (Port 5555)", wrapBtnStyle, GUILayout.MinHeight(28)))
                    {
                        EditorApplication.delayCall += SwitchUsbToWireless;
                    }
                    GUI.enabled = true;
                }

                EditorGUILayout.Space(2);

                // --- Method 2: Manual 6-Digit PIN Pairing (Pure Wi-Fi, No USB) ---
                using (new EditorGUILayout.VerticalScope(GUI.skin.box))
                {
                    EditorGUILayout.LabelField("🔢 Method 2: Pair with 6-Digit Code (Pure Wi-Fi, No USB needed)", EditorStyles.boldLabel);
                    EditorGUILayout.LabelField("On Phone: Settings → Developer options → Wireless debugging → Pair device with pairing code", EditorStyles.miniLabel);

                    EditorGUILayout.BeginHorizontal();
                    _pairIp = EditorGUILayout.TextField("Device IP:", _pairIp);
                    _pairPort = EditorGUILayout.TextField("Pairing Port:", _pairPort, GUILayout.Width(140));
                    EditorGUILayout.EndHorizontal();

                    EditorGUILayout.BeginHorizontal();
                    _pairingPin = EditorGUILayout.PasswordField("6-digit Code:", _pairingPin);
                    GUI.enabled = _isSdkValid && !string.IsNullOrEmpty(_pairIp) && !string.IsNullOrEmpty(_pairPort) && !string.IsNullOrEmpty(_pairingPin);
                    if (GUILayout.Button("Pair Device", GUILayout.Width(110)))
                    {
                        string ip = _pairIp.Trim();
                        string port = _pairPort.Trim();
                        string pin = _pairingPin.Trim();
                        _pairingPin = string.Empty; // Zero in memory immediately
                        GUI.FocusControl(null);
                        EditorApplication.delayCall += () => PairDevice(ip, port, pin);
                    }
                    GUI.enabled = true;
                    EditorGUILayout.EndHorizontal();
                }

                EditorGUILayout.Space(2);

                // --- Connect Sub-box ---
                using (new EditorGUILayout.VerticalScope(GUI.skin.box))
                {
                    EditorGUILayout.LabelField("🔌 Connect to Paired Device", EditorStyles.boldLabel);
                    EditorGUILayout.BeginHorizontal();
                    _connectIp = EditorGUILayout.TextField("Device IP:", _connectIp);
                    _connectPort = EditorGUILayout.TextField("Connect Port:", _connectPort, GUILayout.Width(140));

                    GUI.enabled = _isSdkValid && !string.IsNullOrEmpty(_connectIp) && !string.IsNullOrEmpty(_connectPort);
                    if (GUILayout.Button("Connect Device", GUILayout.Width(110)))
                    {
                        string target = $"{_connectIp.Trim()}:{_connectPort.Trim()}";
                        EditorApplication.delayCall += () => ConnectDevice(target);
                    }
                    GUI.enabled = true;
                    EditorGUILayout.EndHorizontal();
                }


            }
            EditorGUILayout.Space(4);
        }

        private void DrawBuildAndDeploySection()
        {
            using (new EditorGUILayout.VerticalScope(EditorStyles.helpBox))
            {
                EditorGUILayout.LabelField("4. Build & Deployment Operations", EditorStyles.boldLabel);

                // Output Path
                EditorGUILayout.BeginHorizontal();
                EditorGUILayout.LabelField("Build Output:", GUILayout.Width(85));
                _customApkPath = EditorGUILayout.TextField(_customApkPath);
                if (GUILayout.Button("Browse...", GUILayout.Width(70)))
                {
                    EditorApplication.delayCall += () =>
                    {
                        string dir = Path.GetDirectoryName(_customApkPath);
                        string ext = _buildAppBundle ? "aab" : "apk";
                        string selected = EditorUtility.SaveFilePanel(
                            "Select Android Build Output",
                            string.IsNullOrEmpty(dir) ? GetCurrentProjectPath() : dir,
                            Path.GetFileNameWithoutExtension(_customApkPath),
                            ext
                        );
                        if (!string.IsNullOrEmpty(selected))
                        {
                            _customApkPath = selected;
                            Repaint();
                        }
                    };
                }
                EditorGUILayout.EndHorizontal();

                // Options
                EditorGUILayout.BeginHorizontal();
                _isDevelopmentBuild = EditorGUILayout.ToggleLeft("Development Build", _isDevelopmentBuild, GUILayout.Width(140));
                _allowDebugging = EditorGUILayout.ToggleLeft("Script Debugging", _allowDebugging, GUILayout.Width(130));
                bool newAppBundle = EditorGUILayout.ToggleLeft("App Bundle (AAB)", _buildAppBundle, GUILayout.Width(130));
                if (newAppBundle != _buildAppBundle)
                {
                    _buildAppBundle = newAppBundle;
                    string ext = _buildAppBundle ? ".aab" : ".apk";
                    _customApkPath = Path.ChangeExtension(_customApkPath, ext);
                }
                EditorGUILayout.EndHorizontal();

                EditorGUILayout.BeginHorizontal();
                _autoInstallAfterBuild = EditorGUILayout.ToggleLeft("Auto-Install after build", _autoInstallAfterBuild, GUILayout.Width(160));
                _autoLaunchAfterInstall = EditorGUILayout.ToggleLeft("Auto-Launch after install", _autoLaunchAfterInstall, GUILayout.Width(160));
                EditorGUILayout.EndHorizontal();

                EditorGUILayout.Space(4);

                // Action Buttons Grid
                var currentDevice = GetSelectedDevice();
                bool hasDevice = currentDevice != null && currentDevice.State == "device";

                // Row 1: Build actions
                EditorGUILayout.BeginHorizontal();
                if (GUILayout.Button("🔨 Build APK / AAB", GUILayout.Height(30)))
                {
                    EditorApplication.delayCall += () => BuildProject(false);
                }

                GUI.enabled = hasDevice;
                if (GUILayout.Button("🚀 Build & Run (Wireless)", GUILayout.Height(30)))
                {
                    EditorApplication.delayCall += () => BuildProject(true);
                }
                GUI.enabled = true;
                EditorGUILayout.EndHorizontal();

                // Row 2: Deploy actions on existing APK
                EditorGUILayout.BeginHorizontal();
                GUI.enabled = hasDevice && File.Exists(_customApkPath);
                if (GUILayout.Button("📦 Install Existing APK"))
                {
                    string serial = currentDevice.Serial;
                    string apk = _customApkPath;
                    bool autoLaunch = _autoLaunchAfterInstall;
                    EditorApplication.delayCall += () =>
                    {
                        InstallApk(serial, apk, false);
                        if (autoLaunch) LaunchApp(serial, GetCurrentPackageId());
                    };
                }
                if (GUILayout.Button("🔄 Update Existing APK (-r -d)"))
                {
                    string serial = currentDevice.Serial;
                    string apk = _customApkPath;
                    bool autoLaunch = _autoLaunchAfterInstall;
                    EditorApplication.delayCall += () =>
                    {
                        InstallApk(serial, apk, true);
                        if (autoLaunch) LaunchApp(serial, GetCurrentPackageId());
                    };
                }
                GUI.enabled = true;
                EditorGUILayout.EndHorizontal();

                // Row 3: App lifecycle
                EditorGUILayout.BeginHorizontal();
                GUI.enabled = hasDevice;
                if (GUILayout.Button("▶ Launch App"))
                {
                    string serial = currentDevice.Serial;
                    EditorApplication.delayCall += () => LaunchApp(serial, GetCurrentPackageId());
                }
                if (GUILayout.Button("🗑 Uninstall App"))
                {
                    string serial = currentDevice.Serial;
                    string devName = currentDevice.DisplayName;
                    EditorApplication.delayCall += () =>
                    {
                        if (EditorUtility.DisplayDialog("Confirm Uninstall", $"Uninstall package '{GetCurrentPackageId()}' from {devName}?", "Yes, Uninstall", "Cancel"))
                        {
                            UninstallApp(serial, GetCurrentPackageId());
                        }
                    };
                }
                GUI.enabled = true;
                EditorGUILayout.EndHorizontal();
            }
            EditorGUILayout.Space(4);
        }

        private void DrawConsoleLogSection()
        {
            using (new EditorGUILayout.VerticalScope(EditorStyles.helpBox))
            {
                EditorGUILayout.BeginHorizontal();
                EditorGUILayout.LabelField("5. Activity Log & Command Output", EditorStyles.boldLabel);
                if (GUILayout.Button("Copy Log", GUILayout.Width(80)))
                {
                    if (_consoleLog.Length > 0)
                    {
                        EditorGUIUtility.systemCopyBuffer = _consoleLog.ToString();
                        ShowNotification(new GUIContent("Log copied to clipboard"));
                    }
                    else
                    {
                        ShowNotification(new GUIContent("Log is empty"));
                    }
                }
                if (GUILayout.Button("Clear Log", GUILayout.Width(80)))
                {
                    _consoleLog.Clear();
                }
                EditorGUILayout.EndHorizontal();

                using (var logScope = new EditorGUILayout.ScrollViewScope(_logScrollPosition, GUILayout.Height(140)))
                {
                    _logScrollPosition = logScope.scrollPosition;
                    EditorGUILayout.TextArea(_consoleLog.ToString(), EditorStyles.textArea, GUILayout.ExpandHeight(true));
                }
            }
        }

        // -------------------------------------------------------------------------
        // Core ADB Operations
        // -------------------------------------------------------------------------
        private AndroidDeviceInfo GetSelectedDevice()
        {
            if (_devices.Count > 0 && _selectedDeviceIndex >= 0 && _selectedDeviceIndex < _devices.Count)
            {
                return _devices[_selectedDeviceIndex];
            }
            return null;
        }

        public void RefreshDeviceList()
        {
            if (!_isSdkValid) return;
            _isRefreshingDevices = true;

            try
            {
                string output = RunAdbCommand("devices -l");
                var parsedList = new List<AndroidDeviceInfo>();

                string[] lines = output.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                foreach (string line in lines)
                {
                    string trimmed = line.Trim();
                    if (trimmed.StartsWith("List of devices attached") || string.IsNullOrEmpty(trimmed)) continue;

                    string[] parts = trimmed.Split(new[] { ' ', '\t' }, StringSplitOptions.RemoveEmptyEntries);
                    if (parts.Length >= 2)
                    {
                        var dev = new AndroidDeviceInfo
                        {
                            Serial = parts[0],
                            State = parts[1]
                        };

                        if (dev.State == "device")
                        {
                            dev.Model = RunAdbCommand($"-s {dev.Serial} shell getprop ro.product.model").Trim();
                            dev.AndroidVersion = RunAdbCommand($"-s {dev.Serial} shell getprop ro.build.version.release").Trim();
                            dev.ApiLevel = RunAdbCommand($"-s {dev.Serial} shell getprop ro.build.version.sdk").Trim();
                        }

                        parsedList.Add(dev);
                    }
                }

                _devices = parsedList;
                if (_selectedDeviceIndex >= _devices.Count) _selectedDeviceIndex = 0;
                AppendLog($"[Devices] Detected {_devices.Count} device(s).");
            }
            catch (Exception ex)
            {
                AppendLog($"[Error] Device refresh failed: {ex.Message}");
            }
            finally
            {
                _isRefreshingDevices = false;
                Repaint();
            }
        }

        public void PairDevice(string ip, string port, string pin)
        {
            if (!_isSdkValid)
            {
                AppendLog("[Error] ADB path invalid. Cannot pair.");
                return;
            }

            AppendLog($"[Pairing] Initiating wireless pairing with {ip}:{port}...");
            string result = RunAdbCommand($"pair {ip}:{port} {pin}");
            AppendLog($"[Pairing Result] {result.Trim()}");

            if (result.Contains("Successfully paired"))
            {
                EditorUtility.DisplayDialog("Pairing Successful", $"Successfully paired with {ip}:{port}.\nNow enter the main connection port from 'Wireless debugging' and click 'Connect Device'.", "OK");
                _connectIp = ip;
            }
            else
            {
                EditorUtility.DisplayDialog("Pairing Failed", $"Failed to pair with {ip}:{port}.\nOutput:\n{result}\n\nPlease verify that the device is on the same Wi-Fi and the 6-digit code has not expired.", "OK");
            }
            RefreshDeviceList();
        }

        public void ConnectDevice(string targetAddress)
        {
            if (!_isSdkValid) return;

            AppendLog($"[Connecting] Connecting to {targetAddress}...");
            string result = RunAdbCommand($"connect {targetAddress}");
            AppendLog($"[Connect Result] {result.Trim()}");

            RefreshDeviceList();
        }

        public void DisconnectDevice(string targetAddress)
        {
            if (!_isSdkValid) return;

            AppendLog($"[Disconnecting] Disconnecting {targetAddress}...");
            string result = RunAdbCommand($"disconnect {targetAddress}");
            AppendLog($"[Disconnect Result] {result.Trim()}");

            RefreshDeviceList();
        }

        public bool InstallApk(string targetSerial, string apkPath, bool allowDowngrade)
        {
            if (Directory.Exists(apkPath))
            {
                var foundApk = Directory.GetFiles(apkPath, "*.apk", SearchOption.AllDirectories)
                    .OrderByDescending(File.GetLastWriteTimeUtc)
                    .FirstOrDefault();
                if (string.IsNullOrEmpty(foundApk))
                {
                    AppendLog($"[Error] '{apkPath}' is a directory with no .apk files.");
                    EditorUtility.DisplayDialog("Install Error", $"Target path is a folder with no .apk files:\n{apkPath}", "OK");
                    return false;
                }
                apkPath = foundApk;
            }

            if (!File.Exists(apkPath) || !apkPath.EndsWith(".apk", StringComparison.OrdinalIgnoreCase))
            {
                AppendLog($"[Error] Valid .apk file not found at: {apkPath}");
                EditorUtility.DisplayDialog("Install Error", $"Valid .apk file not found at path:\n{apkPath}", "OK");
                return false;
            }

            AppendLog($"[Installing] Deploying '{Path.GetFileName(apkPath)}' to {targetSerial}...");
            string flags = allowDowngrade ? "-r -d" : "-r";
            string output = RunAdbCommand($"-s {targetSerial} install {flags} \"{apkPath}\"");
            AppendLog($"[Install Output] {output.Trim()}");

            if (output.Contains("Success"))
            {
                AppendLog($"[Success] Successfully installed to {targetSerial}.");
                return true;
            }
            else
            {
                EditorUtility.DisplayDialog("Install Failed", $"ADB reported an installation error:\n{output}", "OK");
                return false;
            }
        }

        public void LaunchApp(string targetSerial, string packageId)
        {
            if (string.IsNullOrEmpty(packageId))
            {
                AppendLog("[Error] Application package identifier is empty.");
                return;
            }

            AppendLog($"[Launching] Launching '{packageId}' on {targetSerial}...");
            string output = RunAdbCommand($"-s {targetSerial} shell monkey -p {packageId} -c android.intent.category.LAUNCHER 1");
            AppendLog($"[Launch Output] {output.Trim()}");

            if (output.Contains("Events injected: 1"))
            {
                AppendLog($"[Success] Application {packageId} launched successfully!");
            }
        }

        public void UninstallApp(string targetSerial, string packageId)
        {
            AppendLog($"[Uninstalling] Removing '{packageId}' from {targetSerial}...");
            string output = RunAdbCommand($"-s {targetSerial} uninstall {packageId}");
            AppendLog($"[Uninstall Output] {output.Trim()}");
        }

        // -------------------------------------------------------------------------
        // Universal Build System
        // -------------------------------------------------------------------------
        public void BuildProject(bool autoRunAfterBuild)
        {
            // Verify Android support
            if (!BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.Android, BuildTarget.Android))
            {
                EditorUtility.DisplayDialog("Android Support Missing", "Android Build Support is not installed or enabled for this Unity Editor version. Please install it via Unity Hub.", "OK");
                return;
            }

            // Collect build scenes
            string[] scenes = EditorBuildSettings.scenes
                .Where(s => s.enabled && !string.IsNullOrEmpty(s.path))
                .Select(s => s.path)
                .ToArray();

            if (scenes.Length == 0)
            {
                var activeScene = UnityEngine.SceneManagement.SceneManager.GetActiveScene();
                if (!string.IsNullOrEmpty(activeScene.path))
                {
                    scenes = new[] { activeScene.path };
                    AppendLog($"[Build Warning] No scenes were enabled in EditorBuildSettings. Using active scene: {activeScene.path}");
                }
                else
                {
                    EditorUtility.DisplayDialog("No Scenes Configured", "Please add and enable at least one scene in File → Build Settings.", "OK");
                    return;
                }
            }

            // Normalize folder output path into a concrete .apk / .aab file path
            string targetExt = _buildAppBundle ? ".aab" : ".apk";
            if (Directory.Exists(_customApkPath) || _customApkPath.EndsWith("\\") || _customApkPath.EndsWith("/") || string.IsNullOrEmpty(Path.GetExtension(_customApkPath)))
            {
                string safeName = Regex.Replace(GetCurrentProductName(), @"[^\w\-]", "");
                if (string.IsNullOrEmpty(safeName)) safeName = "UnityGame";
                _customApkPath = Path.Combine(_customApkPath, $"{safeName}{targetExt}");
            }

            // Ensure destination directory exists
            string outDir = Path.GetDirectoryName(_customApkPath);
            if (!string.IsNullOrEmpty(outDir) && !Directory.Exists(outDir))
            {
                Directory.CreateDirectory(outDir);
            }

            // Configure App Bundle setting
            EditorUserBuildSettings.buildAppBundle = _buildAppBundle;

            // Configure Build Options
            BuildOptions options = BuildOptions.None;
            if (_isDevelopmentBuild) options |= BuildOptions.Development;
            if (_allowDebugging) options |= BuildOptions.AllowDebugging;

            var buildPlayerOptions = new BuildPlayerOptions
            {
                scenes = scenes,
                locationPathName = _customApkPath,
                target = BuildTarget.Android,
                options = options
            };

            AppendLog($"[Build] Starting Android build targeting: {_customApkPath} ({scenes.Length} scene(s))...");
            DateTime startTime = DateTime.Now;

            try
            {
                var report = BuildPipeline.BuildPlayer(buildPlayerOptions);
                var summary = report.summary;

                if (summary.result == UnityEditor.Build.Reporting.BuildResult.Succeeded)
                {
                    double duration = (DateTime.Now - startTime).TotalSeconds;
                    AppendLog($"[Build Success] Build succeeded in {duration:F1}s! Output size: {summary.totalSize / (1024 * 1024):F2} MB");

                    if (autoRunAfterBuild)
                    {
                        var dev = GetSelectedDevice();
                        if (dev != null && dev.State == "device")
                        {
                            if (InstallApk(dev.Serial, _customApkPath, true))
                            {
                                LaunchApp(dev.Serial, GetCurrentPackageId());
                            }
                        }
                        else
                        {
                            AppendLog("[Warning] Build completed, but no active wireless Android device was selected to run the app.");
                        }
                    }
                }
                else
                {
                    AppendLog($"[Build Failed] Build ended with result: {summary.result}. Check Console for compiler/shader errors.");
                }
            }
            catch (Exception ex)
            {
                AppendLog($"[Build Exception] {ex.Message}");
            }
        }

        // -------------------------------------------------------------------------
        // Command-Line Batchmode Build Entry Point (For CI/CD & Headless Scripts)
        // -------------------------------------------------------------------------
        public static void BuildAndroidFromCommandLine()
        {
            Debug.Log("[UniversalWirelessDeployer] Batchmode Android build starting...");

            string[] args = Environment.GetCommandLineArgs();
            string customPath = string.Empty;
            bool devBuild = false;
            bool allowDebug = false;
            bool appBundle = false;

            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "-customBuildPath" && i + 1 < args.Length)
                {
                    customPath = args[i + 1];
                }
                else if (args[i] == "-developmentBuild")
                {
                    devBuild = true;
                }
                else if (args[i] == "-allowDebugging")
                {
                    allowDebug = true;
                }
                else if (args[i] == "-buildAppBundle")
                {
                    appBundle = true;
                }
            }

            if (string.IsNullOrEmpty(customPath))
            {
                string safeName = Regex.Replace(GetCurrentProductName(), @"[^\w\-]", "");
                string ext = appBundle ? "aab" : "apk";
                customPath = Path.Combine(GetCurrentProjectPath(), "Builds", $"{safeName}.{ext}");
            }

            string outDir = Path.GetDirectoryName(customPath);
            if (!string.IsNullOrEmpty(outDir) && !Directory.Exists(outDir))
            {
                Directory.CreateDirectory(outDir);
            }

            string[] scenes = EditorBuildSettings.scenes
                .Where(s => s.enabled && !string.IsNullOrEmpty(s.path))
                .Select(s => s.path)
                .ToArray();

            if (scenes.Length == 0)
            {
                Debug.LogError("[UniversalWirelessDeployer] Error: No enabled scenes found in EditorBuildSettings.");
                EditorApplication.Exit(1);
                return;
            }

            EditorUserBuildSettings.buildAppBundle = appBundle;
            BuildOptions options = BuildOptions.None;
            if (devBuild) options |= BuildOptions.Development;
            if (allowDebug) options |= BuildOptions.AllowDebugging;

            var buildPlayerOptions = new BuildPlayerOptions
            {
                scenes = scenes,
                locationPathName = customPath,
                target = BuildTarget.Android,
                options = options
            };

            var report = BuildPipeline.BuildPlayer(buildPlayerOptions);
            if (report.summary.result == UnityEditor.Build.Reporting.BuildResult.Succeeded)
            {
                Debug.Log($"[UniversalWirelessDeployer] Batch build completed successfully: {customPath}");
                EditorApplication.Exit(0);
            }
            else
            {
                Debug.LogError($"[UniversalWirelessDeployer] Batch build failed with result: {report.summary.result}");
                EditorApplication.Exit(1);
            }
        }

        // -------------------------------------------------------------------------
        // Utilities & Logging
        // -------------------------------------------------------------------------
        private string RunAdbCommand(string arguments)
        {
            if (string.IsNullOrEmpty(_adbPath) || !File.Exists(_adbPath))
            {
                return "Error: ADB executable not configured or found.";
            }

            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = _adbPath,
                    Arguments = arguments,
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    CreateNoWindow = true,
                    StandardOutputEncoding = Encoding.UTF8,
                    StandardErrorEncoding = Encoding.UTF8
                };

                using (var process = Process.Start(psi))
                {
                    if (process == null) return "Error: Failed to start ADB process.";

                    string stdout = process.StandardOutput.ReadToEnd();
                    string stderr = process.StandardError.ReadToEnd();
                    process.WaitForExit(15000); // 15-second safety timeout

                    if (!string.IsNullOrEmpty(stderr))
                    {
                        return string.IsNullOrEmpty(stdout) ? stderr : $"{stdout}\n{stderr}";
                    }
                    return stdout;
                }
            }
            catch (Exception ex)
            {
                return $"Exception running ADB: {ex.Message}";
            }
        }

        private void AppendLog(string message)
        {
            string timestamp = DateTime.Now.ToString("HH:mm:ss");
            string entry = $"[{timestamp}] {message}";
            _consoleLog.AppendLine(entry);
            _logScrollPosition.y = float.MaxValue;
            EditorApplication.delayCall += Repaint;
        }

        // -------------------------------------------------------------------------
        // USB-to-Wireless Instant Switcher
        // -------------------------------------------------------------------------
        public void SwitchUsbToWireless()
        {
            if (!_isSdkValid) return;

            AppendLog("[USB-to-Wireless] Searching for USB-connected Android phone...");
            string devOutput = RunAdbCommand("devices -l");
            var lines = devOutput.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);

            string usbSerial = null;
            foreach (var line in lines)
            {
                var parts = line.Split(new[] { ' ', '\t' }, StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length >= 2 && parts[1] == "device" && !parts[0].Contains(":"))
                {
                    usbSerial = parts[0];
                    break;
                }
            }

            if (string.IsNullOrEmpty(usbSerial))
            {
                EditorUtility.DisplayDialog("No USB Phone Detected", "Please connect your phone via USB cable first, ensure USB Debugging is authorized on the phone, and try again.", "OK");
                return;
            }

            string model = RunAdbCommand($"-s {usbSerial} shell getprop ro.product.model").Trim();
            AppendLog($"[USB-to-Wireless] Found {model} ({usbSerial}) via USB.");

            string ipOutput = RunAdbCommand($"-s {usbSerial} shell ip -f inet addr show wlan0");
            string phoneIp = null;
            var match = Regex.Match(ipOutput, @"inet\s+([0-9\.]+)/");
            if (match.Success)
            {
                phoneIp = match.Groups[1].Value;
            }
            else
            {
                string routeOutput = RunAdbCommand($"-s {usbSerial} shell ip route");
                var rMatch = Regex.Match(routeOutput, @"src\s+([0-9\.]+)");
                if (rMatch.Success) phoneIp = rMatch.Groups[1].Value;
            }

            if (string.IsNullOrEmpty(phoneIp))
            {
                EditorUtility.DisplayDialog("Wi-Fi IP Not Found", "Could not detect phone's Wi-Fi IP address. Ensure your phone is connected to the local Wi-Fi network.", "OK");
                return;
            }

            AppendLog($"[USB-to-Wireless] Phone Wi-Fi IP is: {phoneIp}");
            AppendLog("[USB-to-Wireless] Enabling wireless port 5555 on phone...");
            RunAdbCommand($"-s {usbSerial} tcpip 5555");
            System.Threading.Thread.Sleep(2000);

            AppendLog($"[USB-to-Wireless] Connecting to {phoneIp}:5555 wirelessly...");
            string connResult = RunAdbCommand($"connect {phoneIp}:5555");
            AppendLog($"[USB-to-Wireless] {connResult.Trim()}");

            RefreshDeviceList();

            EditorUtility.DisplayDialog("Wireless Ready!", $"SUCCESS!\n\nYour phone ({model}) is now connected WIRELESSLY at {phoneIp}:5555.\n\nYou can now UNPLUG the USB cable and build/deploy 100% wirelessly!", "Great!");
        }

    }
}
#endif


