#!/usr/bin/env node
/**
 * Headless UI smoke test.
 *
 * Drives a real browser over the Chrome DevTools Protocol: logs in through the actual
 * form, visits each screen, captures a screenshot and *collects console errors and
 * uncaught exceptions*. A UI can pass every component test and still throw in the
 * browser — missing keys, failed requests, undefined reads during render — and those
 * only surface at runtime.
 *
 * Usage:
 *   1. launch Edge/Chrome with --remote-debugging-port=9222
 *   2. node scripts/ui-check.mjs [baseUrl]
 *
 * Exit code 1 when any page logged an error.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const BASE = process.argv[2] ?? 'http://localhost:5173';
const OUT = join(process.cwd(), '.tmp', 'ui');
const CDP = 'http://127.0.0.1:9222';

const EMAIL = process.env.UI_EMAIL ?? 'manager@ro-wise.local';
const PASSWORD = process.env.UI_PASSWORD ?? 'RoWise@2026';

const PAGES = [
  // `settle` covers client-side animation: Recharts draws its lines over ~1.5s, so a
  // screenshot taken too early shows a half-drawn chart that looks like a bug.
  { name: 'dashboard', path: '/', auth: true, settle: 2600 },
  { name: 'plants', path: '/plants', auth: true },
  { name: 'readings', path: '/readings', auth: true },
  { name: 'converter', path: '/converter', auth: true },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ── minimal CDP client ───────────────────────────────────────────────────── */

class Cdp {
  #socket;
  #nextId = 1;
  #pending = new Map();
  events = [];

  constructor(socket) {
    this.#socket = socket;
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);

      if (message.id && this.#pending.has(message.id)) {
        const { resolve, reject } = this.#pending.get(message.id);
        this.#pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
        return;
      }

      this.events.push(message);
    });
  }

  close() {
    this.#socket.close();
  }

  send(method, params = {}) {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      this.#socket.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.#pending.delete(id)) reject(new Error(`${method} timed out`));
      }, 30_000);
    });
  }

  /**
   * Failure the app is expected to produce.
   *
   * The SPA probes `/auth/refresh` once at boot; an anonymous visitor correctly gets
   * 401. Treating that as a bug would make every signed-out screenshot look broken.
   */
  static #expected(status, url) {
    return (status === 401 && url.endsWith('/auth/refresh')) || url.includes('favicon');
  }

  /** Console errors, HTTP failures and uncaught exceptions since the last drain. */
  drainErrors() {
    const errors = [];
    for (const event of this.events) {
      if (event.method === 'Runtime.exceptionThrown') {
        const details = event.params.exceptionDetails;
        errors.push(details.exception?.description ?? details.text ?? 'uncaught exception');
      }
      if (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error') {
        const text = event.params.args
          .map((arg) => arg.value ?? arg.description ?? arg.type)
          .join(' ');
        // Resource failures are reported with their URL by Network.responseReceived
        // below; the console message alone does not say which request failed.
        if (!text.startsWith('Failed to load resource')) errors.push(text);
      }
      if (event.method === 'Log.entryAdded' && event.params.entry.level === 'error') {
        if (!event.params.entry.text.startsWith('Failed to load resource')) {
          errors.push(event.params.entry.text);
        }
      }
      if (event.method === 'Network.responseReceived') {
        const { status, url } = event.params.response;
        if (status >= 400 && !Cdp.#expected(status, url)) {
          errors.push(`HTTP ${status} ${url}`);
        }
      }
    }
    this.events = [];
    return errors;
  }
}

async function connect() {
  const response = await fetch(`${CDP}/json/list`);
  const targets = await response.json();
  const page = targets.find((target) => target.type === 'page');
  if (!page) throw new Error('no page target — is the browser running with --remote-debugging-port=9222?');

  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('websocket failed')), { once: true });
  });

  return new Cdp(socket);
}

/** Evaluates an expression in the page and returns its value. */
async function evaluate(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? 'evaluation failed');
  }
  return result.result.value;
}

async function navigate(cdp, path) {
  await cdp.send('Page.navigate', { url: `${BASE}${path}` });
  // Wait for React to mount something real rather than sleeping a fixed time: a fixed
  // sleep is either too short (screenshots of a blank page) or needlessly slow.
  await waitFor(cdp, 'document.querySelector("#root")?.children.length > 0', 10_000).catch(() => {});
  await sleep(600); // let the first queries settle
}

/** Polls an expression until it is truthy or the timeout expires. */
async function waitFor(cdp, expression, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await evaluate(cdp, expression).catch(() => false);
    if (value) return value;
    await sleep(150);
  }
  throw new Error(`timed out waiting for: ${expression}`);
}

async function screenshot(cdp, name) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const file = join(OUT, `${name}.png`);
  await writeFile(file, Buffer.from(data, 'base64'));
  return file;
}

/**
 * Fills the login form the way a browser would.
 *
 * React controlled/uncontrolled inputs ignore a plain `.value` assignment, so the
 * native setter is invoked and an `input` event dispatched — otherwise React's
 * synthetic event never fires and the form stays empty.
 */
async function signIn(cdp) {
  await navigate(cdp, '/login');
  // The form must exist before it is filled; a fixed delay raced the render.
  await waitFor(cdp, 'Boolean(document.querySelector("input#email"))', 10_000);

  async function fill(id, value) {
    await evaluate(cdp, `(() => {
      const input = document.getElementById(${JSON.stringify(id)});
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
  }
  const submit = () => evaluate(cdp, "document.querySelector('button[type=submit]').click()");
  await fill('email', EMAIL);
  await fill('password', PASSWORD);
  await submit();
  const firstBox = 'input[autocomplete="one-time-code"]';
  await waitFor(cdp, `Boolean(document.querySelector('${firstBox}'))`);
  if (!/^[a-z0-9_-]+@ro-wise\.local$/i.test(EMAIL)) throw new Error('UI smoke requires a local demo mailbox');
  const mail = await readFile(join(homedir(), '.ro-wise-demo-mail', EMAIL.toLowerCase() + '.txt'), 'utf8');
  const code = mail.match(/sign-in verification code is: (\d{6})/)?.[1];
  if (!code) throw new Error('Sign-in code missing from demo mailbox');
  // The whole code in the first box is what phone autofill does; the form submits itself.
  await evaluate(cdp, `(() => {
    const input = document.querySelector('${firstBox}');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(code)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await waitFor(cdp, "location.pathname !== '/login'");
  return evaluate(cdp, 'location.pathname');
}

/* ── main ─────────────────────────────────────────────────────────────────── */

async function main() {
  await mkdir(OUT, { recursive: true });

  const cdp = await connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');

  // The debugging profile keeps its cookies between runs, so a previous successful
  // login would make /login redirect straight to the dashboard and the form would
  // never appear. Start from a clean session every time.
  await cdp.send('Network.clearBrowserCookies');

  // A headless window launched with --window-size does not always propagate to the
  // page viewport; the sidebar is hidden below `lg`, so without this the capture is a
  // misleading mobile-width render.
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  const report = [];
  let failures = 0;

  // Unauthenticated landing page first.
  await navigate(cdp, '/login');
  await screenshot(cdp, 'login');
  report.push({ page: 'login', errors: cdp.drainErrors() });

  const afterLogin = await signIn(cdp);
  report.push({ page: 'login-submit', errors: cdp.drainErrors() });
  console.log(`  sign-in landed on: ${afterLogin}`);

  if (!afterLogin || afterLogin === '/login') {
    console.error('  LOGIN FAILED — cannot check the authenticated screens');
    failures += 1;
  } else {
    for (const page of PAGES) {
      await navigate(cdp, page.path);
      if (page.settle) await sleep(page.settle);
      const landed = await evaluate(cdp, 'location.pathname');
      const file = await screenshot(cdp, page.name);

      const errors = cdp.drainErrors();
      // A protected route that bounces to /login means the session was lost — the
      // screenshot would silently be the login page, which is worse than an error.
      if (landed === '/login') errors.push(`redirected to /login instead of rendering ${page.path}`);

      report.push({ page: page.name, errors, file });
      console.log(`  ${page.name.padEnd(11)} ${errors.length === 0 ? 'clean' : `${errors.length} error(s)`}  ${landed}`);
    }
  }

  const all = report.flatMap((entry) => entry.errors.map((error) => ({ page: entry.page, error })));
  failures += all.length;

  console.log(`\n  ${all.length} console error(s) across ${report.length} page loads`);
  for (const item of all) {
    console.error(`  [${item.page}] ${item.error.split('\n')[0].slice(0, 220)}`);
  }

  cdp.close();
  process.exitCode = failures > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error(`[ui-check] FAILED: ${error.message}`);
  // The CDP websocket keeps the event loop alive after a failure, so a bare
  // exitCode would leave the command hanging instead of reporting the error.
  process.exit(1);
});
