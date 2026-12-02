begin;

create table app.competition_tactics (
  club_id uuid references public.clubs(id) on delete cascade,
  competition_id text,
  code text not null check (char_length(code) <= 64),
  instructions text not null check (char_length(instructions) <= 4000),
  primary key (club_id, competition_id)
);
alter table app.competition_tactics enable row level security;
revoke all on app.competition_tactics from public, anon, authenticated;

create function public.competition_tactics(p_club uuid, p_competition text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  select jsonb_build_object(
    'code', coalesce(t.code, ''),
    'instructions', coalesce(t.instructions, ''),
    'previous', case
      when s.fc_tactics_code <> '' or s.fc_tactics_instructions <> '' then
        jsonb_build_object('code', s.fc_tactics_code, 'instructions', s.fc_tactics_instructions)
    end
  ) into result
  from public.profiles pr
  join public.presidents p on p.user_id = pr.id and p.tournament_id = pr.active_tournament_id
  join public.squads s on s.president_id = p.id and s.club_id = p.club_id and s.tournament_id = p.tournament_id
  cross join lateral app.club_formation_options(p.tournament_id, p.club_id) o
  left join app.competition_tactics t on t.club_id = p.club_id and t.competition_id = o.id
  where pr.id = auth.uid() and p.club_id = p_club and o.id = p_competition;

  if result is null then
    raise exception 'La competición no está disponible para tu equipo.';
  end if;
  return result;
end;
$$;

create function public.save_competition_tactics(
  p_club uuid, p_competition text, p_code text, p_instructions text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  tid uuid;
begin
  if p_code is null or p_instructions is null or char_length(btrim(p_code)) > 64
    or char_length(p_instructions) > 4000 or p_code ~ '[[:cntrl:]]' then
    raise exception 'El código admite hasta 64 caracteres y las instrucciones hasta 4000.';
  end if;

  select p.tournament_id into tid
  from public.profiles pr
  join public.presidents p on p.user_id = pr.id and p.tournament_id = pr.active_tournament_id
  join public.squads s on s.president_id = p.id and s.club_id = p.club_id and s.tournament_id = p.tournament_id
  cross join lateral app.club_formation_options(p.tournament_id, p.club_id) o
  where pr.id = auth.uid() and p.club_id = p_club and o.id = p_competition;

  if tid is null then
    raise exception 'La competición no está disponible para tu equipo.';
  end if;

  insert into app.competition_tactics (club_id, competition_id, code, instructions)
  values (p_club, p_competition, btrim(p_code), p_instructions)
  on conflict (club_id, competition_id) do update
  set code = excluded.code, instructions = excluded.instructions;

  perform public.audit(tid, 'tactica.guardada', 'squads',
    'Código e instrucciones actualizados para la competición ' || p_competition, p_club);
  return public.competition_tactics(p_club, p_competition);
end;
$$;

revoke all on function public.competition_tactics(uuid, text),
  public.save_competition_tactics(uuid, text, text, text) from public, anon;
grant execute on function public.competition_tactics(uuid, text),
  public.save_competition_tactics(uuid, text, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
