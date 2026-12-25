import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "./harness.mjs";

const calc = (items, extra = {}) => ({ items, travelCents: 0, extraCents: 0, discount: { type: "fixed", value: 0 }, ...extra });

test("precificação: minha hora, tempo dos serviços e serviços feitos", async () => {
  const { db, admin, other, as, call, ops } = await createDatabase();
  const pricing = (action, data = {}) => call("ms_pricing", [action, JSON.stringify(data)], ["text", "jsonb"]);
  const lav = Number((await db.query("insert into services(name,category,price_cents,estimated_minutes) values('Lavagem completa','Lavagem e estética automotiva',9000,90) returning id")).rows[0].id);
  await db.query("insert into expenses(date,description,category,amount_cents,payment_method) values(date_trunc('month',current_date)-interval '1 month','Luz','Outros',30000,'pix'),(date_trunc('month',current_date)-interval '1 month','Shampoo','Produtos',9000,'pix'),(current_date,'Água deste mês','Outros',5000,'pix')");

  await as("anon"); await assert.rejects(pricing("config"), /permission denied/);
  await as("authenticated", other); await assert.rejects(pricing("config"), /administrador/);
  await as("authenticated", admin);

  let config = await pricing("config");
  assert.equal(config.settings.productive_hours, 120);
  assert.equal(config.settings.margin_percent, 30);
  assert.equal(config.fixed_costs_hint_cents, 10000, "média de 3 meses fechados, sem produtos e sem o mês atual");
  assert.equal(config.services.find((s) => s.id === lav).estimated_minutes, 90);

  await pricing("settings_save", { fixedCostsCents: "120000", salaryCents: "300000", equipmentCents: "15000", productiveHours: "120", marginPercent: "30", cardFeeHundredths: "0", suvTimePercent: "20", pickupTimePercent: "35" });
  config = await pricing("config");
  assert.equal(config.settings.salary_cents, 300000);
  await assert.rejects(pricing("settings_save", { fixedCostsCents: "1", salaryCents: "1", equipmentCents: "1", productiveHours: "0", marginPercent: "30", cardFeeHundredths: "0", suvTimePercent: "0", pickupTimePercent: "0" }), /horas/);
  await assert.rejects(pricing("settings_save", { fixedCostsCents: "1", salaryCents: "1", equipmentCents: "1", productiveHours: "100", marginPercent: "95", cardFeeHundredths: "0", suvTimePercent: "0", pickupTimePercent: "0" }), /lucro/);

  await pricing("service_save", { id: lav, estimatedMinutes: "100", productCostCents: "1200" });
  let svc = (await pricing("config")).services.find((s) => s.id === lav);
  assert.equal(svc.estimated_minutes, 100);
  assert.equal(svc.product_cost_cents, 1200);
  assert.equal(svc.price_cents, 9000, "sem preço no pedido, o preço não muda");
  await pricing("service_save", { id: lav, priceCents: "9500", priceSuvCents: "11500", productCostCents: "" });
  svc = (await pricing("config")).services.find((s) => s.id === lav);
  assert.equal(svc.price_cents, 9500);
  assert.equal(svc.price_suv_cents, 11500);
  assert.equal(svc.product_cost_cents, null);
  assert.equal(svc.estimated_minutes, 100, "o que não veio fica como estava");
  await assert.rejects(pricing("service_save", { id: 999999, estimatedMinutes: "60" }), /não encontrado/);
  await assert.rejects(pricing("service_save", { id: lav, estimatedMinutes: "2" }), /tempo/);

  // Serviço feito com OS: começou e ficou pronto.
  const clientId = (await ops("client_save", { data: { name: "Ana Exemplo", phone: "(87) 90000-0001" } })).id;
  const q = (await ops("quote_save", { data: { clientId, calculation: calc([{ description: "Lavagem completa", quantity: 1, unitPriceCents: 9500, serviceId: lav }], { vehicleSize: "suv" }) } })).id;
  const r = await ops("quote_approve", { id: q, data: { schedule: { date: "2026-12-20", time: "09:00", durationMinutes: "60" }, openWorkOrder: true } });
  for (const s of ["recebido", "em_execucao", "concluido"]) await ops("work_order_status", { id: r.appointment_id, data: { status: s } });
  await db.exec("reset role");
  await db.query("update appointments set date=current_date where id=$1", [r.appointment_id]);
  await db.query("update work_orders set started_at=now()-interval '2 hours', finished_at=now() where appointment_id=$1", [r.appointment_id]);
  await as("authenticated", admin);
  const jobs = await pricing("jobs", { months: "3" });
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].real_minutes, 120);
  assert.equal(jobs[0].vehicle_size, "suv");
  assert.deepEqual(jobs[0].items, [{ service_id: lav, quantity: 1, unit_price_cents: 9500 }]);
  await assert.rejects(pricing("jobs", { months: "50" }), /período/);
});
