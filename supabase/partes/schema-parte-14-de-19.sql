-- MS AUTO DETAILS — PARTE 14 de 19. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.

-- MS AUTO DETAILS — EXTRATO DO SERVIÇO E BALANÇO MENSAL (com imposto ESTIMADO).
-- Só lê o que já existe (OS, ganhos, despesas, custos e notas) e acrescenta a configuração da estimativa.
-- Não emite nada nem altera valores. Pode ser executado mais de uma vez.
begin;

create table if not exists tax_settings(
 id integer primary key default 1 check(id=1),
 mei_das_cents integer not null default 8605 check(mei_das_cents between 0 and 1000000),
 mei_limit_cents bigint not null default 11000000 check(mei_limit_cents>0),
 -- Anexo III (2026). Faixas: até (R$), alíquota nominal (%), parcela a deduzir (R$). Conferir com o contador para 2027.
 simples_table jsonb not null default '[{"ate":180000,"aliquota":6,"deduzir":0},{"ate":360000,"aliquota":11.2,"deduzir":9360},{"ate":720000,"aliquota":13.5,"deduzir":17640},{"ate":1800000,"aliquota":16,"deduzir":35640},{"ate":3600000,"aliquota":21,"deduzir":125640},{"ate":4800000,"aliquota":33,"deduzir":648000}]'::jsonb,
 table_label text not null default 'Anexo III — tabela de 2026',
 updated_at timestamptz not null default now());
insert into tax_settings(id) values(1) on conflict(id) do nothing;
alter table tax_settings enable row level security;
revoke all on table tax_settings from public,anon,authenticated;

-- Receita recebida no mês, nos 12 meses anteriores (RBT12) e data do primeiro recebimento.
create or replace function ms_tax_context(p_month date) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object(
  'month',to_char(p_month,'YYYY-MM'),
  'month_received_cents',coalesce((select sum(amount_cents) from incomes where status='recebido' and date>=p_month and date<p_month+interval '1 month'),0),
  'rbt12_cents',coalesce((select sum(amount_cents) from incomes where status='recebido' and date>=p_month-interval '12 months' and date<p_month),0),
  'first_income_date',(select min(date) from incomes where status='recebido'),
  'year_received_cents',coalesce((select sum(amount_cents) from incomes where status='recebido' and date>=date_trunc('year',p_month) and date<p_month+interval '1 month'),0))
$$;

create or replace function ms_tax_invoice(p_income bigint) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('status',v.status,'number',v.number) from invoice_items t join invoices v on v.id=t.invoice_id
 where t.income_id=p_income and t.released_at is null order by v.created_at desc limit 1
$$;

create or replace function ms_tax(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 rid bigint:=case when coalesce(p_data->>'id','') ~ '^[0-9]{1,18}$' then (p_data->>'id')::bigint else null end;
 a appointments;i incomes;m date;r jsonb;n integer;
begin
 perform ms_require_admin();

 if p_action='get' then
  return (select to_jsonb(t) from tax_settings t where id=1)||jsonb_build_object('regime',(select regime from invoice_settings where id=1));
 end if;

 if p_action='save' then
  if coalesce(p_data->>'regime','') not in('a_definir','mei','simples','outro') then raise exception 'Regime inválido.';end if;
  if jsonb_typeof(p_data->'simplesTable')<>'array' then raise exception 'Tabela do Simples inválida.';end if;
  n=jsonb_array_length(p_data->'simplesTable');
  if n<1 or n>8 then raise exception 'A tabela do Simples deve ter de 1 a 8 faixas.';end if;
  if exists(select 1 from jsonb_array_elements(p_data->'simplesTable') e where jsonb_typeof(e->'ate')<>'number' or jsonb_typeof(e->'aliquota')<>'number' or jsonb_typeof(e->'deduzir')<>'number'
     or (e->>'ate')::numeric<=0 or (e->>'aliquota')::numeric<0 or (e->>'aliquota')::numeric>50 or (e->>'deduzir')::numeric<0) then raise exception 'Confira as faixas: valores, alíquotas (0 a 50%%) e parcelas a deduzir.';end if;
  if exists(select 1 from (select (e->>'ate')::numeric ate,lag((e->>'ate')::numeric) over (order by o) prev from jsonb_array_elements(p_data->'simplesTable') with ordinality x(e,o)) y where y.prev is not null and y.ate<=y.prev) then raise exception 'As faixas devem estar em ordem crescente.';end if;
  if coalesce(p_data->>'meiDasCents','') !~ '^[0-9]{1,7}$' or coalesce(p_data->>'meiLimitCents','') !~ '^[0-9]{1,12}$' or (p_data->>'meiLimitCents')::bigint=0 then raise exception 'Confira o valor do DAS e o limite do MEI.';end if;
  update tax_settings set mei_das_cents=(p_data->>'meiDasCents')::integer,mei_limit_cents=(p_data->>'meiLimitCents')::bigint,simples_table=p_data->'simplesTable',
   table_label=ms_text(p_data->>'tableLabel',120,'o nome da tabela'),updated_at=now() where id=1;
  update invoice_settings set regime=p_data->>'regime',updated_at=now() where id=1;
  perform ms_log('tax_settings','1','salvar',jsonb_build_object('regime',p_data->>'regime'));
  return '{}'::jsonb;
 end if;

 -- Alíquota estimada do mês atual (para embutir o imposto no preço).
 if p_action='rate' then
  return jsonb_build_object('settings',(select to_jsonb(t) from tax_settings t where id=1)||jsonb_build_object('regime',(select regime from invoice_settings where id=1)),'context',ms_tax_context(date_trunc('month',current_date)::date));
 end if;

 -- Dados do extrato de um serviço (agendamento/OS).
 if p_action='service' then
  select * into a from appointments where id=rid;
  if a.id is null then raise exception 'Atendimento não encontrado.';end if;
  select * into i from incomes where appointment_id=a.id or (a.quote_id is not null and quote_id=a.quote_id) order by (appointment_id=a.id) desc limit 1;
  m=date_trunc('month',coalesce(case when i.status='recebido' then i.date end,a.completed_date,a.date))::date;
  return jsonb_build_object(
   'appointment',to_jsonb(a),
   'work_order',(select jsonb_build_object('number',w.number,'status',w.status) from work_orders w where w.appointment_id=a.id),
   'vehicle',(select jsonb_build_object('brand',v.brand,'model',v.model,'plate',v.plate) from vehicles v where v.id=a.vehicle_id),
   'calculation',(select q.calculation from quotes q where q.id=a.quote_id),
   'income',case when i.id is null then null else to_jsonb(i)||jsonb_build_object('invoice',ms_tax_invoice(i.id)) end,
   'product_costs',coalesce((select jsonb_agg(jsonb_build_object('name',u.product_name,'quantity_milli',u.quantity_milli,'unit',u.unit,'cost_cents',u.cost_cents) order by u.created_at) from product_usage u where u.appointment_id=a.id and not u.reversed),'[]'::jsonb),
   'other_costs',coalesce((select jsonb_agg(jsonb_build_object('description',c.description,'amount_cents',c.amount_cents) order by c.created_at) from job_costs c where c.appointment_id=a.id),'[]'::jsonb),
   'context',ms_tax_context(m),
   'settings',(select to_jsonb(t) from tax_settings t where id=1)||jsonb_build_object('regime',(select regime from invoice_settings where id=1)),
   'company',(select to_jsonb(s) from company_settings s where id=1));
 end if;

 -- Dados do balanço de um mês.
 if p_action='month' then
  if coalesce(p_data->>'month','') !~ '^[0-9]{4}-[0-9]{2}$' then raise exception 'Mês inválido.';end if;
  m=((p_data->>'month')||'-01')::date;
  return jsonb_build_object(
   'incomes',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'date',x.date,'client',x.client,'service',x.service,'amount_cents',x.amount_cents,'payment_method',x.payment_method,'appointment_id',x.appointment_id,
      'cost_cents',coalesce((select sum(cost_cents) from product_usage u where u.appointment_id=x.appointment_id and not u.reversed),0)+coalesce((select sum(amount_cents) from job_costs c where c.appointment_id=x.appointment_id),0),
      'invoice',ms_tax_invoice(x.id)) order by x.date,x.id) from incomes x where x.status='recebido' and x.date>=m and x.date<m+interval '1 month'),'[]'::jsonb),
   'pending_cents',coalesce((select sum(amount_cents) from incomes where status='pendente' and date>=m and date<m+interval '1 month'),0),
   'expenses',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'date',e.date,'description',e.description,'category',e.category,'amount_cents',e.amount_cents,'payment_method',e.payment_method) order by e.date,e.id) from expenses e where e.status='pago' and e.date>=m and e.date<m+interval '1 month'),'[]'::jsonb),
   'pending_expenses_cents',coalesce((select sum(amount_cents) from expenses where status='pendente' and date>=m and date<m+interval '1 month'),0),
   'history',coalesce((select jsonb_agg(jsonb_build_object('month',to_char(g,'YYYY-MM'),'received_cents',coalesce((select sum(amount_cents) from incomes where status='recebido' and date>=g and date<g+interval '1 month'),0),
      'spent_cents',coalesce((select sum(amount_cents) from expenses where status='pago' and date>=g and date<g+interval '1 month'),0),'context',ms_tax_context(g::date)) order by g) from generate_series(m-interval '5 months',m,interval '1 month') g),'[]'::jsonb),
   'context',ms_tax_context(m),
   'settings',(select to_jsonb(t) from tax_settings t where id=1)||jsonb_build_object('regime',(select regime from invoice_settings where id=1)),
   'company',(select to_jsonb(s) from company_settings s where id=1));
 end if;

 raise exception 'Ação inválida.';
end$$;

revoke all on function ms_tax_context(date),ms_tax_invoice(bigint) from public,anon,authenticated;
revoke all on function ms_tax(text,jsonb) from public,anon,authenticated;
grant execute on function ms_tax(text,jsonb) to authenticated;
commit;
