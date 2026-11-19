do $migration$
declare
  definition text;
  guarded_declaration constant text := $guarded$v_is_template  boolean := coalesce(p_payload ->> 'mediaType', '') = 'graphic' and coalesce((p_payload ->> 'isTemplate')::boolean, false);$guarded$;
  original_declaration constant text := $original$v_is_template  boolean := coalesce((p_payload ->> 'isTemplate')::boolean, false);$original$;
begin
  definition := pg_get_functiondef('public.approvals_create_submission(uuid,text,jsonb)'::regprocedure);
  if position(guarded_declaration in definition) = 0 then
    raise exception 'Unexpected intake function definition; inspect before reverting the template guard';
  end if;
  execute replace(definition, guarded_declaration, original_declaration);
end;
$migration$;
