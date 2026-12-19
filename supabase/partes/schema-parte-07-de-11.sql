-- MS AUTO DETAILS — PARTE 7 de 11. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.
begin;
-- Leitura administrativa da nova interface.
-- ms_read foi dividida em duas partes (ms_read e ms_read_b) só para caber no SQL Editor; o comportamento é o mesmo.
create or replace function ms_read_b(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare rid bigint:=case when coalesce(p_data->>'id','') ~ '^[0-9]{1,18}$' then (p_data->>'id')::bigint else null end;d0 date;d1 date;today date;result jsonb;
begin
 perform ms_require_admin();
 if p_action='inspections' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'inspected_at',n.inspected_at,'client',c.name,'client_id',c.id,'vehicle_id',n.vehicle_id,'vehicle_label',ms_vehicle_label(n.vehicle_id),'vehicle_plate',v.plate,'appointment_id',n.appointment_id,'marks',(select count(*) from inspection_marks m where m.inspection_id=n.id),'photos',(select count(*) from job_photos p where p.inspection_id=n.id)) order by n.inspected_at desc) from inspections n join clients c on c.id=n.client_id join vehicles v on v.id=n.vehicle_id where (coalesce(p_data->>'vehicleId','')='' or n.vehicle_id=(p_data->>'vehicleId')::bigint) limit 200),'[]'::jsonb);
 end if;

 if p_action='inspection' then
  if not exists(select 1 from inspections where id=rid) then raise exception 'Vistoria não encontrada.';end if;
  return jsonb_build_object(
   'inspection',(select to_jsonb(n) from inspections n where id=rid),
   'client',(select to_jsonb(c) from clients c join inspections n on n.client_id=c.id where n.id=rid),
   'vehicle',(select to_jsonb(v) from vehicles v join inspections n on n.vehicle_id=v.id where n.id=rid),
   'appointment',(select to_jsonb(a) from appointments a join inspections n on n.appointment_id=a.id where n.id=rid),
   'marks',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from inspection_marks m where m.inspection_id=rid),'[]'::jsonb),
   'photos',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'region',p.region,'caption',p.caption,'created_at',p.created_at) order by p.created_at) from job_photos p where p.inspection_id=rid),'[]'::jsonb),
   'settings',(select to_jsonb(s) from company_settings s where id=1));
 end if;

 if p_action='overview' then
  today=coalesce(nullif(p_data->>'today','')::date,current_date);
  d0=date_trunc('month',coalesce(nullif(p_data->>'month','')||'-01',to_char(today,'YYYY-MM-01'))::date)::date;d1=(d0+interval '1 month')::date;
  return jsonb_build_object(
   'today',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'time',a.time,'duration_minutes',a.duration_minutes,'client',a.client,'service',a.service,'status',a.status,'location',a.location,'confirmed_at',a.confirmed_at,'vehicle_label',ms_vehicle_label(a.vehicle_id),'work_order_status',w.status,'work_order_number',w.number) order by a.time) from appointments a left join work_orders w on w.appointment_id=a.id where a.date=today and a.status<>'cancelado'),'[]'::jsonb),
   'upcoming',coalesce((select jsonb_agg(x order by x->>'date',x->>'time') from (select jsonb_build_object('id',a.id,'date',a.date,'time',a.time,'client',a.client,'service',a.service,'location',a.location,'confirmed_at',a.confirmed_at,'vehicle_label',ms_vehicle_label(a.vehicle_id)) x from appointments a where a.date>today and a.date<=today+7 and a.status='agendado' order by a.date,a.time limit 12) s),'[]'::jsonb),
   'pending_quotes',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'client',q.client,'amount_cents',q.amount_cents,'date',q.date,'valid_until',q.valid_until) order by q.date desc) from quotes q where q.status='pendente'),'[]'::jsonb),
   'approved_unscheduled',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'client',q.client,'amount_cents',q.amount_cents,'decided_at',q.decided_at,'decision_source',q.decision_source) order by q.decided_at nulls last) from quotes q where q.status='aprovado' and not exists(select 1 from appointments a where a.quote_id=q.id and a.status<>'cancelado')),'[]'::jsonb),
   'work_orders',coalesce((select jsonb_object_agg(status,total) from (select w.status,count(*) total from work_orders w group by w.status) s),'{}'::jsonb),
   'receivable_cents',coalesce((select sum(amount_cents) from incomes where status='pendente'),0),
   'receivable_count',(select count(*) from incomes where status='pendente'),
   'payable_cents',coalesce((select sum(amount_cents) from expenses where status='pendente'),0),
   'payable_count',(select count(*) from expenses where status='pendente'),
   'month_received_cents',coalesce((select sum(amount_cents) from incomes where status='recebido' and date>=d0 and date<d1),0),
   'month_received_count',(select count(*) from incomes where status='recebido' and date>=d0 and date<d1),
   'month_expenses_cents',coalesce((select sum(amount_cents) from expenses where status='pago' and date>=d0 and date<d1),0),
   'month_completed_count',(select count(*) from appointments where status='concluido' and coalesce(completed_date,date)>=d0 and coalesce(completed_date,date)<d1),
   'top_services',coalesce((select jsonb_agg(t order by (t->>'total_cents')::bigint desc) from (select jsonb_build_object('name',name,'quantity',sum(qty),'total_cents',sum(total)) t from (
      select i->>'description' name,(i->>'quantity')::bigint qty,(i->>'quantity')::bigint*(i->>'unitPriceCents')::bigint total from appointments a join quotes q on q.id=a.quote_id,jsonb_array_elements(coalesce(q.calculation->'items','[]'::jsonb)) i where a.status='concluido' and coalesce(a.completed_date,a.date)>=d0 and coalesce(a.completed_date,a.date)<d1
      union all select a.service,1,a.amount_cents from appointments a left join quotes q on q.id=a.quote_id where a.status='concluido' and coalesce(a.completed_date,a.date)>=d0 and coalesce(a.completed_date,a.date)<d1 and (q.id is null or q.calculation is null)) u group by name order by sum(total) desc limit 5) s),'[]'::jsonb),
   'low_stock',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'unit',unit,'stock_milli',stock_milli,'minimum_milli',minimum_milli)) from products where minimum_milli>0 and stock_milli<=minimum_milli),'[]'::jsonb));
 end if;

 if p_action='report' then
  d0=(p_data->>'start')::date;d1=(p_data->>'end')::date;
  if d0 is null or d1 is null or d1<=d0 or d1-d0>800 then raise exception 'Período inválido.';end if;
  return jsonb_build_object(
   'received_cents',coalesce((select sum(amount_cents) from incomes where status='recebido' and date>=d0 and date<d1),0),
   'received_count',(select count(*) from incomes where status='recebido' and date>=d0 and date<d1),
   'expenses_cents',coalesce((select sum(amount_cents) from expenses where status='pago' and date>=d0 and date<d1),0),
   'completed_count',(select count(*) from appointments where status='concluido' and coalesce(completed_date,date)>=d0 and coalesce(completed_date,date)<d1),
   'quotes_total',(select count(*) from quotes where date>=d0 and date<d1),
   'quotes_approved',(select count(*) from quotes where date>=d0 and date<d1 and status='aprovado'),
   'quotes_refused',(select count(*) from quotes where date>=d0 and date<d1 and status='recusado'),
   'by_month',coalesce((select jsonb_agg(jsonb_build_object('month',to_char(m,'YYYY-MM'),'received_cents',coalesce((select sum(amount_cents) from incomes where status='recebido' and date>=m and date<m+interval '1 month'),0),'expenses_cents',coalesce((select sum(amount_cents) from expenses where status='pago' and date>=m and date<m+interval '1 month'),0)) order by m) from generate_series(date_trunc('month',d0),d1-1,interval '1 month') m),'[]'::jsonb),
   'by_method',coalesce((select jsonb_agg(jsonb_build_object('method',payment_method,'total_cents',t,'count',n)) from (select payment_method,sum(amount_cents) t,count(*) n from incomes where status='recebido' and date>=d0 and date<d1 group by payment_method order by 2 desc) s),'[]'::jsonb),
   'by_category',coalesce((select jsonb_agg(jsonb_build_object('category',category,'total_cents',t)) from (select category,sum(amount_cents) t from expenses where status='pago' and date>=d0 and date<d1 group by category order by 2 desc) s),'[]'::jsonb),
   'top_services',coalesce((select jsonb_agg(jsonb_build_object('name',name,'quantity',qty,'total_cents',total) order by total desc) from (select name,sum(qty) qty,sum(total) total from (
      select i->>'description' name,(i->>'quantity')::bigint qty,(i->>'quantity')::bigint*(i->>'unitPriceCents')::bigint total from appointments a join quotes q on q.id=a.quote_id,jsonb_array_elements(coalesce(q.calculation->'items','[]'::jsonb)) i where a.status='concluido' and coalesce(a.completed_date,a.date)>=d0 and coalesce(a.completed_date,a.date)<d1
      union all select a.service,1,a.amount_cents from appointments a left join quotes q on q.id=a.quote_id where a.status='concluido' and coalesce(a.completed_date,a.date)>=d0 and coalesce(a.completed_date,a.date)<d1 and (q.id is null or q.calculation is null)) u group by name order by 3 desc limit 10) s),'[]'::jsonb),
   'new_clients',(select count(*) from clients where created_at>=d0 and created_at<d1),
   'returning_clients',(select count(*) from (select client_id from appointments where status='concluido' and client_id is not null and coalesce(completed_date,date)<d1 group by client_id having count(*)>=2 and max(coalesce(completed_date,date))>=d0) r),
   'payables',coalesce((select jsonb_agg(to_jsonb(e) order by e.date) from expenses e where e.status='pendente'),'[]'::jsonb));
 end if;

 raise exception 'Consulta inválida.';
end$$;
commit;
-- FIM DA PARTE 7 de 11
