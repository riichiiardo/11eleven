-- Show reservations to the principal without exposing other clubs' terms to delegated roles.
do $migration$
declare
  definition text := pg_get_functiondef('public.admin_overview()'::regprocedure);
  marker text := $m$'reserved', '[]'::jsonb, 'recent'$m$;
begin
  if position(marker in definition) > 0 then
    execute replace(definition, marker, $m$'reserved', case when app.is_admin(v_tid) then
      coalesce((select jsonb_agg(public.offer_json(o) order by o.agreed_at desc, o.id)
        from public.offers o where o.tournament_id=v_tid and o.status='reservada'
        and o.executed_at is null), '[]'::jsonb)
      else '[]'::jsonb end, 'recent'$m$);
  elsif position('o.agreed_at desc, o.id' in definition) = 0 then
    raise exception 'Revisa la definición de admin_overview antes de instalar las reservas.';
  end if;
end $migration$;

create or replace function public.admin_reverse_reserved_offer(p_offer_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  tid uuid;
  target public.offers%rowtype;
begin
  select active_tournament_id into tid from public.profiles where id=auth.uid();
  if auth.uid() is null or tid is null or not coalesce(app.is_admin(tid),false) then
    raise exception 'Solo el administrador principal puede reversar un acuerdo.';
  end if;

  -- Use the same lock order as individual and batch settlement.
  perform app.lock_draft_outgoing(tid);
  update public.offers
    set status='cancelada', updated_at=now()
    where id=p_offer_id and tournament_id=tid and status='reservada' and executed_at is null
    returning * into target;
  if not found then
    raise exception 'El acuerdo ya no está reservado en este torneo. Actualiza la lista.';
  end if;
  perform public.audit(tid, 'oferta.cancelada', 'offers',
    'Reserva reversada por Administración · ' || target.id::text, target.seller_club_id);
  return target.id;
end $$;
revoke all on function public.admin_reverse_reserved_offer(uuid) from public, anon;
grant execute on function public.admin_reverse_reserved_offer(uuid) to authenticated;
