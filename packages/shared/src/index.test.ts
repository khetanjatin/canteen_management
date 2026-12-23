import { describe, expect, it } from 'vitest';
import { APP_NAME } from './index.js';

describe('@gla-canteen/shared', () => {
  it('exports APP_NAME', () => {
    expect(APP_NAME).toBe('GLA Canteen v2');
  });
});
