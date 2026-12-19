-- MS AUTO DETAILS — PARTE 3 de 3. Execute depois da parte 2.
begin;
-- ===================================================================
-- EVOLUÇÃO 2026-12 · funções (auditoria, aprovação, agenda, OS, vistoria)
-- ===================================================================
create or replace function ms_log(p_entity text,p_id text,p_action text,p_details jsonb default '{}'::jsonb) returns void language sql security definer set search_path=public,pg_temp as $$
 insert into ms_events(actor,entity,entity_id,action,details)values(auth.uid(),p_entity,p_id,p_action,coalesce(p_details,'{}'::jsonb));
$$;

create or replace function ms_text(p_value text,p_max integer,p_label text,p_required boolean default false) returns text language plpgsql immutable set search_path=public,pg_temp as $$
declare v text:=btrim(coalesce(p_value,''));
begin
 if p_required and v='' then raise exception 'Informe %.',p_label;end if;
 if length(v)>p_max then raise exception '% deve ter até % caracteres.',p_label,p_max;end if;
 return v;
end$$;

create or replace function ms_ensure_receivable(p_quote bigint) returns bigint language plpgsql security definer set search_path=public,pg_temp as $$
declare iid bigint;
begin
 select id into iid from incomes where quote_id=p_quote;
 if iid is null then
  insert into incomes(client_id,quote_id,date,client,service,amount_cents,payment_method,status,notes)
  select q.client_id,q.id,q.date,q.client,q.service,q.amount_cents,'a definir','pendente',q.notes from quotes q where q.id=p_quote returning id into iid;
 else
  update incomes set status='pendente' where id=iid and status='cancelado';
 end if;
 return iid;
end$$;

create or replace function ms_slot_taken(p_date date,p_time time,p_minutes integer,p_ignore bigint default null) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from appointments where date=p_date and status<>'cancelado' and id is distinct from p_ignore and time<p_time+make_interval(mins=>p_minutes) and time+make_interval(mins=>duration_minutes)>p_time);
$$;

create or replace function ms_schedule_quote(p_quote bigint,d jsonb) returns bigint language plpgsql security definer set search_path=public,pg_temp as $$
declare q quotes;aid bigint;existing appointments;v_date date;v_time time;v_minutes integer;
begin
 select * into q from quotes where id=p_quote for update;
 if not found then raise exception 'Orçamento não encontrado.';end if;
 if q.status<>'aprovado' then raise exception 'Registre a aprovação antes de agendar.';end if;
 begin v_date=(d->>'date')::date;v_time=(d->>'time')::time;v_minutes=coalesce(nullif(d->>'durationMinutes','')::integer,60);
 exception when others then raise exception 'Informe data, horário e duração válidos.';end;
 if v_date is null or v_time is null or v_minutes not between 15 and 1440 then raise exception 'Informe data, horário e duração (15 a 1.440 minutos).';end if;
 select * into existing from appointments where quote_id=p_quote;
 if found and existing.status='concluido' then raise exception 'Este atendimento já foi concluído.';end if;
 if ms_slot_taken(v_date,v_time,v_minutes,existing.id) then raise exception 'Conflito de horário: já existe um serviço nesse intervalo.';end if;
 insert into appointments(quote_id,client_id,vehicle_id,date,time,duration_minutes,client,phone,location,service,amount_cents,notes)
 values(q.id,q.client_id,q.vehicle_id,v_date,v_time,v_minutes,q.client,q.phone,ms_text(d->>'location',300,'a localidade'),q.service,q.amount_cents,q.notes)
 on conflict(quote_id) do update set date=excluded.date,time=excluded.time,duration_minutes=excluded.duration_minutes,location=excluded.location,vehicle_id=coalesce(excluded.vehicle_id,appointments.vehicle_id),status='agendado',confirmed_at=null
 returning id into aid;
 perform ms_ensure_receivable(p_quote);
 update incomes set appointment_id=aid,date=case when status='recebido' then date else v_date end where quote_id=p_quote;
 perform ms_log('appointment',aid::text,case when existing.id is null then 'agendado' else 'reagendado' end,jsonb_build_object('orcamento',p_quote,'data',v_date,'hora',to_char(v_time,'HH24:MI'),'anterior',case when existing.id is null then null else to_char(existing.date,'YYYY-MM-DD')||' '||to_char(existing.time,'HH24:MI') end));
 return aid;
end$$;

create or replace function ms_open_work_order(p_appointment bigint,p_responsible text default '') returns bigint language plpgsql security definer set search_path=public,pg_temp as $$
declare a appointments;num bigint;checklist jsonb;
begin
 select * into a from appointments where id=p_appointment;
 if not found then raise exception 'Agendamento não encontrado.';end if;
 if a.status='cancelado' then raise exception 'O agendamento está cancelado.';end if;
 select number into num from work_orders where appointment_id=p_appointment;
 if num is not null then return num;end if;
 select coalesce(jsonb_agg(jsonb_build_object('label',left(i->>'description',150),'done',false)),'[]'::jsonb) into checklist from quotes q,jsonb_array_elements(coalesce(q.calculation->'items','[]'::jsonb)) i where q.id=a.quote_id;
 if checklist='[]'::jsonb then checklist=jsonb_build_array(jsonb_build_object('label',left(a.service,150),'done',false));end if;
 insert into work_orders(appointment_id,checklist,status,responsible,vehicle_id,inspection_id,item_description)
 values(p_appointment,checklist,case when a.status='concluido' then 'concluido' else 'aguardando' end,ms_text(p_responsible,120,'o responsável'),a.vehicle_id,(select id from inspections where appointment_id=p_appointment order by inspected_at desc limit 1),coalesce((select concat_ws(' ',v.brand,v.model,v.version,nullif(v.year::text,''),case when v.plate<>'' then '· '||v.plate end,case when v.color<>'' then '· '||v.color end) from vehicles v where v.id=a.vehicle_id),''))
 returning number into num;
 perform ms_log('work_order',p_appointment::text,'aberta',jsonb_build_object('numero',num));
 return num;
end$$;

create or replace function ms_vehicle_label(p_id bigint) returns text language sql stable security definer set search_path=public,pg_temp as $$
 select concat_ws(' ',nullif(brand,''),model,nullif(version,''),year::text) from vehicles where id=p_id;
$$;

-- Leitura administrativa da nova interface.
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

-- Alterações administrativas da nova interface.
create or replace function ms_ops(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare d jsonb:=coalesce(p_data->'data','{}'::jsonb);rid bigint:=case when coalesce(p_data->>'id','') ~ '^[0-9]{1,18}$' then (p_data->>'id')::bigint else null end;
 cid bigint;vid bigint;aid bigint;qid bigint;num bigint;c clients;q quotes;a appointments;w work_orders;pricing jsonb;v_plate text;v_year integer;v_status text;v_order text[]:=array['aguardando','recebido','em_execucao','aguardando_finalizacao','concluido','entregue'];op uuid;
begin
 perform ms_require_admin();
 perform pg_advisory_xact_lock(9020101);

 if p_action='settings_save' then
  update company_settings set trade_name=ms_text(d->>'tradeName',120,'o nome fantasia',true),legal_name=ms_text(d->>'legalName',200,'a razão social'),document=ms_text(d->>'document',30,'o CNPJ/CPF'),phone=ms_text(d->>'phone',40,'o telefone'),email=ms_text(d->>'email',200,'o e-mail'),address=ms_text(d->>'address',300,'o endereço'),instagram=ms_text(d->>'instagram',100,'o Instagram'),quote_terms=ms_text(d->>'quoteTerms',3000,'as condições do orçamento'),warranty_terms=ms_text(d->>'warrantyTerms',3000,'os termos de garantia'),default_validity_days=nullif(d->>'defaultValidityDays','')::integer,opening_time=nullif(d->>'openingTime','')::time,closing_time=nullif(d->>'closingTime','')::time,updated_at=now() where id=1;
  return '{}'::jsonb;
 end if;

 if p_action='client_save' then
  if rid is null then
   insert into clients(name,phone,address,notes,email,document) values(ms_text(d->>'name',200,'o nome do cliente',true),ms_text(d->>'phone',40,'o telefone'),ms_text(d->>'address',500,'o endereço'),ms_text(d->>'notes',2000,'as observações'),ms_text(d->>'email',200,'o e-mail'),ms_text(d->>'document',30,'o documento')) returning id into rid;
  else
   update clients set name=ms_text(d->>'name',200,'o nome do cliente',true),phone=ms_text(d->>'phone',40,'o telefone'),address=ms_text(d->>'address',500,'o endereço'),notes=ms_text(d->>'notes',2000,'as observações'),email=ms_text(d->>'email',200,'o e-mail'),document=ms_text(d->>'document',30,'o documento') where id=rid;
   if not found then raise exception 'Cliente não encontrado.';end if;
  end if;
  return jsonb_build_object('id',rid);
 end if;

 if p_action='vehicle_save' then
  cid=nullif(d->>'clientId','')::bigint;
  if cid is null or not exists(select 1 from clients where id=cid) then raise exception 'Selecione o cliente do veículo.';end if;
  v_plate=upper(regexp_replace(coalesce(d->>'plate',''),'[^A-Za-z0-9]','','g'));
  if v_plate<>'' and v_plate !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then raise exception 'Placa inválida. Use o formato ABC1234 ou ABC1D23.';end if;
  if v_plate<>'' and exists(select 1 from vehicles where plate=v_plate and id is distinct from rid) then raise exception 'Já existe um veículo cadastrado com a placa %.',v_plate;end if;
  v_year=nullif(regexp_replace(coalesce(d->>'year',''),'\D','','g'),'')::integer;
  if v_year is not null and v_year not between 1900 and extract(year from current_date)::integer+1 then raise exception 'Ano do veículo inválido.';end if;
  if rid is null then
   insert into vehicles(client_id,brand,model,version,year,plate,color,notes) values(cid,ms_text(d->>'brand',60,'a marca'),ms_text(d->>'model',80,'o modelo',true),ms_text(d->>'version',80,'a versão'),v_year,v_plate,ms_text(d->>'color',40,'a cor'),ms_text(d->>'notes',1000,'as observações')) returning id into rid;
  else
   update vehicles set client_id=cid,brand=ms_text(d->>'brand',60,'a marca'),model=ms_text(d->>'model',80,'o modelo',true),version=ms_text(d->>'version',80,'a versão'),year=v_year,plate=v_plate,color=ms_text(d->>'color',40,'a cor'),notes=ms_text(d->>'notes',1000,'as observações') where id=rid;
   if not found then raise exception 'Veículo não encontrado.';end if;
  end if;
  return jsonb_build_object('id',rid);
 end if;

 if p_action='vehicle_archive' then
  update vehicles set active=coalesce((p_data->>'active')::boolean,false) where id=rid;
  return '{}'::jsonb;
 end if;

 if p_action='quote_save' then
  cid=nullif(d->>'clientId','')::bigint;vid=nullif(d->>'vehicleId','')::bigint;
  select * into c from clients where id=cid;
  if not found then raise exception 'Selecione ou cadastre o cliente.';end if;
  if vid is not null and not exists(select 1 from vehicles where id=vid and client_id=cid) then raise exception 'O veículo selecionado não pertence a este cliente.';end if;
  pricing=ms_quote_pricing(d->'calculation');
  if rid is null then
   insert into quotes(client_id,vehicle_id,date,valid_until,calculation,client,phone,service,amount_cents,notes,terms)
   values(cid,vid,coalesce(nullif(d->>'date','')::date,current_date),nullif(d->>'validUntil','')::date,pricing->'calculation',c.name,c.phone,pricing->>'service',(pricing->>'amountCents')::integer,ms_text(d->>'notes',4000,'as observações internas'),ms_text(d->>'terms',3000,'as condições')) returning id into rid;
   perform ms_log('quote',rid::text,'criado','{}'::jsonb);
  else
   select * into q from quotes where id=rid for update;
   if not found then raise exception 'Orçamento não encontrado.';end if;
   if q.status<>'pendente' then raise exception 'Somente orçamentos pendentes podem ser editados. Este já foi %.',q.status;end if;
   update quotes set client_id=cid,vehicle_id=vid,date=coalesce(nullif(d->>'date','')::date,date),valid_until=nullif(d->>'validUntil','')::date,calculation=pricing->'calculation',client=c.name,phone=c.phone,service=pricing->>'service',amount_cents=(pricing->>'amountCents')::integer,notes=ms_text(d->>'notes',4000,'as observações internas'),terms=ms_text(d->>'terms',3000,'as condições') where id=rid;
   update incomes set client_id=cid,client=c.name,service=pricing->>'service',amount_cents=(pricing->>'amountCents')::integer where quote_id=rid and status='pendente';
   perform ms_log('quote',rid::text,'editado',jsonb_build_object('total_anterior',q.amount_cents,'total',(pricing->>'amountCents')::integer));
  end if;
  return jsonb_build_object('id',rid);
 end if;

 if p_action='quote_approve' then
  select * into q from quotes where id=rid for update;
  if not found then raise exception 'Orçamento não encontrado.';end if;
  if q.status='aprovado' then raise exception 'Este orçamento já está aprovado (%).',case q.decision_source when 'cliente_link' then 'pelo cliente, pelo link' else 'no painel' end;end if;
  update quotes set status='aprovado',decision_source='interno',decided_at=now(),decided_by=auth.uid(),decision_note=ms_text(d->>'note',1000,'a observação') where id=rid;
  perform ms_ensure_receivable(rid);
  perform ms_log('quote',rid::text,'aprovado_interno',jsonb_build_object('observacao',coalesce(d->>'note',''),'status_anterior',q.status));
  if d ? 'schedule' and jsonb_typeof(d->'schedule')='object' then
   aid=ms_schedule_quote(rid,d->'schedule');
   if coalesce((d->>'openWorkOrder')::boolean,false) then num=ms_open_work_order(aid,d->>'responsible');end if;
  end if;
  return jsonb_build_object('id',rid,'appointment_id',aid,'work_order_number',num);
 end if;

 if p_action='quote_refuse' then
  select * into q from quotes where id=rid for update;
  if not found then raise exception 'Orçamento não encontrado.';end if;
  if exists(select 1 from incomes where quote_id=rid and status='recebido') or exists(select 1 from appointments where quote_id=rid and status='concluido') then raise exception 'Esse orçamento possui pagamento ou serviço concluído.';end if;
  update quotes set status='recusado',decision_source='interno',decided_at=now(),decided_by=auth.uid(),decision_note=ms_text(d->>'note',1000,'o motivo') where id=rid;
  update appointments set status='cancelado' where quote_id=rid and status='agendado';
  update incomes set status='cancelado' where quote_id=rid and status='pendente';
  update work_orders set status='cancelado' where appointment_id in(select id from appointments where quote_id=rid) and status not in('concluido','entregue');
  perform ms_log('quote',rid::text,'recusado_interno',jsonb_build_object('motivo',coalesce(d->>'note',''),'status_anterior',q.status));
  return jsonb_build_object('id',rid);
 end if;

 if p_action='quote_schedule' then
  aid=ms_schedule_quote(rid,d);
  if coalesce((d->>'openWorkOrder')::boolean,false) then num=ms_open_work_order(aid,d->>'responsible');end if;
  return jsonb_build_object('appointment_id',aid,'work_order_number',num);
 end if;

 if p_action='appointment_reschedule' then
  select * into a from appointments where id=rid for update;
  if not found then raise exception 'Agendamento não encontrado.';end if;
  if a.status='concluido' then raise exception 'Atendimento concluído não pode ser reagendado.';end if;
  if a.quote_id is not null then aid=ms_schedule_quote(a.quote_id,d||jsonb_build_object('location',coalesce(d->>'location',a.location)));return jsonb_build_object('id',aid);end if;
  if ms_slot_taken((d->>'date')::date,(d->>'time')::time,coalesce(nullif(d->>'durationMinutes','')::integer,a.duration_minutes),rid) then raise exception 'Conflito de horário: já existe um serviço nesse intervalo.';end if;
  update appointments set date=(d->>'date')::date,time=(d->>'time')::time,duration_minutes=coalesce(nullif(d->>'durationMinutes','')::integer,duration_minutes),location=coalesce(d->>'location',location),status='agendado',confirmed_at=null where id=rid;
  update incomes set status='pendente',date=(d->>'date')::date where appointment_id=rid and status='cancelado';
  update incomes set date=(d->>'date')::date where appointment_id=rid and status='pendente';
  perform ms_log('appointment',rid::text,'reagendado',jsonb_build_object('data',d->>'date','hora',d->>'time','anterior',to_char(a.date,'YYYY-MM-DD')||' '||to_char(a.time,'HH24:MI')));
  return jsonb_build_object('id',rid);
 end if;

 if p_action='appointment_confirm' then
  update appointments set confirmed_at=case when coalesce((p_data->>'confirmed')::boolean,true) then now() else null end where id=rid and status='agendado';
  if not found then raise exception 'Somente agendamentos ativos podem ser confirmados.';end if;
  perform ms_log('appointment',rid::text,case when coalesce((p_data->>'confirmed')::boolean,true) then 'horario_confirmado' else 'confirmacao_removida' end,'{}'::jsonb);
  return '{}'::jsonb;
 end if;

 if p_action='appointment_vehicle' then
  select * into a from appointments where id=rid;
  vid=nullif(d->>'vehicleId','')::bigint;
  if vid is not null and not exists(select 1 from vehicles where id=vid and client_id=a.client_id) then raise exception 'O veículo não pertence ao cliente deste atendimento.';end if;
  update appointments set vehicle_id=vid where id=rid;
  update work_orders set vehicle_id=vid where appointment_id=rid;
  if a.quote_id is not null then update quotes set vehicle_id=vid where id=a.quote_id and vehicle_id is null;end if;
  return '{}'::jsonb;
 end if;

 if p_action='work_order_open' then
  num=ms_open_work_order(rid,d->>'responsible');
  return jsonb_build_object('number',num);
 end if;

 if p_action='work_order_update' then
  select * into w from work_orders where appointment_id=rid for update;
  if not found then raise exception 'Ordem de serviço não encontrada.';end if;
  update work_orders set responsible=case when d ? 'responsible' then ms_text(d->>'responsible',120,'o responsável') else responsible end,inspection_id=case when d ? 'inspectionId' then nullif(d->>'inspectionId','')::bigint else inspection_id end where appointment_id=rid;
  return '{}'::jsonb;
 end if;

 if p_action='work_order_status' then
  select * into w from work_orders where appointment_id=rid for update;
  if not found then raise exception 'Ordem de serviço não encontrada.';end if;
  v_status=d->>'status';
  if v_status not in('aguardando','recebido','em_execucao','aguardando_finalizacao','concluido','entregue','cancelado') then raise exception 'Status inválido.';end if;
  if w.status in('entregue','cancelado') then raise exception 'Esta ordem de serviço já foi encerrada (%).',w.status;end if;
  if v_status='cancelado' then
   if exists(select 1 from incomes i join appointments x on x.id=rid where (i.appointment_id=rid or (x.quote_id is not null and i.quote_id=x.quote_id)) and i.status='recebido') then raise exception 'Há pagamento recebido neste atendimento. Estorne o recebimento antes de cancelar.';end if;
   update appointments set status='cancelado' where id=rid and status='agendado';
   update incomes set status='cancelado' where appointment_id=rid and quote_id is null and status='pendente';
  elsif array_position(v_order,v_status)<array_position(v_order,w.status) and not coalesce((d->>'force')::boolean,false) then
   raise exception 'Para voltar a ordem de serviço para uma etapa anterior, confirme a correção.';
  end if;
  if v_status in('concluido','entregue') then
   update appointments set status='concluido',completed_date=coalesce(completed_date,current_date) where id=rid and status='agendado';
  end if;
  update work_orders set status=v_status,
   received_at=case when v_status='recebido' then coalesce(received_at,now()) else received_at end,
   started_at=case when v_status='em_execucao' then coalesce(started_at,now()) else started_at end,
   finished_at=case when v_status in('concluido','entregue') then coalesce(finished_at,now()) else finished_at end,
   delivered_at=case when v_status='entregue' then coalesce(delivered_at,now()) else delivered_at end
  where appointment_id=rid;
  perform ms_log('work_order',rid::text,'status',jsonb_build_object('de',w.status,'para',v_status,'observacao',coalesce(d->>'note','')));
  return '{}'::jsonb;
 end if;

 if p_action='work_order_note' then
  if not exists(select 1 from work_orders where appointment_id=rid) then raise exception 'Ordem de serviço não encontrada.';end if;
  if coalesce(d->>'kind','') not in('observacao','ocorrencia','reclamacao','garantia') then raise exception 'Tipo de registro inválido.';end if;
  perform ms_log('work_order',rid::text,d->>'kind',jsonb_build_object('texto',ms_text(d->>'text',2000,'o texto',true)));
  return '{}'::jsonb;
 end if;

 if p_action='inspection_save' then
  cid=nullif(d->>'clientId','')::bigint;vid=nullif(d->>'vehicleId','')::bigint;aid=nullif(d->>'appointmentId','')::bigint;
  if not exists(select 1 from vehicles where id=vid and client_id=cid) then raise exception 'Selecione o cliente e um veículo dele.';end if;
  if aid is not null and not exists(select 1 from appointments where id=aid and (client_id=cid or client_id is null)) then raise exception 'O atendimento selecionado é de outro cliente.';end if;
  if rid is null then
   insert into inspections(client_id,vehicle_id,appointment_id,inspected_at,odometer_km,fuel_level,general_notes,belongings,created_by)
   values(cid,vid,aid,coalesce(nullif(d->>'inspectedAt','')::timestamptz,now()),nullif(regexp_replace(coalesce(d->>'odometerKm',''),'\D','','g'),'')::integer,ms_text(d->>'fuelLevel',20,'o nível de combustível'),ms_text(d->>'generalNotes',4000,'as observações'),ms_text(d->>'belongings',2000,'os pertences'),auth.uid()) returning id into rid;
   perform ms_log('inspection',rid::text,'criada','{}'::jsonb);
  else
   update inspections set appointment_id=aid,inspected_at=coalesce(nullif(d->>'inspectedAt','')::timestamptz,inspected_at),odometer_km=nullif(regexp_replace(coalesce(d->>'odometerKm',''),'\D','','g'),'')::integer,fuel_level=ms_text(d->>'fuelLevel',20,'o nível de combustível'),general_notes=ms_text(d->>'generalNotes',4000,'as observações'),belongings=ms_text(d->>'belongings',2000,'os pertences') where id=rid and client_id=cid and vehicle_id=vid;
   if not found then raise exception 'Vistoria não encontrada.';end if;
  end if;
  if aid is not null then
   update appointments set vehicle_id=coalesce(vehicle_id,vid) where id=aid;
   update work_orders set inspection_id=rid,vehicle_id=coalesce(vehicle_id,vid) where appointment_id=aid and inspection_id is null;
  end if;
  return jsonb_build_object('id',rid);
 end if;

 if p_action='inspection_mark_add' then
  op=(d->>'id')::uuid;
  if exists(select 1 from inspection_marks where id=op) then return jsonb_build_object('id',op);end if;
  if not exists(select 1 from inspections where id=(d->>'inspectionId')::bigint) then raise exception 'Vistoria não encontrada.';end if;
  if coalesce(d->>'region','') !~ '^[a-z_]{2,40}$' then raise exception 'Região inválida.';end if;
  insert into inspection_marks(id,inspection_id,region,kind,notes) values(op,(d->>'inspectionId')::bigint,d->>'region',d->>'kind',ms_text(d->>'notes',1000,'a observação'));
  return jsonb_build_object('id',op);
 end if;

 if p_action='inspection_mark_delete' then
  delete from inspection_marks where id=(p_data->>'id')::uuid;
  return '{}'::jsonb;
 end if;

 if p_action='inspection_photo_add' then
  op=(d->>'id')::uuid;
  if (select count(*) from job_photos where inspection_id=(d->>'inspectionId')::bigint)>=40 then raise exception 'Limite de 40 fotos por vistoria atingido.';end if;
  if (d->>'size')::integer not between 12 and 5242880 or d->>'contentType' not in('image/jpeg','image/png','image/webp') or d->>'objectKey'<>('v'||(d->>'inspectionId')||'/'||(d->>'id')) then raise exception 'Confira a foto enviada.';end if;
  if coalesce(d->>'region','')<>'' and d->>'region' !~ '^[a-z_]{2,40}$' then raise exception 'Região inválida.';end if;
  insert into job_photos(id,inspection_id,stage,object_key,content_type,size,region,caption) values(op,(d->>'inspectionId')::bigint,'inspection',d->>'objectKey',d->>'contentType',(d->>'size')::integer,coalesce(d->>'region',''),ms_text(d->>'caption',300,'a legenda'));
  return jsonb_build_object('id',op);
 end if;

 if p_action='expense_pay' then
  update expenses set status='pago',date=coalesce(nullif(d->>'date','')::date,current_date),payment_method=coalesce(nullif(d->>'paymentMethod',''),payment_method) where id=rid and status='pendente';
  if not found then raise exception 'Conta a pagar não encontrada ou já paga.';end if;
  return '{}'::jsonb;
 end if;

 raise exception 'Operação inválida: %',p_action;
end$$;

create or replace function ms_public_quote(p_token uuid) returns jsonb language sql security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('id',q.id,'date',q.date,'valid_until',q.valid_until,'client',q.client,'service',q.service,'amount_cents',q.amount_cents,'calculation',q.calculation,'status',q.status,'responded_at',q.public_responded_at,'decision_source',q.decision_source,'decided_at',q.decided_at,'terms',q.terms,
  'expired',(q.status='pendente' and q.valid_until is not null and q.valid_until<current_date),
  'vehicle',(select jsonb_build_object('brand',v.brand,'model',v.model,'version',v.version,'year',v.year,'color',v.color) from vehicles v where v.id=q.vehicle_id),
  'company',(select jsonb_build_object('trade_name',s.trade_name,'contact',s.phone,'instagram',s.instagram,'default_terms',s.quote_terms) from company_settings s where s.id=1))
 from quotes q where q.public_token=p_token
$$;

revoke all on function ms_log(text,text,text,jsonb),ms_ensure_receivable(bigint),ms_slot_taken(date,time,integer,bigint),ms_schedule_quote(bigint,jsonb),ms_open_work_order(bigint,text),ms_vehicle_label(bigint),ms_text(text,integer,text,boolean) from public,anon,authenticated;
revoke all on function ms_read(text,jsonb),ms_ops(text,jsonb) from public;
grant execute on function ms_read(text,jsonb),ms_ops(text,jsonb) to authenticated;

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
