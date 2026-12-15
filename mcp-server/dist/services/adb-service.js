import { spawn } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { fileURLToPath } from 'node:url';
import { generateQrDataUrl } from '../utils/qr-svg.js';
function getSafeDirname() {
    try {
        if (typeof import.meta?.url === 'string') {
            return path.dirname(fileURLToPath(import.meta.url));
        }
    }
    catch {
        // Fallback for CJS-bundled contexts
    }
    return process.cwd();
}
const __dirname = getSafeDirname();
export class AdbService {
    adbPath = null;
    sdkRoot = '';
    adbSource = '';
    customAdbPath = null;
    customSdkRoot = null;
    rootDir;
    qrSessions = new Map();
    constructor(rootDir) {
        // If not provided, rootDir is the parent directory of mcp-server
        this.rootDir = rootDir || path.resolve(__dirname, '../../..');
    }
    getExeName() {
        return process.platform === 'win32' ? 'adb.exe' : 'adb';
    }
    static isWirelessSerial(serial) {
        return (serial.includes(':') ||
            /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(serial) ||
            serial.includes('_adb-tls-connect') ||
            serial.includes('._tcp'));
    }
    resolveFromSdkRoot(root) {
        const exeName = this.getExeName();
        const candidates = [path.join(root, 'platform-tools', exeName), path.join(root, exeName)];
        for (const cand of candidates) {
            if (fs.existsSync(cand))
                return cand;
        }
        return null;
    }
    getUnityHubEditorDirs() {
        const dirs = [];
        const appData = process.platform === 'win32'
            ? process.env.APPDATA
            : process.platform === 'darwin'
                ? path.join(os.homedir(), 'Library', 'Application Support')
                : path.join(os.homedir(), '.config');
        if (appData) {
            const secondaryFile = path.join(appData, 'UnityHub', 'secondaryInstallPath.json');
            if (fs.existsSync(secondaryFile)) {
                try {
                    const parsed = JSON.parse(fs.readFileSync(secondaryFile, 'utf8'));
                    if (typeof parsed === 'string' && fs.existsSync(parsed)) {
                        dirs.push(parsed);
                    }
                }
                catch {
                    // Ignore invalid JSON
                }
            }
        }
        if (process.platform === 'win32') {
            dirs.push('C:\\Program Files\\Unity\\Hub\\Editor');
        }
        else if (process.platform === 'darwin') {
            dirs.push('/Applications/Unity/Hub/Editor');
        }
        else {
            dirs.push(path.join(os.homedir(), 'Unity', 'Hub', 'Editor'));
        }
        return [...new Set(dirs.filter((d) => fs.existsSync(d)))];
    }
    getAndroidSdkCandidates() {
        const candidates = [
            this.customSdkRoot || '',
            this.sdkRoot || '',
            process.env.ANDROID_HOME || '',
            process.env.ANDROID_SDK_ROOT || '',
        ];
        if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
            candidates.push(path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'));
        }
        else if (process.platform === 'darwin') {
            candidates.push(path.join(os.homedir(), 'Library', 'Android', 'sdk'), '/opt/homebrew/share/android-commandlinetools', '/usr/local/share/android-commandlinetools');
        }
        else {
            candidates.push(path.join(os.homedir(), 'Android', 'Sdk'));
        }
        return [...new Set(candidates.filter((s) => Boolean(s && fs.existsSync(s))))];
    }
    findExecutableInPath(exeName) {
        const envPath = process.env.PATH || '';
        const dirs = envPath.split(path.delimiter).map((d) => d.trim()).filter(Boolean);
        if (process.platform === 'darwin') {
            dirs.push('/opt/homebrew/bin', '/usr/local/bin');
        }
        for (const dir of dirs) {
            const fullPath = path.join(dir, exeName);
            if (fs.existsSync(fullPath))
                return fullPath;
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
                adbSource: source,
            };
        };
        // 0. Custom explicit overrides
        if (this.customAdbPath && fs.existsSync(this.customAdbPath)) {
            return setDetected(this.customAdbPath, 'Custom ADB Path');
        }
        if (this.customSdkRoot && fs.existsSync(this.customSdkRoot)) {
            const cand = this.resolveFromSdkRoot(this.customSdkRoot);
            if (cand)
                return setDetected(cand, 'Custom SDK Root', this.customSdkRoot);
        }
        // 1. Bundled platform tools in rootDir/PlatformTools~
        const bundledCandidate = path.join(this.rootDir, 'PlatformTools~', exeName);
        if (fs.existsSync(bundledCandidate)) {
            return setDetected(bundledCandidate, 'Bundled PlatformTools~');
        }
        // 2. rootDir/adb.exe
        const rootAdb = path.join(this.rootDir, exeName);
        if (fs.existsSync(rootAdb)) {
            return setDetected(rootAdb, 'Plugin Root');
        }
        // 3. Optional environment override UWD_PLUGIN_ROOT/PlatformTools~/adb.exe
        const envPluginRoot = process.env.UWD_PLUGIN_ROOT;
        if (envPluginRoot) {
            const envCandidate = path.join(envPluginRoot, 'PlatformTools~', exeName);
            if (fs.existsSync(envCandidate)) {
                return setDetected(envCandidate, 'UWD_PLUGIN_ROOT PlatformTools~');
            }
        }
        // 4 & 5. ANDROID_HOME / ANDROID_SDK_ROOT / Platform standard Android SDK paths
        for (const sdk of this.getAndroidSdkCandidates()) {
            const cand = this.resolveFromSdkRoot(sdk);
            if (cand) {
                const source = sdk === process.env.ANDROID_HOME || sdk === process.env.ANDROID_SDK_ROOT
                    ? 'ANDROID_HOME / ANDROID_SDK_ROOT'
                    : 'Default Android SDK';
                return setDetected(cand, source, sdk);
            }
        }
        // 6. Unity Hub Editors Android SDK
        const unityHubCandidate = this.findAdbInUnityHub();
        if (unityHubCandidate) {
            return setDetected(unityHubCandidate, 'Unity Hub Android SDK', path.dirname(path.dirname(unityHubCandidate)));
        }
        // 7. System PATH
        const pathAdb = this.findExecutableInPath(exeName);
        if (pathAdb) {
            return setDetected(pathAdb, 'System PATH', path.dirname(path.dirname(pathAdb)));
        }
        this.adbPath = exeName;
        this.sdkRoot = '';
        this.adbSource = 'Not Found';
        return {
            adbPath: '',
            sdkRoot: '',
            isAdbValid: false,
            adbSource: 'Not Found',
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
            adbSource: this.adbSource,
        };
    }
    setCustomPaths(options) {
        if (options.redetect) {
            this.customAdbPath = null;
            this.customSdkRoot = null;
            this.adbPath = null;
            return this.detectAdb();
        }
        if (options.sdkRoot !== undefined) {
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
        if (options.adbPath !== undefined) {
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
        const aaptNames = process.platform === 'win32' ? ['aapt.exe', 'aapt2.exe'] : ['aapt', 'aapt2'];
        const sdkCandidates = this.getAndroidSdkCandidates();
        const unityAdb = this.findAdbInUnityHub();
        if (unityAdb) {
            sdkCandidates.push(path.dirname(path.dirname(unityAdb)));
        }
        for (const sdk of sdkCandidates) {
            const buildToolsDir = path.join(sdk, 'build-tools');
            if (!fs.existsSync(buildToolsDir))
                continue;
            try {
                const versions = fs.readdirSync(buildToolsDir).sort().reverse();
                for (const ver of versions) {
                    for (const exe of aaptNames) {
                        const candidate = path.join(buildToolsDir, ver, exe);
                        if (fs.existsSync(candidate))
                            return candidate;
                    }
                }
            }
            catch {
                // Ignore read error
            }
        }
        for (const exe of aaptNames) {
            const fromPath = this.findExecutableInPath(exe);
            if (fromPath)
                return fromPath;
        }
        return null;
    }
    async extractPackageIdFromApk(apkPath) {
        const aaptPath = this.findAaptPath();
        if (!aaptPath || !fs.existsSync(apkPath))
            return undefined;
        return new Promise((resolve) => {
            const proc = spawn(aaptPath, ['dump', 'badging', apkPath], { windowsHide: true });
            let stdout = '';
            const timer = setTimeout(() => proc.kill('SIGTERM'), 10000);
            proc.stdout?.on('data', (chunk) => {
                stdout += chunk.toString('utf8');
            });
            proc.on('error', () => {
                clearTimeout(timer);
                resolve(undefined);
            });
            proc.on('close', () => {
                clearTimeout(timer);
                const match = stdout.match(/package:\s+name='([^']+)'/);
                resolve(match ? match[1] : undefined);
            });
        });
    }
    findAdbInUnityHub() {
        const exeName = this.getExeName();
        for (const hubDir of this.getUnityHubEditorDirs()) {
            try {
                const versions = fs.readdirSync(hubDir).sort().reverse();
                for (const ver of versions) {
                    const sdkSubpaths = process.platform === 'darwin'
                        ? [
                            path.join(hubDir, ver, 'PlaybackEngines', 'AndroidPlayer', 'SDK', 'platform-tools', exeName),
                            path.join(hubDir, ver, 'Unity.app', 'Contents', 'PlaybackEngines', 'AndroidPlayer', 'SDK', 'platform-tools', exeName),
                        ]
                        : [
                            path.join(hubDir, ver, 'Editor', 'Data', 'PlaybackEngines', 'AndroidPlayer', 'SDK', 'platform-tools', exeName),
                        ];
                    for (const candidate of sdkSubpaths) {
                        if (fs.existsSync(candidate))
                            return candidate;
                    }
                }
            }
            catch {
                // Ignore directory read errors
            }
        }
        return null;
    }
    async execAdb(args, options = {}) {
        const adbBin = this.getAdbPath();
        const timeoutMs = options.timeoutMs ?? 60000;
        return new Promise((resolve, reject) => {
            const proc = spawn(adbBin, args, {
                windowsHide: true,
            });
            let stdout = '';
            let stderr = '';
            let timedOut = false;
            const timer = setTimeout(() => {
                timedOut = true;
                proc.kill('SIGTERM');
            }, timeoutMs);
            proc.stdout?.on('data', (data) => {
                stdout += data.toString('utf8');
            });
            proc.stderr?.on('data', (data) => {
                stderr += data.toString('utf8');
            });
            proc.on('error', (err) => {
                clearTimeout(timer);
                reject(err);
            });
            proc.on('close', (code) => {
                clearTimeout(timer);
                if (timedOut) {
                    reject(new Error(`ADB execution timed out after ${timeoutMs}ms: ${args.join(' ')}`));
                }
                else {
                    resolve({
                        stdout,
                        stderr,
                        exitCode: code ?? 0,
                    });
                }
            });
        });
    }
    async listDevices() {
        const { stdout } = await this.execAdb(['devices', '-l']);
        const lines = stdout.split(/\r?\n/).filter((l) => l.trim().length > 0);
        const devices = [];
        for (const line of lines) {
            if (line.startsWith('List of devices'))
                continue;
            const parts = line.trim().split(/\s+/);
            if (parts.length >= 2) {
                const serial = parts[0];
                const state = parts[1];
                const isWireless = AdbService.isWirelessSerial(serial);
                let model = 'Unknown';
                let product = '';
                let device = '';
                for (let i = 2; i < parts.length; i++) {
                    if (parts[i].startsWith('model:'))
                        model = parts[i].substring('model:'.length);
                    if (parts[i].startsWith('product:'))
                        product = parts[i].substring('product:'.length);
                    if (parts[i].startsWith('device:'))
                        device = parts[i].substring('device:'.length);
                }
                let androidVersion;
                let apiLevel;
                let batteryLevel;
                if (state === 'device') {
                    try {
                        const [modelProp, verProp, apiProp, batteryOut] = await Promise.all([
                            model === 'Unknown' ? this.execAdb(['-s', serial, 'shell', 'getprop', 'ro.product.model']) : Promise.resolve({ stdout: model }),
                            this.execAdb(['-s', serial, 'shell', 'getprop', 'ro.build.version.release']),
                            this.execAdb(['-s', serial, 'shell', 'getprop', 'ro.build.version.sdk']),
                            this.execAdb(['-s', serial, 'shell', 'dumpsys', 'battery']),
                        ]);
                        model = modelProp.stdout.trim() || model;
                        androidVersion = verProp.stdout.trim() || undefined;
                        apiLevel = apiProp.stdout.trim() || undefined;
                        const batteryMatch = batteryOut.stdout.match(/level:\s*(\d+)/i);
                        if (batteryMatch) {
                            batteryLevel = parseInt(batteryMatch[1], 10);
                        }
                    }
                    catch {
                        // Non-critical metadata query failures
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
                    batteryLevel,
                });
            }
        }
        return devices;
    }
    async usbToWireless(timeoutSeconds = 15) {
        let usbSerial = null;
        let model = 'Unknown';
        const startTime = Date.now();
        const maxWaitMs = timeoutSeconds * 1000;
        while (Date.now() - startTime < maxWaitMs) {
            const devices = await this.listDevices();
            const usbDev = devices.find((d) => !d.isWireless && d.state === 'device');
            if (usbDev) {
                usbSerial = usbDev.serial;
                model = usbDev.model;
                break;
            }
            await new Promise((res) => setTimeout(res, 1000));
        }
        if (!usbSerial) {
            return {
                success: false,
                message: `No USB-connected Android device detected within ${timeoutSeconds}s. Please ensure USB debugging is enabled on your phone and plugged into your PC.`,
            };
        }
        let deviceIp = null;
        try {
            const ipOut = await this.execAdb(['-s', usbSerial, 'shell', 'ip', '-f', 'inet', 'addr', 'show', 'wlan0']);
            const match = ipOut.stdout.match(/inet\s+([0-9\.]+)\//);
            if (match) {
                deviceIp = match[1];
            }
        }
        catch {
            // Fallback to ip route
        }
        if (!deviceIp) {
            try {
                const routeOut = await this.execAdb(['-s', usbSerial, 'shell', 'ip', 'route']);
                const match = routeOut.stdout.match(/src\s+([0-9\.]+)/);
                if (match) {
                    deviceIp = match[1];
                }
            }
            catch {
                // Fallback failed
            }
        }
        if (!deviceIp) {
            return {
                success: false,
                message: `Detected device '${model}' (${usbSerial}), but could not determine its Wi-Fi IP address. Ensure Wi-Fi is connected on the device.`,
                serial: usbSerial,
                model,
            };
        }
        await this.execAdb(['-s', usbSerial, 'tcpip', '5555']);
        await new Promise((res) => setTimeout(res, 2000));
        const connectTarget = `${deviceIp}:5555`;
        const connectOut = await this.execAdb(['connect', connectTarget]);
        const isConnected = connectOut.stdout.includes('connected to') || connectOut.stdout.includes('already connected');
        if (isConnected) {
            return {
                success: true,
                message: `Successfully switched '${model}' to wireless mode! Connected to ${connectTarget}. You can now unplug the USB cable.`,
                serial: connectTarget,
                ip: deviceIp,
                model,
            };
        }
        else {
            return {
                success: false,
                message: `TCP/IP port 5555 enabled on '${model}', but 'adb connect ${connectTarget}' returned: ${connectOut.stdout.trim() || connectOut.stderr.trim()}. Verify PC and phone share the exact same Wi-Fi subnet.`,
                serial: usbSerial,
                ip: deviceIp,
                model,
            };
        }
    }
    async pairDevice(ip, port, code) {
        const target = `${ip}:${port}`;
        try {
            const result = await this.execAdb(['pair', target, code], { timeoutMs: 15000 });
            const text = `${result.stdout}\n${result.stderr}`;
            if (text.includes('Successfully paired')) {
                return {
                    success: true,
                    ip,
                    message: `Successfully paired with ${target}. Next, look at 'IP address & Port' on your Android device and connect using that port.`,
                };
            }
            else {
                return {
                    success: false,
                    ip,
                    message: `Pairing with ${target} failed: ${text.trim()}`,
                };
            }
        }
        catch (err) {
            return {
                success: false,
                ip,
                message: `Pairing error: ${err.message}`,
            };
        }
    }
    async connectDevice(ip, port = 5555) {
        const fullAddress = ip.includes(':') ? ip : `${ip}:${port}`;
        try {
            const result = await this.execAdb(['connect', fullAddress]);
            const text = `${result.stdout}\n${result.stderr}`;
            const isConnected = text.includes('connected to') || text.includes('already connected');
            return {
                success: isConnected,
                message: text.trim() || (isConnected ? `Connected to ${fullAddress}` : `Failed to connect to ${fullAddress}`),
                fullAddress,
            };
        }
        catch (err) {
            return {
                success: false,
                message: `Connection error: ${err.message}`,
                fullAddress,
            };
        }
    }
    async disconnectDevice(target) {
        try {
            const args = target ? ['disconnect', target] : ['disconnect'];
            const result = await this.execAdb(args);
            return {
                success: true,
                message: result.stdout.trim() || 'Disconnected.',
            };
        }
        catch (err) {
            return {
                success: false,
                message: `Disconnect error: ${err.message}`,
            };
        }
    }
    async captureLogcat(options = {}) {
        const { deviceId, filter, maxLines = 100, clearBefore } = options;
        if (clearBefore) {
            const clearArgs = deviceId ? ['-s', deviceId, 'logcat', '-c'] : ['logcat', '-c'];
            await this.execAdb(clearArgs).catch(() => { });
        }
        const args = deviceId ? ['-s', deviceId, 'logcat', '-d', '-v', 'time'] : ['logcat', '-d', '-v', 'time'];
        const { stdout } = await this.execAdb(args, { timeoutMs: 15000 });
        let lines = stdout.split(/\r?\n/);
        if (filter) {
            const regex = new RegExp(filter, 'i');
            lines = lines.filter((l) => regex.test(l));
        }
        return lines.slice(-maxLines).join('\n');
    }
    async takeScreenshot(deviceId, destinationPath, includeBase64 = false) {
        const adbBin = this.getAdbPath();
        const finalPath = destinationPath || path.join(os.tmpdir(), `screenshot-${Date.now()}.png`);
        const dir = path.dirname(finalPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        return new Promise((resolve, reject) => {
            const args = deviceId ? ['-s', deviceId, 'exec-out', 'screencap', '-p'] : ['exec-out', 'screencap', '-p'];
            const proc = spawn(adbBin, args, { windowsHide: true });
            const chunks = [];
            let stderr = '';
            proc.stdout.on('data', (chunk) => chunks.push(chunk));
            proc.stderr.on('data', (chunk) => {
                stderr += chunk.toString('utf8');
            });
            proc.on('error', (err) => reject(err));
            proc.on('close', (code) => {
                const buf = Buffer.concat(chunks);
                if ((code ?? 0) !== 0 || buf.length === 0) {
                    resolve({
                        success: false,
                        path: finalPath,
                        sizeBytes: buf.length,
                        error: stderr.trim() || `screencap exited with code ${code}`,
                    });
                    return;
                }
                fs.writeFileSync(finalPath, buf);
                const result = {
                    success: true,
                    path: finalPath,
                    sizeBytes: buf.length,
                };
                if (includeBase64 && buf.length <= 6 * 1024 * 1024) {
                    result.previewDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
                }
                resolve(result);
            });
        });
    }
    startQrPairing() {
        const now = Date.now();
        for (const [id, sess] of this.qrSessions.entries()) {
            if (sess.expiresAt < now)
                this.qrSessions.delete(id);
        }
        const sessionId = crypto.randomBytes(6).toString('hex');
        const serviceName = `ADB_WIFI_${crypto.randomBytes(4).toString('hex')}`;
        const password = crypto.randomBytes(6).toString('hex');
        const payload = `WIFI:T:ADB;S:${serviceName};P:${password};;`;
        const qrDataUrl = generateQrDataUrl(payload);
        const expiresInSeconds = 120;
        this.qrSessions.set(sessionId, {
            sessionId,
            serviceName,
            password,
            payload,
            expiresAt: now + expiresInSeconds * 1000,
            status: 'waiting',
        });
        return { sessionId, serviceName, payload, qrDataUrl, expiresInSeconds };
    }
    async pollQrPairing(sessionId) {
        const session = this.qrSessions.get(sessionId);
        if (!session) {
            return { status: 'expired', message: 'QR pairing session not found or expired.' };
        }
        if (Date.now() > session.expiresAt) {
            session.status = 'expired';
            this.qrSessions.delete(sessionId);
            return { status: 'expired', message: 'QR code expired. Generate a new QR code to try again.' };
        }
        const mdnsOut = await this.execAdb(['mdns', 'services'], { timeoutMs: 8000 });
        const lines = mdnsOut.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (session.status === 'waiting') {
            for (const line of lines) {
                if (!line.includes('_adb-tls-pairing._tcp') || !line.includes(session.serviceName))
                    continue;
                const addrMatch = line.match(/(\d{1,3}(?:\.\d{1,3}){3}):(\d+)/);
                if (!addrMatch)
                    continue;
                const ip = addrMatch[1];
                const pairPort = addrMatch[2];
                const pairRes = await this.execAdb(['pair', `${ip}:${pairPort}`, session.password], { timeoutMs: 15000 });
                const pairText = `${pairRes.stdout}\n${pairRes.stderr}`;
                if (pairText.includes('Successfully paired')) {
                    session.status = 'paired';
                    session.deviceIp = ip;
                    break;
                }
                else {
                    session.status = 'error';
                    return { status: 'error', message: `QR pairing failed: ${pairText.trim()}` };
                }
            }
        }
        if (session.status === 'paired' && session.deviceIp) {
            for (const line of lines) {
                if (!line.includes('_adb-tls-connect._tcp'))
                    continue;
                const addrMatch = line.match(/(\d{1,3}(?:\.\d{1,3}){3}):(\d+)/);
                if (addrMatch && addrMatch[1] === session.deviceIp) {
                    const target = `${addrMatch[1]}:${addrMatch[2]}`;
                    const connRes = await this.execAdb(['connect', target], { timeoutMs: 10000 });
                    const connText = `${connRes.stdout}\n${connRes.stderr}`;
                    if (connText.includes('connected to') || connText.includes('already connected')) {
                        session.status = 'connected';
                        this.qrSessions.delete(sessionId);
                        return {
                            status: 'connected',
                            message: `Paired and connected wirelessly to ${target}!`,
                            deviceIp: session.deviceIp,
                            connectAddress: target,
                        };
                    }
                }
            }
            // Also check if adb already auto-connected via mDNS
            const devices = await this.listDevices();
            const readyWifi = devices.find((d) => d.isWireless && d.state === 'device');
            if (readyWifi) {
                session.status = 'connected';
                this.qrSessions.delete(sessionId);
                return {
                    status: 'connected',
                    message: `Paired and connected wirelessly (${readyWifi.serial})!`,
                    deviceIp: session.deviceIp,
                    connectAddress: readyWifi.serial,
                };
            }
            return {
                status: 'paired',
                message: `Paired with ${session.deviceIp}. Waiting for wireless ADB connection...`,
                deviceIp: session.deviceIp,
            };
        }
        return {
            status: 'waiting',
            message: 'Waiting for phone to scan QR code (Developer options → Wireless debugging → Pair device with QR code)...',
        };
    }
}
