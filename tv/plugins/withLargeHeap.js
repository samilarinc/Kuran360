const { withAndroidManifest } = require('@expo/config-plugins');

// The verse data (an 88 MB JSON) is parsed in memory by the shared loader; TVs allow a 192 MB heap by default
module.exports = config => withAndroidManifest(config, c => {
  c.modResults.manifest.application[0].$['android:largeHeap'] = 'true';
  return c;
});
