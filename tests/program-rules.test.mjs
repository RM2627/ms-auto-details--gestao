import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_PROGRAM as S, addMonths, memberAlerts, memberStatus, monthPrice, nextMonthKey, timeLimitMinutes, washesToCharge, weekdaysLeftInMonth } from "../lib/program-rules.ts";

const v = (date, kinds, realMinutes = null) => ({ date, kinds, realMinutes });
const member = (plan, visits, weekday = 6) => ({ id: 1, clientId: 1, vehicleId: null, plan, weekday, time: "08:00", startDate: "2027-01-01", status: "ativo", notes: "", client: "Ana Exemplo", phone: "87900000001", vehicle: { brand: "Chevrolet", model: "Onix", plate: "ABC1D23", color: "" }, visits });

test("datas e preço do mês", () => {
  assert.equal(monthPrice("semanal", S), 20000);
  assert.equal(monthPrice("quinzenal", S), 12000);
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2027-01-10", 6), "2027-07-10");
});

test("sem a Detalhada com Proteção não tem selo nem preço especial", () => {
  const st = memberStatus(member("semanal", []), S, "2027-01-05");
  assert.equal(st.state, "sem_entrada");
  assert.equal(st.priceNowCents, null);
  assert.equal(st.nextDate, "2027-01-09", "próximo sábado");
  const a = memberAlerts(member("semanal", []), st, S, "2027-01-05");
  assert.equal(a[0].kind, "selo");
  assert.match(a[0].message, /R\$\s?55,00/);
  assert.match(a[0].message, /R\$\s?50,00 deixando o mês pago/);
});

test("semanal em dia: protegido, preço de R$ 50 e próxima lavagem no sábado", () => {
  const m = member("semanal", [v("2027-01-02", ["entrada"]), v("2027-01-09", ["manutencao"], 45), v("2027-01-16", ["manutencao"], 50)]);
  const st = memberStatus(m, S, "2027-01-20");
  assert.equal(st.state, "protegido");
  assert.equal(st.priceNowCents, 5500, "a cada lavagem");
  assert.equal(memberStatus({ ...m, payment: "mensal" }, S, "2027-01-20").priceNowCents, 5000, "com o mês pago");
  assert.equal(st.validUntil, "2027-01-30", "última visita + 14 dias");
  assert.equal(st.nextDate, "2027-01-23");
  assert.equal(st.usedThisMonth, 2);
  assert.equal(st.avgMaintenanceMinutes, 48);
  assert.equal(st.renewalDue, "2027-07-02");
  assert.equal(st.renewalOpen, false);
  const alerts = memberAlerts(m, st, S, "2027-01-22");
  assert.deepEqual(memberAlerts(m, memberStatus(m, S, "2027-01-22"), S, "2027-01-22").map((x) => x.kind), ["lavagem"], "lembrete na véspera");
  assert.equal(alerts.length, 1);
});

test("parou de vir: o selo vence e o preço especial some", () => {
  const m = member("semanal", [v("2027-01-02", ["entrada"]), v("2027-01-09", ["manutencao"])]);
  const st = memberStatus(m, S, "2027-01-25");
  assert.equal(st.state, "vencido");
  assert.equal(st.priceNowCents, null);
  assert.equal(memberAlerts(m, st, S, "2027-01-25")[0].title, "Selo vencido");
  assert.equal(memberStatus(m, S, "2027-01-21").daysLeft, 2, "aviso antes de vencer");
  assert.equal(memberAlerts(m, memberStatus(m, S, "2027-01-21"), S, "2027-01-21").some((x) => x.title.startsWith("Selo vence")), true);
});

test("renovação: desconto só para quem não ficou mais de 30 dias sem vir", () => {
  const visits = [v("2027-01-02", ["entrada"])];
  for (let d = new Date("2027-01-16"); d <= new Date("2027-06-26"); d.setUTCDate(d.getUTCDate() + 14)) visits.push(v(d.toISOString().slice(0, 10), ["manutencao"]));
  const m = member("quinzenal", visits);
  const st = memberStatus(m, S, "2027-06-28");
  assert.equal(st.renewalDue, "2027-07-02");
  assert.equal(st.renewalOpen, true);
  assert.equal(st.renewalEligible, true);
  assert.match(memberAlerts(m, st, S, "2027-06-28").find((x) => x.kind === "renovacao").message, /R\$\s?200,00/);
  // Um buraco de 40 dias tira o desconto.
  const gap = member("mensal", [v("2027-01-02", ["entrada"]), v("2027-02-11", ["manutencao"]), v("2027-03-10", ["manutencao"]), v("2027-04-05", ["manutencao"]), v("2027-05-01", ["manutencao"]), v("2027-05-29", ["manutencao"]), v("2027-06-25", ["manutencao"])]);
  const g = memberStatus(gap, S, "2027-06-28");
  assert.equal(g.state, "protegido");
  assert.equal(g.longestGap, 40);
  assert.equal(g.renewalEligible, false);
  // A renovação recomeça o ciclo.
  const renewed = memberStatus(member("quinzenal", [...visits, v("2027-07-01", ["renovacao"])]), S, "2027-07-05");
  assert.equal(renewed.lastCycle, "2027-07-01");
  assert.equal(renewed.renewalDue, "2028-01-01");
});

test("sem renovar, o selo vence depois da tolerância mesmo vindo sempre", () => {
  const visits = [v("2027-01-02", ["entrada"])];
  for (let d = new Date("2027-01-09"); d <= new Date("2027-08-28"); d.setUTCDate(d.getUTCDate() + 7)) visits.push(v(d.toISOString().slice(0, 10), ["manutencao"]));
  const st = memberStatus(member("semanal", visits), S, "2027-08-30");
  assert.equal(st.validUntil, "2027-08-01", "renovação em 02/07 + 30 dias");
  assert.equal(st.state, "vencido");
});

test("tempo da manutenção acima do limite", () => {
  assert.equal(timeLimitMinutes(5000, 600, 3600), 73);
  assert.equal(timeLimitMinutes(5000, 600, 0), null);
  const m = member("semanal", [v("2027-01-02", ["entrada"]), v("2027-01-09", ["manutencao"], 80), v("2027-01-16", ["manutencao"], 90)]);
  const st = memberStatus(m, S, "2027-01-18");
  assert.equal(memberAlerts(m, st, S, "2027-01-18", { limitMinutes: 73 }).some((a) => a.kind === "tempo"), true);
  assert.equal(memberAlerts(m, st, S, "2027-01-18", { limitMinutes: 100 }).some((a) => a.kind === "tempo"), false);
});

test("mês pago adiantado", () => {
  const visits = [v("2027-01-02", ["entrada"]), v("2027-01-09", ["manutencao"]), v("2027-01-16", ["manutencao"])];
  const base = { ...member("semanal", visits), payment: "mensal" };
  let st = memberStatus(base, S, "2027-01-20");
  assert.equal(st.monthCharge, null);
  assert.equal(st.prepaidLeft, 0);
  assert.equal(memberAlerts(base, st, S, "2027-01-20").find((a) => a.kind === "mes").title, "Mês de janeiro ainda não lançado");
  const paid = { ...base, charges: [{ month: "2027-01", washes: 4, amountCents: 20000, status: "recebido" }] };
  st = memberStatus(paid, S, "2027-01-20");
  assert.equal(st.prepaidLeft, 2);
  assert.equal(memberAlerts(paid, st, S, "2027-01-20").some((a) => a.kind === "mes"), false);
  const pending = { ...base, charges: [{ month: "2027-01", washes: 4, amountCents: 20000, status: "pendente" }] };
  assert.match(memberAlerts(pending, memberStatus(pending, S, "2027-01-20"), S, "2027-01-20").find((a) => a.kind === "mes").message, /R\$\s?200,00/);
  assert.equal(memberStatus({ ...base, charges: [{ month: "2027-01", washes: 4, status: "cancelado" }] }, S, "2027-01-20").monthCharge, null);
});

test("próxima lavagem: lavou fora do dia fixo, conta para aquela semana", () => {
  const fri = memberStatus(member("semanal", [v("2026-12-19", ["entrada"]), v("2026-12-25", ["manutencao"])]), S, "2026-12-25");
  assert.equal(fri.nextDate, "2027-01-02", "lavou na sexta: o sábado seguinte não conta");
  const wed = memberStatus(member("semanal", [v("2026-12-19", ["entrada"]), v("2026-12-23", ["manutencao"])]), S, "2026-12-24");
  assert.equal(wed.nextDate, "2026-12-26", "lavou na quarta: mantém o sábado");
});

test("primeiro mês proporcional", () => {
  // Dezembro de 2026: sábados 05, 12, 19 e 26.
  assert.equal(weekdaysLeftInMonth(6, "2026-12-10"), 3);
  const m = (plan, extra = {}) => ({ ...member(plan, [v("2026-12-10", ["entrada"])]), payment: "mensal", ...extra });
  assert.deepEqual(washesToCharge(m("semanal"), "2026-12-10"), { washes: 3, full: 4, first: true });
  assert.equal(washesToCharge(m("quinzenal"), "2026-12-10").washes, 2);
  assert.equal(washesToCharge(m("semanal"), "2026-12-27").washes, 1, "mínimo 1");
  assert.equal(washesToCharge(m("semanal", { charges: [{ month: "2026-11", washes: 2, status: "recebido" }] }), "2026-12-10").washes, 4, "depois do primeiro, mês cheio");
  assert.equal(nextMonthKey("2026-12-26"), "2027-01");
});
