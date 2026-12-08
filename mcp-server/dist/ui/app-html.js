import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
function getSafeDirname() {
    try {
        if (typeof import.meta?.url === 'string') {
            return path.dirname(fileURLToPath(import.meta.url));
        }
    }
    catch {
        // Fallback for CJS-bundled contexts
    }
    return process.cwd();
}
const __dirname = getSafeDirname();
export function getAppHtml() {
    const overridePath = process.env.UWD_APP_HTML;
    const bundlePath = overridePath || path.resolve(__dirname, 'app.html');
    if (fs.existsSync(bundlePath)) {
        return fs.readFileSync(bundlePath, 'utf8');
    }
    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Universal Wireless Android Deployer</title></head>
<body style="font-family:sans-serif;padding:16px;background:#1e1e1e;color:#eee;">
  <h3>UI bundle missing</h3>
  <p>Expected bundled MCP App HTML at <code>${bundlePath}</code>. Run <code>npm run build</code> in <code>mcp-server/</code>.</p>
</body>
</html>`;
}
