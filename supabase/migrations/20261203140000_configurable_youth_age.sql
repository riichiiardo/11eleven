begin;

-- Preserve the deployed rule functions and their existing permissions.
do $migration$
declare
  definition text;
  updated text;
begin
  definition := pg_get_functiondef('public.save_rule_configuration(jsonb,text)'::regprocedure);
  updated := replace(definition, $match$    perform public.assert_rule_range(comp->'u20',11);$match$,
    $replacement$    if comp ? 'youthAgeLimit' then
      if jsonb_typeof(comp->'youthAgeLimit') <> 'number' then
        raise exception 'La edad límite juvenil debe ser un entero entre 1 y 100.';
      end if;
      if (comp->>'youthAgeLimit')::numeric not between 1 and 100
         or trunc((comp->>'youthAgeLimit')::numeric) <> (comp->>'youthAgeLimit')::numeric then
        raise exception 'La edad límite juvenil debe ser un entero entre 1 y 100.';
      end if;
    end if;
    perform public.assert_rule_range(comp->'u20',11);$replacement$);
  if updated = definition then
    raise exception 'No se encontró la validación de reglas juveniles.';
  end if;
  execute updated;

  definition := pg_get_functiondef('app.assert_competition_lineup(uuid,uuid,jsonb,text)'::regprocedure);
  updated := replace(definition, $match$(p->>'age')::int<20$match$,
    $replacement$(p->>'age')::int < coalesce((active->>'youthAgeLimit')::numeric, 20)$replacement$);
  if updated = definition then
    raise exception 'No se encontró el límite de edad en la validación del XI.';
  end if;
  updated := replace(updated, 'el XI incumple el rango de sub-20 de esta competición.',
    'el XI incumple el cupo de jugadores juveniles de esta competición.');
  execute updated;
end;
$migration$;

commit;
