import { AdbService } from './adb-service.js';
import { UnityService } from './unity-service.js';
import { AndroidProjectService } from './android-project-service.js';
import { DeployService } from './deploy-service.js';
export function createToolContext(rootDir) {
    const adbService = new AdbService(rootDir);
    const unityService = new UnityService(rootDir);
    const androidProjectService = new AndroidProjectService();
    const deployService = new DeployService(adbService, unityService, androidProjectService);
    return { adbService, unityService, androidProjectService, deployService };
}
export function buildEnvironmentInfo(ctx, preferredUnityVersion, forceRedetect = false) {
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
        aaptPath: ctx.adbService.findAaptPath(),
    };
}
export async function inspectAnyProject(ctx, projectPath) {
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
export async function listAllProjects(ctx) {
    const [unityProjects, androidProjects] = await Promise.all([
        ctx.unityService.listUnityHubProjects(),
        ctx.androidProjectService.listAndroidProjects(),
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
export async function buildAnyProject(ctx, options) {
    const unityInfo = await ctx.unityService.inspectProject(options.projectPath);
    if (unityInfo.isValidUnityProject) {
        return await ctx.unityService.buildAndroid(options);
    }
    const androidInfo = await ctx.androidProjectService.inspectAndroidProject(options.projectPath);
    if (androidInfo.isValidProject) {
        return await ctx.androidProjectService.buildAndroidProject(options, ctx.adbService.getDetectionInfo().sdkRoot);
    }
    throw new Error(`Project '${options.projectPath}' is neither a valid Unity project (Assets/ missing) nor a recognized Android Gradle / Flutter project.`);
}
export async function getWindowState(ctx, projectPath) {
    const [projects, devices, wifiEndpoints] = await Promise.all([
        listAllProjects(ctx),
        ctx.adbService.listDevices().catch(() => []),
        ctx.adbService.discoverMdnsServices().catch(() => []),
    ]);
    let currentProject = projectPath ? await inspectAnyProject(ctx, projectPath) : null;
    if (!currentProject && projects.length > 0) {
        currentProject = await inspectAnyProject(ctx, projects[0].path);
    }
    const environment = buildEnvironmentInfo(ctx, currentProject?.isValidUnityProject ? currentProject.unityVersion : undefined);
    return {
        environment,
        devices,
        wifiEndpoints,
        projects,
        currentProject,
    };
}
export async function executeTool(ctx, name, args = {}) {
    switch (name) {
        case 'open_wireless_deployer':
        case 'get_window_state':
            return await getWindowState(ctx, args.projectPath);
        case 'get_environment_info':
            return buildEnvironmentInfo(ctx, args.unityVersion, Boolean(args.redetect));
        case 'set_adb_path': {
            ctx.adbService.setCustomPaths({
                sdkRoot: args.sdkRoot,
                adbPath: args.adbPath,
                redetect: Boolean(args.redetect),
            });
            return buildEnvironmentInfo(ctx, args.unityVersion);
        }
        case 'list_devices':
            return await ctx.adbService.listDevices();
        case 'discover_wifi_devices':
            return await ctx.adbService.discoverMdnsServices();
        case 'usb_to_wireless':
            return await ctx.adbService.usbToWireless(args.timeoutSeconds || 15);
        case 'pair_device':
            return await ctx.adbService.pairDevice(args.ip, Number(args.port), String(args.pairingCode));
        case 'start_qr_pairing':
            return ctx.adbService.startQrPairing();
        case 'poll_qr_pairing':
            return await ctx.adbService.pollQrPairing(String(args.sessionId));
        case 'connect_device':
            return await ctx.adbService.connectDevice(args.ip, args.port ? Number(args.port) : 5555);
        case 'disconnect_device':
            return await ctx.adbService.disconnectDevice(args.target);
        case 'get_unity_project_info':
        case 'inspect_project':
            return await inspectAnyProject(ctx, args.projectPath);
        case 'list_unity_projects':
            return await ctx.unityService.listUnityHubProjects();
        case 'list_android_projects':
            return await ctx.androidProjectService.listAndroidProjects();
        case 'list_projects':
            return await listAllProjects(ctx);
        case 'install_to_unity_project':
            return await ctx.unityService.installToProject(args.targetProjectPath);
        case 'build_unity_android':
        case 'build_android_app':
            return await buildAnyProject(ctx, args);
        case 'deploy_apk':
            return await ctx.deployService.deployApk(args);
        case 'build_and_deploy':
            return await ctx.deployService.buildAndDeploy(args);
        case 'launch_app': {
            const fullArgs = args.deviceId
                ? ['-s', args.deviceId, 'shell', 'monkey', '-p', args.packageId, '-c', 'android.intent.category.LAUNCHER', '1']
                : ['shell', 'monkey', '-p', args.packageId, '-c', 'android.intent.category.LAUNCHER', '1'];
            const res = await ctx.adbService.execAdb(fullArgs);
            const launched = res.stdout.includes('Events injected: 1');
            return {
                success: launched || res.exitCode === 0,
                message: launched
                    ? `Launched ${args.packageId}`
                    : res.stdout.trim() || res.stderr.trim() || `Launch exit code ${res.exitCode}`,
                ...res,
            };
        }
        case 'stop_app': {
            const fullArgs = args.deviceId
                ? ['-s', args.deviceId, 'shell', 'am', 'force-stop', args.packageId]
                : ['shell', 'am', 'force-stop', args.packageId];
            const res = await ctx.adbService.execAdb(fullArgs);
            return {
                success: res.exitCode === 0,
                message: `Force stopped ${args.packageId}`,
                ...res,
            };
        }
        case 'uninstall_app': {
            const fullArgs = args.deviceId
                ? ['-s', args.deviceId, 'uninstall', args.packageId]
                : ['uninstall', args.packageId];
            const res = await ctx.adbService.execAdb(fullArgs);
            const ok = res.stdout.includes('Success') || res.exitCode === 0;
            return {
                success: ok,
                message: res.stdout.trim() || res.stderr.trim() || 'Uninstall completed',
                ...res,
            };
        }
        case 'capture_device_logs':
            return await ctx.adbService.captureLogcat({
                deviceId: args.deviceId,
                filter: args.filter,
                maxLines: args.maxLines,
                clearBefore: args.clearBeforeCapture,
            });
        case 'take_device_screenshot':
            return await ctx.adbService.takeScreenshot(args.deviceId, args.destinationPath, Boolean(args.includeBase64));
        case 'run_adb_command': {
            const fullArgs = args.deviceId ? ['-s', args.deviceId, ...args.args] : args.args;
            return await ctx.adbService.execAdb(fullArgs);
        }
        default:
            throw new Error(`Unknown tool: ${name}`);
    }
}
