import type { BuildOptions, BuildResult, ProjectInfo, ProjectSummary } from '../types/index.js';
export declare class AndroidProjectService {
    private getDefaultWorkspaceRoots;
    findJavaHome(): string | null;
    findFlutterExecutable(): string | null;
    private javaExeName;
    private hasGradleFiles;
    private hasGradleWrapper;
    private isFlutterSdkDir;
    private detectAppModule;
    private resolveGradleLocation;
    private readGradleMetadata;
    private findBuiltArtifact;
    private findCapacitorRoot;
    private resolveNodeTool;
    private resolveNpmExecutable;
    private resolveCapCommand;
    private wrapCommandForPlatform;
    listAndroidProjects(): Promise<ProjectSummary[]>;
    inspectAndroidProject(projectPath: string): Promise<ProjectInfo>;
    buildAndroidProject(options: BuildOptions, sdkRoot?: string): Promise<BuildResult>;
    private runBuildCommand;
    private invalidProjectInfo;
}
