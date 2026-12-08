declare module 'vscode' {
  export interface Disposable {
    dispose(): any;
  }

  export interface CancellationToken {
    isCancellationRequested: boolean;
  }

  export interface Uri {
    readonly fsPath: string;
    toString(skipEncoding?: boolean): string;
  }

  export namespace Uri {
    export function file(path: string): Uri;
  }

  export interface WorkspaceFolder {
    readonly uri: Uri;
    readonly name: string;
    readonly index: number;
  }

  export namespace workspace {
    export const workspaceFolders: readonly WorkspaceFolder[] | undefined;
    export function onDidChangeWorkspaceFolders(listener: () => any): Disposable;
  }

  export interface Webview {
    readonly cspSource?: string;
    options: {
      enableScripts?: boolean;
      localResourceRoots?: readonly Uri[];
    };
    html: string;
    onDidReceiveMessage(listener: (message: any) => any): Disposable;
    postMessage(message: any): Thenable<boolean>;
  }

  export interface WebviewView {
    readonly webview: Webview;
    onDidDispose(listener: () => any): Disposable;
  }

  export interface WebviewPanel {
    readonly webview: Webview;
    reveal(viewColumn?: number): void;
    onDidDispose(listener: () => any): Disposable;
  }

  export interface WebviewViewProvider {
    resolveWebviewView(
      webviewView: WebviewView,
      context: unknown,
      token: CancellationToken
    ): void | Thenable<void>;
  }

  export enum ViewColumn {
    Active = -1,
    Beside = -2,
    One = 1,
  }

  export interface ExtensionContext {
    readonly extensionPath: string;
    readonly subscriptions: Disposable[];
  }

  export namespace window {
    export function registerWebviewViewProvider(
      viewId: string,
      provider: WebviewViewProvider,
      options?: { webviewOptions?: { retainContextWhenHidden?: boolean } }
    ): Disposable;
    export function createWebviewPanel(
      viewType: string,
      title: string,
      showOptions: number,
      options?: { enableScripts?: boolean; retainContextWhenHidden?: boolean; localResourceRoots?: readonly Uri[] }
    ): WebviewPanel;
    export function showErrorMessage(message: string): Thenable<string | undefined>;
  }

  export namespace commands {
    export function registerCommand(command: string, callback: (...args: any[]) => any): Disposable;
    export function executeCommand<T = unknown>(command: string, ...rest: any[]): Thenable<T>;
  }
}
