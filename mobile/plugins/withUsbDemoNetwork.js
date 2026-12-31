const { withDangerousMod } = require('expo/config-plugins');
const { mkdir, writeFile } = require('node:fs/promises');
const { join } = require('node:path');

// Allow the release demo to reach the PC through adb reverse over loopback.
module.exports = config => withDangerousMod(config, ['android', async project => {
  const release = join(project.modRequest.platformProjectRoot, 'app', 'src', 'release');
  const xml = join(release, 'res', 'xml');
  await mkdir(xml, { recursive: true });
  await writeFile(join(release, 'AndroidManifest.xml'),
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:networkSecurityConfig="@xml/usb_demo_network" /></manifest>\n');
  await writeFile(join(xml, 'usb_demo_network.xml'),
    '<network-security-config><base-config cleartextTrafficPermitted="false"/><domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="false">127.0.0.1</domain></domain-config></network-security-config>\n');
  return project;
}]);
