-- Run inside a caller-owned BEGIN/ROLLBACK transaction. No email is sent.
do $$
declare v_user uuid:=gen_random_uuid();v_audit bigint;v_count integer;
begin
  if exists(select 1 from pg_constraint c join pg_class t on t.oid=c.conrelid
    join pg_namespace n on n.oid=t.relnamespace
    where c.contype='f' and c.confrelid='auth.users'::regclass and n.nspname='public'
      and c.confdeltype in('a','r')) then
    raise exception 'A public foreign key still blocks Auth account deletion';
  end if;
  insert into auth.users(id,email,aud,role) values(v_user,'qa-auth-deletion-'||v_user||'@example.test','authenticated','authenticated');
  insert into public.approvals_review_audit(actor_id,event,entity_id,details)
    values(v_user,'qa_auth_deletion',v_user::text,'{"preserve":"history"}') returning id into v_audit;
  delete from auth.users where id=v_user;
  if exists(select 1 from public.team_portal_users where user_id=v_user) then
    raise exception 'Auth deletion did not remove the portal membership';
  end if;
  select count(*) into v_count from public.approvals_review_audit where id=v_audit and actor_id is null and details->>'preserve'='history';
  if v_count<>1 then raise exception 'Auth deletion removed or damaged review history'; end if;
end;
$$;
