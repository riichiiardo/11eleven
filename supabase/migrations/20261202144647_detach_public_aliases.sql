-- Keep a private snapshot of the values changed by this migration.
create table if not exists app.public_alias_migration_backup (
  entity text not null,
  entity_id uuid not null,
  nickname text,
  display_name text,
  primary key (entity, entity_id)
);
alter table app.public_alias_migration_backup enable row level security;
revoke all on app.public_alias_migration_backup from public, anon, authenticated;

insert into app.public_alias_migration_backup
select 'profile', id, nickname, name from public.profiles
where email is not null and (
  lower(btrim(nickname)) in (lower(email),lower(split_part(email,'@',1)))
  or lower(btrim(name)) in (lower(email),lower(split_part(email,'@',1)))
) on conflict do nothing;

insert into app.public_alias_migration_backup
select 'president', p.id, p.nickname, p.display_name
from public.presidents p join public.profiles f on f.id=p.user_id
where f.email is not null and (
  lower(btrim(p.nickname)) in (lower(f.email),lower(split_part(f.email,'@',1)))
  or lower(btrim(p.display_name)) in (lower(f.email),lower(split_part(f.email,'@',1)))
) on conflict do nothing;

update public.presidents p
set nickname=case when lower(btrim(p.nickname)) in (lower(f.email),lower(split_part(f.email,'@',1)))
  then coalesce('Presidente de '||c.name,'Presidente') else p.nickname end,
display_name=case when lower(btrim(p.display_name)) in (lower(f.email),lower(split_part(f.email,'@',1)))
  then coalesce('Presidente de '||c.name,'Presidente') else p.display_name end
from public.profiles f, app.public_alias_migration_backup b
left join public.presidents original on original.id=b.entity_id
left join public.clubs c on c.id=original.club_id
where b.entity='president' and p.id=b.entity_id and f.id=p.user_id;

update public.profiles f
set nickname=case when lower(btrim(f.nickname)) in (lower(f.email),lower(split_part(f.email,'@',1)))
  then null else f.nickname end,
name=case when lower(btrim(f.name)) in (lower(f.email),lower(split_part(f.email,'@',1)))
  then null else f.name end
from app.public_alias_migration_backup b where b.entity='profile' and f.id=b.entity_id;

do $$
declare
  definition text:=pg_get_functiondef('public.president_account_complete(uuid,uuid,uuid,text,boolean)'::regprocedure);
  source text:=$source$split_part(user_email,'@',1)$source$;
begin
  if strpos(definition,$marker$coalesce(nullif(nickname,''),'Presidente')$marker$)>0 then return; end if;
  if strpos(definition,source)=0 then raise exception 'No se encontró el alias derivado del correo'; end if;
  execute replace(definition,source,quote_literal('Presidente'));
end $$;

do $$
declare
  definition text:=pg_get_functiondef('public.update_profile(text,text,text)'::regprocedure);
  anchor text:=E'begin\n  update public.profiles set';
begin
  if strpos(definition,'El nombre público y el alias deben ser distintos')>0 then return; end if;
  if strpos(definition,anchor)=0 then raise exception 'No se encontró la actualización del perfil'; end if;
  execute replace(definition,anchor,$new$begin
  if v_uid is null then raise exception 'Inicia sesión para editar tu perfil.'; end if;
  if exists (
    select from public.profiles f
    where f.id=v_uid and (lower(btrim(p_name)) in (lower(f.email),lower(split_part(f.email,'@',1)))
      or lower(btrim(p_nickname)) in (lower(f.email),lower(split_part(f.email,'@',1))))
  ) then raise exception 'El nombre público y el alias deben ser distintos de tu correo.'; end if;
  update public.profiles set$new$);
end $$;
