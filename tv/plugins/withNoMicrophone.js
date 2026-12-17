const { withAndroidManifest } = require('@expo/config-plugins');

// expo-audio's own manifest asks for RECORD_AUDIO, which makes Play treat the microphone as required and refuse
// the TV release ("Unsupported hardware uses"). The TV app records nothing: the permission is blocked in app.json,
// and the microphone is declared optional here as well.
module.exports = config => withAndroidManifest(config, c => {
  const manifest = c.modResults.manifest;
  const features = (manifest['uses-feature'] ??= []);
  const name = 'android.hardware.microphone';
  const existing = features.find(feature => feature.$['android:name'] === name);
  if (existing) existing.$['android:required'] = 'false';
  else features.push({ $: { 'android:name': name, 'android:required': 'false' } });
  return c;
});
