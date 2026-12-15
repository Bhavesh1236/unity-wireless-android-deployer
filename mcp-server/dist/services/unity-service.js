import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveBuildOutputPath, sanitizeProductName } from '../utils/path-helpers.js';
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
export class UnityService {
    rootPackagePath;
    constructor(rootPackagePath) {
        this.rootPackagePath = rootPackagePath || path.resolve(__dirname, '../../..');
    }
    getUnityHubDataDir() {
        if (process.platform === 'win32') {
            return process.env.APPDATA ? path.join(process.env.APPDATA, 'UnityHub') : null;
        }
        if (process.platform === 'darwin') {
            return path.join(os.homedir(), 'Library', 'Application Support', 'UnityHub');
        }
        return path.join(os.homedir(), '.config', 'UnityHub');
    }
    resolveUnityExecutable(hubDir, version) {
        if (process.platform === 'win32') {
            return path.join(hubDir, version, 'Editor', 'Unity.exe');
        }
        if (process.platform === 'darwin') {
            return path.join(hubDir, version, 'Unity.app', 'Contents', 'MacOS', 'Unity');
        }
        return path.join(hubDir, version, 'Editor', 'Unity');
    }
    getUnityHubEditorDir() {
        const hubDataDir = this.getUnityHubDataDir();
        if (hubDataDir) {
            const secondaryFile = path.join(hubDataDir, 'secondaryInstallPath.json');
            if (fs.existsSync(secondaryFile)) {
                try {
                    const parsed = JSON.parse(fs.readFileSync(secondaryFile, 'utf8'));
                    if (typeof parsed === 'string' && fs.existsSync(parsed)) {
                        return parsed;
                    }
                }
                catch {
                    // Ignore invalid JSON
                }
            }
        }
        if (process.platform === 'darwin') {
            return '/Applications/Unity/Hub/Editor';
        }
        if (process.platform !== 'win32') {
            return path.join(os.homedir(), 'Unity', 'Hub', 'Editor');
        }
        return 'C:\\Program Files\\Unity\\Hub\\Editor';
    }
    getUnityEnvironment(preferredVersion) {
        const unityHubDir = this.getUnityHubEditorDir();
        const detectedUnityVersions = [];
        if (fs.existsSync(unityHubDir)) {
            try {
                for (const ver of fs.readdirSync(unityHubDir)) {
                    const exe = this.resolveUnityExecutable(unityHubDir, ver);
                    if (fs.existsSync(exe)) {
                        detectedUnityVersions.push(ver);
                    }
                }
            }
            catch {
                // Ignore
            }
        }
        detectedUnityVersions.sort().reverse();
        let defaultUnityExe = null;
        if (preferredVersion && detectedUnityVersions.includes(preferredVersion)) {
            defaultUnityExe = this.resolveUnityExecutable(unityHubDir, preferredVersion);
        }
        else if (detectedUnityVersions.length > 0) {
            defaultUnityExe = this.resolveUnityExecutable(unityHubDir, detectedUnityVersions[0]);
        }
        return {
            unityHubDir,
            detectedUnityVersions,
            defaultUnityExe,
        };
    }
    async inspectProject(projectPath) {
        const absPath = path.resolve(projectPath);
        const assetsDir = path.join(absPath, 'Assets');
        const projectSettingsDir = path.join(absPath, 'ProjectSettings');
        const packagesManifest = path.join(absPath, 'Packages', 'manifest.json');
        const isValid = fs.existsSync(assetsDir) &&
            fs.statSync(assetsDir).isDirectory() &&
            (fs.existsSync(projectSettingsDir) || fs.existsSync(packagesManifest)) &&
            !fs.existsSync(path.join(absPath, 'pubspec.yaml'));
        let unityVersion = 'Unknown';
        let productName = 'UnityGame';
        let packageId;
        let hasDeployerPackage = false;
        const scenesInBuild = [];
        let manifestDependencies;
        const lockfilePath = path.join(absPath, 'Temp', 'UnityLockfile');
        const isEditorOpen = fs.existsSync(lockfilePath);
        if (isValid) {
            const versionFile = path.join(absPath, 'ProjectSettings', 'ProjectVersion.txt');
            if (fs.existsSync(versionFile)) {
                const content = fs.readFileSync(versionFile, 'utf8');
                const match = content.match(/m_EditorVersion:\s*(.+)/);
                if (match)
                    unityVersion = match[1].trim();
            }
            const settingsFile = path.join(absPath, 'ProjectSettings', 'ProjectSettings.asset');
            if (fs.existsSync(settingsFile)) {
                const content = fs.readFileSync(settingsFile, 'utf8');
                const prodMatch = content.match(/productName:\s*(.+)/);
                if (prodMatch)
                    productName = prodMatch[1].trim();
                const pkgMatch = content.match(/Android:\s*([a-zA-Z0-9_\.]+)/);
                if (pkgMatch) {
                    packageId = pkgMatch[1].trim();
                }
                else {
                    const appMatch = content.match(/applicationIdentifier:\s*(.+)/);
                    if (appMatch)
                        packageId = appMatch[1].trim();
                }
            }
            const buildSettings = path.join(absPath, 'ProjectSettings', 'EditorBuildSettings.asset');
            if (fs.existsSync(buildSettings)) {
                const content = fs.readFileSync(buildSettings, 'utf8');
                const sceneMatches = content.matchAll(/path:\s*(Assets\/[^\r\n]+\.unity)/g);
                for (const m of sceneMatches) {
                    scenesInBuild.push(m[1].trim());
                }
            }
            const manifestPath = path.join(absPath, 'Packages', 'manifest.json');
            if (fs.existsSync(manifestPath)) {
                try {
                    const manifestJson = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
                    manifestDependencies = manifestJson.dependencies || {};
                    if (manifestJson.dependencies &&
                        (manifestJson.dependencies['com.universal.wireless-android-deployer'] ||
                            manifestJson.dependencies['com.bhavesh.wirelessdeployer'])) {
                        hasDeployerPackage = true;
                    }
                }
                catch {
                    // Ignore parse errors
                }
            }
            const scriptInEditor = path.join(absPath, 'Assets', 'Editor', 'UniversalWirelessAndroidDeployer.cs');
            if (fs.existsSync(scriptInEditor)) {
                hasDeployerPackage = true;
            }
        }
        const safeProductName = sanitizeProductName(productName, 'UnityGame');
        const defaultApkPath = path.join(absPath, 'Builds', `${safeProductName}.apk`);
        const defaultAabPath = path.join(absPath, 'Builds', `${safeProductName}.aab`);
        return {
            projectPath: absPath,
            projectType: isValid ? 'unity' : 'unknown',
            isValidProject: isValid,
            isValidUnityProject: isValid,
            buildSystemLabel: isValid ? `Unity ${unityVersion}` : 'Unknown',
            unityVersion,
            productName,
            packageId,
            isEditorOpen,
            hasDeployerPackage,
            buildTarget: 'Android',
            scenesInBuild,
            defaultApkPath,
            defaultApkExists: isValid && fs.existsSync(defaultApkPath),
            defaultAabPath,
            defaultAabExists: isValid && fs.existsSync(defaultAabPath),
            manifestDependencies,
        };
    }
    async listUnityHubProjects() {
        const hubDataDir = this.getUnityHubDataDir();
        if (!hubDataDir)
            return [];
        const hubProjectsFile = path.join(hubDataDir, 'projects-v1.json');
        if (!fs.existsSync(hubProjectsFile))
            return [];
        try {
            const data = JSON.parse(fs.readFileSync(hubProjectsFile, 'utf8'));
            const projects = [];
            if (data && data.data) {
                for (const key of Object.keys(data.data)) {
                    const item = data.data[key];
                    const pPath = item.path || item.projectPath;
                    if (pPath && fs.existsSync(pPath)) {
                        projects.push({
                            name: path.basename(pPath),
                            path: pPath,
                            version: item.version,
                            projectType: 'unity',
                        });
                    }
                }
            }
            return projects;
        }
        catch {
            return [];
        }
    }
    async findUnityExecutable(preferredVersion) {
        return this.getUnityEnvironment(preferredVersion).defaultUnityExe;
    }
    async installToProject(targetProjectPath) {
        const absTarget = path.resolve(targetProjectPath);
        if (!fs.existsSync(path.join(absTarget, 'Assets'))) {
            return {
                success: false,
                message: `Directory '${absTarget}' is not a valid Unity project (missing Assets folder).`,
            };
        }
        const manifestPath = path.join(absTarget, 'Packages', 'manifest.json');
        if (!fs.existsSync(manifestPath)) {
            return {
                success: false,
                message: `Packages/manifest.json not found in '${absTarget}'.`,
            };
        }
        const legacyCs = path.join(absTarget, 'Assets', 'Editor', 'UniversalWirelessAndroidDeployer.cs');
        if (fs.existsSync(legacyCs)) {
            try {
                fs.unlinkSync(legacyCs);
                const legacyMeta = `${legacyCs}.meta`;
                if (fs.existsSync(legacyMeta))
                    fs.unlinkSync(legacyMeta);
            }
            catch {
                // Ignore
            }
        }
        try {
            const manifestContent = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
            if (!manifestContent.dependencies) {
                manifestContent.dependencies = {};
            }
            const packageUri = `file:${this.rootPackagePath.replace(/\\/g, '/')}`;
            manifestContent.dependencies['com.universal.wireless-android-deployer'] = packageUri;
            fs.writeFileSync(manifestPath, JSON.stringify(manifestContent, null, 2), 'utf8');
            return {
                success: true,
                message: `Successfully registered Universal Wireless Android Deployer in '${path.join(absTarget, 'Packages', 'manifest.json')}': "com.universal.wireless-android-deployer": "${packageUri}"`,
            };
        }
        catch (err) {
            return {
                success: false,
                message: `Failed to update manifest.json: ${err.message}`,
            };
        }
    }
    async buildAndroid(options) {
        const info = await this.inspectProject(options.projectPath);
        if (!info.isValidUnityProject) {
            throw new Error(`Invalid Unity project path: ${options.projectPath}`);
        }
        if (info.isEditorOpen) {
            throw new Error(`Unity Editor is currently OPEN with project '${info.projectPath}' (Temp/UnityLockfile exists). Please close the Unity Editor window to allow batchmode build without lock collisions.`);
        }
        if (!info.hasDeployerPackage) {
            await this.installToProject(info.projectPath);
        }
        const unityExe = options.unityExe || (await this.findUnityExecutable(info.unityVersion));
        if (!unityExe || !fs.existsSync(unityExe)) {
            throw new Error(`Unity.exe not found on system. Looked in Unity Hub for version ${info.unityVersion}.`);
        }
        const extension = options.buildAppBundle ? 'aab' : 'apk';
        const outputPath = resolveBuildOutputPath(options.outputPath, path.join(info.projectPath, 'Builds'), info.productName, extension);
        const outDir = path.dirname(outputPath);
        if (!fs.existsSync(outDir)) {
            fs.mkdirSync(outDir, { recursive: true });
        }
        const logPath = path.join(info.projectPath, 'Temp', 'AndroidBuild.log');
        const logDir = path.dirname(logPath);
        if (!fs.existsSync(logDir)) {
            fs.mkdirSync(logDir, { recursive: true });
        }
        const args = [
            '-batchmode',
            '-quit',
            '-projectPath',
            info.projectPath,
            '-executeMethod',
            'UniversalWirelessDeployment.UniversalWirelessAndroidDeployer.BuildAndroidFromCommandLine',
            '-customBuildPath',
            outputPath,
            '-logFile',
            logPath,
        ];
        if (options.development)
            args.push('-developmentBuild');
        if (options.allowDebugging)
            args.push('-allowDebugging');
        if (options.buildAppBundle)
            args.push('-buildAppBundle');
        const startTime = Date.now();
        const prevOutputMtime = fs.existsSync(outputPath) ? fs.statSync(outputPath).mtimeMs : 0;
        return new Promise((resolve) => {
            const proc = spawn(unityExe, args, { windowsHide: true });
            proc.on('close', (code) => {
                const durationSeconds = Math.round((Date.now() - startTime) / 1000);
                const outputExists = fs.existsSync(outputPath);
                const outputUpdated = outputExists && (prevOutputMtime === 0 || fs.statSync(outputPath).mtimeMs > prevOutputMtime);
                const success = code === 0 && outputUpdated;
                let errorOutput;
                if (!success && fs.existsSync(logPath)) {
                    const logContent = fs.readFileSync(logPath, 'utf8');
                    const lines = logContent.split(/\r?\n/);
                    errorOutput = lines.slice(-40).join('\n');
                }
                if (code === 0 && outputExists && !outputUpdated) {
                    errorOutput = `Unity exited 0 without updating '${outputPath}'.\n${errorOutput || ''}`.trim();
                }
                resolve({
                    success,
                    outputPath,
                    logPath,
                    durationSeconds,
                    projectType: 'unity',
                    errorOutput,
                });
            });
        });
    }
}
