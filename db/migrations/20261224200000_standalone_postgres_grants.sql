-- Standalone PostgreSQL role grants for app_authenticated sessions
-- Every client/web/mobile query executes inside a transaction with:
--   SET LOCAL ROLE app_authenticated;
--   SELECT set_config('app.user_id', '<uuid>', true);

grant usage on schema public to app_authenticated;
grant select, insert, update, delete on all tables in schema public to app_authenticated;
grant usage, select on all sequences in schema public to app_authenticated;
grant execute on all functions in schema public to app_authenticated;

-- Credentials table must NEVER be directly accessible to app_authenticated sessions
revoke all on table public.user_credentials from public, app_authenticated;

-- Pre-login mobile version gate remains callable without a user session
grant execute on function public.get_mobile_version_config() to app_authenticated, public;
