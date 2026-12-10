begin;

create function public.remove_president(p_president_id uuid, p_successor_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  tid uuid := (select active_tournament_id from public.profiles where id = auth.uid());
  outgoing public.presidents%rowtype;
  successor public.presidents%rowtype;
begin
  if auth.uid() is null or not coalesce(app.has_admin_permission(tid, 'presidentes'), false) then
    raise exception 'Se requiere el permiso Presidentes.';
  end if;

  perform app.lock_draft_outgoing(tid);
  perform 1 from public.presidents p where p.tournament_id = tid
    and p.id in (p_president_id, p_successor_id) order by p.id for update;

  select p.* into outgoing from public.presidents p
  join public.league_members m on m.user_id = p.user_id and m.tournament_id = p.tournament_id
  where p.id = p_president_id and p.tournament_id = tid;
  if outgoing.id is null then
    raise exception 'La presidencia ya no pertenece a este torneo.';
  end if;
  if outgoing.user_id = auth.uid() or exists (
    select from public.tournament_admins a where a.user_id = outgoing.user_id and a.tournament_id = tid
  ) then
    raise exception 'Retira primero el rol administrativo de la cuenta.';
  end if;

  if p_successor_id is not null then
    select p.* into successor from public.presidents p
    join public.league_members m on m.user_id = p.user_id and m.tournament_id = p.tournament_id
    where p.id = p_successor_id and p.tournament_id = tid and p.club_id is null;
    if successor.id is null or successor.id = outgoing.id or outgoing.club_id is null then
      raise exception 'Selecciona un presidente del torneo que esté sin club.';
    end if;
  end if;

  if outgoing.club_id is not null then
    if exists (select from public.drafts d where d.tournament_id = tid and d.status in ('en_curso', 'pausado')) then
      raise exception 'Cierra el Draft antes de cambiar la presidencia.';
    end if;
    if exists (
      select from public.offers o where o.tournament_id = tid
        and (o.bidder_club_id = outgoing.club_id or o.seller_club_id = outgoing.club_id)
        and o.status in ('enviada', 'negociacion', 'aceptada', 'reservada')
    ) then
      raise exception 'Resuelve las negociaciones abiertas del club antes de cambiar la presidencia.';
    end if;

    update public.presidents set club_id = null, budget = 0 where id = outgoing.id;
    if successor.id is not null then
      update public.presidents
      set club_id = outgoing.club_id, budget = outgoing.budget, initial_budget = outgoing.initial_budget
      where id = successor.id;
      update public.squads set president_id = successor.id
      where tournament_id = tid and club_id = outgoing.club_id;
      update public.squad_players set president_id = successor.id
      where tournament_id = tid and club_id = outgoing.club_id;
    else
      delete from public.squad_players where tournament_id = tid and club_id = outgoing.club_id;
      update public.squads set president_id = null, lineup = '[]'::jsonb, lineup_updated_at = now()
      where tournament_id = tid and club_id = outgoing.club_id;
      delete from app.competition_lineups where club_id = outgoing.club_id;
    end if;
    update app.draft_outgoing set status = 'withdrawn'
    where tournament_id = tid and president_id = outgoing.id and status = 'selected';
  end if;

  delete from public.league_members where user_id = outgoing.user_id and tournament_id = tid;
  update public.profiles set active_tournament_id = null
  where id = outgoing.user_id and active_tournament_id = tid;

  perform public.audit(tid,
    case when successor.id is null then 'presidente.libre' else 'presidente.reemplazado' end,
    'presidents',
    case when successor.id is not null then outgoing.display_name || ' fue reemplazado por ' || successor.display_name || '.'
      when outgoing.club_id is not null then outgoing.display_name || ' salió del torneo y el club y sus jugadores quedaron libres.'
      else outgoing.display_name || ' salió del torneo.' end,
    outgoing.club_id);
end;
$$;

create or replace function public.remove_president(p_president_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select public.remove_president(p_president_id, null::uuid);
$$;

revoke all on function public.remove_president(uuid), public.remove_president(uuid, uuid) from public, anon;
grant execute on function public.remove_president(uuid), public.remove_president(uuid, uuid) to authenticated;

-- Historical presidencies retain their IDs for offers, draft and audit.
do $$
declare
  definition text := pg_get_functiondef('public.admin_overview()'::regprocedure);
  needle text := 'from public.presidents p where p.tournament_id = v_tid';
begin
  if strpos(definition, needle) = 0 then
    raise exception 'No se encontró la lista de presidentes en Administración.';
  end if;
  execute replace(definition, needle, needle || '
        and exists (select from public.league_members m
          where m.tournament_id = p.tournament_id and m.user_id = p.user_id)');
end;
$$;

notify pgrst, 'reload schema';
commit;
