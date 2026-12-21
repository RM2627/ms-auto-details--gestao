import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "./harness.mjs";

const calc = (items) => ({ items, travelCents: 0, extraCents: 0, discount: { type: "fixed", value: 0 } });

test("Extrato do serviço e balanço mensal: dados, configuração e acesso", async () => {
  const { db, admin, other, as, call, ops } = await createDatabase();
  const tax = (action, data = {}) => call("ms_tax", [action, JSON.stringify(data)], ["text", "jsonb"]);
  const mutate = (action, data) => call("ms_mutate", [action, JSON.stringify(data)], ["text", "jsonb"]);

  await as("anon");
  await assert.rejects(tax("get"), /permission denied/);
  await as("authenticated", other);
  await assert.rejects(tax("get"), /administrador/);

  await as("authenticated", admin);
  const s = await tax("get");
  assert.equal(s.mei_das_cents, 8605);
  assert.equal(s.simples_table.length, 6);
  assert.equal(s.regime, "a_definir");
  await assert.rejects(tax("save", { regime: "simples", meiDasCents: "8605", meiLimitCents: "11000000", tableLabel: "x", simplesTable: [{ ate: 2, aliquota: 6, deduzir: 0 }, { ate: 1, aliquota: 7, deduzir: 0 }] }), /ordem crescente/);
  await assert.rejects(tax("save", { regime: "simples", meiDasCents: "8605", meiLimitCents: "11000000", tableLabel: "x", simplesTable: [{ ate: 2, aliquota: 90, deduzir: 0 }] }), /Confira as faixas/);
  await tax("save", { regime: "simples", meiDasCents: "8700", meiLimitCents: "11000000", tableLabel: "Anexo III 2027", simplesTable: s.simples_table });
  assert.equal((await tax("get")).regime, "simples");
  assert.equal((await call("ms_invoices", ["state", "{}"], ["text", "jsonb"])).settings.regime, "simples", "o regime é o mesmo das notas fiscais");

  const clientId = (await ops("client_save", { data: { name: "Cliente Extrato" } })).id;
  const q = (await ops("quote_save", { data: { clientId, calculation: calc([{ description: "Polimento", quantity: 1, unitPriceCents: 40000 }]) } })).id;
  const { appointment_id: aid } = await ops("quote_approve", { id: q, data: { schedule: { date: "2027-02-10", time: "09:00", durationMinutes: "120" }, openWorkOrder: true } });
  await db.exec("reset role");
  const income = (await db.query("select id from incomes where quote_id=$1", [q])).rows[0].id;
  await db.query("insert into job_costs(id,appointment_id,description,amount_cents) values(gen_random_uuid(),$1,'Toalhas',1500)", [aid]);
  await as("authenticated", admin);
  await mutate("update_incomes", { id: income, status: "recebido", data: { date: "2027-02-10", paymentMethod: "pix" } });

  const svc = await tax("service", { id: aid });
  assert.equal(svc.income.amount_cents, 40000);
  assert.equal(svc.income.status, "recebido");
  assert.equal(svc.other_costs[0].amount_cents, 1500);
  assert.equal(svc.work_order.number > 0, true);
  assert.equal(svc.context.month, "2027-02");
  assert.equal(svc.context.month_received_cents, 40000);
  assert.equal(svc.calculation.items[0].description, "Polimento");

  const month = await tax("month", { month: "2027-02" });
  assert.equal(month.incomes.length, 1);
  assert.equal(month.incomes[0].cost_cents, 1500);
  assert.equal(month.history.length, 6);
  assert.equal(month.settings.mei_das_cents, 8700);
  await assert.rejects(tax("month", { month: "fev" }), /Mês inválido/);
  assert.equal((await tax("rate")).settings.regime, "simples");
});
