import * as http from 'node:http';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const pluginRoot = path.resolve(__dirname, '../..');

const toImportUrl = (rel) => pathToFileURL(path.join(pluginRoot, rel)).href;
const { createToolContext, executeTool } = await import(toImportUrl('mcp-server/dist/services/tool-runner.js'));
const { getAppHtml } = await import(toImportUrl('mcp-server/dist/ui/app-html.js'));

const ctx = createToolContext(pluginRoot);

function injectSidecarPreload(html) {
  return html.replace('</head>', '  <script src="/preload.js"></script>\n</head>');
}

if (process.env.ANTIGRAVITY_SIDECAR_WEB_PORT) {
  const { SidecarApp } = await import('sidecar_sdk');
  const app = new SidecarApp();

  app.page('/', () => injectSidecarPreload(getAppHtml()));
  app.api('/api/call-tool', async (data) => {
    const { name, arguments: toolArgs } = data || {};
    return await executeTool(ctx, name, toolArgs || {});
  }, 'POST');

  await app.run();
} else {
  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 48921;
  const server = http.createServer(async (req, res) => {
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
        } catch (err) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    res.writeHead(404);
    res.end('Not Found');
  });

  server.listen(port, '127.0.0.1', () => {
    process.stdout.write(`[Deployer Sidecar] Listening on 127.0.0.1:${port}\n`);
  });
}
