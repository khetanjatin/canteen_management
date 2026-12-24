const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Hardens Android manifest settings for Play Console security compliance:
 * - Disables ADB/cloud auto-backup of app data (tokens & cached operational records)
 */
function withAndroidSecurity(config) {
  return withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (app) {
      app.$['android:allowBackup'] = 'false';
    }
    return mod;
  });
}

module.exports = withAndroidSecurity;
