set local lock_timeout='3s';

-- A single indexed lookup supplies both values for each player while keeping
-- the live catalog, sold status, and existing JSON properties intact.
do $$
declare definition text; source text; called text;
begin
  for called in select unnest(array['public.team_squad(uuid)','public.squad_player_json(public.squad_players)'])
  loop
    definition:=pg_get_functiondef(called::regprocedure);
    source:=case when called like 'public.team_squad%' then
      'from public.active_catalog_players pl where pl.real_club = v_club.name'
      else 'from public.active_catalog_players pl where pl.id = sp.player_id' end;
    if strpos(definition,source)=0
      or strpos(definition,'(select h.ovr_delta from public.player_stat_history')=0
      or strpos(definition,'(select h.value_delta from public.player_stat_history')=0 then
      raise exception 'No se reconoció la lectura de historial en %',called;
    end if;
    definition:=replace(definition,'(select h.ovr_delta from public.player_stat_history h where h.player_id = pl.id order by h.recorded_at desc limit 1)','latest.ovr_delta');
    definition:=replace(definition,'(select h.value_delta from public.player_stat_history h where h.player_id = pl.id order by h.recorded_at desc limit 1)','latest.value_delta');
    execute replace(definition,source,replace(source,'pl where',
      'pl left join lateral (
        select h.ovr_delta,h.value_delta from public.player_stat_history h
        where h.player_id=pl.id order by h.recorded_at desc limit 1
      ) latest on true where'));
  end loop;
end $$;

-- Private channels carry invalidation signals without identifiers or content.
create or replace function public.can_receive_eleven_event(topic_name text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select from public.profiles f where f.id=auth.uid()
      and public.is_member(f.active_tournament_id)
      and topic_name in (
        'eleven:universe:'||f.active_tournament_id,
        'eleven:user:'||f.active_tournament_id||':'||f.id
      )
  );
$$;
revoke all on function public.can_receive_eleven_event(text) from public,anon;
grant execute on function public.can_receive_eleven_event(text) to authenticated;

create policy eleven_receive_invalidation on realtime.messages for select to authenticated
using (extension='broadcast' and (select public.can_receive_eleven_event(realtime.topic())));

create or replace function app.eleven_notify(tid uuid, event_name text, member_id uuid default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  if tid is null then return; end if;
  perform realtime.send('{}'::jsonb,event_name,
    case when member_id is null then 'eleven:universe:'||tid
    else 'eleven:user:'||tid||':'||member_id end,true);
exception when others then
  -- Polling remains available if delivery fails. Never roll back the game action.
  raise log '11Eleven Realtime unavailable (%)',sqlstate;
end $$;

create or replace function app.eleven_game_event()
returns trigger language plpgsql security definer set search_path='' as $$
declare recipient uuid; tid uuid; thread app.chat_threads;
begin
  case tg_table_name
    when 'drafts','draft_picks' then
      perform app.eleven_notify(new.tournament_id,'draft');
    when 'tournaments' then
      perform app.eleven_notify(new.id,'matchday');
    when 'competition_results' then
      select tournament_id into tid from app.universe_competitions where id=new.competition_id;
      perform app.eleven_notify(tid,'matchday');
    when 'offers' then
      for recipient in select distinct p.user_id from public.presidents p
        where p.tournament_id=new.tournament_id and p.user_id is not null
          and p.id in (new.bidder_president_id,new.seller_president_id)
      loop
        perform app.eleven_notify(new.tournament_id,'offer',recipient);
      end loop;
      if new.status='ejecutada' then perform app.eleven_notify(new.tournament_id,'pool'); end if;
    when 'chat_messages' then
      select * into thread from app.chat_threads where id=new.thread_id;
      if thread.kind='general' then
        perform app.eleven_notify(thread.tournament_id,'chat');
      else
        for recipient in select distinct p.user_id from public.presidents p
          where p.tournament_id=thread.tournament_id and p.user_id is not null
            and p.id in (thread.president_a,thread.president_b)
        loop
          perform app.eleven_notify(thread.tournament_id,'chat',recipient);
        end loop;
      end if;
    else null;
  end case;
  return new;
end $$;
revoke all on function app.eleven_notify(uuid,text,uuid),app.eleven_game_event() from public,anon,authenticated;

create trigger eleven_draft_event after insert or update on public.drafts
for each row execute function app.eleven_game_event();
create trigger eleven_pick_event after insert on public.draft_picks
for each row execute function app.eleven_game_event();
create trigger eleven_offer_event after insert or update of status,cash on public.offers
for each row execute function app.eleven_game_event();
create trigger eleven_chat_event after insert or update of hidden_at on app.chat_messages
for each row execute function app.eleven_game_event();
create trigger eleven_matchday_event after update of current_matchday,status on public.tournaments
for each row when (old.current_matchday is distinct from new.current_matchday or old.status is distinct from new.status)
execute function app.eleven_game_event();
create trigger eleven_competition_result_event after insert or update on app.competition_results
for each row execute function app.eleven_game_event();

notify pgrst, 'reload schema';
-- Preserve the dashboard JSON contract while consolidating repeat aggregates.
do $$
declare
  definition text:=pg_get_functiondef('public.tournament_state()'::regprocedure);
  catalog_anchor constant text:='from public.team_catalog t where t.team_kind=''club''';
  catalog_count constant text:=$source$(select count(*) from public.players p where (p.source_record->>'game_team') = t.name)$source$;
  clubs_anchor constant text:='from public.clubs c left join public.presidents p on p.club_id = c.id';
  state_anchor constant text:='v_out := jsonb_build_object(';
  commitment constant text:=$source$coalesce((select sum(cash) from public.offers o where o.bidder_president_id = v_me.id and o.status in ('enviada','negociacion','aceptada','reservada')), 0)$source$;
begin
  if strpos(definition,catalog_anchor)=0 or strpos(definition,catalog_count)=0
    or strpos(definition,clubs_anchor)=0 or strpos(definition,state_anchor)=0
    or strpos(definition,commitment)=0 or strpos(definition,'v_out jsonb;')=0
    or strpos(definition,$source$'market', public.market_summary_json(v_tid, v_me.id)$source$)=0 then
    raise exception 'No se reconoció la forma actual de tournament_state.';
  end if;
  definition:=replace(definition,catalog_count,'coalesce(roster.player_count,0)');
  definition:=replace(definition,catalog_anchor,$new$from public.team_catalog t
    left join (
      select p.source_record->>'game_team' as team_name,count(*) as player_count
      from public.players p where p.source_record->>'game_team' is not null group by 1
    ) roster on roster.team_name=t.name
    where t.team_kind='club'$new$);
  definition:=replace(definition,clubs_anchor,clubs_anchor||$new$
    left join lateral (
      select count(*) as roster_size, coalesce(round(avg(sp.ovr_at_join)::numeric,1),0) as average_ovr,
        coalesce(sum(sp.value_at_join),0) as total_value
      from public.squad_players sp where sp.club_id=c.id
    ) club_stats on true$new$);
  definition:=replace(definition,'(select count(*) from public.squad_players sp where sp.club_id = c.id)','club_stats.roster_size');
  definition:=replace(definition,'coalesce((select round(avg(sp.ovr_at_join)::numeric, 1) from public.squad_players sp where sp.club_id = c.id), 0)','club_stats.average_ovr');
  definition:=replace(definition,'coalesce((select sum(sp.value_at_join) from public.squad_players sp where sp.club_id = c.id), 0)','club_stats.total_value');
  definition:=replace(definition,'v_out jsonb;','v_out jsonb; v_market jsonb;');
  definition:=replace(definition,state_anchor,'v_market:=public.market_summary_json(v_tid,v_me.id); '||state_anchor);
  definition:=replace(definition,$source$'market', public.market_summary_json(v_tid, v_me.id)$source$,$new$'market', v_market$new$);
  definition:=replace(definition,commitment,$new$coalesce((v_market->>'committedCash')::numeric,0)$new$);
  execute definition;
end $$;
