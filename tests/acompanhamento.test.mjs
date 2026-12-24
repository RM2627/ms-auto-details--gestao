import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "./harness.mjs";

const calc = (items, extra = {}) => ({ items, travelCents: 0, extraCents: 0, discount: { type: "fixed", value: 0 }, ...extra });

test("Acompanhe seu serviço e cartão fidelidade", async () => {
  const { db, admin, other, as, call, ops, mutate } = await createDatabase();
  const tracking = (action, data = {}) => call("ms_tracking", [action, JSON.stringify(data)], ["text", "jsonb"]);
  const lav = (await db.query("insert into services(name,category,price_cents) values('Lavagem completa','Lavagem e estética automotiva',7000) returning id")).rows[0].id;
  const sofa = (await db.query("insert into services(name,category,price_cents) values('Sofá 3 lugares','Higienização de sofás',15000) returning id")).rows[0].id;
  await db.exec("update pix_settings set key_type='telefone', pix_key='+5587999998888', receiver_name='MS AUTO DETAILS', city='Lagoa Grande', show_on_link=true");

  await as("anon");
  await assert.rejects(tracking("settings"), /permission denied/);
  await as("authenticated", other);
  await assert.rejects(tracking("settings"), /administrador/);
  await as("authenticated", admin);
  assert.match((await tracking("settings")).messages.concluido, /\{link\}/);

  // ---------- acompanhamento ----------
  const clientId = (await ops("client_save", { data: { name: "Maria Souza Lima", phone: "(87) 99999-1111" } })).id;
  const q = (await ops("quote_save", { data: { clientId, calculation: calc([{ description: "Lavagem completa", quantity: 1, unitPriceCents: 7000, serviceId: lav }]) } })).id;
  const r = await ops("quote_approve", { id: q, data: { schedule: { date: "2026-12-26", time: "09:00", durationMinutes: "60" }, openWorkOrder: true } });
  await db.exec("reset role");
  const token = (await db.query("select public_token from work_orders where appointment_id=$1", [r.appointment_id])).rows[0].public_token;
  assert.match(token, /^[0-9a-f-]{36}$/);
  await as("anon");
  let pub = await call("ms_public_work_order", [token], ["uuid"]);
  assert.equal(pub.status, "aguardando");
  assert.equal(pub.client, "Maria", "só o primeiro nome");
  assert.equal(pub.phone, undefined, "não mostra telefone");
  assert.equal(pub.items[0].description, "Lavagem completa");
  assert.equal(pub.pix.amount_cents, 7000);
  assert.equal(await call("ms_public_work_order", ["00000000-0000-0000-0000-000000000000"], ["uuid"]), null);
  await assert.rejects(db.query("select * from work_orders"), /permission denied/);
  await as("authenticated", admin);
  for (const s of ["recebido", "em_execucao", "aguardando_finalizacao", "concluido"]) await ops("work_order_status", { id: r.appointment_id, data: { status: s } });
  await as("anon");
  pub = await call("ms_public_work_order", [token], ["uuid"]);
  assert.equal(pub.status, "concluido");
  assert.ok(pub.received_at && pub.started_at && pub.finished_at);
  await as("authenticated", admin);

  // Mensagens
  await assert.rejects(tracking("messages_save", { messages: { recebido: "", em_execucao: "a", concluido: "b", entregue: "c" } }), /recebido/);
  await tracking("messages_save", { messages: { recebido: "R {link}", em_execucao: "E", concluido: "P {valor}", entregue: "Obrigado" } });
  assert.equal((await tracking("settings")).messages.concluido, "P {valor}");

  // ---------- cartão fidelidade ----------
  let card = await tracking("card", { clientId });
  assert.equal(card.enabled, false);
  await assert.rejects(tracking("card_save", { enabled: true, goal: "3", rewardServiceId: "" }), /serviço que o cliente ganha/);
  await tracking("card_save", { enabled: true, goal: "3", rewardServiceId: String(lav), serviceIds: [lav] });
  card = await tracking("card", { clientId });
  assert.deepEqual([card.count, card.available, card.progress], [1, 0, 1], "a lavagem concluída conta");
  // Mais duas lavagens concluídas (uma com 2 unidades) e um sofá, que não conta.
  const done = async (items) => {
    const id = (await ops("quote_save", { data: { clientId, calculation: calc(items) } })).id;
    const x = await ops("quote_approve", { id, data: { schedule: { date: "2026-12-27", time: "11:00", durationMinutes: "30" } } });
    await mutate("update_appointments", { id: x.appointment_id, status: "concluido" });
  };
  await done([{ description: "Lavagem completa", quantity: 2, unitPriceCents: 7000, serviceId: lav }, { description: "Sofá 3 lugares", quantity: 1, unitPriceCents: 15000, serviceId: sofa }]);
  card = await tracking("card", { clientId });
  assert.deepEqual([card.count, card.earned, card.available, card.progress], [3, 1, 1, 0]);
  assert.equal(card.reward.name, "Lavagem completa");
  assert.equal(card.next_key, `cartao:${clientId}:1`);
  // Usar o prêmio num orçamento
  const qr = (await ops("quote_save", { data: { clientId, calculation: calc([{ description: "Lavagem completa", quantity: 1, unitPriceCents: 0, serviceId: lav, cardReward: card.next_key }]) } })).id;
  await db.exec("reset role");
  assert.equal((await db.query("select calculation->'items'->0->>'cardReward' k from quotes where id=$1", [qr])).rows[0].k, card.next_key);
  await as("authenticated", admin);
  card = await tracking("card", { clientId });
  assert.deepEqual([card.used, card.available], [1, 0]);
  await mutate("update_quotes", { id: qr, status: "recusado" });
  assert.equal((await tracking("card", { clientId })).available, 1, "orçamento recusado devolve o prêmio");
  // Sem lista de serviços: cada atendimento concluído conta 1.
  await tracking("card_save", { enabled: true, goal: "2", rewardServiceId: String(lav), serviceIds: [] });
  assert.equal((await tracking("card", { clientId })).count, 2);
});
