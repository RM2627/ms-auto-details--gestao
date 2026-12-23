import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "./harness.mjs";

const calc = (price) => ({ items: [{ description: "Lavagem", quantity: 1, unitPriceCents: price }], travelCents: 0, extraCents: 0, discount: { type: "fixed", value: 0 } });

test("Começar agora: aprova, agenda no horário atual, abre a OS e não bloqueia por outro serviço", async () => {
  const { db, admin, as, ops } = await createDatabase();
  const today = (await db.query("select to_char((now() at time zone 'America/Recife')::date,'YYYY-MM-DD') d")).rows[0].d;
  await as("authenticated", admin);
  const clientId = (await ops("client_save", { data: { name: "Cliente na loja" } })).id;
  const ids = [];
  for (const price of [7000, 9000, 5000]) ids.push((await ops("quote_save", { data: { clientId, calculation: calc(price) } })).id);

  // Um serviço já agendado agora.
  await ops("quote_approve", { id: ids[0], data: { schedule: { date: today, time: "10:00", durationMinutes: "120" } } });
  // Agendamento normal no mesmo horário continua recusado.
  await assert.rejects(ops("quote_approve", { id: ids[1], data: { schedule: { date: today, time: "10:30", durationMinutes: "60" } } }), /Conflito de horário/);
  // Começar agora no mesmo horário passa e já abre a OS.
  const r = await ops("quote_approve", { id: ids[1], data: { schedule: { date: today, time: "10:30", durationMinutes: "60", startNow: true }, openWorkOrder: true } });
  assert.ok(r.work_order_number, "abre a OS");
  await ops("work_order_status", { id: r.appointment_id, data: { status: "recebido" } });
  await ops("work_order_status", { id: r.appointment_id, data: { status: "em_execucao" } });
  await db.exec("reset role");
  const wo = (await db.query("select status, started_at is not null started, received_at is not null received from work_orders where appointment_id=$1", [r.appointment_id])).rows[0];
  assert.deepEqual(wo, { status: "em_execucao", started: true, received: true });
  const log = (await db.query("select action from ms_events where entity='appointment' and entity_id=$1", [String(r.appointment_id)])).rows.map((x) => x.action);
  assert.ok(log.includes("iniciado_agora"));
  await as("authenticated", admin);

  // Só vale para hoje.
  await assert.rejects(ops("quote_approve", { id: ids[2], data: { schedule: { date: "2099-01-01", time: "10:00", durationMinutes: "60", startNow: true } } }), /só vale para hoje/);
});
