-- A product mockup always needs pre-approval, even if productKind is Neither
-- or the organization is Streamlined. Preserve historical submissions.
do $migration$
declare
  definition text;
  old_condition constant text := $old$if v_product_kind <> 'neither' or v_is_template then$old$;
  new_condition constant text := $new$if v_product_kind <> 'neither' or v_is_template or (p_payload ->> 'mediaType') = 'product_mockup' then$new$;
begin
  definition := pg_get_functiondef('public.approvals_create_submission(uuid,text,jsonb)'::regprocedure);
  if (length(definition) - length(replace(definition, old_condition, ''))) / length(old_condition) <> 2 then
    raise exception 'Unexpected intake function definition; inspect before applying the mockup rule';
  end if;
  -- Guard both the stored already-used answer and track/deadline selection.
  execute replace(definition, old_condition, new_condition);
end;
$migration$;
