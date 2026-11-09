-- USLPA Image Rights Approvals: server-side logic.
-- Rollback: supabase/rollbacks/approvals/20261109100100_approvals_functions.down.sql.
--
-- The write functions run as security definer and only the service role may call
-- them, so the Edge Function is the single way in. It passes the user id it
-- verified from the JWT; the organization is always derived from that user and
-- never accepted from the request.

-- ---------------------------------------------------------------------------
-- Who is this user?
-- ---------------------------------------------------------------------------
-- An explicit member row wins (league users, extra submitters); otherwise the
-- club comes live from public.teams.auth_user_id. Mirrors the "most recently
-- updated link wins" rule in supabase/functions/_shared/team.ts.
create function public.approvals_org_id_for_user(p_user_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select m.organization_id
       from public.approvals_organization_members m
      where m.user_id = p_user_id),
    (select o.id
       from public.teams t
       join public.approvals_organizations o on o.team_airtable_rec_id = t.airtable_rec_id
      where t.auth_user_id = p_user_id
      order by t.updated_at desc
      limit 1)
  );
$$;

-- Helpers for RLS policies; they only ever answer about the caller.
create function public.approvals_current_org_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select public.approvals_org_id_for_user((select auth.uid()));
$$;

create function public.approvals_current_org_code()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select o.org_code
    from public.approvals_organizations o
   where o.id = public.approvals_org_id_for_user((select auth.uid()));
$$;

-- ---------------------------------------------------------------------------
-- Everything the Edge Function needs after a commit: the confirmation screen,
-- the file moves and the email.
-- ---------------------------------------------------------------------------
create function public.approvals_submission_summary(p_submission_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'submissionCode', s.submission_code,
    'seasonYear', s.season_year,
    'receivedAt', s.received_at,
    'replyBy', s.reply_by,
    'track', s.track,
    'status', s.status,
    'version', s.version,
    'flags', to_jsonb(s.flags),
    'mediaType', s.media_type,
    'isTemplate', s.is_template,
    'submittedByEmail', s.submitted_by_email,
    'confirmationEmailSentAt', s.confirmation_email_sent_at,
    'orgCode', o.org_code,
    'orgName', o.name,
    'materialTypeLabel', mt.label,
    'sponsors', coalesce((
      select jsonb_agg(sp.name order by sp.name)
        from public.approvals_submission_sponsors ss
        join public.approvals_sponsors sp on sp.id = ss.sponsor_id
       where ss.submission_id = s.id), '[]'::jsonb),
    'players', coalesce((
      select jsonb_agg(sp.player_name_snapshot order by sp.player_name_snapshot)
        from public.approvals_submission_players sp
       where sp.submission_id = s.id), '[]'::jsonb),
    'files', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', f.id,
               'storagePath', f.storage_path,
               'fileName', f.file_name,
               'isUnsupported', f.is_unsupported
             ) order by f.created_at, f.id)
        from public.approvals_submission_files f
       where f.submission_id = s.id and f.storage_path is not null), '[]'::jsonb)
  )
  from public.approvals_submissions s
  join public.approvals_organizations o on o.id = s.organization_id
  join public.approvals_material_types mt on mt.code = s.material_type_code
  where s.id = p_submission_id;
$$;

-- ---------------------------------------------------------------------------
-- Create a submission: one transaction, all or nothing.
-- Business failures raise a short code as the message (errcode P0001), which the
-- Edge Function maps to a field error.
-- ---------------------------------------------------------------------------
create function public.approvals_create_submission(
  p_user_id    uuid,
  p_user_email text,
  p_payload    jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
-- Fixed so "+ 5 days" is always exactly 5 × 24 hours, whatever the session says.
set timezone = 'UTC'
as $$
declare
  -- Deadlines are calendar days, weekends and holidays included (CBA Article 15.I).
  c_preapproval_days constant integer := 5;
  c_post_use_days    constant integer := 14;
  -- The season year follows US time, so Dec 31 evening doesn't land in next year.
  c_season_tz        constant text := 'America/New_York';

  v_org          public.approvals_organizations;
  v_org_id       uuid;
  v_key          uuid := (p_payload ->> 'idempotencyKey')::uuid;
  v_existing     uuid;
  v_received     timestamptz := now();
  v_year         integer;

  v_product_kind public.approvals_product_kind := (p_payload ->> 'productKind')::public.approvals_product_kind;
  v_is_template  boolean := coalesce((p_payload ->> 'isTemplate')::boolean, false);
  v_already_used boolean := coalesce((p_payload ->> 'alreadyUsed')::boolean, false);
  v_platforms    public.approvals_platform_control[];
  v_channels     public.approvals_usage_channel[];

  v_sponsor_ids   uuid[];
  v_affiliate_ids uuid[];
  v_player_ids    uuid[];
  v_new_id        uuid;
  v_name          text;

  v_prior_id      uuid;
  v_version       integer := 1;
  v_track         public.approvals_track;
  v_reply_by      timestamptz;
  v_flags         public.approvals_flag[] := '{}';
  v_seq           integer;
  v_code          text;
  v_submission_id uuid;
  v_file_count    integer;
  v_link_count    integer;
begin
  -- 1. Who is submitting?
  v_org_id := public.approvals_org_id_for_user(p_user_id);
  if v_org_id is null then
    raise exception 'org_not_provisioned' using errcode = 'P0001';
  end if;
  select * into strict v_org from public.approvals_organizations where id = v_org_id;

  -- 2. Double-submit protection: the same key always returns the same row.
  perform pg_advisory_xact_lock(hashtextextended(v_org.id::text || ':' || v_key::text, 0));
  select id into v_existing
    from public.approvals_submissions
   where organization_id = v_org.id and idempotency_key = v_key;
  if found then
    return jsonb_build_object('replayed', true) || public.approvals_submission_summary(v_existing);
  end if;

  v_year := extract(year from v_received at time zone c_season_tz)::integer;

  -- 3. Rules that need the database. Field-level rules ran in the Edge Function.
  if v_product_kind <> 'neither' or v_is_template then
    v_already_used := false;
  end if;

  select coalesce(array_agg(value::public.approvals_platform_control), '{}')
    into v_platforms from jsonb_array_elements_text(coalesce(p_payload -> 'platformControl', '[]'));
  select coalesce(array_agg(value::public.approvals_usage_channel), '{}')
    into v_channels from jsonb_array_elements_text(coalesce(p_payload -> 'usageChannels', '[]'));

  v_file_count := jsonb_array_length(coalesce(p_payload -> 'files', '[]'));
  v_link_count := jsonb_array_length(coalesce(p_payload -> 'links', '[]'));
  if v_file_count + v_link_count = 0 then
    raise exception 'files_required' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.approvals_material_types
     where code = p_payload ->> 'materialTypeCode' and is_active
  ) then
    raise exception 'material_type_invalid' using errcode = 'P0001';
  end if;

  -- Revision: must exist and belong to this organization.
  if nullif(btrim(coalesce(p_payload ->> 'revisionOf', '')), '') is not null then
    select id, version + 1 into v_prior_id, v_version
      from public.approvals_submissions
     where submission_code = upper(btrim(p_payload ->> 'revisionOf'))
       and organization_id = v_org.id;
    if not found then
      raise exception 'revision_not_found' using errcode = 'P0001';
    end if;
  end if;

  -- Players: real, active rows, and on this club's roster unless it's the league.
  select coalesce(array_agg(distinct value::uuid), '{}')
    into v_player_ids from jsonb_array_elements_text(coalesce(p_payload -> 'playerIds', '[]'));
  if cardinality(v_player_ids) = 0 then
    raise exception 'players_required' using errcode = 'P0001';
  end if;
  if (
    select count(*) from public.approvals_players p
     where p.id = any(v_player_ids)
       and p.is_active
       and (v_org.org_type = 'league' or v_org.team_airtable_rec_id = any(p.team_airtable_rec_ids))
  ) <> cardinality(v_player_ids) then
    raise exception 'players_invalid' using errcode = 'P0001';
  end if;

  -- Sponsors: existing ones must belong to this organization.
  select coalesce(array_agg(distinct value::uuid), '{}')
    into v_sponsor_ids from jsonb_array_elements_text(coalesce(p_payload -> 'sponsorIds', '[]'));
  if (
    select count(*) from public.approvals_sponsors s
     where s.id = any(v_sponsor_ids) and s.organization_id = v_org.id
  ) <> cardinality(v_sponsor_ids) then
    raise exception 'sponsors_invalid' using errcode = 'P0001';
  end if;

  -- New sponsors: trimmed, case-insensitive match first, otherwise create as
  -- Unverified. Sorted so concurrent submits can't deadlock on the unique index.
  for v_name in
    select regexp_replace(btrim(value), '\s+', ' ', 'g') as clean
      from jsonb_array_elements_text(coalesce(p_payload -> 'newSponsorNames', '[]'))
     where btrim(value) <> ''
     order by clean
  loop
    insert into public.approvals_sponsors (organization_id, name, created_by)
    values (v_org.id, v_name, p_user_id)
    on conflict (organization_id, normalized_name) do nothing
    returning id into v_new_id;
    if v_new_id is null then
      select id into strict v_new_id from public.approvals_sponsors
       where organization_id = v_org.id and normalized_name = lower(v_name);
    end if;
    v_sponsor_ids := array_append(v_sponsor_ids, v_new_id);
    v_new_id := null;
  end loop;
  select coalesce(array_agg(distinct x), '{}') into v_sponsor_ids from unnest(v_sponsor_ids) x;

  if cardinality(v_sponsor_ids) = 0 then
    raise exception 'sponsors_required' using errcode = 'P0001';
  end if;
  if v_is_template and cardinality(v_sponsor_ids) <> 1 then
    raise exception 'template_one_sponsor' using errcode = 'P0001';
  end if;

  -- Affiliates apply only when a third party controls the platform.
  v_affiliate_ids := '{}';
  if v_product_kind = 'neither' and 'third_party' = any(v_platforms) then
    select coalesce(array_agg(distinct value::uuid), '{}')
      into v_affiliate_ids from jsonb_array_elements_text(coalesce(p_payload -> 'affiliateIds', '[]'));
    if (
      select count(*) from public.approvals_affiliates a
       where a.id = any(v_affiliate_ids)
         and (a.status = 'verified' or a.created_by_org_id = v_org.id)
    ) <> cardinality(v_affiliate_ids) then
      raise exception 'affiliates_invalid' using errcode = 'P0001';
    end if;

    for v_name in
      select regexp_replace(btrim(value), '\s+', ' ', 'g') as clean
        from jsonb_array_elements_text(coalesce(p_payload -> 'newAffiliateNames', '[]'))
       where btrim(value) <> ''
       order by clean
    loop
      insert into public.approvals_affiliates (name, created_by_org_id)
      values (v_name, v_org.id)
      on conflict (normalized_name) do nothing
      returning id into v_new_id;
      if v_new_id is null then
        select id into strict v_new_id from public.approvals_affiliates
         where normalized_name = lower(v_name);
      end if;
      v_affiliate_ids := array_append(v_affiliate_ids, v_new_id);
      v_new_id := null;
    end loop;
    select coalesce(array_agg(distinct x), '{}') into v_affiliate_ids from unnest(v_affiliate_ids) x;

    if cardinality(v_affiliate_ids) = 0 then
      raise exception 'affiliates_required' using errcode = 'P0001';
    end if;
  end if;

  -- 4. Track, in the order the spec defines (section 7.3).
  if v_product_kind <> 'neither' or v_is_template then
    v_track := 'pre_approval';
  elsif v_org.track = 'streamlined' then
    v_track := 'streamlined';
  elsif not v_already_used then
    v_track := 'pre_approval';
  else
    v_track := 'post_use';
  end if;

  -- 5. Reply-by. Revisions start a new clock from this moment.
  v_reply_by := case v_track
    when 'pre_approval' then v_received + make_interval(days => c_preapproval_days)
    when 'post_use'     then v_received + make_interval(days => c_post_use_days)
    else null
  end;

  -- 6. Flags.
  if v_is_template then
    v_flags := array_append(v_flags, 'template'::public.approvals_flag);
  end if;
  if v_product_kind <> 'neither' then
    v_flags := array_append(v_flags, 'product_giveaway'::public.approvals_flag);
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_payload -> 'files', '[]')) f
     where (f ->> 'isUnsupported')::boolean
  ) then
    v_flags := array_append(v_flags, 'unsupported_file_type'::public.approvals_flag);
  end if;

  -- 7. Allocate the ID last, so failed validation never burns a number. The row
  -- lock from the upsert serialises concurrent submits per org, year and kind,
  -- and a rollback hands the number back. Padding grows past 999 because lpad
  -- alone would truncate 1000 to 100.
  insert into public.approvals_id_counters (organization_id, season_year, kind, last_value)
  values (v_org.id, v_year, 'submission', 1)
  on conflict (organization_id, season_year, kind)
  do update set last_value = public.approvals_id_counters.last_value + 1
  returning last_value into v_seq;

  v_code := format(
    '%s-%s-%s',
    v_org.org_code,
    v_year,
    lpad(v_seq::text, greatest(3, length(v_seq::text)), '0')
  );

  -- 8. Write it all.
  insert into public.approvals_submissions (
    submission_code, organization_id, season_year, org_type, league_id,
    submitted_by, submitted_by_email, received_at,
    media_type, video_length_seconds, player_timestamps,
    product_kind, product_type, estimated_quantity, licensee, distribution_date, distribution_event,
    platform_control, usage_channels, usage_other, first_use_date, run_through_date,
    is_template, already_used, material_type_code,
    prior_submission_id, version, track, reply_by, status, flags, idempotency_key
  ) values (
    v_code, v_org.id, v_year, v_org.org_type, v_org.league_id,
    p_user_id, p_user_email, v_received,
    (p_payload ->> 'mediaType')::public.approvals_media_type,
    (p_payload ->> 'videoLengthSeconds')::integer,
    p_payload ->> 'playerTimestamps',
    v_product_kind,
    p_payload ->> 'productType',
    (p_payload ->> 'estimatedQuantity')::integer,
    p_payload ->> 'licensee',
    (p_payload ->> 'distributionDate')::date,
    p_payload ->> 'distributionEvent',
    v_platforms, v_channels,
    p_payload ->> 'usageOther',
    (p_payload ->> 'firstUseDate')::date,
    (p_payload ->> 'runThroughDate')::date,
    v_is_template, v_already_used,
    p_payload ->> 'materialTypeCode',
    v_prior_id, v_version, v_track, v_reply_by, 'received', v_flags, v_key
  )
  returning id into v_submission_id;

  insert into public.approvals_submission_sponsors (submission_id, sponsor_id)
  select v_submission_id, x from unnest(v_sponsor_ids) x;

  insert into public.approvals_submission_affiliates (submission_id, affiliate_id)
  select v_submission_id, x from unnest(v_affiliate_ids) x;

  insert into public.approvals_submission_players (submission_id, player_id, player_name_snapshot, team_name_snapshot)
  select v_submission_id, p.id, p.full_name, p.team_name
    from public.approvals_players p
   where p.id = any(v_player_ids);

  insert into public.approvals_submission_files (submission_id, storage_path, file_name, mime_type, size_bytes, is_unsupported)
  select v_submission_id,
         f ->> 'storagePath',
         f ->> 'fileName',
         f ->> 'mimeType',
         (f ->> 'sizeBytes')::bigint,
         (f ->> 'isUnsupported')::boolean
    from jsonb_array_elements(coalesce(p_payload -> 'files', '[]')) f;

  insert into public.approvals_submission_files (submission_id, external_url)
  select v_submission_id, value
    from jsonb_array_elements_text(coalesce(p_payload -> 'links', '[]'));

  return jsonb_build_object('replayed', false) || public.approvals_submission_summary(v_submission_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Year-end batch: streamlined organizations only.
-- ---------------------------------------------------------------------------
create function public.approvals_create_year_end_batch(
  p_user_id    uuid,
  p_user_email text,
  p_payload    jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  c_season_tz constant text := 'America/New_York';
  v_org       public.approvals_organizations;
  v_org_id    uuid;
  v_key       uuid := (p_payload ->> 'idempotencyKey')::uuid;
  v_batch     public.approvals_year_end_batches;
  v_replayed  boolean := false;
begin
  v_org_id := public.approvals_org_id_for_user(p_user_id);
  if v_org_id is null then
    raise exception 'org_not_provisioned' using errcode = 'P0001';
  end if;
  select * into strict v_org from public.approvals_organizations where id = v_org_id;

  if v_org.track <> 'streamlined' then
    raise exception 'not_streamlined' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_org.id::text || ':' || v_key::text, 0));
  select * into v_batch
    from public.approvals_year_end_batches
   where organization_id = v_org.id and idempotency_key = v_key;

  if found then
    v_replayed := true;
  else
    insert into public.approvals_year_end_batches (
      organization_id, season_year, folder_url, index_file_path, index_file_name,
      submitted_by, submitted_by_email, idempotency_key
    ) values (
      v_org.id,
      extract(year from now() at time zone c_season_tz)::integer,
      p_payload ->> 'folderUrl',
      p_payload ->> 'indexFilePath',
      p_payload ->> 'indexFileName',
      p_user_id, p_user_email, v_key
    )
    returning * into v_batch;
  end if;

  return jsonb_build_object(
    'replayed', v_replayed,
    'id', v_batch.id,
    'seasonYear', v_batch.season_year,
    'submittedAt', v_batch.submitted_at,
    'folderUrl', v_batch.folder_url,
    'indexFilePath', v_batch.index_file_path,
    'indexFileName', v_batch.index_file_name,
    'submittedByEmail', v_batch.submitted_by_email,
    'confirmationEmailSentAt', v_batch.confirmation_email_sent_at,
    'orgCode', v_org.org_code,
    'orgName', v_org.name
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Player mirror refresh: at most one runner at a time, and only when stale.
-- ---------------------------------------------------------------------------
create function public.approvals_acquire_player_sync(p_max_age interval)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.approvals_sync_state
     set lease_until = now() + interval '5 minutes'
   where key = 'players'
     and (lease_until is null or lease_until < now())
     and (synced_at is null or synced_at < now() - p_max_age);
  return found;
end;
$$;

-- ---------------------------------------------------------------------------
-- Abandoned staged uploads, swept on that organization's next submit.
-- ---------------------------------------------------------------------------
create function public.approvals_stale_staged_paths(p_org_code text, p_older_than interval)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
    from storage.objects o
   where o.bucket_id = 'approvals'
     and (storage.foldername(o.name))[1] = p_org_code
     and (storage.foldername(o.name))[3] = '_staging'
     and o.created_at < now() - p_older_than;
$$;

-- ---------------------------------------------------------------------------
-- Functions are executable by PUBLIC by default; close that explicitly.
-- ---------------------------------------------------------------------------
revoke all on function public.approvals_org_id_for_user(uuid) from public, anon, authenticated;
revoke all on function public.approvals_current_org_id() from public, anon;
revoke all on function public.approvals_current_org_code() from public, anon;
revoke all on function public.approvals_submission_summary(uuid) from public, anon, authenticated;
revoke all on function public.approvals_create_submission(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.approvals_create_year_end_batch(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.approvals_acquire_player_sync(interval) from public, anon, authenticated;
revoke all on function public.approvals_stale_staged_paths(text, interval) from public, anon, authenticated;

grant execute on function public.approvals_current_org_id() to authenticated, service_role;
grant execute on function public.approvals_current_org_code() to authenticated, service_role;
grant execute on function public.approvals_org_id_for_user(uuid) to service_role;
grant execute on function public.approvals_submission_summary(uuid) to service_role;
grant execute on function public.approvals_create_submission(uuid, text, jsonb) to service_role;
grant execute on function public.approvals_create_year_end_batch(uuid, text, jsonb) to service_role;
grant execute on function public.approvals_acquire_player_sync(interval) to service_role;
grant execute on function public.approvals_stale_staged_paths(text, interval) to service_role;
