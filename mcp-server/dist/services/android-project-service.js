import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { findNewestFile, resolveBuildOutputPath, sanitizeProductName, } from '../utils/path-helpers.js';
export class AndroidProjectService {
    getDefaultWorkspaceRoots() {
        const roots = [
            process.env.ANDROID_PROJECTS_DIR,
            'D:\\android',
            'D:\\AndroidProjects',
            path.join(os.homedir(), 'AndroidStudioProjects'),
        ].filter((r) => Boolean(r && fs.existsSync(r)));
        return [...new Set(roots.map((r) => path.resolve(r)))];
    }
    findJavaHome() {
        const envJavaHome = process.env.JAVA_HOME;
        if (envJavaHome && fs.existsSync(path.join(envJavaHome, 'bin', this.javaExeName()))) {
            return envJavaHome;
        }
        const candidates = [];
        const msJdkDir = 'C:\\Program Files\\Microsoft';
        if (fs.existsSync(msJdkDir)) {
            try {
                const jdks = fs
                    .readdirSync(msJdkDir)
                    .filter((name) => /^jdk-(17|21|23|25)/i.test(name))
                    .sort((a, b) => {
                    // Prefer JDK 21, then 17, then others
                    const score = (n) => (n.startsWith('jdk-21') ? 3 : n.startsWith('jdk-17') ? 2 : 1);
                    return score(b) - score(a);
                });
                for (const jdk of jdks) {
                    candidates.push(path.join(msJdkDir, jdk));
                }
            }
            catch {
                // Ignore
            }
        }
        candidates.push('C:\\Program Files\\Android\\Android Studio\\jbr', 'C:\\Program Files\\Java\\jdk-21', 'C:\\Program Files\\Java\\jdk-17');
        for (const cand of candidates) {
            if (fs.existsSync(path.join(cand, 'bin', this.javaExeName()))) {
                return cand;
            }
        }
        return null;
    }
    findFlutterExecutable() {
        const exeName = process.platform === 'win32' ? 'flutter.bat' : 'flutter';
        const envPath = process.env.PATH || '';
        for (const rawDir of envPath.split(path.delimiter)) {
            const dir = rawDir.trim();
            if (!dir)
                continue;
            const cand = path.join(dir, exeName);
            if (fs.existsSync(cand))
                return cand;
        }
        const directCandidates = [
            process.env.FLUTTER_ROOT ? path.join(process.env.FLUTTER_ROOT, 'bin', exeName) : '',
            path.join('D:\\android\\Flutter\\flutter\\bin', exeName),
            path.join('C:\\src\\flutter\\bin', exeName),
            path.join('C:\\flutter\\bin', exeName),
        ].filter(Boolean);
        for (const cand of directCandidates) {
            if (fs.existsSync(cand))
                return cand;
        }
        return null;
    }
    javaExeName() {
        return process.platform === 'win32' ? 'java.exe' : 'java';
    }
    hasGradleFiles(dir) {
        return (fs.existsSync(path.join(dir, 'build.gradle')) ||
            fs.existsSync(path.join(dir, 'build.gradle.kts')) ||
            fs.existsSync(path.join(dir, 'settings.gradle')) ||
            fs.existsSync(path.join(dir, 'settings.gradle.kts')));
    }
    hasGradleWrapper(dir) {
        const wrapperName = process.platform === 'win32' ? 'gradlew.bat' : 'gradlew';
        return fs.existsSync(path.join(dir, wrapperName));
    }
    isFlutterSdkDir(dir) {
        return (fs.existsSync(path.join(dir, 'bin', 'flutter.bat')) ||
            fs.existsSync(path.join(dir, 'flutter', 'bin', 'flutter.bat')) ||
            fs.existsSync(path.join(dir, 'packages', 'flutter_tools')));
    }
    detectAppModule(gradleRoot) {
        const commonModules = ['app', 'launcher', 'mobile', 'androidApp'];
        for (const mod of commonModules) {
            const modDir = path.join(gradleRoot, mod);
            if (fs.existsSync(path.join(modDir, 'build.gradle.kts')) ||
                fs.existsSync(path.join(modDir, 'build.gradle'))) {
                return mod;
            }
        }
        // Check settings.gradle(.kts) for include(":module")
        for (const settingsName of ['settings.gradle.kts', 'settings.gradle']) {
            const settingsPath = path.join(gradleRoot, settingsName);
            if (!fs.existsSync(settingsPath))
                continue;
            const content = fs.readFileSync(settingsPath, 'utf8');
            const matches = content.matchAll(/include\s*\(?\s*["']:([a-zA-Z0-9_\-]+)["']/g);
            for (const m of matches) {
                const mod = m[1];
                const buildKts = path.join(gradleRoot, mod, 'build.gradle.kts');
                const buildGroovy = path.join(gradleRoot, mod, 'build.gradle');
                for (const f of [buildKts, buildGroovy]) {
                    if (fs.existsSync(f)) {
                        const text = fs.readFileSync(f, 'utf8');
                        if (text.includes('com.android.application')) {
                            return mod;
                        }
                    }
                }
            }
        }
        return 'app';
    }
    resolveGradleLocation(absPath) {
        const detectedTargets = [];
        const hasCapacitorConfig = fs.existsSync(path.join(absPath, 'capacitor.config.ts')) ||
            fs.existsSync(path.join(absPath, 'capacitor.config.json'));
        const nativeDir = path.join(absPath, 'android-native');
        const androidDir = path.join(absPath, 'android');
        if (fs.existsSync(nativeDir) && this.hasGradleFiles(nativeDir)) {
            detectedTargets.push({
                label: 'Native Android (android-native)',
                path: nativeDir,
                projectType: 'android-gradle',
            });
        }
        if (fs.existsSync(androidDir) && this.hasGradleFiles(androidDir)) {
            detectedTargets.push({
                label: hasCapacitorConfig ? 'Capacitor Android (android)' : 'Android Module (android)',
                path: androidDir,
                projectType: hasCapacitorConfig ? 'capacitor' : 'android-gradle',
            });
        }
        // 1. Direct Gradle wrapper at absPath
        if (this.hasGradleWrapper(absPath) && this.hasGradleFiles(absPath)) {
            const parentHasCapacitor = hasCapacitorConfig ||
                (path.basename(absPath).toLowerCase() === 'android' &&
                    (fs.existsSync(path.join(absPath, '..', 'capacitor.config.ts')) ||
                        fs.existsSync(path.join(absPath, '..', 'capacitor.config.json'))));
            return {
                gradleRoot: absPath,
                projectType: parentHasCapacitor ? 'capacitor' : 'android-gradle',
                hasGradleWrapper: true,
                appModule: this.detectAppModule(absPath),
                detectedTargets,
            };
        }
        // 2. Parent project containing android-native/ or android/ (prefer android-native)
        if (detectedTargets.length > 0) {
            const preferred = detectedTargets[0];
            return {
                gradleRoot: preferred.path,
                projectType: preferred.projectType,
                hasGradleWrapper: this.hasGradleWrapper(preferred.path),
                appModule: this.detectAppModule(preferred.path),
                detectedTargets,
            };
        }
        // 3. Direct Gradle files without wrapper (e.g. system gradle)
        if (this.hasGradleFiles(absPath)) {
            return {
                gradleRoot: absPath,
                projectType: 'android-gradle',
                hasGradleWrapper: false,
                appModule: this.detectAppModule(absPath),
                detectedTargets,
            };
        }
        return null;
    }
    readGradleMetadata(gradleRoot, appModule, fallbackPath) {
        let productName = path.basename(fallbackPath);
        let packageId;
        let gradleVersion;
        let hasReleaseSigning = false;
        let isKotlinDsl = fs.existsSync(path.join(gradleRoot, 'build.gradle.kts'));
        // 1. Gradle Wrapper version
        const wrapperProps = path.join(gradleRoot, 'gradle', 'wrapper', 'gradle-wrapper.properties');
        if (fs.existsSync(wrapperProps)) {
            const content = fs.readFileSync(wrapperProps, 'utf8');
            const m = content.match(/gradle-([0-9]+\.[0-9]+(?:\.[0-9]+)?)-/);
            if (m)
                gradleVersion = m[1];
        }
        // 2. settings.gradle(.kts) rootProject.name
        for (const file of ['settings.gradle.kts', 'settings.gradle']) {
            const fPath = path.join(gradleRoot, file);
            if (fs.existsSync(fPath)) {
                const content = fs.readFileSync(fPath, 'utf8');
                const m = content.match(/rootProject\.name\s*=\s*["']([^"']+)["']/);
                if (m) {
                    productName = m[1].trim();
                    break;
                }
            }
        }
        // 3. Capacitor config appName / appId
        for (const capParent of [fallbackPath, path.resolve(gradleRoot, '..')]) {
            const capJson = path.join(capParent, 'capacitor.config.json');
            if (fs.existsSync(capJson)) {
                try {
                    const parsed = JSON.parse(fs.readFileSync(capJson, 'utf8'));
                    if (parsed.appName)
                        productName = parsed.appName;
                    if (parsed.appId && !packageId)
                        packageId = parsed.appId;
                }
                catch {
                    // Ignore
                }
            }
            const capTs = path.join(capParent, 'capacitor.config.ts');
            if (fs.existsSync(capTs)) {
                const content = fs.readFileSync(capTs, 'utf8');
                const nameMatch = content.match(/appName\s*:\s*['"]([^'"]+)['"]/);
                const idMatch = content.match(/appId\s*:\s*['"]([^'"]+)['"]/);
                if (nameMatch)
                    productName = nameMatch[1].trim();
                if (idMatch && !packageId)
                    packageId = idMatch[1].trim();
            }
        }
        // 4. strings.xml app_name
        const stringsPath = path.join(gradleRoot, appModule, 'src', 'main', 'res', 'values', 'strings.xml');
        if (fs.existsSync(stringsPath)) {
            const content = fs.readFileSync(stringsPath, 'utf8');
            const m = content.match(/<string\s+name=["']app_name["'][^>]*>([^<]+)<\/string>/);
            if (m && m[1].trim()) {
                productName = m[1]
                    .trim()
                    .replace(/&amp;/g, '&')
                    .replace(/&apos;/g, "'")
                    .replace(/&quot;/g, '"')
                    .replace(/&lt;/g, '<')
                    .replace(/&gt;/g, '>');
            }
        }
        // 5. Module build.gradle(.kts) applicationId / namespace / signing
        for (const buildFile of ['build.gradle.kts', 'build.gradle']) {
            const bPath = path.join(gradleRoot, appModule, buildFile);
            if (!fs.existsSync(bPath))
                continue;
            if (buildFile.endsWith('.kts'))
                isKotlinDsl = true;
            const content = fs.readFileSync(bPath, 'utf8');
            const appIdMatch = content.match(/applicationId\s*=?\s*["']([^"']+)["']/);
            if (appIdMatch) {
                packageId = appIdMatch[1].trim();
            }
            else if (!packageId) {
                const nsMatch = content.match(/namespace\s*=?\s*["']([^"']+)["']/);
                if (nsMatch)
                    packageId = nsMatch[1].trim();
            }
            if (fs.existsSync(path.join(gradleRoot, 'keystore.properties')) ||
                fs.existsSync(path.join(gradleRoot, appModule, 'keystore.properties'))) {
                hasReleaseSigning = true;
            }
            break;
        }
        // 6. AndroidManifest.xml package fallback
        if (!packageId) {
            const manifestPath = path.join(gradleRoot, appModule, 'src', 'main', 'AndroidManifest.xml');
            if (fs.existsSync(manifestPath)) {
                const content = fs.readFileSync(manifestPath, 'utf8');
                const m = content.match(/package\s*=\s*["']([^"']+)["']/);
                if (m)
                    packageId = m[1].trim();
            }
        }
        const dslLabel = isKotlinDsl ? 'Gradle (Kotlin DSL)' : 'Gradle (Groovy)';
        const buildSystemLabel = gradleVersion ? `${dslLabel} ${gradleVersion}` : dslLabel;
        return {
            productName,
            packageId,
            gradleVersion,
            hasReleaseSigning,
            buildSystemLabel,
        };
    }
    findBuiltArtifact(searchDirs, ext) {
        let best = null;
        for (const dir of searchDirs) {
            if (!fs.existsSync(dir))
                continue;
            const found = findNewestFile(dir, (fileName) => fileName.toLowerCase().endsWith(ext), 5);
            if (!found)
                continue;
            try {
                const stat = fs.statSync(found);
                const isUnsigned = path.basename(found).toLowerCase().includes('-unsigned');
                const signedScore = isUnsigned ? 0 : 1;
                if (!best || signedScore > best.signedScore || (signedScore === best.signedScore && stat.mtimeMs > best.mtime)) {
                    best = { path: found, mtime: stat.mtimeMs, signedScore };
                }
            }
            catch {
                // Ignore
            }
        }
        return best ? best.path : null;
    }
    async listAndroidProjects() {
        const results = [];
        const seen = new Set();
        for (const root of this.getDefaultWorkspaceRoots()) {
            let entries;
            try {
                entries = fs.readdirSync(root, { withFileTypes: true });
            }
            catch {
                continue;
            }
            for (const entry of entries) {
                if (!entry.isDirectory())
                    continue;
                const projPath = path.join(root, entry.name);
                if (this.isFlutterSdkDir(projPath))
                    continue;
                const info = await this.inspectAndroidProject(projPath);
                if (!info.isValidProject)
                    continue;
                const norm = info.projectPath.toLowerCase();
                if (seen.has(norm))
                    continue;
                seen.add(norm);
                results.push({
                    name: info.productName || entry.name,
                    path: info.projectPath,
                    version: info.buildSystemLabel,
                    projectType: info.projectType,
                });
            }
        }
        return results.sort((a, b) => a.name.localeCompare(b.name));
    }
    async inspectAndroidProject(projectPath) {
        const absPath = path.resolve(projectPath);
        if (!fs.existsSync(absPath) || !fs.statSync(absPath).isDirectory() || this.isFlutterSdkDir(absPath)) {
            return this.invalidProjectInfo(absPath);
        }
        // 1. Flutter project check (pubspec.yaml + android/)
        const pubspecPath = path.join(absPath, 'pubspec.yaml');
        const flutterAndroidDir = path.join(absPath, 'android');
        if (fs.existsSync(pubspecPath) && fs.existsSync(flutterAndroidDir) && this.hasGradleFiles(flutterAndroidDir)) {
            const pubspec = fs.readFileSync(pubspecPath, 'utf8');
            const nameMatch = pubspec.match(/^name:\s*([^\r\n#]+)/m);
            const verMatch = pubspec.match(/^version:\s*([^\r\n#]+)/m);
            const rawName = nameMatch ? nameMatch[1].trim() : path.basename(absPath);
            if (rawName === 'flutter' && fs.existsSync(path.join(absPath, 'packages', 'flutter_tools'))) {
                return this.invalidProjectInfo(absPath);
            }
            const meta = this.readGradleMetadata(flutterAndroidDir, 'app', absPath);
            const productName = meta.productName !== 'android' ? meta.productName : rawName;
            const safeName = sanitizeProductName(productName);
            const existingApk = this.findBuiltArtifact([
                path.join(absPath, 'build', 'app', 'outputs', 'flutter-apk'),
                path.join(absPath, 'build', 'app', 'outputs', 'apk'),
            ], '.apk');
            const existingAab = this.findBuiltArtifact([path.join(absPath, 'build', 'app', 'outputs', 'bundle')], '.aab');
            const defaultApkPath = existingApk || path.join(absPath, 'Builds', `${safeName}.apk`);
            const defaultAabPath = existingAab || path.join(absPath, 'Builds', `${safeName}.aab`);
            return {
                projectPath: absPath,
                projectType: 'flutter',
                isValidProject: true,
                isValidUnityProject: false,
                buildSystemLabel: verMatch ? `Flutter (${verMatch[1].trim()})` : 'Flutter Android',
                unityVersion: 'N/A (Flutter)',
                productName,
                packageId: meta.packageId,
                isEditorOpen: false,
                hasDeployerPackage: false,
                buildTarget: 'Android',
                scenesInBuild: [],
                defaultApkPath,
                defaultApkExists: fs.existsSync(defaultApkPath),
                defaultAabPath,
                defaultAabExists: fs.existsSync(defaultAabPath),
                gradleProjectPath: flutterAndroidDir,
                hasGradleWrapper: this.hasGradleWrapper(flutterAndroidDir),
                gradleVersion: meta.gradleVersion,
                appModule: 'app',
                hasReleaseSigning: meta.hasReleaseSigning,
            };
        }
        // 2. Native Android Gradle / Capacitor project check
        const gradleLoc = this.resolveGradleLocation(absPath);
        if (!gradleLoc) {
            return this.invalidProjectInfo(absPath);
        }
        const meta = this.readGradleMetadata(gradleLoc.gradleRoot, gradleLoc.appModule, absPath);
        const safeName = sanitizeProductName(meta.productName);
        const moduleOutputs = path.join(gradleLoc.gradleRoot, gradleLoc.appModule, 'build', 'outputs');
        const existingApk = this.findBuiltArtifact([
            path.join(moduleOutputs, 'apk', 'debug'),
            path.join(moduleOutputs, 'apk', 'release'),
            path.join(moduleOutputs, 'apk'),
        ], '.apk');
        const existingAab = this.findBuiltArtifact([
            path.join(moduleOutputs, 'bundle', 'release'),
            path.join(moduleOutputs, 'bundle', 'debug'),
            path.join(moduleOutputs, 'bundle'),
        ], '.aab');
        const defaultApkPath = existingApk || path.join(gradleLoc.gradleRoot, 'Builds', `${safeName}.apk`);
        const defaultAabPath = existingAab || path.join(gradleLoc.gradleRoot, 'Builds', `${safeName}.aab`);
        const labelPrefix = gradleLoc.projectType === 'capacitor' ? 'Capacitor ' : '';
        return {
            projectPath: absPath,
            projectType: gradleLoc.projectType,
            isValidProject: true,
            isValidUnityProject: false,
            buildSystemLabel: `${labelPrefix}${meta.buildSystemLabel}`,
            unityVersion: `N/A (${labelPrefix}${meta.buildSystemLabel})`,
            productName: meta.productName,
            packageId: meta.packageId,
            isEditorOpen: false,
            hasDeployerPackage: false,
            buildTarget: 'Android',
            scenesInBuild: [],
            defaultApkPath,
            defaultApkExists: fs.existsSync(defaultApkPath),
            defaultAabPath,
            defaultAabExists: fs.existsSync(defaultAabPath),
            gradleProjectPath: gradleLoc.gradleRoot,
            hasGradleWrapper: gradleLoc.hasGradleWrapper,
            gradleVersion: meta.gradleVersion,
            appModule: gradleLoc.appModule,
            hasReleaseSigning: meta.hasReleaseSigning,
            detectedTargets: gradleLoc.detectedTargets.length > 0 ? gradleLoc.detectedTargets : undefined,
        };
    }
    async buildAndroidProject(options, sdkRoot) {
        const info = await this.inspectAndroidProject(options.projectPath);
        if (!info.isValidProject) {
            throw new Error(`Invalid Android/Flutter project path: ${options.projectPath}`);
        }
        const variant = options.buildVariant ?? (options.development ? 'debug' : 'debug');
        const extension = options.buildAppBundle ? 'aab' : 'apk';
        const gradleRoot = info.gradleProjectPath || info.projectPath;
        const appModule = info.appModule || 'app';
        const logDir = path.join(gradleRoot, 'build');
        if (!fs.existsSync(logDir)) {
            fs.mkdirSync(logDir, { recursive: true });
        }
        const logPath = path.join(logDir, 'deployer-build.log');
        const childEnv = { ...process.env };
        const javaHome = this.findJavaHome();
        if (javaHome) {
            childEnv.JAVA_HOME = javaHome;
            const pathKey = Object.keys(childEnv).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
            childEnv[pathKey] = `${path.join(javaHome, 'bin')}${path.delimiter}${childEnv[pathKey] || ''}`;
        }
        const normalizedSdk = (sdkRoot && fs.existsSync(path.join(sdkRoot, 'platforms')) ? sdkRoot : '') ||
            process.env.ANDROID_HOME ||
            process.env.ANDROID_SDK_ROOT ||
            (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : '');
        if (normalizedSdk && fs.existsSync(normalizedSdk)) {
            childEnv.ANDROID_HOME = normalizedSdk;
            childEnv.ANDROID_SDK_ROOT = normalizedSdk;
        }
        let command;
        let args;
        let workingDir;
        if (info.projectType === 'flutter') {
            const flutterBin = this.findFlutterExecutable();
            if (!flutterBin) {
                throw new Error('Flutter CLI (flutter.bat) was not found in PATH, FLUTTER_ROOT, or D:\\android\\Flutter.');
            }
            workingDir = info.projectPath;
            const subCmd = options.buildAppBundle ? 'appbundle' : 'apk';
            const flag = variant === 'release' ? '--release' : '--debug';
            const flutterArgs = ['build', subCmd, flag];
            if (process.platform === 'win32' && flutterBin.toLowerCase().endsWith('.bat')) {
                command = 'cmd.exe';
                args = ['/d', '/c', flutterBin, ...flutterArgs];
            }
            else {
                command = flutterBin;
                args = flutterArgs;
            }
        }
        else {
            workingDir = gradleRoot;
            const taskBase = options.buildAppBundle ? 'bundle' : 'assemble';
            const taskSuffix = variant === 'release' ? 'Release' : 'Debug';
            const gradleTask = `:${appModule}:${taskBase}${taskSuffix}`;
            const wrapperName = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
            const wrapperPath = path.join(gradleRoot, wrapperName);
            if (fs.existsSync(wrapperPath)) {
                if (process.platform === 'win32') {
                    command = 'cmd.exe';
                    args = ['/d', '/c', wrapperPath, gradleTask, '--console=plain'];
                }
                else {
                    command = wrapperPath;
                    args = [gradleTask, '--console=plain'];
                }
            }
            else {
                command = process.platform === 'win32' ? 'cmd.exe' : 'gradle';
                args =
                    process.platform === 'win32'
                        ? ['/d', '/c', 'gradle', gradleTask, '--console=plain']
                        : [gradleTask, '--console=plain'];
            }
        }
        const startTime = Date.now();
        const { exitCode, combinedLog } = await this.runBuildCommand(command, args, workingDir, childEnv);
        const durationSeconds = Math.round((Date.now() - startTime) / 1000);
        fs.writeFileSync(logPath, combinedLog, 'utf8');
        if (exitCode !== 0) {
            const tailLines = combinedLog.split(/\r?\n/).slice(-45).join('\n');
            return {
                success: false,
                outputPath: options.outputPath || '',
                logPath,
                durationSeconds,
                projectType: info.projectType,
                errorOutput: tailLines || `Build exited with code ${exitCode}`,
            };
        }
        const searchDirs = info.projectType === 'flutter'
            ? [
                path.join(info.projectPath, 'build', 'app', 'outputs', options.buildAppBundle ? 'bundle' : 'flutter-apk'),
                path.join(info.projectPath, 'build', 'app', 'outputs', 'apk'),
            ]
            : [
                path.join(gradleRoot, appModule, 'build', 'outputs', options.buildAppBundle ? 'bundle' : 'apk', variant),
                path.join(gradleRoot, appModule, 'build', 'outputs', options.buildAppBundle ? 'bundle' : 'apk'),
            ];
        const builtArtifact = this.findBuiltArtifact(searchDirs, `.${extension}`);
        if (!builtArtifact || !fs.existsSync(builtArtifact)) {
            return {
                success: false,
                outputPath: options.outputPath || '',
                logPath,
                durationSeconds,
                projectType: info.projectType,
                errorOutput: `Build command exited 0, but no .${extension} artifact was found under ${searchDirs[0]}.`,
            };
        }
        let finalOutputPath = builtArtifact;
        if (options.outputPath && options.outputPath.trim()) {
            finalOutputPath = resolveBuildOutputPath(options.outputPath, path.dirname(builtArtifact), info.productName, extension);
            if (path.resolve(finalOutputPath).toLowerCase() !== path.resolve(builtArtifact).toLowerCase()) {
                const destDir = path.dirname(finalOutputPath);
                if (!fs.existsSync(destDir)) {
                    fs.mkdirSync(destDir, { recursive: true });
                }
                fs.copyFileSync(builtArtifact, finalOutputPath);
            }
        }
        if (extension === 'apk' &&
            path.basename(builtArtifact).toLowerCase().includes('-unsigned')) {
            return {
                success: false,
                outputPath: finalOutputPath,
                logPath,
                durationSeconds,
                projectType: info.projectType,
                errorOutput: `Built an unsigned release APK (${builtArtifact}). Configure keystore.properties for release signing or build a Debug APK instead.`,
            };
        }
        return {
            success: true,
            outputPath: finalOutputPath,
            logPath,
            durationSeconds,
            projectType: info.projectType,
        };
    }
    runBuildCommand(command, args, cwd, env) {
        return new Promise((resolve) => {
            const proc = spawn(command, args, {
                cwd,
                env,
                windowsHide: true,
            });
            let combinedLog = '';
            proc.stdout?.on('data', (chunk) => {
                combinedLog += chunk.toString('utf8');
            });
            proc.stderr?.on('data', (chunk) => {
                combinedLog += chunk.toString('utf8');
            });
            proc.on('error', (err) => {
                combinedLog += `\nProcess error: ${err.message}\n`;
                resolve({ exitCode: 1, combinedLog });
            });
            proc.on('close', (code) => {
                resolve({ exitCode: code ?? 1, combinedLog });
            });
        });
    }
    invalidProjectInfo(absPath) {
        return {
            projectPath: absPath,
            projectType: 'unknown',
            isValidProject: false,
            isValidUnityProject: false,
            buildSystemLabel: 'Unknown',
            unityVersion: 'Unknown',
            productName: path.basename(absPath) || 'Unknown',
            isEditorOpen: false,
            hasDeployerPackage: false,
            buildTarget: 'Android',
            scenesInBuild: [],
        };
    }
}
