create or replace function public.admin_competition_report_options()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare tid uuid:=app.require_admin_permission('calendario');
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'teams', (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.name), '[]')
      from app.competition_teams t where t.competition_id=c.id and t.current_participant
    )) order by c.name)
    from app.universe_competitions c where c.tournament_id=tid and not c.archived
  ), '[]');
end $$;

create or replace function public.admin_save_competition_report(
  p_competition uuid, p_report jsonb, p_match uuid default null, p_version integer default 0
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  tid uuid:=app.require_admin_permission('calendario');
  competition app.universe_competitions%rowtype;
  previous app.competition_results%rowtype;
  doc jsonb;
  evidence uuid;
  evidence_key text;
  saved jsonb;
begin
  select * into competition from app.universe_competitions
    where id=p_competition and tournament_id=tid and not archived for update;
  if not found then raise exception 'Competición no disponible en este universo.'; end if;
  if jsonb_typeof(p_report) is distinct from 'object' then raise exception 'Acta no válida.'; end if;

  if p_match is not null then
    select * into previous from app.competition_results
      where id=p_match and competition_id=p_competition and season=competition.current_season;
    if not found or previous.version is distinct from p_version then
      raise exception 'El acta cambió. Actualiza Resultados antes de editarla.';
    end if;
  elsif p_version is distinct from 0 then
    raise exception 'Versión de acta no válida.';
  end if;

  doc:=jsonb_build_object(
    'round', coalesce(previous.round_number, (p_report->>'round')::integer),
    'stage', coalesce(previous.stage, btrim(coalesce(p_report->>'stage',''))),
    'leg', coalesce((previous.payload->>'leg')::integer, 1),
    'homeId', coalesce(previous.home_id, (p_report->>'homeId')::uuid),
    'awayId', coalesce(previous.away_id, (p_report->>'awayId')::uuid),
    'homeGoals', p_report->'homeGoals', 'awayGoals', p_report->'awayGoals',
    'verified', p_report->'verified', 'goals', p_report->'goals',
    'homePenalties', previous.home_penalties, 'awayPenalties', previous.away_penalties,
    'assists', previous.assists, 'yellowCards', previous.yellow_cards, 'redCards', previous.red_cards
  );

  if nullif(p_report->>'videoId','') is not null then
    doc:=doc || jsonb_build_object('videoId', p_report->'videoId', 'evidenceSecond', p_report->'evidenceSecond');
  elsif previous.video_id is not null then
    doc:=doc || jsonb_build_object('videoId', previous.video_id, 'evidenceSecond', previous.evidence_second);
  elsif previous.evidence_id is not null then
    doc:=doc || jsonb_build_object('evidenceId', previous.evidence_id);
    if previous.payload ? 'sourceImage' then
      doc:=doc || jsonb_build_object('sourceImage', previous.payload->'sourceImage');
    end if;
  else
    if (doc->>'round')::integer is null or (doc->>'round')::integer <= 0 then
      raise exception 'Selecciona una jornada válida.';
    end if;
    evidence_key:='admin-' || md5(jsonb_build_array(doc->'round',doc->'stage',doc->'homeId',doc->'awayId')::text);
    insert into app.competition_evidence(competition_id,season,source_key,round_number,kind,title,images)
    values(p_competition,competition.current_season,evidence_key,(doc->>'round')::integer,
      'user_report','Acta de Administración','{}')
    on conflict (competition_id,season,source_key) do nothing;
    select id into evidence from app.competition_evidence
      where competition_id=p_competition and season=competition.current_season and source_key=evidence_key;
    doc:=doc || jsonb_build_object('evidenceId', evidence);
  end if;

  saved:=app.store_competition_result(p_competition,doc,p_version);
  if not (saved->>'unchanged')::boolean then
    perform public.audit(tid,'resultado.acta_guardada','competitionResults',
      competition.name || ' · ' || case when (doc->>'verified')::boolean then 'acta verificada' else 'acta pendiente' end,null);
  end if;
  return saved;
end $$;
revoke all on function public.admin_competition_report_options(),
  public.admin_save_competition_report(uuid,jsonb,uuid,integer) from public, anon;
grant execute on function public.admin_competition_report_options(),
  public.admin_save_competition_report(uuid,jsonb,uuid,integer) to authenticated;
notify pgrst, 'reload schema';
