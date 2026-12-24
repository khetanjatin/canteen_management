export interface MobileRuntimeConfig {
  apiUrl: string;
  appVersion: string;
  appEnv: string;
  isProductionBuild: boolean;
}

export interface ResolveMobileConfigOptions {
  apiUrl?: string;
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
  const apiUrl = (options.apiUrl ?? '').trim().replace(/\/+$/, '');
  const appVersion = (options.appVersion ?? '5.0.3').trim() || '5.0.3';
  const appEnv = (options.appEnv ?? (options.isDev ? 'development' : 'production')).trim();
  const isDev = Boolean(options.isDev);
  const isProductionBuild = !isDev || appEnv === 'production';

  if (!apiUrl) {
    throw new MobileConfigError(
      'Missing EXPO_PUBLIC_API_URL. Configure your environment before running the mobile app.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(apiUrl);
  } catch {
    throw new MobileConfigError(`Invalid EXPO_PUBLIC_API_URL: "${apiUrl}"`);
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new MobileConfigError(
      `Unsupported protocol "${parsed.protocol}" for EXPO_PUBLIC_API_URL`,
    );
  }

  if (isProductionBuild && parsed.protocol !== 'https:') {
    throw new MobileConfigError(
      'Cleartext HTTP URLs are disallowed in production mobile builds. EXPO_PUBLIC_API_URL must use https://.',
    );
  }

  return {
    apiUrl,
    appVersion,
    appEnv,
    isProductionBuild,
  };
}
