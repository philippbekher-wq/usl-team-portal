-- One team per login, enforced in the database: when a login is attached to a
-- team (auth_user_id set on insert or update), it is detached from any other
-- team that still holds it. Admin automations (Make.com) can then reattach a
-- login with a single write.

-- Bring existing data in line first: keep each login's most recently updated
-- team (the same rule the Edge Functions use) and detach the rest.
with ranked as (
  select id,
         row_number() over (partition by auth_user_id order by updated_at desc) as rn
  from public.teams
  where auth_user_id is not null
)
update public.teams t
set auth_user_id = null
from ranked r
where t.id = r.id
  and r.rn > 1;

create function public.detach_previous_team_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.teams
  set auth_user_id = null
  where auth_user_id = new.auth_user_id
    and id <> new.id;
  return new;
end;
$$;

-- Fires only when auth_user_id is written with a value; renames and the
-- detaching updates above (which set NULL) don't trigger it, so no recursion.
create trigger teams_detach_previous_link
  after insert or update of auth_user_id on public.teams
  for each row
  when (new.auth_user_id is not null)
  execute function public.detach_previous_team_links();
