import crypto from 'node:crypto';
import type { UserRole } from '@gla-canteen/shared';
import type { Pool } from 'pg';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 32;

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1 hour
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

export interface AuthJwtPayload {
  sub: string;
  role: UserRole;
  type: 'access' | 'refresh';
  sv?: number;
  iat: number;
  exp: number;
}

export function resolveAuthJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.AUTH_JWT_SECRET?.trim() ?? '';
  if (!secret || secret.length < 32) {
    throw new Error(
      'Missing or too short AUTH_JWT_SECRET environment variable (minimum 32 characters required)',
    );
  }
  return secret;
}

export function hashPassword(plain: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(
      plain,
      salt,
      KEY_LEN,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(
          `$scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derivedKey.toString('hex')}`,
        );
      },
    );
  });
}

export async function verifyPassword(
  plain: string,
  storedHash: string,
  pool?: Pool,
): Promise<boolean> {
  if (!plain || !storedHash) {
    return false;
  }

  if (storedHash.startsWith('$scrypt$')) {
    const parts = storedHash.split('$');
    // ['', 'scrypt', N, r, p, saltHex, hashHex]
    if (parts.length !== 7) {
      return false;
    }
    const N = Number(parts[2]);
    const r = Number(parts[3]);
    const p = Number(parts[4]);
    const salt = parts[5];
    const expectedHex = parts[6];
    if (
      !Number.isFinite(N) ||
      !Number.isFinite(r) ||
      !Number.isFinite(p) ||
      !salt ||
      !expectedHex
    ) {
      return false;
    }

    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const derivedBuf = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(plain, salt, expectedBuf.length, { N, r, p }, (err, dk) => {
        if (err) reject(err);
        else resolve(dk);
      });
    });

    if (derivedBuf.length !== expectedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(derivedBuf, expectedBuf);
  }

  // Fallback for pgcrypto bcrypt hashes ($2a$, $2b$, $2y$) imported from legacy setups
  if (storedHash.startsWith('$2') && pool) {
    const res = await pool.query<{ ok: boolean }>('select ($1 = crypt($2, $1)) as ok', [
      storedHash,
      plain,
    ]);
    return Boolean(res.rows[0]?.ok);
  }

  return false;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecodeToString(input: string): string {
  const padded =
    input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function signAuthToken(
  claims: { sub: string; role: UserRole; type: 'access' | 'refresh'; sv?: number },
  secret: string,
  ttlSeconds: number,
  nowMs: number = Date.now(),
): { token: string; expiresAt: number; expiresIn: number } {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + ttlSeconds;
  const payload: AuthJwtPayload = {
    sub: claims.sub,
    role: claims.role,
    type: claims.type,
    ...(typeof claims.sv === 'number' ? { sv: claims.sv } : {}),
    iat,
    exp,
  };

  const headerSegment = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadSegment = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const sigSegment = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(signingInput).digest(),
  );

  return {
    token: `${signingInput}.${sigSegment}`,
    expiresAt: exp,
    expiresIn: ttlSeconds,
  };
}

export function verifyAuthToken(
  token: string,
  secret: string,
  expectedType?: 'access' | 'refresh',
  nowMs: number = Date.now(),
): AuthJwtPayload | null {
  if (!token || !secret) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }
  const [headerSeg, payloadSeg, sigSeg] = parts as [string, string, string];
  const signingInput = `${headerSeg}.${payloadSeg}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', secret).update(signingInput).digest(),
  );

  const a = Buffer.from(sigSeg, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const header = JSON.parse(base64UrlDecodeToString(headerSeg)) as { alg?: string; typ?: string };
    if (header.alg !== 'HS256' || header.typ !== 'JWT') {
      return null;
    }
    const payload = JSON.parse(base64UrlDecodeToString(payloadSeg)) as Partial<AuthJwtPayload>;
    if (
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      (payload.role !== 'manager' && payload.role !== 'admin' && payload.role !== 'super_admin') ||
      (payload.type !== 'access' && payload.type !== 'refresh') ||
      (payload.sv !== undefined && typeof payload.sv !== 'number') ||
      typeof payload.exp !== 'number' ||
      typeof payload.iat !== 'number'
    ) {
      return null;
    }
    const nowSec = Math.floor(nowMs / 1000);
    if (payload.exp <= nowSec) {
      return null;
    }
    if (expectedType && payload.type !== expectedType) {
      return null;
    }
    return payload as AuthJwtPayload;
  } catch {
    return null;
  }
}
