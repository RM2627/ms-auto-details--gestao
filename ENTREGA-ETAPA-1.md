# MS Auto Details — Etapa 1 da evolução

Esta etapa amplia o sistema atual (Next.js + Supabase + GitHub Pages) sem trocar a arquitetura e sem apagar dados.
**Nada foi publicado e nada foi enviado ao GitHub.**

## O que mudou

| Área | Novidade |
| --- | --- |
| Clientes e veículos | Vários veículos por cliente (marca, modelo, versão, ano, placa validada e única, cor). Busca por nome, telefone ou placa. Identifica clientes recorrentes. Histórico completo por cliente e **por veículo**: atendimentos, OS, vistorias, fotos e orçamentos. |
| Orçamentos | O cliente e o veículo são escolhidos ou cadastrados dentro do próprio orçamento. O preço do catálogo pode ser ajustado. Cada item pode ter uma descrição para o cliente. Validade e condições padrão vêm das Configurações. O orçamento pode ser editado enquanto estiver pendente. |
| **Fluxo A** (link) | A página do cliente foi refeita com a logo, o veículo, a descrição dos itens, as condições e a validade. A aprovação pede confirmação. A decisão, a data e a hora ficam registradas como **“Decisão do cliente pelo link”**. |
| **Fluxo B** (painel) | Opção “Salvar — cliente já aprovou”: registra a aprovação como **“Registrado no painel pela MS”**, com o seu usuário e a data. É possível definir na hora a data e o horário e abrir a OS. Isso nunca aparece como se o cliente tivesse aprovado pelo link. |
| Orçamento antigo | Um orçamento enviado pelo link pode ser aprovado depois, no painel, e agendado, sem criar outro. |
| Agenda | Visões de dia, semana e mês. Confirmação do horário com o cliente, reagendamento e bloqueio de conflitos no banco. Sugere horários livres quando o expediente está definido nas Configurações. Aprovar **não** agenda sozinho. |
| Ordens de serviço | Etapas: aguardando → recebido → em execução → aguardando finalização → concluído → entregue (ou cancelado). Cada etapa grava data e hora. A OS reúne checklist, consumo, custos, fotos, responsável, observações, ocorrências, reclamações e garantias, com histórico. Tem mensagens prontas para o WhatsApp do cliente. |
| Vistoria | Desenho do carro visto de cima: toque na região e marque risco, arranhão, amassado, mancha etc. Fotos tiradas pela câmera do celular e organizadas por região. Registra quilometragem, combustível e pertences deixados no carro. A vistoria fica ligada ao cliente, ao veículo e à OS. As fotos são reduzidas no celular antes do envio (até 1600 px). |
| Documentos | Orçamento, OS, relatório de vistoria (com fotos) e comprovante de conclusão em formato A4, com a logo e as cores da MS. O botão “Salvar PDF / Imprimir” gera o PDF pelo navegador. |
| Financeiro | Contas a pagar (despesa “a pagar” e depois “pagar”). Relatórios por período: recebido, despesas, resultado, ticket médio, serviços mais vendidos, formas de pagamento, despesas por categoria, taxa de aprovação de orçamentos, clientes novos e clientes que voltaram. |
| Painel | Atendimentos de hoje e dos próximos 7 dias, orçamentos aguardando, aprovados sem horário, OS em andamento, estoque baixo e indicadores do mês. Todos os números saem dos registros do sistema. |
| Catálogo | Descrição, tempo estimado (sugere a duração na agenda) e disponibilidade do serviço. |
| Configurações | Dados da empresa nos documentos, condições padrão, garantia, validade padrão e horário de funcionamento. |

## Mudanças de regra (confira)

1. **Orçamento pendente não gera mais “A receber”.** O valor entra em “A receber” só quando o orçamento é aprovado, pelo cliente ou no painel. Valores lançados antes desta versão continuam como estão.
2. **Cancelar um horário não recusa mais o orçamento.** O orçamento continua aprovado e o valor continua a receber até você reagendar ou registrar a recusa.
3. **Concluir a OS não registra pagamento.** O recebimento continua sendo confirmado separadamente.
4. **Aprovações antigas:** as que vieram pelo link foram marcadas como “cliente pelo link”, com a data real. As demais foram marcadas como “no painel”, sem data, porque essa data não existia no sistema e não foi inventada.

## Como testar agora (no seu computador, sem tocar em nada real)

```bash
npm ci
npm run homologacao        # banco fictício local + site em http://localhost:3000
```
Login de teste: `teste@homologacao.local` / `homologacao`. Uma faixa amarela indica que é homologação.
Para recomeçar do zero: `npm run homologacao:zerar`.

Também é possível testar num **projeto Supabase separado**, só de testes:
1. Crie um projeto novo, execute `supabase/schema.sql`, depois `supabase/dados-ficticios.sql` e depois `supabase/autorizar-admin.sql`.
2. No `.env.local`, coloque a URL e a chave pública **desse projeto de testes** e rode `npm run dev`.

O script de dados fictícios recusa rodar em um banco que já tenha clientes.

## Como publicar na versão oficial (somente com a sua autorização)

1. Faça um backup do banco de produção: Supabase → Database → Backups, ou exporte as tabelas.
2. Execute o novo `supabase/schema.sql` no SQL Editor da produção. Ele só **acrescenta** tabelas, colunas e funções; não apaga nada. Isso foi testado partindo do esquema que está hoje em produção (`tests/migracao.test.mjs`).
3. Envie o código para o GitHub. O deploy do Pages roda sozinho ao entrar na `main`.

## O que foi verificado

- 32 testes automáticos de banco: permissões, os dois fluxos de aprovação, conflito de agenda, etapas da OS, vistoria e fotos, contas a pagar, relatórios, link público sem dados privados e **migração a partir do esquema de produção atual**.
- Verificação de tipos (TypeScript) e lint sem erros. A exportação estática para o GitHub Pages foi gerada com sucesso.
- Teste no navegador, no tamanho de celular e de computador: login, todas as telas, fluxo B (orçamento → aprovação no painel → horário → OS), fluxo A (link → aprovação do cliente), avanço de etapa da OS, vistoria e os quatro documentos. Nenhum erro no console.
- **Não testado aqui:** a câmera de um celular real e o envio de fotos para o Storage do Supabase verdadeiro. No ambiente local, o envio de fotos é simulado. Teste isso no projeto Supabase de testes.

## Limitações e próximos passos sugeridos

- **PDF:** é gerado pelo “Salvar como PDF” do navegador. Gerar o arquivo direto e anexá-lo ao WhatsApp exigiria uma biblioteca de PDF; fica para a próxima etapa, se fizer sentido.
- **WhatsApp:** abre a conversa do cliente com o texto pronto, e você confere antes de enviar. Envio automático e lembretes automáticos dependem de uma API paga (WhatsApp Business) e de um servidor. Não foram simulados.
- **Próxima etapa sugerida:** fornecedores e compras, vínculo de produtos com serviços (consumo padrão), usuários com permissões diferentes, lembretes de retorno de clientes e backup automático agendado.
