-- Preserve the installed turn, replacement, budget and squad rules.
do $migration$
declare
  definition text := pg_get_functiondef('public.draft_pick(uuid)'::regprocedure);
  previous_guard text := $old$if v_turn <> public.my_president_id(v_tid) then raise exception 'No es tu turno.'; end if;
  select * into v_me from public.presidents where id = v_turn;$old$;
  president_guard text := $new$select p.* into v_me
  from public.presidents p
  where p.id = v_turn
    and p.tournament_id = v_tid
    and p.user_id = auth.uid()
  for update;
  if not found then
    raise exception 'No es tu turno.' using errcode = '42501';
  end if;$new$;
begin
  if strpos(definition, president_guard) > 0 then
    return;
  end if;
  if regexp_count(definition, 'if v_turn <> public.my_president_id') <> 1
     or strpos(definition, previous_guard) = 0 then
    raise exception 'Validación de turno inesperada en draft_pick(uuid)';
  end if;
  execute replace(definition, previous_guard, president_guard);
end;
$migration$;
