-- MS AUTO DETAILS — PARTE 18 de 22. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.

-- MS AUTO DETAILS — NUMERAÇÃO SEM BURACOS.
-- Ao excluir um orçamento (ou a OS dele), o próximo número volta a seguir o maior que ainda existe.
-- Ex.: orçamentos 1, 2 e 3; apagou o 3 → o próximo é o 3 de novo. Apagou todos → começa do 1.
-- Os links enviados aos clientes usam um código secreto, não o número, então nada se mistura.
-- Pode ser executado mais de uma vez.
begin;

create or replace function ms_renumber() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform setval(pg_get_serial_sequence('quotes','id'),coalesce((select max(id) from quotes),0)+1,false);
 perform setval(pg_get_serial_sequence('work_orders','number'),coalesce((select max(number) from work_orders),0)+1,false);
 return null;
end$$;
revoke all on function ms_renumber() from public,anon,authenticated;

drop trigger if exists ms_renumber_quotes on quotes;
create trigger ms_renumber_quotes after delete on quotes for each statement execute function ms_renumber();
drop trigger if exists ms_renumber_work_orders on work_orders;
create trigger ms_renumber_work_orders after delete on work_orders for each statement execute function ms_renumber();

commit;
