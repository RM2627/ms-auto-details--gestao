-- MS AUTO DETAILS — dados do Programa Carro Protegido: os três serviços do programa e a ligação com eles.
-- Rodar depois de programa.sql. Não duplica serviços que já existem com o mesmo nome. Pode ser executado mais de uma vez.
begin;

insert into services(name,category,price_cents,estimated_minutes,description)
select v.name,coalesce((select category from services where name='Lavagem detalhada' limit 1),'Lavagem e estética automotiva'),v.price,v.minutes,v.descr from (values
 ('Detalhada com Proteção',25000,270,'Entrada do Programa Carro Protegido. Lavagem detalhada com pincéis: rodas e caixas de roda, emblemas, grades, frestas e cantos de porta, soleiras; vidros por dentro e por fora; limpeza e proteção dos plásticos internos, limpeza dos cintos e aspiração detalhada de carpetes e bancos. Termina com cera de proteção (selante) na pintura, que protege e facilita as próximas lavagens. Dá o selo "Carro protegido MS".'),
 ('Lavagem de manutenção (Carro Protegido)',6500,50,'Para quem está no Programa Carro Protegido. Lavagem externa com shampoo neutro, rodas e pneus, vidros, aspiração e limpeza interna básica, pretinho e cera de manutenção. O preço segue o plano: semanal, quinzenal ou mensal.'),
 ('Renovação da Detalhada com Proteção',20000,210,'Para quem está no Programa Carro Protegido e manteve as lavagens em dia. Refaz a Detalhada com Proteção a cada 6 meses com desconto e renova o selo "Carro protegido MS".')
) v(name,price,minutes,descr)
where not exists(select 1 from services s where s.name=v.name);

update sales_settings set program=program
 ||jsonb_build_object('entry_service_id',(select id from services where name='Detalhada com Proteção' order by id limit 1))
 ||jsonb_build_object('maintenance_service_id',(select id from services where name='Lavagem de manutenção (Carro Protegido)' order by id limit 1))
 ||jsonb_build_object('renewal_service_id',(select id from services where name='Renovação da Detalhada com Proteção' order by id limit 1))
 where id=1 and program->>'entry_service_id' is null;

commit;
