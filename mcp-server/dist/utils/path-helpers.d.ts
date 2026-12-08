/**
 * Produces a filesystem-safe product/file base name.
 */
export declare function sanitizeProductName(name: string, fallback?: string): string;
/**
 * Resolves a build output path cleanly.
 * If the caller passes a directory path (e.g. "D:\\Build\\Local Share") or a path
 * without an .apk/.aab extension, appends `<safeProductName>.<extension>`.
 */
export declare function resolveBuildOutputPath(rawOutputPath: string | undefined, defaultDir: string, productName: string, extension: 'apk' | 'aab'): string;
/**
 * Finds the most recently modified file matching `predicate` within `rootDir` up to `maxDepth`.
 */
export declare function findNewestFile(rootDir: string, predicate: (fileName: string, fullPath: string) => boolean, maxDepth?: number): string | null;
