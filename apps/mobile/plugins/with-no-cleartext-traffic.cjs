const { withAndroidManifest, withInfoPlist } = require('expo/config-plugins');

/**
 * Enforces HTTPS-only network security in production mobile builds:
 * - Android: android:usesCleartextTraffic="false" on <application>
 * - iOS: NSAppTransportSecurity.NSAllowsArbitraryLoads = false
 */
function withNoCleartextTraffic(config, options = {}) {
  const enforceNoCleartext = Boolean(options.enforceNoCleartext ?? true);
  if (!enforceNoCleartext) {
    return config;
  }

  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (app) {
      app.$['android:usesCleartextTraffic'] = 'false';
    }
    return mod;
  });

  config = withInfoPlist(config, (mod) => {
    mod.modResults.NSAppTransportSecurity = {
      ...(mod.modResults.NSAppTransportSecurity ?? {}),
      NSAllowsArbitraryLoads: false,
    };
    return mod;
  });

  return config;
}

module.exports = withNoCleartextTraffic;
