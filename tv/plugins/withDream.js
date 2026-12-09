const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

// Registers KuranDreamService as an Android TV screen saver ("Daydream"): the Kotlin source lives in
// plugins/dream and is copied into the generated android project together with the Arabic font it draws with.
module.exports = config => {
  config = withDangerousMod(config, ['android', c => {
    const pkg = c.android.package;
    const root = c.modRequest.platformProjectRoot;
    const javaDir = path.join(root, 'app/src/main/java', ...pkg.split('.'));
    fs.mkdirSync(javaDir, { recursive: true });
    const source = fs.readFileSync(path.join(__dirname, 'dream/KuranDreamService.kt.tpl'), 'utf8').replace('__PACKAGE__', pkg);
    fs.writeFileSync(path.join(javaDir, 'KuranDreamService.kt'), source);

    const fontDir = path.join(root, 'app/src/main/assets/fonts');
    fs.mkdirSync(fontDir, { recursive: true });
    fs.copyFileSync(
      path.join(c.modRequest.projectRoot, 'node_modules/@expo-google-fonts/amiri/400Regular/Amiri_400Regular.ttf'),
      path.join(fontDir, 'Amiri_400Regular.ttf'),
    );
    return c;
  }]);

  return withAndroidManifest(config, c => {
    const app = c.modResults.manifest.application[0];
    app.service = (app.service ?? []).filter(s => s.$['android:name'] !== '.KuranDreamService');
    app.service.push({
      $: {
        'android:name': '.KuranDreamService',
        'android:exported': 'true',
        'android:label': 'Kuran360',
        'android:permission': 'android.permission.BIND_DREAM_SERVICE',
      },
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.service.dreams.DreamService' } }], category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }] }],
    });
    return c;
  });
};
