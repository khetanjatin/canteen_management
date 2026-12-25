import {
  AdminResetPasswordSchema,
  ChangePasswordSchema,
  CreateUserSchema,
  LoginWithUsernameSchema,
  assertCanGrantRole,
  toInternalEmail,
  type AdminResetPasswordInput,
  type AuthProfileSummary,
  type ChangePasswordInput,
  type CreateUserInput,
  type LoginWithUsernameInput,
  type UserRole,
  type UsernameLoginResult,
} from '@gla-canteen/shared';
import type { Pool } from 'pg';
import { withPgTransaction } from './pool.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
  hashPassword,
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
} from './security.js';

export interface ActiveProfileRecord extends AuthProfileSummary {
  is_active: boolean;
  session_version?: number;
}

export async function getActiveProfileByIdPg(
  pool: Pool,
  userId: string,
  expectedSessionVersion?: number,
): Promise<ActiveProfileRecord | null> {
  const res = await pool.query<ActiveProfileRecord>(
    `select p.id, p.username, p.name, p.role, p.canteen_id, p.is_active, coalesce(uc.session_version, 1) as session_version
     from public.profiles p
     left join public.user_credentials uc on uc.user_id = p.id
     where p.id = $1
     limit 1`,
    [userId],
  );
  const row = res.rows[0];
  if (!row || !row.is_active) {
    return null;
  }
  if (
    expectedSessionVersion !== undefined &&
    row.session_version !== undefined &&
    expectedSessionVersion !== row.session_version
  ) {
    return null;
  }
  return row;
}

function issueSessionPair(
  user: AuthProfileSummary,
  jwtSecret: string,
  sessionVersion: number,
): UsernameLoginResult {
  const access = signAuthToken(
    { sub: user.id, role: user.role, type: 'access', sv: sessionVersion },
    jwtSecret,
    ACCESS_TOKEN_TTL_SECONDS,
  );
  const refresh = signAuthToken(
    { sub: user.id, role: user.role, type: 'refresh', sv: sessionVersion },
    jwtSecret,
    REFRESH_TOKEN_TTL_SECONDS,
  );

  return {
    session: {
      access_token: access.token,
      refresh_token: refresh.token,
      expires_in: access.expiresIn,
      expires_at: access.expiresAt,
      token_type: 'bearer',
    },
    user,
  };
}

export async function loginWithUsernamePg(
  pool: Pool,
  jwtSecret: string,
  input: LoginWithUsernameInput,
): Promise<UsernameLoginResult> {
  const parsed = LoginWithUsernameSchema.parse(input);
  const res = await pool.query<{
    id: string;
    username: string;
    name: string;
    role: UserRole;
    canteen_id: string | null;
    is_active: boolean;
    password_hash: string | null;
    session_version: number | null;
  }>(
    `select p.id, p.username, p.name, p.role, p.canteen_id, p.is_active, uc.password_hash, uc.session_version
     from public.profiles p
     left join public.user_credentials uc on uc.user_id = p.id
     where p.username = $1
     limit 1`,
    [parsed.username],
  );

  const row = res.rows[0];
  if (!row || !row.is_active || !row.password_hash) {
    throw new Error('Invalid username or password');
  }

  const valid = await verifyPassword(parsed.password, row.password_hash, pool);
  if (!valid) {
    throw new Error('Invalid username or password');
  }

  // Transparently upgrade legacy pgcrypto bcrypt hash to scrypt on successful sign-in
  if (!row.password_hash.startsWith('$scrypt$')) {
    const upgraded = await hashPassword(parsed.password);
    await pool.query(
      `update public.user_credentials set password_hash = $2, updated_at = now() where user_id = $1`,
      [row.id, upgraded],
    );
  }

  const user: AuthProfileSummary = {
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    canteen_id: row.canteen_id,
  };

  return issueSessionPair(user, jwtSecret, row.session_version ?? 1);
}

export async function refreshSessionPg(
  pool: Pool,
  jwtSecret: string,
  refreshToken: string,
): Promise<UsernameLoginResult | null> {
  const verified = verifyAuthToken(refreshToken, jwtSecret, 'refresh');
  if (!verified) {
    return null;
  }

  const profile = await getActiveProfileByIdPg(pool, verified.sub, verified.sv);
  if (!profile) {
    return null;
  }

  const user: AuthProfileSummary = {
    id: profile.id,
    username: profile.username,
    name: profile.name,
    role: profile.role,
    canteen_id: profile.canteen_id,
  };
  return issueSessionPair(user, jwtSecret, profile.session_version ?? 1);
}

export async function createUserPg(
  pool: Pool,
  caller: { id: string; role: UserRole },
  input: CreateUserInput,
): Promise<{ user: ActiveProfileRecord }> {
  const parsed = CreateUserSchema.parse(input);
  assertCanGrantRole(caller.role, parsed.role);

  const internalEmail = toInternalEmail(parsed.username);
  const passwordHash = await hashPassword(parsed.password);

  return withPgTransaction(pool, null, async (client) => {
    const created = await client.query<ActiveProfileRecord>(
      `insert into public.profiles (username, name, email, role, canteen_id, is_active)
       values ($1, $2, $3, $4, $5, true)
       returning id, username, name, role, canteen_id, is_active`,
      [parsed.username, parsed.name, internalEmail, parsed.role, parsed.canteen_id ?? null],
    );
    const user = created.rows[0];
    if (!user) {
      throw new Error('Failed to insert profile');
    }

    await client.query(
      `insert into public.user_credentials (user_id, password_hash) values ($1, $2)`,
      [user.id, passwordHash],
    );

    await client.query(
      `insert into public.audit_log (table_name, row_id, action, new_data, actor)
       values ('profiles', $1, 'CREATE_USER', $2::jsonb, $3)`,
      [
        user.id,
        JSON.stringify({
          username: user.username,
          name: user.name,
          role: user.role,
          canteen_id: user.canteen_id,
        }),
        caller.id,
      ],
    );

    return { user };
  });
}

export async function changeOwnPasswordPg(
  pool: Pool,
  userId: string,
  input: ChangePasswordInput,
): Promise<{ ok: true }> {
  const parsed = ChangePasswordSchema.parse(input);
  const res = await pool.query<{ is_active: boolean; password_hash: string | null }>(
    `select p.is_active, uc.password_hash
     from public.profiles p
     left join public.user_credentials uc on uc.user_id = p.id
     where p.id = $1
     limit 1`,
    [userId],
  );

  const row = res.rows[0];
  if (!row || !row.is_active || !row.password_hash) {
    throw new Error('Account inactive or missing credentials');
  }

  const valid = await verifyPassword(parsed.current_password, row.password_hash, pool);
  if (!valid) {
    throw new Error('Current password is incorrect');
  }

  const newHash = await hashPassword(parsed.new_password);
  await withPgTransaction(pool, null, async (client) => {
    await client.query(
      `update public.user_credentials
       set password_hash = $2,
           session_version = session_version + 1,
           updated_at = now()
       where user_id = $1`,
      [userId, newHash],
    );
    await client.query(
      `insert into public.audit_log (table_name, row_id, action, actor)
       values ('profiles', $1, 'CHANGE_PASSWORD', $1)`,
      [userId],
    );
  });

  return { ok: true };
}

export async function adminResetPasswordPg(
  pool: Pool,
  actor: { id: string; role: UserRole },
  input: AdminResetPasswordInput,
): Promise<{ ok: true; user_id: string }> {
  if (actor.role !== 'super_admin') {
    throw new Error('Only super_admin may reset passwords');
  }

  const parsed = AdminResetPasswordSchema.parse(input);
  const target = await pool.query<{ id: string }>('select id from public.profiles where id = $1', [
    parsed.target_user_id,
  ]);
  if (!target.rows[0]) {
    throw new Error('Target user not found');
  }

  const newHash = await hashPassword(parsed.new_password);
  await withPgTransaction(pool, null, async (client) => {
    await client.query(
      `insert into public.user_credentials (user_id, password_hash, updated_at)
       values ($1, $2, now())
       on conflict (user_id) do update
       set password_hash = excluded.password_hash,
           session_version = public.user_credentials.session_version + 1,
           updated_at = now()`,
      [parsed.target_user_id, newHash],
    );
    await client.query(
      `insert into public.audit_log (table_name, row_id, action, actor)
       values ('profiles', $1, 'ADMIN_PASSWORD_RESET', $2)`,
      [parsed.target_user_id, actor.id],
    );
  });

  return { ok: true, user_id: parsed.target_user_id };
}
