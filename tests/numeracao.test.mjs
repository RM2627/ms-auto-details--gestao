import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "./harness.mjs";

const calc = { items: [{ description: "Lavagem", quantity: 1, unitPriceCents: 5000 }], travelCents: 0, extraCents: 0, discount: { type: "fixed", value: 0 } };

test("excluir orçamento faz a numeração voltar", async () => {
  const { db, admin, as, ops } = await createDatabase();
  await as("authenticated", admin);
  const clientId = (await ops("client_save", { data: { name: "Teste Numeração" } })).id;
  const q1 = (await ops("quote_save", { data: { clientId, calculation: calc } })).id;
  const q2 = (await ops("quote_save", { data: { clientId, calculation: calc } })).id;
  const r = await ops("quote_approve", { id: q2, data: { schedule: { date: "2026-12-28", time: "09:00", durationMinutes: "60" }, openWorkOrder: true } });
  await db.exec("reset role");
  const os = (await db.query("select number from work_orders where appointment_id=$1", [r.appointment_id])).rows[0].number;
  await as("authenticated", admin);
  await ops("quote_delete", { id: q2 });
  const q3 = (await ops("quote_save", { data: { clientId, calculation: calc } })).id;
  assert.equal(q3, q2);
  const r3 = await ops("quote_approve", { id: q3, data: { schedule: { date: "2026-12-28", time: "11:00", durationMinutes: "60" }, openWorkOrder: true } });
  await db.exec("reset role");
  assert.equal((await db.query("select number from work_orders where appointment_id=$1", [r3.appointment_id])).rows[0].number, os);
  await as("authenticated", admin);
  await ops("quote_delete", { id: q3 }); await ops("quote_delete", { id: q1 });
  assert.equal((await ops("quote_save", { data: { clientId, calculation: calc } })).id, 1);
});
