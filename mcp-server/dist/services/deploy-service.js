import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { findNewestFile } from '../utils/path-helpers.js';
export class DeployService {
    adbService;
    unityService;
    androidProjectService;
    constructor(adbService, unityService, androidProjectService) {
        this.adbService = adbService;
        this.unityService = unityService;
        this.androidProjectService = androidProjectService;
    }
    async findLatestApk(projectPath) {
        const searchDirs = [];
        if (projectPath) {
            searchDirs.push(path.join(projectPath, 'Builds'));
            searchDirs.push(projectPath);
        }
        searchDirs.push('D:\\Build');
        searchDirs.push(path.join(os.homedir(), 'Desktop'));
        searchDirs.push(path.join(os.homedir(), 'Downloads'));
        let newestApk = null;
        for (const dir of searchDirs) {
            if (!fs.existsSync(dir))
                continue;
            const found = findNewestFile(dir, (name) => name.toLowerCase().endsWith('.apk'), 3);
            if (!found)
                continue;
            try {
                const stat = fs.statSync(found);
                if (!newestApk || stat.mtimeMs > newestApk.mtime) {
                    newestApk = { path: found, mtime: stat.mtimeMs };
                }
            }
            catch {
                // Ignore stat error
            }
        }
        return newestApk ? newestApk.path : null;
    }
    async deployApk(options) {
        const { apkPath, cleanInstall, allowDowngrade = true, launch = true, autoReinstallOnConflict = true, } = options;
        if (!apkPath || !apkPath.trim()) {
            return {
                success: false,
                message: 'APK path is empty. Provide a full .apk file path or folder containing an .apk.',
            };
        }
        let resolvedApkPath = path.resolve(apkPath.trim());
        if (!fs.existsSync(resolvedApkPath)) {
            return {
                success: false,
                message: `APK file does not exist at '${apkPath}'`,
            };
        }
        const stat = fs.statSync(resolvedApkPath);
        if (stat.isDirectory()) {
            const discoveredApk = findNewestFile(resolvedApkPath, (fileName) => fileName.toLowerCase().endsWith('.apk') && !fileName.toLowerCase().includes('-unsigned'), 3) || findNewestFile(resolvedApkPath, (fileName) => fileName.toLowerCase().endsWith('.apk'), 3);
            if (!discoveredApk) {
                return {
                    success: false,
                    message: `'${apkPath}' is a folder and contains no .apk files. Run a build first or specify a full .apk file path (e.g. '${path.join(resolvedApkPath, 'App.apk')}').`,
                };
            }
            resolvedApkPath = discoveredApk;
        }
        else if (!stat.isFile()) {
            return {
                success: false,
                message: `Target path '${resolvedApkPath}' is not a regular file.`,
            };
        }
        if (path.extname(resolvedApkPath).toLowerCase() !== '.apk') {
            return {
                success: false,
                message: `Invalid package file '${resolvedApkPath}': adb install only accepts .apk files (Android App Bundles .aab cannot be installed directly).`,
            };
        }
        const devices = await this.adbService.listDevices();
        const readyDevices = devices.filter((d) => d.state === 'device');
        if (readyDevices.length === 0) {
            return {
                success: false,
                message: 'No active Android devices connected. Please connect a device via USB or Wi-Fi first.',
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
            const possibleProject = path.resolve(path.dirname(resolvedApkPath), '..');
            const unityInfo = await this.unityService.inspectProject(possibleProject);
            if (unityInfo.packageId) {
                packageId = unityInfo.packageId;
            }
            else if (this.androidProjectService) {
                const androidInfo = await this.androidProjectService.inspectAndroidProject(possibleProject);
                if (androidInfo.packageId)
                    packageId = androidInfo.packageId;
            }
        }
        if (cleanInstall && packageId) {
            await this.adbService.execAdb(['-s', targetDevice, 'uninstall', packageId]).catch(() => { });
        }
        const installFlags = allowDowngrade ? ['-r', '-d'] : ['-r'];
        const installResult = await this.adbService.execAdb(['-s', targetDevice, 'install', ...installFlags, resolvedApkPath]);
        const installLog = `${installResult.stdout}\n${installResult.stderr}`;
        if (!installLog.includes('Success')) {
            if (autoReinstallOnConflict &&
                packageId &&
                (installLog.includes('INSTALL_FAILED_UPDATE_INCOMPATIBLE') || installLog.includes('INSTALL_FAILED_SHARED_USER_INCOMPATIBLE'))) {
                await this.adbService.execAdb(['-s', targetDevice, 'uninstall', packageId]);
                const retryResult = await this.adbService.execAdb(['-s', targetDevice, 'install', resolvedApkPath]);
                const retryLog = `${retryResult.stdout}\n${retryResult.stderr}`;
                if (!retryLog.includes('Success')) {
                    return {
                        success: false,
                        message: `Installation failed after uninstalling old version: ${retryLog.trim()}`,
                        apkPath: resolvedApkPath,
                        packageId,
                        deviceId: targetDevice,
                    };
                }
            }
            else {
                return {
                    success: false,
                    message: `Installation failed: ${installLog.trim()}`,
                    apkPath: resolvedApkPath,
                    packageId,
                    deviceId: targetDevice,
                };
            }
        }
        let launched = false;
        if (launch && packageId) {
            await this.adbService
                .execAdb(['-s', targetDevice, 'shell', 'am', 'force-stop', packageId])
                .catch(() => { });
            const launchResult = await this.adbService.execAdb([
                '-s',
                targetDevice,
                'shell',
                'monkey',
                '-p',
                packageId,
                '-c',
                'android.intent.category.LAUNCHER',
                '1',
            ]);
            launched = launchResult.stdout.includes('Events injected: 1');
        }
        return {
            success: true,
            message: `APK '${path.basename(resolvedApkPath)}' installed on ${targetDevice}${launched ? ` and launched '${packageId}'` : ''}!`,
            apkPath: resolvedApkPath,
            packageId,
            deviceId: targetDevice,
        };
    }
    async buildAndDeploy(options) {
        if (options.buildAppBundle) {
            return {
                success: false,
                message: 'Cannot deploy an Android App Bundle (.aab) directly to a device via ADB. Uncheck App Bundle (AAB) or run Build AAB without Auto-Install.',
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
                message: `Project '${options.projectPath}' is neither a valid Unity project (Assets/ missing) nor a recognized Android Gradle / Flutter project.`,
            };
        }
        if (projectInfo.isValidUnityProject && projectInfo.isEditorOpen) {
            return {
                success: false,
                message: `Unity Editor is open with project '${options.projectPath}'. Close the Editor or specify an existing APK with deploy_apk to proceed without building.`,
            };
        }
        const buildResult = projectInfo.isValidUnityProject
            ? await this.unityService.buildAndroid(options)
            : await this.androidProjectService.buildAndroidProject(options, this.adbService.getDetectionInfo().sdkRoot);
        if (!buildResult.success) {
            return {
                success: false,
                message: `Android build failed after ${buildResult.durationSeconds}s.`,
                apkPath: buildResult.outputPath,
                errorOutput: buildResult.errorOutput,
            };
        }
        const deployResult = await this.deployApk({
            apkPath: buildResult.outputPath,
            deviceId: options.deviceId,
            packageId: options.packageId || projectInfo.packageId,
            cleanInstall: options.cleanInstall,
            launch: options.launch ?? true,
        });
        return {
            success: deployResult.success,
            message: `Build & Deploy Pipeline Complete (${buildResult.durationSeconds}s build). ${deployResult.message}`,
            apkPath: deployResult.apkPath || buildResult.outputPath,
            packageId: deployResult.packageId,
            deviceId: deployResult.deviceId,
            buildDurationSeconds: buildResult.durationSeconds,
        };
    }
}
