"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// vscode-extension/src/extension.ts
var extension_exports = {};
__export(extension_exports, {
  activate: () => activate,
  deactivate: () => deactivate
});
module.exports = __toCommonJS(extension_exports);
var crypto = __toESM(require("node:crypto"));
var fs6 = __toESM(require("node:fs"));
var path6 = __toESM(require("node:path"));
var vscode = __toESM(require("vscode"));

// mcp-server/src/services/adb-service.ts
var import_node_child_process = require("node:child_process");
var fs = __toESM(require("node:fs"), 1);
var path = __toESM(require("node:path"), 1);
var os = __toESM(require("node:os"), 1);
var import_node_url = require("node:url");
var import_meta = {};
function getSafeDirname() {
  try {
    if (typeof import_meta?.url === "string") {
      return path.dirname((0, import_node_url.fileURLToPath)(import_meta.url));
    }
  } catch {
  }
  return process.cwd();
}
var __dirname = getSafeDirname();
var AdbService = class _AdbService {
  adbPath = null;
  sdkRoot = "";
  adbSource = "";
  customAdbPath = null;
  customSdkRoot = null;
  rootDir;
  constructor(rootDir) {
    this.rootDir = rootDir || path.resolve(__dirname, "../../..");
  }
  getExeName() {
    return process.platform === "win32" ? "adb.exe" : "adb";
  }
  static isWirelessSerial(serial) {
    return serial.includes(":") || /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(serial) || serial.includes("_adb-tls-connect") || serial.includes("._tcp");
  }
  resolveFromSdkRoot(root) {
    const exeName = this.getExeName();
    const candidates = [path.join(root, "platform-tools", exeName), path.join(root, exeName)];
    for (const cand of candidates) {
      if (fs.existsSync(cand)) return cand;
    }
    return null;
  }
  findExecutableInPath(exeName) {
    const envPath = process.env.PATH || "";
    for (const rawDir of envPath.split(path.delimiter)) {
      const dir = rawDir.trim();
      if (!dir) continue;
      const fullPath = path.join(dir, exeName);
      if (fs.existsSync(fullPath)) return fullPath;
    }
    return null;
  }
  detectAdb() {
    const exeName = this.getExeName();
    const setDetected = (adb, source, sdk) => {
      this.adbPath = adb;
      this.adbSource = source;
      this.sdkRoot = sdk || path.dirname(adb);
      return {
        adbPath: adb,
        sdkRoot: this.sdkRoot,
        isAdbValid: fs.existsSync(adb),
        adbSource: source
      };
    };
    if (this.customAdbPath && fs.existsSync(this.customAdbPath)) {
      return setDetected(this.customAdbPath, "Custom ADB Path");
    }
    if (this.customSdkRoot && fs.existsSync(this.customSdkRoot)) {
      const cand = this.resolveFromSdkRoot(this.customSdkRoot);
      if (cand) return setDetected(cand, "Custom SDK Root", this.customSdkRoot);
    }
    const bundledCandidate = path.join(this.rootDir, "PlatformTools~", exeName);
    if (fs.existsSync(bundledCandidate)) {
      return setDetected(bundledCandidate, "Bundled PlatformTools~");
    }
    const rootAdb = path.join(this.rootDir, exeName);
    if (fs.existsSync(rootAdb)) {
      return setDetected(rootAdb, "Plugin Root");
    }
    const envPluginRoot = process.env.UWD_PLUGIN_ROOT;
    if (envPluginRoot) {
      const envCandidate = path.join(envPluginRoot, "PlatformTools~", exeName);
      if (fs.existsSync(envCandidate)) {
        return setDetected(envCandidate, "UWD_PLUGIN_ROOT PlatformTools~");
      }
    }
    const envSdks = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT].filter(Boolean);
    for (const sdk of envSdks) {
      const cand = this.resolveFromSdkRoot(sdk);
      if (cand) return setDetected(cand, "ANDROID_HOME / ANDROID_SDK_ROOT", sdk);
    }
    if (process.env.LOCALAPPDATA) {
      const localSdkRoot = path.join(process.env.LOCALAPPDATA, "Android", "Sdk");
      const cand = this.resolveFromSdkRoot(localSdkRoot);
      if (cand) return setDetected(cand, "LocalAppData Android SDK", localSdkRoot);
    }
    const unityHubCandidate = this.findAdbInUnityHub();
    if (unityHubCandidate) {
      return setDetected(unityHubCandidate, "Unity Hub Android SDK", path.dirname(path.dirname(unityHubCandidate)));
    }
    const pathAdb = this.findExecutableInPath(exeName);
    if (pathAdb) {
      return setDetected(pathAdb, "System PATH", path.dirname(path.dirname(pathAdb)));
    }
    this.adbPath = exeName;
    this.sdkRoot = "";
    this.adbSource = "Not Found";
    return {
      adbPath: "",
      sdkRoot: "",
      isAdbValid: false,
      adbSource: "Not Found"
    };
  }
  getDetectionInfo(forceRedetect = false) {
    if (forceRedetect || !this.adbPath) {
      return this.detectAdb();
    }
    return {
      adbPath: this.adbPath,
      sdkRoot: this.sdkRoot,
      isAdbValid: fs.existsSync(this.adbPath),
      adbSource: this.adbSource
    };
  }
  setCustomPaths(options) {
    if (options.redetect) {
      this.customAdbPath = null;
      this.customSdkRoot = null;
      this.adbPath = null;
      return this.detectAdb();
    }
    if (options.sdkRoot !== void 0) {
      const trimmed = options.sdkRoot.trim();
      this.customSdkRoot = trimmed || null;
      if (trimmed && !fs.existsSync(trimmed)) {
        throw new Error(`SDK Root folder does not exist: ${trimmed}`);
      }
      if (trimmed && !this.resolveFromSdkRoot(trimmed)) {
        throw new Error(`No ${this.getExeName()} found inside SDK Root '${trimmed}' or its 'platform-tools' folder.`);
      }
      this.customAdbPath = null;
    }
    if (options.adbPath !== void 0) {
      const trimmed = options.adbPath.trim();
      this.customAdbPath = trimmed || null;
      if (trimmed && !fs.existsSync(trimmed)) {
        throw new Error(`ADB executable does not exist: ${trimmed}`);
      }
    }
    this.adbPath = null;
    return this.detectAdb();
  }
  getAdbPath() {
    if (this.adbPath && fs.existsSync(this.adbPath)) {
      return this.adbPath;
    }
    const info = this.detectAdb();
    return info.adbPath || this.getExeName();
  }
  findAaptPath() {
    const aaptNames = process.platform === "win32" ? ["aapt.exe", "aapt2.exe"] : ["aapt", "aapt2"];
    const sdkCandidates = [
      this.customSdkRoot,
      this.sdkRoot,
      process.env.ANDROID_HOME,
      process.env.ANDROID_SDK_ROOT,
      process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Android", "Sdk") : null
    ].filter((s) => Boolean(s && fs.existsSync(s)));
    for (const sdk of sdkCandidates) {
      const buildToolsDir = path.join(sdk, "build-tools");
      if (!fs.existsSync(buildToolsDir)) continue;
      try {
        const versions = fs.readdirSync(buildToolsDir).sort().reverse();
        for (const ver of versions) {
          for (const exe of aaptNames) {
            const candidate = path.join(buildToolsDir, ver, exe);
            if (fs.existsSync(candidate)) return candidate;
          }
        }
      } catch {
      }
    }
    for (const exe of aaptNames) {
      const fromPath = this.findExecutableInPath(exe);
      if (fromPath) return fromPath;
    }
    return null;
  }
  async extractPackageIdFromApk(apkPath) {
    const aaptPath = this.findAaptPath();
    if (!aaptPath || !fs.existsSync(apkPath)) return void 0;
    return new Promise((resolve7) => {
      const proc = (0, import_node_child_process.spawn)(aaptPath, ["dump", "badging", apkPath], { windowsHide: true });
      let stdout = "";
      const timer = setTimeout(() => proc.kill("SIGTERM"), 1e4);
      proc.stdout?.on("data", (chunk) => {
        stdout += chunk.toString("utf8");
      });
      proc.on("error", () => {
        clearTimeout(timer);
        resolve7(void 0);
      });
      proc.on("close", () => {
        clearTimeout(timer);
        const match = stdout.match(/package:\s+name='([^']+)'/);
        resolve7(match ? match[1] : void 0);
      });
    });
  }
  findAdbInUnityHub() {
    const hubDir = "C:\\Program Files\\Unity\\Hub\\Editor";
    if (!fs.existsSync(hubDir)) return null;
    try {
      const versions = fs.readdirSync(hubDir);
      for (const ver of versions.reverse()) {
        const candidate = path.join(
          hubDir,
          ver,
          "Editor",
          "Data",
          "PlaybackEngines",
          "AndroidPlayer",
          "SDK",
          "platform-tools",
          this.getExeName()
        );
        if (fs.existsSync(candidate)) return candidate;
      }
    } catch {
    }
    return null;
  }
  async execAdb(args, options = {}) {
    const adbBin = this.getAdbPath();
    const timeoutMs = options.timeoutMs ?? 6e4;
    return new Promise((resolve7, reject) => {
      const proc = (0, import_node_child_process.spawn)(adbBin, args, {
        windowsHide: true
      });
      let stdout = "";
      let stderr = "";
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        proc.kill("SIGTERM");
      }, timeoutMs);
      proc.stdout?.on("data", (data) => {
        stdout += data.toString("utf8");
      });
      proc.stderr?.on("data", (data) => {
        stderr += data.toString("utf8");
      });
      proc.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
      proc.on("close", (code) => {
        clearTimeout(timer);
        if (timedOut) {
          reject(new Error(`ADB execution timed out after ${timeoutMs}ms: ${args.join(" ")}`));
        } else {
          resolve7({
            stdout,
            stderr,
            exitCode: code ?? 0
          });
        }
      });
    });
  }
  async listDevices() {
    const { stdout } = await this.execAdb(["devices", "-l"]);
    const lines = stdout.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const devices = [];
    for (const line of lines) {
      if (line.startsWith("List of devices")) continue;
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 2) {
        const serial = parts[0];
        const state = parts[1];
        const isWireless = _AdbService.isWirelessSerial(serial);
        let model = "Unknown";
        let product = "";
        let device = "";
        for (let i = 2; i < parts.length; i++) {
          if (parts[i].startsWith("model:")) model = parts[i].substring("model:".length);
          if (parts[i].startsWith("product:")) product = parts[i].substring("product:".length);
          if (parts[i].startsWith("device:")) device = parts[i].substring("device:".length);
        }
        let androidVersion;
        let apiLevel;
        let batteryLevel;
        if (state === "device") {
          try {
            const [modelProp, verProp, apiProp, batteryOut] = await Promise.all([
              model === "Unknown" ? this.execAdb(["-s", serial, "shell", "getprop", "ro.product.model"]) : Promise.resolve({ stdout: model }),
              this.execAdb(["-s", serial, "shell", "getprop", "ro.build.version.release"]),
              this.execAdb(["-s", serial, "shell", "getprop", "ro.build.version.sdk"]),
              this.execAdb(["-s", serial, "shell", "dumpsys", "battery"])
            ]);
            model = modelProp.stdout.trim() || model;
            androidVersion = verProp.stdout.trim() || void 0;
            apiLevel = apiProp.stdout.trim() || void 0;
            const batteryMatch = batteryOut.stdout.match(/level:\s*(\d+)/i);
            if (batteryMatch) {
              batteryLevel = parseInt(batteryMatch[1], 10);
            }
          } catch {
          }
        }
        devices.push({
          serial,
          state,
          isWireless,
          model,
          product,
          device,
          androidVersion,
          apiLevel,
          batteryLevel
        });
      }
    }
    return devices;
  }
  async usbToWireless(timeoutSeconds = 15) {
    let usbSerial = null;
    let model = "Unknown";
    const startTime = Date.now();
    const maxWaitMs = timeoutSeconds * 1e3;
    while (Date.now() - startTime < maxWaitMs) {
      const devices = await this.listDevices();
      const usbDev = devices.find((d) => !d.isWireless && d.state === "device");
      if (usbDev) {
        usbSerial = usbDev.serial;
        model = usbDev.model;
        break;
      }
      await new Promise((res) => setTimeout(res, 1e3));
    }
    if (!usbSerial) {
      return {
        success: false,
        message: `No USB-connected Android device detected within ${timeoutSeconds}s. Please ensure USB debugging is enabled on your phone and plugged into your PC.`
      };
    }
    let deviceIp = null;
    try {
      const ipOut = await this.execAdb(["-s", usbSerial, "shell", "ip", "-f", "inet", "addr", "show", "wlan0"]);
      const match = ipOut.stdout.match(/inet\s+([0-9\.]+)\//);
      if (match) {
        deviceIp = match[1];
      }
    } catch {
    }
    if (!deviceIp) {
      try {
        const routeOut = await this.execAdb(["-s", usbSerial, "shell", "ip", "route"]);
        const match = routeOut.stdout.match(/src\s+([0-9\.]+)/);
        if (match) {
          deviceIp = match[1];
        }
      } catch {
      }
    }
    if (!deviceIp) {
      return {
        success: false,
        message: `Detected device '${model}' (${usbSerial}), but could not determine its Wi-Fi IP address. Ensure Wi-Fi is connected on the device.`,
        serial: usbSerial,
        model
      };
    }
    await this.execAdb(["-s", usbSerial, "tcpip", "5555"]);
    await new Promise((res) => setTimeout(res, 2e3));
    const connectTarget = `${deviceIp}:5555`;
    const connectOut = await this.execAdb(["connect", connectTarget]);
    const isConnected = connectOut.stdout.includes("connected to") || connectOut.stdout.includes("already connected");
    if (isConnected) {
      return {
        success: true,
        message: `Successfully switched '${model}' to wireless mode! Connected to ${connectTarget}. You can now unplug the USB cable.`,
        serial: connectTarget,
        ip: deviceIp,
        model
      };
    } else {
      return {
        success: false,
        message: `TCP/IP port 5555 enabled on '${model}', but 'adb connect ${connectTarget}' returned: ${connectOut.stdout.trim() || connectOut.stderr.trim()}. Verify PC and phone share the exact same Wi-Fi subnet.`,
        serial: usbSerial,
        ip: deviceIp,
        model
      };
    }
  }
  async pairDevice(ip, port, code) {
    const target = `${ip}:${port}`;
    try {
      const result = await this.execAdb(["pair", target, code], { timeoutMs: 15e3 });
      const text = `${result.stdout}
${result.stderr}`;
      if (text.includes("Successfully paired")) {
        return {
          success: true,
          ip,
          message: `Successfully paired with ${target}. Next, look at 'IP address & Port' on your Android device and connect using that port.`
        };
      } else {
        return {
          success: false,
          ip,
          message: `Pairing with ${target} failed: ${text.trim()}`
        };
      }
    } catch (err) {
      return {
        success: false,
        ip,
        message: `Pairing error: ${err.message}`
      };
    }
  }
  async connectDevice(ip, port = 5555) {
    const fullAddress = ip.includes(":") ? ip : `${ip}:${port}`;
    try {
      const result = await this.execAdb(["connect", fullAddress]);
      const text = `${result.stdout}
${result.stderr}`;
      const isConnected = text.includes("connected to") || text.includes("already connected");
      return {
        success: isConnected,
        message: text.trim() || (isConnected ? `Connected to ${fullAddress}` : `Failed to connect to ${fullAddress}`),
        fullAddress
      };
    } catch (err) {
      return {
        success: false,
        message: `Connection error: ${err.message}`,
        fullAddress
      };
    }
  }
  async disconnectDevice(target) {
    try {
      const args = target ? ["disconnect", target] : ["disconnect"];
      const result = await this.execAdb(args);
      return {
        success: true,
        message: result.stdout.trim() || "Disconnected."
      };
    } catch (err) {
      return {
        success: false,
        message: `Disconnect error: ${err.message}`
      };
    }
  }
  async captureLogcat(options = {}) {
    const { deviceId, filter, maxLines = 100, clearBefore } = options;
    if (clearBefore) {
      const clearArgs = deviceId ? ["-s", deviceId, "logcat", "-c"] : ["logcat", "-c"];
      await this.execAdb(clearArgs).catch(() => {
      });
    }
    const args = deviceId ? ["-s", deviceId, "logcat", "-d", "-v", "time"] : ["logcat", "-d", "-v", "time"];
    const { stdout } = await this.execAdb(args, { timeoutMs: 15e3 });
    let lines = stdout.split(/\r?\n/);
    if (filter) {
      const regex = new RegExp(filter, "i");
      lines = lines.filter((l) => regex.test(l));
    }
    return lines.slice(-maxLines).join("\n");
  }
  async takeScreenshot(deviceId, destinationPath, includeBase64 = false) {
    const adbBin = this.getAdbPath();
    const finalPath = destinationPath || path.join(os.tmpdir(), `screenshot-${Date.now()}.png`);
    const dir = path.dirname(finalPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return new Promise((resolve7, reject) => {
      const args = deviceId ? ["-s", deviceId, "exec-out", "screencap", "-p"] : ["exec-out", "screencap", "-p"];
      const proc = (0, import_node_child_process.spawn)(adbBin, args, { windowsHide: true });
      const chunks = [];
      let stderr = "";
      proc.stdout.on("data", (chunk) => chunks.push(chunk));
      proc.stderr.on("data", (chunk) => {
        stderr += chunk.toString("utf8");
      });
      proc.on("error", (err) => reject(err));
      proc.on("close", (code) => {
        const buf = Buffer.concat(chunks);
        if ((code ?? 0) !== 0 || buf.length === 0) {
          resolve7({
            success: false,
            path: finalPath,
            sizeBytes: buf.length,
            error: stderr.trim() || `screencap exited with code ${code}`
          });
          return;
        }
        fs.writeFileSync(finalPath, buf);
        const result = {
          success: true,
          path: finalPath,
          sizeBytes: buf.length
        };
        if (includeBase64 && buf.length <= 6 * 1024 * 1024) {
          result.previewDataUrl = `data:image/png;base64,${buf.toString("base64")}`;
        }
        resolve7(result);
      });
    });
  }
};

// mcp-server/src/services/unity-service.ts
var import_node_child_process2 = require("node:child_process");
var fs3 = __toESM(require("node:fs"), 1);
var path3 = __toESM(require("node:path"), 1);
var import_node_url2 = require("node:url");

// mcp-server/src/utils/path-helpers.ts
var fs2 = __toESM(require("node:fs"), 1);
var path2 = __toESM(require("node:path"), 1);
var IGNORED_SEARCH_DIRS = /* @__PURE__ */ new Set([
  "node_modules",
  ".git",
  ".gradle",
  "Library",
  "Temp",
  "Logs",
  "obj",
  "bin"
]);
function sanitizeProductName(name, fallback = "App") {
  const cleaned = name.replace(/[^\w\-]/g, "");
  return cleaned || fallback;
}
function resolveBuildOutputPath(rawOutputPath, defaultDir, productName, extension) {
  const safeName = sanitizeProductName(productName);
  const trimmed = rawOutputPath?.trim();
  if (!trimmed) {
    return path2.join(defaultDir, `${safeName}.${extension}`);
  }
  const normalized = path2.resolve(trimmed);
  const endsWithSeparator = /[\\/]+$/.test(trimmed);
  const existsAsDirectory = fs2.existsSync(normalized) && fs2.statSync(normalized).isDirectory();
  const ext = path2.extname(normalized).toLowerCase();
  if (endsWithSeparator || existsAsDirectory || !ext) {
    return path2.join(normalized, `${safeName}.${extension}`);
  }
  if (ext === ".apk" || ext === ".aab") {
    if (ext !== `.${extension}`) {
      return normalized.slice(0, -ext.length) + `.${extension}`;
    }
    return normalized;
  }
  return `${normalized}.${extension}`;
}
function findNewestFile(rootDir, predicate, maxDepth = 4) {
  if (!fs2.existsSync(rootDir)) return null;
  let newest = null;
  const walk = (dir, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs2.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_SEARCH_DIRS.has(entry.name)) {
          walk(path2.join(dir, entry.name), depth + 1);
        }
        continue;
      }
      if (!entry.isFile()) continue;
      const fullPath = path2.join(dir, entry.name);
      if (!predicate(entry.name, fullPath)) continue;
      try {
        const stat = fs2.statSync(fullPath);
        if (!newest || stat.mtimeMs > newest.mtime) {
          newest = { path: fullPath, mtime: stat.mtimeMs };
        }
      } catch {
      }
    }
  };
  const rootStat = fs2.statSync(rootDir);
  if (rootStat.isFile()) {
    return predicate(path2.basename(rootDir), rootDir) ? rootDir : null;
  }
  walk(rootDir, 0);
  return newest ? newest.path : null;
}

// mcp-server/src/services/unity-service.ts
var import_meta2 = {};
function getSafeDirname2() {
  try {
    if (typeof import_meta2?.url === "string") {
      return path3.dirname((0, import_node_url2.fileURLToPath)(import_meta2.url));
    }
  } catch {
  }
  return process.cwd();
}
var __dirname2 = getSafeDirname2();
var UnityService = class {
  rootPackagePath;
  constructor(rootPackagePath) {
    this.rootPackagePath = rootPackagePath || path3.resolve(__dirname2, "../../..");
  }
  getUnityHubEditorDir() {
    const appData = process.env.APPDATA;
    if (appData) {
      const secondaryFile = path3.join(appData, "UnityHub", "secondaryInstallPath.json");
      if (fs3.existsSync(secondaryFile)) {
        try {
          const parsed = JSON.parse(fs3.readFileSync(secondaryFile, "utf8"));
          if (typeof parsed === "string" && fs3.existsSync(parsed)) {
            return parsed;
          }
        } catch {
        }
      }
    }
    return "C:\\Program Files\\Unity\\Hub\\Editor";
  }
  getUnityEnvironment(preferredVersion) {
    const unityHubDir = this.getUnityHubEditorDir();
    const detectedUnityVersions = [];
    if (fs3.existsSync(unityHubDir)) {
      try {
        for (const ver of fs3.readdirSync(unityHubDir)) {
          const exe = path3.join(unityHubDir, ver, "Editor", "Unity.exe");
          if (fs3.existsSync(exe)) {
            detectedUnityVersions.push(ver);
          }
        }
      } catch {
      }
    }
    detectedUnityVersions.sort().reverse();
    let defaultUnityExe = null;
    if (preferredVersion && detectedUnityVersions.includes(preferredVersion)) {
      defaultUnityExe = path3.join(unityHubDir, preferredVersion, "Editor", "Unity.exe");
    } else if (detectedUnityVersions.length > 0) {
      defaultUnityExe = path3.join(unityHubDir, detectedUnityVersions[0], "Editor", "Unity.exe");
    }
    return {
      unityHubDir,
      detectedUnityVersions,
      defaultUnityExe
    };
  }
  async inspectProject(projectPath) {
    const absPath = path3.resolve(projectPath);
    const assetsDir = path3.join(absPath, "Assets");
    const projectSettingsDir = path3.join(absPath, "ProjectSettings");
    const packagesManifest = path3.join(absPath, "Packages", "manifest.json");
    const isValid = fs3.existsSync(assetsDir) && fs3.statSync(assetsDir).isDirectory() && (fs3.existsSync(projectSettingsDir) || fs3.existsSync(packagesManifest)) && !fs3.existsSync(path3.join(absPath, "pubspec.yaml"));
    let unityVersion = "Unknown";
    let productName = "UnityGame";
    let packageId;
    let hasDeployerPackage = false;
    const scenesInBuild = [];
    let manifestDependencies;
    const lockfilePath = path3.join(absPath, "Temp", "UnityLockfile");
    const isEditorOpen = fs3.existsSync(lockfilePath);
    if (isValid) {
      const versionFile = path3.join(absPath, "ProjectSettings", "ProjectVersion.txt");
      if (fs3.existsSync(versionFile)) {
        const content = fs3.readFileSync(versionFile, "utf8");
        const match = content.match(/m_EditorVersion:\s*(.+)/);
        if (match) unityVersion = match[1].trim();
      }
      const settingsFile = path3.join(absPath, "ProjectSettings", "ProjectSettings.asset");
      if (fs3.existsSync(settingsFile)) {
        const content = fs3.readFileSync(settingsFile, "utf8");
        const prodMatch = content.match(/productName:\s*(.+)/);
        if (prodMatch) productName = prodMatch[1].trim();
        const pkgMatch = content.match(/Android:\s*([a-zA-Z0-9_\.]+)/);
        if (pkgMatch) {
          packageId = pkgMatch[1].trim();
        } else {
          const appMatch = content.match(/applicationIdentifier:\s*(.+)/);
          if (appMatch) packageId = appMatch[1].trim();
        }
      }
      const buildSettings = path3.join(absPath, "ProjectSettings", "EditorBuildSettings.asset");
      if (fs3.existsSync(buildSettings)) {
        const content = fs3.readFileSync(buildSettings, "utf8");
        const sceneMatches = content.matchAll(/path:\s*(Assets\/[^\r\n]+\.unity)/g);
        for (const m of sceneMatches) {
          scenesInBuild.push(m[1].trim());
        }
      }
      const manifestPath = path3.join(absPath, "Packages", "manifest.json");
      if (fs3.existsSync(manifestPath)) {
        try {
          const manifestJson = JSON.parse(fs3.readFileSync(manifestPath, "utf8"));
          manifestDependencies = manifestJson.dependencies || {};
          if (manifestJson.dependencies && (manifestJson.dependencies["com.universal.wireless-android-deployer"] || manifestJson.dependencies["com.bhavesh.wirelessdeployer"])) {
            hasDeployerPackage = true;
          }
        } catch {
        }
      }
      const scriptInEditor = path3.join(absPath, "Assets", "Editor", "UniversalWirelessAndroidDeployer.cs");
      if (fs3.existsSync(scriptInEditor)) {
        hasDeployerPackage = true;
      }
    }
    const safeProductName = sanitizeProductName(productName, "UnityGame");
    const defaultApkPath = path3.join(absPath, "Builds", `${safeProductName}.apk`);
    const defaultAabPath = path3.join(absPath, "Builds", `${safeProductName}.aab`);
    return {
      projectPath: absPath,
      projectType: isValid ? "unity" : "unknown",
      isValidProject: isValid,
      isValidUnityProject: isValid,
      buildSystemLabel: isValid ? `Unity ${unityVersion}` : "Unknown",
      unityVersion,
      productName,
      packageId,
      isEditorOpen,
      hasDeployerPackage,
      buildTarget: "Android",
      scenesInBuild,
      defaultApkPath,
      defaultApkExists: isValid && fs3.existsSync(defaultApkPath),
      defaultAabPath,
      defaultAabExists: isValid && fs3.existsSync(defaultAabPath),
      manifestDependencies
    };
  }
  async listUnityHubProjects() {
    const appData = process.env.APPDATA;
    if (!appData) return [];
    const hubProjectsFile = path3.join(appData, "UnityHub", "projects-v1.json");
    if (!fs3.existsSync(hubProjectsFile)) return [];
    try {
      const data = JSON.parse(fs3.readFileSync(hubProjectsFile, "utf8"));
      const projects = [];
      if (data && data.data) {
        for (const key of Object.keys(data.data)) {
          const item = data.data[key];
          const pPath = item.path || item.projectPath;
          if (pPath && fs3.existsSync(pPath)) {
            projects.push({
              name: path3.basename(pPath),
              path: pPath,
              version: item.version,
              projectType: "unity"
            });
          }
        }
      }
      return projects;
    } catch {
      return [];
    }
  }
  async findUnityExecutable(preferredVersion) {
    return this.getUnityEnvironment(preferredVersion).defaultUnityExe;
  }
  async installToProject(targetProjectPath) {
    const absTarget = path3.resolve(targetProjectPath);
    if (!fs3.existsSync(path3.join(absTarget, "Assets"))) {
      return {
        success: false,
        message: `Directory '${absTarget}' is not a valid Unity project (missing Assets folder).`
      };
    }
    const manifestPath = path3.join(absTarget, "Packages", "manifest.json");
    if (!fs3.existsSync(manifestPath)) {
      return {
        success: false,
        message: `Packages/manifest.json not found in '${absTarget}'.`
      };
    }
    const legacyCs = path3.join(absTarget, "Assets", "Editor", "UniversalWirelessAndroidDeployer.cs");
    if (fs3.existsSync(legacyCs)) {
      try {
        fs3.unlinkSync(legacyCs);
        const legacyMeta = `${legacyCs}.meta`;
        if (fs3.existsSync(legacyMeta)) fs3.unlinkSync(legacyMeta);
      } catch {
      }
    }
    try {
      const manifestContent = JSON.parse(fs3.readFileSync(manifestPath, "utf8"));
      if (!manifestContent.dependencies) {
        manifestContent.dependencies = {};
      }
      const packageUri = `file:${this.rootPackagePath.replace(/\\/g, "/")}`;
      manifestContent.dependencies["com.universal.wireless-android-deployer"] = packageUri;
      fs3.writeFileSync(manifestPath, JSON.stringify(manifestContent, null, 2), "utf8");
      return {
        success: true,
        message: `Successfully registered Universal Wireless Android Deployer in '${path3.join(absTarget, "Packages", "manifest.json")}': "com.universal.wireless-android-deployer": "${packageUri}"`
      };
    } catch (err) {
      return {
        success: false,
        message: `Failed to update manifest.json: ${err.message}`
      };
    }
  }
  async buildAndroid(options) {
    const info = await this.inspectProject(options.projectPath);
    if (!info.isValidUnityProject) {
      throw new Error(`Invalid Unity project path: ${options.projectPath}`);
    }
    if (info.isEditorOpen) {
      throw new Error(
        `Unity Editor is currently OPEN with project '${info.projectPath}' (Temp/UnityLockfile exists). Please close the Unity Editor window to allow batchmode build without lock collisions.`
      );
    }
    if (!info.hasDeployerPackage) {
      await this.installToProject(info.projectPath);
    }
    const unityExe = options.unityExe || await this.findUnityExecutable(info.unityVersion);
    if (!unityExe || !fs3.existsSync(unityExe)) {
      throw new Error(`Unity.exe not found on system. Looked in Unity Hub for version ${info.unityVersion}.`);
    }
    const extension = options.buildAppBundle ? "aab" : "apk";
    const outputPath = resolveBuildOutputPath(
      options.outputPath,
      path3.join(info.projectPath, "Builds"),
      info.productName,
      extension
    );
    const outDir = path3.dirname(outputPath);
    if (!fs3.existsSync(outDir)) {
      fs3.mkdirSync(outDir, { recursive: true });
    }
    const logPath = path3.join(info.projectPath, "Temp", "AndroidBuild.log");
    const logDir = path3.dirname(logPath);
    if (!fs3.existsSync(logDir)) {
      fs3.mkdirSync(logDir, { recursive: true });
    }
    const args = [
      "-batchmode",
      "-quit",
      "-projectPath",
      info.projectPath,
      "-executeMethod",
      "UniversalWirelessDeployment.UniversalWirelessAndroidDeployer.BuildAndroidFromCommandLine",
      "-customBuildPath",
      outputPath,
      "-logFile",
      logPath
    ];
    if (options.development) args.push("-developmentBuild");
    if (options.allowDebugging) args.push("-allowDebugging");
    if (options.buildAppBundle) args.push("-buildAppBundle");
    const startTime = Date.now();
    return new Promise((resolve7) => {
      const proc = (0, import_node_child_process2.spawn)(unityExe, args, { windowsHide: true });
      proc.on("close", (code) => {
        const durationSeconds = Math.round((Date.now() - startTime) / 1e3);
        const success = code === 0 && fs3.existsSync(outputPath);
        let errorOutput;
        if (!success && fs3.existsSync(logPath)) {
          const logContent = fs3.readFileSync(logPath, "utf8");
          const lines = logContent.split(/\r?\n/);
          errorOutput = lines.slice(-40).join("\n");
        }
        resolve7({
          success,
          outputPath,
          logPath,
          durationSeconds,
          projectType: "unity",
          errorOutput
        });
      });
    });
  }
};

// mcp-server/src/services/android-project-service.ts
var import_node_child_process3 = require("node:child_process");
var fs4 = __toESM(require("node:fs"), 1);
var os2 = __toESM(require("node:os"), 1);
var path4 = __toESM(require("node:path"), 1);
var AndroidProjectService = class {
  getDefaultWorkspaceRoots() {
    const roots = [
      process.env.ANDROID_PROJECTS_DIR,
      "D:\\android",
      "D:\\AndroidProjects",
      path4.join(os2.homedir(), "AndroidStudioProjects")
    ].filter((r) => Boolean(r && fs4.existsSync(r)));
    return [...new Set(roots.map((r) => path4.resolve(r)))];
  }
  findJavaHome() {
    const envJavaHome = process.env.JAVA_HOME;
    if (envJavaHome && fs4.existsSync(path4.join(envJavaHome, "bin", this.javaExeName()))) {
      return envJavaHome;
    }
    const candidates = [];
    const msJdkDir = "C:\\Program Files\\Microsoft";
    if (fs4.existsSync(msJdkDir)) {
      try {
        const jdks = fs4.readdirSync(msJdkDir).filter((name) => /^jdk-(17|21|23|25)/i.test(name)).sort((a, b) => {
          const score = (n) => n.startsWith("jdk-21") ? 3 : n.startsWith("jdk-17") ? 2 : 1;
          return score(b) - score(a);
        });
        for (const jdk of jdks) {
          candidates.push(path4.join(msJdkDir, jdk));
        }
      } catch {
      }
    }
    candidates.push(
      "C:\\Program Files\\Android\\Android Studio\\jbr",
      "C:\\Program Files\\Java\\jdk-21",
      "C:\\Program Files\\Java\\jdk-17"
    );
    for (const cand of candidates) {
      if (fs4.existsSync(path4.join(cand, "bin", this.javaExeName()))) {
        return cand;
      }
    }
    return null;
  }
  findFlutterExecutable() {
    const exeName = process.platform === "win32" ? "flutter.bat" : "flutter";
    const envPath = process.env.PATH || "";
    for (const rawDir of envPath.split(path4.delimiter)) {
      const dir = rawDir.trim();
      if (!dir) continue;
      const cand = path4.join(dir, exeName);
      if (fs4.existsSync(cand)) return cand;
    }
    const directCandidates = [
      process.env.FLUTTER_ROOT ? path4.join(process.env.FLUTTER_ROOT, "bin", exeName) : "",
      path4.join("D:\\android\\Flutter\\flutter\\bin", exeName),
      path4.join("C:\\src\\flutter\\bin", exeName),
      path4.join("C:\\flutter\\bin", exeName)
    ].filter(Boolean);
    for (const cand of directCandidates) {
      if (fs4.existsSync(cand)) return cand;
    }
    return null;
  }
  javaExeName() {
    return process.platform === "win32" ? "java.exe" : "java";
  }
  hasGradleFiles(dir) {
    return fs4.existsSync(path4.join(dir, "build.gradle")) || fs4.existsSync(path4.join(dir, "build.gradle.kts")) || fs4.existsSync(path4.join(dir, "settings.gradle")) || fs4.existsSync(path4.join(dir, "settings.gradle.kts"));
  }
  hasGradleWrapper(dir) {
    const wrapperName = process.platform === "win32" ? "gradlew.bat" : "gradlew";
    return fs4.existsSync(path4.join(dir, wrapperName));
  }
  isFlutterSdkDir(dir) {
    return fs4.existsSync(path4.join(dir, "bin", "flutter.bat")) || fs4.existsSync(path4.join(dir, "flutter", "bin", "flutter.bat")) || fs4.existsSync(path4.join(dir, "packages", "flutter_tools"));
  }
  detectAppModule(gradleRoot) {
    const commonModules = ["app", "launcher", "mobile", "androidApp"];
    for (const mod of commonModules) {
      const modDir = path4.join(gradleRoot, mod);
      if (fs4.existsSync(path4.join(modDir, "build.gradle.kts")) || fs4.existsSync(path4.join(modDir, "build.gradle"))) {
        return mod;
      }
    }
    for (const settingsName of ["settings.gradle.kts", "settings.gradle"]) {
      const settingsPath = path4.join(gradleRoot, settingsName);
      if (!fs4.existsSync(settingsPath)) continue;
      const content = fs4.readFileSync(settingsPath, "utf8");
      const matches = content.matchAll(/include\s*\(?\s*["']:([a-zA-Z0-9_\-]+)["']/g);
      for (const m of matches) {
        const mod = m[1];
        const buildKts = path4.join(gradleRoot, mod, "build.gradle.kts");
        const buildGroovy = path4.join(gradleRoot, mod, "build.gradle");
        for (const f of [buildKts, buildGroovy]) {
          if (fs4.existsSync(f)) {
            const text = fs4.readFileSync(f, "utf8");
            if (text.includes("com.android.application")) {
              return mod;
            }
          }
        }
      }
    }
    return "app";
  }
  resolveGradleLocation(absPath) {
    const detectedTargets = [];
    const hasCapacitorConfig = fs4.existsSync(path4.join(absPath, "capacitor.config.ts")) || fs4.existsSync(path4.join(absPath, "capacitor.config.json"));
    const nativeDir = path4.join(absPath, "android-native");
    const androidDir = path4.join(absPath, "android");
    if (fs4.existsSync(nativeDir) && this.hasGradleFiles(nativeDir)) {
      detectedTargets.push({
        label: "Native Android (android-native)",
        path: nativeDir,
        projectType: "android-gradle"
      });
    }
    if (fs4.existsSync(androidDir) && this.hasGradleFiles(androidDir)) {
      detectedTargets.push({
        label: hasCapacitorConfig ? "Capacitor Android (android)" : "Android Module (android)",
        path: androidDir,
        projectType: hasCapacitorConfig ? "capacitor" : "android-gradle"
      });
    }
    if (this.hasGradleWrapper(absPath) && this.hasGradleFiles(absPath)) {
      const parentHasCapacitor = hasCapacitorConfig || path4.basename(absPath).toLowerCase() === "android" && (fs4.existsSync(path4.join(absPath, "..", "capacitor.config.ts")) || fs4.existsSync(path4.join(absPath, "..", "capacitor.config.json")));
      return {
        gradleRoot: absPath,
        projectType: parentHasCapacitor ? "capacitor" : "android-gradle",
        hasGradleWrapper: true,
        appModule: this.detectAppModule(absPath),
        detectedTargets
      };
    }
    if (detectedTargets.length > 0) {
      const preferred = detectedTargets[0];
      return {
        gradleRoot: preferred.path,
        projectType: preferred.projectType,
        hasGradleWrapper: this.hasGradleWrapper(preferred.path),
        appModule: this.detectAppModule(preferred.path),
        detectedTargets
      };
    }
    if (this.hasGradleFiles(absPath)) {
      return {
        gradleRoot: absPath,
        projectType: "android-gradle",
        hasGradleWrapper: false,
        appModule: this.detectAppModule(absPath),
        detectedTargets
      };
    }
    return null;
  }
  readGradleMetadata(gradleRoot, appModule, fallbackPath) {
    let productName = path4.basename(fallbackPath);
    let packageId;
    let gradleVersion;
    let hasReleaseSigning = false;
    let isKotlinDsl = fs4.existsSync(path4.join(gradleRoot, "build.gradle.kts"));
    const wrapperProps = path4.join(gradleRoot, "gradle", "wrapper", "gradle-wrapper.properties");
    if (fs4.existsSync(wrapperProps)) {
      const content = fs4.readFileSync(wrapperProps, "utf8");
      const m = content.match(/gradle-([0-9]+\.[0-9]+(?:\.[0-9]+)?)-/);
      if (m) gradleVersion = m[1];
    }
    for (const file of ["settings.gradle.kts", "settings.gradle"]) {
      const fPath = path4.join(gradleRoot, file);
      if (fs4.existsSync(fPath)) {
        const content = fs4.readFileSync(fPath, "utf8");
        const m = content.match(/rootProject\.name\s*=\s*["']([^"']+)["']/);
        if (m) {
          productName = m[1].trim();
          break;
        }
      }
    }
    for (const capParent of [fallbackPath, path4.resolve(gradleRoot, "..")]) {
      const capJson = path4.join(capParent, "capacitor.config.json");
      if (fs4.existsSync(capJson)) {
        try {
          const parsed = JSON.parse(fs4.readFileSync(capJson, "utf8"));
          if (parsed.appName) productName = parsed.appName;
          if (parsed.appId && !packageId) packageId = parsed.appId;
        } catch {
        }
      }
      const capTs = path4.join(capParent, "capacitor.config.ts");
      if (fs4.existsSync(capTs)) {
        const content = fs4.readFileSync(capTs, "utf8");
        const nameMatch = content.match(/appName\s*:\s*['"]([^'"]+)['"]/);
        const idMatch = content.match(/appId\s*:\s*['"]([^'"]+)['"]/);
        if (nameMatch) productName = nameMatch[1].trim();
        if (idMatch && !packageId) packageId = idMatch[1].trim();
      }
    }
    const stringsPath = path4.join(gradleRoot, appModule, "src", "main", "res", "values", "strings.xml");
    if (fs4.existsSync(stringsPath)) {
      const content = fs4.readFileSync(stringsPath, "utf8");
      const m = content.match(/<string\s+name=["']app_name["'][^>]*>([^<]+)<\/string>/);
      if (m && m[1].trim()) {
        productName = m[1].trim().replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
      }
    }
    for (const buildFile of ["build.gradle.kts", "build.gradle"]) {
      const bPath = path4.join(gradleRoot, appModule, buildFile);
      if (!fs4.existsSync(bPath)) continue;
      if (buildFile.endsWith(".kts")) isKotlinDsl = true;
      const content = fs4.readFileSync(bPath, "utf8");
      const appIdMatch = content.match(/applicationId\s*=?\s*["']([^"']+)["']/);
      if (appIdMatch) {
        packageId = appIdMatch[1].trim();
      } else if (!packageId) {
        const nsMatch = content.match(/namespace\s*=?\s*["']([^"']+)["']/);
        if (nsMatch) packageId = nsMatch[1].trim();
      }
      if (fs4.existsSync(path4.join(gradleRoot, "keystore.properties")) || fs4.existsSync(path4.join(gradleRoot, appModule, "keystore.properties"))) {
        hasReleaseSigning = true;
      }
      break;
    }
    if (!packageId) {
      const manifestPath = path4.join(gradleRoot, appModule, "src", "main", "AndroidManifest.xml");
      if (fs4.existsSync(manifestPath)) {
        const content = fs4.readFileSync(manifestPath, "utf8");
        const m = content.match(/package\s*=\s*["']([^"']+)["']/);
        if (m) packageId = m[1].trim();
      }
    }
    const dslLabel = isKotlinDsl ? "Gradle (Kotlin DSL)" : "Gradle (Groovy)";
    const buildSystemLabel = gradleVersion ? `${dslLabel} ${gradleVersion}` : dslLabel;
    return {
      productName,
      packageId,
      gradleVersion,
      hasReleaseSigning,
      buildSystemLabel
    };
  }
  findBuiltArtifact(searchDirs, ext) {
    let best = null;
    for (const dir of searchDirs) {
      if (!fs4.existsSync(dir)) continue;
      const found = findNewestFile(
        dir,
        (fileName) => fileName.toLowerCase().endsWith(ext),
        5
      );
      if (!found) continue;
      try {
        const stat = fs4.statSync(found);
        const isUnsigned = path4.basename(found).toLowerCase().includes("-unsigned");
        const signedScore = isUnsigned ? 0 : 1;
        if (!best || signedScore > best.signedScore || signedScore === best.signedScore && stat.mtimeMs > best.mtime) {
          best = { path: found, mtime: stat.mtimeMs, signedScore };
        }
      } catch {
      }
    }
    return best ? best.path : null;
  }
  async listAndroidProjects() {
    const results = [];
    const seen = /* @__PURE__ */ new Set();
    for (const root of this.getDefaultWorkspaceRoots()) {
      let entries;
      try {
        entries = fs4.readdirSync(root, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const projPath = path4.join(root, entry.name);
        if (this.isFlutterSdkDir(projPath)) continue;
        const info = await this.inspectAndroidProject(projPath);
        if (!info.isValidProject) continue;
        const norm = info.projectPath.toLowerCase();
        if (seen.has(norm)) continue;
        seen.add(norm);
        results.push({
          name: info.productName || entry.name,
          path: info.projectPath,
          version: info.buildSystemLabel,
          projectType: info.projectType
        });
      }
    }
    return results.sort((a, b) => a.name.localeCompare(b.name));
  }
  async inspectAndroidProject(projectPath) {
    const absPath = path4.resolve(projectPath);
    if (!fs4.existsSync(absPath) || !fs4.statSync(absPath).isDirectory() || this.isFlutterSdkDir(absPath)) {
      return this.invalidProjectInfo(absPath);
    }
    const pubspecPath = path4.join(absPath, "pubspec.yaml");
    const flutterAndroidDir = path4.join(absPath, "android");
    if (fs4.existsSync(pubspecPath) && fs4.existsSync(flutterAndroidDir) && this.hasGradleFiles(flutterAndroidDir)) {
      const pubspec = fs4.readFileSync(pubspecPath, "utf8");
      const nameMatch = pubspec.match(/^name:\s*([^\r\n#]+)/m);
      const verMatch = pubspec.match(/^version:\s*([^\r\n#]+)/m);
      const rawName = nameMatch ? nameMatch[1].trim() : path4.basename(absPath);
      if (rawName === "flutter" && fs4.existsSync(path4.join(absPath, "packages", "flutter_tools"))) {
        return this.invalidProjectInfo(absPath);
      }
      const meta2 = this.readGradleMetadata(flutterAndroidDir, "app", absPath);
      const productName = meta2.productName !== "android" ? meta2.productName : rawName;
      const safeName2 = sanitizeProductName(productName);
      const existingApk2 = this.findBuiltArtifact(
        [
          path4.join(absPath, "build", "app", "outputs", "flutter-apk"),
          path4.join(absPath, "build", "app", "outputs", "apk")
        ],
        ".apk"
      );
      const existingAab2 = this.findBuiltArtifact(
        [path4.join(absPath, "build", "app", "outputs", "bundle")],
        ".aab"
      );
      const defaultApkPath2 = existingApk2 || path4.join(absPath, "Builds", `${safeName2}.apk`);
      const defaultAabPath2 = existingAab2 || path4.join(absPath, "Builds", `${safeName2}.aab`);
      return {
        projectPath: absPath,
        projectType: "flutter",
        isValidProject: true,
        isValidUnityProject: false,
        buildSystemLabel: verMatch ? `Flutter (${verMatch[1].trim()})` : "Flutter Android",
        unityVersion: "N/A (Flutter)",
        productName,
        packageId: meta2.packageId,
        isEditorOpen: false,
        hasDeployerPackage: false,
        buildTarget: "Android",
        scenesInBuild: [],
        defaultApkPath: defaultApkPath2,
        defaultApkExists: fs4.existsSync(defaultApkPath2),
        defaultAabPath: defaultAabPath2,
        defaultAabExists: fs4.existsSync(defaultAabPath2),
        gradleProjectPath: flutterAndroidDir,
        hasGradleWrapper: this.hasGradleWrapper(flutterAndroidDir),
        gradleVersion: meta2.gradleVersion,
        appModule: "app",
        hasReleaseSigning: meta2.hasReleaseSigning
      };
    }
    const gradleLoc = this.resolveGradleLocation(absPath);
    if (!gradleLoc) {
      return this.invalidProjectInfo(absPath);
    }
    const meta = this.readGradleMetadata(gradleLoc.gradleRoot, gradleLoc.appModule, absPath);
    const safeName = sanitizeProductName(meta.productName);
    const moduleOutputs = path4.join(gradleLoc.gradleRoot, gradleLoc.appModule, "build", "outputs");
    const existingApk = this.findBuiltArtifact(
      [
        path4.join(moduleOutputs, "apk", "debug"),
        path4.join(moduleOutputs, "apk", "release"),
        path4.join(moduleOutputs, "apk")
      ],
      ".apk"
    );
    const existingAab = this.findBuiltArtifact(
      [
        path4.join(moduleOutputs, "bundle", "release"),
        path4.join(moduleOutputs, "bundle", "debug"),
        path4.join(moduleOutputs, "bundle")
      ],
      ".aab"
    );
    const defaultApkPath = existingApk || path4.join(gradleLoc.gradleRoot, "Builds", `${safeName}.apk`);
    const defaultAabPath = existingAab || path4.join(gradleLoc.gradleRoot, "Builds", `${safeName}.aab`);
    const labelPrefix = gradleLoc.projectType === "capacitor" ? "Capacitor " : "";
    return {
      projectPath: absPath,
      projectType: gradleLoc.projectType,
      isValidProject: true,
      isValidUnityProject: false,
      buildSystemLabel: `${labelPrefix}${meta.buildSystemLabel}`,
      unityVersion: `N/A (${labelPrefix}${meta.buildSystemLabel})`,
      productName: meta.productName,
      packageId: meta.packageId,
      isEditorOpen: false,
      hasDeployerPackage: false,
      buildTarget: "Android",
      scenesInBuild: [],
      defaultApkPath,
      defaultApkExists: fs4.existsSync(defaultApkPath),
      defaultAabPath,
      defaultAabExists: fs4.existsSync(defaultAabPath),
      gradleProjectPath: gradleLoc.gradleRoot,
      hasGradleWrapper: gradleLoc.hasGradleWrapper,
      gradleVersion: meta.gradleVersion,
      appModule: gradleLoc.appModule,
      hasReleaseSigning: meta.hasReleaseSigning,
      detectedTargets: gradleLoc.detectedTargets.length > 0 ? gradleLoc.detectedTargets : void 0
    };
  }
  async buildAndroidProject(options, sdkRoot) {
    const info = await this.inspectAndroidProject(options.projectPath);
    if (!info.isValidProject) {
      throw new Error(`Invalid Android/Flutter project path: ${options.projectPath}`);
    }
    const variant = options.buildVariant ?? (options.development ? "debug" : "debug");
    const extension = options.buildAppBundle ? "aab" : "apk";
    const gradleRoot = info.gradleProjectPath || info.projectPath;
    const appModule = info.appModule || "app";
    const logDir = path4.join(gradleRoot, "build");
    if (!fs4.existsSync(logDir)) {
      fs4.mkdirSync(logDir, { recursive: true });
    }
    const logPath = path4.join(logDir, "deployer-build.log");
    const childEnv = { ...process.env };
    const javaHome = this.findJavaHome();
    if (javaHome) {
      childEnv.JAVA_HOME = javaHome;
      const pathKey = Object.keys(childEnv).find((k) => k.toUpperCase() === "PATH") || "PATH";
      childEnv[pathKey] = `${path4.join(javaHome, "bin")}${path4.delimiter}${childEnv[pathKey] || ""}`;
    }
    const normalizedSdk = (sdkRoot && fs4.existsSync(path4.join(sdkRoot, "platforms")) ? sdkRoot : "") || process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || (process.env.LOCALAPPDATA ? path4.join(process.env.LOCALAPPDATA, "Android", "Sdk") : "");
    if (normalizedSdk && fs4.existsSync(normalizedSdk)) {
      childEnv.ANDROID_HOME = normalizedSdk;
      childEnv.ANDROID_SDK_ROOT = normalizedSdk;
    }
    let command;
    let args;
    let workingDir;
    if (info.projectType === "flutter") {
      const flutterBin = this.findFlutterExecutable();
      if (!flutterBin) {
        throw new Error("Flutter CLI (flutter.bat) was not found in PATH, FLUTTER_ROOT, or D:\\android\\Flutter.");
      }
      workingDir = info.projectPath;
      const subCmd = options.buildAppBundle ? "appbundle" : "apk";
      const flag = variant === "release" ? "--release" : "--debug";
      const flutterArgs = ["build", subCmd, flag];
      if (process.platform === "win32" && flutterBin.toLowerCase().endsWith(".bat")) {
        command = "cmd.exe";
        args = ["/d", "/c", flutterBin, ...flutterArgs];
      } else {
        command = flutterBin;
        args = flutterArgs;
      }
    } else {
      workingDir = gradleRoot;
      const taskBase = options.buildAppBundle ? "bundle" : "assemble";
      const taskSuffix = variant === "release" ? "Release" : "Debug";
      const gradleTask = `:${appModule}:${taskBase}${taskSuffix}`;
      const wrapperName = process.platform === "win32" ? "gradlew.bat" : "./gradlew";
      const wrapperPath = path4.join(gradleRoot, wrapperName);
      if (fs4.existsSync(wrapperPath)) {
        if (process.platform === "win32") {
          command = "cmd.exe";
          args = ["/d", "/c", wrapperPath, gradleTask, "--console=plain"];
        } else {
          command = wrapperPath;
          args = [gradleTask, "--console=plain"];
        }
      } else {
        command = process.platform === "win32" ? "cmd.exe" : "gradle";
        args = process.platform === "win32" ? ["/d", "/c", "gradle", gradleTask, "--console=plain"] : [gradleTask, "--console=plain"];
      }
    }
    const startTime = Date.now();
    const { exitCode, combinedLog } = await this.runBuildCommand(command, args, workingDir, childEnv);
    const durationSeconds = Math.round((Date.now() - startTime) / 1e3);
    fs4.writeFileSync(logPath, combinedLog, "utf8");
    if (exitCode !== 0) {
      const tailLines = combinedLog.split(/\r?\n/).slice(-45).join("\n");
      return {
        success: false,
        outputPath: options.outputPath || "",
        logPath,
        durationSeconds,
        projectType: info.projectType,
        errorOutput: tailLines || `Build exited with code ${exitCode}`
      };
    }
    const searchDirs = info.projectType === "flutter" ? [
      path4.join(info.projectPath, "build", "app", "outputs", options.buildAppBundle ? "bundle" : "flutter-apk"),
      path4.join(info.projectPath, "build", "app", "outputs", "apk")
    ] : [
      path4.join(
        gradleRoot,
        appModule,
        "build",
        "outputs",
        options.buildAppBundle ? "bundle" : "apk",
        variant
      ),
      path4.join(gradleRoot, appModule, "build", "outputs", options.buildAppBundle ? "bundle" : "apk")
    ];
    const builtArtifact = this.findBuiltArtifact(searchDirs, `.${extension}`);
    if (!builtArtifact || !fs4.existsSync(builtArtifact)) {
      return {
        success: false,
        outputPath: options.outputPath || "",
        logPath,
        durationSeconds,
        projectType: info.projectType,
        errorOutput: `Build command exited 0, but no .${extension} artifact was found under ${searchDirs[0]}.`
      };
    }
    let finalOutputPath = builtArtifact;
    if (options.outputPath && options.outputPath.trim()) {
      finalOutputPath = resolveBuildOutputPath(
        options.outputPath,
        path4.dirname(builtArtifact),
        info.productName,
        extension
      );
      if (path4.resolve(finalOutputPath).toLowerCase() !== path4.resolve(builtArtifact).toLowerCase()) {
        const destDir = path4.dirname(finalOutputPath);
        if (!fs4.existsSync(destDir)) {
          fs4.mkdirSync(destDir, { recursive: true });
        }
        fs4.copyFileSync(builtArtifact, finalOutputPath);
      }
    }
    if (extension === "apk" && path4.basename(builtArtifact).toLowerCase().includes("-unsigned")) {
      return {
        success: false,
        outputPath: finalOutputPath,
        logPath,
        durationSeconds,
        projectType: info.projectType,
        errorOutput: `Built an unsigned release APK (${builtArtifact}). Configure keystore.properties for release signing or build a Debug APK instead.`
      };
    }
    return {
      success: true,
      outputPath: finalOutputPath,
      logPath,
      durationSeconds,
      projectType: info.projectType
    };
  }
  runBuildCommand(command, args, cwd, env) {
    return new Promise((resolve7) => {
      const proc = (0, import_node_child_process3.spawn)(command, args, {
        cwd,
        env,
        windowsHide: true
      });
      let combinedLog = "";
      proc.stdout?.on("data", (chunk) => {
        combinedLog += chunk.toString("utf8");
      });
      proc.stderr?.on("data", (chunk) => {
        combinedLog += chunk.toString("utf8");
      });
      proc.on("error", (err) => {
        combinedLog += `
Process error: ${err.message}
`;
        resolve7({ exitCode: 1, combinedLog });
      });
      proc.on("close", (code) => {
        resolve7({ exitCode: code ?? 1, combinedLog });
      });
    });
  }
  invalidProjectInfo(absPath) {
    return {
      projectPath: absPath,
      projectType: "unknown",
      isValidProject: false,
      isValidUnityProject: false,
      buildSystemLabel: "Unknown",
      unityVersion: "Unknown",
      productName: path4.basename(absPath) || "Unknown",
      isEditorOpen: false,
      hasDeployerPackage: false,
      buildTarget: "Android",
      scenesInBuild: []
    };
  }
};

// mcp-server/src/services/deploy-service.ts
var fs5 = __toESM(require("node:fs"), 1);
var path5 = __toESM(require("node:path"), 1);
var os3 = __toESM(require("node:os"), 1);
var DeployService = class {
  constructor(adbService, unityService, androidProjectService) {
    this.adbService = adbService;
    this.unityService = unityService;
    this.androidProjectService = androidProjectService;
  }
  adbService;
  unityService;
  androidProjectService;
  async findLatestApk(projectPath) {
    const searchDirs = [];
    if (projectPath) {
      searchDirs.push(path5.join(projectPath, "Builds"));
      searchDirs.push(projectPath);
    }
    searchDirs.push("D:\\Build");
    searchDirs.push(path5.join(os3.homedir(), "Desktop"));
    searchDirs.push(path5.join(os3.homedir(), "Downloads"));
    let newestApk = null;
    for (const dir of searchDirs) {
      if (!fs5.existsSync(dir)) continue;
      const found = findNewestFile(dir, (name) => name.toLowerCase().endsWith(".apk"), 3);
      if (!found) continue;
      try {
        const stat = fs5.statSync(found);
        if (!newestApk || stat.mtimeMs > newestApk.mtime) {
          newestApk = { path: found, mtime: stat.mtimeMs };
        }
      } catch {
      }
    }
    return newestApk ? newestApk.path : null;
  }
  async deployApk(options) {
    const {
      apkPath,
      cleanInstall,
      allowDowngrade = true,
      launch = true,
      autoReinstallOnConflict = true
    } = options;
    if (!apkPath || !apkPath.trim()) {
      return {
        success: false,
        message: "APK path is empty. Provide a full .apk file path or folder containing an .apk."
      };
    }
    let resolvedApkPath = path5.resolve(apkPath.trim());
    if (!fs5.existsSync(resolvedApkPath)) {
      return {
        success: false,
        message: `APK file does not exist at '${apkPath}'`
      };
    }
    const stat = fs5.statSync(resolvedApkPath);
    if (stat.isDirectory()) {
      const discoveredApk = findNewestFile(
        resolvedApkPath,
        (fileName) => fileName.toLowerCase().endsWith(".apk") && !fileName.toLowerCase().includes("-unsigned"),
        3
      ) || findNewestFile(resolvedApkPath, (fileName) => fileName.toLowerCase().endsWith(".apk"), 3);
      if (!discoveredApk) {
        return {
          success: false,
          message: `'${apkPath}' is a folder and contains no .apk files. Run a build first or specify a full .apk file path (e.g. '${path5.join(resolvedApkPath, "App.apk")}').`
        };
      }
      resolvedApkPath = discoveredApk;
    } else if (!stat.isFile()) {
      return {
        success: false,
        message: `Target path '${resolvedApkPath}' is not a regular file.`
      };
    }
    if (path5.extname(resolvedApkPath).toLowerCase() !== ".apk") {
      return {
        success: false,
        message: `Invalid package file '${resolvedApkPath}': adb install only accepts .apk files (Android App Bundles .aab cannot be installed directly).`
      };
    }
    const devices = await this.adbService.listDevices();
    const readyDevices = devices.filter((d) => d.state === "device");
    if (readyDevices.length === 0) {
      return {
        success: false,
        message: "No active Android devices connected. Please connect a device via USB or Wi-Fi first."
      };
    }
    let targetDevice = options.deviceId;
    if (!targetDevice) {
      const wifiDev = readyDevices.find((d) => d.isWireless);
      targetDevice = wifiDev ? wifiDev.serial : readyDevices[0].serial;
    }
    let packageId = options.packageId;
    if (!packageId) {
      packageId = await this.adbService.extractPackageIdFromApk(resolvedApkPath);
    }
    if (!packageId) {
      const possibleProject = path5.resolve(path5.dirname(resolvedApkPath), "..");
      const unityInfo = await this.unityService.inspectProject(possibleProject);
      if (unityInfo.packageId) {
        packageId = unityInfo.packageId;
      } else if (this.androidProjectService) {
        const androidInfo = await this.androidProjectService.inspectAndroidProject(possibleProject);
        if (androidInfo.packageId) packageId = androidInfo.packageId;
      }
    }
    if (cleanInstall && packageId) {
      await this.adbService.execAdb(["-s", targetDevice, "uninstall", packageId]).catch(() => {
      });
    }
    const installFlags = allowDowngrade ? ["-r", "-d"] : ["-r"];
    const installResult = await this.adbService.execAdb(["-s", targetDevice, "install", ...installFlags, resolvedApkPath]);
    const installLog = `${installResult.stdout}
${installResult.stderr}`;
    if (!installLog.includes("Success")) {
      if (autoReinstallOnConflict && packageId && (installLog.includes("INSTALL_FAILED_UPDATE_INCOMPATIBLE") || installLog.includes("INSTALL_FAILED_SHARED_USER_INCOMPATIBLE"))) {
        await this.adbService.execAdb(["-s", targetDevice, "uninstall", packageId]);
        const retryResult = await this.adbService.execAdb(["-s", targetDevice, "install", resolvedApkPath]);
        const retryLog = `${retryResult.stdout}
${retryResult.stderr}`;
        if (!retryLog.includes("Success")) {
          return {
            success: false,
            message: `Installation failed after uninstalling old version: ${retryLog.trim()}`,
            apkPath: resolvedApkPath,
            packageId,
            deviceId: targetDevice
          };
        }
      } else {
        return {
          success: false,
          message: `Installation failed: ${installLog.trim()}`,
          apkPath: resolvedApkPath,
          packageId,
          deviceId: targetDevice
        };
      }
    }
    let launched = false;
    if (launch && packageId) {
      const launchResult = await this.adbService.execAdb([
        "-s",
        targetDevice,
        "shell",
        "monkey",
        "-p",
        packageId,
        "-c",
        "android.intent.category.LAUNCHER",
        "1"
      ]);
      launched = launchResult.stdout.includes("Events injected: 1");
    }
    return {
      success: true,
      message: `APK '${path5.basename(resolvedApkPath)}' installed on ${targetDevice}${launched ? ` and launched '${packageId}'` : ""}!`,
      apkPath: resolvedApkPath,
      packageId,
      deviceId: targetDevice
    };
  }
  async buildAndDeploy(options) {
    if (options.buildAppBundle) {
      return {
        success: false,
        message: "Cannot deploy an Android App Bundle (.aab) directly to a device via ADB. Uncheck App Bundle (AAB) or run Build AAB without Auto-Install."
      };
    }
    const unityInfo = await this.unityService.inspectProject(options.projectPath);
    let projectInfo = unityInfo;
    if (!unityInfo.isValidUnityProject && this.androidProjectService) {
      const androidInfo = await this.androidProjectService.inspectAndroidProject(options.projectPath);
      if (androidInfo.isValidProject) {
        projectInfo = androidInfo;
      }
    }
    if (!projectInfo.isValidProject) {
      return {
        success: false,
        message: `Project '${options.projectPath}' is neither a valid Unity project (Assets/ missing) nor a recognized Android Gradle / Flutter project.`
      };
    }
    if (projectInfo.isValidUnityProject && projectInfo.isEditorOpen) {
      return {
        success: false,
        message: `Unity Editor is open with project '${options.projectPath}'. Close the Editor or specify an existing APK with deploy_apk to proceed without building.`
      };
    }
    const buildResult = projectInfo.isValidUnityProject ? await this.unityService.buildAndroid(options) : await this.androidProjectService.buildAndroidProject(
      options,
      this.adbService.getDetectionInfo().sdkRoot
    );
    if (!buildResult.success) {
      return {
        success: false,
        message: `Android build failed after ${buildResult.durationSeconds}s.`,
        apkPath: buildResult.outputPath,
        errorOutput: buildResult.errorOutput
      };
    }
    const deployResult = await this.deployApk({
      apkPath: buildResult.outputPath,
      deviceId: options.deviceId,
      packageId: options.packageId || projectInfo.packageId,
      cleanInstall: options.cleanInstall,
      launch: options.launch ?? true
    });
    return {
      success: deployResult.success,
      message: `Build & Deploy Pipeline Complete (${buildResult.durationSeconds}s build). ${deployResult.message}`,
      apkPath: deployResult.apkPath || buildResult.outputPath,
      packageId: deployResult.packageId,
      deviceId: deployResult.deviceId,
      buildDurationSeconds: buildResult.durationSeconds
    };
  }
};

// mcp-server/src/services/tool-runner.ts
function createToolContext(rootDir) {
  const adbService = new AdbService(rootDir);
  const unityService = new UnityService(rootDir);
  const androidProjectService = new AndroidProjectService();
  const deployService = new DeployService(adbService, unityService, androidProjectService);
  return { adbService, unityService, androidProjectService, deployService };
}
function buildEnvironmentInfo(ctx, preferredUnityVersion, forceRedetect = false) {
  const adb = ctx.adbService.getDetectionInfo(forceRedetect);
  const unity = ctx.unityService.getUnityEnvironment(preferredUnityVersion);
  return {
    sdkRoot: adb.sdkRoot,
    adbPath: adb.adbPath,
    isAdbValid: adb.isAdbValid,
    adbSource: adb.adbSource,
    unityHubDir: unity.unityHubDir,
    detectedUnityVersions: unity.detectedUnityVersions,
    defaultUnityExe: unity.defaultUnityExe,
    javaHome: ctx.androidProjectService.findJavaHome(),
    flutterPath: ctx.androidProjectService.findFlutterExecutable(),
    aaptPath: ctx.adbService.findAaptPath()
  };
}
async function inspectAnyProject(ctx, projectPath) {
  const unityInfo = await ctx.unityService.inspectProject(projectPath);
  if (unityInfo.isValidUnityProject) {
    return unityInfo;
  }
  const androidInfo = await ctx.androidProjectService.inspectAndroidProject(projectPath);
  if (androidInfo.isValidProject) {
    return androidInfo;
  }
  return unityInfo;
}
async function listAllProjects(ctx) {
  const [unityProjects, androidProjects] = await Promise.all([
    ctx.unityService.listUnityHubProjects(),
    ctx.androidProjectService.listAndroidProjects()
  ]);
  const combined = [...unityProjects];
  const seen = new Set(combined.map((p) => p.path.toLowerCase()));
  for (const ap of androidProjects) {
    if (!seen.has(ap.path.toLowerCase())) {
      seen.add(ap.path.toLowerCase());
      combined.push(ap);
    }
  }
  return combined;
}
async function buildAnyProject(ctx, options) {
  const unityInfo = await ctx.unityService.inspectProject(options.projectPath);
  if (unityInfo.isValidUnityProject) {
    return await ctx.unityService.buildAndroid(options);
  }
  const androidInfo = await ctx.androidProjectService.inspectAndroidProject(options.projectPath);
  if (androidInfo.isValidProject) {
    return await ctx.androidProjectService.buildAndroidProject(
      options,
      ctx.adbService.getDetectionInfo().sdkRoot
    );
  }
  throw new Error(
    `Project '${options.projectPath}' is neither a valid Unity project (Assets/ missing) nor a recognized Android Gradle / Flutter project.`
  );
}
async function getWindowState(ctx, projectPath) {
  const [projects, devices] = await Promise.all([
    listAllProjects(ctx),
    ctx.adbService.listDevices().catch(() => [])
  ]);
  let currentProject = projectPath ? await inspectAnyProject(ctx, projectPath) : null;
  if (!currentProject && projects.length > 0) {
    currentProject = await inspectAnyProject(ctx, projects[0].path);
  }
  const environment = buildEnvironmentInfo(
    ctx,
    currentProject?.isValidUnityProject ? currentProject.unityVersion : void 0
  );
  return {
    environment,
    devices,
    projects,
    currentProject
  };
}
async function executeTool(ctx, name, args = {}) {
  switch (name) {
    case "open_wireless_deployer":
    case "get_window_state":
      return await getWindowState(ctx, args.projectPath);
    case "get_environment_info":
      return buildEnvironmentInfo(ctx, args.unityVersion, Boolean(args.redetect));
    case "set_adb_path": {
      ctx.adbService.setCustomPaths({
        sdkRoot: args.sdkRoot,
        adbPath: args.adbPath,
        redetect: Boolean(args.redetect)
      });
      return buildEnvironmentInfo(ctx, args.unityVersion);
    }
    case "list_devices":
      return await ctx.adbService.listDevices();
    case "usb_to_wireless":
      return await ctx.adbService.usbToWireless(args.timeoutSeconds || 15);
    case "pair_device":
      return await ctx.adbService.pairDevice(args.ip, Number(args.port), String(args.pairingCode));
    case "connect_device":
      return await ctx.adbService.connectDevice(args.ip, args.port ? Number(args.port) : 5555);
    case "disconnect_device":
      return await ctx.adbService.disconnectDevice(args.target);
    case "get_unity_project_info":
    case "inspect_project":
      return await inspectAnyProject(ctx, args.projectPath);
    case "list_unity_projects":
      return await ctx.unityService.listUnityHubProjects();
    case "list_android_projects":
      return await ctx.androidProjectService.listAndroidProjects();
    case "list_projects":
      return await listAllProjects(ctx);
    case "install_to_unity_project":
      return await ctx.unityService.installToProject(args.targetProjectPath);
    case "build_unity_android":
    case "build_android_app":
      return await buildAnyProject(ctx, args);
    case "deploy_apk":
      return await ctx.deployService.deployApk(args);
    case "build_and_deploy":
      return await ctx.deployService.buildAndDeploy(args);
    case "launch_app": {
      const fullArgs = args.deviceId ? ["-s", args.deviceId, "shell", "monkey", "-p", args.packageId, "-c", "android.intent.category.LAUNCHER", "1"] : ["shell", "monkey", "-p", args.packageId, "-c", "android.intent.category.LAUNCHER", "1"];
      const res = await ctx.adbService.execAdb(fullArgs);
      const launched = res.stdout.includes("Events injected: 1");
      return {
        success: launched || res.exitCode === 0,
        message: launched ? `Launched ${args.packageId}` : res.stdout.trim() || res.stderr.trim() || `Launch exit code ${res.exitCode}`,
        ...res
      };
    }
    case "stop_app": {
      const fullArgs = args.deviceId ? ["-s", args.deviceId, "shell", "am", "force-stop", args.packageId] : ["shell", "am", "force-stop", args.packageId];
      const res = await ctx.adbService.execAdb(fullArgs);
      return {
        success: res.exitCode === 0,
        message: `Force stopped ${args.packageId}`,
        ...res
      };
    }
    case "uninstall_app": {
      const fullArgs = args.deviceId ? ["-s", args.deviceId, "uninstall", args.packageId] : ["uninstall", args.packageId];
      const res = await ctx.adbService.execAdb(fullArgs);
      const ok = res.stdout.includes("Success") || res.exitCode === 0;
      return {
        success: ok,
        message: res.stdout.trim() || res.stderr.trim() || "Uninstall completed",
        ...res
      };
    }
    case "capture_device_logs":
      return await ctx.adbService.captureLogcat({
        deviceId: args.deviceId,
        filter: args.filter,
        maxLines: args.maxLines,
        clearBefore: args.clearBeforeCapture
      });
    case "take_device_screenshot":
      return await ctx.adbService.takeScreenshot(
        args.deviceId,
        args.destinationPath,
        Boolean(args.includeBase64)
      );
    case "run_adb_command": {
      const fullArgs = args.deviceId ? ["-s", args.deviceId, ...args.args] : args.args;
      return await ctx.adbService.execAdb(fullArgs);
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

// vscode-extension/src/extension.ts
var VIEW_ID = "uwd.deployerView";
function resolvePluginRoot(extensionPath) {
  const candidates = [
    extensionPath,
    path6.resolve(extensionPath, ".."),
    process.env.UWD_PLUGIN_ROOT
  ].filter((c) => Boolean(c));
  for (const cand of candidates) {
    if (fs6.existsSync(path6.join(cand, "PlatformTools~", "adb.exe"))) {
      return cand;
    }
  }
  return extensionPath;
}
function loadAppHtml(extensionPath) {
  const candidates = [
    path6.join(extensionPath, "media", "app.html"),
    path6.resolve(extensionPath, "..", "mcp-server", "dist", "ui", "app.html"),
    process.env.UWD_APP_HTML
  ].filter((c) => Boolean(c));
  for (const cand of candidates) {
    if (fs6.existsSync(cand)) {
      return fs6.readFileSync(cand, "utf8");
    }
  }
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Wireless Android Deployer</title></head>
<body style="font-family:sans-serif;padding:12px;">
  <h3>UI bundle not found</h3>
  <p>Run <code>npm run build</code> in <code>mcp-server</code> and re-install the extension.</p>
</body>
</html>`;
}
function renderWebviewHtml(extensionPath, webview) {
  const rawHtml = loadAppHtml(extensionPath);
  const nonce = crypto.randomBytes(16).toString("hex");
  const csp = [
    `default-src 'none'`,
    `style-src 'unsafe-inline' ${webview.cspSource ?? ""}`.trim(),
    `script-src 'nonce-${nonce}'`,
    `img-src data: https:`,
    `font-src data:`
  ].join("; ");
  return rawHtml.replace(
    "<head>",
    () => `<head>
  <meta http-equiv="Content-Security-Policy" content="${csp}" />`
  ).replace("<script>", () => `<script nonce="${nonce}">`);
}
function getActiveWorkspacePath() {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}
function wireWebviewBridge(webview, toolCtx, extensionPath, disposables) {
  webview.options = {
    enableScripts: true,
    localResourceRoots: [vscode.Uri.file(extensionPath)]
  };
  webview.html = renderWebviewHtml(extensionPath, webview);
  const sub = webview.onDidReceiveMessage(async (msg) => {
    if (!msg || typeof msg !== "object" || msg.type !== "call-tool") {
      return;
    }
    const { id, name, arguments: rawArgs } = msg;
    const args = { ...rawArgs || {} };
    if (name === "get_window_state" && !args.projectPath) {
      const wsPath = getActiveWorkspacePath();
      if (wsPath) args.projectPath = wsPath;
    }
    try {
      const result = await executeTool(toolCtx, name, args);
      await webview.postMessage({ type: "tool-result", id, result });
    } catch (err) {
      await webview.postMessage({
        type: "tool-result",
        id,
        error: err?.message || String(err)
      });
    }
  });
  disposables.push(sub);
}
var DeployerSidebarProvider = class {
  constructor(extensionPath, toolCtx) {
    this.extensionPath = extensionPath;
    this.toolCtx = toolCtx;
  }
  extensionPath;
  toolCtx;
  activeView;
  viewDisposables = [];
  resolveWebviewView(webviewView) {
    this.disposeViewListeners();
    this.activeView = webviewView;
    wireWebviewBridge(
      webviewView.webview,
      this.toolCtx,
      this.extensionPath,
      this.viewDisposables
    );
    const disposeSub = webviewView.onDidDispose(() => {
      if (this.activeView === webviewView) {
        this.activeView = void 0;
        this.disposeViewListeners();
      }
    });
    this.viewDisposables.push(disposeSub);
  }
  refresh(projectPath) {
    if (!this.activeView) return;
    void this.activeView.webview.postMessage({
      type: "host-refresh",
      projectPath: projectPath || getActiveWorkspacePath()
    });
  }
  disposeViewListeners() {
    while (this.viewDisposables.length > 0) {
      this.viewDisposables.pop()?.dispose();
    }
  }
};
function activate(context) {
  const pluginRoot = resolvePluginRoot(context.extensionPath);
  const toolCtx = createToolContext(pluginRoot);
  const sidebarProvider = new DeployerSidebarProvider(context.extensionPath, toolCtx);
  let editorPanel;
  let panelDisposables = [];
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(VIEW_ID, sidebarProvider, {
      webviewOptions: { retainContextWhenHidden: true }
    }),
    vscode.commands.registerCommand("uwd.openPanel", async () => {
      await vscode.commands.executeCommand(`workbench.view.extension.wireless-android-deployer`);
    }),
    vscode.commands.registerCommand("uwd.refresh", () => {
      sidebarProvider.refresh();
      if (editorPanel) {
        void editorPanel.webview.postMessage({
          type: "host-refresh",
          projectPath: getActiveWorkspacePath()
        });
      }
    }),
    vscode.commands.registerCommand("uwd.openFullTab", () => {
      if (editorPanel) {
        editorPanel.reveal(vscode.ViewColumn.Active);
        return;
      }
      editorPanel = vscode.window.createWebviewPanel(
        "uwd.deployerTab",
        "Wireless Android Deployer",
        vscode.ViewColumn.Active,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: [vscode.Uri.file(context.extensionPath)]
        }
      );
      wireWebviewBridge(editorPanel.webview, toolCtx, context.extensionPath, panelDisposables);
      const disposeSub = editorPanel.onDidDispose(() => {
        editorPanel = void 0;
        while (panelDisposables.length > 0) {
          panelDisposables.pop()?.dispose();
        }
      });
      panelDisposables.push(disposeSub);
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      sidebarProvider.refresh();
    })
  );
}
function deactivate() {
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  activate,
  deactivate
});
