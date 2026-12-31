import concurrently from 'concurrently';
import { execFile } from 'node:child_process';

const webUrl = 'http://localhost:5173/';
async function running(url, matches) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return response.ok && await matches(response);
  } catch {
    return false;
  }
}

const [apiReady, webReady] = await Promise.all([
  running('http://127.0.0.1:4000/api/v1/health', async r => (await r.json()).data?.service === 'RO-Wise'),
  running(webUrl, async r => (await r.text()).includes('<title>RO-Wise</title>')),
]);

const commands = [];
if (apiReady) console.log('[api] Using the running local API on port 4000.');
else commands.push({ name: 'api', command: 'npm run dev:api', prefixColor: 'cyan' });

if (webReady) {
  console.log('[web] Using ' + webUrl);
  const program = { win32: 'rundll32.exe', darwin: 'open' }[process.platform] ?? 'xdg-open';
  const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', webUrl] : [webUrl];
  execFile(program, args, error => { if (error) console.warn('[web] Open ' + webUrl); });
} else {
  commands.push({ name: 'web', command: 'npm run dev --workspace @ro-wise/frontend -- --open', prefixColor: 'magenta' });
}
commands.push({ name: 'android', command: 'node mobile/launch-android.mjs --watch', prefixColor: 'green' });

try {
  await concurrently(commands).result;
} catch {
  process.exitCode = 1;
}
