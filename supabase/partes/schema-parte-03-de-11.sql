-- MS AUTO DETAILS — PARTE 3 de 11. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.
begin;
create or replace function ms_query(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$declare result jsonb;month_start date;month_end date;rid bigint;begin perform ms_require_admin();
 if p_action='catalog' then return jsonb_build_object('clients',coalesce((select jsonb_agg(to_jsonb(c) order by name)from clients c),'[]'::jsonb),'products',coalesce((select jsonb_agg(to_jsonb(p)order by name)from products p),'[]'::jsonb),'vehicles',coalesce((select jsonb_agg(to_jsonb(v)order by v.model)from vehicles v where v.active),'[]'::jsonb));end if;
 if p_action='financial' then month_start=((p_data->>'month')||'-01')::date;month_end=month_start+interval '1 month';return jsonb_build_object('received_cents',coalesce((select sum(amount_cents)from incomes where status='recebido'and date>=month_start and date<month_end),0),'received_count',(select count(*)from incomes where status='recebido'and date>=month_start and date<month_end),'spent_cents',coalesce((select sum(amount_cents)from expenses where status='pago'and date>=month_start and date<month_end),0),'expense_count',(select count(*)from expenses where status='pago'and date>=month_start and date<month_end),'pending_cents',coalesce((select sum(amount_cents)from incomes where status='pendente'and date>=month_start and date<month_end),0),'chart',(select jsonb_agg(jsonb_build_object('month',to_char(m,'Mon'),'ganhos',coalesce((select sum(amount_cents)/100.0 from incomes where status='recebido'and date>=m and date<m+interval'1 month'),0),'despesas',coalesce((select sum(amount_cents)/100.0 from expenses where status='pago'and date>=m and date<m+interval'1 month'),0)))from generate_series(month_start-interval'5 months',month_start,interval'1 month')m));end if;
 if p_action='profits' then month_start=((p_data->>'month')||'-01')::date;return coalesce((select jsonb_agg(to_jsonb(x)order by date desc,id desc)from(select a.id,a.date,a.client,a.service,a.status,a.amount_cents,coalesce((select sum(cost_cents)from product_usage u where u.appointment_id=a.id and not reversed),0)product_cost_cents,coalesce((select sum(amount_cents)from job_costs c where c.appointment_id=a.id),0)other_cost_cents from appointments a where a.date>=month_start and a.date<month_start+interval'1 month')x),'[]'::jsonb);end if;
 if p_action='photo' then return (select to_jsonb(p)from job_photos p where id=(p_data->>'id')::uuid);end if;
 rid=case when coalesce(p_data->>'id','') ~ '^[0-9]+$' then (p_data->>'id')::bigint else null end;
 if p_action='client_history' then return coalesce((select jsonb_agg(to_jsonb(x)order by date desc,id desc)from(select'quotes'resource,id,date,service,amount_cents,status from quotes where client_id=rid union all select'appointments',id,date,service,amount_cents,status from appointments where client_id=rid union all select'incomes',id,date,service,amount_cents,status from incomes where client_id=rid)x),'[]'::jsonb);end if;
 if p_action='payments' then return '[]'::jsonb;end if;
 if p_action='calendar' then return coalesce((select jsonb_agg(to_jsonb(x)order by date,time)from(select a.*,(select id from incomes i where i.appointment_id=a.id)income_id from appointments a where a.date>=(p_data->>'start')::date and a.date<(p_data->>'end')::date)x),'[]'::jsonb);end if;
 if p_action='stock_history' then return coalesce((select jsonb_agg(to_jsonb(e)order by date desc,created_at desc)from stock_entries e where product_id=rid),'[]'::jsonb);end if;
 if p_action='job' then return jsonb_build_object('usage',coalesce((select jsonb_agg(to_jsonb(u)order by created_at desc)from product_usage u where appointment_id=rid),'[]'::jsonb),'costs',coalesce((select jsonb_agg(to_jsonb(c)order by created_at desc)from job_costs c where appointment_id=rid),'[]'::jsonb),'work_order',(select to_jsonb(w)from work_orders w where appointment_id=rid),'photos',coalesce((select jsonb_agg(to_jsonb(p)order by created_at)from job_photos p where appointment_id=rid),'[]'::jsonb));end if;
 raise exception 'Consulta inválida.';end$$;

create or replace function ms_respond_quote(p_token uuid,p_decision text) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$declare q quotes;begin if p_decision not in('aprovado','recusado')then raise exception'Decisão inválida.';end if;select*into q from quotes where public_token=p_token for update;if not found then raise exception'Orçamento não encontrado.';end if;if q.public_responded_at is not null or q.status<>'pendente'then raise exception'Este orçamento já foi respondido.';end if;if q.valid_until is not null and q.valid_until<current_date then raise exception'Este orçamento venceu. Fale com a MS AUTO DETAILS.';end if;update quotes set status=p_decision,public_responded_at=now(),decision_source='cliente_link',decided_at=now(),decided_by=null where id=q.id;if p_decision='recusado'then update incomes set status='cancelado'where quote_id=q.id and status='pendente';else perform ms_ensure_receivable(q.id);end if;perform ms_log('quote',q.id::text,p_decision||'_cliente_link','{}'::jsonb);return ms_public_quote(p_token);end$$;

-- Recompute saved totals in PostgreSQL; supplied subtotals and totals are ignored.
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
  items=items||jsonb_build_array(jsonb_build_object('description',description,'quantity',qty,'unitPriceCents',price)||case when btrim(coalesce(item->>'details',''))<>''then jsonb_build_object('details',btrim(item->>'details'))else'{}'::jsonb end||case when coalesce(item->>'serviceId','') ~ '^[0-9]{1,12}$' then jsonb_build_object('serviceId',(item->>'serviceId')::bigint)else'{}'::jsonb end);
  summary=summary||case when summary=''then''else' + 'end||qty||'× '||description;
 end loop;
 total=subtotal+travel+extra;
 if travel<0 or extra<0 or dv<0 or total>100000000 or dt not in('fixed','percent') or(dt='percent'and dv>10000)then raise exception 'Valores inválidos.';end if;
 discount_cents=case when dt='percent'then round(total::numeric*dv/10000)::bigint else dv end;
 if discount_cents>total then raise exception 'Desconto maior que o orçamento.';end if;
 c=jsonb_build_object('items',items,'travelCents',travel,'extraCents',extra,'discount',jsonb_build_object('type',dt,'value',dv),'version',1,'subtotalCents',subtotal,'discountCents',discount_cents,'totalCents',total-discount_cents);
 return jsonb_build_object('calculation',c,'service',summary,'amountCents',total-discount_cents);
end$$;
revoke all on function ms_quote_pricing(jsonb) from public,anon,authenticated;
commit;
-- FIM DA PARTE 3 de 11
