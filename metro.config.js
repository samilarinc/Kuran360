const { createHash } = require('crypto');
const { readFileSync } = require('fs');
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { mergeConfig } = require('@react-native/metro-config');
const exclusionList = require('metro-config/src/defaults/exclusionList');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

config.resolver = {
  ...config.resolver,
  assetExts: [
    ...(config.resolver?.assetExts || []),
    'json',
    'wasm',
  ],
  extraNodeModules: {
    ...config.resolver?.extraNodeModules,
    react: path.resolve(__dirname, 'node_modules/react'),
    'react-native': path.resolve(__dirname, 'node_modules/react-native'),
    'react-native-svg': path.resolve(__dirname, 'node_modules/react-native-svg'),
    'lucide-react-native': path.resolve(__dirname, 'node_modules/lucide-react-native'),
  },
  // Pictures of the cards: loaded with the first one made, see the file itself
  resolveRequest: (context, moduleName, platform) => (
    platform === 'web' && moduleName === 'html2canvas' && context.originModulePath.includes('/react-native-view-shot/')
      ? { type: 'sourceFile', filePath: path.resolve(__dirname, 'src/utils/html2canvasLazy.ts') }
      : context.resolveRequest(context, moduleName, platform)
  ),
  blockList: exclusionList([
    /msarinc-common\/.*node_modules\/react\/.*/,
    /msarinc-common\/.*node_modules\/react-native\/.*/,
    /msarinc-common\/.*node_modules\/react-is\/.*/,
    /msarinc-common\/.*node_modules\/react-devtools-core\/.*/,
    /msarinc-common\/.*node_modules\/react-dom\/.*/,
    // A second copy registers the native SVG views twice and crashes on Android
    /msarinc-common\/.*node_modules\/react-native-svg\/.*/,
    // Two copies of the same icons
    /msarinc-common\/.*node_modules\/lucide-react-native\/.*/,
  ]),
};

// Metro's cache doesn't notice a change in these, and would go on using files they compiled before
const compilerFiles = ['babel.config.js', 'scripts/babel/lucide_icons.js', 'node_modules/lucide-react-native/package.json'];
const cacheVersion = createHash('md5').update(compilerFiles.map(file => readFileSync(path.join(__dirname, file), 'utf8')).join('\n')).digest('hex');

module.exports = mergeConfig(config, {
  cacheVersion,
  transformer: {
    getTransformOptions: async () => ({
      transform: {
        experimentalImportSupport: false,
        inlineRequires: true,
      },
    }),
  },
});
