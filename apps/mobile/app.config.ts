import type { ConfigContext, ExpoConfig } from 'expo/config';

const appEnv = process.env.EXPO_PUBLIC_APP_ENV ?? process.env.EAS_BUILD_PROFILE ?? 'development';
const isProductionProfile = appEnv === 'production' || appEnv === 'preview';

export default ({ config }: ConfigContext): ExpoConfig => {
  const existingPlugins = config.plugins ?? ['expo-router', 'expo-secure-store'];

  return {
    ...config,
    name: config.name ?? 'GLA Canteen',
    slug: config.slug ?? 'gla-canteen',
    version: config.version ?? '5.0.3',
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
      ['./plugins/with-no-cleartext-traffic.cjs', { enforceNoCleartext: isProductionProfile }],
    ],
    extra: {
      ...(config.extra ?? {}),
      appEnv,
    },
  };
};
