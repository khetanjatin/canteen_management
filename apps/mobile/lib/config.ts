import Constants from 'expo-constants';
import { MobileConfigError, resolveMobileConfig, type MobileRuntimeConfig } from './env';

export { MobileConfigError, resolveMobileConfig, type MobileRuntimeConfig };

export function getMobileConfig(): MobileRuntimeConfig {
  const devFlag = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';
  return resolveMobileConfig({
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    appVersion: Constants.expoConfig?.version ?? '5.0.3',
    appEnv:
      process.env.EXPO_PUBLIC_APP_ENV ??
      (typeof Constants.expoConfig?.extra?.appEnv === 'string'
        ? Constants.expoConfig.extra.appEnv
        : undefined),
    isDev: devFlag,
  });
}
