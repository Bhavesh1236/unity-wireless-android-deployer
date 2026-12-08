import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from '../../mcp-server/node_modules/esbuild/lib/main.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');

const distDir = path.join(extRoot, 'dist');
const mediaDir = path.join(extRoot, 'media');
const uiHtmlSource = path.join(repoRoot, 'mcp-server', 'dist', 'ui', 'app.html');

if (!fs.existsSync(uiHtmlSource)) {
  throw new Error(`Missing UI bundle at ${uiHtmlSource}. Build mcp-server first (npm run build).`);
}

fs.mkdirSync(distDir, { recursive: true });
fs.mkdirSync(mediaDir, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(extRoot, 'src', 'extension.ts')],
  bundle: true,
  platform: 'node',
  target: ['node20'],
  format: 'cjs',
  external: ['vscode'],
  outfile: path.join(distDir, 'extension.js'),
  minify: false,
  sourcemap: false,
});

fs.copyFileSync(uiHtmlSource, path.join(mediaDir, 'app.html'));
console.log('[build-extension] Built dist/extension.js and copied media/app.html');

