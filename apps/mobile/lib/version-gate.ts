export interface VersionGateEvaluationInput {
  installedVersion: string;
  minVersion?: string | null;
  currentVersion?: string | null;
  fetchFailed?: boolean;
}

export interface VersionGateState {
  status: 'ok' | 'update_required' | 'update_recommended' | 'fail_open';
  blocked: boolean;
  updateAvailable: boolean;
  installedVersion: string;
  minVersion: string | null;
  currentVersion: string | null;
}

function parseSemverParts(version: string): [number, number, number] {
  const cleaned = version.trim().replace(/^v/i, '').split('-')[0] ?? '0.0.0';
  const [maj = '0', min = '0', pat = '0'] = cleaned.split('.');
  return [
    Number.parseInt(maj, 10) || 0,
    Number.parseInt(min, 10) || 0,
    Number.parseInt(pat, 10) || 0,
  ];
}

export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  for (let i = 0; i < 3; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

/**
 * Evaluates app version against settings-backed minimum & current versions.
 * Network errors / timeouts intentionally fail open so managers are never locked out offline.
 */
export function evaluateVersionGate(input: VersionGateEvaluationInput): VersionGateState {
  if (input.fetchFailed || !input.minVersion) {
    return {
      status: 'fail_open',
      blocked: false,
      updateAvailable: false,
      installedVersion: input.installedVersion,
      minVersion: input.minVersion ?? null,
      currentVersion: input.currentVersion ?? null,
    };
  }

  if (compareSemver(input.installedVersion, input.minVersion) < 0) {
    return {
      status: 'update_required',
      blocked: true,
      updateAvailable: true,
      installedVersion: input.installedVersion,
      minVersion: input.minVersion,
      currentVersion: input.currentVersion ?? input.minVersion,
    };
  }

  const updateAvailable = Boolean(
    input.currentVersion && compareSemver(input.installedVersion, input.currentVersion) < 0,
  );

  return {
    status: updateAvailable ? 'update_recommended' : 'ok',
    blocked: false,
    updateAvailable,
    installedVersion: input.installedVersion,
    minVersion: input.minVersion,
    currentVersion: input.currentVersion ?? null,
  };
}
