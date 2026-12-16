import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps';

interface AndroidDeviceInfo {
  serial: string;
  state: string;
  isWireless: boolean;
  model: string;
  androidVersion?: string;
  apiLevel?: string;
  batteryLevel?: number;
}

type ProjectType = 'unity' | 'android-gradle' | 'capacitor' | 'flutter' | 'unknown';

interface EnvironmentInfo {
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

interface ProjectTargetCandidate {
  label: string;
  path: string;
  projectType: ProjectType;
}

interface UnityProjectSummary {
  name: string;
  path: string;
  version?: string;
  projectType?: ProjectType;
}

interface UnityProjectInfo {
  projectPath: string;
  projectType?: ProjectType;
  isValidProject?: boolean;
  isValidUnityProject: boolean;
  buildSystemLabel?: string;
  unityVersion: string;
  productName: string;
  packageId?: string;
  isEditorOpen: boolean;
  hasDeployerPackage: boolean;
  scenesInBuild: string[];
  defaultApkPath?: string;
  defaultApkExists?: boolean;
  defaultAabPath?: string;
  defaultAabExists?: boolean;
  gradleProjectPath?: string;
  hasGradleWrapper?: boolean;
  gradleVersion?: string;
  appModule?: string;
  hasReleaseSigning?: boolean;
  detectedTargets?: ProjectTargetCandidate[];
}

interface DiscoveredWifiEndpoint {
  instanceName: string;
  serviceType: '_adb-tls-pairing._tcp' | '_adb-tls-connect._tcp';
  ip: string;
  port: number;
  deviceName?: string;
  serial?: string;
  source: 'adb-mdns' | 'bonjour';
}

interface WindowState {
  environment?: EnvironmentInfo;
  devices?: AndroidDeviceInfo[];
  wifiEndpoints?: DiscoveredWifiEndpoint[];
  projects?: UnityProjectSummary[];
  currentProject?: UnityProjectInfo | null;
}

type LogSeverity = 'normal' | 'info' | 'success' | 'warn' | 'error';

interface VsCodeWebviewApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeWebviewApi;

declare global {
  interface Window {
    sidecar?: {
      fetch: (url: string, options?: RequestInit) => Promise<Response>;
      getWorkspaceUris?: () => Promise<string[]>;
    };
  }
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let mcpApp: App | null = null;
let vscodeApi: VsCodeWebviewApi | null = null;
let vscodeCallCounter = 0;
const pendingVsCodeCalls = new Map<number, { resolve: (val: any) => void; reject: (err: Error) => void }>();
let transportMode: 'mcp-app' | 'sidecar' | 'vscode' | 'http' = 'http';
let activeDevices: AndroidDeviceInfo[] = [];
let detectedProjects: UnityProjectSummary[] = [];
let currentProjectInfo: UnityProjectInfo | null = null;
let currentEnvInfo: EnvironmentInfo | null = null;
let selectedDevice: AndroidDeviceInfo | null = null;
let activeConsoleTab: 'activity' | 'logcat' = 'activity';
let copyResetTimer: number | null = null;
let modalResolve: ((confirmed: boolean) => void) | null = null;
let qrPollTimer: number | null = null;
let activeQrSessionId: string | null = null;

// ---------------------------------------------------------------------------
// DOM Helpers
// ---------------------------------------------------------------------------
function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

function setStatus(message: string, state: 'ready' | 'busy' | 'warn' | 'error' = 'ready') {
  byId('statusMessage').textContent = message;
  const dot = byId('statusDot');
  dot.className = `status-dot ${state}`;
}

function appendLog(containerId: 'activityOutput' | 'logcatOutput', text: string, type: LogSeverity = 'normal') {
  const container = byId(containerId);
  const line = document.createElement('div');
  line.className = 'log-line';

  const timeSpan = document.createElement('span');
  timeSpan.className = 'log-time';
  timeSpan.textContent = `[${new Date().toLocaleTimeString()}]`;
  line.appendChild(timeSpan);

  const msgSpan = document.createElement('span');
  msgSpan.className = `log-${type}`;
  msgSpan.textContent = text;
  line.appendChild(msgSpan);

  container.appendChild(line);
  container.scrollTop = container.scrollHeight;
}

function logActivity(text: string, type: LogSeverity = 'normal') {
  appendLog('activityOutput', text, type);
}

function getConsoleText(containerId: 'activityOutput' | 'logcatOutput'): string {
  const container = byId(containerId);
  const lines = Array.from(container.querySelectorAll('.log-line')).map((line) =>
    Array.from(line.children)
      .map((child) => child.textContent ?? '')
      .join(' ')
      .trim()
  );
  const joined = lines.filter(Boolean).join('\n');
  return (joined || (container.textContent ?? '')).trim();
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback for restricted webview/iframe clipboard contexts
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } finally {
    document.body.removeChild(textarea);
  }
  return ok;
}

function showDialog(title: string, message: string, confirmMode = false, confirmLabel = 'OK'): Promise<boolean> {
  return new Promise((resolve) => {
    modalResolve = resolve;
    byId('modalTitle').textContent = title;
    byId('modalBody').textContent = message;
    const cancelBtn = byId<HTMLButtonElement>('modalCancel');
    const confirmBtn = byId<HTMLButtonElement>('modalConfirm');
    confirmBtn.textContent = confirmLabel;
    confirmBtn.className = confirmMode ? 'unity-btn btn-danger' : 'unity-btn btn-primary';
    cancelBtn.classList.toggle('hidden', !confirmMode);
    byId('modalOverlay').classList.remove('hidden');
  });
}

function closeDialog(result: boolean) {
  byId('modalOverlay').classList.add('hidden');
  if (modalResolve) {
    const fn = modalResolve;
    modalResolve = null;
    fn(result);
  }
}

// ---------------------------------------------------------------------------
// Host Theme & Transport Bridge
// ---------------------------------------------------------------------------
function applyHostContext(ctx?: McpUiHostContext) {
  if (!ctx) return;
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
  if (ctx.styles?.css?.fonts) {
    applyHostFonts(ctx.styles.css.fonts);
  }
}

function unwrapToolResult(res: any): any {
  if (!res) return null;
  if (res.isError) {
    const msg = res.content?.[0]?.text || 'Tool call failed';
    throw new Error(msg);
  }
  if (res.structuredContent !== undefined) {
    return res.structuredContent;
  }
  const text = res.content?.[0]?.text;
  if (typeof text === 'string') {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  return res;
}

async function callServerTool<T = any>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  setStatus(`Running ${name}...`, 'busy');
  try {
    let output: any;
    if (transportMode === 'vscode' && vscodeApi) {
      output = await new Promise((resolve, reject) => {
        const id = ++vscodeCallCounter;
        pendingVsCodeCalls.set(id, { resolve, reject });
        vscodeApi!.postMessage({ type: 'call-tool', id, name, arguments: args });
      });
    } else if (transportMode === 'mcp-app' && mcpApp) {
      const result = await mcpApp.callServerTool({ name, arguments: args });
      output = unwrapToolResult(result);
    } else {
      const fetchFn = window.sidecar?.fetch ?? fetch;
      const resp = await fetchFn('/api/call-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, arguments: args }),
      });
      const json = await resp.json();
      if (!resp.ok || json?.error) {
        throw new Error(json?.error || `HTTP ${resp.status}`);
      }
      output = json;
    }
    setStatus('Ready', 'ready');
    return output as T;
  } catch (err: any) {
    setStatus(`Error: ${err.message || err}`, 'error');
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Rendering Functions (1:1 Parity with Unity EditorWindow)
// ---------------------------------------------------------------------------
function renderEnvironment(env?: EnvironmentInfo | null) {
  if (!env) return;
  currentEnvInfo = env;

  byId<HTMLInputElement>('sdkRootInput').value = env.sdkRoot || '';
  byId<HTMLInputElement>('adbPathInput').value = env.adbPath || '';
  byId<HTMLInputElement>('unityExeInput').value =
    env.defaultUnityExe || (env.detectedUnityVersions.length ? `Unity ${env.detectedUnityVersions.join(', ')}` : 'Not found in Unity Hub');

  const sourceEl = byId('envSourceCaption');
  const versions = env.detectedUnityVersions.length ? env.detectedUnityVersions.join(', ') : 'None';
  const javaStatus = env.javaHome ? 'JDK Ready' : 'JDK Missing';
  const flutterStatus = env.flutterPath ? ' | Flutter Ready' : '';
  sourceEl.textContent = `ADB: ${env.adbSource} | ${javaStatus}${flutterStatus} | Unity: ${versions}`;

  const quick = byId('envQuickStatus');
  if (env.isAdbValid) {
    quick.textContent = 'ADB Ready';
    quick.className = 'unity-badge badge-green';
    byId('envErrorBox').classList.add('hidden');
  } else {
    quick.textContent = 'ADB Missing';
    quick.className = 'unity-badge badge-red';
    byId('envErrorBox').classList.remove('hidden');
  }
}

function renderProjectsList(projects?: UnityProjectSummary[]) {
  if (!Array.isArray(projects)) return;
  detectedProjects = projects;
  const select = byId<HTMLSelectElement>('projectSelect');
  select.innerHTML = '<option value="">-- Choose Unity or Android Project --</option>';

  const unityList = detectedProjects.filter((p) => !p.projectType || p.projectType === 'unity');
  const androidList = detectedProjects.filter((p) => p.projectType && p.projectType !== 'unity');

  const appendGroup = (label: string, items: UnityProjectSummary[]) => {
    if (items.length === 0) return;
    const group = document.createElement('optgroup');
    group.label = label;
    for (const p of items) {
      const opt = document.createElement('option');
      opt.value = p.path;
      opt.textContent = `${p.name} (${p.version || 'Project'})`;
      group.appendChild(opt);
    }
    select.appendChild(group);
  };

  appendGroup('Unity Projects', unityList);
  appendGroup('Android / Flutter Apps', androidList);
}

function updateHeaderAndBuildControls(info: UnityProjectInfo | null) {
  currentProjectInfo = info;
  const subtitle = byId('headerSubtitle');
  const metaBar = byId('projectMetaBar');
  const editorAlert = byId('editorOpenAlert');
  const targetRow = byId('targetSubprojectRow');
  const targetSelect = byId<HTMLSelectElement>('targetSubprojectSelect');

  const isValid = Boolean(info && (info.isValidProject ?? info.isValidUnityProject));

  if (!info || !isValid) {
    subtitle.textContent = 'Project: None selected | Select a Unity or Android project above';
    metaBar.classList.add('hidden');
    editorAlert.classList.add('hidden');
    targetRow.classList.add('hidden');
    byId<HTMLButtonElement>('btnLinkUpm').disabled = true;
    updateBuildButtonsState();
    return;
  }

  byId<HTMLInputElement>('customProjectPath').value = info.projectPath;
  const select = byId<HTMLSelectElement>('projectSelect');
  for (let i = 0; i < select.options.length; i++) {
    if (select.options[i].value.toLowerCase() === info.projectPath.toLowerCase()) {
      select.selectedIndex = i;
      break;
    }
  }

  const buildLabel = info.buildSystemLabel || (info.isValidUnityProject ? `Unity ${info.unityVersion}` : 'Android');
  subtitle.textContent = `Project: ${info.productName} (${info.packageId || 'No Package ID'}) | ${buildLabel}`;
  metaBar.classList.remove('hidden');

  const scenesEl = byId('metaScenes');
  const lockBadge = byId('lockBadge');
  const depBadge = byId('deployerBadge');

  if (info.isValidUnityProject) {
    scenesEl.textContent = `Scenes: ${info.scenesInBuild.length}`;
    scenesEl.title = info.scenesInBuild.join('\n') || 'No scenes configured';

    if (info.isEditorOpen) {
      lockBadge.textContent = 'Editor Open (Locked)';
      lockBadge.className = 'unity-badge badge-red';
      editorAlert.classList.remove('hidden');
    } else {
      lockBadge.textContent = 'Editor Closed';
      lockBadge.className = 'unity-badge badge-green';
      editorAlert.classList.add('hidden');
    }

    if (info.hasDeployerPackage) {
      depBadge.textContent = 'UPM: Linked';
      depBadge.className = 'unity-badge badge-green';
    } else {
      depBadge.textContent = 'UPM: Not Linked';
      depBadge.className = 'unity-badge badge-yellow';
    }

    byId<HTMLButtonElement>('btnLinkUpm').disabled = false;
    byId('wrapDevBuild').classList.remove('hidden');
    byId('wrapDebugging').classList.remove('hidden');
    byId('wrapReleaseBuild').classList.add('hidden');
    targetRow.classList.add('hidden');
  } else {
    scenesEl.textContent = info.projectType === 'flutter' ? 'Flutter Android' : `Module: :${info.appModule || 'app'}`;
    scenesEl.title = info.gradleProjectPath || info.projectPath;
    editorAlert.classList.add('hidden');

    lockBadge.textContent =
      info.projectType === 'flutter'
        ? 'Flutter CLI'
        : info.hasGradleWrapper
          ? 'Gradle Wrapper'
          : 'System Gradle';
    lockBadge.className = 'unity-badge badge-green';

    if (info.hasReleaseSigning) {
      depBadge.textContent = 'Signing: Release + Debug';
      depBadge.className = 'unity-badge badge-green';
    } else {
      depBadge.textContent = 'Signing: Debug Ready';
      depBadge.className = 'unity-badge badge-blue';
    }

    byId<HTMLButtonElement>('btnLinkUpm').disabled = true;
    byId('wrapDevBuild').classList.add('hidden');
    byId('wrapDebugging').classList.add('hidden');
    byId('wrapReleaseBuild').classList.remove('hidden');

    if (info.detectedTargets && info.detectedTargets.length > 1) {
      targetSelect.innerHTML = '';
      for (const t of info.detectedTargets) {
        const opt = document.createElement('option');
        opt.value = t.path;
        opt.textContent = t.label;
        if (info.gradleProjectPath && t.path.toLowerCase() === info.gradleProjectPath.toLowerCase()) {
          opt.selected = true;
        }
        targetSelect.appendChild(opt);
      }
      targetRow.classList.remove('hidden');
    } else {
      targetRow.classList.add('hidden');
    }
  }

  syncBuildOutputPath();
  updateBuildButtonsState();
}

function syncBuildOutputPath() {
  const isBundle = byId<HTMLInputElement>('chkAppBundle').checked;
  const btnBuild = byId<HTMLButtonElement>('btnBuildOnly');
  btnBuild.textContent = isBundle ? '🔨 Build AAB' : '🔨 Build APK';

  const outputInput = byId<HTMLInputElement>('outputPath');
  const apkMeta = byId('metaApkStatus');
  const outBadge = byId('outputFileBadge');

  const isValid = Boolean(currentProjectInfo && (currentProjectInfo.isValidProject ?? currentProjectInfo.isValidUnityProject));
  if (!currentProjectInfo || !isValid) {
    outBadge.textContent = 'Auto';
    outBadge.className = 'unity-badge badge-neutral';
    updateBuildButtonsState();
    return;
  }

  const isRelease = byId<HTMLInputElement>('chkReleaseBuild').checked;
  let defaultPath = isBundle ? currentProjectInfo.defaultAabPath : currentProjectInfo.defaultApkPath;
  const exists = isBundle ? currentProjectInfo.defaultAabExists : currentProjectInfo.defaultApkExists;

  if (defaultPath && !currentProjectInfo.isValidUnityProject) {
    const targetVariant = isRelease ? 'release' : 'debug';
    defaultPath = defaultPath
      .replace(/([\\/])(debug|release)([\\/])/i, `$1${targetVariant}$3`)
      .replace(/-(debug|release)(\.(?:apk|aab))$/i, `-${targetVariant}$2`);
  }

  if (defaultPath) {
    if (!outputInput.dataset.userEdited) {
      outputInput.value = defaultPath;
    } else if (/\.(apk|aab)$/i.test(outputInput.value.trim())) {
      outputInput.value = outputInput.value.replace(/\.(apk|aab)$/i, isBundle ? '.aab' : '.apk');
    }
  }

  if (exists) {
    apkMeta.textContent = isBundle ? 'AAB: Built' : 'APK: Built';
    outBadge.textContent = 'Exists';
    outBadge.className = 'unity-badge badge-green';
  } else {
    apkMeta.textContent = isBundle ? 'AAB: Not Built' : 'APK: Not Built';
    outBadge.textContent = 'New';
    outBadge.className = 'unity-badge badge-neutral';
  }
  updateBuildButtonsState();
}

function renderDevices(devices?: AndroidDeviceInfo[]) {
  if (!Array.isArray(devices)) return;
  activeDevices = devices;

  const noDev = byId('noDeviceBox');
  const listArea = byId('deviceListArea');
  const select = byId<HTMLSelectElement>('deviceSelect');
  select.innerHTML = '';

  if (activeDevices.length === 0) {
    noDev.classList.remove('hidden');
    listArea.classList.add('hidden');
    selectedDevice = null;
    byId('statusDeviceChip').textContent = 'No Device';
    updateBuildButtonsState();
    return;
  }

  noDev.classList.add('hidden');
  listArea.classList.remove('hidden');

  for (const dev of activeDevices) {
    const opt = document.createElement('option');
    opt.value = dev.serial;
    const icon = dev.isWireless ? '📶' : '🔌';
    opt.textContent = `[${dev.state.toUpperCase()}] ${icon} ${dev.model} (${dev.serial}) - Android ${dev.androidVersion || '?'}`;
    select.appendChild(opt);
  }

  const preferredIndex = activeDevices.findIndex((d) => d.isWireless && d.state === 'device');
  if (preferredIndex >= 0) {
    select.selectedIndex = preferredIndex;
  }
  onDeviceSelected();
}

function onDeviceSelected() {
  const serial = byId<HTMLSelectElement>('deviceSelect').value;
  selectedDevice = activeDevices.find((d) => d.serial === serial) || null;

  const details = byId('deviceDetails');
  const discBtn = byId('btnDisconnectDevice');
  const recBtn = byId('btnReconnectDevice');
  const chip = byId('statusDeviceChip');

  if (selectedDevice) {
    const batt = selectedDevice.batteryLevel !== undefined ? ` | Battery: ${selectedDevice.batteryLevel}%` : '';
    details.textContent = `Status: ${selectedDevice.state.toUpperCase()} | Model: ${selectedDevice.model} | OS: Android ${selectedDevice.androidVersion || 'Unknown'} (API ${selectedDevice.apiLevel || '?'})${batt}`;
    discBtn.classList.toggle('hidden', !selectedDevice.isWireless);
    recBtn.classList.toggle('hidden', !selectedDevice.isWireless);
    chip.textContent = `${selectedDevice.isWireless ? 'Wi-Fi' : 'USB'}: ${selectedDevice.model}`;
  } else {
    details.textContent = '';
    discBtn.classList.add('hidden');
    recBtn.classList.add('hidden');
    chip.textContent = 'No Device';
  }

  updateBuildButtonsState();
}

function updateBuildButtonsState() {
  const hasReadyDevice = Boolean(selectedDevice && selectedDevice.state === 'device');
  const hasValidProject = Boolean(
    currentProjectInfo && (currentProjectInfo.isValidProject ?? currentProjectInfo.isValidUnityProject)
  );
  const editorLocked = Boolean(currentProjectInfo && currentProjectInfo.isValidUnityProject && currentProjectInfo.isEditorOpen);
  const isBundle = byId<HTMLInputElement>('chkAppBundle').checked;

  byId<HTMLButtonElement>('btnBuildOnly').disabled = !hasValidProject || editorLocked;
  byId<HTMLButtonElement>('btnBuildAndDeploy').disabled = !hasValidProject || editorLocked || !hasReadyDevice || isBundle;
  byId<HTMLButtonElement>('btnDeployExisting').disabled = !hasReadyDevice;
  byId<HTMLButtonElement>('btnUpdateExisting').disabled = !hasReadyDevice;
  byId<HTMLButtonElement>('btnLaunchApp').disabled = !hasReadyDevice || !currentProjectInfo?.packageId;
  byId<HTMLButtonElement>('btnStopApp').disabled = !hasReadyDevice || !currentProjectInfo?.packageId;
  byId<HTMLButtonElement>('btnUninstallApp').disabled = !hasReadyDevice || !currentProjectInfo?.packageId;
  byId<HTMLButtonElement>('btnScreenshot').disabled = !hasReadyDevice;
}

function applyWifiEndpoints(endpoints?: DiscoveredWifiEndpoint[]) {
  if (!Array.isArray(endpoints) || endpoints.length === 0) return;

  const pairIpEl = byId<HTMLInputElement>('pairIp');
  const pairPortEl = byId<HTMLInputElement>('pairPort');
  const connectIpEl = byId<HTMLInputElement>('connectIp');
  const connectPortEl = byId<HTMLInputElement>('connectPort');

  const pairing = endpoints.find((e) => e.serviceType === '_adb-tls-pairing._tcp');
  const connect = endpoints.find((e) => e.serviceType === '_adb-tls-connect._tcp');

  if (pairing) {
    if (!pairIpEl.dataset.userEdited || !pairIpEl.value.trim()) {
      pairIpEl.value = pairing.ip;
    }
    if (!pairPortEl.dataset.userEdited || !pairPortEl.value.trim()) {
      pairPortEl.value = String(pairing.port);
    }
    logActivity(`[Wi-Fi Discovery] Pairing service ready at ${pairing.ip}:${pairing.port}.`, 'info');
  }

  if (connect) {
    if (!pairIpEl.dataset.userEdited && !pairIpEl.value.trim()) {
      pairIpEl.value = connect.ip;
    }
    if (!connectIpEl.dataset.userEdited || !connectIpEl.value.trim()) {
      connectIpEl.value = connect.ip;
    }
    if (!connectPortEl.dataset.userEdited || !connectPortEl.value.trim() || connectPortEl.value.trim() === '5555') {
      connectPortEl.value = String(connect.port);
    }
    const label = connect.deviceName ? `${connect.deviceName} ` : '';
    logActivity(`[Wi-Fi Discovery] Wireless ADB endpoint detected: ${label}${connect.ip}:${connect.port}.`, 'info');
  }
}

function applyWindowState(state?: WindowState | null) {
  if (!state) return;
  if (state.environment) renderEnvironment(state.environment);
  if (state.projects) renderProjectsList(state.projects);
  if (state.devices) renderDevices(state.devices);
  if (state.wifiEndpoints) applyWifiEndpoints(state.wifiEndpoints);
  if (state.currentProject !== undefined) updateHeaderAndBuildControls(state.currentProject);
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------
async function loadFullState(projectPath?: string) {
  try {
    const state = await callServerTool<WindowState>('get_window_state', projectPath ? { projectPath } : {});
    applyWindowState(state);
    logActivity(
      `[Ready] Loaded ${state.devices?.length ?? 0} device(s), ${state.projects?.length ?? 0} Unity Hub project(s).`,
      'info'
    );
  } catch (err: any) {
    logActivity(`[Error] Failed to load window state: ${err.message}`, 'error');
  }
}

async function applySdkPath() {
  const sdkRoot = byId<HTMLInputElement>('sdkRootInput').value.trim();
  const adbPath = byId<HTMLInputElement>('adbPathInput').value.trim();
  try {
    const env = await callServerTool<EnvironmentInfo>('set_adb_path', {
      sdkRoot: sdkRoot || undefined,
      adbPath: !sdkRoot && adbPath ? adbPath : undefined,
      unityVersion: currentProjectInfo?.unityVersion,
    });
    renderEnvironment(env);
    logActivity(`[Config] ADB configured: ${env.adbPath} (${env.adbSource})`, 'success');
    await refreshDevices();
  } catch (err: any) {
    logActivity(`[Config Error] ${err.message}`, 'error');
    await showDialog('Invalid SDK / ADB Path', err.message);
  }
}

async function redetectAdb() {
  try {
    const env = await callServerTool<EnvironmentInfo>('set_adb_path', {
      redetect: true,
      unityVersion: currentProjectInfo?.unityVersion,
    });
    renderEnvironment(env);
    logActivity(`[Config] Re-detected ADB (${env.adbSource}): ${env.adbPath || 'Not found'}`, env.isAdbValid ? 'success' : 'warn');
    await refreshDevices();
  } catch (err: any) {
    logActivity(`[Config Error] ${err.message}`, 'error');
  }
}

async function refreshProjects() {
  try {
    const projects = await callServerTool<UnityProjectSummary[]>('list_projects', {});
    renderProjectsList(projects);
    logActivity(`[Projects] Discovered ${projects.length} Unity & Android project(s).`, 'info');
    if (projects.length > 0 && !currentProjectInfo) {
      await inspectProject(projects[0].path);
    }
  } catch (err: any) {
    logActivity(`[Error] Scan failed: ${err.message}`, 'error');
  }
}

async function inspectProject(pathOverride?: string, preserveOutputPath = false) {
  const projectPath = (pathOverride ?? byId<HTMLInputElement>('customProjectPath').value).trim();
  if (!projectPath) return;

  const projectChanged =
    !currentProjectInfo || currentProjectInfo.projectPath.toLowerCase() !== projectPath.toLowerCase();

  try {
    if (!preserveOutputPath && projectChanged) {
      delete byId<HTMLInputElement>('outputPath').dataset.userEdited;
    }
    const info = await callServerTool<UnityProjectInfo>('inspect_project', { projectPath });
    updateHeaderAndBuildControls(info);
    const isValid = Boolean(info.isValidProject ?? info.isValidUnityProject);
    if (isValid) {
      const statusText = info.isValidUnityProject
        ? `Unity ${info.unityVersion} | Editor: ${info.isEditorOpen ? 'OPEN' : 'Closed'}`
        : `${info.buildSystemLabel || info.projectType} | Module: ${info.appModule || 'app'}`;
      logActivity(
        `[Project] ${info.productName} | Package: ${info.packageId || 'Unset'} | ${statusText}`,
        'info'
      );
      if (info.isValidUnityProject) {
        const env = await callServerTool<EnvironmentInfo>('get_environment_info', { unityVersion: info.unityVersion });
        renderEnvironment(env);
      }
    } else {
      logActivity(
        `[Warning] '${projectPath}' is not a recognized Unity (Assets/), Gradle (build.gradle*), or Flutter (pubspec.yaml) project.`,
        'warn'
      );
    }
  } catch (err: any) {
    logActivity(`[Error] Inspection failed: ${err.message}`, 'error');
  }
}

async function linkUpmPackage() {
  const projectPath = byId<HTMLInputElement>('customProjectPath').value.trim();
  if (!projectPath) {
    await showDialog('No Project Selected', 'Select or enter a valid Unity project path first.');
    return;
  }
  try {
    const res = await callServerTool<{ success: boolean; message: string }>('install_to_unity_project', {
      targetProjectPath: projectPath,
    });
    logActivity(`[UPM] ${res.message}`, res.success ? 'success' : 'error');
    await inspectProject(projectPath);
  } catch (err: any) {
    logActivity(`[UPM Error] ${err.message}`, 'error');
  }
}

async function refreshDevices() {
  const btn = byId<HTMLButtonElement>('btnRefreshDevices');
  btn.disabled = true;
  btn.textContent = 'Refreshing...';
  try {
    const [devices, endpoints] = await Promise.all([
      callServerTool<AndroidDeviceInfo[]>('list_devices', {}),
      callServerTool<DiscoveredWifiEndpoint[]>('discover_wifi_devices', {}).catch(() => []),
    ]);
    renderDevices(devices);
    applyWifiEndpoints(endpoints);
    logActivity(`[Devices] Detected ${devices.length} device(s).`, 'info');
  } catch (err: any) {
    logActivity(`[Devices Error] ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '🔄 Refresh Devices';
  }
}

async function disconnectDevice() {
  if (!selectedDevice) return;
  const res = await callServerTool<{ success: boolean; message: string }>('disconnect_device', {
    target: selectedDevice.serial,
  });
  logActivity(`[Disconnect] ${res.message}`, 'warn');
  await refreshDevices();
}

async function reconnectDevice() {
  if (!selectedDevice) return;
  const [ip, port] = selectedDevice.serial.split(':');
  const res = await callServerTool<{ success: boolean; message: string }>('connect_device', {
    ip,
    port: port ? parseInt(port, 10) : 5555,
  });
  logActivity(`[Reconnect] ${res.message}`, res.success ? 'success' : 'warn');
  await refreshDevices();
}

async function switchUsbToWireless() {
  const btn = byId<HTMLButtonElement>('btnUsbToWifi');
  btn.disabled = true;
  btn.textContent = '⚡ Detecting USB Phone & Switching to Wireless...';
  try {
    const res = await callServerTool<{ success: boolean; message: string; ip?: string; model?: string }>('usb_to_wireless', {
      timeoutSeconds: 15,
    });
    logActivity(`[USB-to-Wireless] ${res.message}`, res.success ? 'success' : 'warn');
    if (res.success) {
      if (res.ip) {
        byId<HTMLInputElement>('connectIp').value = res.ip;
      }
      await refreshDevices();
      await showDialog('Wireless Ready!', res.message);
    } else {
      await showDialog('USB-to-Wireless Notice', res.message);
    }
  } catch (err: any) {
    logActivity(`[USB-to-Wireless Error] ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '⚡ Convert Connected USB Phone to Wireless (Port 5555)';
  }
}

function stopQrPairing() {
  if (qrPollTimer !== null) {
    window.clearTimeout(qrPollTimer);
    qrPollTimer = null;
  }
  activeQrSessionId = null;
  byId('qrPairBox').classList.add('hidden');
  byId<HTMLButtonElement>('btnQrPair').disabled = false;
}

async function startQrPairing() {
  stopQrPairing();
  const btn = byId<HTMLButtonElement>('btnQrPair');
  btn.disabled = true;

  try {
    const res = await callServerTool<{
      sessionId: string;
      serviceName: string;
      payload: string;
      qrDataUrl: string;
      expiresInSeconds: number;
    }>('start_qr_pairing', {});

    const sessionId = res.sessionId;
    activeQrSessionId = sessionId;
    byId<HTMLImageElement>('qrCodeImg').src = res.qrDataUrl;
    byId('qrStatusText').textContent = 'Scan this QR code on your phone (expires in 2 min)...';
    byId('qrPairBox').classList.remove('hidden');
    logActivity(`[QR Pairing] QR generated (${res.serviceName}). Scan in Wireless debugging → Pair device with QR code.`, 'info');

    const schedulePoll = (delayMs: number) => {
      if (activeQrSessionId !== sessionId) return;
      qrPollTimer = window.setTimeout(async () => {
        if (activeQrSessionId !== sessionId) return;
        try {
          const poll = await callServerTool<{
            status: 'waiting' | 'paired' | 'connected' | 'expired' | 'error';
            message: string;
            deviceIp?: string;
            connectAddress?: string;
            connectPort?: number;
          }>('poll_qr_pairing', { sessionId });

          if (activeQrSessionId !== sessionId) return;
          byId('qrStatusText').textContent = poll.message;

          if (poll.status === 'connected') {
            stopQrPairing();
            logActivity(`[QR Pairing] ${poll.message}`, 'success');
            if (poll.deviceIp) byId<HTMLInputElement>('connectIp').value = poll.deviceIp;
            if (poll.connectPort) byId<HTMLInputElement>('connectPort').value = String(poll.connectPort);
            await refreshDevices();
            await showDialog('Wireless Ready!', poll.message);
          } else if (poll.status === 'expired' || poll.status === 'error') {
            stopQrPairing();
            logActivity(`[QR Pairing] ${poll.message}`, 'error');
            await showDialog('QR Pairing Failed', poll.message);
          } else {
            schedulePoll(poll.status === 'paired' ? 600 : 1200);
          }
        } catch (err: any) {
          stopQrPairing();
          logActivity(`[QR Pairing Error] ${err.message}`, 'error');
        }
      }, delayMs);
    };

    schedulePoll(1200);
  } catch (err: any) {
    btn.disabled = false;
    logActivity(`[QR Pairing Error] ${err.message}`, 'error');
  }
}

async function pairDevice() {
  let ip = byId<HTMLInputElement>('pairIp').value.trim();
  const rawPort = byId<HTMLInputElement>('pairPort').value.trim();
  let port = parseInt(rawPort, 10);
  const ipPortMatch = ip.match(/^(\d{1,3}(?:\.\d{1,3}){3}):(\d+)$/);
  if (ipPortMatch) {
    ip = ipPortMatch[1];
    if (!Number.isFinite(port) || port <= 0) {
      port = parseInt(ipPortMatch[2], 10);
    }
  }
  const codeInput = byId<HTMLInputElement>('pairPin');
  const pairingCode = codeInput.value.replace(/[\s-]+/g, '').trim();

  if (!ip || !Number.isFinite(port) || port <= 0 || !pairingCode) {
    await showDialog('Missing Pairing Details', 'Please enter Device IP, 5-digit Pairing Port, and 6-digit Code.');
    return;
  }

  // Zero PIN immediately from DOM after reading
  codeInput.value = '';
  const btn = byId<HTMLButtonElement>('btnPair');
  btn.disabled = true;
  try {
    const res = await callServerTool<{
      success: boolean;
      message: string;
      ip?: string;
      connected?: boolean;
      connectPort?: number;
      discoveredPairing?: { ip: string; port: number }[];
    }>('pair_device', { ip, port, pairingCode });
    logActivity(`[Pairing] ${res.message}`, res.success ? 'success' : 'error');
    if (res.success) {
      byId<HTMLInputElement>('connectIp').value = res.ip || ip;
      if (res.connectPort) {
        byId<HTMLInputElement>('connectPort').value = String(res.connectPort);
      }
      await refreshDevices();
      await showDialog(res.connected ? 'Paired & Connected!' : 'Pairing Successful', res.message);
    } else {
      if (res.discoveredPairing && res.discoveredPairing.length > 0) {
        const live = res.discoveredPairing[0];
        byId<HTMLInputElement>('pairIp').value = live.ip;
        byId<HTMLInputElement>('pairPort').value = String(live.port);
      }
      await refreshDevices();
      await showDialog('Pairing Failed', res.message);
    }
  } catch (err: any) {
    logActivity(`[Pairing Error] ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
  }
}

async function connectDevice() {
  let ip = byId<HTMLInputElement>('connectIp').value.trim();
  let port = parseInt(byId<HTMLInputElement>('connectPort').value.trim() || '5555', 10);
  const ipPortMatch = ip.match(/^(\d{1,3}(?:\.\d{1,3}){3}):(\d+)$/);
  if (ipPortMatch) {
    ip = ipPortMatch[1];
    port = parseInt(ipPortMatch[2], 10);
  }
  if (!ip) {
    await showDialog('Missing IP', 'Please enter Device IP.');
    return;
  }

  const btn = byId<HTMLButtonElement>('btnConnect');
  btn.disabled = true;
  try {
    const res = await callServerTool<{ success: boolean; message: string; port?: number }>('connect_device', { ip, port });
    if (res.port) {
      byId<HTMLInputElement>('connectPort').value = String(res.port);
    }
    logActivity(`[Connect] ${res.message}`, res.success ? 'success' : 'warn');
    await refreshDevices();
  } catch (err: any) {
    logActivity(`[Connect Error] ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
  }
}

async function runBuild(andDeploy: boolean) {
  const projectPath = byId<HTMLInputElement>('customProjectPath').value.trim();
  if (!projectPath) {
    await showDialog('No Project Selected', 'Please select or enter a valid Unity or Android project path.');
    return;
  }

  const dev = byId<HTMLInputElement>('chkDevBuild').checked;
  const allowDebugging = byId<HTMLInputElement>('chkDebugging').checked;
  const releaseBuild = byId<HTMLInputElement>('chkReleaseBuild').checked;
  const buildAppBundle = byId<HTMLInputElement>('chkAppBundle').checked;
  const autoInstall = byId<HTMLInputElement>('chkAutoInstall').checked;
  const launch = byId<HTMLInputElement>('chkAutoLaunch').checked;
  const cleanInstall = byId<HTMLInputElement>('chkCleanInstall').checked;
  const outputInput = byId<HTMLInputElement>('outputPath');
  const isUserEdited = Boolean(outputInput.dataset.userEdited);
  const outputPath = isUserEdited ? outputInput.value.trim() || undefined : undefined;
  const buildVariant = releaseBuild ? 'release' : 'debug';

  const btnBuild = byId<HTMLButtonElement>('btnBuildOnly');
  const btnRun = byId<HTMLButtonElement>('btnBuildAndDeploy');
  btnBuild.disabled = true;
  btnRun.disabled = true;

  const modeLabel = currentProjectInfo?.isValidUnityProject ? 'Unity batchmode' : currentProjectInfo?.buildSystemLabel || 'Android';
  logActivity(`[Build] Starting ${modeLabel} build for '${projectPath}'...`, 'info');

  try {
    if (!buildAppBundle && (andDeploy || (autoInstall && selectedDevice?.state === 'device'))) {
      const res = await callServerTool<{
        success: boolean;
        message: string;
        apkPath?: string;
        errorOutput?: string;
      }>('build_and_deploy', {
        projectPath,
        development: dev,
        allowDebugging,
        buildVariant,
        outputPath,
        deviceId: selectedDevice?.serial,
        cleanInstall,
        launch,
      });
      logActivity(`[Build & Deploy] ${res.message}`, res.success ? 'success' : 'error');
      if (res.apkPath) {
        byId<HTMLInputElement>('outputPath').value = res.apkPath;
      }
      if (res.errorOutput) logActivity(res.errorOutput, 'error');
    } else {
      const res = await callServerTool<{
        success: boolean;
        outputPath: string;
        durationSeconds: number;
        errorOutput?: string;
      }>('build_android_app', {
        projectPath,
        development: dev,
        allowDebugging,
        buildAppBundle,
        buildVariant,
        outputPath,
      });
      logActivity(
        res.success ? `[Build Success] ${res.outputPath} (${res.durationSeconds}s)` : `[Build Failed] Check error log.`,
        res.success ? 'success' : 'error'
      );
      if (res.success && res.outputPath) {
        byId<HTMLInputElement>('outputPath').value = res.outputPath;
      }
      if (res.errorOutput) logActivity(res.errorOutput, 'error');
    }
    await inspectProject(projectPath, true);
  } catch (err: any) {
    logActivity(`[Build Error] ${err.message}`, 'error');
  } finally {
    updateBuildButtonsState();
  }
}

async function deployExisting(allowDowngrade: boolean) {
  let apkPath = byId<HTMLInputElement>('outputPath').value.trim();
  if (!apkPath && currentProjectInfo?.defaultApkPath) {
    apkPath = currentProjectInfo.defaultApkPath;
  }
  if (!apkPath) {
    await showDialog('APK Path Required', 'Please specify an existing .apk file path (or folder containing an .apk) in Build Output.');
    return;
  }

  if (/\.aab$/i.test(apkPath)) {
    await showDialog(
      'App Bundle Cannot Be Installed',
      'Android App Bundles (.aab) cannot be installed directly with ADB. Uncheck "App Bundle (AAB)" and build an .apk, or select a .apk file.'
    );
    return;
  }

  logActivity(`[Deploy] Installing '${apkPath}' (${allowDowngrade ? '-r -d' : '-r'})...`, 'info');
  try {
    const res = await callServerTool<{ success: boolean; message: string; apkPath?: string }>('deploy_apk', {
      apkPath,
      deviceId: selectedDevice?.serial,
      packageId: currentProjectInfo?.packageId,
      cleanInstall: byId<HTMLInputElement>('chkCleanInstall').checked,
      allowDowngrade,
      launch: byId<HTMLInputElement>('chkAutoLaunch').checked,
    });
    if (res.success && res.apkPath && res.apkPath !== apkPath) {
      byId<HTMLInputElement>('outputPath').value = res.apkPath;
    }
    logActivity(`[Deploy] ${res.message}`, res.success ? 'success' : 'error');
  } catch (err: any) {
    logActivity(`[Deploy Error] ${err.message}`, 'error');
  }
}

async function launchApp() {
  if (!selectedDevice || !currentProjectInfo?.packageId) return;
  try {
    const res = await callServerTool<{ success: boolean; message: string }>('launch_app', {
      deviceId: selectedDevice.serial,
      packageId: currentProjectInfo.packageId,
    });
    logActivity(`[Launch] ${res.message}`, res.success ? 'success' : 'warn');
  } catch (err: any) {
    logActivity(`[Launch Error] ${err.message}`, 'error');
  }
}

async function stopApp() {
  if (!selectedDevice || !currentProjectInfo?.packageId) return;
  try {
    const res = await callServerTool<{ success: boolean; message: string }>('stop_app', {
      deviceId: selectedDevice.serial,
      packageId: currentProjectInfo.packageId,
    });
    logActivity(`[Stop] ${res.message}`, 'warn');
  } catch (err: any) {
    logActivity(`[Stop Error] ${err.message}`, 'error');
  }
}

async function uninstallApp() {
  if (!selectedDevice || !currentProjectInfo?.packageId) return;
  const confirmed = await showDialog(
    'Confirm Uninstall',
    `Uninstall package '${currentProjectInfo.packageId}' from ${selectedDevice.model} (${selectedDevice.serial})?`,
    true,
    'Yes, Uninstall'
  );
  if (!confirmed) return;

  try {
    const res = await callServerTool<{ success: boolean; message: string }>('uninstall_app', {
      deviceId: selectedDevice.serial,
      packageId: currentProjectInfo.packageId,
    });
    logActivity(`[Uninstall] ${res.message}`, res.success ? 'warn' : 'error');
  } catch (err: any) {
    logActivity(`[Uninstall Error] ${err.message}`, 'error');
  }
}

async function takeScreenshot() {
  if (!selectedDevice) return;
  try {
    const res = await callServerTool<{
      success: boolean;
      path: string;
      sizeBytes: number;
      previewDataUrl?: string;
      error?: string;
    }>('take_device_screenshot', {
      deviceId: selectedDevice.serial,
      includeBase64: true,
    });
    if (!res.success) {
      logActivity(`[Screenshot Error] ${res.error || 'Capture failed'}`, 'error');
      return;
    }
    logActivity(`[Screenshot] Saved ${res.path} (${Math.round(res.sizeBytes / 1024)} KB)`, 'success');
    if (res.previewDataUrl) {
      byId<HTMLImageElement>('screenshotImg').src = res.previewDataUrl;
      byId('screenshotPathText').textContent = res.path;
      byId('screenshotPreviewBox').classList.remove('hidden');
    }
  } catch (err: any) {
    logActivity(`[Screenshot Error] ${err.message}`, 'error');
  }
}

async function captureLogcat() {
  switchConsoleTab('logcat');
  const filter = byId<HTMLInputElement>('logcatFilter').value.trim();
  const out = byId('logcatOutput');
  out.innerHTML = '';
  appendLog('logcatOutput', `Fetching logcat (filter: "${filter || 'ALL'}")...`, 'info');

  try {
    const raw = await callServerTool<string>('capture_device_logs', {
      deviceId: selectedDevice?.serial,
      filter: filter || undefined,
      maxLines: 150,
    });
    out.innerHTML = '';
    const text = typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2);
    const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
    if (lines.length === 0) {
      appendLog('logcatOutput', 'No matching logcat lines found.', 'warn');
      return;
    }
    for (const l of lines) {
      let type: LogSeverity = 'normal';
      if (/\bE\b|FATAL|CRASH|Exception/i.test(l)) type = 'error';
      else if (/\bW\b|Warning/i.test(l)) type = 'warn';
      else if (/Unity/i.test(l)) type = 'success';
      appendLog('logcatOutput', l, type);
    }
  } catch (err: any) {
    appendLog('logcatOutput', `Logcat error: ${err.message}`, 'error');
  }
}

function switchConsoleTab(tab: 'activity' | 'logcat') {
  activeConsoleTab = tab;
  const isLogcat = tab === 'logcat';
  byId('tabActivityLog').classList.toggle('active', !isLogcat);
  byId('tabDeviceLogcat').classList.toggle('active', isLogcat);
  byId('tabActivityLog').setAttribute('aria-selected', String(!isLogcat));
  byId('tabDeviceLogcat').setAttribute('aria-selected', String(isLogcat));
  byId('logcatToolbar').classList.toggle('hidden', !isLogcat);
  byId('activityOutput').classList.toggle('hidden', isLogcat);
  byId('logcatOutput').classList.toggle('hidden', !isLogcat);
}

async function attachContextToChat() {
  if (!mcpApp || !mcpApp.getHostCapabilities()?.updateModelContext) return;
  const summary = [
    `Unity Project: ${currentProjectInfo?.productName || 'None'} (${currentProjectInfo?.projectPath || 'N/A'})`,
    `Package ID: ${currentProjectInfo?.packageId || 'N/A'} | Unity: ${currentProjectInfo?.unityVersion || 'N/A'} | Editor Open: ${currentProjectInfo?.isEditorOpen ?? false}`,
    `Selected Device: ${selectedDevice ? `${selectedDevice.model} (${selectedDevice.serial}, Android ${selectedDevice.androidVersion}, ${selectedDevice.batteryLevel ?? '?'}%)` : 'None'}`,
    `ADB Path: ${currentEnvInfo?.adbPath || 'Unknown'}`,
  ].join('\n');

  await mcpApp.updateModelContext({
    content: [{ type: 'text', text: summary }],
  });
  logActivity('[Antigravity] Attached active Unity project & device context to your next chat message.', 'success');
}

// ---------------------------------------------------------------------------
// Wire UI Events & Initialize Bridge
// ---------------------------------------------------------------------------
function wireEvents() {
  // Foldout toggles
  document.querySelectorAll<HTMLButtonElement>('[data-foldout]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const section = btn.closest('.unity-section');
      if (!section) return;
      const collapsed = section.classList.toggle('collapsed');
      const arrow = btn.querySelector('.foldout-arrow');
      if (arrow) arrow.textContent = collapsed ? '▸' : '▾';
    });
  });

  // Toolbar
  byId('btnRefreshAll').addEventListener('click', () => loadFullState(currentProjectInfo?.projectPath));
  byId('btnAttachContext').addEventListener('click', attachContextToChat);

  // Project controls
  byId('btnScanProjects').addEventListener('click', refreshProjects);
  byId('projectSelect').addEventListener('change', () => {
    const val = byId<HTMLSelectElement>('projectSelect').value;
    if (val) inspectProject(val);
  });
  byId('targetSubprojectSelect').addEventListener('change', () => {
    const val = byId<HTMLSelectElement>('targetSubprojectSelect').value;
    if (val) inspectProject(val);
  });
  byId('btnInspectProject').addEventListener('click', () => inspectProject());
  byId('customProjectPath').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') inspectProject();
  });
  byId('btnLinkUpm').addEventListener('click', linkUpmPackage);

  // Environment
  byId('btnApplySdk').addEventListener('click', applySdkPath);
  byId('btnRedetectAdb').addEventListener('click', redetectAdb);

  // Devices
  byId('btnRefreshDevices').addEventListener('click', refreshDevices);
  byId('deviceSelect').addEventListener('change', onDeviceSelected);
  byId('btnDisconnectDevice').addEventListener('click', disconnectDevice);
  byId('btnReconnectDevice').addEventListener('click', reconnectDevice);

  // Wireless
  for (const id of ['pairIp', 'pairPort', 'connectIp', 'connectPort']) {
    const input = byId<HTMLInputElement>(id);
    input.addEventListener('input', () => {
      input.dataset.userEdited = '1';
    });
  }
  byId('btnUsbToWifi').addEventListener('click', switchUsbToWireless);
  byId('btnQrPair').addEventListener('click', startQrPairing);
  byId('btnQrCancel').addEventListener('click', stopQrPairing);
  byId('btnPair').addEventListener('click', pairDevice);
  byId('btnConnect').addEventListener('click', connectDevice);

  // Build & Deploy
  byId('outputPath').addEventListener('input', () => {
    byId<HTMLInputElement>('outputPath').dataset.userEdited = '1';
  });
  byId('chkAppBundle').addEventListener('change', syncBuildOutputPath);
  byId('chkReleaseBuild').addEventListener('change', syncBuildOutputPath);
  byId('btnBuildOnly').addEventListener('click', () => runBuild(false));
  byId('btnBuildAndDeploy').addEventListener('click', () => runBuild(true));
  byId('btnDeployExisting').addEventListener('click', () => deployExisting(false));
  byId('btnUpdateExisting').addEventListener('click', () => deployExisting(true));
  byId('btnLaunchApp').addEventListener('click', launchApp);
  byId('btnStopApp').addEventListener('click', stopApp);
  byId('btnUninstallApp').addEventListener('click', uninstallApp);
  byId('btnScreenshot').addEventListener('click', takeScreenshot);
  byId('btnCloseScreenshot').addEventListener('click', () => byId('screenshotPreviewBox').classList.add('hidden'));

  // Console & Logcat
  byId('tabActivityLog').addEventListener('click', () => switchConsoleTab('activity'));
  byId('tabDeviceLogcat').addEventListener('click', () => switchConsoleTab('logcat'));
  byId('btnCopyConsole').addEventListener('click', async () => {
    const containerId = activeConsoleTab === 'activity' ? 'activityOutput' : 'logcatOutput';
    const text = getConsoleText(containerId);
    if (!text) {
      setStatus('No log output to copy.', 'warn');
      return;
    }
    const ok = await copyTextToClipboard(text);
    if (ok) {
      const btn = byId<HTMLButtonElement>('btnCopyConsole');
      btn.textContent = 'Copied';
      if (copyResetTimer !== null) {
        window.clearTimeout(copyResetTimer);
      }
      copyResetTimer = window.setTimeout(() => {
        btn.textContent = 'Copy';
        copyResetTimer = null;
      }, 1500);
      setStatus(`Copied ${activeConsoleTab === 'activity' ? 'activity log' : 'device logcat'} to clipboard.`, 'ready');
    } else {
      setStatus('Failed to copy log to clipboard.', 'error');
    }
  });
  byId('btnClearConsole').addEventListener('click', () => {
    byId(activeConsoleTab === 'activity' ? 'activityOutput' : 'logcatOutput').innerHTML = '';
  });
  byId('btnCaptureLogs').addEventListener('click', captureLogcat);
  document.querySelectorAll<HTMLButtonElement>('.filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      byId<HTMLInputElement>('logcatFilter').value = chip.dataset.filter ?? '';
    });
  });

  // Modal
  byId('modalConfirm').addEventListener('click', () => closeDialog(true));
  byId('modalCancel').addEventListener('click', () => closeDialog(false));
  byId('modalOverlay').addEventListener('click', (e) => {
    if (e.target === byId('modalOverlay')) closeDialog(false);
  });

  // Clock
  const updateClock = () => {
    byId('statusClock').textContent = new Date().toLocaleTimeString();
  };
  updateClock();
  setInterval(updateClock, 1000);
}

async function bootstrap() {
  wireEvents();
  logActivity('Universal Wireless Android Deployer initialized.', 'info');

  const modeBadge = byId('hostModeBadge');

  if (typeof acquireVsCodeApi === 'function') {
    vscodeApi = acquireVsCodeApi();
    transportMode = 'vscode';
    modeBadge.textContent = 'IDE Sidebar';

    const syncVsCodeTheme = () => {
      const isLight =
        document.body.classList.contains('vscode-light') ||
        document.body.classList.contains('vscode-high-contrast-light');
      applyDocumentTheme(isLight ? 'light' : 'dark');
    };
    syncVsCodeTheme();
    new MutationObserver(syncVsCodeTheme).observe(document.body, {
      attributes: true,
      attributeFilter: ['class'],
    });

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'tool-result' && typeof msg.id === 'number') {
        const pending = pendingVsCodeCalls.get(msg.id);
        if (!pending) return;
        pendingVsCodeCalls.delete(msg.id);
        if (msg.error) {
          pending.reject(new Error(String(msg.error)));
        } else {
          pending.resolve(msg.result);
        }
      } else if (msg.type === 'host-refresh') {
        loadFullState(msg.projectPath || currentProjectInfo?.projectPath);
      }
    });

    await loadFullState();
    return;
  }

  if (window.sidecar) {
    transportMode = 'sidecar';
    modeBadge.textContent = 'Sidecar Panel';
    let workspacePath: string | undefined;
    try {
      const uris = await window.sidecar.getWorkspaceUris?.();
      if (uris && uris.length > 0 && uris[0].startsWith('file://')) {
        let parsedPath = decodeURIComponent(uris[0].replace(/^file:\/\//, ''));
        if (/^\/[a-zA-Z]:\//.test(parsedPath)) {
          parsedPath = parsedPath.slice(1).replace(/\//g, '\\');
        }
        workspacePath = parsedPath;
      }
    } catch {
      // Ignore workspace lookup error
    }
    await loadFullState(workspacePath);
    return;
  }

  if (window.parent && window.parent !== window) {
    try {
      const app = new App({ name: 'Wireless Android Deployer', version: '1.0.0' }, {});
      let receivedInitialToolResult = false;

      app.addEventListener('hostcontextchanged', (ctx) => applyHostContext(ctx));
      app.addEventListener('toolinput', ({ arguments: args }) => {
        if (args?.projectPath) {
          logActivity(`[Launch] Target project: ${args.projectPath}`, 'info');
        }
      });
      app.addEventListener('toolresult', (result) => {
        receivedInitialToolResult = true;
        const data = unwrapToolResult(result);
        if (data && typeof data === 'object') {
          applyWindowState(data as WindowState);
          logActivity(
            `[Synced] ${data.devices?.length ?? 0} device(s), ${data.projects?.length ?? 0} Unity Hub project(s).`,
            'success'
          );
        }
      });
      app.addEventListener('toolcancelled', ({ reason }) => {
        logActivity(`[Cancelled] ${reason || 'Tool call cancelled'}`, 'warn');
        setStatus('Cancelled', 'warn');
      });

      await app.connect();
      mcpApp = app;
      transportMode = 'mcp-app';
      modeBadge.textContent = 'Antigravity Window';

      applyHostContext(app.getHostContext());

      const caps = app.getHostCapabilities();
      if (caps?.updateModelContext) {
        byId('btnAttachContext').classList.remove('hidden');
      }

      // Allow host a brief window to deliver toolresult before fetching full state directly
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (!receivedInitialToolResult) {
        await loadFullState();
      }
      return;
    } catch (err: any) {
      logActivity(`[MCP App Bridge] Falling back to local HTTP (${err.message}).`, 'warn');
    }
  }

  transportMode = 'http';
  modeBadge.textContent = 'Standalone';
  await loadFullState();
}

window.addEventListener('DOMContentLoaded', bootstrap);
