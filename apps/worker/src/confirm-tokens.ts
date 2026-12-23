import crypto from 'node:crypto';

export type ConfirmAction = 'restore' | 'purge' | 'clear_all';

interface StoredToken {
  actorId: string;
  action: ConfirmAction;
  fingerprint: string;
  expiresAtMs: number;
}

export function hashFingerprint(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export class ConfirmationTokenStore {
  private readonly tokens = new Map<string, StoredToken>();

  constructor(
    private readonly ttlMs = 5 * 60_000,
    private readonly nowFn: () => number = () => Date.now(),
  ) {}

  private pruneExpired(): void {
    const now = this.nowFn();
    for (const [k, v] of this.tokens.entries()) {
      if (v.expiresAtMs <= now) {
        this.tokens.delete(k);
      }
    }
  }

  issue(params: { actorId: string; action: ConfirmAction; fingerprint: string }): {
    token: string;
    expiresAt: string;
  } {
    this.pruneExpired();
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashFingerprint(rawToken);
    const expiresAtMs = this.nowFn() + this.ttlMs;

    this.tokens.set(tokenHash, {
      actorId: params.actorId,
      action: params.action,
      fingerprint: params.fingerprint,
      expiresAtMs,
    });

    return {
      token: rawToken,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  consume(params: {
    token: string;
    actorId: string;
    action: ConfirmAction;
    fingerprint: string;
  }): boolean {
    this.pruneExpired();
    const tokenHash = hashFingerprint(params.token);
    const entry = this.tokens.get(tokenHash);
    if (!entry) {
      return false;
    }

    if (
      entry.expiresAtMs <= this.nowFn() ||
      entry.actorId !== params.actorId ||
      entry.action !== params.action ||
      entry.fingerprint !== params.fingerprint
    ) {
      return false;
    }

    // One-time use: delete immediately on match
    this.tokens.delete(tokenHash);
    return true;
  }
}
