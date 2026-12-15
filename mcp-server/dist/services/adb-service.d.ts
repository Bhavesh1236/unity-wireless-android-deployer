import type { AndroidDeviceInfo } from '../types/index.js';
export interface AdbDetectionResult {
    adbPath: string;
    sdkRoot: string;
    isAdbValid: boolean;
    adbSource: string;
}
export interface QrPairingSession {
    sessionId: string;
    serviceName: string;
    password: string;
    payload: string;
    expiresAt: number;
    status: 'waiting' | 'paired' | 'connected' | 'expired' | 'error';
    deviceIp?: string;
}
export declare class AdbService {
    private adbPath;
    private sdkRoot;
    private adbSource;
    private customAdbPath;
    private customSdkRoot;
    private rootDir;
    private qrSessions;
    constructor(rootDir?: string);
    private getExeName;
    private static isWirelessSerial;
    private resolveFromSdkRoot;
    private getUnityHubEditorDirs;
    private getAndroidSdkCandidates;
    private findExecutableInPath;
    private detectAdb;
    getDetectionInfo(forceRedetect?: boolean): AdbDetectionResult;
    setCustomPaths(options: {
        sdkRoot?: string;
        adbPath?: string;
        redetect?: boolean;
    }): AdbDetectionResult;
    getAdbPath(): string;
    findAaptPath(): string | null;
    extractPackageIdFromApk(apkPath: string): Promise<string | undefined>;
    private findAdbInUnityHub;
    execAdb(args: string[], options?: {
        timeoutMs?: number;
        maxBuffer?: number;
    }): Promise<{
        stdout: string;
        stderr: string;
        exitCode: number;
    }>;
    listDevices(): Promise<AndroidDeviceInfo[]>;
    usbToWireless(timeoutSeconds?: number): Promise<{
        success: boolean;
        message: string;
        serial?: string;
        ip?: string;
        model?: string;
    }>;
    pairDevice(ip: string, port: number, code: string): Promise<{
        success: boolean;
        message: string;
        ip: string;
    }>;
    connectDevice(ip: string, port?: number): Promise<{
        success: boolean;
        message: string;
        fullAddress: string;
    }>;
    disconnectDevice(target?: string): Promise<{
        success: boolean;
        message: string;
    }>;
    captureLogcat(options?: {
        deviceId?: string;
        filter?: string;
        maxLines?: number;
        clearBefore?: boolean;
    }): Promise<string>;
    takeScreenshot(deviceId?: string, destinationPath?: string, includeBase64?: boolean): Promise<{
        success: boolean;
        path: string;
        sizeBytes: number;
        previewDataUrl?: string;
        error?: string;
    }>;
    startQrPairing(): {
        sessionId: string;
        serviceName: string;
        payload: string;
        qrDataUrl: string;
        expiresInSeconds: number;
    };
    pollQrPairing(sessionId: string): Promise<{
        status: 'waiting' | 'paired' | 'connected' | 'expired' | 'error';
        message: string;
        deviceIp?: string;
        connectAddress?: string;
    }>;
}
