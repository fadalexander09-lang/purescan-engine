const { resolve } = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Only watch the linked JS packages and shared views. Resolve native peers locally.
config.watchFolders = ['../../packages/core', '../../packages/i18n', '../shared']
  .map(folder => resolve(__dirname, folder));
config.resolver.nodeModulesPaths = [resolve(__dirname, 'node_modules')];
module.exports = config;
