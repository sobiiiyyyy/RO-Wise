const { copyFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

/**
 * Shows the logo on the opening screen. The Android template ships a placeholder there; one
 * xxxhdpi picture replaces all five, and Android scales it down for other screens.
 */
module.exports = (config) =>
  withDangerousMod(config, [
    'android',
    (mod) => {
      const res = join(mod.modRequest.platformProjectRoot, 'app/src/main/res');
      for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi']) {
        rmSync(join(res, `drawable-${density}`, 'splashscreen_logo.png'), { force: true });
      }
      copyFileSync(
        join(mod.modRequest.projectRoot, 'assets/splash-icon.png'),
        join(res, 'drawable-xxxhdpi/splashscreen_logo.png')
      );
      return mod;
    },
  ]);
