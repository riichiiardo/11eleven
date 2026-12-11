begin;

-- Assigned squads already use squad_player_json. Include catalogue positions
-- in the fallback response for clubs whose squad has not been created.
do $$
declare
  definition text := pg_get_functiondef('public.team_squad(uuid)'::regprocedure);
  marker text := $marker$'position', pl.position, 'group', pl."group", 'ovr', pl.ovr,$marker$;
begin
  if strpos(definition, marker) = 0 then
    raise exception 'No se encontró la posición en la consulta de plantilla.';
  end if;
  execute replace(definition, marker, marker ||
    $positions$ 'positions', case when jsonb_typeof(pl.source_record->'positions') = 'array'
      then pl.source_record->'positions' end,$positions$);
end $$;

notify pgrst, 'reload schema';
commit;
