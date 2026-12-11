begin;

create function public.admin_exclude_universe_club(p_club uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  tid uuid := app.require_admin_permission('configuracion');
  club_name text;
begin
  perform app.lock_draft_outgoing(tid);
  select c.name into club_name from public.clubs c
    where c.id = p_club and c.tournament_id = tid and c.in_universe for update;
  if not found then
    raise exception 'El club no está en el universo activo.';
  end if;
  if exists (select from public.presidents p where p.club_id = p_club) then
    raise exception 'El club aún tiene presidente. Gestiona esa presidencia antes de quitar el club.';
  end if;
  if exists (select from public.drafts d where d.tournament_id = tid and d.status in ('en_curso', 'pausado')) then
    raise exception 'Cierra el Draft antes de retirar un club.';
  end if;
  if exists (
    select from app.competition_teams t
    join app.universe_competitions c on c.id = t.competition_id
    where t.club_id = p_club and t.current_participant and c.tournament_id = tid and not c.archived
  ) then
    raise exception 'Retira sus inscripciones en Plantillas, en Competiciones por equipo, antes de quitar el club.';
  end if;
  if exists (
    select from public.fixtures f where f.tournament_id = tid
      and (f.home_club_id = p_club or f.away_club_id = p_club) and f.status <> 'jugado'
  ) then
    raise exception 'El club tiene partidos pendientes en el calendario.';
  end if;
  if exists (
    select from public.offers o where o.tournament_id = tid
      and (o.bidder_club_id = p_club or o.seller_club_id = p_club)
      and o.status in ('enviada', 'negociacion', 'aceptada', 'reservada')
  ) then
    raise exception 'El club tiene negociaciones abiertas.';
  end if;

  update public.clubs set in_universe = false where id = p_club;
  perform public.audit(tid, 'universo.club_retirado', 'clubs', club_name, p_club);
end;
$$;

revoke all on function public.admin_exclude_universe_club(uuid) from public, anon;
grant execute on function public.admin_exclude_universe_club(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
