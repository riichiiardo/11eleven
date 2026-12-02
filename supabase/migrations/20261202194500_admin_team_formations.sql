create or replace function public.admin_team_formations(p_club_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  tournament uuid;
begin
  select p.active_tournament_id into tournament
  from public.profiles p where p.id = auth.uid();

  if auth.uid() is null or tournament is null or not app.is_admin(tournament) then
    raise exception using errcode = '42501', message = 'Solo Administración puede consultar formaciones de otros clubes.';
  end if;

  if not exists (
    select 1 from public.clubs c where c.id = p_club_id and c.tournament_id = tournament
  ) then
    raise exception using errcode = '42501', message = 'El club no pertenece al universo activo.';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id,
      'name', o.name,
      'ruleId', o.rule_id,
      'lineup', case when l.club_id is not null then
        jsonb_build_object('formation', l.formation, 'slots', l.slots)
      end,
      'bench', coalesce(l.bench, '{}'::uuid[])
    ) order by o.name, o.id), '[]'::jsonb)
    from app.club_formation_options(tournament, p_club_id) o
    left join app.competition_lineups l
      on l.club_id = p_club_id and l.competition_id = o.id
  );
end;
$$;

revoke all on function public.admin_team_formations(uuid) from public, anon;
grant execute on function public.admin_team_formations(uuid) to authenticated;
