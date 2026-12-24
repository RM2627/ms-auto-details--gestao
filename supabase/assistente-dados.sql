-- MS AUTO DETAILS — DADOS INICIAIS DO ASSISTENTE DE ORÇAMENTO (rodar uma vez, depois do assistente.sql).
-- Cria os serviços novos de adicional (preço sugerido; o dono ajusta no catálogo), deixa mais claras as
-- descrições da Lavagem detalhada e de Proteção e acabamento e liga os pedidos aos serviços pelo nome.
-- Não fica no schema.sql porque mexe no catálogo da empresa. Pode ser executado mais de uma vez.
begin;

-- Serviços novos de adicional (preço sugerido; o dono ajusta no catálogo).
insert into services(name,category,price_cents,description)
select v.name,'Extras e adicionais',v.price,v.descr from (values
 ('Cera de manutenção',2000,'Cera líquida aplicada depois da lavagem para dar brilho e repelir água por algumas semanas (cerca de 30 dias, conforme o uso). É a cera de manutenção; para proteção mais longa, veja Proteção e acabamento. Já vem inclusa na Lavagem detalhada.'),
 ('Remoção de pelos de animal',4000,'Retirada de pelos de cachorro ou gato grudados no carpete, nos bancos e no porta-malas, com escova de borracha e aspiração repetida. Vai além da aspiração comum. Valor a partir de: muita quantidade de pelo pode levar mais tempo.'),
 ('Limpeza do teto',10000,'Limpeza do forro do teto com produto próprio e pouca umidade, para tirar manchas, encardido e marcas de mão sem soltar a cola do forro. Já vem inclusa na Higienização interna completa.'),
 ('Oxi-sanitização (ozônio)',8000,'O carro fica fechado com um gerador de ozônio ligado por dentro, que chega também nos dutos do ar-condicionado. Elimina cheiro de cigarro, mofo, animal e comida, e reduz fungos e bactérias. Funciona melhor com o interior já limpo.'),
 ('Remoção de piche, cola e adesivo',3000,'Retirada de manchas de piche de asfalto, resto de cola e adesivos da pintura e dos vidros, com produto removedor que não agride o verniz. A Lavagem detalhada já remove o piche leve.')
) as v(name,price,descr)
where not exists(select 1 from services s where lower(s.name)=lower(v.name));

update services set description='Lavagem minuciosa por fora e por dentro, com pincéis nos detalhes: frisos, emblemas, grades, cantos de portas, soleiras, rodas por dentro e caixas de roda. Inclui remoção de piche leve, aspiração completa, limpeza de painel, saídas de ar e console, teto limpo com pano, vidros por dentro e por fora, acabamento em plásticos e pneus e cera de manutenção (cera líquida, brilho por cerca de 30 dias). À parte: higienização dos bancos, lavagem do teto, cera ou selante de proteção, clay bar e polimento.'
 where lower(name)='lavagem detalhada' and description not like '%cera de manutenção%';
update services set description='Aplicação de cera de proteção ou selante na pintura, depois da lavagem: cria uma camada que repele água e sujeira e protege do sol por mais tempo que a cera de manutenção (algumas semanas a poucos meses, conforme o produto e o uso). Inclui acabamento em pneus e plásticos externos. Não corrige riscos (isso é polimento).'
 where lower(name)='proteção e acabamento' and description not like '%cera de proteção%';

-- Pedidos e trocas iniciais, ligados pelo nome dos serviços (só na primeira vez).
create or replace function ms_service_id(p_name text) returns bigint language sql stable set search_path=public,pg_temp as $$
 select id from services where lower(name)=lower(p_name) order by id limit 1
$$;
create or replace function ms_service_ids(p_names text[]) returns jsonb language sql stable set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(id order by ord),'[]'::jsonb) from (select ms_service_id(n) id,ord from unnest(p_names) with ordinality u(n,ord)) x where id is not null
$$;
revoke all on function ms_service_id(text),ms_service_ids(text[]) from public,anon,authenticated;

do $$
begin
 if not exists(select 1 from quote_requests) then
  insert into quote_requests(label,hint,addon_service_id,included_in,sort)
  select label,hint,ms_service_id(addon),ms_service_ids(inc),sort from (values
   ('Limpar por dentro','Aspiração, painel e vidros por dentro',null,array['Lavagem completa','Lavagem detalhada','Higienização interna completa'],1),
   ('Passar cera (brilho)','Cera de manutenção',  'Cera de manutenção',array['Lavagem detalhada'],2),
   ('Proteger a pintura (selante)','Proteção mais longa','Proteção e acabamento',array[]::text[],3),
   ('Limpar detalhes com pincel','Frisos, emblemas, grades e cantos',null,array['Lavagem detalhada'],4),
   ('Renovar plásticos externos','Para-choques, frisos, retrovisores','Revitalização de plásticos externos',array['Lavagem detalhada'],5),
   ('Lavar os bancos','Com extratora','Higienização de bancos automotivos',array['Higienização interna completa'],6),
   ('Limpar o teto','Forro do teto','Limpeza do teto',array['Higienização interna completa'],7),
   ('Lavar carpete e tapetes','Com extratora',null,array['Higienização interna completa'],8),
   ('Tirar pelos de animal','Cachorro ou gato','Remoção de pelos de animal',array[]::text[],9),
   ('Tirar cheiro ruim','Cigarro, mofo, animal, comida','Oxi-sanitização (ozônio)',array['Higienização interna completa'],10),
   ('Tirar piche, cola ou adesivo','Mais que o piche leve','Remoção de piche, cola e adesivo',array[]::text[],11),
   ('Limpar o motor','Limpeza do motor','Limpeza técnica do motor',array[]::text[],12),
   ('Lavar embaixo do carro','Estrada de terra','Limpeza técnica do assoalho e parte inferior do veículo',array[]::text[],13),
   ('Tirar manchas dos vidros','Manchas que não saem','Descontaminação de vidros',array[]::text[],14),
   ('Hidratar bancos de couro','Limpar e hidratar','Hidratação de bancos de couro',array[]::text[],15)
  ) v(label,hint,addon,inc,sort);
 end if;
 if not exists(select 1 from quote_upgrades) then
  insert into quote_upgrades(name,service_ids,replaces,sort)
  select name,ms_service_ids(svc),ms_service_ids(rep),sort from (values
   ('a Lavagem completa',array['Lavagem completa'],array['Lavagem externa'],1),
   ('a Lavagem detalhada',array['Lavagem detalhada'],array['Lavagem externa','Lavagem completa'],2),
   ('a Lavagem detalhada com Proteção e acabamento',array['Lavagem detalhada','Proteção e acabamento'],array['Lavagem externa','Lavagem completa','Lavagem detalhada'],3),
   ('a Higienização interna completa com lavagem externa',array['Higienização interna completa','Lavagem externa'],array['Lavagem externa','Lavagem completa'],4),
   ('a Higienização interna completa com lavagem completa',array['Higienização interna completa','Lavagem completa'],array['Lavagem externa','Lavagem completa'],5),
   ('a Higienização interna completa com lavagem detalhada',array['Higienização interna completa','Lavagem detalhada'],array['Lavagem externa','Lavagem completa','Lavagem detalhada'],6)
  ) v(name,svc,rep,sort)
  where jsonb_array_length(ms_service_ids(svc))=cardinality(svc) and jsonb_array_length(ms_service_ids(rep))>0;
 end if;
end$$;

-- Categorias: extras e adicionais (automotivos) logo depois das lavagens, antes dos estofados.
update service_categories c set position=x.pos from (
 select id,row_number() over(order by case segment when 'automotiva' then 0 else 1 end,case when name='Lavagem e estética automotiva' then 0 else 1 end,position,name) pos from service_categories) x
 where c.id=x.id and c.position<>x.pos;

commit;
