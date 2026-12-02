set local lock_timeout='3s';
alter table app.chat_messages
  add column if not exists hidden_at timestamptz,
  add column if not exists hidden_by uuid references auth.users(id) on delete set null;
create index if not exists chat_messages_hidden_thread on app.chat_messages(thread_id,id)
  where hidden_at is not null;

create table if not exists app.chat_reports (
  message_id bigint not null references app.chat_messages(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  reason text not null check(length(reason) between 3 and 500),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  primary key(message_id, reporter_id)
);
create index if not exists chat_reports_pending on app.chat_reports(tournament_id, message_id)
  where resolved_at is null;
alter table app.chat_reports enable row level security;
revoke all on app.chat_reports from public, anon, authenticated;

create table if not exists app.chat_mutes (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  until_at timestamptz not null,
  primary key(tournament_id, user_id)
);
alter table app.chat_mutes enable row level security;
revoke all on app.chat_mutes from public, anon, authenticated;

create or replace function public.chat_report(
  p_kind text, p_target uuid, p_message_id bigint, p_reason text, p_tournament_id uuid
) returns void language plpgsql security definer set search_path='' as $$
declare
  me public.presidents:=app.chat_me(p_tournament_id);
  thread_ref uuid:=app.chat_resolve(p_kind,p_target,false,me.tournament_id);
  message app.chat_messages;
  reason text:=btrim(p_reason);
begin
  if reason is null or length(reason) not between 3 and 500 then
    raise exception 'Escribe un motivo de 3 a 500 caracteres.';
  end if;
  select * into message from app.chat_messages
    where id=p_message_id and thread_id=thread_ref and sender='president'
      and author_id is distinct from me.id and hidden_at is null for update;
  if not found then raise exception 'Este mensaje no se puede reportar.'; end if;
  insert into app.chat_reports(message_id,reporter_id,tournament_id,reason)
  values(message.id,auth.uid(),me.tournament_id,reason)
  on conflict (message_id,reporter_id) do nothing;
end $$;

create or replace function public.chat_moderation_queue(p_tournament_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare tid uuid:=app.require_admin_permission('auditoria');
begin
  if tid is distinct from p_tournament_id then raise exception 'El Universo cambió.'; end if;
  return coalesce((
    select jsonb_agg(to_jsonb(item) order by item."reportedAt" desc)
    from (
      select m.id::text as "messageId", m.author_name as "authorName", t.kind, m.body,
        count(*) as "reportCount", max(r.created_at) as "reportedAt",
        (array_agg(r.reason order by r.created_at desc,r.reporter_id))[1] as reason,
        m.author_id is not null as "canMute"
      from app.chat_reports r join app.chat_messages m on m.id=r.message_id
      join app.chat_threads t on t.id=m.thread_id and t.tournament_id=tid
      where r.tournament_id=tid and r.resolved_at is null and m.hidden_at is null
      group by m.id,t.kind
      order by max(r.created_at) desc,m.id desc limit 100
    ) item
  ),'[]');
end $$;

create or replace function public.chat_moderate(
  p_message_id bigint, p_action text, p_reason text, p_minutes integer, p_tournament_id uuid
) returns void language plpgsql security definer set search_path='' as $$
declare
  tid uuid:=app.require_admin_permission('auditoria');
  reason text:=btrim(p_reason);
  author_user uuid;
  author_president uuid;
  hidden timestamptz;
  duration text:='';
begin
  if tid is distinct from p_tournament_id then raise exception 'El Universo cambió.'; end if;
  if p_action is null or p_action not in ('hide','dismiss','mute') or reason is null or length(reason) not between 3 and 500 then
    raise exception 'Selecciona una acción y escribe un motivo de 3 a 500 caracteres.';
  end if;
  select m.author_id, m.hidden_at into author_president, hidden
  from app.chat_messages m join app.chat_threads t on t.id=m.thread_id
  where m.id=p_message_id and t.tournament_id=tid and m.sender='president'
    and ((t.kind='general' and p_action<>'dismiss') or exists (
      select from app.chat_reports r where r.message_id=m.id and r.tournament_id=tid and r.resolved_at is null
    ))
  for update of m;
  if not found or hidden is not null then raise exception 'El mensaje ya no está disponible para moderar.'; end if;

  if p_action='mute' then
    if p_minutes is null or p_minutes not between 5 and 10080 then
      raise exception 'El silencio debe durar entre 5 minutos y 7 días.';
    end if;
    select user_id into author_user from public.presidents
      where id=author_president and tournament_id=tid for no key update;
    if author_user is null or author_user=auth.uid() then
      raise exception 'No puedes silenciar esta cuenta.';
    end if;
    insert into app.chat_mutes(tournament_id,user_id,until_at)
    values(tid,author_user,clock_timestamp()+make_interval(mins=>p_minutes))
    on conflict(tournament_id,user_id)
    do update set until_at=greatest(app.chat_mutes.until_at,excluded.until_at);
    duration:=' · '||p_minutes||' min';
  else
    if p_action='hide' then
      update app.chat_messages set hidden_at=clock_timestamp(),hidden_by=auth.uid() where id=p_message_id;
    end if;
    update app.chat_reports set resolved_at=clock_timestamp()
      where tournament_id=tid and message_id=p_message_id and resolved_at is null;
  end if;
  perform public.audit(tid,'chat.'||p_action,'chatMessages',
    'Mensaje '||p_message_id||duration||' · '||reason,null);
end $$;

-- Retain the deployed resolver, limits and cursor behavior while adding moderation.
do $$
declare
  definition text;
begin
  definition:=pg_get_functiondef('app.chat_history(text,uuid,bigint,bigint,uuid)'::regprocedure);
  if strpos(definition,'''body'',m.body,''metadata'',m.metadata')=0 then
    raise exception 'No se encontró el cuerpo del historial del chat.';
  end if;
  definition:=replace(definition,'''body'',m.body,''metadata'',m.metadata',
    '''body'',case when m.hidden_at is null then m.body else '''' end,
     ''metadata'',case when m.hidden_at is null then m.metadata else ''{}''::jsonb end,
     ''hidden'',m.hidden_at is not null');
  definition:=replace(definition,'''messages'',messages,',
    '''messages'',messages,''hiddenIds'',case when p_after is null then ''[]''::jsonb else
     coalesce((select jsonb_agg(id::text) from app.chat_messages
      where thread_id=thread_ref and hidden_at is not null and id<=p_after),''[]''::jsonb) end,');
  execute definition;

  definition:=pg_get_functiondef('app.chat_inbox(uuid)'::regprocedure);
  if strpos(definition,'latest.body as preview')=0 then
    raise exception 'No se encontró la vista previa del chat.';
  end if;
  definition:=replace(definition,'latest.body as preview',
    'case when latest.hidden_at is null then latest.body else ''Mensaje retirado por la administración'' end as preview');
  definition:=replace(definition,'select id,body,created_at from app.chat_messages',
    'select id,body,created_at,hidden_at from app.chat_messages');
  definition:=replace(definition,'m.author_id is distinct from me.id','m.hidden_at is null and m.author_id is distinct from me.id');
  definition:=replace(definition,'''presidentId'',me.id,',
    '''presidentId'',me.id,''canModerate'',app.has_admin_permission(me.tournament_id,''auditoria''),');
  execute definition;

  definition:=pg_get_functiondef('app.chat_send(text,uuid,text,uuid,uuid)'::regprocedure);
  if strpos(definition,'if(select count(*)from app.chat_messages')=0 then
    raise exception 'No se encontró el límite de envíos del chat.';
  end if;
  definition:=replace(definition,'if(select count(*)from app.chat_messages',
    'if exists(select from app.chat_mutes where tournament_id=me.tournament_id
       and user_id=auth.uid() and until_at>clock_timestamp()) then
       raise exception ''Tu cuenta está silenciada temporalmente en este Universo.'';
     end if;
     if(select count(*)from app.chat_messages');
  execute definition;
end $$;

revoke all on function public.chat_report(text,uuid,bigint,text,uuid),
  public.chat_moderation_queue(uuid),public.chat_moderate(bigint,text,text,integer,uuid) from public,anon;
grant execute on function public.chat_report(text,uuid,bigint,text,uuid),
  public.chat_moderation_queue(uuid),public.chat_moderate(bigint,text,text,integer,uuid) to authenticated;
notify pgrst, 'reload schema';
