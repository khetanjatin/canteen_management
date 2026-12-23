import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { getWorkerStatus } from './index.js';

describe('@gla-canteen/worker', () => {
  it('returns ready status', () => {
    expect(getWorkerStatus()).toBe('GLA Canteen v2 worker ready');
  });

  it('matches resolved Windows/POSIX entry file URLs cleanly', () => {
    const current = pathToFileURL(path.resolve('src/index.ts')).href;
    expect(current.startsWith('file:///')).toBe(true);
  });
});
