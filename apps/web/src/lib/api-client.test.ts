import { describe, expect, it, vi } from 'vitest';
import { createApiClient, UnauthorizedError } from './api-client';

describe('createApiClient 401 handling', () => {
  it('prepends basePath on API calls and redirects to basePath login on 401', async () => {
    const mockFetch = vi.fn(
      async () => new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }),
    );
    const onUnauthorized = vi.fn();

    const apiFetch = createApiClient({
      basePath: '/admin',
      fetchImpl: mockFetch as unknown as typeof fetch,
      getCurrentPath: () => '/admin/settings?group=backups',
      onUnauthorized,
    });

    await expect(apiFetch('/api/settings')).rejects.toBeInstanceOf(UnauthorizedError);
    expect(mockFetch).toHaveBeenCalledWith(
      '/admin/api/settings',
      expect.objectContaining({ credentials: 'same-origin' }),
    );
    expect(onUnauthorized).toHaveBeenCalledWith('/admin/login?next=%2Fsettings%3Fgroup%3Dbackups');
  });

  it('returns successful responses untouched', async () => {
    const mockFetch = vi.fn(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    const onUnauthorized = vi.fn();

    const apiFetch = createApiClient({
      basePath: '',
      fetchImpl: mockFetch as unknown as typeof fetch,
      onUnauthorized,
    });

    const response = await apiFetch('/api/settings');
    expect(response.status).toBe(200);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});
