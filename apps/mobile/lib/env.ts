export interface MobileRuntimeConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  appVersion: string;
  appEnv: string;
  isProductionBuild: boolean;
}

export interface ResolveMobileConfigOptions {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  appVersion?: string;
  appEnv?: string;
  isDev?: boolean;
}

export class MobileConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MobileConfigError';
  }
}

export function resolveMobileConfig(options: ResolveMobileConfigOptions): MobileRuntimeConfig {
  const supabaseUrl = (options.supabaseUrl ?? '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (options.supabaseAnonKey ?? '').trim();
  const appVersion = (options.appVersion ?? '5.0.3').trim() || '5.0.3';
  const appEnv = (options.appEnv ?? (options.isDev ? 'development' : 'production')).trim();
  const isDev = Boolean(options.isDev);
  const isProductionBuild = !isDev || appEnv === 'production';

  if (!supabaseUrl) {
    throw new MobileConfigError(
      'Missing EXPO_PUBLIC_SUPABASE_URL. Configure your environment before running the mobile app.',
    );
  }
  if (!supabaseAnonKey) {
    throw new MobileConfigError(
      'Missing EXPO_PUBLIC_SUPABASE_ANON_KEY. Configure your environment before running the mobile app.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(supabaseUrl);
  } catch {
    throw new MobileConfigError(`Invalid EXPO_PUBLIC_SUPABASE_URL: "${supabaseUrl}"`);
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new MobileConfigError(
      `Unsupported protocol "${parsed.protocol}" for EXPO_PUBLIC_SUPABASE_URL`,
    );
  }

  if (isProductionBuild && parsed.protocol !== 'https:') {
    throw new MobileConfigError(
      'Cleartext HTTP URLs are disallowed in production mobile builds. EXPO_PUBLIC_SUPABASE_URL must use https://.',
    );
  }

  return {
    supabaseUrl,
    supabaseAnonKey,
    appVersion,
    appEnv,
    isProductionBuild,
  };
}
