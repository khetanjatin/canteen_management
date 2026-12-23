export type DiffChangeType = 'added' | 'removed' | 'changed' | 'unchanged';

export interface RecordDiffField {
  key: string;
  changeType: DiffChangeType;
  oldValue: unknown;
  newValue: unknown;
}

function stableEquals(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== 'object') return false;

  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((v, idx) => stableEquals(v, b[idx]));
  }

  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  const keysA = Object.keys(recA);
  const keysB = Object.keys(recB);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => Object.hasOwn(recB, k) && stableEquals(recA[k], recB[k]));
}

export function formatAuditValue(value: unknown): string {
  if (value === undefined) return '—';
  if (value === null) return 'null';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value, null, 2);
}

export function computeRecordDiff(
  oldData: Record<string, unknown> | null | undefined,
  newData: Record<string, unknown> | null | undefined,
): RecordDiffField[] {
  const oldObj = oldData ?? {};
  const newObj = newData ?? {};
  const keys = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)])).sort();

  return keys.map((key) => {
    const hasOld = Object.hasOwn(oldObj, key);
    const hasNew = Object.hasOwn(newObj, key);
    const oldVal = hasOld ? oldObj[key] : undefined;
    const newVal = hasNew ? newObj[key] : undefined;

    let changeType: DiffChangeType;
    if (!hasOld && hasNew) {
      changeType = 'added';
    } else if (hasOld && !hasNew) {
      changeType = 'removed';
    } else if (!stableEquals(oldVal, newVal)) {
      changeType = 'changed';
    } else {
      changeType = 'unchanged';
    }

    return {
      key,
      changeType,
      oldValue: oldVal,
      newValue: newVal,
    };
  });
}

export function summarizeChangedFields(fields: readonly RecordDiffField[], maxItems = 3): string[] {
  return fields
    .filter((f) => f.changeType !== 'unchanged')
    .slice(0, maxItems)
    .map((f) => {
      if (f.changeType === 'added') return `+${f.key}`;
      if (f.changeType === 'removed') return `-${f.key}`;
      return `${f.key}: ${formatAuditValue(f.oldValue)} -> ${formatAuditValue(f.newValue)}`;
    });
}
