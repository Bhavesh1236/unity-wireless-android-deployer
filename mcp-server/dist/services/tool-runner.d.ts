import { AdbService } from './adb-service.js';
import { UnityService } from './unity-service.js';
import { AndroidProjectService } from './android-project-service.js';
import { DeployService } from './deploy-service.js';
import type { BuildOptions, EnvironmentInfo, ProjectInfo, ProjectSummary } from '../types/index.js';
export interface ToolContext {
    adbService: AdbService;
    unityService: UnityService;
    androidProjectService: AndroidProjectService;
    deployService: DeployService;
}
export declare function createToolContext(rootDir?: string): ToolContext;
export declare function buildEnvironmentInfo(ctx: ToolContext, preferredUnityVersion?: string, forceRedetect?: boolean): EnvironmentInfo;
export declare function inspectAnyProject(ctx: ToolContext, projectPath: string): Promise<ProjectInfo>;
export declare function listAllProjects(ctx: ToolContext): Promise<ProjectSummary[]>;
export declare function buildAnyProject(ctx: ToolContext, options: BuildOptions): Promise<import("../types/index.js").BuildResult>;
export declare function getWindowState(ctx: ToolContext, projectPath?: string): Promise<{
    environment: EnvironmentInfo;
    devices: never[] | import("../types/index.js").AndroidDeviceInfo[];
    wifiEndpoints: never[] | import("./adb-service.js").DiscoveredWifiEndpoint[];
    projects: ProjectSummary[];
    currentProject: import("../types/index.js").UnityProjectInfo | null;
}>;
export declare function executeTool(ctx: ToolContext, name: string, args?: Record<string, any>): Promise<any>;
