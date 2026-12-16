#!/usr/bin/env node
import * as http from 'node:http';
import { spawn } from 'node:child_process';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema, ListResourcesRequestSchema, ReadResourceRequestSchema, ListPromptsRequestSchema, GetPromptRequestSchema, ErrorCode, McpError, } from '@modelcontextprotocol/sdk/types.js';
import { buildEnvironmentInfo, createToolContext, executeTool, getWindowState, listAllProjects, } from './services/tool-runner.js';
import { getAppHtml } from './ui/app-html.js';
const APP_URI = 'ui://wireless-deployer/app.html';
const SHARED_VISIBILITY = { ui: { visibility: ['model', 'app'] } };
const APP_ONLY_VISIBILITY = { ui: { visibility: ['app'] } };
const ctx = createToolContext();
const server = new Server({
    name: 'unity-wireless-deployer',
    version: '1.0.0',
}, {
    capabilities: {
        tools: {},
        resources: {},
        prompts: {},
    },
});
// ---------------------------------------------------------------------------
// Tool Definitions (all <= 24 chars so plugin_server_tool <= 64 chars)
// ---------------------------------------------------------------------------
server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
        tools: [
            {
                name: 'open_wireless_deployer',
                title: 'Universal Wireless Android Deployer',
                description: 'Opens the Unity-style Universal Wireless Android Deployer window panel in Antigravity (side pane or full-page view).',
                inputSchema: {
                    type: 'object',
                    properties: {
                        projectPath: {
                            type: 'string',
                            description: 'Optional Unity project path to select on launch.',
                        },
                    },
                },
                _meta: {
                    ui: {
                        resourceUri: APP_URI,
                        visibility: ['model', 'app'],
                    },
                    'com.google.antigravity/ui': {
                        entrypoints: [
                            { type: 'aux_pane', title: 'Wireless Android Deployer' },
                            { type: 'global', title: 'Wireless Android Deployer' },
                        ],
                    },
                },
            },
            {
                name: 'get_window_state',
                description: 'App-only helper returning environment info, connected devices, Unity Hub projects, and inspected active project.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        projectPath: { type: 'string' },
                    },
                },
                _meta: APP_ONLY_VISIBILITY,
            },
            {
                name: 'get_environment_info',
                description: 'Detects Android SDK root, ADB executable path/validity, and installed Unity Editor versions from Unity Hub.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        unityVersion: { type: 'string', description: 'Optional preferred Unity version to match.' },
                        redetect: { type: 'boolean', description: 'Force re-detection of ADB and SDK paths.' },
                    },
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'set_adb_path',
                description: 'Configures a custom Android SDK root or ADB binary path, or resets detection back to automatic discovery.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        sdkRoot: { type: 'string', description: 'Path to Android SDK root folder.' },
                        adbPath: { type: 'string', description: 'Direct path to adb.exe / adb.' },
                        redetect: { type: 'boolean', description: 'Clear overrides and auto-detect again.' },
                        unityVersion: { type: 'string' },
                    },
                },
                _meta: APP_ONLY_VISIBILITY,
            },
            {
                name: 'list_devices',
                description: 'Lists all connected Android devices (USB and Wi-Fi) with model, OS version, connection type, and battery status.',
                inputSchema: {
                    type: 'object',
                    properties: {},
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'discover_wifi_devices',
                description: 'Discovers Android devices broadcasting Wireless Debugging pairing/connect endpoints on the local Wi-Fi network (uses ADB mDNS and macOS Bonjour dns-sd).',
                inputSchema: {
                    type: 'object',
                    properties: {},
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'usb_to_wireless',
                description: 'One-Click USB to Wireless ADB switcher: detects a USB-connected phone, switches ADB to TCP/IP port 5555, fetches the phone Wi-Fi IP address, and establishes a wireless connection.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        timeoutSeconds: {
                            type: 'number',
                            description: 'Maximum seconds to wait for USB phone connection (default 15).',
                        },
                    },
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'pair_device',
                description: 'Pairs with an Android 11+ device using Wi-Fi pairing code, IP, and pairing port.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        ip: { type: 'string', description: 'Device Wi-Fi IP address (e.g. 192.168.1.50).' },
                        port: { type: 'number', description: '5-digit Wi-Fi pairing port shown on the device.' },
                        pairingCode: { type: 'string', description: '6-digit Wi-Fi pairing code shown on the device.' },
                    },
                    required: ['ip', 'port', 'pairingCode'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'start_qr_pairing',
                description: 'Generates an Android 11+ Wireless Debugging QR code (WIFI:T:ADB;...) for zero-typing Wi-Fi pairing.',
                inputSchema: {
                    type: 'object',
                    properties: {},
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'poll_qr_pairing',
                description: 'Polls ADB mDNS services for a scanned QR pairing session and automatically pairs + connects.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        sessionId: { type: 'string', description: 'Session ID returned by start_qr_pairing.' },
                    },
                    required: ['sessionId'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'connect_device',
                description: 'Connects to an Android device over Wi-Fi using its IP and connection port (default 5555).',
                inputSchema: {
                    type: 'object',
                    properties: {
                        ip: { type: 'string', description: 'Device Wi-Fi IP address.' },
                        port: { type: 'number', description: 'Connection port (default 5555).' },
                    },
                    required: ['ip'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'disconnect_device',
                description: 'Disconnects a specific wireless Android device or all wireless devices.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        target: {
                            type: 'string',
                            description: 'Specific IP:Port to disconnect. If omitted, disconnects all wireless devices.',
                        },
                    },
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'get_unity_project_info',
                description: 'Inspects any Unity, Android Gradle, Capacitor, or Flutter project folder: reads productName, Android package ID, build system/Unity version, lockfile status, and APK status.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        projectPath: {
                            type: 'string',
                            description: 'Absolute or relative path to the Unity or Android project root.',
                        },
                    },
                    required: ['projectPath'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'inspect_project',
                description: 'Universal project inspector for Unity, Android Studio (Gradle), Capacitor, and Flutter Android projects.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        projectPath: {
                            type: 'string',
                            description: 'Absolute or relative path to the project root.',
                        },
                    },
                    required: ['projectPath'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'list_unity_projects',
                description: 'Discovers and lists all Unity projects registered in Unity Hub on this machine.',
                inputSchema: {
                    type: 'object',
                    properties: {},
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'list_android_projects',
                description: 'Discovers Android Gradle, Capacitor, and Flutter projects under local workspace folders (e.g. D:\\android).',
                inputSchema: {
                    type: 'object',
                    properties: {},
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'list_projects',
                description: 'Lists all discovered Unity Hub and Android/Flutter projects on this machine.',
                inputSchema: {
                    type: 'object',
                    properties: {},
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'install_to_unity_project',
                description: 'Integrates the Universal Wireless Android Deployer package into any Unity project by updating Packages/manifest.json.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        targetProjectPath: {
                            type: 'string',
                            description: 'Path to target Unity project where the package should be linked.',
                        },
                    },
                    required: ['targetProjectPath'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'build_unity_android',
                description: 'Builds a Unity, Android Gradle, Capacitor, or Flutter project into an Android APK or AAB.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        projectPath: { type: 'string', description: 'Path to the Unity or Android project root.' },
                        outputPath: { type: 'string', description: 'Optional custom output APK/AAB file or directory path.' },
                        development: { type: 'boolean', description: 'Enable development build (Unity).' },
                        allowDebugging: { type: 'boolean', description: 'Enable script debugging (Unity).' },
                        buildAppBundle: { type: 'boolean', description: 'Build Android App Bundle (.aab) instead of .apk.' },
                        buildVariant: { type: 'string', enum: ['debug', 'release'], description: 'Build variant for Android Gradle/Flutter projects (default debug).' },
                        unityExe: { type: 'string', description: 'Optional path to specific Unity.exe binary.' },
                    },
                    required: ['projectPath'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'build_android_app',
                description: 'Builds any supported Android app (Android Studio Gradle, Capacitor, Flutter, or Unity) into an APK or AAB.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        projectPath: { type: 'string', description: 'Path to the Android, Flutter, or Unity project root.' },
                        outputPath: { type: 'string', description: 'Optional custom output APK/AAB file or directory path.' },
                        buildVariant: { type: 'string', enum: ['debug', 'release'], description: 'Gradle/Flutter variant: debug (default) or release.' },
                        buildAppBundle: { type: 'boolean', description: 'Build Android App Bundle (.aab) instead of .apk.' },
                        development: { type: 'boolean', description: 'Enable development build (Unity).' },
                        allowDebugging: { type: 'boolean', description: 'Enable script debugging (Unity).' },
                        unityExe: { type: 'string', description: 'Optional path to specific Unity.exe binary.' },
                    },
                    required: ['projectPath'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'deploy_apk',
                description: 'Installs an APK onto a connected Android device (USB or Wi-Fi). Supports full .apk paths or output folders containing an APK, handles signature conflicts, and auto-launches.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        apkPath: { type: 'string', description: 'Full path to the .apk file (or folder containing a built .apk).' },
                        deviceId: { type: 'string', description: 'Target device serial or IP:Port. If omitted, auto-selects available device.' },
                        packageId: { type: 'string', description: 'Android package ID (e.g. com.company.game) for auto-launching.' },
                        cleanInstall: { type: 'boolean', description: 'Uninstall previous app version before installing.' },
                        allowDowngrade: { type: 'boolean', description: 'Allow version downgrade (-r -d).' },
                        launch: { type: 'boolean', description: 'Launch the application after installation (default true).' },
                    },
                    required: ['apkPath'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'build_and_deploy',
                description: 'End-to-end automated pipeline: builds an Android APK (Unity, Android Gradle, Capacitor, or Flutter), installs wirelessly onto phone, and launches the app.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        projectPath: { type: 'string', description: 'Path to the Unity, Android Gradle, or Flutter project root.' },
                        deviceId: { type: 'string', description: 'Target Android device serial/IP:Port (auto-detected if omitted).' },
                        outputPath: { type: 'string', description: 'Optional custom APK file or directory path.' },
                        buildVariant: { type: 'string', enum: ['debug', 'release'], description: 'Build variant for Gradle/Flutter (default debug).' },
                        development: { type: 'boolean', description: 'Build with development symbols (Unity).' },
                        allowDebugging: { type: 'boolean', description: 'Enable script debugging (Unity).' },
                        cleanInstall: { type: 'boolean', description: 'Uninstall before installing.' },
                        launch: { type: 'boolean', description: 'Launch app after install (default true).' },
                    },
                    required: ['projectPath'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'launch_app',
                description: 'Launches an Android application on device using its package ID.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        packageId: { type: 'string', description: 'Target package ID (e.g. com.company.game).' },
                        deviceId: { type: 'string', description: 'Target device serial or IP:Port.' },
                    },
                    required: ['packageId'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'stop_app',
                description: 'Force stops an Android application on device.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        packageId: { type: 'string', description: 'Target package ID.' },
                        deviceId: { type: 'string', description: 'Target device serial or IP:Port.' },
                    },
                    required: ['packageId'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'uninstall_app',
                description: 'Uninstalls an Android application from device.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        packageId: { type: 'string', description: 'Target package ID.' },
                        deviceId: { type: 'string', description: 'Target device serial or IP:Port.' },
                    },
                    required: ['packageId'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'capture_device_logs',
                description: 'Captures Android logcat output from a connected device, optionally filtered for Unity logs, exceptions, or crashes.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        deviceId: { type: 'string', description: 'Target device serial or IP:Port.' },
                        filter: { type: 'string', description: 'Regex/keyword filter (e.g. "Unity", "Exception", "CRASH").' },
                        maxLines: { type: 'number', description: 'Maximum lines to return (default 100).' },
                        clearBeforeCapture: { type: 'boolean', description: 'Clear device logcat buffer before capture.' },
                    },
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'take_device_screenshot',
                description: 'Takes a screenshot of the connected Android device screen and saves it locally.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        deviceId: { type: 'string', description: 'Target device serial or IP:Port.' },
                        destinationPath: { type: 'string', description: 'Local path where screenshot PNG should be saved.' },
                        includeBase64: { type: 'boolean', description: 'Include inline PNG data URL for UI preview.' },
                    },
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'run_adb_command',
                description: 'Executes an arbitrary ADB command directly (e.g. shell, reboot, pull, push, getprop).',
                inputSchema: {
                    type: 'object',
                    properties: {
                        args: {
                            type: 'array',
                            items: { type: 'string' },
                            description: 'Array of arguments passed to adb (e.g. ["shell", "wm", "size"]).',
                        },
                        deviceId: { type: 'string', description: 'Optional target device serial (-s <serial>).' },
                    },
                    required: ['args'],
                },
                _meta: SHARED_VISIBILITY,
            },
            {
                name: 'launch_ui_window',
                description: 'Launches the Universal Wireless Android Deployer standalone web window in your default browser.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        port: { type: 'number', description: 'Local HTTP port (default 48921).' },
                    },
                },
            },
        ],
    };
});
// ---------------------------------------------------------------------------
// Standalone Local Web Server (Fallback for external browser window)
// ---------------------------------------------------------------------------
let localHttpServer = null;
let localHttpPort = 48921;
function startLocalHttpServer(port = 48921) {
    return new Promise((resolve) => {
        if (localHttpServer) {
            resolve(localHttpPort);
            return;
        }
        localHttpServer = http.createServer(async (req, res) => {
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
            res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
            if (req.method === 'OPTIONS') {
                res.writeHead(204);
                res.end();
                return;
            }
            if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
                res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                res.end(getAppHtml());
                return;
            }
            if (req.method === 'POST' && req.url === '/api/call-tool') {
                let body = '';
                req.on('data', (chunk) => (body += chunk));
                req.on('end', async () => {
                    try {
                        const { name, arguments: toolArgs } = JSON.parse(body);
                        const result = await executeTool(ctx, name, toolArgs || {});
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify(result));
                    }
                    catch (err) {
                        res.writeHead(500, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({ error: err.message }));
                    }
                });
                return;
            }
            res.writeHead(404);
            res.end('Not Found');
        });
        localHttpServer.listen(port, '127.0.0.1', () => {
            localHttpPort = port;
            process.stderr.write(`[UI Server] Running at http://localhost:${port}\n`);
            resolve(port);
        });
    });
}
// ---------------------------------------------------------------------------
// Tool Dispatcher
// ---------------------------------------------------------------------------
function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;
    try {
        if (name === 'open_wireless_deployer') {
            const state = await getWindowState(ctx, args.projectPath);
            const summaryLines = [
                `Universal Wireless Android Deployer ready.`,
                `- ADB: ${state.environment.isAdbValid ? state.environment.adbPath : 'Not detected'}`,
                `- Connected devices: ${state.devices.length}`,
                `- Detected projects: ${state.projects.length}`,
                state.currentProject
                    ? `- Selected project: ${state.currentProject.productName} (${state.currentProject.buildSystemLabel})`
                    : `- Selected project: None`,
            ];
            return {
                content: [{ type: 'text', text: summaryLines.join('\n') }],
                structuredContent: state,
            };
        }
        if (name === 'launch_ui_window') {
            const port = args.port || 48921;
            const actualPort = await startLocalHttpServer(port);
            const url = `http://localhost:${actualPort}`;
            if (process.platform === 'win32') {
                spawn('cmd.exe', ['/c', 'start', url], { detached: true, stdio: 'ignore' });
            }
            else if (process.platform === 'darwin') {
                spawn('open', [url], { detached: true, stdio: 'ignore' });
            }
            else {
                spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
            }
            return {
                content: [
                    {
                        type: 'text',
                        text: `Launched Universal Wireless Android Deployer UI window at: ${url}`,
                    },
                ],
            };
        }
        const result = await executeTool(ctx, name, args);
        const textOutput = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
        return {
            content: [{ type: 'text', text: textOutput }],
            ...(isPlainObject(result) ? { structuredContent: result } : {}),
        };
    }
    catch (err) {
        return {
            isError: true,
            content: [
                {
                    type: 'text',
                    text: `Tool Execution Error [${name}]: ${err.message || String(err)}`,
                },
            ],
        };
    }
});
// ---------------------------------------------------------------------------
// Resource Providers (MCP App UI & Live Data)
// ---------------------------------------------------------------------------
server.setRequestHandler(ListResourcesRequestSchema, async () => {
    return {
        resources: [
            {
                uri: APP_URI,
                name: 'Wireless Android Deployer Window Panel',
                mimeType: 'text/html;profile=mcp-app',
                description: 'Interactive Unity-style Wireless Android Deployer window for Antigravity side pane or full-page view.',
                _meta: {
                    ui: {
                        prefersBorder: false,
                    },
                },
            },
            {
                uri: 'unity-deployer://devices',
                name: 'Connected Android Devices',
                mimeType: 'application/json',
                description: 'Live list of all currently connected USB and wireless Android devices.',
            },
            {
                uri: 'unity-deployer://unity-projects',
                name: 'Detected Unity Projects',
                mimeType: 'application/json',
                description: 'List of Unity projects detected on the local PC via Unity Hub.',
            },
            {
                uri: 'unity-deployer://environment',
                name: 'Environment & Platform Tools',
                mimeType: 'application/json',
                description: 'Detected Android SDK, ADB path, and Unity Editor installations.',
            },
        ],
    };
});
server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    const { uri } = request.params;
    if (uri === APP_URI) {
        return {
            contents: [
                {
                    uri,
                    mimeType: 'text/html;profile=mcp-app',
                    text: getAppHtml(),
                    _meta: {
                        ui: {
                            prefersBorder: false,
                        },
                    },
                },
            ],
        };
    }
    if (uri === 'unity-deployer://devices') {
        const devices = await ctx.adbService.listDevices();
        return {
            contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(devices, null, 2) }],
        };
    }
    if (uri === 'unity-deployer://unity-projects') {
        const projects = await listAllProjects(ctx);
        return {
            contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(projects, null, 2) }],
        };
    }
    if (uri === 'unity-deployer://environment') {
        const env = buildEnvironmentInfo(ctx);
        return {
            contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(env, null, 2) }],
        };
    }
    throw new McpError(ErrorCode.InvalidRequest, `Unknown resource URI: ${uri}`);
});
// ---------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------
server.setRequestHandler(ListPromptsRequestSchema, async () => {
    return {
        prompts: [
            {
                name: 'open-deployer-window',
                description: 'Opens the interactive Wireless Android Deployer window panel in Antigravity.',
            },
            {
                name: 'build-and-run',
                description: 'Orchestrates building a Unity Android game and wirelessly deploying/running it on an Android phone.',
                arguments: [
                    {
                        name: 'projectPath',
                        description: 'Full path to the Unity project root directory.',
                        required: true,
                    },
                ],
            },
            {
                name: 'diagnose-wireless-connection',
                description: 'Step-by-step guidance for troubleshooting Wi-Fi pairing and wireless ADB connectivity issues.',
            },
        ],
    };
});
server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    const { name, arguments: promptArgs = {} } = request.params;
    if (name === 'open-deployer-window') {
        return {
            messages: [
                {
                    role: 'user',
                    content: {
                        type: 'text',
                        text: 'Please open the Universal Wireless Android Deployer window panel using open_wireless_deployer.',
                    },
                },
            ],
        };
    }
    if (name === 'build-and-run') {
        return {
            messages: [
                {
                    role: 'user',
                    content: {
                        type: 'text',
                        text: `Please perform a complete build and wireless deployment for the Unity project at "${promptArgs.projectPath}".
1. Check if the project is open in Unity Editor (if open, alert me).
2. Check connected Android devices with list_devices. If no device is connected, check if a phone is plugged in via USB and run usb_to_wireless.
3. Build the Android APK using build_unity_android (or build_and_deploy).
4. Verify that the APK installs and launches on the device.
5. Capture the initial Unity logcat to confirm the game started without crashes.`,
                    },
                },
            ],
        };
    }
    if (name === 'diagnose-wireless-connection') {
        return {
            messages: [
                {
                    role: 'user',
                    content: {
                        type: 'text',
                        text: `Please diagnose my wireless Android connection:
1. List currently detected devices via list_devices.
2. If no wireless device is found, check if a USB phone is available to convert with usb_to_wireless.
3. If using Android 11+ Wi-Fi pairing, guide me through pairing code and port entry.
4. Test reachability and show device battery and model.`,
                    },
                },
            ],
        };
    }
    throw new McpError(ErrorCode.InvalidRequest, `Unknown prompt: ${name}`);
});
// ---------------------------------------------------------------------------
// Server Startup (Stdio Transport)
// ---------------------------------------------------------------------------
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    process.stderr.write('[Unity Android Deployer MCP] Server running on stdio transport.\n');
}
main().catch((error) => {
    process.stderr.write(`[Unity Android Deployer MCP Fatal Error] ${error}\n`);
    process.exit(1);
});
