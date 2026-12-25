-- MS AUTO DETAILS — PARTE 13 de 23. Execute EM ORDEM, cada parte numa consulta nova (New query), sem pular nenhuma.

-- MS AUTO DETAILS — COBRANÇA POR PIX (fase 1: Pix "copia e cola" com a chave da empresa).
-- Acrescenta a configuração do Pix e mostra o Pix no link do orçamento aprovado (se ativado).
-- O código Pix é montado no navegador; nada é enviado a banco ou empresa de pagamentos. Pode ser executado mais de uma vez.
begin;

create table if not exists pix_settings(
 id integer primary key default 1 check(id=1),
 key_type text not null default 'cpf' check(key_type in('cpf','cnpj','telefone','email','aleatoria')),
 pix_key text not null default '',
 receiver_name text not null default '',
 city text not null default '',
 show_on_link boolean not null default false,
 updated_at timestamptz not null default now());
insert into pix_settings(id) values(1) on conflict(id) do nothing;
alter table pix_settings enable row level security;
revoke all on table pix_settings from public,anon,authenticated;

create or replace function ms_pix(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare s pix_settings;
begin
 perform ms_require_admin();
 if p_action='get' then
  select * into s from pix_settings where id=1;
  return to_jsonb(s);
 end if;
 if p_action='save' then
  if p_data->>'keyType' not in('cpf','cnpj','telefone','email','aleatoria') then raise exception 'Tipo de chave inválido.';end if;
  update pix_settings set key_type=p_data->>'keyType',pix_key=ms_text(p_data->>'pixKey',77,'a chave Pix'),receiver_name=ms_text(p_data->>'receiverName',25,'o nome do recebedor'),
   city=ms_text(p_data->>'city',15,'a cidade'),show_on_link=coalesce((p_data->>'showOnLink')::boolean,false),updated_at=now() where id=1;
  if (select show_on_link and (pix_key='' or receiver_name='' or city='') from pix_settings where id=1) then raise exception 'Preencha chave, nome e cidade antes de mostrar o Pix no link.';end if;
  perform ms_log('pix_settings','1','salvar',jsonb_build_object('tipo',p_data->>'keyType','no_link',coalesce((p_data->>'showOnLink')::boolean,false)));
  return '{}'::jsonb;
 end if;
 raise exception 'Ação inválida.';
end$$;
revoke all on function ms_pix(text,jsonb) from public,anon,authenticated;
grant execute on function ms_pix(text,jsonb) to authenticated;

-- Link público do orçamento: igual ao anterior + dados do Pix quando o orçamento está aprovado e ainda a receber.
create or replace function ms_public_quote(p_token uuid) returns jsonb language sql security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('id',q.id,'date',q.date,'valid_until',q.valid_until,'client',q.client,'service',q.service,'amount_cents',q.amount_cents,'calculation',q.calculation,'status',q.status,'responded_at',q.public_responded_at,'decision_source',q.decision_source,'decided_at',q.decided_at,'terms',q.terms,
  'expired',(q.status='pendente' and q.valid_until is not null and q.valid_until<current_date),
  'vehicle',(select jsonb_build_object('brand',v.brand,'model',v.model,'version',v.version,'year',v.year,'color',v.color) from vehicles v where v.id=q.vehicle_id),
  'company',(select jsonb_build_object('trade_name',s.trade_name,'contact',s.phone,'instagram',s.instagram,'default_terms',s.quote_terms) from company_settings s where s.id=1),
  'pix',(select jsonb_build_object('key',p.pix_key,'name',p.receiver_name,'city',p.city,'amount_cents',i.amount_cents)
         from pix_settings p join incomes i on i.quote_id=q.id and i.status='pendente'
         where p.id=1 and p.show_on_link and p.pix_key<>'' and p.receiver_name<>'' and p.city<>'' and q.status='aprovado'))
 from quotes q where q.public_token=p_token
$$;
commit;
