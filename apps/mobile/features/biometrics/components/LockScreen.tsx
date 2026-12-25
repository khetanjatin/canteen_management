import type { BiometricLabel } from '../types';
import { UnlockScreen } from './UnlockScreen';

export function LockScreen({
  userName,
  label,
  unlocking,
  offlinePendingRetry,
  errorMessage,
  lockoutMessage,
  onUnlock,
  onRetryNetwork,
  onUsePassword,
}: {
  userName: string;
  label: BiometricLabel;
  unlocking: boolean;
  offlinePendingRetry: boolean;
  errorMessage: string | null;
  lockoutMessage: string | null;
  onUnlock: () => void;
  onRetryNetwork: () => void;
  onUsePassword: () => void;
}) {
  return (
    <UnlockScreen
      userName={userName}
      label={label}
      unlocking={unlocking}
      offlinePendingRetry={offlinePendingRetry}
      errorMessage={errorMessage}
      lockoutMessage={lockoutMessage}
      onUnlock={onUnlock}
      onRetryNetwork={onRetryNetwork}
      onUsePassword={onUsePassword}
      subtitle={`App locked after inactivity. Confirm ${label} to continue.`}
    />
  );
}
