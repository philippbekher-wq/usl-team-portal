-- USLPA Image Rights Approvals: types, lookups and tables.
-- Additive only. Every object carries the approvals_ prefix; the matching
-- rollback is supabase/rollbacks/approvals/20261109100000_approvals_core.down.sql.
--
-- Nothing here has a foreign key to public.teams on purpose: clubs reference it
-- by Airtable record id, so existing team writes and deletes can't be affected.

-- ---------------------------------------------------------------------------
-- Picklists. Material type is a lookup table instead, because that list is
-- still open with the client and must be editable without a deploy.
-- ---------------------------------------------------------------------------
create type public.approvals_org_type as enum ('club', 'league');
create type public.approvals_org_track as enum ('standard', 'streamlined');
create type public.approvals_member_role as enum ('submitter');
create type public.approvals_verification_status as enum ('unverified', 'verified');
create type public.approvals_media_type as enum ('graphic', 'video', 'product_mockup');
create type public.approvals_product_kind as enum ('neither', 'licensed_product', 'giveaway_premium');
create type public.approvals_platform_control as enum ('club', 'league', 'third_party');
create type public.approvals_usage_channel as enum (
  'social_media',
  'website_or_app',
  'email_or_newsletter',
  'in_stadium',
  'billboards_ooh',
  'printed_materials',
  'retail_display'
);
create type public.approvals_track as enum ('pre_approval', 'post_use', 'streamlined');
create type public.approvals_status as enum (
  'received',
  'changes_requested',
  'rejected',
  'approved',
  'deemed_approved'
);
create type public.approvals_decision as enum ('approved', 'changes_requested', 'rejected');
create type public.approvals_flag as enum ('unsupported_file_type', 'template', 'product_giveaway');
create type public.approvals_counter_kind as enum ('submission', 'template');

-- ---------------------------------------------------------------------------
-- Organizations and who belongs to them
-- ---------------------------------------------------------------------------
create table public.approvals_leagues (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  created_at timestamptz not null default now()
);

insert into public.approvals_leagues (name) values
  ('USL Championship'),
  ('USL League One'),
  ('USL Super League');

create table public.approvals_organizations (
  id                   uuid primary key default gen_random_uuid(),
  org_type             public.approvals_org_type not null,
  name                 text not null,
  org_code             text not null unique check (org_code ~ '^[A-Z0-9]{2,5}$'),
  league_id            uuid references public.approvals_leagues (id),
  track                public.approvals_org_track not null default 'standard',
  streamlined_fee_paid boolean not null default false,
  -- The club's public.teams row, by its stable Airtable id. Null for the league.
  team_airtable_rec_id text unique,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint approvals_org_club_has_team
    check ((org_type = 'club') = (team_airtable_rec_id is not null))
);

create trigger approvals_organizations_updated_at
  before update on public.approvals_organizations
  for each row execute procedure extensions.moddatetime(updated_at);

insert into public.approvals_organizations (org_type, name, org_code)
values ('league', 'USL', 'USL');

-- Explicit links only: league users and any extra club submitters. A club's
-- main login is resolved live from public.teams.auth_user_id and is deliberately
-- not copied here, so Make.com reattaches apply immediately.
create table public.approvals_organization_members (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  organization_id uuid not null references public.approvals_organizations (id) on delete cascade,
  role            public.approvals_member_role not null default 'submitter',
  created_at      timestamptz not null default now()
);

create index approvals_org_members_org_idx
  on public.approvals_organization_members (organization_id);

-- ---------------------------------------------------------------------------
-- Reference data for the form
-- ---------------------------------------------------------------------------
create table public.approvals_material_types (
  code       text primary key,
  label      text not null,
  sort_order integer not null default 0,
  is_active  boolean not null default true
);

insert into public.approvals_material_types (code, label, sort_order) values
  ('sponsored_graphic', 'Sponsored graphic', 10),
  ('premium_giveaway', 'Premium / giveaway', 20),
  ('matchday_social_graphic', 'Matchday social graphic', 30),
  ('video_board_spot', 'Video board spot', 40),
  ('email_header', 'Email header', 50),
  ('flyer', 'Flyer', 60),
  ('other', 'Other', 70);

-- Lean mirror of Airtable players: names and team links only, never payroll or
-- personal fields. Players are deactivated, never deleted, so history stays valid.
create table public.approvals_players (
  id                    uuid primary key default gen_random_uuid(),
  airtable_rec_id       text not null unique,
  full_name             text not null,
  team_name             text,
  team_airtable_rec_ids text[] not null default '{}',
  is_active             boolean not null default true,
  synced_at             timestamptz not null default now()
);

create index approvals_players_team_ids_idx
  on public.approvals_players using gin (team_airtable_rec_ids);

-- One row per sync job, used as a lease so only one request refreshes at a time.
create table public.approvals_sync_state (
  key         text primary key,
  synced_at   timestamptz,
  lease_until timestamptz
);

insert into public.approvals_sync_state (key) values ('players');

create table public.approvals_sponsors (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.approvals_organizations (id) on delete cascade,
  name            text not null check (btrim(name) <> ''),
  normalized_name text generated always as (lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))) stored,
  status          public.approvals_verification_status not null default 'unverified',
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (organization_id, normalized_name)
);

create table public.approvals_affiliates (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (btrim(name) <> ''),
  normalized_name   text generated always as (lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))) stored unique,
  status            public.approvals_verification_status not null default 'unverified',
  created_by_org_id uuid references public.approvals_organizations (id) on delete set null,
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Submissions
-- ---------------------------------------------------------------------------
create table public.approvals_submissions (
  id                         uuid primary key default gen_random_uuid(),
  submission_code            text not null unique,
  organization_id            uuid not null references public.approvals_organizations (id),
  season_year                integer not null,
  org_type                   public.approvals_org_type not null,
  league_id                  uuid references public.approvals_leagues (id),
  submitted_by               uuid references auth.users (id) on delete set null,
  submitted_by_email         text not null,
  received_at                timestamptz not null default now(),

  media_type                 public.approvals_media_type not null,
  video_length_seconds       integer check (video_length_seconds > 0),
  player_timestamps          text,

  product_kind               public.approvals_product_kind not null,
  product_type               text,
  estimated_quantity         integer check (estimated_quantity > 0),
  licensee                   text,
  distribution_date          date,
  distribution_event         text,

  platform_control           public.approvals_platform_control[] not null default '{}',
  usage_channels             public.approvals_usage_channel[] not null default '{}',
  usage_other                text,
  first_use_date             date,
  run_through_date           date,

  is_template                boolean not null,
  already_used               boolean not null,
  material_type_code         text not null references public.approvals_material_types (code),

  prior_submission_id        uuid references public.approvals_submissions (id),
  version                    integer not null default 1 check (version >= 1),

  track                      public.approvals_track not null,
  reply_by                   timestamptz,
  status                     public.approvals_status not null default 'received',
  flags                      public.approvals_flag[] not null default '{}',

  idempotency_key            uuid not null,
  confirmation_email_sent_at timestamptz,

  -- Reserved for the USLPA review screens. Clubs can never write these.
  feedback_to_club           text,
  decision                   public.approvals_decision,
  decided_at                 timestamptz,
  decided_by                 uuid references auth.users (id) on delete set null,
  template_code              text unique,

  created_at                 timestamptz not null default now(),

  unique (organization_id, idempotency_key),

  -- Last line of defence behind the validation in the function and the form.
  constraint approvals_sub_video_details check (
    media_type <> 'video' or (video_length_seconds is not null and player_timestamps is not null)
  ),
  constraint approvals_sub_product_details check (
    product_kind = 'neither' or (
      product_type is not null and estimated_quantity is not null
      and licensee is not null and distribution_date is not null
    )
  ),
  constraint approvals_sub_usage_details check (
    product_kind <> 'neither' or (
      cardinality(platform_control) > 0
      and (cardinality(usage_channels) > 0 or usage_other is not null)
      and first_use_date is not null
    )
  ),
  constraint approvals_sub_preapproval_items_unused check (
    not already_used or (product_kind = 'neither' and not is_template)
  ),
  constraint approvals_sub_reply_by_matches_track check (
    (track = 'streamlined') = (reply_by is null)
  ),
  constraint approvals_sub_run_through_after_first_use check (
    run_through_date is null or first_use_date is null or run_through_date >= first_use_date
  )
);

create index approvals_submissions_org_year_idx
  on public.approvals_submissions (organization_id, season_year);
create index approvals_submissions_reply_by_idx
  on public.approvals_submissions (reply_by) where reply_by is not null;
create index approvals_submissions_status_idx on public.approvals_submissions (status);
create index approvals_submissions_prior_idx
  on public.approvals_submissions (prior_submission_id) where prior_submission_id is not null;

create table public.approvals_submission_sponsors (
  submission_id uuid not null references public.approvals_submissions (id) on delete cascade,
  sponsor_id    uuid not null references public.approvals_sponsors (id),
  primary key (submission_id, sponsor_id)
);
create index approvals_submission_sponsors_sponsor_idx
  on public.approvals_submission_sponsors (sponsor_id);

-- Name snapshots keep old submissions accurate after a rename or a transfer.
create table public.approvals_submission_players (
  submission_id        uuid not null references public.approvals_submissions (id) on delete cascade,
  player_id            uuid not null references public.approvals_players (id),
  player_name_snapshot text not null,
  team_name_snapshot   text,
  primary key (submission_id, player_id)
);
create index approvals_submission_players_player_idx
  on public.approvals_submission_players (player_id);

create table public.approvals_submission_affiliates (
  submission_id uuid not null references public.approvals_submissions (id) on delete cascade,
  affiliate_id  uuid not null references public.approvals_affiliates (id),
  primary key (submission_id, affiliate_id)
);
create index approvals_submission_affiliates_affiliate_idx
  on public.approvals_submission_affiliates (affiliate_id);

create table public.approvals_submission_files (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null references public.approvals_submissions (id) on delete cascade,
  storage_path   text unique,
  file_name      text,
  mime_type      text,
  size_bytes     bigint,
  external_url   text,
  is_unsupported boolean not null default false,
  created_at     timestamptz not null default now(),
  constraint approvals_file_is_upload_or_link check ((storage_path is not null) <> (external_url is not null)),
  constraint approvals_file_upload_has_name check (storage_path is null or file_name is not null)
);
create index approvals_submission_files_submission_idx
  on public.approvals_submission_files (submission_id);

create table public.approvals_year_end_batches (
  id                         uuid primary key default gen_random_uuid(),
  organization_id            uuid not null references public.approvals_organizations (id),
  season_year                integer not null,
  folder_url                 text not null,
  index_file_path            text not null,
  index_file_name            text not null,
  submitted_by               uuid references auth.users (id) on delete set null,
  submitted_by_email         text not null,
  submitted_at               timestamptz not null default now(),
  idempotency_key            uuid not null,
  confirmation_email_sent_at timestamptz,
  unique (organization_id, idempotency_key)
);
create index approvals_year_end_batches_org_year_idx
  on public.approvals_year_end_batches (organization_id, season_year);

create table public.approvals_id_counters (
  organization_id uuid not null references public.approvals_organizations (id) on delete cascade,
  season_year     integer not null,
  kind            public.approvals_counter_kind not null,
  last_value      integer not null,
  primary key (organization_id, season_year, kind)
);
