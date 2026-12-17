const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

// The TV app lives in tv/ with its own node_modules (react-native-tvos) and reads the phone app's
// shared code (../src: locales, data, services) without touching the phone app's dependencies.
const projectRoot = __dirname;
const sharedRoot = path.resolve(projectRoot, '..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [path.join(sharedRoot, 'src'), path.join(sharedRoot, 'msarinc-common')];
config.resolver = {
  ...config.resolver,
  nodeModulesPaths: [path.join(projectRoot, 'node_modules')],
  // Shared files (../src, msarinc-common) would otherwise walk up into the phone app's node_modules;
  // resolve their imports as if they were written inside tv/ so the TV app only sees its own packages
  resolveRequest: (context, moduleName, platform) => {
    // The phone's native prayer-notification module does not exist on TV
    if (/(^|\/)modules\/prayer-notification$/.test(moduleName)) {
      return { type: 'sourceFile', filePath: path.join(projectRoot, 'src/stubs/prayerNotification.ts') };
    }
    // No OTA on TV: the shared view-as restart falls back to DevSettings.reload()
    if (moduleName === 'expo-updates') {
      return { type: 'sourceFile', filePath: path.join(projectRoot, 'src/stubs/expoUpdates.ts') };
    }
    // The phone app's '@/' alias points at ../src
    if (moduleName.startsWith('@/')) {
      moduleName = path.join(sharedRoot, 'src', moduleName.slice(2));
    }
    const from = context.originModulePath;
    const isShared = from.startsWith(path.join(sharedRoot, 'src') + path.sep) ||
      from.startsWith(path.join(sharedRoot, 'msarinc-common') + path.sep);
    const bare = !moduleName.startsWith('.') && !path.isAbsolute(moduleName);
    const ctx = isShared && bare
      ? { ...context, originModulePath: path.join(projectRoot, 'index.js') }
      : context;
    return require('metro-resolver').resolve({ ...ctx, resolveRequest: undefined }, moduleName, platform);
  },
  assetExts: [...(config.resolver?.assetExts || []), 'json', 'db'],
};

module.exports = config;
