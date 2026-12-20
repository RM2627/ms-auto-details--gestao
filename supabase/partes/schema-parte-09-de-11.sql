-- MS AUTO DETAILS — PARTE 9 de 11. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.
begin;
-- Alterações administrativas da nova interface.
-- ms_ops foi dividida em duas partes (ms_ops e ms_ops_b) só para caber no SQL Editor; o comportamento é o mesmo.
create or replace function ms_ops_b(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare d jsonb:=coalesce(p_data->'data','{}'::jsonb);rid bigint:=case when coalesce(p_data->>'id','') ~ '^[0-9]{1,18}$' then (p_data->>'id')::bigint else null end;
 cid bigint;vid bigint;aid bigint;qid bigint;num bigint;c clients;q quotes;a appointments;w work_orders;pricing jsonb;v_plate text;v_year integer;v_status text;v_order text[]:=array['aguardando','recebido','em_execucao','aguardando_finalizacao','concluido','entregue'];op uuid;
begin
 perform ms_require_admin();
 perform pg_advisory_xact_lock(9020101);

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


 -- Exclusões (para corrigir cadastros e apagar testes). Registros com pagamento recebido nunca são apagados.
 if p_action='inspection_delete' then
  if not exists(select 1 from inspections where id=rid) then raise exception 'Vistoria não encontrada.';end if;
  if exists(select 1 from job_photos where inspection_id=rid) then raise exception 'Remova as fotos da vistoria antes de excluí-la.';end if;
  update work_orders set inspection_id=null where inspection_id=rid;
  delete from inspections where id=rid;
  perform ms_log('inspection',rid::text,'excluida','{}'::jsonb);
  return '{}'::jsonb;
 end if;

 if p_action='vehicle_delete' then
  if not exists(select 1 from vehicles where id=rid) then raise exception 'Veículo não encontrado.';end if;
  if exists(select 1 from quotes where vehicle_id=rid) or exists(select 1 from appointments where vehicle_id=rid) or exists(select 1 from inspections where vehicle_id=rid) or exists(select 1 from work_orders where vehicle_id=rid) then raise exception 'Este veículo tem histórico (orçamentos, atendimentos ou vistorias). Exclua esses registros antes ou use Arquivar.';end if;
  delete from vehicles where id=rid;
  return '{}'::jsonb;
 end if;

 if p_action='client_delete' then
  if not exists(select 1 from clients where id=rid) then raise exception 'Cliente não encontrado.';end if;
  if exists(select 1 from quotes where client_id=rid) or exists(select 1 from appointments where client_id=rid) or exists(select 1 from incomes where client_id=rid) or exists(select 1 from inspections where client_id=rid) then raise exception 'Este cliente tem histórico (orçamentos, atendimentos, pagamentos ou vistorias). Exclua esses registros antes.';end if;
  if exists(select 1 from vehicles v where v.client_id=rid and (exists(select 1 from quotes where vehicle_id=v.id) or exists(select 1 from appointments where vehicle_id=v.id) or exists(select 1 from work_orders where vehicle_id=v.id))) then raise exception 'Um veículo deste cliente ainda tem histórico.';end if;
  delete from vehicles where client_id=rid;
  delete from clients where id=rid;
  return '{}'::jsonb;
 end if;

 if p_action='quote_delete' then
  select * into q from quotes where id=rid for update;
  if not found then raise exception 'Orçamento não encontrado.';end if;
  select * into a from appointments where quote_id=rid;
  if exists(select 1 from incomes where (quote_id=rid or (a.id is not null and appointment_id=a.id)) and status='recebido') then raise exception 'Este orçamento tem pagamento recebido e não pode ser excluído. Use “Marcar pendente” no ganho antes, se o recebimento foi um teste.';end if;
  if a.id is not null and (exists(select 1 from product_usage where appointment_id=a.id) or exists(select 1 from job_costs where appointment_id=a.id) or exists(select 1 from job_photos where appointment_id=a.id)) then raise exception 'A OS deste orçamento tem fotos, consumo de produtos ou custos registrados. Remova-os antes de excluir.';end if;
  if a.id is not null then
   update inspections set appointment_id=null where appointment_id=a.id;
   delete from ms_events where entity in('work_order','appointment') and entity_id=a.id::text;
   delete from work_orders where appointment_id=a.id;
   delete from incomes where appointment_id=a.id;
  end if;
  delete from incomes where quote_id=rid;
  delete from appointments where quote_id=rid;
  delete from ms_events where entity='quote' and entity_id=rid::text;
  delete from quotes where id=rid;
  return '{}'::jsonb;
 end if;
 raise exception 'Operação inválida: %',p_action;
end$$;
commit;
-- FIM DA PARTE 9 de 11
