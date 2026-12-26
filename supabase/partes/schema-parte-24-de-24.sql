-- MS AUTO DETAILS — PARTE 24 de 24. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.

-- MS AUTO DETAILS — CARRO PROTEGIDO: MÊS PAGO ADIANTADO.
-- O participante escolhe pagar a cada lavagem (ex.: semanal R$ 55) ou deixar o mês pago (ex.: R$ 50 por lavagem, R$ 200 no mês).
-- A cobrança do mês entra em A receber; as lavagens pagas entram no orçamento por R$ 0,00. Rodar depois de programa.sql.
-- Pode ser executado mais de uma vez.
begin;

alter table program_members add column if not exists payment text not null default 'avulso' check(payment in('avulso','mensal'));

-- Preços com o mês pago. Quem ainda está com os preços de lançamento passa a: a cada lavagem R$ 55/65/65 e mês pago R$ 50/60/65.
update sales_settings set program=program
 ||jsonb_build_object('price_semanal',case when (program->>'price_semanal')::integer=5000 then 5500 else (program->>'price_semanal')::integer end)
 ||jsonb_build_object('price_quinzenal',case when (program->>'price_quinzenal')::integer=6000 then 6500 else (program->>'price_quinzenal')::integer end)
 ||jsonb_build_object('prepaid_semanal',5000,'prepaid_quinzenal',6000,'prepaid_mensal',coalesce((program->>'price_mensal')::integer,6500))
 where id=1 and not program ? 'prepaid_semanal';
alter table sales_settings alter column program set default jsonb_build_object(
 'enabled',true,'entry_service_id',null,'maintenance_service_id',null,'renewal_service_id',null,
 'price_semanal',5500,'price_quinzenal',6500,'price_mensal',6500,'prepaid_semanal',5000,'prepaid_quinzenal',6000,'prepaid_mensal',6500,
 'renewal_cents',20000,'renewal_months',6,'renewal_grace_days',30,'valid_semanal',14,'valid_quinzenal',21,'valid_mensal',45,'max_gap_days',30);

create table if not exists program_charges(
 member_id bigint not null references program_members on delete cascade,
 month date not null,
 income_id bigint references incomes on delete set null,
 washes integer not null check(washes between 1 and 10),
 amount_cents integer not null check(amount_cents>=0),
 created_at timestamptz not null default now(),
 primary key(member_id,month));
alter table program_charges enable row level security;
revoke all on table program_charges from public,anon,authenticated;

-- Cobranças dos últimos meses do participante (para saber o que já está pago).
create or replace function ms_program_charges(p_member bigint) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(jsonb_build_object('month',to_char(ch.month,'YYYY-MM'),'washes',ch.washes,'amount_cents',ch.amount_cents,
   'status',coalesce(i.status,'cancelado'),'income_id',ch.income_id) order by ch.month),'[]'::jsonb)
 from program_charges ch left join incomes i on i.id=ch.income_id
 where ch.member_id=p_member and ch.month>=date_trunc('month',current_date)::date-interval '3 months'
$$;
revoke all on function ms_program_charges(bigint) from public,anon,authenticated;

create or replace function ms_program_member_json(m program_members) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('id',m.id,'client_id',m.client_id,'vehicle_id',m.vehicle_id,'plan',m.plan,'payment',m.payment,'weekday',m.weekday,'time',to_char(m.time,'HH24:MI'),
  'start_date',m.start_date,'status',m.status,'notes',m.notes,'client',c.name,'phone',c.phone,
  'vehicle',(select jsonb_build_object('brand',v.brand,'model',v.model,'plate',v.plate,'color',v.color) from vehicles v where v.id=m.vehicle_id),
  'visits',ms_program_visits(m),'charges',ms_program_charges(m.id))
 from clients c where c.id=m.client_id
$$;
revoke all on function ms_program_member_json(program_members) from public,anon,authenticated;

create or replace function ms_program(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_id bigint:=case when coalesce(p_data->>'id','') ~ '^[0-9]{1,12}$' then (p_data->>'id')::bigint end;
 v_client bigint:=case when coalesce(p_data->>'clientId','') ~ '^[0-9]{1,12}$' then (p_data->>'clientId')::bigint end;
 v_vehicle bigint:=case when coalesce(p_data->>'vehicleId','') ~ '^[0-9]{1,12}$' then (p_data->>'vehicleId')::bigint end;
 v_sid bigint;k text;m program_members;v_month date;v_income bigint;v_n integer;v_price integer;v_plan text;
begin
 perform ms_require_admin();
 if p_action='config' then
  return jsonb_build_object('settings',(select program from sales_settings where id=1));
 end if;
 if p_action='settings_save' then
  foreach k in array array['entryServiceId','maintenanceServiceId','renewalServiceId'] loop
   v_sid=case when coalesce(p_data->>k,'') ~ '^[0-9]{1,12}$' then (p_data->>k)::bigint end;
   if v_sid is null or not exists(select 1 from services where id=v_sid) then raise exception 'Escolha os três serviços do programa.';end if;
  end loop;
  if (p_data->>'entryServiceId') in (p_data->>'maintenanceServiceId',p_data->>'renewalServiceId') or p_data->>'maintenanceServiceId'=p_data->>'renewalServiceId' then
   raise exception 'Use um serviço diferente para entrada, manutenção e renovação.';
  end if;
  update sales_settings set program=jsonb_build_object('enabled',coalesce((p_data->>'enabled')::boolean,true),
   'entry_service_id',(p_data->>'entryServiceId')::bigint,'maintenance_service_id',(p_data->>'maintenanceServiceId')::bigint,'renewal_service_id',(p_data->>'renewalServiceId')::bigint,
   'price_semanal',ms_program_int(p_data->>'priceSemanal',0,100000000,'o preço da semanal'),
   'price_quinzenal',ms_program_int(p_data->>'priceQuinzenal',0,100000000,'o preço da quinzenal'),
   'price_mensal',ms_program_int(p_data->>'priceMensal',0,100000000,'o preço da mensal'),
   'renewal_cents',ms_program_int(p_data->>'renewalCents',0,100000000,'o preço da renovação'),
   'renewal_months',ms_program_int(p_data->>'renewalMonths',1,24,'os meses até a renovação (1 a 24)'),
   'renewal_grace_days',ms_program_int(p_data->>'renewalGraceDays',0,120,'a tolerância da renovação (0 a 120 dias)'),
   'valid_semanal',ms_program_int(p_data->>'validSemanal',7,120,'a validade do selo na semanal'),
   'valid_quinzenal',ms_program_int(p_data->>'validQuinzenal',14,120,'a validade do selo na quinzenal'),
   'valid_mensal',ms_program_int(p_data->>'validMensal',28,180,'a validade do selo na mensal'),
   'max_gap_days',ms_program_int(p_data->>'maxGapDays',7,180,'o máximo de dias sem vir'),
   'prepaid_semanal',ms_program_int(p_data->>'prepaidSemanal',0,100000000,'o preço da semanal com o mês pago'),
   'prepaid_quinzenal',ms_program_int(p_data->>'prepaidQuinzenal',0,100000000,'o preço da quinzenal com o mês pago'),
   'prepaid_mensal',ms_program_int(p_data->>'prepaidMensal',0,100000000,'o preço da mensal com o mês pago')),updated_at=now() where id=1;
  return '{}'::jsonb;
 end if;
 if p_action='members' then
  return coalesce((select jsonb_agg(ms_program_member_json(pm) order by pm.weekday,pm.time,pm.id) from program_members pm where pm.status='ativo'),'[]'::jsonb);
 end if;
 if p_action='client' then
  if v_client is null then raise exception 'Cliente não encontrado.';end if;
  return jsonb_build_object('settings',(select program from sales_settings where id=1),
   'members',coalesce((select jsonb_agg(ms_program_member_json(pm) order by pm.id) from program_members pm where pm.client_id=v_client and pm.status='ativo'),'[]'::jsonb));
 end if;
 if p_action='member_save' then
  if v_id is null then
   if v_client is null or not exists(select 1 from clients where id=v_client) then raise exception 'Escolha o cliente.';end if;
  else
   select * into m from program_members where id=v_id and status='ativo';
   if not found then raise exception 'Participante não encontrado.';end if;
   v_client=m.client_id;
  end if;
  if v_vehicle is not null and not exists(select 1 from vehicles where id=v_vehicle and client_id=v_client) then raise exception 'Esse carro não é do cliente.';end if;
  if coalesce(p_data->>'plan','') not in('semanal','quinzenal','mensal') then raise exception 'Escolha o plano.';end if;
  if coalesce(p_data->>'payment','avulso') not in('avulso','mensal') then raise exception 'Escolha a forma de pagamento.';end if;
  if coalesce(p_data->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Confira o horário.';end if;
  if exists(select 1 from program_members where status='ativo' and client_id=v_client and coalesce(vehicle_id,0)=coalesce(v_vehicle,0) and id is distinct from v_id) then
   raise exception 'Esse cliente (e carro) já está no programa.';
  end if;
  if v_id is null then
   insert into program_members(client_id,vehicle_id,plan,payment,weekday,time,start_date,notes) values(v_client,v_vehicle,p_data->>'plan',coalesce(p_data->>'payment','avulso'),
    ms_program_int(p_data->>'weekday',0,6,'o dia da semana'),(p_data->>'time')::time,
    case when coalesce(p_data->>'startDate','') ~ '^\d{4}-\d{2}-\d{2}$' then (p_data->>'startDate')::date else current_date end,
    coalesce(ms_text(p_data->>'notes',500,'as observações'),'')) returning * into m;
  else
   update program_members set vehicle_id=v_vehicle,plan=p_data->>'plan',payment=coalesce(p_data->>'payment','avulso'),weekday=ms_program_int(p_data->>'weekday',0,6,'o dia da semana'),time=(p_data->>'time')::time,
    notes=coalesce(ms_text(p_data->>'notes',500,'as observações'),'') where id=v_id returning * into m;
  end if;
  perform ms_log('program_member',m.id::text,case when v_id is null then 'create' else 'update' end,p_data);
  return ms_program_member_json(m);
 end if;
 if p_action='member_end' then
  update program_members set status='encerrado',ended_at=current_date where id=v_id and status='ativo' returning * into m;
  if not found then raise exception 'Participante não encontrado.';end if;
  perform ms_log('program_member',m.id::text,'end','{}'::jsonb);
  return '{}'::jsonb;
 end if;
 if p_action='charge' then
  -- Lança no financeiro (a receber) o mês adiantado do participante, uma vez por mês.
  select * into m from program_members where id=v_id and status='ativo';
  if not found then raise exception 'Participante não encontrado.';end if;
  if m.payment<>'mensal' then raise exception 'Este participante paga a cada lavagem.';end if;
  v_month=date_trunc('month',case when coalesce(p_data->>'month','') ~ '^\d{4}-\d{2}(-\d{2})?$' then (left(p_data->>'month',7)||'-01')::date else current_date end)::date;
  if v_month<date_trunc('month',current_date)::date-interval '1 month' or v_month>date_trunc('month',current_date)::date+interval '2 months' then raise exception 'Mês fora do período.';end if;
  if exists(select 1 from program_charges where member_id=m.id and month=v_month) then raise exception 'O mês já foi lançado.';end if;
  v_n=case m.plan when 'semanal' then 4 when 'quinzenal' then 2 else 1 end;
  -- Primeiro mês (ou mês já começado): pode lançar só as lavagens que faltam.
  if coalesce(p_data->>'washes','')<>'' then v_n=ms_program_int(p_data->>'washes',1,v_n,'a quantidade de lavagens do mês'); end if;
  select coalesce((program->>('prepaid_'||m.plan))::integer,(program->>('price_'||m.plan))::integer) into v_price from sales_settings where id=1;
  insert into incomes(client_id,date,client,service,amount_cents,payment_method,status,notes)
  select m.client_id,greatest(v_month,current_date),c.name,'Carro Protegido: plano '||m.plan||' ('||to_char(v_month,'MM/YYYY')||')',v_price*v_n,'pix','pendente',
   v_n||' lavagem(ns) de manutenção pagas no mês'
  from clients c where c.id=m.client_id returning id into v_income;
  insert into program_charges(member_id,month,income_id,washes,amount_cents) values(m.id,v_month,v_income,v_n,v_price*v_n);
  perform ms_log('income',v_income::text,'carro_protegido_mes',jsonb_build_object('participante',m.id,'mes',to_char(v_month,'YYYY-MM')));
  return jsonb_build_object('income_id',v_income,'amount_cents',v_price*v_n,'washes',v_n);
 end if;
 if p_action='charge_paid' then
  if coalesce(p_data->>'method','') not in('pix','dinheiro','cartao','transferencia') then raise exception 'Escolha a forma de pagamento.';end if;
  update incomes i set status='recebido',date=current_date,payment_method=p_data->>'method'
   from program_charges ch where ch.income_id=i.id and ch.member_id=v_id and ch.month=date_trunc('month',case when coalesce(p_data->>'month','') ~ '^\d{4}-\d{2}' then (left(p_data->>'month',7)||'-01')::date else current_date end)::date and i.status='pendente'
   returning i.id into v_income;
  if v_income is null then raise exception 'Não há cobrança a receber neste mês.';end if;
  perform ms_log('income',v_income::text,'recebido',jsonb_build_object('forma',p_data->>'method'));
  return jsonb_build_object('income_id',v_income);
 end if;
 raise exception 'Ação inválida.';
end$$;
revoke all on function ms_program(text,jsonb) from public,anon,authenticated;
grant execute on function ms_program(text,jsonb) to authenticated;

-- Link de acompanhamento: selo e o mês pago, sem dados pessoais.
create or replace function ms_public_program(p_token uuid) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('plan',m.plan,'payment',m.payment,'weekday',m.weekday,'time',to_char(m.time,'HH24:MI'),'visits',ms_program_visits(m),
  'charges',(select coalesce(jsonb_agg(jsonb_build_object('month',x->>'month','washes',x->'washes','status',x->>'status')),'[]'::jsonb) from jsonb_array_elements(ms_program_charges(m.id)) x),
  'settings',(select program-'entry_service_id'-'maintenance_service_id'-'renewal_service_id' from sales_settings where id=1))
 from work_orders w join appointments a on a.id=w.appointment_id
 join program_members m on m.client_id=a.client_id and m.status='ativo' and (m.vehicle_id is null or m.vehicle_id=coalesce(w.vehicle_id,a.vehicle_id))
 where w.public_token=p_token and coalesce((select (program->>'enabled')::boolean from sales_settings where id=1),true)
 order by m.vehicle_id nulls last limit 1
$$;
revoke all on function ms_public_program(uuid) from public,anon,authenticated;
grant execute on function ms_public_program(uuid) to anon,authenticated;

commit;
