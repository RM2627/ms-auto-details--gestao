-- MS AUTO DETAILS — PARTE 22 de 23. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.

-- MS AUTO DETAILS — PRECIFICAÇÃO PELO TEMPO E PELA MÃO DE OBRA ("Minha hora de trabalho").
-- Guarda quanto vale a hora, o tempo e o custo de produto de cada serviço e entrega os serviços feitos
-- (tempo real pela OS, produtos e custos) para o sistema sugerir preço e mostrar o lucro por hora.
-- Pode ser executado mais de uma vez.
begin;

alter table sales_settings add column if not exists pricing_hour jsonb not null default jsonb_build_object(
 'fixed_costs_cents',0,'salary_cents',0,'equipment_cents',0,'productive_hours',120,
 'margin_percent',30,'card_fee_hundredths',0,'suv_time_percent',20,'pickup_time_percent',35);
alter table services add column if not exists product_cost_cents integer check(product_cost_cents is null or product_cost_cents between 0 and 10000000);

create or replace function ms_pricing_int(p_value text,p_min integer,p_max integer,p_label text) returns integer language plpgsql immutable set search_path=public,pg_temp as $$
begin
 if coalesce(p_value,'') !~ '^[0-9]{1,9}$' or p_value::bigint not between p_min and p_max then
  raise exception 'Confira %.',p_label;
 end if;
 return p_value::integer;
end$$;
revoke all on function ms_pricing_int(text,integer,integer,text) from public,anon,authenticated;

create or replace function ms_pricing(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_id bigint:=case when coalesce(p_data->>'id','') ~ '^[0-9]{1,12}$' then (p_data->>'id')::bigint end;
 v_months integer;v_start date;v_month date:=date_trunc('month',current_date)::date;
begin
 perform ms_require_admin();
 if p_action='config' then
  return jsonb_build_object(
   'settings',(select pricing_hour from sales_settings where id=1),
   -- Média mensal dos 3 últimos meses fechados, sem produtos, equipamentos e custos ligados a um serviço.
   'fixed_costs_hint_cents',(select coalesce(round(sum(amount_cents)/3.0),0)::integer from expenses
     where date>=v_month-interval '3 months' and date<v_month and category not in('Produtos','Equipamentos','Serviço')),
   'months_with_expenses',(select count(distinct date_trunc('month',date)) from expenses where date>=v_month-interval '3 months' and date<v_month),
   'services',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'category',category,'price_cents',price_cents,
     'price_suv_cents',price_suv_cents,'price_pickup_cents',price_pickup_cents,'estimated_minutes',estimated_minutes,
     'product_cost_cents',product_cost_cents,'active',active) order by category,name) from services),'[]'::jsonb));
 end if;
 if p_action='settings_save' then
  update sales_settings set pricing_hour=jsonb_build_object(
   'fixed_costs_cents',ms_pricing_int(p_data->>'fixedCostsCents',0,100000000,'os custos fixos'),
   'salary_cents',ms_pricing_int(p_data->>'salaryCents',0,100000000,'quanto você quer tirar por mês'),
   'equipment_cents',ms_pricing_int(p_data->>'equipmentCents',0,100000000,'o desgaste de equipamentos'),
   'productive_hours',ms_pricing_int(p_data->>'productiveHours',1,400,'as horas trabalhadas no mês (1 a 400)'),
   'margin_percent',ms_pricing_int(p_data->>'marginPercent',0,80,'o lucro desejado (0 a 80%%)'),
   'card_fee_hundredths',ms_pricing_int(p_data->>'cardFeeHundredths',0,2000,'a taxa da maquininha (0 a 20%%)'),
   'suv_time_percent',ms_pricing_int(p_data->>'suvTimePercent',0,200,'o tempo a mais da SUV (0 a 200%%)'),
   'pickup_time_percent',ms_pricing_int(p_data->>'pickupTimePercent',0,200,'o tempo a mais da caminhonete (0 a 200%%)')),
   updated_at=now() where id=1;
  return '{}'::jsonb;
 end if;
 if p_action='service_save' then
  if v_id is null or not exists(select 1 from services where id=v_id) then raise exception 'Serviço não encontrado.';end if;
  update services set
   estimated_minutes=case when p_data ? 'estimatedMinutes' then case when coalesce(p_data->>'estimatedMinutes','')='' then null else ms_pricing_int(p_data->>'estimatedMinutes',5,2880,'o tempo (5 a 2.880 minutos)') end else estimated_minutes end,
   product_cost_cents=case when p_data ? 'productCostCents' then case when coalesce(p_data->>'productCostCents','')='' then null else ms_pricing_int(p_data->>'productCostCents',0,10000000,'o custo de produto') end else product_cost_cents end,
   price_cents=case when p_data ? 'priceCents' then ms_pricing_int(p_data->>'priceCents',0,100000000,'o preço') else price_cents end,
   price_suv_cents=case when p_data ? 'priceSuvCents' then case when coalesce(p_data->>'priceSuvCents','')='' then null else ms_pricing_int(p_data->>'priceSuvCents',0,100000000,'o preço da SUV') end else price_suv_cents end,
   price_pickup_cents=case when p_data ? 'pricePickupCents' then case when coalesce(p_data->>'pricePickupCents','')='' then null else ms_pricing_int(p_data->>'pricePickupCents',0,100000000,'o preço da caminhonete') end else price_pickup_cents end
  where id=v_id;
  perform ms_log('service',v_id::text,'precificacao',p_data);
  return jsonb_build_object('id',v_id);
 end if;
 if p_action='jobs' then
  v_months=ms_pricing_int(coalesce(p_data->>'months','3'),1,24,'o período');
  v_start=(v_month-make_interval(months=>v_months-1))::date;
  return coalesce((select jsonb_agg(x order by x->>'date' desc) from (
   select jsonb_build_object('id',a.id,'date',a.date,'status',a.status,'amount_cents',a.amount_cents,
    'real_minutes',case when w.started_at is not null and w.finished_at is not null
      and extract(epoch from w.finished_at-w.started_at) between 600 and 86400
      then round(extract(epoch from w.finished_at-w.started_at)/60)::integer end,
    'product_cost_cents',coalesce((select sum(cost_cents) from product_usage u where u.appointment_id=a.id and not reversed),0),
    'other_cost_cents',coalesce((select sum(amount_cents) from job_costs c where c.appointment_id=a.id),0),
    'vehicle_size',q.calculation->>'vehicleSize',
    'items',coalesce((select jsonb_agg(jsonb_build_object('service_id',(i->>'serviceId')::bigint,'quantity',coalesce((i->>'quantity')::integer,1),'unit_price_cents',coalesce((i->>'unitPriceCents')::integer,0)))
      from jsonb_array_elements(case when jsonb_typeof(q.calculation->'items')='array' then q.calculation->'items' else '[]'::jsonb end) i
      where coalesce(i->>'serviceId','') ~ '^[0-9]{1,12}$'),'[]'::jsonb)) x
   from appointments a left join quotes q on q.id=a.quote_id left join work_orders w on w.appointment_id=a.id
   where a.date>=v_start and a.date<=current_date and a.status<>'cancelado'
   limit 2000) t),'[]'::jsonb);
 end if;
 raise exception 'Ação inválida.';
end$$;
revoke all on function ms_pricing(text,jsonb) from public,anon,authenticated;
grant execute on function ms_pricing(text,jsonb) to authenticated;

commit;
