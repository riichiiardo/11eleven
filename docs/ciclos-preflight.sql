-- 11Eleven. Solo inventario. Revísalo con el rol de mantenimiento.
begin transaction read only;
select o.tournament_id,o.id,o.status,o.created_at,o.agreed_at,o.requested_player_ids,o.offered_player_ids,
 o.cash,o.seller_club_id,o.bidder_club_id, b.budget as comprador,v.budget as vendedor
from public.offers o left join public.presidents b on b.id=o.bidder_president_id
left join public.presidents v on v.id=o.seller_president_id
where o.status in ('aceptada','reservada','negociacion','borrador')
order by o.tournament_id,o.created_at;
select tournament_id,id,status,started_at,closed_at,round,current_index,cardinality("order") participantes,
 current_deadline,outgoing_cycle_id from public.drafts;
select tournament_id,club_id,player_id,availability,sold_offer_id,sold_to_club_id from public.squad_players
where availability='vendido';
select tournament_id, status, count(*) from app.draft_outgoing group by tournament_id,status;
select tournament_id,president_id,status,revision,jsonb_array_length(entries) altas,jsonb_array_length(outgoing) bajas
from app.draft_prelists where entries<>'[]' or outgoing<>'[]';
select tournament_id,club_id,id,budget from public.presidents where budget<0;
-- Una coincidencia no demuestra que el abono esté duplicado.
select tournament_id,president_id,amount,lower(trim(concept)) motivo,granted_by,count(*) veces,
 min(created_at) primero,max(created_at) ultimo,array_agg(id order by created_at) recibos
from public.budget_grants group by tournament_id,president_id,amount,lower(trim(concept)),granted_by,date_trunc('minute',created_at)
having count(*)>1;
select (select count(*) from public.fixtures) partidos_historicos,
 (select count(*) from public.fixture_reports) actas_historicas,
 (select count(*) from app.competition_results) actas,
 (select count(*) from app.competition_results where verified) verificadas;
select n.nspname, c.relname, p.conname,pg_get_constraintdef(p.oid)
from pg_constraint p join pg_class c on c.oid=p.conrelid join pg_namespace n on n.oid=c.relnamespace
where c.relname in ('offers','draft_picks','drafts','squad_players','draft_prelists','draft_outgoing') and p.contype in('c','u','f');
select t.tgrelid::regclass, t.tgname,pg_get_triggerdef(t.oid) from pg_trigger t
where t.tgrelid in ('public.drafts'::regclass,'public.offers'::regclass,'public.squad_players'::regclass,'app.draft_prelists'::regclass)
and not t.tgisinternal;
select schemaname,tablename,roles,cmd,permissive,qual,with_check from pg_policies where tablename in
('fixture_reports','fixtures','competition_results','offers','draft_picks','chat_messages');
-- Diferencias respecto a las funciones leídas. Una firma adicional o ausente también se revisa.
with expected(ns,name,digest) as (values
 ('app','advance_draft_turn','182baafbeb122bfd7373ae7beea0e42e'),
 ('app','advance_expired_draft','5affb34b8c7f039e0bdbcfbaa5639100'),
 ('app','chat_fixture_event','2fad7f109c54df46a3082155c8a05df0'),
 ('app','chat_history','62322d64758951c58e399f877c8a0720'),
 ('app','chat_inbox','a20ae994496a962c3ecfd1bba42eba69'),
 ('app','competition_archive','bedc17d3268585b026e950028494af99'),
 ('app','draft_prelist_state','0c8c8252ca539d4194d45e1f8e28da6c'),
 ('app','next_prelist_pick','d3edae04fe1d99720a2a3417bfafc2b0'),
 ('app','save_draft_prelist','58af84c820c69bd0d2fa244b123a8801'),
 ('app','settle_draft_outgoing','f859b50b9d27b98f81088d8481db1f47'),
 ('public','change_squad_availability','cde87f4a09a829e4f3adefee43e6ee05'),
 ('public','competition_summary_json','513f6a71336f3a82f09b7668c3fccaa5'),
 ('public','create_offer','eadbf561cc89f3f7d560bf6017d8da20'),
 ('public','create_transfer','3707c8c1575c194954f81317fb1e41c1'),
 ('public','draft_submit_replacement','a657e37d12fafae45f4ffb29728b2cda'),
 ('public','draft_pick','a28ddc657fe2fb4eeb3d97fdd03aff0a'),
 ('public','draft_prepare','b2967b77786800f17d6f12cf43487c9a'),
 ('public','draft_summary_json','aa0dea96337665b9f02d70881274ddc8'),
 ('public','generate_calendar','e487a91d7c7c4e8c30e60cad0f13beee'),
 ('public','market_browse','62e6beba0f137fc902af1a63ebfc720b'),
 ('public','market_overview','38b36872baae9a9deaa4cca206dfcd05'),
 ('public','market_summary_json','7c89888f16849d0b4db9a76cdc3d21a4'),
 ('public','respond_offer','4c2d7d190f306cb883591fe4501936ec'),
 ('public','tournament_json','caceb12b3d2b942e3a36eac1c66b5c08'),
 ('public','tournament_state','29fa396e33e4357b131f3fbe42d0a087')
), installed as (
 select n.nspname ns,p.proname name,p.oid::regprocedure signature,md5(rtrim(pg_get_functiondef(p.oid))) fingerprint,pg_get_functiondef(p.oid) def
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','app') and p.prokind='f'
)
select e.ns,e.name,i.signature,i.fingerprint,e.digest,i.def from expected e left join installed i using (ns,name)
where i.fingerprint is distinct from e.digest;
select n.nspname,p.oid::regprocedure rpc,p.proacl,pg_get_functiondef(p.oid)
from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('app','public')
and p.prokind='f' and proname~'(offer|draft|transfer|market|prelist|squad|competition|fixture|tournament|budget|president|chat|fund|grant|receipt|approve|reserve|market|calendar|matchday)'
order by 1,2;
-- Deben aparecer dos filas con YES para permitir la custodia temporal.
select table_name, is_nullable from information_schema.columns
where table_schema = 'public' and table_name in ('squads', 'squad_players')
and column_name = 'president_id';
rollback;
