# MS Auto Details — Módulo "Notas fiscais" (fase 1: nota guiada)

**Nada foi publicado, nada foi enviado ao GitHub e nada foi aplicado no Supabase de produção.**

## O que faz

O sistema **prepara** as notas a partir dos serviços já recebidos. A nota é **emitida por você no Emissor Nacional** (site do governo) e o número fica registrado no sistema. Este site **não envia nada ao governo**.

1. **Aguardando nota:** todo ganho marcado como *recebido* entra na fila (a partir da data de início escolhida).
2. **Fechar período:** monta um **rascunho por cliente e por área** (estética automotiva / estofados), conforme a forma de agrupar:
   - uma nota por atendimento (padrão);
   - juntar o mesmo cliente no mesmo dia;
   - juntar o mesmo cliente no mês.
   Clientes marcados como **mensais** (frotas, planos) sempre recebem uma nota por mês, e só depois que o mês termina (ou se você marcar para incluir o mês aberto).
3. **Rascunho:** existe só no sistema. Pode ser editado (descrição e código) ou descartado — os serviços voltam para a fila.
4. **Preencher no Emissor:** mostra cada campo com botão **Copiar** (CPF/CNPJ, nome, código, descrição, valor, data) e o link do Emissor Nacional.
5. **Registrar emissão:** número, chave de acesso (opcional) e data → a nota fica como **emitida**.
6. **Cancelamento:** cancele no Emissor e registre aqui com o motivo; os serviços voltam para a fila.
7. **Sem nota:** serviços podem ser marcados como "sem nota" com motivo obrigatório (ex.: orientação do contador). Pode ser desfeito.
8. **Histórico** por mês e **planilha do mês** (CSV) para o contador.
9. **Painel inicial:** aviso "X serviços aguardando nota / Y rascunhos para emitir".

## Por que não afeta o resto do sistema

- Só **acrescenta** 6 tabelas e funções próprias (`ms_invoices` e auxiliares). Nenhuma tabela, coluna ou função existente foi alterada.
- Orçamentos, agenda, OS, ganhos e despesas funcionam exatamente como antes. Apagar ou alterar um ganho continua permitido; se ele estava num rascunho ou nota, o módulo mostra um **aviso** em vez de bloquear.
- As duas áreas do catálogo (**estética automotiva** e **estofados**) têm código e texto de nota próprios. Um orçamento que mistura as duas áreas fica na fila pedindo que você escolha a área (ou o contador oriente a separar).
- **Regime "ainda não definido"** é o padrão: o módulo funciona igual para MEI, Simples ou outro. Quando o CNPJ estiver aberto, ajuste em *Configurar*.
- Serviços recebidos **antes da data de início** (padrão: o dia em que o SQL for aplicado) não aparecem — o histórico antigo não enche a fila.
- Se o código novo for publicado antes do SQL, só a tela *Notas fiscais* mostra erro; o painel e o resto seguem normais.

## O que configurar com o contador

- Regime da empresa.
- Código do serviço na nota para cada área.
- Forma de agrupar e prazo de emissão aceito.
- Quais clientes têm nota mensal.
- Se cliente pessoa física pode sair sem CPF na nota.

## Arquivos

| Arquivo | Mudança |
| --- | --- |
| `supabase/notas-fiscais.sql` | **Novo.** O módulo inteiro (idempotente). É o que deve ser executado na produção. |
| `supabase/schema.sql` | O mesmo conteúdo acrescentado ao final, para instalações novas. |
| `supabase/partes/` | Agora são 12 partes; a parte 12 é o módulo de notas. As partes 1–11 têm só o cabeçalho "de 12". |
| `components/invoices.tsx` | **Novo.** Tela "Notas fiscais" e o aviso do painel. |
| `app/dashboard.tsx` | Item "Notas fiscais" no menu Financeiro. |
| `components/overview.tsx` | Aviso no painel inicial. |
| `scripts/homologacao-servidor.mjs` | Libera a nova função no ambiente local e considera os ganhos fictícios dos últimos 90 dias. |
| `tests/notas-fiscais.test.mjs` | **Novo.** 10 cenários do módulo. |
| `package.json` | Inclui o novo teste em `npm test`. |

## Como testar (no seu computador)

```bash
npm ci
npm run homologacao:zerar   # recomeça o banco fictício com o módulo
```
Login: `teste@homologacao.local` / `homologacao` → menu **Financeiro → Notas fiscais**.

## Como publicar (somente com a sua autorização)

1. Backup do banco de produção.
2. No SQL Editor do Supabase de produção, execute **apenas** `supabase/notas-fiscais.sql` (o resto do esquema já está lá).
3. Envie o código ao GitHub; o deploy do Pages roda sozinho.
4. Abra *Notas fiscais → Configurar* e confira a data de início.

## Verificado

- 45 testes automáticos (35 anteriores + 10 novos), incluindo a migração a partir do esquema de produção.
- TypeScript, lint e exportação estática sem erros.
- Teste no navegador (computador e celular): painel, fila, fechar período, guia de preenchimento, registro de emissão, histórico e configurações, sem erros no console.

## Fase 2 (futura)

Emissão automática por uma empresa intermediária, via Supabase Edge Function, com certificado digital A1. A estrutura das notas já guarda número e chave; a fase 2 só troca o passo manual pelo envio automático.
