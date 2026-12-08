export type ProjectType = 'unity' | 'android-gradle' | 'capacitor' | 'flutter' | 'unknown';
export type BuildVariant = 'debug' | 'release';
export interface AndroidDeviceInfo {
    serial: string;
    state: 'device' | 'offline' | 'unauthorized' | string;
    isWireless: boolean;
    model: string;
    androidVersion?: string;
    apiLevel?: string;
    batteryLevel?: number;
    product?: string;
    device?: string;
}
export interface EnvironmentInfo {
    sdkRoot: string;
    adbPath: string;
    isAdbValid: boolean;
    adbSource: string;
    unityHubDir: string;
    detectedUnityVersions: string[];
    defaultUnityExe: string | null;
    javaHome?: string | null;
    flutterPath?: string | null;
    aaptPath?: string | null;
}
export interface ProjectTargetCandidate {
    label: string;
    path: string;
    projectType: ProjectType;
}
export interface UnityProjectInfo {
    projectPath: string;
    projectType: ProjectType;
    isValidProject: boolean;
    isValidUnityProject: boolean;
    buildSystemLabel: string;
    unityVersion: string;
    productName: string;
    packageId?: string;
    isEditorOpen: boolean;
    hasDeployerPackage: boolean;
    buildTarget: string;
    scenesInBuild: string[];
    defaultApkPath?: string;
    defaultApkExists?: boolean;
    defaultAabPath?: string;
    defaultAabExists?: boolean;
    manifestDependencies?: Record<string, string>;
    gradleProjectPath?: string;
    hasGradleWrapper?: boolean;
    gradleVersion?: string;
    appModule?: string;
    hasReleaseSigning?: boolean;
    detectedTargets?: ProjectTargetCandidate[];
}
export type ProjectInfo = UnityProjectInfo;
export interface ProjectSummary {
    name: string;
    path: string;
    version?: string;
    projectType?: ProjectType;
}
export interface BuildOptions {
    projectPath: string;
    outputPath?: string;
    unityExe?: string;
    development?: boolean;
    allowDebugging?: boolean;
    buildAppBundle?: boolean;
    buildVariant?: BuildVariant;
}
export interface BuildResult {
    success: boolean;
    outputPath: string;
    logPath: string;
    durationSeconds: number;
    projectType?: ProjectType;
    errorOutput?: string;
}
export interface DeployOptions {
    apkPath: string;
    deviceId?: string;
    packageId?: string;
    cleanInstall?: boolean;
    allowDowngrade?: boolean;
    autoReinstallOnConflict?: boolean;
    launch?: boolean;
}
export interface BuildAndDeployOptions extends BuildOptions {
    deviceId?: string;
    packageId?: string;
    cleanInstall?: boolean;
    launch?: boolean;
}
export interface LogcatOptions {
    deviceId?: string;
    filter?: string;
    maxLines?: number;
    clearBeforeCapture?: boolean;
}
