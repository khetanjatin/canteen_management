import { describe, expect, it, vi } from 'vitest';
import {
  AdminResetPasswordSchema,
  ChangePasswordSchema,
  CreateUserSchema,
  LoginWithUsernameSchema,
  adminResetUserPassword,
  assertCanGrantRole,
  canGrantRole,
  changeOwnPassword,
  createUserAccount,
  loginWithUsername,
  toInternalEmail,
  type HttpFetcher,
} from './auth.js';

describe('@gla-canteen/shared auth helpers', () => {
  it('maps normalized usernames to internal email addresses', () => {
    expect(toInternalEmail('  Ravi.Sharma_01 ')).toBe('ravi.sharma_01@users.glacanteen.local');
  });

  it('validates role grants strictly so only super_admin can grant roles', () => {
    expect(canGrantRole('super_admin', 'manager')).toBe(true);
    expect(canGrantRole('super_admin', 'admin')).toBe(true);
    expect(canGrantRole('super_admin', 'super_admin')).toBe(true);

    expect(canGrantRole('admin', 'manager')).toBe(false);
    expect(canGrantRole('manager', 'manager')).toBe(false);
    expect(() => assertCanGrantRole('admin', 'super_admin')).toThrow();
  });

  it('validates auth schemas', () => {
    expect(LoginWithUsernameSchema.parse({ username: ' Admin1 ', password: 'secret' })).toEqual({
      username: 'admin1',
      password: 'secret',
    });

    expect(() =>
      CreateUserSchema.parse({
        username: 'ab',
        name: 'Short',
        password: 'password123',
        role: 'manager',
      }),
    ).toThrow();

    expect(() =>
      ChangePasswordSchema.parse({
        current_password: 'samepassword',
        new_password: 'samepassword',
      }),
    ).toThrow();

    expect(
      AdminResetPasswordSchema.parse({
        target_user_id: '10000000-0000-0000-0000-000000000001',
        new_password: 'newpassword123',
      }),
    ).toBeDefined();
  });

  it('calls login-with-username, create-user, change-password, and admin-reset-password without exposing email', async () => {
    const fetchMock = vi
      .fn<HttpFetcher>()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          session: {
            access_token: 'tok',
            refresh_token: 'ref',
            expires_in: 3600,
            token_type: 'bearer',
          },
          user: {
            id: '10000000-0000-0000-0000-000000000001',
            username: 'mgr1',
            name: 'Manager One',
            role: 'manager',
            canteen_id: '10000000-0000-0000-0000-000000000002',
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          user: {
            id: '10000000-0000-0000-0000-000000000099',
            username: 'new_mgr',
            name: 'New Manager',
            role: 'manager',
            canteen_id: '10000000-0000-0000-0000-000000000002',
            is_active: true,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          user_id: '10000000-0000-0000-0000-000000000099',
        }),
      });

    const loginRes = await loginWithUsername(
      { apiUrl: 'http://127.0.0.1:3000', fetchImpl: fetchMock },
      { username: 'MGR1', password: 'password123' },
    );
    expect(loginRes.user.username).toBe('mgr1');
    expect('email' in loginRes.user).toBe(false);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'http://127.0.0.1:3000/api/mobile/auth/login',
      expect.objectContaining({ method: 'POST' }),
    );

    const createRes = await createUserAccount(
      {
        apiUrl: 'http://127.0.0.1:3000',
        accessToken: 'tok',
        fetchImpl: fetchMock,
      },
      {
        username: 'New_Mgr',
        name: 'New Manager',
        password: 'password123',
        role: 'manager',
        canteen_id: '10000000-0000-0000-0000-000000000002',
      },
    );
    expect(createRes.user.username).toBe('new_mgr');

    const changeRes = await changeOwnPassword(
      {
        apiUrl: 'http://127.0.0.1:3000',
        accessToken: 'tok',
        fetchImpl: fetchMock,
      },
      { current_password: 'password123', new_password: 'newpassword123' },
    );
    expect(changeRes.ok).toBe(true);

    const resetRes = await adminResetUserPassword(
      {
        apiUrl: 'http://127.0.0.1:3000',
        accessToken: 'tok',
        fetchImpl: fetchMock,
      },
      {
        target_user_id: '10000000-0000-0000-0000-000000000099',
        new_password: 'resetpassword123',
      },
    );
    expect(resetRes.ok).toBe(true);
  });
});
