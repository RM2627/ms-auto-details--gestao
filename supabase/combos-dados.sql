-- MS AUTO DETAILS — COMBINAÇÕES INICIAIS (rodar uma vez, depois do combos.sql e do assistente-dados.sql).
-- Liga pelos nomes dos serviços do catálogo. Só cria quando ainda não há nenhuma combinação.
-- Não sugere serviços desativados (ex.: impermeabilização). Pode ser executado mais de uma vez.
begin;

do $$
begin
 if not exists(select 1 from quote_combos) then
  insert into quote_combos(trigger_ids,suggest_service_id,reason,sort)
  select t.ids,s.id,v.reason,v.sort from (values
   (array['Lavagem completa'],'Cera de manutenção','Brilho e água escorrendo por umas semanas, por pouco a mais.',1),
   (array['Lavagem detalhada'],'Proteção e acabamento','Fecha a detalhada com uma proteção que dura mais que a cera de manutenção.',2),
   (array['Higienização de bancos automotivos','Higienização interna completa'],'Oxi-sanitização (ozônio)','Tira o cheiro que fica no carro e no ar-condicionado depois da limpeza.',3),
   (array['Descontaminação de vidros'],'Cristalização de vidros (repelência à água)','Com o vidro já limpo, a repelência à água pega melhor.',4),
   (array['Descontaminação mecânica da pintura (Clay Bar)'],'Proteção e acabamento','A pintura lisa depois do clay segura melhor a proteção.',5),
   (array['Limpeza técnica do assoalho e parte inferior do veículo'],'Limpeza técnica do motor','Estrada de terra suja embaixo e o motor: dá para limpar os dois juntos.',6),
   (array['Revitalização de faróis'],'Revitalização de plásticos externos','Frente do carro inteira renovada: faróis e plásticos.',7),
   (array['Sofá 2 lugares','Sofá 3 lugares','Sofá 4 lugares','Sofá 5 lugares','Sofá de canto','Sofá retrátil','Sofá modular','Sofá-cama'],'Higienização de almofadas','As almofadas costumam ficar de fora e acumulam poeira e ácaros.',8),
   (array['Higienização de colchão solteiro','Higienização de colchão casal','Higienização de colchão queen','Higienização de colchão king'],'Higienização de cabeceira estofada','Cama inteira limpa no mesmo dia: colchão e cabeceira.',9)
  ) v(trig,sug,reason,sort)
  cross join lateral (select coalesce(jsonb_agg(x.id),'[]'::jsonb) ids from services x where x.name=any(v.trig) and x.active) t
  join services s on s.name=v.sug and s.active
  where jsonb_array_length(t.ids)>0;
 end if;
end$$;

commit;
