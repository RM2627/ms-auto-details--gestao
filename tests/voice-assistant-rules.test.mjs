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
