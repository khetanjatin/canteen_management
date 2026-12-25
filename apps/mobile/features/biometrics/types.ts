import type { UserRole } from '@gla-canteen/shared';

export type BiometricLabel = 'Face ID' | 'Fingerprint' | 'Biometrics';

export interface BiometricCapability {
  supported: boolean;
  enrolled: boolean;
  available: boolean;
  label: BiometricLabel;
  authTypes: number[];
}

export interface BiometricMetaFlag {
  enabled: true;
  userId: string;
  userName: string;
  role: UserRole;
  label: BiometricLabel;
}

export interface BiometricSettingsPolicy {
  enabled: boolean;
  lockTimeoutMinutes: number;
  allowedRoles: UserRole[];
}

export const DEFAULT_BIOMETRIC_POLICY: BiometricSettingsPolicy = {
  enabled: true,
  lockTimeoutMinutes: 5,
  allowedRoles: ['manager', 'admin', 'super_admin'],
};

export type BiometricFailureKind =
  'user_cancel' | 'lockout' | 'invalidated' | 'unavailable' | 'unknown';

export type BiometricProtectedReadResult =
  { ok: true; refreshToken: string } | { ok: false; kind: BiometricFailureKind; message: string };

export type BiometricConfirmResult =
  { ok: true } | { ok: false; kind: BiometricFailureKind; message: string };

export type BiometricAuditEvent =
  'BIOMETRIC_ENABLED' | 'BIOMETRIC_DISABLED' | 'BIOMETRIC_UNLOCK_FAILED_FALLBACK';
