import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "./harness.mjs";

const calc = (items, extra = {}) => ({ items, travelCents: 0, extraCents: 0, discount: { type: "fixed", value: 0 }, ...extra });

test("Confirmação, clube mensal e indicação: banco e acesso", async () => {
  const { db, admin, other, as, call, ops, mutate } = await createDatabase();
  const loyalty = (action, data = {}) => call("ms_loyalty", [action, JSON.stringify(data)], ["text", "jsonb"]);
  const today = (await db.query("select to_char((now() at time zone 'America/Recife')::date,'YYYY-MM-DD') d")).rows[0].d;
  const tomorrow = (await db.query("select to_char((now() at time zone 'America/Recife')::date+1,'YYYY-MM-DD') d")).rows[0].d;
  const lav = (await db.query("insert into services(name,category,price_cents) values('Lavagem completa','Lavagem e estética automotiva',7000) returning id")).rows[0].id;

  await as("anon");
  await assert.rejects(loyalty("plans"), /permission denied/);
  await as("authenticated", other);
  await assert.rejects(loyalty("plans"), /administrador/);
  await as("authenticated", admin);

  // ---------- confirmação ----------
  const maria = (await ops("client_save", { data: { name: "Maria Souza", phone: "(87) 99999-1111" } })).id;
  const q1 = (await ops("quote_save", { data: { clientId: maria, calculation: calc([{ description: "Lavagem completa", quantity: 1, unitPriceCents: 7000, serviceId: lav }]) } })).id;
  const { appointment_id: a1 } = await ops("quote_approve", { id: q1, data: { schedule: { date: tomorrow, time: "09:00", durationMinutes: "60" } } });
  let conf = await loyalty("confirmations");
  assert.match(conf.message, /\{quando\}/);
  assert.deepEqual(conf.items.map((x) => [x.client, x.time, x.phone]), [["Maria Souza", "09:00", "(87) 99999-1111"]]);
  await loyalty("confirm_request", { id: a1 });
  assert.ok((await loyalty("confirmations")).items[0].requested_at, "mostra que a mensagem foi enviada");
  await ops("appointment_confirm", { id: a1 });
  assert.equal((await loyalty("confirmations")).items.length, 0, "confirmado sai da lista");

  // ---------- clube ----------
  await assert.rejects(loyalty("plan_save", { name: "Vazio", priceCents: "1000", items: [] }), /1 a 20/);
  const plan = await loyalty("plan_save", { name: "Clube Lavagem", priceCents: "20000", items: [{ serviceId: lav, quantity: 4 }] });
  assert.equal(plan.separate_cents, 28000);
  const member = await loyalty("member_join", { clientId: maria, planId: plan.id });
  assert.equal(member.items[0].used, 0);
  await assert.rejects(loyalty("member_join", { clientId: maria, planId: plan.id }), /já está no clube/);
  // Uso: dois itens do clube neste mês (um no orçamento já agendado, outro novo).
  const q2 = (await ops("quote_save", { data: { clientId: maria, calculation: calc([{ description: "Lavagem completa", quantity: 2, unitPriceCents: 0, serviceId: lav, clubMemberId: member.id }]) } })).id;
  await db.exec("reset role");
  assert.equal((await db.query("select calculation->'items'->0->>'clubMemberId' m from quotes where id=$1", [q2])).rows[0].m, String(member.id), "orçamento guarda o uso do clube");
  await as("authenticated", admin);
  let info = await loyalty("client", { clientId: maria });
  assert.equal(info.member.items[0].used, 2);
  await mutate("update_quotes", { id: q2, status: "recusado" });
  info = await loyalty("client", { clientId: maria });
  assert.equal(info.member.items[0].used, 0, "recusado não conta");
  // Mensalidade
  const charge = await loyalty("member_charge", { id: member.id });
  assert.equal(charge.amount_cents, 20000);
  await assert.rejects(loyalty("member_charge", { id: member.id }), /já foi lançada/);
  await db.exec("reset role");
  const inc = (await db.query("select status,amount_cents,client_id,service from incomes where id=$1", [charge.income_id])).rows[0];
  assert.deepEqual([inc.status, inc.amount_cents, inc.client_id], ["pendente", 20000, maria]);
  assert.match(inc.service, /^Clube: Clube Lavagem/);
  await as("authenticated", admin);
  assert.equal((await loyalty("plans")).members[0].charge.status, "pendente");
  await assert.rejects(loyalty("plan_delete", { id: plan.id }), /Desative/);
  await loyalty("member_change", { id: member.id, status: "cancelado" });
  assert.equal((await loyalty("client", { clientId: maria })).member, null);

  // ---------- indicação ----------
  const joao = (await ops("client_save", { data: { name: "João Indicado" } })).id;
  await assert.rejects(loyalty("client_referral", { clientId: joao, referredBy: joao }), /a si mesmo/);
  await loyalty("client_referral", { clientId: joao, referredBy: maria });
  let rj = (await loyalty("client", { clientId: joao })).rewards;
  assert.deepEqual(rj.map((r) => [r.key, Number(r.percent)]), [[`indicado:${joao}`, 10]]);
  assert.equal((await loyalty("client", { clientId: maria })).rewards.length, 0, "quem indicou só ganha depois do primeiro serviço do indicado");
  // João usa o desconto no primeiro orçamento e conclui o serviço.
  const q3 = (await ops("quote_save", { data: { clientId: joao, calculation: calc([{ description: "Lavagem completa", quantity: 1, unitPriceCents: 7000 }], { discount: { type: "percent", value: 1000 }, referralKey: `indicado:${joao}` }) } })).id;
  assert.equal((await loyalty("client", { clientId: joao })).rewards.length, 0, "desconto usado some");
  const { appointment_id: a3 } = await ops("quote_approve", { id: q3, data: { schedule: { date: today, time: "23:50", durationMinutes: "15" } } });
  await mutate("update_appointments", { id: a3, status: "concluido" });
  const rm = (await loyalty("client", { clientId: maria })).rewards;
  assert.deepEqual(rm.map((r) => r.key), [`indicou:${joao}`]);
  assert.equal((await loyalty("client", { clientId: maria })).referrals[0].done, true);

  // Configurações
  await assert.rejects(loyalty("settings_save", { confirmMessage: "Oi", referralNewPercent: "x", referralReferrerPercent: "5" }), /descontos/);
  await loyalty("settings_save", { confirmMessage: "Oi {nome}", referralNewPercent: "15", referralReferrerPercent: "5,5" });
  assert.equal(Number((await loyalty("settings")).referral_referrer_percent), 5.5);
  await as("anon");
  await assert.rejects(db.query("select * from club_members"), /permission denied/);
});
