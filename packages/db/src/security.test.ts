import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  resolveAuthJwtSecret,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
} from './security.js';

describe('@gla-canteen/db security & JWT helpers', () => {
  it('hashes and verifies scrypt passwords in constant time', async () => {
    const hash = await hashPassword('CanteenPass#2026');
    expect(hash.startsWith('$scrypt$')).toBe(true);
    expect(await verifyPassword('CanteenPass#2026', hash)).toBe(true);
    expect(await verifyPassword('WrongPass', hash)).toBe(false);
  });

  it('signs and verifies HS256 access/refresh JWTs and rejects tampering or expiry', () => {
    const secret = '0123456789abcdef0123456789abcdef';
    const now = 1_700_000_000_000;
    const access = signAuthToken(
      {
        sub: '10000000-0000-0000-0000-000000000001',
        role: 'super_admin',
        type: 'access',
        sv: 3,
      },
      secret,
      3600,
      now,
    );

    const decoded = verifyAuthToken(access.token, secret, 'access', now + 1000);
    expect(decoded?.sub).toBe('10000000-0000-0000-0000-000000000001');
    expect(decoded?.role).toBe('super_admin');
    expect(decoded?.sv).toBe(3);

    const refresh = signAuthToken(
      {
        sub: '10000000-0000-0000-0000-000000000001',
        role: 'super_admin',
        type: 'refresh',
        sv: 3,
      },
      secret,
      3600,
      now,
    );
    const decodedRefresh = verifyAuthToken(refresh.token, secret, 'refresh', now + 1000);
    expect(decodedRefresh?.sv).toBe(3);

    expect(verifyAuthToken(access.token, secret, 'refresh', now + 1000)).toBeNull();
    expect(verifyAuthToken(access.token, secret, 'access', now + 3_700_000)).toBeNull();
    expect(verifyAuthToken(`${access.token}x`, secret, 'access', now + 1000)).toBeNull();
  });

  it('enforces minimum length on AUTH_JWT_SECRET', () => {
    expect(() => resolveAuthJwtSecret({ AUTH_JWT_SECRET: 'short' })).toThrow();
    expect(resolveAuthJwtSecret({ AUTH_JWT_SECRET: 'a'.repeat(32) })).toBe('a'.repeat(32));
  });
});
