import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import {
  createToolContext,
  executeTool,
  type ToolContext,
} from '../../mcp-server/src/services/tool-runner.js';

const VIEW_ID = 'uwd.deployerView';

function resolvePluginRoot(extensionPath: string): string {
  const candidates = [
    extensionPath,
    path.resolve(extensionPath, '..'),
    process.env.UWD_PLUGIN_ROOT,
  ].filter((c): c is string => Boolean(c));
  for (const cand of candidates) {
    if (fs.existsSync(path.join(cand, 'PlatformTools~', 'adb.exe'))) {
      return cand;
    }
  }
  return extensionPath;
}

function loadAppHtml(extensionPath: string): string {
  const candidates = [
    path.join(extensionPath, 'media', 'app.html'),
    path.resolve(extensionPath, '..', 'mcp-server', 'dist', 'ui', 'app.html'),
    process.env.UWD_APP_HTML,
  ].filter((c): c is string => Boolean(c));

  for (const cand of candidates) {
    if (fs.existsSync(cand)) {
      return fs.readFileSync(cand, 'utf8');
    }
  }

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Wireless Android Deployer</title></head>
<body style="font-family:sans-serif;padding:12px;">
  <h3>UI bundle not found</h3>
  <p>Run <code>npm run build</code> in <code>mcp-server</code> and re-install the extension.</p>
</body>
</html>`;
}

function renderWebviewHtml(extensionPath: string, webview: vscode.Webview): string {
  const rawHtml = loadAppHtml(extensionPath);
  const nonce = crypto.randomBytes(16).toString('hex');
  const csp = [
    `default-src 'none'`,
    `style-src 'unsafe-inline' ${webview.cspSource ?? ''}`.trim(),
    `script-src 'nonce-${nonce}'`,
    `img-src data: https:`,
    `font-src data:`,
  ].join('; ');

  return rawHtml
    .replace(
      '<head>',
      () => `<head>\n  <meta http-equiv="Content-Security-Policy" content="${csp}" />`
    )
    .replace('<script>', () => `<script nonce="${nonce}">`);
}

function getActiveWorkspacePath(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function wireWebviewBridge(
  webview: vscode.Webview,
  toolCtx: ToolContext,
  extensionPath: string,
  disposables: vscode.Disposable[]
): void {
  webview.options = {
    enableScripts: true,
    localResourceRoots: [vscode.Uri.file(extensionPath)],
  };
  webview.html = renderWebviewHtml(extensionPath, webview);

  const sub = webview.onDidReceiveMessage(async (msg) => {
    if (!msg || typeof msg !== 'object' || msg.type !== 'call-tool') {
      return;
    }

    const { id, name, arguments: rawArgs } = msg;
    const args: Record<string, unknown> = { ...(rawArgs || {}) };

    // Auto-bind open Antigravity IDE workspace on initial window load when no path is supplied
    if (name === 'get_window_state' && !args.projectPath) {
      const wsPath = getActiveWorkspacePath();
      if (wsPath) args.projectPath = wsPath;
    }

    try {
      const result = await executeTool(toolCtx, name, args);
      await webview.postMessage({ type: 'tool-result', id, result });
    } catch (err: any) {
      await webview.postMessage({
        type: 'tool-result',
        id,
        error: err?.message || String(err),
      });
    }
  });

  disposables.push(sub);
}

class DeployerSidebarProvider implements vscode.WebviewViewProvider {
  private activeView: vscode.WebviewView | undefined;
  private viewDisposables: vscode.Disposable[] = [];

  constructor(
    private readonly extensionPath: string,
    private readonly toolCtx: ToolContext
  ) {}

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.disposeViewListeners();
    this.activeView = webviewView;

    wireWebviewBridge(
      webviewView.webview,
      this.toolCtx,
      this.extensionPath,
      this.viewDisposables
    );

    const disposeSub = webviewView.onDidDispose(() => {
      if (this.activeView === webviewView) {
        this.activeView = undefined;
        this.disposeViewListeners();
      }
    });
    this.viewDisposables.push(disposeSub);
  }

  public refresh(projectPath?: string): void {
    if (!this.activeView) return;
    void this.activeView.webview.postMessage({
      type: 'host-refresh',
      projectPath: projectPath || getActiveWorkspacePath(),
    });
  }

  private disposeViewListeners(): void {
    while (this.viewDisposables.length > 0) {
      this.viewDisposables.pop()?.dispose();
    }
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const pluginRoot = resolvePluginRoot(context.extensionPath);
  const toolCtx = createToolContext(pluginRoot);
  const sidebarProvider = new DeployerSidebarProvider(context.extensionPath, toolCtx);

  let editorPanel: vscode.WebviewPanel | undefined;
  let panelDisposables: vscode.Disposable[] = [];

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(VIEW_ID, sidebarProvider, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand('uwd.openPanel', async () => {
      await vscode.commands.executeCommand(`workbench.view.extension.wireless-android-deployer`);
    }),
    vscode.commands.registerCommand('uwd.refresh', () => {
      sidebarProvider.refresh();
      if (editorPanel) {
        void editorPanel.webview.postMessage({
          type: 'host-refresh',
          projectPath: getActiveWorkspacePath(),
        });
      }
    }),
    vscode.commands.registerCommand('uwd.openFullTab', () => {
      if (editorPanel) {
        editorPanel.reveal(vscode.ViewColumn.Active);
        return;
      }

      editorPanel = vscode.window.createWebviewPanel(
        'uwd.deployerTab',
        'Wireless Android Deployer',
        vscode.ViewColumn.Active,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: [vscode.Uri.file(context.extensionPath)],
        }
      );

      wireWebviewBridge(editorPanel.webview, toolCtx, context.extensionPath, panelDisposables);

      const disposeSub = editorPanel.onDidDispose(() => {
        editorPanel = undefined;
        while (panelDisposables.length > 0) {
          panelDisposables.pop()?.dispose();
        }
      });
      panelDisposables.push(disposeSub);
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      sidebarProvider.refresh();
    })
  );
}

export function deactivate(): void {
  // No persistent background handles to tear down
}
