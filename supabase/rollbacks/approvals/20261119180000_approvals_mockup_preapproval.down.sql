do $migration$
declare
  definition text;
  guarded_condition constant text := $guarded$if v_product_kind <> 'neither' or v_is_template or (p_payload ->> 'mediaType') = 'product_mockup' then$guarded$;
  original_condition constant text := $original$if v_product_kind <> 'neither' or v_is_template then$original$;
begin
  definition := pg_get_functiondef('public.approvals_create_submission(uuid,text,jsonb)'::regprocedure);
  if (length(definition) - length(replace(definition, guarded_condition, ''))) / length(guarded_condition) <> 2 then
    raise exception 'Unexpected intake function definition; inspect before reverting the mockup rule';
  end if;
  execute replace(definition, guarded_condition, original_condition);
end;
$migration$;
