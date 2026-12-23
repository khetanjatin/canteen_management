import { describe, expect, it } from 'vitest';
import {
  buildLoginRedirectPath,
  normalizeBasePath,
  sanitizeRedirectTarget,
  stripBasePath,
  withBasePath,
} from './paths';

describe('basePath & 401 redirect helpers', () => {
  it('normalizes empty, slash, and prefixed base paths', () => {
    expect(normalizeBasePath(undefined)).toBe('');
    expect(normalizeBasePath('/')).toBe('');
    expect(normalizeBasePath('/admin/')).toBe('/admin');
    expect(normalizeBasePath('admin')).toBe('/admin');
  });

  it('prepends basePath idempotently without double-prefixing', () => {
    expect(withBasePath('/login', '')).toBe('/login');
    expect(withBasePath('/login', '/admin')).toBe('/admin/login');
    expect(withBasePath('/admin/login', '/admin')).toBe('/admin/login');
    expect(withBasePath('/', '/admin')).toBe('/admin');
  });

  it('strips basePath cleanly for route matching', () => {
    expect(stripBasePath('/admin', '/admin')).toBe('/');
    expect(stripBasePath('/admin/settings', '/admin')).toBe('/settings');
    expect(stripBasePath('/settings', '')).toBe('/settings');
  });

  it('prevents open redirects and login redirect loops', () => {
    expect(sanitizeRedirectTarget('//evil.com/phish', '/admin')).toBe('/');
    expect(sanitizeRedirectTarget('https://evil.com', '/admin')).toBe('/');
    expect(sanitizeRedirectTarget('/admin/login?next=/foo', '/admin')).toBe('/');
    expect(sanitizeRedirectTarget('/admin/settings?tab=smtp', '/admin')).toBe('/settings?tab=smtp');
  });

  it('builds 401 login URLs respecting basePath', () => {
    expect(buildLoginRedirectPath('/admin/settings?tab=smtp', '/admin', true)).toBe(
      '/admin/login?next=%2Fsettings%3Ftab%3Dsmtp',
    );
    expect(buildLoginRedirectPath('/admin/settings', '/admin', false)).toBe(
      '/login?next=%2Fsettings',
    );
    expect(buildLoginRedirectPath('/settings', '', true)).toBe('/login?next=%2Fsettings');
  });
});
