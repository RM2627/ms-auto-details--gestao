-- MS AUTO DETAILS — PARTE 19 de 20. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.

-- MS AUTO DETAILS — FOTOS DE ANTES E DEPOIS NO LINK DO CLIENTE.
-- As fotos da OS continuam privadas. Quando você marca "Cliente vê", uma cópia vai para a pasta pública
-- "os-cliente", num caminho com o código secreto da OS: só quem tem o link do acompanhamento chega nela.
-- Ninguém de fora consegue listar a pasta. Pode ser executado mais de uma vez.
begin;

alter table job_photos add column if not exists shared_key text unique;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('os-cliente','os-cliente',true,5242880,array['image/jpeg','image/png','image/webp'])
 on conflict(id) do update set public=true,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists ms_os_cliente_read on storage.objects;
drop policy if exists ms_os_cliente_insert on storage.objects;
drop policy if exists ms_os_cliente_delete on storage.objects;
create policy ms_os_cliente_read on storage.objects for select to authenticated using(bucket_id='os-cliente' and (select public.ms_is_admin()));
create policy ms_os_cliente_insert on storage.objects for insert to authenticated with check(bucket_id='os-cliente' and (select public.ms_is_admin()));
create policy ms_os_cliente_delete on storage.objects for delete to authenticated using(bucket_id='os-cliente' and (select public.ms_is_admin()));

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
    order by i.id limit 1),
  'photos',coalesce((select jsonb_agg(jsonb_build_object('stage',p.stage,'key',p.shared_key) order by case p.stage when 'before' then 0 else 1 end,p.created_at)
    from job_photos p where p.appointment_id=a.id and p.shared_key is not null and p.stage in('before','after')),'[]'::jsonb))
 from work_orders w join appointments a on a.id=w.appointment_id where w.public_token=p_token
$$;

-- share: guarda o caminho público da cópia (precisa ser <código da OS>/<id da foto>.<ext>); unshare: tira e devolve o caminho para apagar.
create or replace function ms_client_photos(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_id uuid;v_photo job_photos;v_token uuid;v_key text;
begin
 perform ms_require_admin();
 v_id=case when coalesce(p_data->>'id','') ~ '^[0-9a-f-]{36}$' then (p_data->>'id')::uuid end;
 select * into v_photo from job_photos where id=v_id;
 if v_photo.id is null then raise exception 'Foto não encontrada.';end if;
 if p_action='share' then
  if v_photo.stage not in('before','after') then raise exception 'Só fotos de antes e depois aparecem para o cliente.';end if;
  select public_token into v_token from work_orders where appointment_id=v_photo.appointment_id;
  if v_token is null then raise exception 'Abra a ordem de serviço antes de mostrar fotos ao cliente.';end if;
  v_key=p_data->>'key';
  if v_key is null or v_key !~ ('^'||v_token||'/'||v_photo.id||'\.(jpg|png|webp)$') then raise exception 'Caminho da foto inválido.';end if;
  update job_photos set shared_key=v_key where id=v_id;
  perform ms_log('appointment',v_photo.appointment_id::text,'foto_compartilhada',jsonb_build_object('stage',v_photo.stage));
  return jsonb_build_object('key',v_key);
 end if;
 if p_action='unshare' then
  update job_photos set shared_key=null where id=v_id;
  return jsonb_build_object('key',v_photo.shared_key);
 end if;
 raise exception 'Ação inválida.';
end$$;

revoke all on function ms_public_work_order(uuid),ms_client_photos(text,jsonb) from public,anon,authenticated;
grant execute on function ms_public_work_order(uuid) to anon,authenticated;
grant execute on function ms_client_photos(text,jsonb) to authenticated;

commit;
