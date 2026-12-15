import type { BuildOptions, BuildResult, ProjectSummary, UnityProjectInfo } from '../types/index.js';
export declare class UnityService {
    private rootPackagePath;
    constructor(rootPackagePath?: string);
    private getUnityHubDataDir;
    private resolveUnityExecutable;
    getUnityHubEditorDir(): string;
    getUnityEnvironment(preferredVersion?: string): {
        unityHubDir: string;
        detectedUnityVersions: string[];
        defaultUnityExe: string | null;
    };
    inspectProject(projectPath: string): Promise<UnityProjectInfo>;
    listUnityHubProjects(): Promise<ProjectSummary[]>;
    findUnityExecutable(preferredVersion?: string): Promise<string | null>;
    installToProject(targetProjectPath: string): Promise<{
        success: boolean;
        message: string;
    }>;
    buildAndroid(options: BuildOptions): Promise<BuildResult>;
}
