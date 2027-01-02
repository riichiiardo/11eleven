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
alter table public.squad_players add column free_operation uuid unique;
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
create table app.vacant_paid_clubs(
 tournament_id uuid not null references public.tournaments(id) on delete cascade,
 club_id uuid primary key references public.clubs(id) on delete restrict,
 former_id uuid not null, budget numeric not null check(budget>=0),
 initial_budget numeric, created_at timestamptz not null default now()
);
alter table app.vacant_paid_clubs enable row level security;
revoke all on app.vacant_paid_clubs from public,anon,authenticated;

create function app.spendable(tid uuid,club uuid,except_id uuid default null) returns numeric language sql stable set search_path='' as $$
 select p.budget-coalesce((select sum(o.cash) from public.offers o where o.tournament_id=tid and o.bidder_club_id=club
 and o.status in ('enviada','reservada','aceptada') and o.id is distinct from except_id),0)
 from public.presidents p where p.tournament_id=tid and p.club_id=club
 union all select e.budget from app.vacant_paid_clubs e where e.tournament_id=tid and e.club_id=club
 and not exists(select from public.presidents p where p.tournament_id=tid and p.club_id=club)
$$;
create function app.post_cash(tid uuid,club uuid,op uuid,delta numeric,kind text) returns void language plpgsql set search_path='' as $$
declare p public.presidents;
begin
 update public.presidents set budget=budget+delta where tournament_id=tid and club_id=club and budget+delta>=0 returning * into p;
 if not found then
   update app.vacant_paid_clubs v set budget=v.budget+delta
   where v.tournament_id=tid and v.club_id=club and v.budget+delta>=0
     and not exists(select from public.presidents pr where pr.tournament_id=tid and pr.club_id=club)
   returning v.former_id,v.budget into p.id,p.budget;
   if not found then raise exception 'El club necesita saldo suficiente para la corrección.';end if;
 end if;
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
 update public.squad_players sp set club_id=destination,free_operation=null,president_id=s.president_id,squad_id=s.id,availability='neutro'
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
 -- Validar la proyección mientras la oferta aún aporta las entradas y salidas.
 perform app.check_projection(tid,o.bidder_club_id);
 perform app.check_projection(tid,o.seller_club_id);
 update public.offers set status='ejecutada',executed_at=clock_timestamp(),problem=null,updated_at=now() where id=ref;
 perform app.move_registered(tid,o.requested_player_ids[1],o.seller_club_id,o.bidder_club_id);
 if cardinality(o.offered_player_ids)=1 then perform app.move_registered(tid,o.offered_player_ids[1],o.bidder_club_id,o.seller_club_id);end if;
 update public.offers set
 bidder_president_id=coalesce((select id from public.presidents where tournament_id=tid and club_id=o.bidder_club_id),o.bidder_president_id),
 seller_president_id=coalesce((select id from public.presidents where tournament_id=tid and club_id=o.seller_club_id),o.seller_president_id)
 where id=ref and tournament_id=tid returning * into o;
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
 'freeSignings',case when admin then (select coalesce(jsonb_agg(jsonb_build_object(
    'id',sp.free_operation,'name',pl.name,'club',c.name,'cash',-j.amount) order by j.created_at desc),'[]')
    from public.squad_players sp join public.players pl on pl.id=sp.player_id join public.clubs c on c.id=sp.club_id
    join app.market_journal j on j.tournament_id=sp.tournament_id and j.operation=sp.free_operation and j.kind='libre'
    where sp.tournament_id=tid and sp.free_operation is not null) end,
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
create function public.cycle_control(p_action text,p_reason text,p_exclude uuid[] default '{}',p_options jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare tid uuid:=app.universe(); phase text; d public.drafts; item public.offers; ref uuid; n int:=0; failures int:=0; receipt jsonb; expected int;
begin
 phase:=app.require_draft_action(tid,'draft');
 if coalesce(length(trim(p_reason)),0)<3 then raise exception 'Indica un motivo.';end if;
 select * into d from public.drafts where tournament_id=tid for update;
 expected:=(p_options->>'cycle')::int;
 if expected is distinct from coalesce(d.cycle,0) then raise exception 'El ciclo cambió. Actualiza el resumen.';end if;
 if p_action='negociar' and phase='cerrado' then
 if exists(select from public.offers where tournament_id=tid and status='vendida') then raise exception 'Resuelve antes los traspasos pendientes.';end if;
  if exists(select from public.offers where tournament_id=tid and not legacy and status in ('enviada','reservada','vendida')) then raise exception 'Resuelve las ventas vigentes antes de abrir otra negociación.';end if;
 if exists(select from public.offers where tournament_id=tid and status='vendida') then raise exception 'Resuelve los traspasos pendientes primero.';end if;
 if d.id is not null then
 insert into app.cycle_log values(tid,d.cycle,to_jsonb(d));
 update app.draft_prelists r set entries='[]',outgoing='[]',revision=revision+1,status='draft' from public.presidents pr where pr.id=r.president_id and pr.tournament_id=tid;
 end if;
 insert into public.drafts(tournament_id,status,cycle) values(tid,'borrador',1)
 on conflict(tournament_id) do update set status='borrador',cycle=public.drafts.cycle+1,started_at=null,closed_at=null,
 "order"='{}',current_index=0,round=1,current_deadline=null,remaining_seconds=null,outgoing_cycle_id=gen_random_uuid(),planned_open=null,planned_close=null;
 elsif p_action='abrir' and phase='borrador' then
 if coalesce(cardinality(d."order"),0)=0 then raise exception 'Prepara el orden antes de abrir el draft.';end if;
 if coalesce(cardinality(d."order"),0)=0 or d.total_rounds<1 or d.pick_seconds<=0 then raise exception 'Configura participantes, rondas y reloj.';end if;
 for ref in select id from public.offers where tournament_id=tid and status='reservada' and not legacy order by agreed_at,id loop
 begin
 if ref=any(coalesce(p_exclude,'{}')) then raise exception 'Excluida por Administración.';end if;
 if not exists(select from public.offers where tournament_id=tid and id=ref and status='reservada' and not legacy) then continue;end if;
 perform app.pay_sale(tid,ref);n:=n+1;
 exception when others then
 update public.offers set problem=sqlerrm where id=ref and tournament_id=tid;
 failures:=failures+1;
 end;
 end loop;
 update app.draft_outgoing set status='withdrawn' where tournament_id=tid and status='selected' and player_id=any(p_exclude);
 perform app.settle_draft_outgoing(tid,d.id);
 update public.drafts set status='en_curso',started_at=now(),current_deadline=now()+make_interval(secs=>pick_seconds),executed_reserved=n,invalidated_reserved=failures where id=d.id;
 elsif p_action='cerrar' and phase in ('en_curso','pausado') then
 for item in update public.offers set status='expirada',invalid_reason='Cierre del draft sin venta.',updated_at=now()
 where tournament_id=tid and (status='enviada' or (status='reservada' and not legacy)) returning * loop
 perform app.market_notice(item,'Cierre del draft sin venta.',false);
 end loop;
 for ref in select id from public.offers where tournament_id=tid and status='vendida' order by paid_at,id loop
 begin
 perform app.deliver_sale(tid,ref);n:=n+1;
 exception when others then
 update public.offers set problem='Traspaso pendiente de Administración · '||sqlerrm where id=ref and tournament_id=tid;
 failures:=failures+1;
 end;
 end loop;
 update public.drafts set status='cerrado',closed_at=now(),remaining_seconds=case when current_deadline is null then remaining_seconds else greatest(0,extract(epoch from current_deadline-clock_timestamp())::int) end,current_deadline=null where id=d.id;
 elsif p_action='pausar' and phase='en_curso' then
 update public.drafts set status='pausado',remaining_seconds=case when current_deadline is not null then greatest(0,extract(epoch from current_deadline-clock_timestamp())::int) end,current_deadline=null where id=d.id;
 elsif (p_action='reanudar' and phase='pausado') or (p_action='reabrir' and phase='cerrado' and d.started_at is not null) then
 update public.drafts set status='en_curso',closed_at=null,current_deadline=case when current_index<cardinality("order")
 then now()+make_interval(secs=>coalesce(remaining_seconds,pick_seconds)) end,remaining_seconds=null where id=d.id;
 elsif p_action='ajustar' and d.id is not null then
 if p_options?'order' then
 d."order":=array(select value::uuid from jsonb_array_elements_text(p_options->'order'));
 if coalesce(cardinality(d."order"),0)=0 or cardinality(d."order")<>(select count(distinct x) from unnest(d."order") x)
 or exists(select from unnest(d."order") x where not exists(select from public.presidents where tournament_id=tid and id=x and club_id is not null) and not app.is_draft_bot_slot(tid,x))
 then raise exception 'Revisa el orden, hay equipos ausentes o duplicados.';end if;end if;
 d.total_rounds:=coalesce((p_options->>'rounds')::int,d.total_rounds);
 d.pick_seconds:=coalesce((p_options->>'seconds')::int,d.pick_seconds);
 d.current_index:=coalesce((p_options->>'turn')::int-1,d.current_index);
 if d.total_rounds not between 1 and 100 or d.pick_seconds not between 15 and 3600 or d.current_index not between 0 and cardinality(d."order")-1 then raise exception 'Rondas, reloj o turno fuera de rango.';end if;
 update public.drafts set "order"=d."order",total_rounds=d.total_rounds,pick_seconds=d.pick_seconds,current_index=d.current_index,
 planned_open=case when p_options?'open' then (p_options->>'open')::timestamptz else planned_open end,
 planned_close=case when p_options?'close' then (p_options->>'close')::timestamptz else planned_close end,
 remaining_seconds=case when phase='pausado' and
   (pick_seconds<>d.pick_seconds or current_index<>d.current_index or "order"<>d."order")
   then d.pick_seconds else remaining_seconds end,
 current_deadline=case when phase='en_curso' then
   case when pick_seconds<>d.pick_seconds or current_index<>d.current_index or "order"<>d."order"
     then clock_timestamp()+make_interval(secs=>d.pick_seconds) else current_deadline end
 end where id=d.id;
 else raise exception 'La etapa ya cambió. Actualiza el resumen.';end if;
 perform public.audit(tid,'draft.'||p_action,'drafts',p_reason||' · '||p_options::text||' · exclusiones '||p_exclude::text);
 select jsonb_build_object('picks',(select count(*) from public.draft_picks where tournament_id=tid and cycle=d.cycle),'processed',n,'failed',failures,'status',status) into receipt from public.drafts where tournament_id=tid;
 return receipt;
end $$;
revoke execute on function public.draft_set_status(text) from public,anon,authenticated;
create function public.cycle_preview() returns jsonb language plpgsql security definer set search_path='' as $$
declare tid uuid:=app.universe();
begin
 perform app.require_draft_action(tid,'draft');
 return jsonb_build_object('sales',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'label',p.name||' · '||s.name||' → '||b.name,'status',o.status,'amount',o.cash,'problem',o.problem,
 'before',pr.budget,'after',pr.budget-case when o.status='reservada' then o.cash else 0 end))
 from public.offers o join public.players p on p.id=o.requested_player_ids[1] join public.clubs s on s.id=o.seller_club_id join public.clubs b on b.id=o.bidder_club_id
 left join public.presidents pr on pr.club_id=b.id where o.tournament_id=tid and not legacy and o.status in ('enviada','reservada','vendida')),'[]'::jsonb),
 'departures',coalesce((select jsonb_agg(jsonb_build_object('id',d.player_id,'label',p.name||' · '||c.name,'amount',round(p.value*.75,2)))
 from app.draft_outgoing d join public.players p on p.id=d.player_id join public.presidents pr on pr.id=d.president_id join public.clubs c on c.id=pr.club_id
 where d.tournament_id=tid and d.status='selected' and not exists(select from public.offers where tournament_id=tid and status in ('reservada','aceptada','vendida') and d.player_id=any(requested_player_ids||offered_player_ids))),'[]'::jsonb));
end $$;

CREATE OR REPLACE FUNCTION app.settle_draft_outgoing(tid uuid, did uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare item record; pres uuid; price numeric; amount numeric; result text; cycle uuid;
begin
  if auth.uid() is null or not app.has_admin_permission(tid,'draft') then raise exception 'Solo Administración puede abrir y liquidar el draft.'; end if;
  if not exists(select 1 from public.drafts where id=did and tournament_id=tid) then raise exception 'Draft no válido.'; end if;
  select outgoing_cycle_id into cycle from public.drafts where id=did;
  perform app.lock_draft_outgoing(tid);   -- Lock the same president rows used by saving lists before touching selections.
  perform 1 from public.presidents where tournament_id=tid order by id for update;
  for item in select d.*,p.name,p.value from app.draft_outgoing d join public.players p on p.id=d.player_id
      where d.tournament_id=tid and (d.cycle_id is null or d.cycle_id=cycle) and d.status in ('selected','transferred')
  order by d.president_id,d.player_id for update of d loop
    if exists(select 1 from app.draft_release_receipts where cycle_id=cycle and president_id=item.president_id and player_id=item.player_id) then continue; end if;
    select president_id into pres from public.squad_players where tournament_id=tid and player_id=item.player_id for update;
    price:=greatest(item.value,0); amount:=0;
    if pres is distinct from item.president_id then result:='transferred';
    elsif exists(select from public.offers where tournament_id=tid and status in ('reservada','aceptada','vendida') and item.player_id=any(requested_player_ids||offered_player_ids)) then result:='negotiated';
    else result:='released'; amount:=round(price*0.75,2); end if;
    insert into app.draft_release_receipts(draft_id,cycle_id,president_id,player_id,tournament_id,player_name,market_value,compensation,outcome)
      values(did,cycle,item.president_id,item.player_id,tid,item.name,price,amount,result);
    update app.draft_outgoing set status=result,cycle_id=cycle where president_id=item.president_id and player_id=item.player_id;
    if result='released' then
      delete from public.squad_players where tournament_id=tid and player_id=item.player_id and president_id=item.president_id;
      perform app.post_cash(tid,(select club_id from public.presidents where id=item.president_id),gen_random_uuid(),amount,'rescision');
      update app.competition_lineups set slots=app.clear_slot(slots,item.player_id) where club_id=(select club_id from public.presidents where id=item.president_id);
      update public.squads set lineup=(select coalesce(jsonb_agg(case when slot->>'playerId'=item.player_id::text then slot||jsonb_build_object('playerId',null) else slot end order by n),'[]') from jsonb_array_elements(lineup) with ordinality slots(slot,n)),lineup_updated_at=now()
        where tournament_id=tid and president_id=item.president_id;
      update public.offers set status='invalidada',invalid_reason='El jugador fue rescindido al inicio del draft.',updated_at=now()
        where tournament_id=tid and status in ('enviada','negociacion') and (item.player_id=any(requested_player_ids) or item.player_id=any(offered_player_ids));
      perform public.audit(tid,'draft.rescision','players',item.name||': rescisión al 75 % del valor actual ('||amount::text||' €).',
        (select club_id from public.presidents where id=item.president_id));
    end if;
  end loop;
  update app.draft_prelists r set outgoing='[]',revision=revision+1,updated_at=now()
    from public.presidents p where p.id=r.president_id and p.tournament_id=tid and r.outgoing<>'[]'::jsonb
 and not exists(select from app.draft_outgoing pending where pending.president_id=p.id and pending.status='selected');
end $function$;

CREATE OR REPLACE FUNCTION app.advance_draft_turn(d drafts, p_defer boolean)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare next_index int:=d.current_index+1; next_round int:=d.round;
 turn_order uuid[]:=d."order";
begin
 if p_defer and d.round<=d.total_rounds then
  insert into app.draft_deferred_turns values(d.id,d.outgoing_cycle_id,d.round,d.current_index,d."order"[d.current_index+1])
  on conflict do nothing;
 end if;
 if next_index>=cardinality(turn_order) then
  next_index:=0;
  next_round:=next_round+1;
  if next_round=d.total_rounds+1 then
   select array_agg(president_id order by round,turn_index) into turn_order
   from app.draft_deferred_turns where draft_id=d.id and cycle_id=d.outgoing_cycle_id;
  elsif next_round>d.total_rounds+1 then
   turn_order:=null;
  elsif d.snake then
   select array_agg(x order by n desc) into turn_order from unnest(turn_order) with ordinality o(x,n);
  end if;
 end if;
 if coalesce(cardinality(turn_order),0)=0 then
  update public.drafts set current_index=cardinality("order"),current_deadline=null,updated_at=now() where id=d.id;
 else
  update public.drafts set "order"=turn_order,round=next_round,current_index=next_index,
  current_deadline=now()+make_interval(secs=>pick_seconds),updated_at=now() where id=d.id;
 end if;
end $function$;

CREATE OR REPLACE FUNCTION app.advance_expired_draft(tid uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d public.drafts%rowtype;
begin
 perform app.lock_draft_outgoing(tid);
 select * into d from public.drafts where tournament_id=tid and status='en_curso' for update;
 if not found or d.current_deadline is null then return false;end if;
 if app.is_draft_bot_slot(tid,d."order"[d.current_index+1]) then
  perform app.advance_draft_turn(d,false);return true;
 end if;
 if d.current_deadline is null or d.current_deadline>now() then return false;end if;
 perform app.advance_draft_turn(d,d.round<=d.total_rounds);
 return true;
end $function$;

CREATE OR REPLACE FUNCTION public.draft_prepare(p_total_rounds integer DEFAULT NULL::integer, p_pick_seconds integer DEFAULT NULL::integer, p_snake boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_tid uuid := (select active_tournament_id from public.profiles where id = auth.uid());
begin
  perform app.lock_draft_outgoing((select active_tournament_id from public.profiles where id=auth.uid()));
  if not coalesce(app.has_admin_permission(v_tid,'draft'),false) then raise exception 'Solo Administración puede preparar el draft.'; end if;
  perform app.require_draft_action(v_tid,'bajas');
  insert into public.drafts (tournament_id, total_rounds, pick_seconds, snake)
  values (v_tid, coalesce(p_total_rounds, 20), coalesce(p_pick_seconds, 120), p_snake)
  on conflict (tournament_id) do update
    set total_rounds = excluded.total_rounds, pick_seconds = excluded.pick_seconds,
        snake = excluded.snake, status = 'borrador', updated_at = now();
end $function$;

create function app.pick_fits(tid uuid,club uuid,pid uuid) returns boolean language plpgsql set search_path='' as $$
begin
 perform app.check_projection(tid,club,pid);return true;
exception when raise_exception then return false;
end $$;
CREATE OR REPLACE FUNCTION app.next_prelist_pick(tid uuid, pid uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select pl.id from app.draft_prelists r cross join lateral jsonb_array_elements(r.entries) with ordinality e(item,priority)
 join public.players pl on pl.sofifa_id=substring(e.item->>'sofifaUrl' from '^https://sofifa[.]com/player/([0-9]+)')::bigint
 join public.presidents pr on pr.id=r.president_id
 where r.president_id=pid and pr.tournament_id=tid and e.item->>'reviewStatus'='approved' and e.item->>'kind'='new'
 and pl.catalog_active and pl.value<=app.spendable(tid,pr.club_id) and not exists(select from public.squad_players sp where sp.player_id=pl.id and sp.tournament_id=tid)
 and not exists(select from public.draft_picks dp join public.drafts d on d.id=dp.draft_id where d.tournament_id=tid and dp.cycle=d.cycle and dp.reversed_at is null and dp.player_id=pl.id)
 and app.pick_fits(tid,pr.club_id,pl.id)
 order by e.priority limit 1
$function$;

CREATE OR REPLACE FUNCTION public.draft_pick(p_player_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tid uuid := (select active_tournament_id from public.profiles where id = auth.uid());
  v_draft public.drafts%rowtype;
  v_me public.presidents%rowtype;
  v_player public.players%rowtype;
  v_turn uuid; v_taken uuid; v_next int; v_pick_no int; v_snake_idx int;
begin
  perform app.lock_draft_outgoing(v_tid); select * into v_draft from public.drafts where tournament_id = v_tid for update;
  if v_draft.id is null then raise exception 'El draft no está preparado.'; end if;
  if v_draft.status <> 'en_curso' then raise exception 'El draft no está en curso.'; end if;

  v_turn := v_draft."order"[v_draft.current_index + 1];
  if v_turn is null or v_draft.current_deadline is null then raise exception 'No hay turno activo.'; end if;
  select p.* into v_me
  from public.presidents p
  where p.id = v_turn
    and p.tournament_id = v_tid
    and p.user_id = auth.uid()
  for update;
  if not found then
    raise exception 'No es tu turno.' using errcode = '42501';
  end if; perform app.require_draft_action(v_tid,'turno');
 if v_draft.current_deadline is null or v_draft.current_deadline<=now() then raise exception 'El turno terminó.';end if;
 if coalesce(app.next_prelist_pick(v_tid,v_turn),p_player_id)<>p_player_id then raise exception 'Elige primero al agente disponible de tu prelista.';end if;

  select * into v_player from public.players where id = p_player_id;
  if v_player.id is null then raise exception 'El jugador no existe.'; end if;

  select sp.id into v_taken from public.squad_players sp
  where sp.tournament_id = v_tid and sp.player_id = p_player_id;
  if v_taken is not null then raise exception 'El jugador ya tiene club.'; end if;

  if v_player.value > app.spendable(v_tid,v_me.club_id) then raise exception 'Presupuesto insuficiente para fichar a %.', v_player.name; end if;

  if not v_player.catalog_active then raise exception 'Jugador inactivo.';end if;
  perform app.check_projection(v_tid,v_me.club_id,p_player_id);
  v_pick_no := coalesce((select count(*) from public.draft_picks where draft_id = v_draft.id), 0) + 1;
  insert into public.draft_picks (tournament_id, draft_id, president_id, club_id, player_id, price, round, pick_number, mode,cycle)
  values (v_tid, v_draft.id, v_me.id, v_me.club_id, p_player_id, v_player.value, v_draft.round, v_pick_no, 'turno',v_draft.cycle);

  insert into public.squad_players (tournament_id, club_id, squad_id, player_id, president_id, ovr_at_join, value_at_join)
  select v_tid, v_me.club_id, s.id, p_player_id, v_me.id, v_player.ovr, v_player.value
  from public.squads s where s.club_id = v_me.club_id
  on conflict (squad_id, player_id) do nothing;

  if not found then raise exception 'El fichaje no se completó.';end if;
  perform app.post_cash(v_tid,v_me.club_id,(select id from public.draft_picks where draft_id=v_draft.id and pick_number=v_pick_no and cycle=v_draft.cycle),-v_player.value,'turno');

  perform app.advance_draft_turn(v_draft,false);
  perform public.audit(v_tid, 'draft.pick', 'draftPicks',
    v_me.nickname || ' fichó a ' || v_player.name || ' por ' || v_player.value::text || ' € (ronda ' || v_draft.round || ').', v_me.club_id);
end $function$;

CREATE OR REPLACE FUNCTION public.draft_submit_replacement(p_entry uuid, p_sofifa bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare tid uuid:=(select active_tournament_id from public.profiles where id=auth.uid());
 d public.drafts%rowtype; me uuid; player public.players%rowtype;
begin
 if not coalesce(public.is_member(tid),false) then raise exception 'No perteneces al universo.';end if;
 perform app.lock_draft_outgoing(tid);
 select * into strict d from public.drafts where tournament_id=tid and status in ('en_curso','pausado');
 me:=public.my_president_id(tid);
 if d."order"[d.current_index+1]=me then
   raise exception 'No puedes reemplazar un jugador durante tu turno.';
 end if;
 if not exists(select from app.draft_returned_entries where draft_id=d.id and cycle_id=d.outgoing_cycle_id and president_id=me and entry_id=p_entry) then
  raise exception 'Solo puedes reemplazar un alta devuelta por el draft.';
 end if;
 select * into player from public.players p where p.sofifa_id=p_sofifa and p.catalog_active
 and not exists(select from public.squad_players sp where sp.tournament_id=tid and sp.player_id=p.id)
 and not exists(select from public.draft_picks dp where dp.draft_id=d.id and dp.cycle=d.cycle and dp.reversed_at is null and dp.player_id=p.id);
 if not found then raise exception 'Elige un agente libre vigente del pool.';end if;
 if exists(select from app.draft_prelists r cross join lateral jsonb_array_elements(r.entries) e
 where r.president_id=me and e->>'id'<>p_entry::text and substring(e->>'sofifaUrl' from '^https://sofifa[.]com/player/([0-9]+)')=p_sofifa::text) then
  raise exception 'Ese jugador ya está en tu prelista.';
 end if;
 if player.value>app.spendable(tid,(select club_id from public.presidents where id=me)) then
   raise exception 'Saldo disponible insuficiente para el reemplazo.';
 end if;
 perform app.check_projection(tid,(select club_id from public.presidents where id=me),player.id);
 update app.draft_prelists r set entries=(select jsonb_agg(case when e->>'id'=p_entry::text and e->>'reviewStatus'='rejected' then
  jsonb_build_object('id',p_entry,'kind','new','name',player.name,'playerId',player.id,
   'nationality',player.nationality,'price',player.value,'ovr',player.ovr,'positions',jsonb_build_array(player.position),
   'sofifaUrl','https://sofifa.com/player/'||p_sofifa,'reviewStatus','approved','reviewNote','') else e end order by n)
  from jsonb_array_elements(r.entries) with ordinality x(e,n)),revision=revision+1,status=case when exists(select from jsonb_array_elements(r.entries) e where e->>'id'<>p_entry::text and e->>'reviewStatus'='pending') then 'submitted' else 'reviewed' end,updated_at=now()
 where r.president_id=me and exists(select from jsonb_array_elements(r.entries) e where e->>'id'=p_entry::text and e->>'reviewStatus'='rejected');
 if not found then raise exception 'El reemplazo ya fue enviado.';end if;
end $function$;

CREATE OR REPLACE FUNCTION app.save_draft_prelist(p_entries jsonb, p_outgoing jsonb, p_revision integer, p_submit boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare tid uuid; me uuid; cap integer; r app.draft_prelists%rowtype; item jsonb; old jsonb;
  transfer_mode text; offered_id text; clean jsonb:='[]'; key text; seen text[]:='{}'; seen_ids text[]:='{}'; player public.players%rowtype;
begin
  perform app.lock_draft_outgoing((select active_tournament_id from public.profiles where id=auth.uid()));
  if auth.uid() is null then raise exception 'Debes iniciar sesión.'; end if;
  select active_tournament_id into tid from public.profiles where id=auth.uid();
  if not public.is_member(tid) then raise exception 'No perteneces al Universo.'; end if;
  -- Same lock as saving rules: limits cannot change halfway through validation.
  select coalesce((configuration->'draft'->>'maxTransfers')::int,6)+case when coalesce((configuration->'draft'->>'extraPlayer')::boolean,false) then 1 else 0 end into cap
    from public.tournament_rules where tournament_id=tid for share;
  select id into me from public.presidents where tournament_id=tid and user_id=auth.uid() and club_id is not null for update;
  if me is null then raise exception 'Selecciona primero tu club.'; end if;
  if coalesce(jsonb_typeof(p_entries),'')<>'array' or coalesce(jsonb_typeof(p_outgoing),'')<>'array' then raise exception 'Prelista inválida.'; end if;
  if jsonb_array_length(p_entries)>coalesce(cap,6) or jsonb_array_length(p_outgoing)>coalesce(cap,6) then raise exception 'Has superado el máximo de altas o bajas del draft.'; end if;
  insert into app.draft_prelists(president_id) values(me) on conflict do nothing;
  select * into r from app.draft_prelists where president_id=me for update;
  if p_revision is null or p_revision<>r.revision then raise exception 'La prelista cambió. Recarga la revisión antes de continuar.'; end if;
  perform app.require_draft_action(tid,'lista');
  if exists(select from public.drafts where tournament_id=tid and status<>'borrador' and ("order"[current_index+1]=me or p_outgoing<>r.outgoing or jsonb_array_length(p_entries)<>jsonb_array_length(r.entries))) then
   raise exception 'Solo puedes reemplazar jugadores no disponibles fuera de tu turno.';end if;
  for item in select value from jsonb_array_elements(p_entries) loop
    if item->>'kind' is distinct from 'new' then raise exception 'Incluye solo agentes libres.';end if;
    if coalesce(jsonb_typeof(item),'')<>'object' or coalesce(item->>'id','')!~'^[0-9a-fA-F-]{36}$'
       or coalesce(jsonb_typeof(item->'price'),'')<>'number' or (item->>'price')::numeric not between 0 and 2000000000
       or (item->>'price')::numeric<>round((item->>'price')::numeric,2) then raise exception 'Identificador o precio de adquisición inválido.'; end if;
    perform (item->>'id')::uuid;
    if item->>'id'=any(seen_ids) then raise exception 'Selección repetida.'; end if;
    seen_ids:=array_append(seen_ids,item->>'id');
    if coalesce(item->>'sofifaUrl','')!~'^https://sofifa[.]com/player/[1-9][0-9]*(/[^[:space:]]*)?$' or length(item->>'sofifaUrl')>500 then raise exception 'Introduce la ficha HTTPS de SoFIFA.'; end if;

    key:=substring(item->>'sofifaUrl' from '^https://sofifa[.]com/player/([0-9]+)');
    if key=any(seen_ids) then raise exception 'Jugador repetido.';end if;
    seen_ids:=array_append(seen_ids,key);
    select * into player from public.players where sofifa_id=key::bigint and catalog_active;
    old:=r.entries->jsonb_array_length(clean);
    if exists(select from public.drafts where tournament_id=tid and status<>'borrador') then
      if old->>'id' is distinct from item->>'id' then
        raise exception 'Conserva el orden y los identificadores de la prelista.';
      end if;
      if old->>'sofifaUrl' is not distinct from item->>'sofifaUrl' then
        clean:=clean||jsonb_build_array(old);
        continue;
      end if;
      if player.id is null then raise exception 'Elige un jugador activo para el reemplazo.';end if;
      if player.value>app.spendable(tid,(select club_id from public.presidents where id=me)) then
   raise exception 'Saldo disponible insuficiente para el reemplazo.';
 end if;
 perform app.check_projection(tid,(select club_id from public.presidents where id=me),player.id);
    end if;
    if exists(select from public.drafts where tournament_id=tid and status<>'borrador') and old->>'sofifaUrl' is distinct from item->>'sofifaUrl'
    and exists(select from public.players pl join public.presidents pr on pr.id=me
      where pl.sofifa_id=substring(old->>'sofifaUrl' from '^https://sofifa[.]com/player/([0-9]+)')::bigint
      and pl.catalog_active and pl.value<=app.spendable(tid,pr.club_id) and app.pick_fits(tid,pr.club_id,pl.id)
      and not exists(select from public.squad_players where tournament_id=tid and player_id=pl.id)
      and not exists(select from public.draft_picks dp join public.drafts d on d.id=dp.draft_id
        where d.tournament_id=tid and dp.cycle=d.cycle and dp.reversed_at is null and dp.player_id=pl.id))
    then raise exception 'Ese jugador sigue disponible.';end if;
    if player.id is not null and exists(select from public.squad_players where tournament_id=tid and player_id=player.id) and old->>'sofifaUrl' is distinct from item->>'sofifaUrl' then raise exception 'El jugador tiene club. Usa Mercado.';end if;
    item:=(item-'reviewedBy'-'reviewNote'-'offeredPlayerId')||jsonb_build_object('reviewStatus',case when player.id is not null then 'approved' else 'pending' end,'reviewNote','');
    clean:=clean||jsonb_build_array(item);
  end loop;
  p_submit:=exists(select from jsonb_array_elements(clean) e where e->>'reviewStatus'='pending');
  update app.draft_prelists set entries=clean,outgoing=p_outgoing,revision=revision+1,
    status=case when p_submit then 'submitted' else 'draft' end,updated_at=now() where president_id=me returning revision into p_revision;
  return p_revision;
end $function$;



CREATE OR REPLACE FUNCTION public.draft_summary_json(v_tid uuid, v_me uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
  select case when d.id is null then null else jsonb_build_object(
    'id', d.id,
    'status', d.status, 'turnsFinished', d.current_index>=cardinality(d."order"), 'cycle',d.cycle,
    'statusLabel', initcap(replace(d.status, '_', ' ')),
    'statusHint', '',
    'round', d.round, 'totalRounds', d.total_rounds, 'pickSeconds', d.pick_seconds,
    'currentDeadline', case when d.current_deadline is null then null else extract(epoch from d.current_deadline)*1000 end,
    'currentPresidentId', coalesce(d."order"[d.current_index + 1], null),
    'currentNickname', coalesce((select p.nickname from public.presidents p where p.id = d."order"[d.current_index + 1]), (select 'Bot' from public.clubs c where c.tournament_id=v_tid and c.id=d."order"[d.current_index+1])),
    'currentClubName', coalesce((select c.name from public.presidents p join public.clubs c on c.id = p.club_id where p.id = d."order"[d.current_index + 1]), (select c.name from public.clubs c where c.tournament_id=v_tid and c.id=d."order"[d.current_index+1])),
    'currentClubColors', (select jsonb_build_array(c.color_primary, c.color_secondary) from public.presidents p join public.clubs c on c.id = p.club_id where p.id = d."order"[d.current_index + 1]),
    'isMyTurn', d."order"[d.current_index + 1] = v_me,
    'myPosition', coalesce(array_position(d."order", v_me), 0),
    'orderSize', coalesce(array_length(d."order", 1), 0),
    'poolSize', app.free_agent_count(v_tid),
    'myPicks', (select count(*) from public.draft_picks dp where dp.draft_id = d.id and dp.cycle=d.cycle and dp.reversed_at is null and dp.president_id = v_me),
    'totalPicks', (select count(*) from public.draft_picks dp where dp.draft_id = d.id and dp.cycle=d.cycle and dp.reversed_at is null),
    'myBudget', (select app.spendable(v_tid,p.club_id) from public.presidents p where p.id = v_me),
    'squadSize', (select count(*) from public.squad_players sp join public.presidents p on p.id = sp.president_id
                  where p.id = v_me and sp.tournament_id = v_tid),
    'squadSizeLimit', (select squad_size from public.tournament_rules where tournament_id = v_tid),
    'executedReserved', coalesce(d.executed_reserved, 0),
    'invalidatedReserved', coalesce(d.invalidated_reserved, 0)
  ) end
  from public.drafts d where d.tournament_id = v_tid
$function$;
create or replace function public.create_transfer(p_type text,p_requested uuid[],p_offered uuid[],p_cash bigint,p_message text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ref uuid;
begin
 ref:=public.create_offer(p_type,p_requested,p_offered,p_cash,p_message);
 return jsonb_build_object('offerId',ref,'status',(select status from public.offers where id=ref),'message','Puja guardada. El vendedor elige la reserva.');
end $$;
grant execute on function public.create_transfer(text,uuid[],uuid[],bigint,text) to authenticated;
CREATE OR REPLACE FUNCTION public.market_summary_json(v_tid uuid, v_me uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
  select jsonb_build_object(
    'open', exists(select from public.drafts where tournament_id=v_tid and status in ('borrador','en_curso','pausado')),
    'freeAgents', app.free_agent_count(v_tid),
    'received', (select count(*) from public.offers o where o.tournament_id = v_tid and o.seller_president_id = v_me and o.status in ('enviada','negociacion')),
    'sent', (select count(*) from public.offers o where o.tournament_id = v_tid and o.bidder_president_id = v_me and o.status in ('enviada','negociacion')),
    'reserved', (select count(*) from public.offers o where o.tournament_id = v_tid and o.status = 'reservada' and v_me in (o.bidder_president_id, o.seller_president_id)),
    'executed', (select count(*) from public.offers o where o.tournament_id = v_tid and o.status = 'ejecutada' and v_me in (o.bidder_president_id, o.seller_president_id)),
    'committedCash', coalesce((select sum(cash) from public.offers o where o.bidder_president_id = v_me and o.status in ('enviada','negociacion','aceptada','reservada')), 0)
  )
$function$;

CREATE OR REPLACE FUNCTION public.market_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_tid uuid := (select active_tournament_id from public.profiles where id = v_uid);
  v_me public.presidents%rowtype;
begin
  if v_tid is null then return null; end if;
  select * into v_me from public.presidents where user_id = v_uid and tournament_id = v_tid;
  if v_me.id is null then return null; end if;
  return jsonb_build_object(
    'summary', public.market_summary_json(v_tid, v_me.id),
    'budget', jsonb_build_object(
      'initial', coalesce(v_me.initial_budget,(select budget from public.tournament_rules where tournament_id = v_tid)),
      'committed', coalesce((select sum(cash) from public.offers o where o.bidder_president_id = v_me.id and o.status in ('enviada','negociacion','aceptada','reservada')), 0),
      'available', app.spendable(v_tid,v_me.club_id)
    ),
    'received', (select coalesce(jsonb_agg(public.offer_json(o) order by o.updated_at desc),'[]') from public.offers o where o.tournament_id=v_tid and o.seller_president_id=v_me.id and o.status in ('enviada','negociacion')),
 'sent', (select coalesce(jsonb_agg(public.offer_json(o) order by o.updated_at desc),'[]') from public.offers o where o.tournament_id=v_tid and o.bidder_president_id=v_me.id and o.status in ('enviada','negociacion','borrador')),
 'reserved', (select coalesce(jsonb_agg(public.offer_json(o) order by o.updated_at desc),'[]') from public.offers o where o.tournament_id=v_tid and v_me.id in(o.bidder_president_id,o.seller_president_id) and o.status in ('aceptada','reservada')),
 'history', (select coalesce(jsonb_agg(public.offer_json(o) order by o.updated_at desc),'[]') from public.offers o where o.tournament_id=v_tid and v_me.id in(o.bidder_president_id,o.seller_president_id) and o.status not in ('borrador','enviada','negociacion','aceptada','reservada'))
  );
end $function$;

CREATE OR REPLACE FUNCTION public.market_browse(p_scope text DEFAULT 'todos'::text, p_sort text DEFAULT 'ovr'::text, p_only_affordable boolean DEFAULT false, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_tid uuid := (select active_tournament_id from public.profiles where id = v_uid);
  v_me public.presidents%rowtype;
  v_rows jsonb; v_total bigint; v_nations jsonb;
begin
  if v_tid is null or not coalesce(public.is_member(v_tid),false) then
    return jsonb_build_object('players', '[]'::jsonb, 'total', 0, 'nationalities', '[]'::jsonb);
  end if;
  select * into v_me from public.presidents where user_id = v_uid and tournament_id = v_tid;
  with pool as (
    select pl.*, sp.president_id as owner_president_id, sp.availability, sp.id as squad_player_id, sp.sold_to_club_id, (select name from public.clubs where id=sp.sold_to_club_id) as sold_to_club_name,
           c.id as owner_club_id, c.name as owner_club_name, c.short_name as owner_short_name,
           c.color_primary, c.color_secondary, p.nickname as owner_nickname
    from public.active_catalog_players pl
    left join public.squad_players sp on sp.player_id = pl.id and sp.tournament_id = v_tid
    left join public.clubs c on c.id = sp.club_id
    left join public.presidents p on p.id = sp.president_id

  ),
  filtered as (
    select jsonb_build_object(
      'playerId', pool.id, 'name', pool.name, 'position', pool.position, 'group', pool."group",
      'ovr', pool.ovr, 'age', pool.age, 'value', pool.value, 'nationality', pool.nationality, 'flag', pool.flag,
      'realClub', pool.real_club, 'realLeague', pool.real_league, 'fcVersion', pool.fc_version, 'photo', pool.photo,
      'kind', case when pool.owner_president_id is null then 'libre' else 'club' end,
      'ownerClubId', pool.owner_club_id, 'ownerClubName', pool.owner_club_name, 'ownerShortName', pool.owner_short_name,
      'ownerColors', case when pool.owner_club_id is null then null else jsonb_build_array(pool.color_primary, pool.color_secondary) end,
      'ownerNickname', pool.owner_nickname, 'ownerPresidentId', pool.owner_president_id,
      'ownerIsMe', pool.owner_president_id = v_me.id,
      'availability', case when pool.availability='vendido' then 'intransferible' else coalesce(pool.availability,'libre') end, 'saleStatus',case when pool.availability='vendido' then 'vendido' else null end, 'soldToClubId',pool.sold_to_club_id,'soldToClubName',pool.sold_to_club_name,
      'offerable', pool.owner_president_id is not null and pool.availability not in ('vendido','intransferible')
      and pool.owner_president_id<>v_me.id and exists(select from public.drafts where tournament_id=v_tid and status in ('borrador','en_curso','pausado'))
      and not exists(select from public.offers where tournament_id=v_tid and status='vendida' and pool.id=any(requested_player_ids||offered_player_ids)),
      'blockedReason', case when pool.owner_president_id = v_me.id then 'Es tu propio jugador'
                             when pool.availability = 'intransferible' then 'Intransferible'
                            else null end,
      'committedOfferId', null, 'withinBudget', pool.value <= app.spendable(v_tid,v_me.club_id),
      'minimumCash', pool.value
    ) as item
    from pool
    where ((p_scope = 'todos')
        or (p_scope = 'libres' and pool.owner_president_id is null)
        or (p_scope = 'clubes' and pool.owner_president_id is not null)
        or (p_scope = 'transferibles' and pool.availability = 'transferible' and pool.owner_president_id <> v_me.id) or (p_scope = 'mios' and pool.owner_president_id = v_me.id))
      and (not p_only_affordable or pool.value <= app.spendable(v_tid,v_me.club_id))
  ),
  paged as (
    select row_number() over (
      order by
        case
          when p_sort in ('value','valor','precio') then (item->>'value')::numeric
          when p_sort in ('age','edad') then (item->>'age')::numeric
          else (item->>'ovr')::numeric
        end desc,
        (item->>'name') asc
    ) as ord,
    item
    from filtered
    limit least(p_limit, 50) offset p_offset
  )
  select
    coalesce((select jsonb_agg(item order by ord) from paged), '[]'::jsonb),
    (select count(*) from filtered),
    coalesce((select jsonb_agg(distinct nationality order by nationality) from pool), '[]'::jsonb)
  into v_rows, v_total, v_nations;
  return jsonb_build_object('players', v_rows, 'total', v_total, 'nationalities', v_nations);
end $function$;

CREATE OR REPLACE FUNCTION public.change_squad_availability(p_squad_player_id uuid, p_availability text, p_withdraw boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare tid uuid; pres uuid; pid uuid; player_name text; list_status text; selected boolean; withdrawn boolean:=false;
begin
 tid:=app.universe();
 perform app.require_draft_action(tid,'negociar');
 if p_availability not in ('neutro','intransferible') then raise exception 'Elige Acepta ofertas o No transferible.';end if;
 if p_availability='intransferible' then
   if not exists(select from public.squad_players where tournament_id=tid and id=p_squad_player_id and president_id=public.my_president_id(tid)) then raise exception 'Jugador ajeno.';end if;
   if exists(select from public.offers where tournament_id=tid and status='enviada' and (select player_id from public.squad_players where id=p_squad_player_id)=any(requested_player_ids||offered_player_ids)) and not coalesce(p_withdraw,false)
   then raise exception 'Confirma el rechazo de las propuestas activas.';end if;
   update public.offers set status='rechazada',invalid_reason='Declarado no transferible.' where tournament_id=tid and status='enviada' and (select player_id from public.squad_players where id=p_squad_player_id)=any(requested_player_ids||offered_player_ids);
 end if;
 if auth.uid() is null then raise exception 'Inicia sesión para actualizar tu plantilla.';end if;
 if p_availability is null or p_availability not in ('transferible','negociacion','neutro','intransferible') or p_withdraw is null then raise exception 'Situación de mercado no válida.';end if;
 select active_tournament_id into tid from public.profiles where id=auth.uid();
 if tid is null or not public.is_member(tid) then raise exception 'No perteneces al universo activo.';end if;
 perform app.lock_draft_outgoing(tid);
 select id into pres from public.presidents where tournament_id=tid and user_id=auth.uid() for update;
 select sp.player_id,p.name into pid,player_name from public.squad_players sp join public.players p on p.id=sp.player_id
 where sp.id=p_squad_player_id and sp.president_id=pres and sp.tournament_id=tid and sp.club_id=(select club_id from public.presidents where id=pres);
 if pid is null then raise exception 'Solo puedes cambiar jugadores de tu propia plantilla en el universo activo.';end if;
 select status into list_status from app.draft_prelists where president_id=pres for update;
 perform 1 from app.draft_outgoing where president_id=pres and player_id=pid and tournament_id=tid and status='selected' for update;
 selected:=found;
 if selected and p_availability<>'transferible' then
  if exists(select 1 from public.drafts where tournament_id=tid and started_at is not null) then raise exception 'El draft ya comenzó: no puedes retirar esta baja desde el mercado.';end if;

  if not p_withdraw then return jsonb_build_object('requiresWithdrawal',true,'withdrawn',false,'playerName',player_name);end if;
  update app.draft_outgoing set status='withdrawn' where president_id=pres and player_id=pid and tournament_id=tid and status='selected';
  update app.draft_prelists set outgoing=(select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) from jsonb_array_elements(outgoing) with ordinality where value<>to_jsonb(pid::text)),revision=revision+1,updated_at=now()
  where president_id=pres and outgoing @> jsonb_build_array(pid::text);
  withdrawn:=true;
 end if;
 perform public.set_availability(p_squad_player_id,p_availability);
 if withdrawn then perform public.audit(tid,'draft.baja.retirada','squad_players','Baja retirada y situación de mercado actualizada: '||player_name||'.',(select club_id from public.presidents where id=pres));end if;
 return jsonb_build_object('requiresWithdrawal',false,'withdrawn',withdrawn,'availability',p_availability);
end$function$;


create function app.projected_guard()returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
 perform app.lock_draft_outgoing(new.tournament_id);
 perform app.check_projection(new.tournament_id,new.club_id,new.player_id);
 end if;
 if new.availability='vendido' and (tg_op='INSERT' or old.availability is distinct from new.availability) then raise exception 'Usa Vendido en Negociaciones.';end if;
 if new.tournament_id is not null and exists(select from public.offers where tournament_id=new.tournament_id and status='vendida' and new.player_id=any(requested_player_ids||offered_player_ids))
 then raise exception 'Jugador vendido. Espera al cierre.';end if;
 return new;
end $$;
create trigger protect_arrivals before insert or update of availability,club_id,player_id on public.squad_players for each row execute function app.projected_guard();

-- Un pago sigue ligado al club durante una vacante. Solo estas funciones
-- pueden crear una custodia y solo la primera asignación puede consumirla.
create function app.claim_vacant_club() returns trigger language plpgsql security definer set search_path='' as $$
declare escrow app.vacant_paid_clubs;
begin
 if new.club_id is null or (tg_op='UPDATE' and old.club_id is not distinct from new.club_id) then return new;end if;
 perform app.lock_draft_outgoing(new.tournament_id);
 delete from app.vacant_paid_clubs where tournament_id=new.tournament_id and club_id=new.club_id returning * into escrow;
 if not found then return new;end if;
 if tg_op='UPDATE' and old.club_id is not null then raise exception 'Elige una presidencia sin club para el relevo.';end if;
 update public.presidents set budget=escrow.budget,initial_budget=escrow.initial_budget where id=new.id and tournament_id=new.tournament_id;
 update public.squads set president_id=new.id where tournament_id=new.tournament_id and club_id=new.club_id;
 update public.squad_players set president_id=new.id where tournament_id=new.tournament_id and club_id=new.club_id;
 update public.drafts set "order"=array_replace("order",new.club_id,new.id)
 where tournament_id=new.tournament_id and new.club_id=any("order") and not new.id=any("order");
 perform public.audit(new.tournament_id,'presidencia.relevo','presidents',
   'Custodia de '||escrow.former_id||' a '||new.id||' · saldo conservado '||escrow.budget,new.club_id);
 return new;
end $$;
revoke all on function app.claim_vacant_club() from public,anon,authenticated;
-- AFTER lee el presupuesto que reescribió el disparador inicial de la liga.
create trigger recover_paid_club after insert or update of club_id on public.presidents for each row execute function app.claim_vacant_club();

create function app.preserve_pending_club()returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.club_id is not distinct from new.club_id then return new;end if;
 if tg_op='UPDATE' and new.club_id is null and exists(select from app.vacant_paid_clubs
   where tournament_id=old.tournament_id and club_id=old.club_id and former_id=old.id) then return new;end if;
 if old.club_id is not null and exists(select from public.offers where tournament_id=old.tournament_id and status='vendida' and old.club_id in(bidder_club_id,seller_club_id)) then
 raise exception 'Usa el relevo de presidencia conservando el club y el saldo hasta el traspaso.';end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger protect_pending_club before delete or update of club_id on public.presidents for each row
 when (old.club_id is not null) execute function app.preserve_pending_club();

revoke all on function app.pick_fits(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function app.spendable(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function app.check_projection(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function app.post_cash(uuid,uuid,uuid,numeric,text) from public,anon,authenticated;
revoke all on function app.pay_sale(uuid,uuid) from public,anon,authenticated;
revoke all on function app.clear_slot(jsonb,uuid) from public,anon,authenticated;
revoke all on function app.move_registered(uuid,uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function app.check_trade(public.offers) from public,anon,authenticated;
revoke all on function app.deliver_sale(uuid,uuid) from public,anon,authenticated;
revoke all on function app.reserve_choice(public.offers) from public,anon,authenticated;
revoke all on function app.market_notice(public.offers,text,boolean) from public,anon,authenticated;
revoke all on function app.require_draft_action(uuid,text) from public,anon,authenticated;
revoke all on function app.universe() from public,anon,authenticated;
revoke all on function app.pending_guard() from public,anon,authenticated;
revoke all on function app.projected_guard() from public,anon,authenticated;
revoke all on function app.preserve_pending_club() from public,anon,authenticated;
revoke all on function public.market_board() from public,anon,authenticated;
grant execute on function public.market_board() to authenticated;
revoke all on function public.cycle_control(text,text,uuid[],jsonb) from public,anon,authenticated;
grant execute on function public.cycle_control(text,text,uuid[],jsonb) to authenticated;
revoke all on function public.cycle_preview() from public,anon,authenticated;
grant execute on function public.cycle_preview() to authenticated;




revoke all on function public.grant_budget_once(uuid,bigint,text,uuid) from public,anon,authenticated;
grant execute on function public.grant_budget_once(uuid,bigint,text,uuid) to authenticated;
revoke all on function public.close_expected_matchday(int) from public,anon,authenticated;
grant execute on function public.close_expected_matchday(int) to authenticated;

create function public.admin_operation(p_action text,p_reason text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare tid uuid:=app.universe(); phase text; o public.offers; ref uuid:=(p_data->>'id')::uuid;
 buyer uuid:=(p_data->>'buyer')::uuid; seller uuid:=(p_data->>'seller')::uuid;
 pid uuid:=(p_data->>'player')::uuid; other uuid:=(p_data->>'exchange')::uuid;
 price numeric:=(p_data->>'cash')::numeric; cause text:=trim(p_reason);pr public.presidents;
begin
 phase:=app.require_draft_action(tid,case when p_action='libre' and p_data->>'via'='draft' then 'draft' else 'mercado' end);
 if coalesce(length(cause),0)<3 or ref is null then raise exception 'Indica la operación y el motivo.';end if;
 select * into o from public.offers where tournament_id=tid and id=ref for update;
 if p_action='directa' then
 if found then raise exception 'Operación ya registrada.';end if;
 insert into public.offers(id,tournament_id,type,bidder_president_id,seller_president_id,bidder_club_id,seller_club_id,requested_player_ids,offered_player_ids,cash,status,administrative,cycle)
 select ref,tid,case when other is null then 'cash' else 'trade' end,b.id,s.id,buyer,seller,array[pid],array_remove(array[other],null),price,'reservada',true,coalesce((select cycle from public.drafts where tournament_id=tid),0)
 from public.presidents b,public.presidents s where b.club_id=buyer and s.club_id=seller and b.tournament_id=tid and s.tournament_id=tid returning * into strict o;
 elsif p_action='libre' then
 if exists(select from app.market_journal where operation=ref) then raise exception 'Alta ya registrada.';end if;
 select * into strict pr from public.presidents where club_id=buyer and tournament_id=tid for update;
 if exists(select from public.squad_players where tournament_id=tid and player_id=pid) or price is null or price<0 or price>app.spendable(tid,buyer) then raise exception 'Comprueba disponibilidad y saldo.';end if;
 perform app.check_projection(tid,buyer,pid);
 insert into public.squad_players(tournament_id,club_id,squad_id,player_id,president_id,ovr_at_join,value_at_join,free_operation)
 select tid,buyer,s.id,pid,pr.id,pl.ovr,price,ref from public.squads s,public.players pl where s.club_id=buyer and s.tournament_id=tid and pl.id=pid and pl.catalog_active;
 if not found then raise exception 'La ficha o el equipo no están disponibles.';end if;
 perform app.post_cash(tid,buyer,ref,-price,'libre');
 elsif p_action='revertir' and o.id is null then
   select sp.player_id,sp.club_id,-j.amount into pid,buyer,price
   from public.squad_players sp join app.market_journal j
     on j.tournament_id=sp.tournament_id and j.club_id=sp.club_id and j.operation=sp.free_operation
   where sp.tournament_id=tid and sp.free_operation=ref and j.kind='libre' for update of sp;
   if not found then raise exception 'El alta ya se anuló o el jugador cambió de club.';end if;
   delete from public.squad_players where tournament_id=tid and free_operation=ref;
   update public.squads set lineup=app.clear_slot(lineup,pid),lineup_updated_at=now() where club_id=buyer and tournament_id=tid;
   update app.competition_lineups set slots=app.clear_slot(slots,pid) where club_id=buyer;
   perform app.post_cash(tid,buyer,ref,price,'reintegro_libre');
 elsif o.id is null then raise exception 'Operación ajena o inexistente.';
 elsif p_action='editar' and o.status in ('enviada','reservada','aceptada') then
 if pid is null or price is null then raise exception 'Elige un jugador e importe.';end if;
 o.cash:=price;o.requested_player_ids:=array[pid];o.offered_player_ids:=array_remove(array[other],null);
 o.type:=case when other is null then 'cash' else 'trade' end;
 perform app.check_trade(o);
 update public.offers set type=o.type,requested_player_ids=o.requested_player_ids,offered_player_ids=o.offered_player_ids,cash=price,status='enviada',legacy=false,updated_at=now() where id=ref;
 elsif p_action='anunciar' and phase<>'cerrado' and o.status in ('reservada','aceptada','enviada') then perform app.reserve_choice(o);
 elsif p_action='quitar' and o.status='reservada' and phase<>'cerrado' then update public.offers set status='enviada',legacy=false,updated_at=now() where id=ref;
 elsif p_action='cancelar' and o.status in ('enviada','reservada','aceptada') then update public.offers set status='cancelada',invalid_reason=cause,updated_at=now() where id=ref;
 elsif p_action='completar' and o.status='vendida' then perform app.deliver_sale(tid,ref);
 elsif p_action='vender' and o.status in ('aceptada','reservada') then
 perform app.check_trade(o);
 update public.offers set status='reservada',legacy=false where id=ref;
 elsif p_action='revertir' and o.status in ('vendida','ejecutada') and o.paid_at is not null and o.reversed_at is null then
 if exists(select from public.offers where tournament_id=tid and id<>ref and status in ('vendida','ejecutada') and reversed_at is null
 and coalesce(paid_at,executed_at)>o.paid_at and (requested_player_ids||offered_player_ids)&&(o.requested_player_ids||o.offered_player_ids)) then raise exception 'Revierte primero la operación posterior.';end if;
 if coalesce(app.spendable(tid,o.seller_club_id),-1)<o.cash then raise exception 'El vendedor necesita recuperar saldo para devolver el cobro.';end if;
 if o.status='ejecutada' then
 perform app.move_registered(tid,o.requested_player_ids[1],o.bidder_club_id,o.seller_club_id);
 if o.offered_player_ids[1] is not null then perform app.move_registered(tid,o.offered_player_ids[1],o.seller_club_id,o.bidder_club_id);end if;
 end if;
 perform app.post_cash(tid,o.seller_club_id,ref,-o.cash,'devolucion');
 perform app.post_cash(tid,o.bidder_club_id,ref,o.cash,'reintegro');
 update public.offers set status='cancelada',invalid_reason=cause,reversed_at=now() where id=ref;
 else raise exception 'Acción incompatible con el estado actual.';end if;
 if p_action in ('directa','vender') then
 perform app.pay_sale(tid,ref);
 if phase='cerrado' then perform app.deliver_sale(tid,ref);end if;
 end if;
 perform public.audit(tid,'mercado.'||p_action,'offers',ref::text||' · '||cause||' · '||p_data::text);
 return jsonb_build_object('id',ref,'status',coalesce((select status from public.offers where tournament_id=tid and id=ref),'ejecutada'));
end $$;
create function public.admin_pick_control(p_player uuid,p_club uuid,p_reason text,p_operation uuid,p_undo boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare tid uuid:=app.universe(); pr public.presidents; d public.drafts; item public.draft_picks; amount numeric;
begin
 perform app.require_draft_action(tid,'draft');
 if coalesce(length(trim(p_reason)),0)<3 or p_operation is null then raise exception 'Falta motivo o referencia.';end if;
 if exists(select from app.market_journal where operation=p_operation) then raise exception 'Esta solicitud ya fue procesada.';end if;
 select * into strict pr from public.presidents where club_id=p_club and tournament_id=tid for update;
 if p_undo then
 select * into strict item from public.draft_picks where tournament_id=tid and club_id=p_club and player_id=p_player and reversed_at is null
 and cycle=(select cycle from public.drafts where tournament_id=tid) order by picked_at desc limit 1 for update;
 if exists(select from public.offers where tournament_id=tid and status in ('vendida','ejecutada') and executed_at>item.picked_at and p_player=any(requested_player_ids||offered_player_ids)) then raise exception 'Corrige el traspaso posterior primero.';end if;
 delete from public.squad_players where tournament_id=tid and club_id=p_club and player_id=p_player;
 if not found then raise exception 'El jugador ya no pertenece al club.';end if;
 update public.squads set lineup=app.clear_slot(lineup,p_player) where club_id=p_club;
 update app.competition_lineups set slots=app.clear_slot(slots,p_player) where club_id=p_club;
 update public.draft_picks set reversed_at=now() where id=item.id;
 perform app.post_cash(tid,p_club,item.id,item.price,'anular');
 else
 insert into public.drafts(tournament_id,status) values(tid,'cerrado') on conflict do nothing;
 select * into strict d from public.drafts where tournament_id=tid;
 select value into strict amount from public.players where id=p_player and catalog_active;
 if amount>app.spendable(tid,p_club) then raise exception 'Saldo disponible insuficiente.';end if;
 perform app.check_projection(tid,p_club,p_player);
 insert into public.squad_players(tournament_id,club_id,squad_id,player_id,president_id,ovr_at_join,value_at_join)
 select tid,p_club,s.id,p_player,pr.id,pl.ovr,amount from public.squads s,public.players pl where s.club_id=p_club and s.tournament_id=tid and pl.id=p_player;
 if not found then raise exception 'No existe la ficha de destino.';end if;
 perform app.post_cash(tid,p_club,p_operation,-amount,'asignar');
 insert into public.draft_picks(id,tournament_id,draft_id,president_id,club_id,player_id,price,round,pick_number,mode,cycle)
 values(p_operation,tid,d.id,pr.id,p_club,p_player,amount,d.round,(select count(*)+1 from public.draft_picks where draft_id=d.id),'turno',d.cycle);
 end if;
 perform public.audit(tid,'draft.ajuste','draftPicks',p_player::text||' · '||p_reason,p_club);
 return jsonb_build_object('budget',(select budget from public.presidents where id=pr.id));
end $$;


revoke all on function public.admin_operation(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.admin_operation(text,text,jsonb) to authenticated;
revoke all on function public.admin_pick_control(uuid,uuid,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.admin_pick_control(uuid,uuid,text,uuid,boolean) to authenticated;

-- El calendario es independiente del registro de resultados. No sobrescribir fechas previas.
CREATE OR REPLACE FUNCTION public.generate_calendar()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tid uuid := (select active_tournament_id from public.profiles where id = auth.uid());
  v_ids uuid[]; v_n int; v_i int; v_j int; v_md int; v_total int; v_kick timestamptz;
begin
  if not coalesce(app.has_admin_permission(v_tid,'calendario'),false) then raise exception 'Solo Administración genera el calendario.'; end if;
  perform app.lock_draft_outgoing(v_tid);
  if exists(select from public.fixtures where tournament_id=v_tid) then
   return (select max(matchday) from public.fixtures where tournament_id=v_tid);
  end if;
  select coalesce(array_agg(id order by name), '{}') into v_ids from public.clubs where tournament_id = v_tid and coalesce((to_jsonb(clubs)->>'in_universe')::boolean,true);
  v_n := array_length(v_ids, 1);
  if coalesce(v_n,0) < 2 or v_n % 2 <> 0 then raise exception 'Se necesita un número par de clubes (hay %).', v_n; end if;

  v_total := v_n - 1; v_md := 0; v_kick := now() + interval '7 days';
  for v_i in 1..v_total loop
    v_md := v_md + 1;
    for v_j in 1..(v_n / 2) loop
      declare home uuid; away uuid;
      begin
        home := v_ids[((v_j + v_i - 2) % (v_n - 1)) + 1];
        away := v_ids[((v_n - v_j + v_i) % (v_n - 1)) + 1];
        if v_j = 1 then away := v_ids[v_n]; end if;
        insert into public.fixtures (tournament_id, matchday, home_club_id, away_club_id, kickoff_at)
        values (v_tid, v_md, home, away, v_kick + make_interval(days => (v_md - 1) * 3))
        on conflict do nothing;
      end;
    end loop;
  end loop;
  update public.tournaments set total_matchdays = v_md, status = 'competicion' where id = v_tid;
  perform public.audit(v_tid, 'calendario.generado', 'fixtures', 'Calendario de ' || v_md || ' jornadas generado.');
  return v_md;
end $function$;

revoke all on function public.generate_calendar() from public,anon;
grant execute on function public.generate_calendar() to authenticated;
create function public.sync_calendar_once() returns jsonb language plpgsql security definer set search_path='' as $$
declare tid uuid:=app.require_admin_permission('calendario'); days int;
begin
 perform app.lock_draft_outgoing(tid);
 if exists(select from public.fixtures where tournament_id=tid) then return jsonb_build_object('seeded',0,'activated',0);end if;
 days:=public.generate_calendar();
 return jsonb_build_object('seeded',(select count(*) from public.fixtures where tournament_id=tid),'activated',0,'matchdays',days);
end $$;
revoke all on function public.sync_calendar_once() from public,anon;
grant execute on function public.sync_calendar_once() to authenticated;
create function public.matchday_review(p_round int) returns jsonb language plpgsql security definer set search_path='' as $$
declare tid uuid:=app.require_admin_permission('calendario');
begin
 return (select jsonb_build_object('verified',count(*)filter(where r.verified),'pending',count(*)filter(where not r.verified),
 'scheduled',(select count(*) from public.fixtures where tournament_id=tid and matchday=p_round))
 from app.competition_results r join app.universe_competitions c on c.id=r.competition_id and c.current_season=r.season
 where c.tournament_id=tid and not c.archived and r.round_number=p_round);
end $$;
revoke all on function public.matchday_review(int) from public,anon;
grant execute on function public.matchday_review(int) to authenticated;
revoke all on function public.report_fixture(uuid,integer,integer,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
revoke insert,update,delete on public.fixture_reports,public.fixtures from anon,authenticated;
revoke all on app.competition_results,app.competition_player_leaders from anon,authenticated;

-- El histórico solo admite lectura incluso a través de puntos de entrada anteriores.
create function app.guard_history() returns trigger language plpgsql set search_path='' as $$
begin
 raise exception 'Histórico de solo lectura. Registra el acta en Administración · Jornadas y actas.';
end $$;
create trigger historical_reports before insert or update or delete on public.fixture_reports for each row execute function app.guard_history();
create trigger historical_fixtures before delete or update of home_goals,away_goals,home_points,away_points on public.fixtures for each row execute function app.guard_history();
revoke all on function app.guard_history() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION app.draft_prelist_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare tid uuid; me public.presidents%rowtype; saved app.draft_prelists%rowtype; cap integer;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión.'; end if;
  select active_tournament_id into tid from public.profiles where id=auth.uid();
  select * into me from public.presidents where tournament_id=tid and user_id=auth.uid();
  if me.id is null or not public.is_member(tid) then raise exception 'Selecciona un club para preparar tu draft.'; end if;
  select * into saved from app.draft_prelists where president_id=me.id;
  select coalesce((configuration->'draft'->>'maxTransfers')::int,6)+case when coalesce((configuration->'draft'->>'extraPlayer')::boolean,false) then 1 else 0 end into cap
    from public.tournament_rules where tournament_id=tid;
  return jsonb_build_object('revision',coalesce(saved.revision,0),'status',coalesce(saved.status,'draft'),
    'canReview',app.can_review_draft(tid), 'locked',exists(select from public.drafts d where d.tournament_id=tid and (d.status='cerrado' or (d.status in ('en_curso','pausado') and d."order"[d.current_index+1]=me.id))),'limit',coalesce(cap,6),
    'phase',(select status from public.drafts where tournament_id=tid),'entries',coalesce((select jsonb_agg(e order by n) from jsonb_array_elements(saved.entries) with ordinality as draft_rows(e,n) where e->>'kind'='new'),'[]'::jsonb),'outgoing',coalesce(saved.outgoing,'[]'),
    'clubs',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name),'[]')
      from public.clubs c join public.presidents p on p.club_id=c.id and p.tournament_id=c.tournament_id
      where c.tournament_id=tid and p.id<>me.id),
    'players',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'clubId',sp.club_id,'name',p.name,'nationality',p.nationality,'position',p.position,'ovr',p.ovr) order by p.name),'[]')
      from public.squad_players sp join public.players p on p.id=sp.player_id
      join public.presidents owner on owner.id=sp.president_id and owner.club_id=sp.club_id and owner.tournament_id=sp.tournament_id
      where sp.tournament_id=tid and sp.president_id<>me.id),
    'ownPlayers',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'clubId',sp.club_id,'name',p.name,'nationality',p.nationality,'position',p.position,'ovr',p.ovr) order by p.name),'[]')
      from public.squad_players sp join public.players p on p.id=sp.player_id where sp.tournament_id=tid and sp.president_id=me.id));
end $function$;

-- Los informes históricos se conservan. Solo calendario puede consultarlos.
revoke insert,update,delete,truncate on public.fixture_reports,public.fixtures from anon,authenticated;
do $obsolete$
declare old_rpc regprocedure;
begin
 for old_rpc in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in
 ('review_draft_departure','approve_draft_departures','approve_draft_departure','draft_approve_outgoing','draft_execute_reserved_offer','draft_approve_reserved','draft_return_conflicts','draft_review_outgoing','respond_offer_execute_reserved','admin_reverse_reserved_offer','report_fixture','report_fixture_receipt','grant_budget','reset_league','draft_set_status','bid_outgoing','draft_return_unavailable','set_market_open','reverse_reserved_offer')
 loop execute format('revoke execute on function %s from public,anon,authenticated',old_rpc);end loop;
end $obsolete$;

CREATE OR REPLACE FUNCTION public.remove_president(p_president_id uuid, p_successor_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tid uuid := (select active_tournament_id from public.profiles where id = auth.uid());
  outgoing public.presidents%rowtype;
  pending boolean;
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
    select exists(select from public.offers where tournament_id=tid and status='vendida' and outgoing.club_id in(bidder_club_id,seller_club_id)) into pending;
    if not pending and exists(select from public.drafts where tournament_id=tid and status in ('en_curso','pausado')) then
      raise exception 'Finaliza el draft antes de liberar un club sin ventas pendientes.';
    end if;
    if exists (
      select from public.offers o where o.tournament_id = tid
        and (o.bidder_club_id = outgoing.club_id or o.seller_club_id = outgoing.club_id)
        and o.status in ('enviada', 'negociacion', 'aceptada', 'reservada')
    ) then
      raise exception 'Resuelve las negociaciones abiertas del club antes de cambiar la presidencia.';
    end if;

    if pending then
      insert into app.vacant_paid_clubs(tournament_id,club_id,former_id,budget,initial_budget)
      values(tid,outgoing.club_id,outgoing.id,outgoing.budget,outgoing.initial_budget);
      update public.drafts set "order"=array_replace("order",outgoing.id,outgoing.club_id)
        where tournament_id=tid and outgoing.id=any("order");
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
    elsif pending then
      update public.squads set president_id=null where tournament_id=tid and club_id=outgoing.club_id;
      update public.squad_players set president_id=null where tournament_id=tid and club_id=outgoing.club_id;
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
      when pending then outgoing.display_name || ' salió. La plantilla y su saldo quedan a cargo del club.'
      when outgoing.club_id is not null then outgoing.display_name || ' salió del torneo y el club y sus jugadores quedaron libres.'
      else outgoing.display_name || ' salió del torneo.' end,
    outgoing.club_id);
end;
$function$;
CREATE OR REPLACE FUNCTION public.draft_advance_expired()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare tid uuid:=(select active_tournament_id from public.profiles where id=auth.uid());
begin
 if not coalesce(public.is_member(tid),false) then return false;end if;
 return app.advance_expired_draft(tid);
end $function$;
CREATE OR REPLACE FUNCTION public.draft_skip_turn()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare tid uuid:=(select active_tournament_id from public.profiles where id=auth.uid()); d public.drafts%rowtype;
begin
 if not coalesce(app.has_admin_permission(tid,'draft'),false) then raise exception 'Solo Administración puede saltar turnos.';end if;
 perform app.lock_draft_outgoing(tid);
 select * into d from public.drafts where tournament_id=tid and status='en_curso' and current_deadline is not null for update;
 if not found then raise exception 'No hay turno activo.';end if;
 perform app.advance_draft_turn(d,false);
end $function$;
commit;
