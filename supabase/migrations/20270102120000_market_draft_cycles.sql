begin;
alter table public.tournaments add column results_visible boolean not null default false;
create function app.show_results(tid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.tournaments t where t.id=tid and public.is_member(tid)
 and (t.results_visible or app.has_admin_permission(tid,'calendario')));
$$;
revoke all on function app.show_results(uuid) from public,anon;
grant execute on function app.show_results(uuid) to authenticated;
create function public.set_results_visible(p_visible boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare tid uuid := (select active_tournament_id from public.profiles where id=auth.uid());
begin
 if not coalesce(app.has_admin_permission(tid,'calendario'),false) then raise exception 'Necesitas permiso de calendario.'; end if;
 update public.tournaments set results_visible=p_visible where id=tid;
 return p_visible;
end $$;
revoke all on function public.set_results_visible(boolean) from public,anon;
grant execute on function public.set_results_visible(boolean) to authenticated;
create policy hide_scores on public.fixtures as restrictive for select to public using (app.show_results(tournament_id));
create policy hide_reports on public.fixture_reports as restrictive for select to public using
 (exists(select 1 from public.fixtures f where f.id=fixture_id and app.show_results(f.tournament_id)));
create view app.visible_chat as select m.* from app.chat_messages m join app.chat_threads t on t.id=m.thread_id
 where coalesce(m.metadata->>'event','') not in ('result','resultado') and coalesce(m.event_key,'') !~ '^(result|resultado):' or app.show_results(t.tournament_id);
revoke all on app.visible_chat from public,anon,authenticated;
CREATE OR REPLACE FUNCTION app.chat_history(p_kind text, p_target uuid DEFAULT NULL::uuid, p_before bigint DEFAULT NULL::bigint, p_after bigint DEFAULT NULL::bigint, p_tournament_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare thread_ref uuid:=app.chat_resolve(p_kind,p_target,false,p_tournament_id); messages jsonb; oldest bigint; newest bigint;
begin
  if (p_before is not null and p_before<=0)or(p_after is not null and p_after<=0)or(p_before is not null and p_after is not null)then raise exception 'Cursor inválido.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id::text,'authorId',m.author_id,'authorName',m.author_name,'sender',m.sender,
    'body',case when m.hidden_at is null then m.body else '' end,
     'metadata',case when m.hidden_at is null then m.metadata else '{}'::jsonb end,
     'hidden',m.hidden_at is not null,'createdAt',m.created_at)order by m.id),'[]'),min(m.id),max(m.id) into messages,oldest,newest
    from(select * from app.visible_chat where thread_id=thread_ref and (p_before is null or id<p_before)and(p_after is null or id>p_after)
      order by case when p_after is not null then id end asc,id desc limit 50)m;
  return jsonb_build_object('messages',messages,'hiddenIds',case when p_after is null then '[]'::jsonb else
     coalesce((select jsonb_agg(id::text) from app.visible_chat
      where thread_id=thread_ref and hidden_at is not null and id<=p_after),'[]'::jsonb) end,'hasMore',exists(select 1 from app.visible_chat where thread_id=thread_ref and id<oldest),
    'hasNewer',p_after is not null and exists(select 1 from app.visible_chat where thread_id=thread_ref and id>coalesce(newest,p_after)),
    'offer',case when p_kind='offer' then(select jsonb_build_object('id',id,'status',status,'cash',cash)from public.offers where id=p_target)end);
end $function$;
CREATE OR REPLACE FUNCTION app.chat_inbox(p_tournament_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me public.presidents%rowtype:=app.chat_me(p_tournament_id);
begin
  return jsonb_build_object('presidentId',me.id,'canModerate',app.has_admin_permission(me.tournament_id,'auditoria'),'unread',(
    select count(*) from app.visible_chat m join app.chat_threads t on t.id=m.thread_id
      left join app.chat_reads r on r.thread_id=t.id and r.president_id=me.id
    where t.tournament_id=me.tournament_id and (t.kind='general' or me.id in(t.president_a,t.president_b))
      and m.id>coalesce(r.last_message_id,0) and m.hidden_at is null and m.author_id is distinct from me.id),
    'contacts',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.nickname,'club',c.name)order by c.name,p.nickname),'[]')
      from public.presidents p join public.clubs c on c.id=p.club_id and c.tournament_id=p.tournament_id
      where p.tournament_id=me.tournament_id and p.id<>me.id and (exists(select 1 from public.league_members l where l.tournament_id=p.tournament_id and l.user_id=p.user_id)
        or exists(select 1 from public.tournament_admins l where l.tournament_id=p.tournament_id and l.user_id=p.user_id))),
    'threads',(select coalesce(jsonb_agg(to_jsonb(v)order by v."lastId" desc),'[]') from (
      select t.id,t.kind,case when t.kind='direct' then case when t.president_a=me.id then t.president_b else t.president_a end when t.kind='offer' then t.offer_id end as "targetId",
        case t.kind when 'general' then 'Sala general' when 'bot' then 'Bot 11Eleven'
          when 'direct' then coalesce((select nickname from public.presidents where id=case when t.president_a=me.id then t.president_b else t.president_a end),'Presidente')
          else 'Oferta · '||coalesce((select string_agg(p.name,', 'order by p.name)from public.offers o join public.players p on p.id=any(o.requested_player_ids)where o.id=t.offer_id),'Negociación')end as title,
        case when latest.hidden_at is null then latest.body else 'Mensaje retirado por la administración' end as preview,latest.id as "lastId",latest.created_at as "updatedAt",
        (select count(*)from app.visible_chat m where m.thread_id=t.id and m.id>coalesce(r.last_message_id,0)and m.hidden_at is null and m.author_id is distinct from me.id)as unread
      from app.chat_threads t left join app.chat_reads r on r.thread_id=t.id and r.president_id=me.id
      join lateral(select id,body,created_at,hidden_at from app.visible_chat where thread_id=t.id order by id desc limit 1)latest on true
      where t.tournament_id=me.tournament_id and (t.kind='general' or me.id in(t.president_a,t.president_b))
      order by latest.id desc limit 100
    )v));
end $function$;
CREATE OR REPLACE FUNCTION app.chat_fixture_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f public.fixtures%rowtype; recipient record; home_name text; away_name text; text_body text; event_type text; scorers text:='';
begin
  if tg_table_name='fixture_reports'then
    return new; -- El histórico no genera avisos nuevos.
    if tg_op='UPDATE'and row(new.home_goals,new.away_goals,new.goals)is not distinct from row(old.home_goals,old.away_goals,old.goals)then return new; end if;
    select * into f from public.fixtures where id=new.fixture_id;
    return new; -- No anunciar el histórico. event_type:='result';
    select string_agg(coalesce(p.name,'Jugador')||' ×'||coalesce(g->>'count','1'),', 'order by p.name)into scorers
      from jsonb_array_elements(new.goals)g left join public.players p on p.id::text=g->>'playerId';
  else
    if tg_op='UPDATE'and row(new.status,new.kickoff_at,new.matchday,new.home_club_id,new.away_club_id)is not distinct from row(old.status,old.kickoff_at,old.matchday,old.home_club_id,old.away_club_id)then return new; end if;
    perform app.chat_schedule_notice(new.id);
    return new;
  end if;
  select name into home_name from public.clubs where id=f.home_club_id;
  select name into away_name from public.clubs where id=f.away_club_id;
  text_body:='Jornada '||f.matchday||' · '||coalesce(home_name,'Local')||' vs '||coalesce(away_name,'Visitante');
  if event_type='result'then
    text_body:=case when tg_op='UPDATE'then 'Resultado corregido: 'else 'Resultado registrado: 'end||text_body||' · '||new.home_goals||'–'||new.away_goals||case when scorers is not null then E'\nGoles registrados: '||scorers else ''end;
  else text_body:='Tienes partido: '||text_body||' · Fecha UTC: '||to_char(f.kickoff_at at time zone 'UTC','YYYY-MM-DD HH24:MI'); end if;
  for recipient in select id from public.presidents where tournament_id=f.tournament_id and club_id in(f.home_club_id,f.away_club_id)loop
    perform app.chat_bot_post(f.tournament_id,'bot',recipient.id::text,recipient.id,null,null,text_body,
      jsonb_build_object('event',event_type,'fixtureId',f.id,'matchday',f.matchday,'kickoffAt',f.kickoff_at),
      event_type||':'||f.id::text||':'||md5(to_jsonb(new)::text));
  end loop;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION app.competition_archive(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_member(p_tournament_id),false)then raise exception 'No tienes acceso a este Universo.';end if;
 if not coalesce(app.show_results(p_tournament_id),false) then return '[]'::jsonb; end if;
 with competitions as(select * from app.universe_competitions where tournament_id=p_tournament_id and not archived),
 matches as(select r.* from app.competition_results r join competitions c on c.id=r.competition_id and c.current_season=r.season where r.verified or app.has_admin_permission(p_tournament_id,'calendario')),
 sides as(
  select m.competition_id,m.home_id team,m.home_goals gf,m.away_goals ga from matches m join competitions c on c.id=m.competition_id where m.verified and(c.format<>'cup' or m.stage=c.ranking_phase)
  union all select m.competition_id,m.away_id,m.away_goals,m.home_goals from matches m join competitions c on c.id=m.competition_id where m.verified and(c.format<>'cup' or m.stage=c.ranking_phase)
 ),
 totals as(select competition_id,team,count(*) played,count(*)filter(where gf>ga) won,count(*)filter(where gf=ga) drawn,count(*)filter(where gf<ga) lost,sum(gf) gf,sum(ga) ga,sum(case when gf>ga then 3 when gf=ga then 1 else 0 end)points from sides group by competition_id,team),
 events as(
  select m.competition_id,k.kind,(e.value->>'teamId')::uuid team,e.value->>'player'player,(e.value->>'count')::integer amount
  from matches m cross join lateral(values('goals',m.goals),('assists',m.assists),('yellowCards',m.yellow_cards),('redCards',m.red_cards))k(kind,items)
  cross join lateral jsonb_array_elements(coalesce(k.items,'[]'))e(value)
  where m.verified and not coalesce((e.value->>'ownGoal')::boolean,false)
 ),
 stats as(select e.competition_id,e.team,e.player,
  sum(amount)filter(where kind='goals')goals,sum(amount)filter(where kind='assists')assists,
  sum(amount)filter(where kind='yellowCards')yellow,sum(amount)filter(where kind='redCards')red
  from events e group by e.competition_id,e.team,e.player)
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',c.id,'name',c.name,'slug',c.slug,'format',c.format,'season',c.current_season,'reviewFrom',c.review_from,'rankingPhase',c.ranking_phase,
  'latestRound',greatest((select max(round_number)from app.broadcast_sources where competition_slug=c.slug),(select max(round_number)from matches where competition_id=c.id)),
  'videoCount',(select count(*)from app.broadcast_sources where competition_slug=c.slug),
  'verifiedMatches',(select count(*)from matches where competition_id=c.id and verified),
  'standings',case when c.format='cup' and c.ranking_phase is null then '[]'::jsonb else(select coalesce(jsonb_agg(to_jsonb(v)order by v.points desc,v."goalDifference" desc,v."goalsFor" desc,v.team),'[]')from(
    select t.name team,s.played,s.won,s.drawn,s.lost,s.gf "goalsFor",s.ga "goalsAgainst",s.gf-s.ga "goalDifference",s.points from totals s join app.competition_teams t on t.id=s.team where s.competition_id=c.id)v)end,
  'matches',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'round',m.round_number,'stage',m.stage,'homeId',m.home_id,'awayId',m.away_id,'home',h.name,'away',a.name,'homeGoals',m.home_goals,'awayGoals',m.away_goals,'homePenalties',m.home_penalties,'awayPenalties',m.away_penalties,'videoId',m.video_id,'evidenceSecond',m.evidence_second,'evidence',(select jsonb_build_object('kind',e.kind,'title',e.title,'images',case when e.kind='user_report' then e.images else array[e.images[coalesce((m.payload->>'sourceImage')::int,1)]] end)from app.competition_evidence e where e.id=m.evidence_id),'verified',m.verified,'goals',m.goals,'assists',m.assists,'yellowCards',m.yellow_cards,'redCards',m.red_cards,'version',m.version)order by m.round_number,m.stage,m.created_at),'[]')from matches m join app.competition_teams h on h.id=m.home_id join app.competition_teams a on a.id=m.away_id where m.competition_id=c.id),
  'reportedLeaders',null,
  'players',(select coalesce(jsonb_agg(jsonb_build_object('team',t.name,'name',s.player,'goals',s.goals,'assists',s.assists,'yellowCards',s.yellow,'redCards',s.red)order by s.goals desc nulls last,s.player),'[]')from stats s join app.competition_teams t on t.id=s.team where s.competition_id=c.id)
 )order by c.created_at,c.name),'[]')into result from competitions c;
 return result;
end $function$;
CREATE OR REPLACE FUNCTION public.tournament_json(t tournaments)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
  select jsonb_build_object(
    'id', t.id, 'code', t.code, 'name', t.name, 'season', t.season, 'status', t.status,
    'statusLabel', initcap(replace(t.status, '_', ' ')),
    'statusHint', '',
    'currentMatchday', t.current_matchday, 'totalMatchdays', t.total_matchdays,
    'resultsVisible', app.show_results(t.id), 'resultsPublished', t.results_visible, 'marketOpen', exists(select from public.drafts where tournament_id=t.id and status in ('borrador','en_curso','pausado')), 'competitionId', t.competition_id,
    'nextMatchdayAt', case when t.next_matchday_at is null then null else extract(epoch from t.next_matchday_at)*1000 end
  )
$function$;
CREATE OR REPLACE FUNCTION public.competition_summary_json(v_tid uuid, v_club uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rules_lock_hours int;
  v_standings jsonb; v_matchdays jsonb; v_my jsonb; v_prev jsonb; v_leader jsonb;
begin
  if not coalesce(public.is_member(v_tid),false) then raise exception 'Sin acceso.'; end if;
  select lineup_lock_hours into v_rules_lock_hours from public.tournament_rules where tournament_id = v_tid;
  if v_rules_lock_hours is null then return jsonb_build_object('available', false); end if;

  select coalesce(jsonb_agg(md order by md.matchday), '[]'::jsonb) into v_matchdays from (
    select f.matchday,
      case when bool_and(f.status='jugado') then 'jugada' when min(f.kickoff_at) < now() then 'en_curso' else 'futura' end as status,
      min(f.kickoff_at) as kickoff_at,
      count(*) as played_count,
      jsonb_agg(jsonb_build_object(
        'id', f.id, 'matchday', f.matchday, 'status', f.status,
        'kickoffAt', extract(epoch from f.kickoff_at)*1000,
        'home', jsonb_build_object('id', f.home_club_id, 'name', (select c.name from public.clubs c where c.id=f.home_club_id), 'shortName', (select c.short_name from public.clubs c where c.id=f.home_club_id), 'colors', (select jsonb_build_array(c.color_primary, c.color_secondary) from public.clubs c where c.id=f.home_club_id)),
        'away', jsonb_build_object('id', f.away_club_id, 'name', (select c.name from public.clubs c where c.id=f.away_club_id), 'shortName', (select c.short_name from public.clubs c where c.id=f.away_club_id), 'colors', (select jsonb_build_array(c.color_primary, c.color_secondary) from public.clubs c where c.id=f.away_club_id))
      )) as fixtures
    from public.fixtures f where f.tournament_id = v_tid
    group by f.matchday
  ) md;

  v_my := null; v_prev := null;
  if v_club is not null then
    select jsonb_build_object(
      'matchday', f.matchday,
      'status', case when f.status='jugado' then 'jugada' when f.kickoff_at < now() then 'en_curso' else 'futura' end,
      'mySide', case when f.home_club_id = v_club then 'home' else 'away' end,
      'rivalNickname', null,
      'fixture', jsonb_build_object(
        'id', f.id, 'matchday', f.matchday, 'status', f.status, 'kickoffAt', extract(epoch from f.kickoff_at)*1000,
        'home', jsonb_build_object('id', f.home_club_id, 'name', (select c.name from public.clubs c where c.id=f.home_club_id), 'shortName', (select c.short_name from public.clubs c where c.id=f.home_club_id), 'colors', (select jsonb_build_array(c.color_primary, c.color_secondary) from public.clubs c where c.id=f.home_club_id)),
        'away', jsonb_build_object('id', f.away_club_id, 'name', (select c.name from public.clubs c where c.id=f.away_club_id), 'shortName', (select c.short_name from public.clubs c where c.id=f.away_club_id), 'colors', (select jsonb_build_array(c.color_primary, c.color_secondary) from public.clubs c where c.id=f.away_club_id))
      )
    ) into v_my
    from public.fixtures f
    where f.tournament_id = v_tid and v_club in (f.home_club_id, f.away_club_id)
      and f.status <> 'jugado' and f.matchday >= (select current_matchday from public.tournaments where id = v_tid)
    order by f.kickoff_at asc limit 1;
  end if;
  return jsonb_build_object(
    'available', exists(select 1 from public.fixtures where tournament_id = v_tid limit 1),
    'currentMatchday', (select current_matchday from public.tournaments where id = v_tid),
    'totalMatchdays', (select total_matchdays from public.tournaments where id = v_tid),
    'calendarMatchdays', (select count(distinct matchday) from public.fixtures where tournament_id = v_tid),
    'playedCount', (select count(*) from public.fixtures where tournament_id = v_tid and status = 'jugado'),
    'totalCount', (select count(*) from public.fixtures where tournament_id = v_tid),
    'standings', '[]'::jsonb,
    'matchdays', v_matchdays,
    'myMatch', v_my,
    'previousMatch', v_prev,
    'leader', v_leader
  );
end $function$;
CREATE OR REPLACE FUNCTION public.tournament_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '20s'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_tid uuid;
  v_t public.tournaments%rowtype;
  v_rules public.tournament_rules%rowtype;
  v_me public.presidents%rowtype;
  v_club public.clubs%rowtype;
  v_squad public.squads%rowtype;
  v_squad_players jsonb;
  v_out jsonb; v_market jsonb;
begin
  if v_uid is null then return null; end if;
  select * into v_profile from public.profiles where id = v_uid;
  v_tid := v_profile.active_tournament_id;
  if v_tid is null then
    return jsonb_build_object(
      'needsLeague', true,
      'user', jsonb_build_object('id', v_profile.id, 'name', v_profile.name, 'email', v_profile.email, 'nickname', v_profile.nickname, 'image', v_profile.image),
      'leagues', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', t.id, 'code', t.code, 'name', t.name, 'season', t.season,
          'isAdmin', exists(select 1 from public.tournament_admins a where a.tournament_id = t.id and a.user_id = v_uid),
          'myClubName', (select c.name from public.presidents p join public.clubs c on c.id = p.club_id where p.tournament_id = t.id and p.user_id = v_uid),
          'active', false, 'createdAt', extract(epoch from t.created_at) * 1000,
          'memberCount', (select count(*) from public.league_members m where m.tournament_id = t.id)
        ) order by t.created_at desc)
        from public.tournaments t
        join public.league_members m on m.tournament_id = t.id and m.user_id = v_uid
      ), '[]'::jsonb)
    );
  end if;

  select * into v_t from public.tournaments where id = v_tid;
  select * into v_rules from public.tournament_rules where tournament_id = v_tid;
  select * into v_me from public.presidents where user_id = v_uid and tournament_id = v_tid;
  select * into v_club from public.clubs where id = v_me.club_id;
  select * into v_squad from public.squads where club_id = v_club.id;
  if v_club.id is null then
    return jsonb_build_object(
      'needsLeague', false, 'needsClub', true,
      'user', jsonb_build_object('id', v_profile.id, 'name', v_profile.name, 'email', v_profile.email, 'nickname', v_profile.nickname, 'image', v_profile.image),
      'leagues', '[]'::jsonb,
      'teamCatalog', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', t.id, 'name', t.name, 'league', t.league, 'country', t.country,
          'colors', jsonb_build_array(t.color_primary, t.color_secondary),
          'crestUrl', t.crest_url,
          'playerCount', coalesce(roster.player_count,0),
          'takenByMe', false,
          'takenByOther', exists(select 1 from public.clubs c join public.presidents p on p.club_id = c.id where c.catalog_team_id = t.id and c.tournament_id = v_tid)
        ) order by t.name)
        from public.team_catalog t
    left join (
      select p.source_record->>'game_team' as team_name,count(*) as player_count
      from public.players p where p.source_record->>'game_team' is not null group by 1
    ) roster on roster.team_name=t.name
    where t.team_kind='club'
      ), '[]'::jsonb),
      'rules', public.rules_json(v_rules),
      'budget', jsonb_build_object('initial', 0, 'committed', 0, 'available', 0)
    );
  end if;

  select coalesce(jsonb_agg(public.squad_player_json(sp) order by pl.name), '[]'::jsonb)
    into v_squad_players
  from public.squad_players sp
  join public.players pl on pl.id = sp.player_id
  where sp.squad_id = v_squad.id;

  v_market:=public.market_summary_json(v_tid,v_me.id); v_out := jsonb_build_object(
    'needsLeague', false, 'needsClub', false,
    'user', jsonb_build_object('id', v_profile.id, 'name', v_profile.name, 'email', v_profile.email, 'nickname', v_profile.nickname, 'image', v_profile.image),
    'leagues', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'code', t.code, 'name', t.name, 'season', t.season,
        'isAdmin', exists(select 1 from public.tournament_admins a where a.tournament_id = t.id and a.user_id = v_uid),
        'myClubName', (select c.name from public.presidents p2 join public.clubs c on c.id = p2.club_id where p2.tournament_id = t.id and p2.user_id = v_uid),
        'active', t.id = v_tid, 'createdAt', extract(epoch from t.created_at) * 1000,
        'memberCount', (select count(*) from public.league_members m where m.tournament_id = t.id)
      ) order by (t.id = v_tid) desc, t.created_at desc)
      from public.tournaments t
      join public.league_members m on m.tournament_id = t.id and m.user_id = v_uid
    ), '[]'::jsonb),
    'tournament', public.tournament_json(v_t),
    'rules', public.rules_json(v_rules),
    'president', jsonb_build_object(
      'id', v_me.id, 'userId', v_me.user_id, 'nickname', v_me.nickname, 'displayName', v_me.display_name,
      'email', v_profile.email, 'clubId', v_me.club_id, 'clubName', v_club.name, 'clubShortName', v_club.short_name,
      'clubColors', jsonb_build_array(v_club.color_primary, v_club.color_secondary),
      'budget', v_me.budget, 'budgetExtra', coalesce((select sum(amount) from public.budget_grants g where g.president_id = v_me.id), 0),
      'joinedAt', extract(epoch from v_me.joined_at) * 1000, 'isAdmin', app.has_admin_permission(v_tid,NULL),
      'adminRole', coalesce((select role from public.tournament_admins a where a.tournament_id = v_tid and a.user_id = v_uid), null),
      'squadSize', v_rules.squad_size
    ),
    'club', jsonb_build_object(
      'id', v_club.id, 'name', v_club.name, 'shortName', v_club.short_name, 'league', v_club.league, 'country', v_club.country,
      'colorPrimary', v_club.color_primary, 'colorSecondary', v_club.color_secondary,
      'catalogTeamId', v_club.catalog_team_id,
      'crestUrl', (select t.crest_url from public.team_catalog t where t.id = v_club.catalog_team_id),
      'rosterSize', (select count(*) from public.squad_players sp where sp.club_id = v_club.id),
      'averageOvr', coalesce((select round(avg(sp.ovr_at_join)::numeric, 1) from public.squad_players sp where sp.club_id = v_club.id), 0),
      'totalValue', coalesce((select sum(sp.value_at_join) from public.squad_players sp where sp.club_id = v_club.id), 0),
      'presidentNickname', v_me.nickname, 'presidentName', v_me.display_name
    ),
    'clubs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'shortName', c.short_name, 'league', c.league, 'country', c.country,
        'colorPrimary', c.color_primary, 'colorSecondary', c.color_secondary, 'catalogTeamId', c.catalog_team_id,
        'crestUrl', (select t.crest_url from public.team_catalog t where t.id = c.catalog_team_id),
        'rosterSize', club_stats.roster_size,
        'averageOvr', club_stats.average_ovr,
        'totalValue', club_stats.total_value,
        'presidentNickname', p.nickname, 'presidentName', p.display_name
      ) order by c.name)
      from public.clubs c left join public.presidents p on p.club_id = c.id
    left join lateral (
      select count(*) as roster_size, coalesce(round(avg(sp.ovr_at_join)::numeric,1),0) as average_ovr,
        coalesce(sum(sp.value_at_join),0) as total_value
      from public.squad_players sp where sp.club_id=c.id
    ) club_stats on true
      where c.tournament_id = v_tid and c.in_universe
    ), '[]'::jsonb),
    'teamCatalog', '[]'::jsonb,
    'squad', v_squad_players,
    'stats', public.squad_stats_json(v_squad_players),
    'budget', jsonb_build_object(
      'initial', coalesce(v_me.initial_budget,v_rules.budget),
      'committed', coalesce((v_market->>'committedCash')::numeric,0),
      'available', v_me.budget - coalesce((v_market->>'committedCash')::numeric,0)
    ),
    'availability', (
      select jsonb_object_agg(av, cnt) from (
        select 'transferible' as av, count(*) as cnt from public.squad_players sp where sp.squad_id = v_squad.id and sp.availability = 'transferible'
        union all select 'negociacion', count(*) from public.squad_players sp where sp.squad_id = v_squad.id and sp.availability = 'negociacion'
        union all select 'neutro', count(*) from public.squad_players sp where sp.squad_id = v_squad.id and sp.availability = 'neutro'
        union all select 'intransferible', count(*) from public.squad_players sp where sp.squad_id = v_squad.id and sp.availability in ('intransferible','vendido') union all select 'vendido',count(*) from public.squad_players sp where sp.squad_id=v_squad.id and sp.availability='vendido'
      ) t
    ),
    'nextEvent', (select public.next_event_json(v_tid, v_club.id, v_rules.lineup_lock_hours)),
    'isAdmin', app.has_admin_permission(v_tid,NULL),
    'adminRole', (select role from public.tournament_admins a where a.tournament_id = v_tid and a.user_id = v_uid),
    'market', v_market,
    'draft', public.draft_summary_json(v_tid, v_me.id),
    'competition', public.competition_summary_json(v_tid, v_club.id),
    'activity', case when not app.show_results(v_tid) then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'action', a.action, 'actorName', a.actor_name, 'detail', a.detail, 'entity', a.entity,
        'clubName', (select c.name from public.clubs c where c.id = a.club_id),
        'createdAt', extract(epoch from a.created_at) * 1000
      ) order by a.created_at desc,a.id desc)
      from (select id,action,actor_name,detail,entity,club_id,created_at
           from public.audit_log where tournament_id=v_tid
           order by created_at desc,id desc limit 6) a /* dashboard_recent_activity */
    ), '[]'::jsonb) end
  );
  return v_out || jsonb_build_object(
    'lineup', jsonb_build_object(
      'formation', coalesce(v_squad.formation, v_rules.fc27_formation_code, '4-2-3-1'),
      'slots', public.map_lineup(coalesce(v_squad.lineup, '[]'::jsonb))
    )
  );
end $function$;

alter table public.budget_grants add column request_id uuid;
create unique index grant_once on public.budget_grants(tournament_id,request_id);
revoke execute on function public.grant_budget(uuid,bigint,text),public.close_matchday() from public,anon,authenticated;
create function public.grant_budget_once(p_president_id uuid,p_amount bigint,p_concept text,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare tid uuid:=(select active_tournament_id from public.profiles where id=auth.uid());
begin
 if not coalesce(app.has_admin_permission(tid,'presidentes'),false) or p_request is null or p_amount<=0 then raise exception 'Abono no permitido.';end if;
 perform app.lock_draft_outgoing(tid);
 if not exists(select from public.presidents where id=p_president_id and tournament_id=tid for update) then raise exception 'Presidente ajeno.';end if;
 insert into public.budget_grants(tournament_id,president_id,amount,concept,granted_by,request_id)
 values(tid,p_president_id,p_amount,p_concept,auth.uid(),p_request) on conflict(tournament_id,request_id) do nothing;
 if found then
   update public.presidents set budget=budget+p_amount where id=p_president_id;
   perform public.audit(tid,'presupuesto.otorgado','budgetGrants',p_concept||' · '||p_amount);
 elsif not exists(select from public.budget_grants where tournament_id=tid and request_id=p_request and president_id=p_president_id and amount=p_amount and concept=p_concept)
 then raise exception 'Solicitud distinta con el mismo identificador.';end if;
 return jsonb_build_object('granted',p_amount,'budget',(select budget from public.presidents where id=p_president_id));
end $$;
create function public.close_expected_matchday(p_expected int) returns jsonb language plpgsql security definer set search_path='' as $$
declare tid uuid:=(select active_tournament_id from public.profiles where id=auth.uid()); n int; played int;
begin
 if not coalesce(app.has_admin_permission(tid,'calendario'),false) then raise exception 'Sin permiso de calendario.';end if;
 perform app.lock_draft_outgoing(tid);
 update public.tournaments set current_matchday=least(current_matchday+1,total_matchdays),next_matchday_at=now()+interval '3 days'
 where id=tid and current_matchday=p_expected and (current_matchday<total_matchdays or next_matchday_at is not null) returning nullif(current_matchday,p_expected) into n;
 if not found then raise exception 'Revisa la jornada actual antes de cerrar.';end if;
 if n is null then update public.tournaments set next_matchday_at=null where id=tid;end if;
 select count(*) into played from app.competition_results r join app.universe_competitions c on c.id=r.competition_id
 where c.tournament_id=tid and not c.archived and c.current_season=r.season and r.verified and r.round_number=p_expected;
 perform public.audit(tid,'jornada.cerrada','tournaments','Jornada '||p_expected);
 return jsonb_build_object('closedMatchday',p_expected,'nextMatchday',n,'played',played);
end $$;
CREATE OR REPLACE FUNCTION public.set_prizes_receipt(p_prizes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_tid uuid := (select active_tournament_id from public.profiles where id = auth.uid()); v_row jsonb;
begin
  if not coalesce(app.has_admin_permission(v_tid,'configuracion'),false) then raise exception 'Solo Administración define los premios.'; end if;
  delete from public.prizes where tournament_id = v_tid;
  for v_row in select * from jsonb_array_elements(p_prizes) loop
    insert into public.prizes (tournament_id, phase, position, label, amount, updated_by)
    values (v_tid, v_row->>'phase', (v_row->>'position')::int, v_row->>'label', coalesce((v_row->>'amount')::bigint, 0), auth.uid());
  end loop;
  perform public.audit(v_tid, 'premios.actualizados', 'prizes', 'Tabla de premios reemplazada.');
return jsonb_build_object('configured',jsonb_array_length(p_prizes),'total',(select sum(amount) from public.prizes where tournament_id=v_tid));
end $function$;
CREATE OR REPLACE FUNCTION public.set_competition_receipt(p_competition_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_tid uuid := (select active_tournament_id from public.profiles where id = auth.uid());
begin
  if not coalesce(app.has_admin_permission(v_tid,'configuracion'),false) then raise exception 'Solo Administración cambia la competición.'; end if;
  update public.tournaments set competition_id = nullif(trim(p_competition_id), '') where id = v_tid;
  perform public.audit(v_tid, 'torneo.competicion', 'tournaments', 'Competición FC 27: ' || coalesce(p_competition_id, '—') || '.');
return jsonb_build_object('name',p_competition_id,'matchdays',(select total_matchdays from public.tournaments where id=v_tid));
end $function$;
CREATE OR REPLACE FUNCTION public.reset_league_receipt()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_tid uuid := (select active_tournament_id from public.profiles where id = auth.uid());
 counts jsonb;
begin
  select jsonb_build_object('counts',jsonb_build_object('presidents',(select count(*) from public.presidents where tournament_id=v_tid),'squads',(select count(*) from public.squads where tournament_id=v_tid),'fixtures',0)) into counts;
  if not public.is_admin(v_tid) then raise exception 'Solo Administración puede reiniciar la liga.'; end if;
  delete from public.draft_picks where tournament_id = v_tid;
  delete from public.drafts where tournament_id = v_tid;
  delete from public.offers where tournament_id = v_tid;
  delete from public.squad_players where tournament_id = v_tid;


  update public.presidents set club_id = null, budget = (select budget from public.tournament_rules where tournament_id = v_tid) where tournament_id = v_tid;
  update public.tournaments set status = 'configuracion', current_matchday = 1 where id = v_tid;
  perform public.audit(v_tid, 'liga.reiniciada', 'tournaments', 'La liga volvió a su estado inicial.');
return counts;
end $function$;

-- Ciclos: la fila del reloj se reutiliza. Los hechos conservan su ciclo.
alter table public.offers drop constraint offers_status_check;
alter table public.offers add constraint offers_status_check check(status in
 ('borrador','enviada','negociacion','aceptada','reservada','vendida','ejecutada','rechazada','cancelada','expirada','invalidada'));
alter table public.offers add column paid_at timestamptz, add column legacy boolean not null default true,
 add column cycle int not null default 0, add column reversed_at timestamptz, add column problem text, add column administrative boolean default false;
alter table public.offers alter column legacy set default false;
alter table public.drafts add column cycle int not null default 0, add column remaining_seconds integer,
 add column planned_open timestamptz, add column planned_close timestamptz;
alter table public.draft_picks add column cycle int not null default 0, add column reversed_at timestamptz;
create table app.market_journal(
 tournament_id uuid not null, operation uuid not null, president_id uuid not null, club_id uuid not null,
 amount numeric not null, balance numeric not null check(balance>=0), kind text not null, actor uuid,
 created_at timestamptz default clock_timestamp(),primary key(operation,president_id,kind));
create table app.cycle_log(tournament_id uuid,cycle int,snapshot jsonb,primary key(tournament_id,cycle));
alter table app.market_journal enable row level security;
alter table app.cycle_log enable row level security;
revoke all on app.market_journal,app.cycle_log from public,anon,authenticated;
create index offers_cycle on public.offers(tournament_id,cycle,status,bidder_club_id);
create index offers_players on public.offers using gin ((requested_player_ids||offered_player_ids));
drop trigger if exists guard_offer_eligibility on public.offers;
drop trigger if exists check_offer_slots on public.offers;
drop trigger if exists notify_departure_offer on public.offers;
drop trigger if exists clear_inactive_sale_label on public.offers;
drop trigger if exists chat_offer_event on public.offers;
drop trigger if exists eleven_offer_event on public.offers;
drop trigger if exists settle_outgoing_on_first_open on public.drafts;
drop trigger if exists guard_departure_close on public.offers;
drop trigger if exists guard_squad_sale on public.squad_players;
drop trigger if exists keep_outgoing_transferible on public.squad_players;

-- La excepción histórica solo alcanza los acuerdos pendientes.
update public.offers set legacy=false where status not in ('reservada','aceptada');
update public.offers set status='enviada' where status='negociacion';

revoke insert,update,delete on public.offers,public.drafts,public.draft_picks from authenticated,anon;
do $privileges$
declare signature regprocedure;
begin
 for signature in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace
 and proname in ('respond_offer_execute_reserved','draft_execute_reserved_offer','admin_reverse_reserved_offer','cancel_sale','draft_prepare','draft_set_status','report_fixture','generate_calendar','reset_league','bid_outgoing','draft_approve_outgoing','draft_return_conflicts','draft_review_entry')
 loop execute format('revoke execute on function %s from public,anon,authenticated',signature);end loop;
end $privileges$;

create function app.require_draft_action(tid uuid,action text) returns text language plpgsql security definer set search_path='' as $$
declare phase text;
begin
 if tid is null or auth.uid() is null or not coalesce(public.is_member(tid),false) then raise exception 'Sin acceso al universo.'; end if;
 perform app.lock_draft_outgoing(tid);
 select status into phase from public.drafts where tournament_id=tid;
 if (case action
 when 'mercado' then app.has_admin_permission(tid,'mercado')
 when 'draft' then app.has_admin_permission(tid,'draft')
 when 'negociar' then phase in ('borrador','en_curso','pausado')
 when 'bajas' then phase='borrador'
 when 'lista' then phase in ('borrador','en_curso','pausado')
 when 'turno' then phase='en_curso'
 when 'once' then true else false end) is not true then
 raise exception 'Acción no disponible. Revisa tus permisos y la etapa del draft.';end if;
 return coalesce(phase,'cerrado');
end $$;
create function app.spendable(tid uuid,club uuid,except_id uuid default null) returns numeric language sql stable set search_path='' as $$
 select p.budget-coalesce((select sum(o.cash) from public.offers o where o.tournament_id=tid and o.bidder_club_id=club
 and o.status in ('enviada','reservada','aceptada') and o.id is distinct from except_id),0)
 from public.presidents p where p.tournament_id=tid and p.club_id=club
$$;
create function app.post_cash(tid uuid,club uuid,op uuid,delta numeric,kind text) returns void language plpgsql set search_path='' as $$
declare p public.presidents;
begin
 update public.presidents set budget=budget+delta where tournament_id=tid and club_id=club and budget+delta>=0 returning * into p;
 if not found then raise exception 'Falta presidencia o saldo suficiente.';end if;
 insert into app.market_journal(tournament_id,operation,president_id,club_id,amount,balance,kind,actor)
 values(tid,op,p.id,club,delta,p.budget,kind,auth.uid());
end $$;
create function app.check_projection(tid uuid,club uuid,extra uuid default null) returns void language plpgsql set search_path='' as $$
declare cfg jsonb; g record;
begin
 select configuration into cfg from public.tournament_rules where tournament_id=tid;
 for g in with projected as (
 select player_id from public.squad_players where tournament_id=tid and club_id=club
 except select unnest(case when seller_club_id=club then requested_player_ids else offered_player_ids end)
 from public.offers where tournament_id=tid and status='vendida' and club in(seller_club_id,bidder_club_id)
 union select unnest(case when seller_club_id=club then offered_player_ids else requested_player_ids end)
 from public.offers where tournament_id=tid and status='vendida' and club in(seller_club_id,bidder_club_id)
 union select extra)
 select p."group" pos,count(*) n,sum(count(*)) over() total from projected j join public.players p on p.id=j.player_id group by p."group" loop
 if g.total>(cfg->>'squadSize')::int or ((cfg->'groups'->g.pos->>'enabled')::boolean and g.n>(cfg->'groups'->g.pos->>'max')::int) then
 raise exception 'La plantilla proyectada excede el cupo del club o de %.',g.pos;end if;
 end loop;
end $$;
create function app.check_trade(o public.offers) returns void language plpgsql set search_path='' as $$
declare pid uuid;
begin
 if o.type is null or o.type not in ('cash','trade') or o.cash is null or o.cash not between 0 and 200000000 or coalesce(cardinality(o.requested_player_ids),0)<>1 or cardinality(o.offered_player_ids)>1
 or o.bidder_club_id is null or o.seller_club_id is null or o.bidder_club_id=o.seller_club_id or
 (o.type='cash' and (o.cash=0 or cardinality(o.offered_player_ids)<>0)) or (o.type='trade' and cardinality(o.offered_player_ids)<>1)
 then raise exception 'Usa efectivo o intercambio uno por uno entre clubes distintos. Máximo 200 M€.';end if;
 perform 1 from public.presidents where tournament_id=o.tournament_id and club_id in(o.bidder_club_id,o.seller_club_id) order by id for update;
 if not exists(select from public.presidents where tournament_id=o.tournament_id and id=o.bidder_president_id and club_id=o.bidder_club_id)
 or not exists(select from public.presidents where tournament_id=o.tournament_id and id=o.seller_president_id and club_id=o.seller_club_id)
 then raise exception 'Revisa las presidencias de ambos clubes.';end if;
 foreach pid in array o.requested_player_ids||o.offered_player_ids loop
 if not exists(select from public.squad_players where tournament_id=o.tournament_id and player_id=pid
 and club_id=case when pid=o.requested_player_ids[1] then o.seller_club_id else o.bidder_club_id end
 and availability not in ('vendido','intransferible') for update) or pid is null or pid=all(o.offered_player_ids) and pid=o.requested_player_ids[1] and cardinality(o.offered_player_ids)>0
 or exists(select from public.offers where tournament_id=o.tournament_id and id<>o.id and status='vendida' and pid=any(requested_player_ids||offered_player_ids))
 then raise exception 'El jugador está bloqueado o cambió de propietario.';end if;
 end loop;
 if app.spendable(o.tournament_id,o.bidder_club_id,o.id)<o.cash then raise exception 'Disponible insuficiente.';end if;
end $$;
create function app.market_notice(o public.offers,body text,community boolean) returns void language plpgsql set search_path='' as $$
begin
 insert into app.transfer_notifications(tournament_id,recipient_id,offer_id,message)
 select o.tournament_id,id,o.id,body from public.presidents where tournament_id=o.tournament_id and
 (community or club_id in(o.seller_club_id,o.bidder_club_id));
 if community then perform app.chat_bot_post(o.tournament_id,'general','general',null,null,null,body,
 jsonb_build_object('playerId',o.requested_player_ids[1]),o.id::text||o.status||o.updated_at::text);end if;
end $$;
create function app.pay_sale(tid uuid,ref uuid) returns void language plpgsql set search_path='' as $$
declare o public.offers;
begin
 perform app.lock_draft_outgoing(tid);
 select * into strict o from public.offers where id=ref and tournament_id=tid for update;
 if o.status in ('vendida','ejecutada') then return;end if;
 if o.status<>'reservada' or o.legacy then raise exception 'Selecciona una reserva vigente.';end if;
 perform app.check_trade(o);
 update public.offers set status='vendida',paid_at=clock_timestamp(),problem=null,updated_at=now() where id=ref returning * into o;
 perform app.check_projection(tid,o.bidder_club_id);
 perform app.check_projection(tid,o.seller_club_id);
 perform app.post_cash(tid,o.bidder_club_id,ref,-o.cash,'compra');
 perform app.post_cash(tid,o.seller_club_id,ref,o.cash,'venta');
 update public.offers set status='expirada',invalid_reason='Otro acuerdo ganó la puja.',updated_at=now()
 where tournament_id=tid and (not legacy or status='enviada') and status in ('enviada','reservada') and (requested_player_ids||offered_player_ids)&&(o.requested_player_ids||o.offered_player_ids);
 update app.draft_outgoing set status='withdrawn' where tournament_id=tid and player_id=any(o.requested_player_ids||o.offered_player_ids) and status in ('selected','negotiated');
 perform app.market_notice(o,'Vendido a '||(select name from public.clubs where id=o.bidder_club_id)||' · se incorpora al cerrar el draft',true);
 perform public.audit(tid,'oferta.vendida','offers',ref::text,o.seller_club_id);
end $$;
create function app.clear_slot(slots jsonb,pid uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(case when x->>'playerId'=pid::text then x||'{"playerId":null}'::jsonb else x end order by ord),'[]')
 from jsonb_array_elements(slots) with ordinality a(x,ord)
$$;
create function app.move_registered(tid uuid,pid uuid,origin uuid,destination uuid) returns void language plpgsql set search_path='' as $$
begin
 update public.squads set lineup=app.clear_slot(lineup,pid),lineup_updated_at=now() where club_id=origin and tournament_id=tid;
 update app.competition_lineups set slots=app.clear_slot(slots,pid) where club_id=origin;
 update app.draft_outgoing set status='withdrawn' where tournament_id=tid and player_id=pid and status in ('selected','negotiated');
 update public.squad_players sp set club_id=destination,president_id=s.president_id,squad_id=s.id,availability='neutro'
 from public.squads s where s.club_id=destination and s.tournament_id=tid and sp.tournament_id=tid and sp.club_id=origin and sp.player_id=pid;
 if not found then raise exception 'Falta el jugador en origen o la plantilla de destino.';end if;
end $$;
create function app.deliver_sale(tid uuid,ref uuid) returns void language plpgsql set search_path='' as $$
declare o public.offers;
begin
 perform app.lock_draft_outgoing(tid);
 select * into strict o from public.offers where id=ref and tournament_id=tid for update;
 if o.status='ejecutada' then return;end if;
 if o.status<>'vendida' or o.paid_at is null then raise exception 'Falta el pago.';end if;
 update public.offers set status='ejecutada',executed_at=clock_timestamp(),problem=null,updated_at=now() where id=ref;
 perform app.move_registered(tid,o.requested_player_ids[1],o.seller_club_id,o.bidder_club_id);
 if cardinality(o.offered_player_ids)=1 then perform app.move_registered(tid,o.offered_player_ids[1],o.bidder_club_id,o.seller_club_id);end if;
 perform app.market_notice(o,'Traspaso completado. Revisa tu once.',false);
 perform public.audit(tid,'oferta.completada','offers',ref::text,o.bidder_club_id);
end $$;

create function app.universe() returns uuid language sql stable set search_path='' as $$
 select active_tournament_id from public.profiles where id=auth.uid()
$$;
create function app.reserve_choice(o public.offers) returns void language plpgsql set search_path='' as $$
declare had boolean; label text;
begin
 perform app.check_trade(o);
 if exists(select from public.offers where tournament_id=o.tournament_id and id<>o.id and status in ('reservada','aceptada')
 and (requested_player_ids||offered_player_ids)&&(o.requested_player_ids||o.offered_player_ids)
 and (legacy or requested_player_ids<>o.requested_player_ids)) then raise exception 'Un jugador ya está reservado en otra operación.';end if;
 update public.offers set status='enviada',updated_at=now() where tournament_id=o.tournament_id and requested_player_ids=o.requested_player_ids
 and id<>o.id and status='reservada' and not legacy;
 had:=found;
 update public.offers set status='reservada',legacy=false,problem=null,agreed_at=now(),updated_at=now() where id=o.id returning * into o;
 select pl.name||' ('||c.name||')' into label from public.players pl, public.clubs c where pl.id=o.requested_player_ids[1] and c.id=o.seller_club_id;
 if not had then perform app.market_notice(o,'Reserva activa por '||label||'. Todavía no está vendido. ¿Quieres pujar?',true);
 else perform app.market_notice(o,'Cambió la reserva por '||label,false);end if;
end $$;
create or replace function public.create_offer(p_type text,p_requested uuid[],p_offered uuid[],p_cash bigint,p_message text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare tid uuid:=app.universe(); me public.presidents; o public.offers; top_bid numeric; prev public.offers;
begin
 perform app.require_draft_action(tid,'negociar');
 select * into strict me from public.presidents where tournament_id=tid and user_id=auth.uid() and club_id is not null;
 select * into prev from public.offers where tournament_id=tid and bidder_club_id=me.club_id and requested_player_ids=p_requested and status in ('enviada','reservada') and not legacy for update;
 o.id:=coalesce(prev.id,gen_random_uuid());o.type:=p_type;o.tournament_id:=tid;o.bidder_club_id:=me.club_id;o.bidder_president_id:=me.id;
 o.cash:=p_cash;o.requested_player_ids:=p_requested;o.offered_player_ids:=coalesce(p_offered,'{}');
 select president_id,club_id into o.seller_president_id,o.seller_club_id from public.squad_players where tournament_id=tid and player_id=p_requested[1];
 if p_type is null or p_type not in ('cash','trade') or p_requested is null then raise exception 'Selecciona un jugador de otro club.';end if;
 perform app.check_trade(o);
 select max(cash) into top_bid from public.offers where tournament_id=tid and requested_player_ids=p_requested and type='cash' and status in ('reservada','enviada');
 if p_type='cash' and p_cash<=top_bid then raise exception 'Supera la mejor oferta de % €.',top_bid;end if;
 if prev.id is not null then
 if p_cash<=prev.cash or o.offered_player_ids<>prev.offered_player_ids then raise exception 'Mejora el importe manteniendo los jugadores.';end if;
 update public.offers set cash=p_cash,message=p_message,updated_at=now() where id=o.id;
 else
 select cycle into o.cycle from public.drafts where tournament_id=tid;
 if (select count(*) from public.offers where tournament_id=tid and cycle=o.cycle and bidder_club_id=me.club_id and not administrative and status in ('enviada','reservada','vendida','ejecutada'))>=6 then raise exception 'Ya usaste las seis ofertas de este ciclo.';end if;
 insert into public.offers(id,tournament_id,type,bidder_president_id,bidder_club_id,seller_president_id,seller_club_id,requested_player_ids,offered_player_ids,cash,message,status,cycle)
 values(o.id,tid,p_type,me.id,me.club_id,o.seller_president_id,o.seller_club_id,p_requested,o.offered_player_ids,p_cash,p_message,'enviada',o.cycle);
 end if;
 insert into app.transfer_notifications(tournament_id,recipient_id,offer_id,message)
 select distinct tid,seller_president_id,id,'Hay una nueva puja.' from public.offers where id=o.id
 union select tid,bidder_president_id,id,'Han superado tu puja.' from public.offers where tournament_id=tid and requested_player_ids=p_requested and id<>o.id and status in ('enviada','reservada') and type='cash' and cash<p_cash;
 perform public.audit(tid,'oferta.puja','offers',o.id::text,me.club_id);
 return o.id;
end $$;
create or replace function public.respond_offer(p_offer_id uuid,p_action text) returns text language plpgsql security definer set search_path='' as $$
declare tid uuid:=app.universe(); o public.offers; club uuid;
begin
 perform app.require_draft_action(tid,'negociar');
 select club_id into strict club from public.presidents where tournament_id=tid and user_id=auth.uid() and club_id is not null;
 select * into strict o from public.offers where tournament_id=tid and id=p_offer_id for update;
 if o.legacy and o.status in ('aceptada','reservada') then raise exception 'Pendiente del sistema anterior.';end if;
 if p_action='cancelar' and club=o.bidder_club_id and o.status='enviada' then
 update public.offers set status='cancelada',invalid_reason='Retirada por el comprador.',updated_at=now() where id=o.id;
 elsif club is distinct from o.seller_club_id or not exists(select from public.squad_players where tournament_id=tid and club_id=club and player_id=o.requested_player_ids[1]) then raise exception 'Solo puede decidir el propietario actual.';
 elsif p_action='aceptar' and o.status='reservada' then return o.status;
 elsif p_action='aceptar' and o.status='enviada' then perform app.reserve_choice(o);
 elsif p_action='vender' and o.status in ('reservada','vendida') then perform app.pay_sale(tid,o.id);
 elsif p_action='liberar' and o.status='reservada' then
 update public.offers set status='enviada',updated_at=now() where id=o.id;
 perform app.market_notice(o,'Se retiró la reserva. La oferta sigue activa.',false);
 elsif p_action='rechazar' and o.status in ('enviada','reservada') then
 update public.offers set status='rechazada',invalid_reason='Rechazada por el vendedor.',updated_at=now() where id=o.id;
 else raise exception 'La oferta no admite esa acción.';end if;
 perform public.audit(tid,'oferta.'||p_action,'offers',o.id::text,club);
 return (select status from public.offers where id=o.id);
end $$;

create function app.pending_guard() returns trigger language plpgsql set search_path='' security definer as $$
begin
 perform app.lock_draft_outgoing(old.tournament_id);
 if exists(select from public.offers where tournament_id=old.tournament_id and (status='vendida' or (status in ('reservada','aceptada') and (tg_op='DELETE' or new.club_id is distinct from old.club_id or new.availability='intransferible'))) and old.player_id=any(requested_player_ids||offered_player_ids)) then
 raise exception 'Vendido · traspaso pendiente al cerrar el draft.';end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
create trigger protect_paid before delete or update of club_id,player_id,availability,tournament_id on public.squad_players for each row execute function app.pending_guard();
create function public.market_board() returns jsonb language plpgsql security definer set search_path='' as $$
declare tid uuid:=app.universe(); me uuid; admin boolean; d public.drafts;
begin
 if auth.uid() is null or not coalesce(public.is_member(tid),false) then raise exception 'Sin acceso.';end if;
 select club_id into me from public.presidents where user_id=auth.uid() and tournament_id=tid;
 admin:=coalesce(app.has_admin_permission(tid,'mercado'),false);
 select * into d from public.drafts where tournament_id=tid;
 return jsonb_build_object('phase',d.status,'cycle',d.cycle,'directory',case when admin or coalesce(app.has_admin_permission(tid,'draft'),false) then
 (select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'turn',coalesce(p.id,c.id),'budget',p.budget,'available',app.spendable(tid,c.id)) order by c.name)
 from public.clubs c left join public.presidents p on p.club_id=c.id and p.tournament_id=tid
 where c.tournament_id=tid and coalesce((to_jsonb(c)->>'in_universe')::boolean,true)) end,'club',me,'admin',admin,'open',d.planned_open,'close',d.planned_close,
 'balance',(select budget from public.presidents where club_id=me),'available',app.spendable(tid,me),
 'sales',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'status',o.status,'name',pl.name,'player',pl.id,'seller',s.name,'buyer',b.name,
 'sellerId',s.id,'buyerId',b.id,'exchange',pl2.name,'legacy',o.legacy and o.status in ('aceptada','reservada'),'reason',coalesce(o.problem,o.invalid_reason),
 'cash',o.cash,'message',o.message,'date',o.updated_at) order by o.status='reservada' desc,o.updated_at desc)
 from public.offers o join public.clubs s on s.id=o.seller_club_id join public.clubs b on b.id=o.bidder_club_id
 join public.players pl on pl.id=o.requested_player_ids[1] left join public.players pl2 on pl2.id=o.offered_player_ids[1]
 where o.tournament_id=tid and (me in(o.seller_club_id,o.bidder_club_id) or admin)), '[]'::jsonb),
 'bids',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'seller',c.name,'count',stats.n,'best',stats.best,'reserved',stats.reserved,'mine',c.id=me))
 from public.squad_players sp join public.players p on p.id=sp.player_id join public.clubs c on c.id=sp.club_id
 cross join lateral (select count(*) n,max(cash) filter(where type='cash') best,bool_or(status='reservada') reserved from public.offers
 where tournament_id=tid and requested_player_ids=array[p.id] and (not legacy or status='enviada') and status in ('enviada','reservada')) stats
 where sp.tournament_id=tid and stats.n>0),'[]'::jsonb));
end $$;

drop trigger if exists guard_departure_close on public.offers;
drop trigger if exists prepare_outgoing_cycle on public.drafts;
-- No se permite ejecutar las rutas antiguas de adjudicación ni el fichaje de libres fuera de turno.
revoke execute on function public.create_transfer(text,uuid[],uuid[],bigint,text),public.cancel_sale(uuid,uuid,text) from public,authenticated,anon;
commit;
