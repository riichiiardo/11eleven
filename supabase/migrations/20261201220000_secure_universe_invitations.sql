create table if not exists app.universe_invites (
  token_hash text primary key,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '14 days',
  max_uses integer not null default 30 check (max_uses between 1 and 30),
  uses integer not null default 0 check (uses >= 0 and uses <= max_uses)
);
alter table app.universe_invites enable row level security;
revoke all on app.universe_invites from public, anon, authenticated;

create table if not exists app.universe_invite_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  started_at timestamptz not null,
  attempts integer not null check (attempts between 1 and 10)
);
alter table app.universe_invite_attempts enable row level security;
revoke all on app.universe_invite_attempts from public, anon, authenticated;

create or replace function public.create_universe_invite()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  tid uuid:=app.require_admin_permission('presidentes');
  token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  expiry timestamptz;
begin
  insert into app.universe_invites(token_hash,tournament_id,created_by)
  values (encode(sha256(convert_to(token,'UTF8')),'hex'),tid,auth.uid())
  returning expires_at into expiry;
  return jsonb_build_object('token',token,'expiresAt',expiry);
end $$;

create or replace function public.preview_universe_invite(p_token text)
returns text language sql stable security definer set search_path='' as $$
  select t.name from app.universe_invites i join public.tournaments t on t.id=i.tournament_id
  where auth.uid() is not null and p_token ~ '^[a-f0-9]{64}$'
  and i.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')
  and i.expires_at>now() and i.uses<i.max_uses;
$$;

create or replace function public.redeem_universe_invite(p_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  invite app.universe_invites%rowtype;
begin
  if actor is null then raise exception 'Debes iniciar sesión.';end if;
  insert into app.universe_invite_attempts as a(user_id,started_at,attempts)
  values(actor,now(),1) on conflict(user_id) do update
  set started_at=case when a.started_at<=now()-interval '1 hour' then now() else a.started_at end,
      attempts=case when a.started_at<=now()-interval '1 hour' then 1 else a.attempts+1 end
  where a.started_at<=now()-interval '1 hour' or a.attempts<10;
  if not found then return jsonb_build_object('error','Demasiados intentos. Inténtalo más tarde.');end if;
  if p_token ~ '^[a-f0-9]{64}$' then
    select * into invite from app.universe_invites
    where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')
    and expires_at>now() and uses<max_uses for update;
  end if;
  if invite.tournament_id is null then return jsonb_build_object('error','Invitación inválida, vencida o sin cupos.');end if;
  insert into public.league_members(tournament_id,user_id,role)
  values(invite.tournament_id,actor,'presidente') on conflict do nothing;
  if found then
    update app.universe_invites set uses=uses+1 where token_hash=invite.token_hash;
    perform public.audit(invite.tournament_id,'liga.unirse','leagueMembers','Invitación aceptada.',null);
  end if;
  update public.profiles set active_tournament_id=invite.tournament_id where id=actor;
  return (select jsonb_build_object('id',id,'name',name) from public.tournaments where id=invite.tournament_id);
end $$;

revoke all on function public.create_universe_invite(), public.preview_universe_invite(text),
  public.redeem_universe_invite(text) from public, anon;
grant execute on function public.create_universe_invite(), public.preview_universe_invite(text),
  public.redeem_universe_invite(text) to authenticated;
notify pgrst, 'reload schema';

create or replace function public.revoke_universe_invite(p_token text)
returns void language plpgsql security definer set search_path='' as $$
declare
  tid uuid:=app.require_admin_permission('presidentes');
begin
  update app.universe_invites set expires_at=least(expires_at,now())
  where tournament_id=tid and token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex');
  if not found then raise exception 'No se encontró la invitación.'; end if;
end $$;
revoke all on function public.revoke_universe_invite(text) from public, anon;
grant execute on function public.revoke_universe_invite(text) to authenticated;

create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles (id,email,is_anonymous)
  values (new.id,new.email,coalesce(new.is_anonymous,false))
  on conflict (id) do nothing;
  return new;
end $$;

revoke execute on function public.join_league(text) from public, anon, authenticated;
