import type { ConfigContext, ExpoConfig } from 'expo/config';

const appEnv = process.env.EXPO_PUBLIC_APP_ENV ?? process.env.EAS_BUILD_PROFILE ?? 'development';
const isProductionProfile = appEnv === 'production' || appEnv === 'preview';

export default ({ config }: ConfigContext): ExpoConfig => {
  const existingPlugins = config.plugins ?? ['expo-router', 'expo-secure-store'];

  return {
    ...config,
    name: config.name ?? 'GLA Canteen v2',
    slug: config.slug ?? 'canteen-app-2',
    version: config.version ?? '5.0.3',
    android: {
      ...config.android,
      ...(isProductionProfile
        ? {
            blockedPermissions: Array.from(
              new Set([
                ...(config.android?.blockedPermissions ?? []),
                'android.permission.SYSTEM_ALERT_WINDOW',
              ]),
            ),
          }
        : {}),
    },
    ios: {
      ...config.ios,
      infoPlist: {
        ...(config.ios?.infoPlist ?? {}),
        ...(isProductionProfile
          ? { NSAppTransportSecurity: { NSAllowsArbitraryLoads: false } }
          : {}),
      },
    },
    plugins: [
      ...existingPlugins,
      './plugins/with-android-security.cjs',
      ['./plugins/with-no-cleartext-traffic.cjs', { enforceNoCleartext: isProductionProfile }],
    ],
    extra: {
      ...(config.extra ?? {}),
      appEnv,
    },
  };
};
