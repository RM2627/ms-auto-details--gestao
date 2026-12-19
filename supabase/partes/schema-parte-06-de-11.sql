-- MS AUTO DETAILS — PARTE 6 de 11. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.
begin;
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
commit;
-- FIM DA PARTE 6 de 11
