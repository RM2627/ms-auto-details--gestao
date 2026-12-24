-- MS AUTO DETAILS — PARTE 17 de 17. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.

-- MS AUTO DETAILS — ACOMPANHE SEU SERVIÇO E CARTÃO FIDELIDADE.
-- Cada OS ganha um link para o cliente ver a etapa (recebido, em execução, pronto) e pagar com Pix.
-- Mensagens de WhatsApp por etapa, editáveis. Cartão fidelidade: a cada X serviços, um serviço grátis.
-- Pode ser executado mais de uma vez.
begin;

alter table work_orders add column if not exists public_token uuid not null default gen_random_uuid();
create unique index if not exists work_orders_public_token on work_orders(public_token);

alter table sales_settings add column if not exists tracking_messages jsonb not null default jsonb_build_object(
 'recebido','Olá, {nome}! Recebemos seu {veiculo} aqui na MS Auto Details. Acompanhe o serviço por este link: {link}',
 'em_execucao','Olá, {nome}! Começamos o serviço no seu {veiculo}. Avisamos quando estiver pronto. Acompanhe: {link}',
 'concluido','Olá, {nome}! Seu {veiculo} está pronto! Valor: {valor}. Pode pagar pelo Pix neste link: {link}',
 'entregue','Obrigado pela confiança, {nome}! Foi um prazer cuidar do seu {veiculo}. Qualquer coisa, é só chamar.');
alter table sales_settings add column if not exists card_enabled boolean not null default false;
alter table sales_settings add column if not exists card_goal integer not null default 10 check(card_goal between 2 and 100);
alter table sales_settings add column if not exists card_reward_service_id bigint references services on delete set null;
-- Serviços que contam no cartão: [1,2,3]. Vazio = cada atendimento concluído conta 1.
alter table sales_settings add column if not exists card_service_ids jsonb not null default '[]'::jsonb check(jsonb_typeof(card_service_ids)='array');

-- Igual à versão anterior, guardando também o prêmio do cartão fidelidade usado em cada item.
create or replace function ms_quote_pricing(c jsonb) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare item jsonb;items jsonb:='[]';subtotal bigint:=0;qty integer;price integer;travel integer:=coalesce((c->>'travelCents')::integer,0);extra integer:=coalesce((c->>'extraCents')::integer,0);dv integer:=coalesce((c->'discount'->>'value')::integer,0);dt text:=coalesce(c->'discount'->>'type','fixed');discount_cents bigint;total bigint;description text;summary text:='';
begin
 if jsonb_typeof(c->'items') is distinct from 'array' then raise exception 'Adicione itens ao orçamento.';end if;
 if jsonb_array_length(c->'items') not between 1 and 50 then raise exception 'Use de 1 a 50 itens.';end if;
 for item in select value from jsonb_array_elements(c->'items') loop
  qty=(item->>'quantity')::integer;price=(item->>'unitPriceCents')::integer;description=btrim(item->>'description');
  if qty is null or price is null or description is null or qty not between 1 and 1000 or price not between 0 and 100000000 or length(description) not between 1 and 200 then raise exception 'Item inválido.';end if;
  subtotal=subtotal+qty::bigint*price;
  if length(coalesce(item->>'details',''))>500 then raise exception 'Use até 500 caracteres na descrição do item.';end if;
  items=items||jsonb_build_array(jsonb_build_object('description',description,'quantity',qty,'unitPriceCents',price)
   ||case when btrim(coalesce(item->>'details',''))<>''then jsonb_build_object('details',btrim(item->>'details'))else'{}'::jsonb end
   ||case when coalesce(item->>'serviceId','') ~ '^[0-9]{1,12}$' then jsonb_build_object('serviceId',(item->>'serviceId')::bigint)else'{}'::jsonb end
   ||case when coalesce(item->>'packageId','') ~ '^[0-9]{1,12}$' then jsonb_build_object('packageId',(item->>'packageId')::bigint)else'{}'::jsonb end
   ||case when coalesce(item->>'clubMemberId','') ~ '^[0-9]{1,12}$' then jsonb_build_object('clubMemberId',(item->>'clubMemberId')::bigint)else'{}'::jsonb end
   ||case when coalesce(item->>'cardReward','') ~ '^cartao:[0-9]{1,18}:[0-9]{1,6}$' then jsonb_build_object('cardReward',item->>'cardReward')else'{}'::jsonb end);
  summary=summary||case when summary=''then''else' + 'end||qty||'× '||description;
 end loop;
 total=subtotal+travel+extra;
 if travel<0 or extra<0 or dv<0 or total>100000000 or dt not in('fixed','percent') or(dt='percent'and dv>10000)then raise exception 'Valores inválidos.';end if;
 discount_cents=case when dt='percent'then round(total::numeric*dv/10000)::bigint else dv end;
 if discount_cents>total then raise exception 'Desconto maior que o orçamento.';end if;
 c=jsonb_build_object('items',items,'travelCents',travel,'extraCents',extra,'discount',jsonb_build_object('type',dt,'value',dv),'version',1,'subtotalCents',subtotal,'discountCents',discount_cents,'totalCents',total-discount_cents)
  ||case when c->>'vehicleSize' in('suv','caminhonete') then jsonb_build_object('vehicleSize',c->>'vehicleSize') else '{}'::jsonb end
  ||case when coalesce(c->>'referralKey','') ~ '^(indicado|indicou):[0-9]{1,18}$' then jsonb_build_object('referralKey',c->>'referralKey') else '{}'::jsonb end;
 return jsonb_build_object('calculation',c,'service',summary,'amountCents',total-discount_cents);
end$$;
revoke all on function ms_quote_pricing(jsonb) from public,anon,authenticated;

-- Cartão fidelidade do cliente: quantos serviços contam, quantos prêmios ganhou e quantos já usou.
create or replace function ms_loyalty_card(p_client bigint) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 with st as (select * from sales_settings where id=1),
 done as (
  select a.id,q.calculation from appointments a left join quotes q on q.id=a.quote_id
  where a.client_id=p_client and a.status='concluido'),
 counted as (
  select case when jsonb_array_length(st.card_service_ids)=0 then (select count(*) from done)
   else coalesce((select sum((i->>'quantity')::integer) from done cross join lateral jsonb_array_elements(case when jsonb_typeof(done.calculation->'items')='array' then done.calculation->'items' else '[]'::jsonb end) i
    where coalesce(i->>'serviceId','') ~ '^[0-9]{1,12}$' and st.card_service_ids @> to_jsonb((i->>'serviceId')::bigint)),0) end n
  from st),
 used as (
  select count(*) n from quotes q cross join lateral jsonb_array_elements(case when jsonb_typeof(q.calculation->'items')='array' then q.calculation->'items' else '[]'::jsonb end) i
  where q.status<>'recusado' and i->>'cardReward' like 'cartao:'||p_client||':%')
 select jsonb_build_object('enabled',st.card_enabled,'goal',st.card_goal,'count',counted.n,'earned',counted.n/st.card_goal,'used',used.n,
  'available',greatest(counted.n/st.card_goal-used.n,0),'progress',counted.n%st.card_goal,
  'next_key','cartao:'||p_client||':'||(used.n+1),
  'reward',(select jsonb_build_object('service_id',v.id,'name',v.name,'price_cents',v.price_cents) from services v where v.id=st.card_reward_service_id))
 from st,counted,used
$$;

-- Página pública "Acompanhe seu serviço": só o que o cliente precisa ver, pelo código secreto da OS.
create or replace function ms_public_work_order(p_token uuid) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('number',w.number,'status',w.status,'created_at',w.created_at,'received_at',w.received_at,'started_at',w.started_at,'finished_at',w.finished_at,'delivered_at',w.delivered_at,
  'date',a.date,'time',to_char(a.time,'HH24:MI'),'client',split_part(btrim(a.client),' ',1),'amount_cents',a.amount_cents,
  'vehicle',(select jsonb_build_object('brand',v.brand,'model',v.model,'color',v.color) from vehicles v where v.id=coalesce(w.vehicle_id,a.vehicle_id)),
  'items',coalesce((select jsonb_agg(jsonb_build_object('description',i->>'description','quantity',(i->>'quantity')::integer)) from quotes q cross join lateral jsonb_array_elements(case when jsonb_typeof(q.calculation->'items')='array' then q.calculation->'items' else '[]'::jsonb end) i where q.id=a.quote_id),
    jsonb_build_array(jsonb_build_object('description',a.service,'quantity',1))),
  'company',(select jsonb_build_object('trade_name',s.trade_name,'contact',s.phone,'instagram',s.instagram) from company_settings s where s.id=1),
  'paid',exists(select 1 from incomes i where (i.appointment_id=a.id or (a.quote_id is not null and i.quote_id=a.quote_id)) and i.status='recebido'),
  'pix',(select jsonb_build_object('key',p.pix_key,'name',p.receiver_name,'city',p.city,'amount_cents',i.amount_cents)
    from pix_settings p,incomes i
    where p.id=1 and p.show_on_link and p.pix_key<>'' and p.receiver_name<>'' and p.city<>''
     and (i.appointment_id=a.id or (a.quote_id is not null and i.quote_id=a.quote_id)) and i.status='pendente' and i.amount_cents>0 and w.status<>'cancelado'
    order by i.id limit 1))
 from work_orders w join appointments a on a.id=w.appointment_id where w.public_token=p_token
$$;

-- Ações do painel (administrador): mensagens das etapas e cartão fidelidade.
create or replace function ms_tracking(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_ids jsonb:='[]';i jsonb;v_goal integer;v_cid bigint:=case when coalesce(p_data->>'clientId','') ~ '^[0-9]{1,18}$' then (p_data->>'clientId')::bigint end;
begin
 perform ms_require_admin();
 if p_action='settings' then
  return (select jsonb_build_object('messages',tracking_messages,'card_enabled',card_enabled,'card_goal',card_goal,'card_reward_service_id',card_reward_service_id,'card_service_ids',card_service_ids) from sales_settings where id=1);
 end if;
 if p_action='messages_save' then
  if jsonb_typeof(p_data->'messages') is distinct from 'object' then raise exception 'Mensagens inválidas.';end if;
  update sales_settings set tracking_messages=jsonb_build_object(
   'recebido',ms_text(p_data->'messages'->>'recebido',600,'a mensagem de recebido',true),
   'em_execucao',ms_text(p_data->'messages'->>'em_execucao',600,'a mensagem de execução',true),
   'concluido',ms_text(p_data->'messages'->>'concluido',600,'a mensagem de pronto',true),
   'entregue',ms_text(p_data->'messages'->>'entregue',600,'a mensagem de entrega',true)),updated_at=now() where id=1;
  return '{}'::jsonb;
 end if;
 if p_action='card_save' then
  v_goal=case when coalesce(p_data->>'goal','') ~ '^[0-9]{1,3}$' then (p_data->>'goal')::integer else 0 end;
  if v_goal not between 2 and 100 then raise exception 'Informe de 2 a 100 serviços para ganhar o prêmio.';end if;
  if coalesce((p_data->>'enabled')::boolean,false) and not exists(select 1 from services where id=nullif(p_data->>'rewardServiceId','')::bigint) then raise exception 'Escolha o serviço que o cliente ganha.';end if;
  if jsonb_typeof(coalesce(p_data->'serviceIds','[]'::jsonb))<>'array' then raise exception 'Serviços inválidos.';end if;
  for i in select value from jsonb_array_elements(coalesce(p_data->'serviceIds','[]'::jsonb)) loop
   if i::text !~ '^"?[0-9]{1,12}"?$' or not exists(select 1 from services where id=(i#>>'{}')::bigint) then raise exception 'Serviço não encontrado.';end if;
   v_ids=v_ids||to_jsonb((i#>>'{}')::bigint);
  end loop;
  update sales_settings set card_enabled=coalesce((p_data->>'enabled')::boolean,false),card_goal=v_goal,card_reward_service_id=nullif(p_data->>'rewardServiceId','')::bigint,card_service_ids=v_ids,updated_at=now() where id=1;
  return '{}'::jsonb;
 end if;
 if p_action='card' then
  if v_cid is null then raise exception 'Cliente não encontrado.';end if;
  return ms_loyalty_card(v_cid);
 end if;
 raise exception 'Ação inválida.';
end$$;

revoke all on function ms_loyalty_card(bigint) from public,anon,authenticated;
revoke all on function ms_public_work_order(uuid),ms_tracking(text,jsonb) from public,anon,authenticated;
grant execute on function ms_public_work_order(uuid) to anon,authenticated;
grant execute on function ms_tracking(text,jsonb) to authenticated;
commit;
