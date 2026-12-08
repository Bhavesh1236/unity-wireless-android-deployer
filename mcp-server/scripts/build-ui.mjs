import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const mcpRoot = path.resolve(__dirname, '..');
const uiSrcDir = path.join(mcpRoot, 'ui-src');
const outDir = path.join(mcpRoot, 'dist', 'ui');

fs.mkdirSync(outDir, { recursive: true });

const jsResult = await esbuild.build({
  entryPoints: [path.join(uiSrcDir, 'main.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['es2022'],
  minify: true,
  platform: 'browser',
});

const cssResult = await esbuild.build({
  entryPoints: [path.join(uiSrcDir, 'styles.css')],
  bundle: true,
  write: false,
  minify: true,
});

const jsText = jsResult.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const cssText = cssResult.outputFiles[0].text.replace(/<\/style/gi, '<\\/style');
const template = fs.readFileSync(path.join(uiSrcDir, 'index.html'), 'utf8');

const finalHtml = template
  .replace('<!--INLINE_STYLES-->', () => `<style>\n${cssText}\n</style>`)
  .replace('<!--INLINE_SCRIPT-->', () => `<script>\n${jsText}\n</script>`);

const outPath = path.join(outDir, 'app.html');
fs.writeFileSync(outPath, finalHtml, 'utf8');
console.log(`[build-ui] Wrote single-file MCP App HTML (${Math.round(Buffer.byteLength(finalHtml, 'utf8') / 1024)} KiB) -> ${outPath}`);

