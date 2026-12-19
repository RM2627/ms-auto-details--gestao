-- MS AUTO DETAILS — PARTE 10 de 11. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.
begin;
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

 return ms_ops_b(p_action,p_data);
end$$;

create or replace function ms_public_quote(p_token uuid) returns jsonb language sql security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('id',q.id,'date',q.date,'valid_until',q.valid_until,'client',q.client,'service',q.service,'amount_cents',q.amount_cents,'calculation',q.calculation,'status',q.status,'responded_at',q.public_responded_at,'decision_source',q.decision_source,'decided_at',q.decided_at,'terms',q.terms,
  'expired',(q.status='pendente' and q.valid_until is not null and q.valid_until<current_date),
  'vehicle',(select jsonb_build_object('brand',v.brand,'model',v.model,'version',v.version,'year',v.year,'color',v.color) from vehicles v where v.id=q.vehicle_id),
  'company',(select jsonb_build_object('trade_name',s.trade_name,'contact',s.phone,'instagram',s.instagram,'default_terms',s.quote_terms) from company_settings s where s.id=1))
 from quotes q where q.public_token=p_token
$$;
commit;
-- FIM DA PARTE 10 de 11
