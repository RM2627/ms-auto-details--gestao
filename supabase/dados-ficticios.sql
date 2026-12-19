-- MS AUTO DETAILS — DADOS FICTÍCIOS PARA HOMOLOGAÇÃO
-- Use SOMENTE no projeto Supabase de testes (ou no ambiente local `npm run homologacao`).
-- NUNCA execute no projeto de produção. O script se recusa a rodar se já houver clientes cadastrados.
-- Nomes, telefones, placas e preços abaixo são inventados apenas para testar o sistema.
do $$
declare c1 bigint;c2 bigint;c3 bigint;v1 bigint;v2 bigint;v3 bigint;v4 bigint;q bigint;a bigint;p jsonb;i bigint;
begin
 if exists(select 1 from clients) then raise exception 'Este banco já possui clientes. Os dados fictícios só podem ser carregados em um banco de homologação vazio.';end if;

 update company_settings set trade_name='MS AUTO DETAILS',phone='(00) 00000-0000 (fictício)',quote_terms='[HOMOLOGAÇÃO] Texto de exemplo das condições do orçamento. Substitua pelas condições reais em Configurações.',default_validity_days=7,opening_time='08:00',closing_time='18:00' where id=1;
 update services set price_cents=case category when 'Lavagem e estética automotiva' then 8000+id*1500 else 12000+id*500 end,description='Descrição fictícia para homologação.',estimated_minutes=case category when 'Lavagem e estética automotiva' then 120 else 90 end where price_cents is null;
 insert into services(name,category,price_cents,description,estimated_minutes) values
  ('Polimento técnico (exemplo)','Lavagem e estética automotiva',45000,'Serviço fictício criado para testes.',360),
  ('Vitrificação de pintura (exemplo)','Lavagem e estética automotiva',90000,'Serviço fictício criado para testes.',480);

 insert into clients(name,phone,address,email,notes) values('Ana Exemplo','(00) 90000-0001','Rua Fictícia, 10','ana@exemplo.test','Cliente fictícia') returning id into c1;
 insert into clients(name,phone,address,notes) values('Bruno Teste','(00) 90000-0002','Av. Demonstração, 200','Prefere contato à tarde (fictício)') returning id into c2;
 insert into clients(name,phone,address) values('Carla Homologação','(00) 90000-0003','Sítio Exemplo') returning id into c3;
 insert into vehicles(client_id,brand,model,version,year,plate,color) values(c1,'Marca A','Hatch Exemplo','1.0',2021,'TST1A23','Branco') returning id into v1;
 insert into vehicles(client_id,brand,model,year,plate,color) values(c1,'Marca B','SUV Exemplo',2019,'TST2B34','Preto') returning id into v2;
 insert into vehicles(client_id,brand,model,year,plate,color) values(c2,'Marca C','Sedã Exemplo',2017,'TST3C45','Prata') returning id into v3;
 insert into vehicles(client_id,brand,model,year,color) values(c3,'Marca D','Picape Exemplo',2022,'Vermelha') returning id into v4;

 -- 1) Pendente, enviado ao cliente
 p=ms_quote_pricing(jsonb_build_object('items',jsonb_build_array(jsonb_build_object('description','Lavagem detalhada','quantity',1,'unitPriceCents',15000,'details','Lavagem minuciosa externa e interna (texto fictício).'),jsonb_build_object('description','Revitalização de faróis','quantity',1,'unitPriceCents',12000)),'discount',jsonb_build_object('type','fixed','value',2000)));
 insert into quotes(client_id,vehicle_id,date,valid_until,calculation,client,phone,service,amount_cents,terms) values(c1,v1,current_date-1,current_date+6,p->'calculation','Ana Exemplo','(00) 90000-0001',p->>'service',(p->>'amountCents')::integer,'');
 -- 2) Aprovado pelo cliente no link, aguardando agendamento
 p=ms_quote_pricing(jsonb_build_object('items',jsonb_build_array(jsonb_build_object('description','Polimento técnico (exemplo)','quantity',1,'unitPriceCents',45000))));
 insert into quotes(client_id,vehicle_id,date,valid_until,calculation,client,phone,service,amount_cents,status,public_responded_at,decision_source,decided_at) values(c2,v3,current_date-3,current_date+4,p->'calculation','Bruno Teste','(00) 90000-0002',p->>'service',(p->>'amountCents')::integer,'aprovado',now()-interval '1 day','cliente_link',now()-interval '1 day') returning id into q;
 perform ms_ensure_receivable(q);
 -- 3) Aprovado internamente e agendado para hoje com OS em execução e vistoria
 p=ms_quote_pricing(jsonb_build_object('items',jsonb_build_array(jsonb_build_object('description','Higienização de bancos automotivos','quantity',1,'unitPriceCents',18000),jsonb_build_object('description','Lavagem completa','quantity',1,'unitPriceCents',9000))));
 insert into quotes(client_id,vehicle_id,date,calculation,client,phone,service,amount_cents,status,decision_source,decided_at,decision_note) values(c1,v2,current_date-2,p->'calculation','Ana Exemplo','(00) 90000-0001',p->>'service',(p->>'amountCents')::integer,'aprovado','interno',now()-interval '2 days','Aprovado por telefone (exemplo)') returning id into q;
 perform ms_ensure_receivable(q);
 a=ms_schedule_quote(q,jsonb_build_object('date',current_date,'time','09:00','durationMinutes',180,'location','Rua Fictícia, 10'));
 perform ms_open_work_order(a,'Equipe MS (exemplo)');
 update work_orders set status='em_execucao',received_at=now()-interval '2 hours',started_at=now()-interval '1 hour' where appointment_id=a;
 insert into inspections(client_id,vehicle_id,appointment_id,odometer_km,fuel_level,general_notes,belongings) values(c1,v2,a,48210,'1/2','Vistoria fictícia: pequenos riscos na lateral.','Cadeirinha infantil no banco traseiro (exemplo)') returning id into i;
 insert into inspection_marks(id,inspection_id,region,kind,notes) values(gen_random_uuid(),i,'porta_dianteira_esq','risco','Risco superficial (exemplo)'),(gen_random_uuid(),i,'para_choque_traseiro','arranhao','Arranhão no canto (exemplo)'),(gen_random_uuid(),i,'interior_bancos','mancha','Mancha no banco do passageiro (exemplo)');
 update work_orders set inspection_id=i where appointment_id=a;
 -- 4) Agendado para amanhã, aprovado internamente
 p=ms_quote_pricing(jsonb_build_object('items',jsonb_build_array(jsonb_build_object('description','Vitrificação de pintura (exemplo)','quantity',1,'unitPriceCents',90000)),'travelCents',3000));
 insert into quotes(client_id,vehicle_id,date,calculation,client,phone,service,amount_cents,status,decision_source,decided_at) values(c3,v4,current_date-4,p->'calculation','Carla Homologação','(00) 90000-0003',p->>'service',(p->>'amountCents')::integer,'aprovado','interno',now()-interval '3 days') returning id into q;
 perform ms_ensure_receivable(q);
 a=ms_schedule_quote(q,jsonb_build_object('date',current_date+1,'time','08:00','durationMinutes',480,'location','Sítio Exemplo'));
 update appointments set confirmed_at=now() where id=a;
 -- 5) Concluído e recebido na semana passada
 p=ms_quote_pricing(jsonb_build_object('items',jsonb_build_array(jsonb_build_object('description','Lavagem completa','quantity',1,'unitPriceCents',9000))));
 insert into quotes(client_id,vehicle_id,date,calculation,client,phone,service,amount_cents,status,decision_source,decided_at) values(c2,v3,current_date-9,p->'calculation','Bruno Teste','(00) 90000-0002',p->>'service',(p->>'amountCents')::integer,'aprovado','interno',now()-interval '9 days') returning id into q;
 perform ms_ensure_receivable(q);
 a=ms_schedule_quote(q,jsonb_build_object('date',current_date-7,'time','14:00','durationMinutes',120));
 update appointments set status='concluido',completed_date=current_date-7 where id=a;
 update incomes set status='recebido',payment_method='pix',date=current_date-7 where quote_id=q;
 perform ms_open_work_order(a,'Equipe MS (exemplo)');
 update work_orders set status='entregue',finished_at=now()-interval '7 days',delivered_at=now()-interval '7 days' where appointment_id=a;
 -- 6) Recusado pelo cliente
 p=ms_quote_pricing(jsonb_build_object('items',jsonb_build_array(jsonb_build_object('description','Sofá 3 lugares','quantity',1,'unitPriceCents',16000))));
 insert into quotes(client_id,date,calculation,client,phone,service,amount_cents,status,public_responded_at,decision_source,decided_at) values(c3,current_date-12,p->'calculation','Carla Homologação','(00) 90000-0003',p->>'service',(p->>'amountCents')::integer,'recusado',now()-interval '10 days','cliente_link',now()-interval '10 days');

 insert into expenses(date,description,category,amount_cents,payment_method,status) values(current_date-5,'Compra de panos (exemplo)','Produtos',8500,'pix','pago'),(current_date-2,'Combustível (exemplo)','Combustível',12000,'dinheiro','pago'),(current_date+5,'Boleto fornecedor (exemplo)','Produtos',23000,'pix','pendente');
 insert into products(name,unit,stock_milli,stock_value_cents,minimum_milli,category) values('Shampoo automotivo (exemplo)','ml',800000,4000,1000000,'Lavagem'),('Cera (exemplo)','g',500000,6000,100000,'Proteção');
end$$;
