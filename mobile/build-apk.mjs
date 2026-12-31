import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Builds the Android app that `npm run dev` installs on the phone. `npm run dev` calls
 * this by itself when the mobile code changed; run it directly to force a build.
 */
const root = import.meta.dirname;
const project = dirname(root);
const android = join(root, 'android');
const windows = process.platform === 'win32';
const stamp = join(project, '.tmp', 'phone-app.sha256');
const logFile = join(project, '.tmp', 'phone-build.log');

export const apk = join(android, 'app/build/outputs/apk/release/app-release.apk');

/** The Android SDK: the environment first, then where Android Studio puts it. */
export const sdk = [
  process.env.ANDROID_HOME,
  process.env.ANDROID_SDK_ROOT,
  process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android', 'Sdk'),
].find(path => path && existsSync(join(path, 'platform-tools')));

/** Everything that ends up inside the app. Content, not dates: a git checkout touches dates. */
function sourceHash() {
  const hash = createHash('sha256');
  const add = path => hash.update(path.slice(project.length)).update(readFileSync(path));
  for (const folder of ['mobile/src', 'mobile/assets', 'mobile/plugins', 'packages/shared/src']) {
    const path = join(project, folder);
    if (!existsSync(path)) continue;
    readdirSync(path, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => join(entry.parentPath, entry.name))
      .sort()
      .forEach(add);
  }
  for (const file of ['app.json', 'package-lock.json', 'babel.config.js', 'metro.config.js']) add(join(root, file));
  return hash.digest('hex');
}

export function apkIsCurrent() {
  return existsSync(apk) && existsSync(stamp) && readFileSync(stamp, 'utf8') === sourceHash();
}

function findJava() {
  if (process.env.JAVA_HOME && existsSync(process.env.JAVA_HOME)) return {};
  if (!spawnSync('java', ['-version'], { stdio: 'ignore' }).error) return {};
  const bundled = [process.env.ProgramFiles, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')]
    .filter(Boolean).map(base => join(base, 'Android', 'Android Studio', 'jbr')).find(path => existsSync(path));
  if (!bundled) throw new Error('Java was not found. Install Android Studio, or set JAVA_HOME to a JDK 17 or newer.');
  return { JAVA_HOME: bundled };
}

export async function buildApk() {
  if (!sdk) throw new Error('The Android SDK was not found. Install Android Studio, or set ANDROID_HOME.');
  const env = {
    ...process.env,
    ...findJava(),
    ANDROID_HOME: sdk,
    NODE_ENV: 'production',
    EXPO_PUBLIC_API_URL: 'http://127.0.0.1:4000/api/v1',
  };
  // Taken before the build, so an edit made while it runs still triggers the next one.
  const source = sourceHash();
  mkdirSync(dirname(logFile), { recursive: true });
  const log = createWriteStream(logFile);
  let tail = '';

  const run = (command, args, cwd) => new Promise((resolve, reject) => {
    // .cmd and .bat files need a shell on Windows; every argument is a fixed string.
    const child = windows
      ? spawn([command, ...args].join(' '), { cwd, env, shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
      : spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', chunk => {
        log.write(chunk);
        tail = (tail + chunk).slice(-3000);
      });
    }
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(
      tail.trim().split(/\r?\n/).slice(-15).join('\n') + '\nThe phone app did not build. Full log: .tmp/phone-build.log')));
  });

  const started = Date.now();
  const progress = setInterval(() => {
    console.log(`Still building the phone app (${Math.round((Date.now() - started) / 60_000)} min)...`);
  }, 60_000);
  try {
    if (!existsSync(join(root, 'node_modules'))) await run('npm', ['ci'], root);
    if (!existsSync(android)) await run('npx', ['expo', 'prebuild', '--platform', 'android', '--no-install'], root);
    await run(windows ? '.\\gradlew.bat' : './gradlew',
      [':app:assembleRelease', '-PreactNativeArchitectures=arm64-v8a', '--max-workers=2', '--console=plain'], android);
    writeFileSync(stamp, source);
  } finally {
    clearInterval(progress);
    log.end();
  }
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  try {
    console.log('Building the phone app. The first build takes about 5 minutes.');
    await buildApk();
    console.log('Phone app built. Run npm run dev to install it.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
