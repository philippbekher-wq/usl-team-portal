-- Only a graphic can be submitted as a reusable design template. Guard the
-- canonical intake RPC as well as the form and Edge Function. Existing records
-- and their recorded deadlines are not rewritten.
do $migration$
declare
  definition text;
  old_declaration constant text := $old$v_is_template  boolean := coalesce((p_payload ->> 'isTemplate')::boolean, false);$old$;
  new_declaration constant text := $new$v_is_template  boolean := coalesce(p_payload ->> 'mediaType', '') = 'graphic' and coalesce((p_payload ->> 'isTemplate')::boolean, false);$new$;
begin
  definition := pg_get_functiondef('public.approvals_create_submission(uuid,text,jsonb)'::regprocedure);
  if position(old_declaration in definition) = 0 then
    raise exception 'Unexpected intake function definition; inspect before applying the template guard';
  end if;
  execute replace(definition, old_declaration, new_declaration);
end;
$migration$;
