// https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// The app reads the design kit in place from ../_source (see DESIGN.md) instead of a copy in mobile/.
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../_source')];
// Kit files outside mobile/ (asset modules import react-native/asset-registry) resolve packages here.
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
if (!config.resolver.assetExts.includes('db')) config.resolver.assetExts.push('db');

module.exports = config;
