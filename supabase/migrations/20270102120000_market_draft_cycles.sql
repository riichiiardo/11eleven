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
commit;
