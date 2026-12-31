// Metro configuration for the RO-Wise mobile app.
//
// `@ro-wise/shared` is a file dependency that lives outside this project folder.
// Metro only watches the project root by default, so the shared package is added
// to watchFolders and its dependencies resolve from this app's node_modules.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const sharedRoot = path.resolve(projectRoot, '../packages/shared');
const config = getDefaultConfig(projectRoot);

config.watchFolders = [sharedRoot];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')];

module.exports = config;
