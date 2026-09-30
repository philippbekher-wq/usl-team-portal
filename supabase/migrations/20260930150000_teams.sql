-- Clubs. Each team is linked to its Airtable record (the source of the
-- team's details and compensation figures) and to the auth user who can view it.

create extension if not exists moddatetime schema extensions;

create table public.teams (
  id              uuid primary key default gen_random_uuid(),
  airtable_rec_id text not null unique check (airtable_rec_id ~ '^rec[A-Za-z0-9]{14}$'),
  name            text not null,
  auth_user_id    uuid unique references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create trigger teams_updated_at before update on public.teams
  for each row execute procedure extensions.moddatetime(updated_at);

-- Users can only read their own team. No client writes; admins edit via the
-- dashboard / SQL, and server code uses the service role.
alter table public.teams enable row level security;

create policy "Users read their own team"
  on public.teams for select to authenticated
  using (auth_user_id = (select auth.uid()));

revoke all on public.teams from anon;

-- Initial team for the existing user (no-op if that user doesn't exist).
insert into public.teams (airtable_rec_id, name, auth_user_id)
select 'rec0did8wbhv0dqHT', 'Loudoun United FC', id
from auth.users
where email = 'philipp@lowcoding.dev'
on conflict (airtable_rec_id) do nothing;
