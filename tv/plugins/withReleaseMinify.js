const { withGradleProperties } = require('@expo/config-plugins');

// R8 for release builds, as in the phone app's app.config.js: Play limits apps whose code isn't shrunk and obfuscated
const PROPERTIES = {
  'android.enableMinifyInReleaseBuilds': 'true',
  'android.enableShrinkResourcesInReleaseBuilds': 'true',
};

module.exports = config => withGradleProperties(config, c => {
  c.modResults = c.modResults.filter(item => !(item.type === 'property' && item.key in PROPERTIES));
  for (const [key, value] of Object.entries(PROPERTIES)) c.modResults.push({ type: 'property', key, value });
  return c;
});
