-- MS AUTO DETAILS — PARTE 11 de 11. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.
begin;
revoke all on function ms_log(text,text,text,jsonb),ms_ensure_receivable(bigint),ms_slot_taken(date,time,integer,bigint),ms_schedule_quote(bigint,jsonb),ms_open_work_order(bigint,text),ms_vehicle_label(bigint),ms_text(text,integer,text,boolean) from public,anon,authenticated;
revoke all on function ms_read(text,jsonb),ms_ops(text,jsonb) from public;
revoke all on function ms_mutate_b(text,jsonb),ms_read_b(text,jsonb),ms_ops_b(text,jsonb) from public,anon,authenticated;
grant execute on function ms_read(text,jsonb),ms_ops(text,jsonb) to authenticated;
-- No Supabase, anon recebe EXECUTE direto por privilégio padrão; as funções administrativas ficam só para usuários autenticados (e ainda checam o administrador).
revoke all on function ms_read(text,jsonb),ms_ops(text,jsonb),ms_services(),ms_dashboard(text),ms_query(text,jsonb),ms_mutate(text,jsonb) from anon;

revoke all on function ms_public_quote(uuid) from public;revoke all on function ms_respond_quote(uuid,text) from public;revoke all on function ms_services() from public;revoke all on function ms_dashboard(text) from public;revoke all on function ms_query(text,jsonb) from public;revoke all on function ms_mutate(text,jsonb) from public;grant execute on function ms_public_quote(uuid),ms_respond_quote(uuid,text) to anon,authenticated,service_role;grant execute on function ms_services(),ms_dashboard(text),ms_query(text,jsonb),ms_mutate(text,jsonb) to authenticated;

alter table service_catalog_state enable row level security;
revoke all on table clients,services,service_catalog_state,quotes,appointments,incomes,expenses,products,stock_entries,product_usage,job_costs,work_orders,job_photos from public,anon,authenticated;
drop policy if exists ms_photos_read on storage.objects;
drop policy if exists ms_photos_insert on storage.objects;
drop policy if exists ms_photos_delete on storage.objects;
create policy ms_photos_read on storage.objects for select to authenticated using(bucket_id='job-photos' and (select public.ms_is_admin()));
create policy ms_photos_insert on storage.objects for insert to authenticated with check(bucket_id='job-photos' and (select public.ms_is_admin()));
create policy ms_photos_delete on storage.objects for delete to authenticated using(bucket_id='job-photos' and (select public.ms_is_admin()));
commit;
-- FIM DA PARTE 11 de 11
