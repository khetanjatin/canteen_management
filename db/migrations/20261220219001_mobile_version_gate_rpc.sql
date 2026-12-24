-- 25: Public-safe SECURITY DEFINER mobile version gate RPC
-- Exposes ONLY mobile_min_version and mobile_current_version from app_settings
-- so mobile clients (pre-login, manager, admin) can enforce the force-update gate
-- without relaxing RLS on app_settings.

create or replace function public.get_mobile_version_config()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'min_version',     public.setting_text('mobile_min_version', '5.0.0'),
    'current_version', public.setting_text('mobile_current_version', '5.0.3')
  );
$$;

grant execute on function public.get_mobile_version_config() to app_authenticated, public;
