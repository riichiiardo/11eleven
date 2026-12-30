-- Patch the installed definitions so tournament-specific history and pool rules survive.
do $migration$
declare
  patch record;
  definition text;
begin
  for patch in
    select * from (values
      ('public.draft_check()', 'if v_tid is null then return null; end if;',
       $guard$if v_tid is null then return null; end if;
  if not (coalesce(public.is_member(v_tid), false) or coalesce(app.has_admin_permission(v_tid,'draft'), false)) then
    raise exception 'Sin acceso al Draft del torneo activo.' using errcode = '42501';
  end if;$guard$),
      ('public.draft_pool(text,text,integer,integer)',
       $old$if v_tid is null then return jsonb_build_object('players', '[]'::jsonb, 'total', 0); end if;$old$,
       $guard$if v_tid is null then return jsonb_build_object('players', '[]'::jsonb, 'total', 0); end if;
  if not (coalesce(public.is_member(v_tid), false) or coalesce(app.has_admin_permission(v_tid,'draft'), false)) then
    raise exception 'Sin acceso al Draft del torneo activo.' using errcode = '42501';
  end if;$guard$),
      ('app.review_draft_entry(uuid,uuid,integer,boolean,text)',
       $old$for update of r0;
  if r.president_id is null or r.status not in ('draft','submitted') or r.revision<>p_revision$old$,
       $guard$for update of r0;
  if r.president_id is null or r.status is distinct from 'submitted' or r.revision is distinct from p_revision$guard$),
      ('app.review_draft_entry(uuid,uuid,integer,boolean,text)',
       $old$select e into item from jsonb_array_elements(r.entries) e$old$,
       $guard$if p_approve and not coalesce(app.is_admin(tid), false) then
    perform 1 from public.presidents p
      where p.id=p_president_id and p.tournament_id=tid and p.user_id is distinct from auth.uid()
      for share;
    if not found then
      raise exception 'Otro revisor debe aprobar las altas de tu equipo.' using errcode = '42501';
    end if;
  end if;
  select e into item from jsonb_array_elements(r.entries) e$guard$),
      ('app.review_draft_entry(uuid,uuid,integer,boolean,text)',
       $old$status=case when r.status='draft' then 'draft' when exists$old$,
       'status=case when exists'),
      ('public.approve_departure(uuid,uuid,text)',
       'if r.offer_id is null and r.pending then',
       $guard$if not coalesce(app.is_admin(tid), false) then
   perform 1 from public.presidents p
     where p.id=p_president and p.tournament_id=tid and p.user_id is distinct from auth.uid()
     for share;
   if not found then
     raise exception 'Otro revisor debe aprobar las bajas de tu equipo.' using errcode = '42501';
   end if;
 end if;
 if r.offer_id is null and r.pending then$guard$)
    ) as changes(signature, previous, replacement)
  loop
    definition := pg_get_functiondef(patch.signature::regprocedure);
    if strpos(definition, patch.replacement) > 0 then continue; end if;
    if array_length(string_to_array(definition, patch.previous),1) is distinct from 2 then
      raise exception 'Definición inesperada de %', patch.signature;
    end if;
    execute replace(definition, patch.previous, patch.replacement);
  end loop;
end;
$migration$;
