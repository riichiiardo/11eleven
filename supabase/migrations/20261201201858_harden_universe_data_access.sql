set local lock_timeout='2s';
-- Close direct access to internal functions. SECURITY DEFINER callers retain owner access.
revoke execute on function public.audit(uuid,text,text,text,uuid),
  public.competition_summary_json(uuid,uuid),
  public.draft_admin_json(uuid),
  public.draft_summary_json(uuid,uuid),
  public.market_summary_json(uuid,uuid),
  public.offers_json(uuid,uuid)
from public, anon, authenticated;

-- Future RPCs must grant execution explicitly.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;

-- Catalog sync is an administrative write. Preserve service-role imports.
do $$
declare
  definition text:=pg_get_functiondef('public.sync_catalog_from_staging(integer,integer)'::regprocedure);
  marker constant text:=E'begin\n  with mapped as (';
begin
  if strpos(definition,'catalog_sync_authorization')>0 then return; end if;
  if strpos(definition,marker)=0 then raise exception 'No se encontró el inicio de sincronización'; end if;
  execute replace(definition,marker,E'begin\n  -- catalog_sync_authorization\n  if auth.role() is distinct from ''service_role'' then\n    perform app.require_admin_permission(''jugadores'');\n  end if;\n  with mapped as (');
end $$;
revoke execute on function public.sync_catalog_from_staging(integer,integer) from public, anon;
grant execute on function public.sync_catalog_from_staging(integer,integer) to authenticated, service_role;

-- Keep tournament names behind the existing membership check.
create or replace function public.activate_league_with_name(p_tournament_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform public.activate_league(p_tournament_id);
  return (select jsonb_build_object('name',name) from public.tournaments where id=p_tournament_id);
end $$;
revoke all on function public.activate_league_with_name(uuid) from public, anon;
grant execute on function public.activate_league_with_name(uuid) to authenticated;

create or replace function public.member_directory(p_tournament_id uuid)
returns table(id uuid,nickname text,image text)
language sql stable security definer set search_path='' as $$
  select f.id,
    case when nullif(btrim(f.nickname),'') is null
      or lower(f.nickname)=lower(split_part(f.email,'@',1))
      then coalesce('Presidente de '||c.name,'Presidente')
      else f.nickname end, f.image
  from public.league_members m
  join public.profiles f on f.id=m.user_id
  left join public.presidents p on p.user_id=m.user_id and p.tournament_id=m.tournament_id
  left join public.clubs c on c.id=p.club_id
  where m.tournament_id=p_tournament_id and auth.uid() is not null
    and public.is_member(p_tournament_id)
$$;
revoke all on function public.member_directory(uuid) from public, anon;
grant execute on function public.member_directory(uuid) to authenticated;
notify pgrst, 'reload schema';
