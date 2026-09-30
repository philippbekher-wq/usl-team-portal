-- Let admin workflows (Make.com) reattach a login to a different team without
-- tripping a unique constraint. One team per login is still the intent; the
-- workflows enforce it, and the portal uses the most recently linked team.

alter table public.teams drop constraint teams_auth_user_id_key;

create index teams_auth_user_id_idx on public.teams (auth_user_id);
