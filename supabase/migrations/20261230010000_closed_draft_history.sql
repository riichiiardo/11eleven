-- Recover only this closed cycle. Keep turn picks separate from historical events.
create or replace function app.closed_draft_history(d public.drafts)
returns jsonb language sql stable security invoker set search_path = pg_catalog as $$
  with deals as (
    select o.* from public.offers o
    where o.tournament_id=d.tournament_id and o.prelist_cycle_id=d.outgoing_cycle_id
      and o.status='ejecutada' and o.executed_at is not null and o.agreed_at<=d.closed_at
  ), entries as (
    select o.id::text || ':' || x.ord as key, o.executed_at as happened,
      pl.name as player, c.name as club, 'Acuerdo reservado' as source
    from deals o
    cross join lateral unnest(o.requested_player_ids || o.offered_player_ids) with ordinality x(pid,ord)
    left join public.players pl on pl.id=x.pid
    left join public.clubs c on c.id=case when x.ord<=cardinality(o.requested_player_ids)
      then o.bidder_club_id else o.seller_club_id end
    union all
    select a.id::text, a.created_at, split_part(a.detail,' · ',1), c.name, 'Alta administrativa'
    from public.audit_log a left join public.clubs c on c.id=a.club_id
    where a.tournament_id=d.tournament_id and a.action='admin.plantilla.add'
      and a.created_at between d.started_at and d.closed_at
      and split_part(a.detail,' · ',2)=a.club_id::text
  )
  select jsonb_build_object('agreements',(select count(*) from deals),
    'entries',coalesce(jsonb_agg(jsonb_build_object(
      'id', key,'playerName',coalesce(player,'Jugador sin ficha'),
      'clubName',coalesce(club,'Club sin asignar'),'source',source,
      'pickedAt',extract(epoch from happened)*1000
    ) order by happened,key),'[]'::jsonb))
  from entries
$$;
revoke all on function app.closed_draft_history(public.drafts) from public, anon, authenticated;

do $migration$
declare
  original text := pg_get_functiondef('public.draft_check()'::regprocedure);
  marker text := $m$'summary', public.draft_summary_json(v_tid, v_me.id),$m$;
  extra text := $m$
    'archive', case when v_d.id='0d845731-1427-48c9-9a83-e387bde209eb' and v_d.status='cerrado'
      and v_d.outgoing_cycle_id='c232bbaa-c5ba-46d4-8b60-86dff2514d56'
      and not exists (select 1 from public.draft_picks dp where dp.draft_id=v_d.id)
      then app.closed_draft_history(v_d) end,$m$;
  report jsonb;
begin
  select app.closed_draft_history(d) into strict report from public.drafts d
    where d.id='0d845731-1427-48c9-9a83-e387bde209eb' and d.status='cerrado';
  if jsonb_array_length(report->'entries')<>37 or report->>'agreements'<>'12' then
    raise exception 'Unexpected draft totals';
  end if;
  if strpos(original,marker)=0 then raise exception 'Unexpected draft_check definition'; end if;
  if strpos(original,'app.closed_draft_history')=0 then
    execute replace(original,marker,marker || extra);
  end if;
end $migration$;

