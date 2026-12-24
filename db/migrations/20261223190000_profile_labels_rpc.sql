-- Safe display-label lookup (id, name, username) for audit attribution across roles
create or replace function public.get_profile_labels(p_ids uuid[])
returns table (
  id uuid,
  name text,
  username text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.id, p.name, p.username
  from public.profiles p
  where public.app_uid() is not null
    and p_ids is not null
    and p.id = any(p_ids);
$$;

revoke all on function public.get_profile_labels(uuid[]) from public;
grant execute on function public.get_profile_labels(uuid[]) to app_authenticated;
