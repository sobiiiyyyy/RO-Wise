import { execFile } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { apk, apkIsCurrent, buildApk, sdk } from './build-apk.mjs';

/**
 * Puts RO-Wise on the phone connected by USB: rebuilds the app when its code changed,
 * installs it, points its port 4000 at this PC and opens it.
 *
 *   --watch   keep waiting for a phone, and set it up again after a reconnect (npm run dev)
 */
const APP = 'com.rowise.mobile';
const watch = process.argv.includes('--watch');
const execute = promisify(execFile);
const adbName = process.platform === 'win32' ? 'adb.exe' : 'adb';
const adb = sdk ? join(sdk, 'platform-tools', adbName) : adbName;
const adbRun = async (...args) => (await execute(adb, args, { encoding: 'utf8', timeout: 180_000 })).stdout.trim();

/** Phone serial -> the build it already has, so replugging the cable does not reinstall. */
const installed = new Map();
let buildFailed = false;

async function findPhone() {
  const phones = [...(await adbRun('devices')).matchAll(/^(\S+)[ \t]+(device|unauthorized|offline)\s*$/gm)]
    .map(([, serial, state]) => ({ serial, state }));
  const ready = phones.filter(phone => phone.state === 'device');
  if (ready.length === 1) return { serial: ready[0].serial };
  if (ready.length > 1) return { problem: 'More than one Android device is connected. Leave only your phone plugged in.' };
  if (phones.some(phone => phone.state === 'unauthorized')) {
    return { problem: 'Unlock the phone and tap Allow on the USB debugging prompt.' };
  }
  return { problem: 'Waiting for a phone. Connect it by USB with USB debugging turned on.' };
}

async function waitForApi() {
  const deadline = Date.now() + 60_000;
  let warned = false;
  while (true) {
    try {
      const response = await fetch('http://127.0.0.1:4000/api/v1/health', { signal: AbortSignal.timeout(2000) });
      if (response.ok && (await response.json()).data?.service === 'RO-Wise') return;
    } catch { /* The API may still be starting. */ }
    if (Date.now() >= deadline && !warned) {
      const message = 'The local RO-Wise API has not started on port 4000. Check the [api] messages above.';
      if (!watch) throw new Error(message);
      console.error(message);
      warned = true; // keep waiting: saving a fix restarts the API
    }
    await delay(500);
  }
}

/** Builds when needed. A failed build falls back to the last good app, and is not retried until restart. */
async function prepareApk() {
  if (buildFailed || apkIsCurrent()) return;
  console.log('The phone app changed, so a new version is being built. This can take about 5 minutes; the web app works meanwhile.');
  try {
    await buildApk();
    console.log('Phone app built.');
  } catch (error) {
    if (!existsSync(apk)) throw error;
    buildFailed = true;
    console.error(error.message + '\nOpening the previous version of the phone app instead.');
  }
}

async function install(serial) {
  const build = statSync(apk).mtimeMs;
  if (installed.get(serial) === build) return;
  console.log('Installing RO-Wise on ' + serial + '. If the phone asks, tap Install.');
  try {
    await adbRun('-s', serial, 'install', '-r', apk);
  } catch (error) {
    const reason = /INSTALL_[A-Z_]+/.exec(`${error.stdout} ${error.stderr}`)?.[0] ?? error.message;
    throw new Error(`The phone refused the app (${reason}). Unlock it, allow installing over USB in Developer options, then reconnect the cable.`, { cause: error });
  }
  installed.set(serial, build);
}

async function open(serial) {
  await waitForApi();
  await prepareApk();
  await adbRun('-s', serial, 'reverse', 'tcp:4000', 'tcp:4000');
  await install(serial);
  const started = await adbRun('-s', serial, 'shell', 'am', 'start', '-W', '-n', APP + '/.MainActivity');
  if (!/^Status: ok\s*$/m.test(started)) throw new Error(started || 'Android could not open RO-Wise.');
  console.log('RO-Wise is open on ' + serial + '. Keep the USB cable connected.');
}

async function watchPhone() {
  let current; // the phone already handled, whether that worked or not
  let lastProblem;
  while (true) {
    const { serial, problem } = await findPhone().catch(error => {
      if (error.code === 'ENOENT') throw error;
      return { problem: 'The phone connection is not responding. Trying again.' };
    });
    if (serial && serial !== current) {
      current = serial;
      lastProblem = undefined;
      try {
        await open(serial);
      } catch (error) {
        console.error(error.message);
      }
    } else if (!serial) {
      current = undefined;
      if (problem !== lastProblem) console.log(problem);
      lastProblem = problem;
    }
    await delay(2000);
  }
}

try {
  if (watch) await watchPhone();
  else {
    const { serial, problem } = await findPhone();
    if (!serial) throw new Error(problem);
    await open(serial);
  }
} catch (error) {
  // Without adb there is nothing to wait for; the web app and API carry on.
  console.error(error.code === 'ENOENT' ? 'Android tools were not found. Install Android Studio, or set ANDROID_HOME, to use the phone.' : error.message);
  process.exitCode = watch && error.code === 'ENOENT' ? 0 : 1;
}
