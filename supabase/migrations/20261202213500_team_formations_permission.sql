create or replace function public.grant_admin_by_email(p_email text,p_role text,p_permissions text[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare tid uuid:=app.require_admin_permission(null); target uuid; selected text[];
begin
 if not app.is_admin(tid) then raise exception 'Solo el administrador principal puede asignar roles.';end if;
 perform app.lock_draft_outgoing(tid);
 if p_role is null or p_role not in ('principal','coAdmin') or p_permissions is null or
 exists(select from unnest(p_permissions) x where x is null or x not in ('configuracion','presidentes','jugadores','mercado','draft','calendario','noticias','ia','auditoria','equipos')) then
  raise exception 'Rol o permisos inválidos.';
 end if;
 select m.user_id into target from public.league_members m join auth.users u on u.id=m.user_id
 where m.tournament_id=tid and lower(trim(u.email))=lower(trim(p_email));
 if target is null then raise exception 'El correo debe pertenecer a una cuenta inscrita en este universo.';end if;
 if target=auth.uid() then raise exception 'No puedes cambiar tu propio rol.';end if;
 selected:=case when p_role='principal' then '{}'::text[] else array(select distinct x from unnest(p_permissions) x order by x) end;
 insert into public.tournament_admins(tournament_id,user_id,role,permissions) values(tid,target,p_role,selected)
 on conflict(tournament_id,user_id) do update set role=excluded.role,permissions=excluded.permissions;
 perform public.audit(tid,'admin.otorgado','tournamentAdmins','Rol '||p_role||' asignado a '||target::text||'.');
 return jsonb_build_object('granted',cardinality(selected));
end $$;
revoke all on function public.grant_admin_by_email(text,text,text[]) from public,anon;
grant execute on function public.grant_admin_by_email(text,text,text[]) to authenticated;

create or replace function public.admin_team_formations(p_club_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  tournament uuid;
begin
  select p.active_tournament_id into tournament
  from public.profiles p where p.id = auth.uid();

  if auth.uid() is null or tournament is null or not app.has_admin_permission(tournament, 'equipos') then
    raise exception using errcode = '42501', message = 'Tu rol requiere el permiso Equipos para consultar formaciones de otros clubes.';
  end if;

  if not exists (
    select 1 from public.clubs c where c.id = p_club_id and c.tournament_id = tournament
  ) then
    raise exception using errcode = '42501', message = 'El club no pertenece al universo activo.';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id,
      'name', o.name,
      'ruleId', o.rule_id,
      'lineup', case when l.club_id is not null then
        jsonb_build_object('formation', l.formation, 'slots', l.slots)
      end,
      'bench', coalesce(l.bench, '{}'::uuid[])
    ) order by o.name, o.id), '[]'::jsonb)
    from app.club_formation_options(tournament, p_club_id) o
    left join app.competition_lineups l
      on l.club_id = p_club_id and l.competition_id = o.id
  );
end;
$$;

revoke all on function public.admin_team_formations(uuid) from public, anon;
grant execute on function public.admin_team_formations(uuid) to authenticated;
