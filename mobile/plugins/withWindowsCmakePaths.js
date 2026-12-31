const { withAppBuildGradle } = require('expo/config-plugins');

// The SDK's Ninja cannot open generated gesture-handler object paths past MAX_PATH.
module.exports = (config) => withAppBuildGradle(config, (project) => {
  const gradle = project.modResults.contents;
  const limit = '-DCMAKE_OBJECT_PATH_MAX=250';
  const staging = 'externalNativeBuild.cmake.buildStagingDirectory file("../../../.tmp/cxx")';
  if (gradle.includes(staging)) return project;
  const defaultConfig = /\bdefaultConfig\s*\{/;
  if (!defaultConfig.test(gradle)) throw new Error('Android defaultConfig is missing');
  project.modResults.contents = gradle.replace(/\s*if \(System\.getProperty\("os\.name"\)\.startsWith\("Windows"\)\) \{\s*externalNativeBuild\.cmake\.arguments "-DCMAKE_OBJECT_PATH_MAX=240"\s*\}/, '').replace(defaultConfig, (header) => `if (System.getProperty("os.name").startsWith("Windows")) {
        ${staging}
    }
    ${header}
        if (System.getProperty("os.name").startsWith("Windows")) {
            externalNativeBuild.cmake.arguments "${limit}"
        }`);
  return project;
});
