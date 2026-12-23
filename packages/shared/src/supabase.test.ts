import { describe, expect, it } from 'vitest';
import { createCanteenServiceClient, createCanteenSupabaseClient } from './supabase.js';

describe('typed Supabase client factory', () => {
  it('creates typed anon/user and service-role Supabase clients', () => {
    const client = createCanteenSupabaseClient({
      supabaseUrl: 'http://127.0.0.1:54321',
      supabaseAnonKey: 'test-anon-key',
      auth: { detectSessionInUrl: false },
    });
    expect(typeof client.from).toBe('function');
    expect(typeof client.rpc).toBe('function');

    const serviceClient = createCanteenServiceClient({
      supabaseUrl: 'http://127.0.0.1:54321',
      serviceRoleKey: 'test-service-key',
    });
    expect(typeof serviceClient.from).toBe('function');
  });

  it('rejects empty URL or keys', () => {
    expect(() => createCanteenSupabaseClient({ supabaseUrl: ' ', supabaseAnonKey: 'k' })).toThrow();
    expect(() =>
      createCanteenSupabaseClient({ supabaseUrl: 'http://127.0.0.1:54321', supabaseAnonKey: '' }),
    ).toThrow();
    expect(() =>
      createCanteenServiceClient({ supabaseUrl: 'http://127.0.0.1:54321', serviceRoleKey: '' }),
    ).toThrow();
  });
});
