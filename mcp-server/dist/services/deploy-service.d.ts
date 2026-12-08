import type { AdbService } from './adb-service.js';
import type { UnityService } from './unity-service.js';
import type { AndroidProjectService } from './android-project-service.js';
import type { BuildAndDeployOptions, DeployOptions } from '../types/index.js';
export declare class DeployService {
    private adbService;
    private unityService;
    private androidProjectService?;
    constructor(adbService: AdbService, unityService: UnityService, androidProjectService?: AndroidProjectService | undefined);
    findLatestApk(projectPath?: string): Promise<string | null>;
    deployApk(options: DeployOptions): Promise<{
        success: boolean;
        message: string;
        apkPath?: string;
        packageId?: string;
        deviceId?: string;
    }>;
    buildAndDeploy(options: BuildAndDeployOptions): Promise<{
        success: boolean;
        message: string;
        apkPath?: string;
        packageId?: string;
        deviceId?: string;
        buildDurationSeconds?: number;
        errorOutput?: string;
    }>;
}
