import assert from "node:assert/strict";
import test from "node:test";
import { parseCommand, pickWorkOrder, stepsTo, spokenDate, periodRange } from "../lib/voice-assistant-rules.ts";

const today = new Date(2026, 11, 29); // terça, 29/12/2026
const cmd = (t, q = () => false) => parseCommand(t, today, q);

test("iniciar a OS de um orçamento pelo número", () => {
  assert.deepEqual(cmd("Iniciar OS do orçamento 05"), { kind: "start_quote", quoteId: 5 });
  assert.deepEqual(cmd("começa o orçamento número doze"), { kind: "start_quote", quoteId: 12 });
  assert.deepEqual(cmd("pode começar o orçamento 139"), { kind: "start_quote", quoteId: 139 });
});

test("finalizar o carro do pátio, de um cliente ou de uma OS", () => {
  assert.deepEqual(cmd("finaliza o serviço que está no pátio"), { kind: "os_step", to: "concluido", target: {} });
  assert.deepEqual(cmd("o carro do Moacir ficou pronto"), { kind: "os_step", to: "concluido", target: { name: "moacir" } });
  assert.equal(cmd("terminei a OS 12").target.osNumber, 12);
  assert.equal(cmd("finaliza a placa MOA 1C23").target.plate, "MOA1C23");
  assert.deepEqual(cmd("entreguei o carro da Maria das Graças"), { kind: "os_step", to: "entregue", target: { name: "maria das gracas" } });
  assert.deepEqual(cmd("recebi o carro do João e já vou começar"), { kind: "os_step", to: "recebido", alsoStart: true, target: { name: "joao" } });
});

test("agenda, dinheiro e telas", () => {
  assert.deepEqual(cmd("o que eu tenho amanhã?"), { kind: "agenda", date: "2026-12-30", label: "amanhã" });
  assert.deepEqual(cmd("quem está marcado pra sábado"), { kind: "agenda", date: "2027-01-02", label: "sábado" });
  assert.deepEqual(cmd("quanto eu recebi hoje"), { kind: "money", what: "recebido", period: "hoje" });
  assert.deepEqual(cmd("quanto tenho a receber"), { kind: "money", what: "receber", period: "hoje" });
  assert.deepEqual(cmd("como tá o mês"), { kind: "money", what: "resultado", period: "mes" });
  assert.deepEqual(cmd("quanto eu gastei essa semana"), { kind: "money", what: "despesas", period: "semana" });
  assert.equal(cmd("abre o financeiro").view, "finance");
  assert.equal(cmd("mostra os orçamentos aguardando").params.filter, "pendente");
});

test("orçamento e não entendi", () => {
  assert.equal(cmd("pro seu Moacir detalhada com cera de proteção", () => true).kind, "quote");
  assert.equal(cmd("faz um orçamento pro João").kind, "quote");
  assert.equal(cmd("bom dia tudo bem").kind, "unknown");
});

const rows = [
  { number: 10, appointmentId: 100, status: "em_execucao", client: "Moacir (teste)", clientId: 1, vehiclePlate: "MOA1C23", vehicleLabel: "Toyota Hilux", quoteId: 5, date: "2026-12-29", service: "Detalhada" },
  { number: 11, appointmentId: 101, status: "concluido", client: "Maria das Graças", clientId: 2, vehiclePlate: null, vehicleLabel: "Onix", quoteId: null, date: "2026-12-29", service: "Completa" },
  { number: 12, appointmentId: 102, status: "aguardando", client: "João Silva", clientId: 3, vehiclePlate: null, vehicleLabel: null, quoteId: 8, date: "2026-12-30", service: "Completa" },
];

test("qual OS: a do pátio é a que está em execução; entregar pega a pronta", () => {
  assert.equal(pickWorkOrder(rows, "concluido", {}).row.number, 10);
  assert.equal(pickWorkOrder(rows, "entregue", {}).row.number, 11);
  assert.equal(pickWorkOrder(rows, "recebido", {}).row.number, 12);
  assert.equal(pickWorkOrder(rows, "concluido", { name: "maria das gracas" }).row.number, 11);
  assert.equal(pickWorkOrder(rows, "concluido", { plate: "MOA1C23" }).row.number, 10);
  assert.equal(pickWorkOrder(rows, "concluido", { quoteId: 8 }).row.number, 12);
  const two = [...rows, { ...rows[0], number: 13, appointmentId: 103, client: "Carlos" }];
  const r = pickWorkOrder(two, "concluido", {});
  assert.equal(r.row, null); assert.deepEqual(r.options.map((o) => o.number), [10, 13]);
  assert.match(pickWorkOrder(rows, "concluido", { name: "pedro" }).reason, /pedro/);
});

test("etapas que faltam, datas e períodos", () => {
  assert.deepEqual(stepsTo("aguardando", "concluido"), ["recebido", "em_execucao", "concluido"]);
  assert.deepEqual(stepsTo("aguardando", "recebido", true), ["recebido", "em_execucao"]);
  assert.deepEqual(stepsTo("em_execucao", "entregue"), ["concluido", "entregue"]);
  assert.deepEqual(stepsTo("aguardando_finalizacao", "concluido"), ["concluido"]);
  assert.equal(spokenDate("dia 5 de janeiro", today).date, "2027-01-05");
  assert.equal(spokenDate("dia 30", today).date, "2026-12-30");
  assert.deepEqual(periodRange("mes", today), { start: "2026-12-01", end: "2027-01-01", label: "neste mês" });
  assert.deepEqual(periodRange("semana", today), { start: "2026-12-28", end: "2026-12-30", label: "nesta semana" });
});

test("procurar cliente: vários jeitos de falar", async () => {
  const { nameFromSpeech } = await import("../lib/voice-assistant-rules.ts");
  for (const t of ["cliente Wagner", "Wagner", "procura o cliente Wagner", "o Wagner tem cadastro?", "abre a ficha do Wagner", "tem algum cliente chamado Wagner", "busca o Wagner no sistema", "acha o Wagner aí"])
    assert.deepEqual(cmd(t), { kind: "client_find", who: { name: "Wagner", plate: "", phone: "" }, carText: "" }, t);
  assert.deepEqual(cmd("de quem é a placa ABC 1234"), { kind: "client_find", who: { name: "", plate: "ABC1234", phone: "" }, carText: "" });
  assert.equal(cmd("procura o telefone 87 9 9999 1234").who.phone, "(87) 9 9999-1234");
  assert.equal(cmd("pesquisa a Maria das Graças").who.name, "Maria das Graças");
  assert.equal(cmd("Dona Maria").who.name, "Maria");
  assert.equal(nameFromSpeech("cadastra o seu José da Silva telefone 87 9 9999 1234"), "José da Silva");
  assert.equal(cmd("bom dia").kind, "unknown");
});

test("cadastrar cliente e carro pela fala", () => {
  assert.deepEqual(cmd("cadastrar cliente novo Wagner Souza telefone 87 9 9999 1234 Hilux prata placa QWE 1R23"),
    { kind: "client_new", who: { name: "Wagner Souza", plate: "QWE1R23", phone: "(87) 9 9999-1234" }, carText: "Hilux Prata" });
  assert.equal(cmd("novo cliente José da Silva").who.name, "José da Silva");
  assert.equal(cmd("registra o cliente Pedro Henrique dos Santos").who.name, "Pedro Henrique dos Santos");
  assert.equal(cmd("cadastra a Josefa telefone 87 9 9123 4567").kind, "client_new");
  assert.deepEqual(cmd("cadastra o carro do Wagner, Onix branco placa ABC 1D23"), { kind: "vehicle_new", who: { name: "Wagner", plate: "ABC1D23", phone: "" }, carText: "Onix Branco" });
  assert.equal(cmd("adiciona uma Strada no cadastro do Wagner").kind, "vehicle_new");
  assert.equal(cmd("coloca uma Hilux pro Wagner").kind, "vehicle_new");
  assert.equal(cmd("coloca o carro do Moacir em execução").kind, "os_step");
});

test("telefone e WhatsApp do cliente", () => {
  assert.deepEqual(cmd("qual o telefone do Wagner"), { kind: "client_contact", who: { name: "Wagner", plate: "", phone: "" }, whatsapp: false });
  assert.equal(cmd("manda mensagem pro Wagner").whatsapp, true);
  assert.equal(cmd("chama o Wagner no zap").whatsapp, true);
});

test("achar o cliente no cadastro: nome inteiro, primeiro nome, uma letra diferente, placa e telefone", async () => {
  const { findClients } = await import("../lib/voice-assistant-rules.ts");
  const list = [
    { id: 1, name: "Wágner Souza", phone: "(87) 9 9999-1234", vehicles: [{ id: 9, plate: "QWE1R23", model: "Hilux" }] },
    { id: 2, name: "Maria das Graças", phone: "", vehicles: [] },
    { id: 3, name: "Vagner Lima", phone: "", vehicles: [] },
  ];
  const ids = (who) => findClients(list, { name: "", plate: "", phone: "", ...who }).map((c) => c.id);
  assert.deepEqual(ids({ name: "Wagner" }), [1]);
  assert.deepEqual(ids({ name: "Wagner Souza" }), [1]);
  assert.deepEqual(ids({ name: "Vagner" }), [3]);
  assert.deepEqual(ids({ name: "Wagne" }), [1]);
  assert.deepEqual(ids({ name: "Maria" }), [2]);
  assert.deepEqual(ids({ plate: "QWE1R23" }), [1]);
  assert.deepEqual(ids({ phone: "(87) 9 9999-1234" }), [1]);
  assert.deepEqual(ids({ name: "Pedro" }), []);
});

test("agenda: marcar, remarcar, cancelar e confirmar", async () => {
  const { spokenTime } = await import("../lib/voice-assistant-rules.ts");
  assert.deepEqual(cmd("agenda o Moacir amanhã às 8 pra lavagem completa"), { kind: "schedule_new", text: "agenda o Moacir amanhã às 8 pra lavagem completa", date: "2026-12-30", dateLabel: "amanhã", time: "08:00" });
  assert.equal(cmd("marca o Wagner sábado 2 da tarde detalhada").time, "14:00");
  assert.equal(cmd("marca a Maria dia 5 às 9 e meia higienização dos bancos").date, "2027-01-05");
  assert.deepEqual(cmd("remarca o Moacir pra sexta às 14"), { kind: "schedule_move", who: { name: "Moacir", plate: "", phone: "" }, date: "2027-01-01", dateLabel: "sexta-feira", time: "14:00" });
  assert.equal(cmd("cancela o horário do Wagner").who.name, "Wagner");
  assert.equal(cmd("o Wagner não vem mais").kind, "schedule_cancel");
  assert.equal(cmd("o Moacir confirmou").kind, "schedule_confirm");
  assert.equal(spokenTime("as 8 e meia"), "08:30"); assert.equal(spokenTime("meio dia"), "12:00"); assert.equal(spokenTime("14h30"), "14:30"); assert.equal(spokenTime("as 7 da noite"), "19:00"); assert.equal(spokenTime("as 2"), "14:00");
});

test("dinheiro: recebimento, despesa, conta, Pix", () => {
  assert.deepEqual(cmd("recebi 80 do João no pix"), { kind: "payment_in", who: { name: "João", plate: "", phone: "" }, amountCents: 8000, method: "pix" });
  assert.deepEqual(cmd("a Maria me pagou 150 em dinheiro").method, "dinheiro");
  assert.equal(cmd("o Moacir pagou").amountCents, null);
  assert.equal(cmd("caiu um pix de 75 do Wagner").who.name, "Wagner");
  assert.deepEqual(cmd("gastei 45 de shampoo"), { kind: "expense", description: "Shampoo", category: "Produtos", amountCents: 4500, method: "pix", pending: false, date: "2026-12-29" });
  assert.equal(cmd("comprei uma mangueira de 60 reais no cartão").category, "Equipamentos");
  const conta = cmd("conta de água de 90 vence dia 10"); assert.equal(conta.pending, true); assert.equal(conta.date, "2027-01-10");
  assert.equal(cmd("paguei a conta de energia").kind, "bill_paid");
  assert.deepEqual(cmd("gera um pix de 75 pro João"), { kind: "pix", who: { name: "João", plate: "", phone: "" }, amountCents: 7500, quoteId: null });
  assert.equal(cmd("manda o pix do orçamento 12").quoteId, 12);
});

test("OS, orçamento, estoque, vistoria e ajuda", () => {
  assert.deepEqual(cmd("anota na OS do Moacir: risco na porta traseira"), { kind: "os_note", target: { name: "moacir" }, note: "observacao", text: "risco na porta traseira" });
  assert.equal(cmd("ocorrência no carro do Wagner, cliente reclamou de cheiro").note, "ocorrencia");
  assert.deepEqual(cmd("chegou 5 litros de shampoo, paguei 80"), { kind: "stock_in", product: "shampoo", quantity: 5000, unit: "ml", costCents: 8000, method: "pix" });
  assert.equal(cmd("comprei 2 galões de APC por 150").quantity, 10000);
  assert.deepEqual(cmd("recusa o orçamento 12"), { kind: "quote_action", quoteId: 12, action: "refuse" });
  assert.equal(cmd("manda o orçamento 12 pro cliente").action, "send");
  assert.equal(cmd("aprova o orçamento 12").action, "approve");
  assert.equal(cmd("PDF do orçamento 12").action, "pdf");
  assert.equal(cmd("nova vistoria do Moacir").who.name, "Moacir");
  assert.equal(cmd("o que você sabe fazer").kind, "help");
  assert.deepEqual(cmd("Iniciar OS do orçamento 05"), { kind: "start_quote", quoteId: 5 });
});

test("cliente + carro + placa falados juntos (placa fora do formato vai como foi dita)", () => {
  assert.deepEqual(cmd("Wagner Classic vermelho  placa 00101"), { kind: "client_find", who: { name: "Wagner", plate: "00101", phone: "" }, carText: "Classic Vermelho" });
  assert.deepEqual(cmd("Moacir Hilux"), { kind: "client_find", who: { name: "Moacir", plate: "", phone: "" }, carText: "Hilux" });
  assert.equal(cmd("cadastra o cliente Wagner, Classic vermelho placa a b c um dois três quatro").who.plate, "ABC1234");
});

test("assistente: lançar serviço feito (carros lavados)", () => {
  const d = new Date("2027-01-01T12:00:00-03:00");
  const a = parseCommand("Lança 3 lavagens simples de 50 reais de ontem", d);
  assert.equal(a.kind, "sale"); assert.equal(a.count, 3); assert.equal(a.service, "Lavagem simples"); assert.equal(a.unitCents, 5000); assert.equal(a.date, "2026-12-31"); assert.equal(a.paid, true);
  const b = parseCommand("lavei dois carros hoje, 75 cada no pix", d);
  assert.equal(b.kind, "sale"); assert.equal(b.count, 2); assert.equal(b.unitCents, 7500); assert.equal(b.date, "2027-01-01");
  const c = parseCommand("lança uma lavagem completa do Wagner de 75 ontem fiado", d);
  assert.equal(c.kind, "sale"); assert.equal(c.who.name, "Wagner"); assert.equal(c.paid, false); assert.equal(c.service, "Lavagem completa");
  const t = parseCommand("registra 4 lavagens de 200 reais no total ontem", d);
  assert.equal(t.unitCents, 5000);
  assert.equal(parseCommand("recebi 80 do João no pix", d).kind, "payment_in");
  assert.equal(parseCommand("gastei 45 de shampoo", d).kind, "expense");
});
