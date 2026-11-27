-- Real intake-RPC regression with isolated fixtures. Everything is rolled back;
-- no emails, uploads or changes to existing club records are made.
begin;
set local statement_timeout = '30s';

do $test$
declare
  test_user uuid := gen_random_uuid();
  test_org uuid := gen_random_uuid();
  test_team uuid := gen_random_uuid();
  test_player uuid := gen_random_uuid();
  team_record text := 'rec'||substr(replace(gen_random_uuid()::text,'-',''),1,14);
  payload jsonb;
  summary jsonb;
  item public.approvals_submissions;
  org_track text;
begin
  insert into auth.users(id,email)
    values(test_user,'qa-mockup-'||test_user||'@example.test');
  insert into public.teams(id,airtable_rec_id,name)
    values(test_team,team_record,'QA product mockup routing');
  update public.team_portal_users set team_id=test_team,image_rights_approvals=true where user_id=test_user;
  insert into public.approvals_organizations(id,name,org_code,team_airtable_rec_id)
    values(test_org,'QA product mockup routing','Q'||upper(substr(replace(test_org::text,'-',''),1,4)),team_record);
  insert into public.approvals_players(id,airtable_rec_id,full_name,team_airtable_rec_ids)
    values(test_player,'rec'||substr(replace(test_player::text,'-',''),1,14),'QA Mockup Player',array[team_record]);

  payload := jsonb_build_object(
    'mediaType','product_mockup','productKind','neither','alreadyUsed',true,
    'isTemplate',true,'materialTypeCode','other',
    'playerIds',jsonb_build_array(test_player),
    'newSponsorNames',jsonb_build_array('Mockup QA Sponsor A','Mockup QA Sponsor B'),
    'platformControl',jsonb_build_array('club'),
    'usageChannels',jsonb_build_array('social_media'),
    'firstUseDate',current_date::text,
    'links',jsonb_build_array('https://example.test/qa-mockup.png'),
    'files','[]'::jsonb
  );
  foreach org_track in array array['standard','streamlined'] loop
    update public.approvals_organizations
      set track=org_track::public.approvals_org_track,streamlined_fee_paid=(org_track='streamlined')
      where id=test_org;
    summary := public.approvals_create_submission(test_user,'qa-mockup@example.test',
      payload||jsonb_build_object('idempotencyKey',gen_random_uuid()));
    select * into strict item from public.approvals_submissions where id=(summary->>'id')::uuid;
    if item.track<>'pre_approval' or item.already_used or item.is_template
      or (item.reply_by-item.received_at) is distinct from interval '120 hours' then
      raise exception 'Mockup must be pre-approval for % clubs, with a 120-hour deadline and no already-used/template flag',org_track;
    end if;
  end loop;

  -- The same already-used choice on an ordinary video keeps its 14-day track.
  update public.approvals_organizations set track='standard',streamlined_fee_paid=false where id=test_org;
  summary := public.approvals_create_submission(test_user,'qa-mockup@example.test',
    payload||jsonb_build_object('mediaType','video','isTemplate',false,
      'videoLengthSeconds',90,'playerTimestamps','0:12', 'idempotencyKey',gen_random_uuid()));
  select * into strict item from public.approvals_submissions where id=(summary->>'id')::uuid;
  if item.track<>'post_use' or not item.already_used or (item.reply_by-item.received_at) is distinct from interval '336 hours' then
    raise exception 'Ordinary video post-use routing changed';
  end if;
end;
$test$;

rollback;
select 'Passed: standard and Streamlined mockups require pre-approval; ordinary video retains post-use; all fixtures rolled back.' as verification;
