import type { CanteenDbClient, UserRole } from '@gla-canteen/shared';
import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';
import { classifyBiometricError } from './secure-session';
import type {
  BiometricAuditEvent,
  BiometricCapability,
  BiometricConfirmResult,
  BiometricLabel,
  BiometricSettingsPolicy,
} from './types';

export interface LocalAuthAdapter {
  hasHardwareAsync: () => Promise<boolean>;
  isEnrolledAsync: () => Promise<boolean>;
  supportedAuthenticationTypesAsync: () => Promise<number[]>;
  authenticateAsync: (
    options?: LocalAuthentication.LocalAuthenticationOptions,
  ) => Promise<LocalAuthentication.LocalAuthenticationResult>;
}

export function resolveBiometricLabel(authTypes: readonly number[]): BiometricLabel {
  const { FACIAL_RECOGNITION, FINGERPRINT } = LocalAuthentication.AuthenticationType;
  if (authTypes.includes(FACIAL_RECOGNITION)) {
    return 'Face ID';
  }
  if (authTypes.includes(FINGERPRINT)) {
    return 'Fingerprint';
  }
  return 'Biometrics';
}

export async function getBiometricCapabilities(
  adapter: LocalAuthAdapter = LocalAuthentication,
): Promise<BiometricCapability> {
  if (Platform.OS === 'web') {
    return {
      supported: false,
      enrolled: false,
      available: false,
      label: 'Biometrics',
      authTypes: [],
    };
  }

  try {
    const [supported, enrolled, authTypes] = await Promise.all([
      adapter.hasHardwareAsync(),
      adapter.isEnrolledAsync(),
      adapter.supportedAuthenticationTypesAsync(),
    ]);

    return {
      supported,
      enrolled,
      available: supported && enrolled,
      label: resolveBiometricLabel(authTypes),
      authTypes,
    };
  } catch {
    return {
      supported: false,
      enrolled: false,
      available: false,
      label: 'Biometrics',
      authTypes: [],
    };
  }
}

/**
 * Used ONLY for interactive confirmation when enabling or disabling biometric login
 * in Account or post-login setup. Unlocking a saved session reads SecureStore directly.
 */
export async function confirmBiometricAction(
  promptMessage: string,
  options?: { allowDeviceCredential?: boolean; adapter?: LocalAuthAdapter },
): Promise<BiometricConfirmResult> {
  const adapter = options?.adapter ?? LocalAuthentication;
  if (Platform.OS === 'web') {
    return { ok: false, kind: 'unavailable', message: 'Biometrics unavailable on web.' };
  }

  try {
    const res = await adapter.authenticateAsync({
      promptMessage,
      disableDeviceFallback: !(options?.allowDeviceCredential ?? true),
      cancelLabel: 'Cancel',
    });

    if (res.success) {
      return { ok: true };
    }

    const classified = classifyBiometricError(res.error ?? 'Authentication cancelled');
    return { ok: false, kind: classified.kind, message: classified.message };
  } catch (err) {
    const classified = classifyBiometricError(err);
    return { ok: false, kind: classified.kind, message: classified.message };
  }
}

export function shouldLockOnResume(params: {
  enabled: boolean;
  backgroundedAtMs: number | null;
  nowMs: number;
  timeoutMinutes: number;
}): boolean {
  if (!params.enabled || params.backgroundedAtMs === null) {
    return false;
  }
  if (params.timeoutMinutes <= 0) {
    return true;
  }
  const elapsedMs = Math.max(0, params.nowMs - params.backgroundedAtMs);
  return elapsedMs >= params.timeoutMinutes * 60_000;
}

export function isBiometricAllowedForRole(
  policy: BiometricSettingsPolicy,
  role: UserRole | null | undefined,
): boolean {
  if (!policy.enabled || !role) {
    return false;
  }
  return policy.allowedRoles.includes(role);
}

export function isNetworkError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const maybeStatus = (err as { status?: unknown }).status;
  if (typeof maybeStatus === 'number') {
    return false;
  }
  const msg =
    err instanceof Error
      ? err.message.toLowerCase()
      : String((err as { message?: unknown }).message ?? '').toLowerCase();
  return (
    msg.includes('network') ||
    msg.includes('fetch failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('timed out') ||
    msg.includes('offline') ||
    msg.includes('internet') ||
    msg.includes('econnrefused')
  );
}

export async function logBiometricAuditEvent(
  api: CanteenDbClient,
  params: {
    event: BiometricAuditEvent;
    userId?: string;
    label?: string;
    reason?: string;
  },
): Promise<void> {
  try {
    await api.rpc('log_biometric_event', {
      p_event: params.event,
      ...(params.userId ? { p_user_id: params.userId } : {}),
      ...(params.label ? { p_label: params.label } : {}),
      ...(params.reason ? { p_reason: params.reason } : {}),
    });
  } catch {
    // Non-blocking audit best-effort
  }
}
