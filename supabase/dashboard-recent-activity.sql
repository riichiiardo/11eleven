-- Inicio shows six events. Administration reads the full audit separately.
create index if not exists audit_by_tournament_recent
  on public.audit_log (tournament_id, created_at desc, id desc);

do $$
declare
  definition text:=pg_get_functiondef('public.tournament_state()'::regprocedure);
  updated text;
  marker constant text:='from public.audit_log a where a.tournament_id = v_tid';
begin
  if strpos(definition, 'dashboard_recent_activity')>0 then return; end if;
  updated:=replace(definition,marker,
    'from (select id,action,actor_name,detail,entity,club_id,created_at
           from public.audit_log where tournament_id=v_tid
           order by created_at desc,id desc limit 6) a /* dashboard_recent_activity */');
  if updated=definition then raise exception 'No se encontró la actividad del dashboard.'; end if;
  updated:=replace(updated,'order by a.created_at desc)', 'order by a.created_at desc,a.id desc)');
  execute updated;
end $$;
