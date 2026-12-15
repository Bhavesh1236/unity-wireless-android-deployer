'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const vscode = require('vscode');

function resolvePluginRoot() {
  const candidates = [];

  const configFile = path.join(__dirname, 'plugin-root.json');
  if (fs.existsSync(configFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      if (parsed && typeof parsed.pluginRoot === 'string' && parsed.pluginRoot.trim()) {
        candidates.push(parsed.pluginRoot.trim());
      }
    } catch {
      // Ignore malformed plugin-root.json
    }
  }

  if (process.env.UWD_PLUGIN_ROOT) {
    candidates.push(process.env.UWD_PLUGIN_ROOT);
  }

  candidates.push(
    path.resolve(__dirname, '..'),
    path.join(os.homedir(), '.gemini', 'config', 'plugins', 'unity-wireless-deployer')
  );

  for (const dir of candidates) {
    const runner = path.join(dir, 'mcp-server', 'dist', 'services', 'tool-runner.js');
    const htmlMod = path.join(dir, 'mcp-server', 'dist', 'ui', 'app-html.js');
    if (fs.existsSync(runner) && fs.existsSync(htmlMod)) {
      return dir;
    }
  }

  throw new Error(
    'Unable to locate unity-wireless-deployer/mcp-server/dist. Run "npm run build" inside the plugin mcp-server directory.'
  );
}

class DeployerWebviewProvider {
  constructor() {
    this._view = null;
    this._runtimePromise = null;
  }

  async _getRuntime() {
    if (!this._runtimePromise) {
      this._runtimePromise = (async () => {
        const pluginRoot = resolvePluginRoot();
        const runnerUrl = pathToFileURL(
          path.join(pluginRoot, 'mcp-server', 'dist', 'services', 'tool-runner.js')
        ).href;
        const htmlUrl = pathToFileURL(
          path.join(pluginRoot, 'mcp-server', 'dist', 'ui', 'app-html.js')
        ).href;
        const [{ createToolContext, executeTool }, { getAppHtml }] = await Promise.all([
          import(runnerUrl),
          import(htmlUrl),
        ]);
        const ctx = createToolContext(pluginRoot);
        return { ctx, executeTool, getAppHtml };
      })();
    }
    return this._runtimePromise;
  }

  async resolveWebviewView(webviewView) {
    this._view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
    };

    try {
      const { getAppHtml } = await this._getRuntime();
      webviewView.webview.html = getAppHtml();
    } catch (err) {
      webviewView.webview.html = `<!DOCTYPE html>
<html lang="en">
<body style="font-family:sans-serif;padding:16px;color:#eee;background:#1e1e1e;">
  <h3>Wireless Android Deployer failed to load</h3>
  <pre style="white-space:pre-wrap;">${String(err && err.message ? err.message : err)}</pre>
</body>
</html>`;
      return;
    }

    webviewView.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || typeof msg !== 'object' || msg.type !== 'call-tool') {
        return;
      }

      const id = msg.id;
      const name = msg.name;
      let toolArgs = msg.arguments && typeof msg.arguments === 'object' ? { ...msg.arguments } : {};

      try {
        const { ctx, executeTool } = await this._getRuntime();

        if (name === 'get_window_state' && !toolArgs.projectPath) {
          const workspaceFolder = vscode.workspace.workspaceFolders?.[0]?.uri?.fsPath;
          if (workspaceFolder) {
            const inspected = await executeTool(ctx, 'inspect_project', {
              projectPath: workspaceFolder,
            }).catch(() => null);
            if (inspected && (inspected.isValidProject || inspected.isValidUnityProject)) {
              toolArgs.projectPath = workspaceFolder;
            }
          }
        }

        const result = await executeTool(ctx, name, toolArgs);
        await webviewView.webview.postMessage({
          type: 'tool-result',
          id,
          result,
        });
      } catch (err) {
        await webviewView.webview.postMessage({
          type: 'tool-result',
          id,
          error: err && err.message ? err.message : String(err),
        });
      }
    });
  }

  refresh() {
    if (!this._view) return;
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0]?.uri?.fsPath;
    this._view.webview.postMessage({
      type: 'host-refresh',
      projectPath: workspaceFolder,
    });
  }
}

function activate(context) {
  const provider = new DeployerWebviewProvider();

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('unityWirelessDeployer.panel', provider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand('unityWirelessDeployer.openPanel', async () => {
      await vscode.commands.executeCommand('workbench.view.extension.unity-wireless-deployer');
    }),
    vscode.commands.registerCommand('unityWirelessDeployer.refresh', () => {
      provider.refresh();
    })
  );
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
};
