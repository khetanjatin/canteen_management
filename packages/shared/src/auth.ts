import { z } from 'zod';

export const UserRoleSchema = z.enum(['manager', 'admin', 'super_admin']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const INTERNAL_EMAIL_DOMAIN = 'users.glacanteen.local';

export const UsernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(32, 'Username must be at most 32 characters')
  .regex(/^[a-zA-Z0-9._-]+$/, 'Username may only contain letters, numbers, ., _, and -')
  .transform((value) => value.toLowerCase());

export const PasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters');

export const LoginWithUsernameSchema = z.object({
  username: UsernameSchema,
  password: z.string().min(1, 'Password is required').max(128),
});
export type LoginWithUsernameInput = z.infer<typeof LoginWithUsernameSchema>;

export const UuidSchema = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'Invalid UUID');

export const CreateUserSchema = z.object({
  username: UsernameSchema,
  name: z.string().trim().min(1, 'Name is required').max(120),
  password: PasswordSchema,
  role: UserRoleSchema,
  canteen_id: UuidSchema.nullable().optional(),
});
export type CreateUserInput = z.infer<typeof CreateUserSchema>;

export const ChangePasswordSchema = z
  .object({
    current_password: z.string().min(1, 'Current password is required').max(128),
    new_password: PasswordSchema,
  })
  .refine((data) => data.current_password !== data.new_password, {
    message: 'New password must differ from current password',
    path: ['new_password'],
  });
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;

export const AdminResetPasswordSchema = z.object({
  target_user_id: UuidSchema,
  new_password: PasswordSchema,
});
export type AdminResetPasswordInput = z.infer<typeof AdminResetPasswordSchema>;

export interface AuthProfileSummary {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  canteen_id: string | null;
}

export interface UsernameLoginResult {
  session: {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    expires_at?: number;
    token_type: string;
  };
  user: AuthProfileSummary;
}

const ALLOWED_ROLE_GRANTS: Record<UserRole, readonly UserRole[]> = {
  manager: [],
  admin: [],
  super_admin: ['manager', 'admin', 'super_admin'],
};

export function normalizeUsername(username: string): string {
  return UsernameSchema.parse(username);
}

/**
 * Maps a username to a synthetic internal email for Supabase Auth.
 * End users never see or enter this email address.
 */
export function toInternalEmail(username: string): string {
  return `${normalizeUsername(username)}@${INTERNAL_EMAIL_DOMAIN}`;
}

export function canGrantRole(callerRole: UserRole, targetRole: UserRole): boolean {
  return ALLOWED_ROLE_GRANTS[callerRole].includes(targetRole);
}

export function assertCanGrantRole(callerRole: UserRole, targetRole: UserRole): void {
  if (!canGrantRole(callerRole, targetRole)) {
    throw new Error(`Role "${callerRole}" is not permitted to grant role "${targetRole}"`);
  }
}

export interface HttpFetcher {
  (
    input: string,
    init?: {
      method?: string;
      headers?: Record<string, string>;
      body?: string;
    },
  ): Promise<{
    ok: boolean;
    status: number;
    json: () => Promise<unknown>;
  }>;
}

export interface EdgeFunctionClientConfig {
  supabaseUrl: string;
  anonKey: string;
  accessToken?: string;
  fetchImpl?: HttpFetcher;
}

async function invokeAuthFunction<TResponse>(
  config: EdgeFunctionClientConfig,
  functionName: string,
  payload: unknown,
): Promise<TResponse> {
  const fetcher: HttpFetcher = config.fetchImpl ?? ((url, init) => fetch(url, init));
  const baseUrl = config.supabaseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: config.anonKey,
  };
  if (config.accessToken) {
    headers['Authorization'] = `Bearer ${config.accessToken}`;
  }

  const response = await fetcher(`${baseUrl}/functions/v1/${functionName}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as { error?: string } & TResponse;
  if (!response.ok) {
    throw new Error(data.error || `Auth function "${functionName}" failed (${response.status})`);
  }
  return data;
}

export async function loginWithUsername(
  config: EdgeFunctionClientConfig,
  input: LoginWithUsernameInput,
): Promise<UsernameLoginResult> {
  const parsed = LoginWithUsernameSchema.parse(input);
  return invokeAuthFunction<UsernameLoginResult>(config, 'login-with-username', parsed);
}

export async function createUserAccount(
  config: EdgeFunctionClientConfig & { accessToken: string },
  input: CreateUserInput,
): Promise<{ user: AuthProfileSummary & { is_active: boolean } }> {
  const parsed = CreateUserSchema.parse(input);
  return invokeAuthFunction(config, 'create-user', parsed);
}

export async function changeOwnPassword(
  config: EdgeFunctionClientConfig & { accessToken: string },
  input: ChangePasswordInput,
): Promise<{ ok: true }> {
  const parsed = ChangePasswordSchema.parse(input);
  return invokeAuthFunction(config, 'change-password', parsed);
}

export async function adminResetUserPassword(
  config: EdgeFunctionClientConfig & { accessToken: string },
  input: AdminResetPasswordInput,
): Promise<{ ok: true; user_id: string }> {
  const parsed = AdminResetPasswordSchema.parse(input);
  return invokeAuthFunction(config, 'admin-reset-password', parsed);
}
