-- MS AUTO DETAILS — PARTE 11 de 12. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.

revoke all on function ms_log(text,text,text,jsonb),ms_ensure_receivable(bigint),ms_slot_taken(date,time,integer,bigint),ms_schedule_quote(bigint,jsonb),ms_open_work_order(bigint,text),ms_vehicle_label(bigint),ms_text(text,integer,text,boolean) from public,anon,authenticated;
revoke all on function ms_read(text,jsonb),ms_ops(text,jsonb) from public;
revoke all on function ms_mutate_b(text,jsonb),ms_read_b(text,jsonb),ms_ops_b(text,jsonb) from public,anon,authenticated;
grant execute on function ms_read(text,jsonb),ms_ops(text,jsonb) to authenticated;
-- No Supabase, anon recebe EXECUTE direto por privilégio padrão; as funções administrativas ficam só para usuários autenticados (e ainda checam o administrador).
revoke all on function ms_read(text,jsonb),ms_ops(text,jsonb),ms_services(),ms_dashboard(text),ms_query(text,jsonb),ms_mutate(text,jsonb) from anon;


-- Catálogo de serviços: categorias, configurações do catálogo e versão pública opcional.
create or replace function ms_services_category() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if btrim(coalesce(new.category,''))<>'' then insert into service_categories(name) values(btrim(new.category)) on conflict(name) do nothing;end if;
 return new;
end$$;
drop trigger if exists services_category on services;
create trigger services_category after insert or update of category on services for each row execute function ms_services_category();

drop function if exists ms_catalog_data(boolean);
create or replace function ms_catalog_data(p_with_prices boolean,p_segment text default null) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object(
  'company',(select jsonb_build_object('trade_name',s.trade_name,'contact',s.phone,'instagram',s.instagram,'address',s.address,'email',s.email) from company_settings s where s.id=1),
  'show_prices',p_with_prices,
  'segment',p_segment,
  'categories',coalesce((select jsonb_agg(jsonb_build_object('name',c.name,'segment',c.segment,'services',x.items) order by case c.segment when 'automotiva' then 0 else 1 end,c.position,c.name) from service_categories c
    join lateral (select jsonb_agg(jsonb_build_object('name',v.name,'description',v.description,'image_path',v.image_path,'price_cents',case when p_with_prices then v.price_cents end) order by v.name) items from services v where v.category=c.name and v.active and v.price_cents is not null) x on x.items is not null
    where p_segment is null or c.segment=p_segment),'[]'::jsonb));
$$;

create or replace function ms_catalog(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare rid bigint:=case when coalesce(p_data->>'id','') ~ '^[0-9]{1,18}$' then (p_data->>'id')::bigint else null end;v_name text;v_old text;v_pos integer;v_target integer;
begin
 perform ms_require_admin();
 if p_action='categories' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'position',c.position,'segment',c.segment,'services',(select count(*) from services v where v.category=c.name)) order by c.position,c.name) from service_categories c),'[]'::jsonb);
 end if;
 if p_action='category_save' then
  v_name=ms_text(p_data->>'name',100,'o nome da categoria',true);
  if exists(select 1 from service_categories where lower(name)=lower(v_name) and id is distinct from rid) then raise exception 'Já existe a categoria %.',v_name;end if;
  if rid is null then
   insert into service_categories(name,position,segment) values(v_name,coalesce((select max(position)+1 from service_categories),1),case when p_data->>'segment'='estofados' then 'estofados' else 'automotiva' end) returning id into rid;
  else
   select name into v_old from service_categories where id=rid for update;
   if v_old is null then raise exception 'Categoria não encontrada.';end if;
   update service_categories set name=v_name,segment=case when p_data->>'segment' in('automotiva','estofados') then p_data->>'segment' else segment end where id=rid;
   update services set category=v_name where category=v_old;
  end if;
  return jsonb_build_object('id',rid,'name',v_name);
 end if;
 if p_action='category_delete' then
  select name into v_old from service_categories where id=rid;
  if v_old is null then raise exception 'Categoria não encontrada.';end if;
  if exists(select 1 from services where category=v_old) then raise exception 'A categoria % ainda tem serviços. Mova ou exclua os serviços antes.',v_old;end if;
  delete from service_categories where id=rid;
  return '{}'::jsonb;
 end if;
 if p_action='category_move' then
  if p_data->>'direction' not in('up','down') then raise exception 'Direção inválida.';end if;
  update service_categories c set position=o.n from (select id,(row_number() over(order by position,name))::integer n from service_categories) o where c.id=o.id;
  select position into v_pos from service_categories where id=rid;
  if v_pos is null then raise exception 'Categoria não encontrada.';end if;
  -- troca com a vizinha da mesma área (automotiva/estofados)
  select position into v_target from service_categories o where o.segment=(select segment from service_categories where id=rid)
   and case when p_data->>'direction'='up' then o.position<v_pos else o.position>v_pos end
   order by case when p_data->>'direction'='up' then -o.position else o.position end limit 1;
  if v_target is not null then
   update service_categories set position=v_pos where position=v_target;
   update service_categories set position=v_target where id=rid;
  end if;
  return '{}'::jsonb;
 end if;
 if p_action='service_image' then
  if not exists(select 1 from services where id=rid) then raise exception 'Serviço não encontrado.';end if;
  if coalesce(p_data->>'path','')<>'' and p_data->>'path' !~ ('^s'||rid||'/[0-9a-f-]{36}\.(jpg|png|webp)$') then raise exception 'Imagem inválida.';end if;
  select image_path into v_old from services where id=rid;
  update services set image_path=coalesce(p_data->>'path','') where id=rid;
  return jsonb_build_object('old',v_old);
 end if;
 if p_action='catalog_settings' then
  update company_settings set catalog_public=coalesce((p_data->>'public')::boolean,catalog_public),catalog_show_prices=coalesce((p_data->>'showPrices')::boolean,catalog_show_prices),updated_at=now() where id=1;
  return (select jsonb_build_object('catalog_public',catalog_public,'catalog_show_prices',catalog_show_prices) from company_settings where id=1);
 end if;
 if p_action='catalog' then
  return ms_catalog_data(coalesce((p_data->>'prices')::boolean,true),case when p_data->>'segment' in('automotiva','estofados') then p_data->>'segment' end)||(select jsonb_build_object('catalog_public',catalog_public,'catalog_show_prices',catalog_show_prices) from company_settings where id=1);
 end if;
 raise exception 'Consulta inválida.';
end$$;

-- Página pública do catálogo: só responde se a empresa ativar a publicação nas configurações.
drop function if exists ms_public_catalog();
create or replace function ms_public_catalog(p_area text default null) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select case when s.catalog_public then ms_catalog_data(s.catalog_show_prices,case when p_area in('automotiva','estofados') then p_area end) else null end from company_settings s where s.id=1
$$;
revoke all on function ms_services_category(),ms_catalog_data(boolean,text) from public,anon,authenticated;
revoke all on function ms_catalog(text,jsonb),ms_public_catalog(text) from public,anon,authenticated;
grant execute on function ms_catalog(text,jsonb) to authenticated;
grant execute on function ms_public_catalog(text) to anon,authenticated;

revoke all on function ms_public_quote(uuid) from public;revoke all on function ms_respond_quote(uuid,text) from public;revoke all on function ms_services() from public;revoke all on function ms_dashboard(text) from public;revoke all on function ms_query(text,jsonb) from public;revoke all on function ms_mutate(text,jsonb) from public;grant execute on function ms_public_quote(uuid),ms_respond_quote(uuid,text) to anon,authenticated,service_role;grant execute on function ms_services(),ms_dashboard(text),ms_query(text,jsonb),ms_mutate(text,jsonb) to authenticated;

alter table service_catalog_state enable row level security;
revoke all on table clients,services,service_catalog_state,quotes,appointments,incomes,expenses,products,stock_entries,product_usage,job_costs,work_orders,job_photos from public,anon,authenticated;
drop policy if exists ms_photos_read on storage.objects;
drop policy if exists ms_photos_insert on storage.objects;
drop policy if exists ms_photos_delete on storage.objects;
create policy ms_photos_read on storage.objects for select to authenticated using(bucket_id='job-photos' and (select public.ms_is_admin()));
create policy ms_photos_insert on storage.objects for insert to authenticated with check(bucket_id='job-photos' and (select public.ms_is_admin()));
create policy ms_photos_delete on storage.objects for delete to authenticated using(bucket_id='job-photos' and (select public.ms_is_admin()));
drop policy if exists ms_service_images_read on storage.objects;
drop policy if exists ms_service_images_insert on storage.objects;
drop policy if exists ms_service_images_delete on storage.objects;
create policy ms_service_images_read on storage.objects for select to authenticated using(bucket_id='service-images' and (select public.ms_is_admin()));
create policy ms_service_images_insert on storage.objects for insert to authenticated with check(bucket_id='service-images' and (select public.ms_is_admin()));
create policy ms_service_images_delete on storage.objects for delete to authenticated using(bucket_id='service-images' and (select public.ms_is_admin()));
commit;
