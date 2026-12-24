import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { MobileConfigError, resolveMobileConfig } from './env';
import {
  createUnauthorizedAwareFetch,
  emitMobileUnauthorized,
  onMobileUnauthorized,
} from './http-401';
import { createMobileQueryClient, isUnauthorizedError } from './query-client';
import { getHomeHrefForRole, resolveMobileRedirect } from './routing';
import { createChunkedSecureStoreAdapter } from './secure-store-adapter';
import { compareSemver, evaluateVersionGate } from './version-gate';

describe('mobile env & cleartext protection', () => {
  it('requires EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY with no defaults', () => {
    expect(() =>
      resolveMobileConfig({ supabaseUrl: '', supabaseAnonKey: 'key', isDev: true }),
    ).toThrow(MobileConfigError);
    expect(() =>
      resolveMobileConfig({
        supabaseUrl: 'http://127.0.0.1:54321',
        supabaseAnonKey: '',
        isDev: true,
      }),
    ).toThrow(MobileConfigError);
  });

  it('allows http in dev but rejects cleartext http in production builds', () => {
    const devCfg = resolveMobileConfig({
      supabaseUrl: 'http://127.0.0.1:54321/',
      supabaseAnonKey: 'anon-key',
      isDev: true,
    });
    expect(devCfg.supabaseUrl).toBe('http://127.0.0.1:54321');
    expect(devCfg.isProductionBuild).toBe(false);

    expect(() =>
      resolveMobileConfig({
        supabaseUrl: 'http://api.canteen.example.com',
        supabaseAnonKey: 'anon-key',
        isDev: false,
      }),
    ).toThrow(/Cleartext HTTP URLs are disallowed/);

    const prodCfg = resolveMobileConfig({
      supabaseUrl: 'https://api.canteen.example.com',
      supabaseAnonKey: 'anon-key',
      isDev: false,
    });
    expect(prodCfg.isProductionBuild).toBe(true);
  });
});

describe('mobile version gate', () => {
  it('compares semver correctly and enforces min_version while failing open on network errors', () => {
    expect(compareSemver('5.0.0', '5.0.3')).toBe(-1);
    expect(compareSemver('5.0.3', '5.0.3')).toBe(0);
    expect(compareSemver('5.1.0', '5.0.9')).toBe(1);

    const blocked = evaluateVersionGate({
      installedVersion: '4.9.9',
      minVersion: '5.0.0',
      currentVersion: '5.0.3',
    });
    expect(blocked.blocked).toBe(true);
    expect(blocked.status).toBe('update_required');

    const optional = evaluateVersionGate({
      installedVersion: '5.0.1',
      minVersion: '5.0.0',
      currentVersion: '5.0.3',
    });
    expect(optional.blocked).toBe(false);
    expect(optional.updateAvailable).toBe(true);
    expect(optional.status).toBe('update_recommended');

    const failOpen = evaluateVersionGate({
      installedVersion: '4.0.0',
      fetchFailed: true,
    });
    expect(failOpen.blocked).toBe(false);
    expect(failOpen.status).toBe('fail_open');
  });
});

describe('chunked SecureStore token adapter', () => {
  it('stores, reads, and cleans up large session payloads across chunks', async () => {
    const store = new Map<string, string>();
    const adapter = createChunkedSecureStoreAdapter({
      getItemAsync: async (k) => store.get(k) ?? null,
      setItemAsync: async (k, v) => {
        store.set(k, v);
      },
      deleteItemAsync: async (k) => {
        store.delete(k);
      },
    });

    const largeToken = 'jwt_'.repeat(1200); // 4800 bytes -> 3 chunks
    await adapter.setItem('sb:auth:token', largeToken);
    expect(await adapter.getItem('sb:auth:token')).toBe(largeToken);
    expect(store.size).toBe(4); // metadata + 3 chunks

    await adapter.removeItem('sb:auth:token');
    expect(store.size).toBe(0);
    expect(await adapter.getItem('sb:auth:token')).toBeNull();
  });
});

describe('role-based expo-router segment guards & global 401 handling', () => {
  it('routes manager vs admin/super_admin strictly to their expo-router groups', () => {
    expect(getHomeHrefForRole('manager')).toBe('/(manager)');
    expect(getHomeHrefForRole('admin')).toBe('/(admin)');
    expect(getHomeHrefForRole('super_admin')).toBe('/(admin)');

    expect(
      resolveMobileRedirect({ status: 'unauthenticated', role: null, segments: ['(manager)'] }),
    ).toBe('/(auth)/login');
    expect(
      resolveMobileRedirect({ status: 'authenticated', role: 'manager', segments: ['(admin)'] }),
    ).toBe('/(manager)');
    expect(
      resolveMobileRedirect({ status: 'authenticated', role: 'admin', segments: ['(manager)'] }),
    ).toBe('/(admin)');
    expect(
      resolveMobileRedirect({ status: 'authenticated', role: 'manager', segments: ['(manager)'] }),
    ).toBeNull();
    expect(
      resolveMobileRedirect({
        status: 'authenticated',
        role: 'manager',
        segments: ['my-attendance'],
      }),
    ).toBeNull();
    expect(
      resolveMobileRedirect({ status: 'authenticated', role: 'admin', segments: ['my-payslips'] }),
    ).toBeNull();
    expect(
      resolveMobileRedirect({ status: 'unauthenticated', role: null, segments: ['my-payslips'] }),
    ).toBe('/(auth)/login');
    expect(
      resolveMobileRedirect({
        status: 'unauthenticated',
        role: null,
        segments: ['design-preview'],
      }),
    ).toBeNull();
  });

  it('triggers global unauthorized callback on HTTP 401 except login-with-username', async () => {
    const handler = vi.fn();
    const wrapped = createUnauthorizedAwareFetch(async (input) => {
      const url = String(input);
      if (url.includes('login-with-username')) {
        return new Response('unauthorized', { status: 401 });
      }
      return new Response('jwt expired', { status: 401 });
    }, handler);

    await wrapped('https://db.example.com/functions/v1/login-with-username');
    expect(handler).not.toHaveBeenCalled();

    await wrapped('https://db.example.com/rest/v1/canteens');
    expect(handler).toHaveBeenCalledTimes(1);

    const listener = vi.fn();
    const unsub = onMobileUnauthorized(listener);
    emitMobileUnauthorized();
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();

    expect(isUnauthorizedError({ status: 401 })).toBe(true);
    expect(isUnauthorizedError({ message: 'JWT expired' })).toBe(true);
    expect(isUnauthorizedError({ status: 500 })).toBe(false);

    const onQuery401 = vi.fn();
    const qc = createMobileQueryClient(onQuery401);
    const err401 = Object.assign(new Error('Unauthorized'), { status: 401 });
    qc.getQueryCache().config.onError?.(err401, {} as never);
    expect(onQuery401).toHaveBeenCalledTimes(1);
  });
});

describe('Play Console & mobile store build readiness', () => {
  it('enforces API 36 target/compile SDK, AAB store output, light theme, and valid assets', () => {
    const mobileRoot = path.resolve(__dirname, '..');
    const appJson = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'app.json'), 'utf8')) as {
      expo: {
        userInterfaceStyle: string;
        primaryColor: string;
        backgroundColor: string;
        icon: string;
        android: {
          package: string;
          versionCode: number;
          adaptiveIcon: {
            foregroundImage: string;
            monochromeImage: string;
            backgroundColor: string;
          };
          permissions: string[];
          blockedPermissions: string[];
        };
        ios: {
          bundleIdentifier: string;
        };
        web: {
          favicon: string;
        };
        plugins: (string | [string, Record<string, unknown>])[];
      };
    };
    const easJson = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'eas.json'), 'utf8')) as {
      build: {
        production: {
          distribution: string;
          android: { buildType: string };
          env?: { EXPO_PUBLIC_APP_ENV?: string };
        };
      };
    };

    const { expo } = appJson;
    expect(expo.userInterfaceStyle).toBe('light');
    expect(expo.primaryColor).toBe('#0F766E');
    expect(expo.backgroundColor).toBe('#FFFFFF');
    expect(expo.android.package).toBe('com.khetan.canteenstore');
    expect(expo.android.versionCode).toBeGreaterThanOrEqual(1);
    expect(expo.ios.bundleIdentifier).toBe('com.khetan.canteenstore');

    const assetPaths = [
      expo.icon,
      expo.android.adaptiveIcon.foregroundImage,
      expo.android.adaptiveIcon.monochromeImage,
      expo.web.favicon,
    ];
    for (const rel of assetPaths) {
      expect(fs.existsSync(path.join(mobileRoot, rel))).toBe(true);
    }

    const splashEntry = expo.plugins.find(
      (p): p is [string, Record<string, unknown>] =>
        Array.isArray(p) && p[0] === 'expo-splash-screen',
    );
    expect(splashEntry).toBeDefined();
    expect(splashEntry?.[1].backgroundColor).toBe('#FFFFFF');
    expect(fs.existsSync(path.join(mobileRoot, String(splashEntry?.[1].image)))).toBe(true);

    const buildPropsEntry = expo.plugins.find(
      (p): p is [string, { android?: Record<string, unknown> }] =>
        Array.isArray(p) && p[0] === 'expo-build-properties',
    );
    expect(buildPropsEntry?.[1].android?.targetSdkVersion).toBeGreaterThanOrEqual(36);
    expect(buildPropsEntry?.[1].android?.compileSdkVersion).toBeGreaterThanOrEqual(36);
    expect(buildPropsEntry?.[1].android?.minSdkVersion).toBeGreaterThanOrEqual(24);
    expect(buildPropsEntry?.[1].android?.enableMinifyInReleaseBuilds).toBe(true);

    expect(expo.android.permissions).toEqual(['INTERNET', 'ACCESS_NETWORK_STATE']);
    expect(expo.android.blockedPermissions).toContain('android.permission.CAMERA');
    expect(expo.android.blockedPermissions).toContain('android.permission.RECORD_AUDIO');

    expect(easJson.build.production.distribution).toBe('store');
    expect(easJson.build.production.android.buildType).toBe('app-bundle');
    expect(easJson.build.production.env?.EXPO_PUBLIC_APP_ENV).toBe('production');
  });
});
