import * as fs from 'node:fs';
import * as path from 'node:path';
const IGNORED_SEARCH_DIRS = new Set([
    'node_modules',
    '.git',
    '.gradle',
    'Library',
    'Temp',
    'Logs',
    'obj',
    'bin',
]);
/**
 * Produces a filesystem-safe product/file base name.
 */
export function sanitizeProductName(name, fallback = 'App') {
    const cleaned = name.replace(/[^\w\-]/g, '');
    return cleaned || fallback;
}
/**
 * Resolves a build output path cleanly.
 * If the caller passes a directory path (e.g. "D:\\Build\\Local Share") or a path
 * without an .apk/.aab extension, appends `<safeProductName>.<extension>`.
 */
export function resolveBuildOutputPath(rawOutputPath, defaultDir, productName, extension) {
    const safeName = sanitizeProductName(productName);
    const trimmed = rawOutputPath?.trim();
    if (!trimmed) {
        return path.join(defaultDir, `${safeName}.${extension}`);
    }
    const normalized = path.resolve(trimmed);
    const endsWithSeparator = /[\\/]+$/.test(trimmed);
    const existsAsDirectory = fs.existsSync(normalized) && fs.statSync(normalized).isDirectory();
    const ext = path.extname(normalized).toLowerCase();
    if (endsWithSeparator || existsAsDirectory || !ext) {
        return path.join(normalized, `${safeName}.${extension}`);
    }
    if (ext === '.apk' || ext === '.aab') {
        if (ext !== `.${extension}`) {
            return normalized.slice(0, -ext.length) + `.${extension}`;
        }
        return normalized;
    }
    return `${normalized}.${extension}`;
}
/**
 * Finds the most recently modified file matching `predicate` within `rootDir` up to `maxDepth`.
 */
export function findNewestFile(rootDir, predicate, maxDepth = 4) {
    if (!fs.existsSync(rootDir))
        return null;
    let newest = null;
    const walk = (dir, depth) => {
        if (depth > maxDepth)
            return;
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            if (entry.isDirectory()) {
                if (!IGNORED_SEARCH_DIRS.has(entry.name)) {
                    walk(path.join(dir, entry.name), depth + 1);
                }
                continue;
            }
            if (!entry.isFile())
                continue;
            const fullPath = path.join(dir, entry.name);
            if (!predicate(entry.name, fullPath))
                continue;
            try {
                const stat = fs.statSync(fullPath);
                if (!newest || stat.mtimeMs > newest.mtime) {
                    newest = { path: fullPath, mtime: stat.mtimeMs };
                }
            }
            catch {
                // Ignore stat race
            }
        }
    };
    const rootStat = fs.statSync(rootDir);
    if (rootStat.isFile()) {
        return predicate(path.basename(rootDir), rootDir) ? rootDir : null;
    }
    walk(rootDir, 0);
    return newest ? newest.path : null;
}
