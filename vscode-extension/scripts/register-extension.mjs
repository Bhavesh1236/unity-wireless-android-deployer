import * as fs from 'node:fs';
import * as path from 'node:path';

const [extRoot, targetDir, extId, extVersion, extFolderName] = process.argv.slice(2);
if (!extRoot || !targetDir || !extId || !extVersion || !extFolderName) {
  throw new Error('Usage: node register-extension.mjs <extRoot> <targetDir> <extId> <extVersion> <extFolderName>');
}

const jsonPath = path.join(extRoot, 'extensions.json');

let entries = [];
if (fs.existsSync(jsonPath)) {
  const raw = fs.readFileSync(jsonPath, 'utf8').trim();
  if (raw) {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      entries = parsed.filter((e) => e?.identifier?.id !== extId);
    }
  }
}

const fsPath = targetDir[0].toLowerCase() + targetDir.slice(1);
const fwdPath = '/' + fsPath.replace(/\\/g, '/');
const encodedPath = fwdPath.replace(/^\/([a-z]):/, '/$1%3A');

entries.push({
  identifier: { id: extId },
  version: extVersion,
  location: {
    $mid: 1,
    fsPath,
    _sep: 1,
    external: `file://${encodedPath}`,
    path: fwdPath,
    scheme: 'file',
  },
  relativeLocation: extFolderName,
  metadata: {
    isApplicationScoped: false,
    isMachineScoped: false,
    isBuiltin: false,
    installedTimestamp: Date.now(),
    pinned: false,
    source: 'vsix',
    targetPlatform: 'universal',
    updated: false,
    private: true,
    isPreReleaseVersion: false,
    hasPreReleaseVersion: false,
  },
});

fs.writeFileSync(jsonPath, JSON.stringify(entries), 'utf8');
console.log(`[register-extension] Registered ${extId}@${extVersion} in ${jsonPath}`);

