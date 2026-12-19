-- MS AUTO DETAILS — PARTE 8 de 11. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.
begin;
create or replace function ms_read(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare rid bigint:=case when coalesce(p_data->>'id','') ~ '^[0-9]{1,18}$' then (p_data->>'id')::bigint else null end;d0 date;d1 date;today date;result jsonb;
begin
 perform ms_require_admin();
 if p_action='settings' then return (select to_jsonb(s) from company_settings s where id=1);end if;

 if p_action='clients' then
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.name) from(
   select c.*,coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at) from vehicles v where v.client_id=c.id and v.active),'[]'::jsonb) vehicles,
    (select count(*) from appointments a where a.client_id=c.id and a.status='concluido') completed_count,
    (select max(date) from appointments a where a.client_id=c.id and a.status='concluido') last_service_date,
    coalesce((select sum(amount_cents) from incomes i where i.client_id=c.id and i.status='recebido'),0) received_cents
   from clients c)x),'[]'::jsonb);
 end if;

 if p_action='client' then
  if not exists(select 1 from clients where id=rid) then raise exception 'Cliente não encontrado.';end if;
  return jsonb_build_object(
   'client',(select to_jsonb(c) from clients c where id=rid),
   'vehicles',coalesce((select jsonb_agg(to_jsonb(v) order by v.active desc,v.created_at) from vehicles v where v.client_id=rid),'[]'::jsonb),
   'quotes',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'date',q.date,'service',q.service,'amount_cents',q.amount_cents,'status',q.status,'decision_source',q.decision_source,'vehicle_id',q.vehicle_id) order by q.date desc,q.id desc) from quotes q where q.client_id=rid),'[]'::jsonb),
   'appointments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'date',a.date,'time',a.time,'service',a.service,'amount_cents',a.amount_cents,'status',a.status,'vehicle_id',a.vehicle_id,'work_order_status',w.status,'work_order_number',w.number) order by a.date desc,a.time desc) from appointments a left join work_orders w on w.appointment_id=a.id where a.client_id=rid),'[]'::jsonb),
   'incomes',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'date',i.date,'service',i.service,'amount_cents',i.amount_cents,'status',i.status,'payment_method',i.payment_method) order by i.date desc,i.id desc) from incomes i where i.client_id=rid),'[]'::jsonb),
   'inspections',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'inspected_at',n.inspected_at,'vehicle_id',n.vehicle_id,'marks',(select count(*) from inspection_marks m where m.inspection_id=n.id),'photos',(select count(*) from job_photos p where p.inspection_id=n.id)) order by n.inspected_at desc) from inspections n where n.client_id=rid),'[]'::jsonb));
 end if;

 if p_action='vehicle' then
  if not exists(select 1 from vehicles where id=rid) then raise exception 'Veículo não encontrado.';end if;
  return jsonb_build_object(
   'vehicle',(select to_jsonb(v)||jsonb_build_object('client_name',c.name) from vehicles v join clients c on c.id=v.client_id where v.id=rid),
   'quotes',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'date',q.date,'service',q.service,'amount_cents',q.amount_cents,'status',q.status) order by q.date desc) from quotes q where q.vehicle_id=rid),'[]'::jsonb),
   'appointments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'date',a.date,'time',a.time,'service',a.service,'status',a.status,'completed_date',a.completed_date,'work_order_number',w.number,'work_order_status',w.status) order by a.date desc) from appointments a left join work_orders w on w.appointment_id=a.id where a.vehicle_id=rid),'[]'::jsonb),
   'inspections',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'inspected_at',n.inspected_at,'odometer_km',n.odometer_km,'appointment_id',n.appointment_id,'marks',(select count(*) from inspection_marks m where m.inspection_id=n.id),'photos',(select count(*) from job_photos p where p.inspection_id=n.id)) order by n.inspected_at desc) from inspections n where n.vehicle_id=rid),'[]'::jsonb),
   'photos',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'stage',p.stage,'region',p.region,'caption',p.caption,'created_at',p.created_at) order by p.created_at desc) from job_photos p left join appointments a on a.id=p.appointment_id left join inspections n on n.id=p.inspection_id where a.vehicle_id=rid or n.vehicle_id=rid),'[]'::jsonb));
 end if;

 if p_action='quote' then
  if not exists(select 1 from quotes where id=rid) then raise exception 'Orçamento não encontrado.';end if;
  return jsonb_build_object(
   'quote',(select to_jsonb(q)||jsonb_build_object('appointment',(select to_jsonb(a) from appointments a where a.quote_id=q.id),'income',(select to_jsonb(i) from incomes i where i.quote_id=q.id),'work_order_number',(select w.number from work_orders w join appointments a on a.id=w.appointment_id where a.quote_id=q.id)) from quotes q where id=rid),
   'client',(select to_jsonb(c) from clients c join quotes q on q.client_id=c.id where q.id=rid),
   'vehicle',(select to_jsonb(v) from vehicles v join quotes q on q.vehicle_id=v.id where q.id=rid),
   'settings',(select to_jsonb(s) from company_settings s where id=1),
   'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.at) from ms_events e where e.entity='quote' and e.entity_id=rid::text),'[]'::jsonb));
 end if;

 if p_action='calendar' then
  d0=(p_data->>'start')::date;d1=(p_data->>'end')::date;
  if d0 is null or d1 is null or d1<d0 or d1-d0>62 then raise exception 'Período inválido.';end if;
  return coalesce((select jsonb_agg(to_jsonb(a)||jsonb_build_object('income_id',(select id from incomes i where i.appointment_id=a.id),'income_status',(select status from incomes i where i.appointment_id=a.id or (a.quote_id is not null and i.quote_id=a.quote_id) limit 1),'quote_status',q.status,'quote_decision_source',q.decision_source,'vehicle_label',ms_vehicle_label(a.vehicle_id),'vehicle_plate',(select plate from vehicles v where v.id=a.vehicle_id),'work_order_number',w.number,'work_order_status',w.status) order by a.date,a.time) from appointments a left join quotes q on q.id=a.quote_id left join work_orders w on w.appointment_id=a.id where a.date>=d0 and a.date<d1),'[]'::jsonb);
 end if;

 if p_action='work_orders' then
  return coalesce((select jsonb_agg(jsonb_build_object('number',w.number,'appointment_id',w.appointment_id,'status',w.status,'responsible',w.responsible,'date',a.date,'time',a.time,'client',a.client,'client_id',a.client_id,'service',a.service,'amount_cents',a.amount_cents,'vehicle_label',ms_vehicle_label(coalesce(w.vehicle_id,a.vehicle_id)),'vehicle_plate',(select plate from vehicles v where v.id=coalesce(w.vehicle_id,a.vehicle_id)),'quote_id',a.quote_id,'inspection_id',w.inspection_id,'appointment_status',a.status) order by case w.status when 'em_execucao' then 0 when 'recebido' then 1 when 'aguardando_finalizacao' then 2 when 'aguardando' then 3 when 'concluido' then 4 else 5 end,a.date desc,a.time desc) from work_orders w join appointments a on a.id=w.appointment_id where (p_data->>'status' is null or p_data->>'status'='' or w.status=p_data->>'status') and (coalesce(p_data->>'all','')='1' or w.status not in('entregue','cancelado') or a.date>=current_date-30)),'[]'::jsonb);
 end if;

 if p_action='work_order' then
  if not exists(select 1 from work_orders where appointment_id=rid) then return null;end if;
  return jsonb_build_object(
   'work_order',(select to_jsonb(w) from work_orders w where appointment_id=rid),
   'appointment',(select to_jsonb(a) from appointments a where id=rid),
   'quote',(select to_jsonb(q) from quotes q join appointments a on a.quote_id=q.id where a.id=rid),
   'client',(select to_jsonb(c) from clients c join appointments a on a.client_id=c.id where a.id=rid),
   'vehicle',(select to_jsonb(v) from vehicles v join work_orders w on v.id=coalesce(w.vehicle_id,(select vehicle_id from appointments where id=rid)) where w.appointment_id=rid),
   'income',(select to_jsonb(i) from incomes i join appointments a on a.id=rid where i.appointment_id=rid or (a.quote_id is not null and i.quote_id=a.quote_id) limit 1),
   'inspection',(select to_jsonb(n)||jsonb_build_object('marks',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from inspection_marks m where m.inspection_id=n.id),'[]'::jsonb),'photos',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'region',p.region,'caption',p.caption) order by p.created_at) from job_photos p where p.inspection_id=n.id),'[]'::jsonb)) from inspections n where n.id=(select inspection_id from work_orders where appointment_id=rid)),
   'photos',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'stage',p.stage,'caption',p.caption) order by p.created_at) from job_photos p where p.appointment_id=rid),'[]'::jsonb),
   'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.at desc) from ms_events e where (e.entity='work_order' or e.entity='appointment') and e.entity_id=rid::text),'[]'::jsonb),
   'settings',(select to_jsonb(s) from company_settings s where id=1));
 end if;

 return ms_read_b(p_action,p_data);
end$$;
commit;
-- FIM DA PARTE 8 de 11
