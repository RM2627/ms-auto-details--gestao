import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "./harness.mjs";

const calc = (items) => ({ items, travelCents: 0, extraCents: 0, discount: { type: "fixed", value: 0 } });

test("Pix: configuração só para administrador e Pix no link do orçamento aprovado", async () => {
  const { db, admin, other, as, call, ops } = await createDatabase();
  const pix = (action, data = {}) => call("ms_pix", [action, JSON.stringify(data)], ["text", "jsonb"]);
  const read = (action, data) => call("ms_read", [action, JSON.stringify(data)], ["text", "jsonb"]);

  await as("anon");
  await assert.rejects(pix("get"), /permission denied/);
  await assert.rejects(db.query("select * from pix_settings"), /permission denied/);
  await as("authenticated", other);
  await assert.rejects(pix("get"), /administrador/);

  await as("authenticated", admin);
  assert.equal((await pix("get")).show_on_link, false);
  await assert.rejects(pix("save", { keyType: "telefone", pixKey: "", receiverName: "MS", city: "Recife", showOnLink: true }), /Preencha chave/);
  await pix("save", { keyType: "telefone", pixKey: "+5587999998888", receiverName: "MS AUTO DETAILS", city: "Recife", showOnLink: false });

  const clientId = (await ops("client_save", { data: { name: "Cliente Pix" } })).id;
  const id = (await ops("quote_save", { data: { clientId, calculation: calc([{ description: "Lavagem", quantity: 1, unitPriceCents: 12000 }]) } })).id;
  const token = (await read("quote", { id })).quote.public_token;
  const pub = async () => { await as("anon"); const r = await call("ms_public_quote", [token], ["uuid"]); await as("authenticated", admin); return r; };

  assert.equal((await pub()).pix, null, "pendente: sem Pix");
  await ops("quote_approve", { id, data: {} });
  assert.equal((await pub()).pix, null, "Pix desligado no link");
  await pix("save", { keyType: "telefone", pixKey: "+5587999998888", receiverName: "MS AUTO DETAILS", city: "Recife", showOnLink: true });
  const p = (await pub()).pix;
  assert.deepEqual([p.key, p.name, p.city, p.amount_cents], ["+5587999998888", "MS AUTO DETAILS", "Recife", 12000]);

  await db.exec("reset role");
  const income = (await db.query("select id from incomes where quote_id=$1", [id])).rows[0].id;
  await as("authenticated", admin);
  await call("ms_mutate", ["update_incomes", JSON.stringify({ id: income, status: "recebido", data: { date: "2026-12-21", paymentMethod: "pix" } })], ["text", "jsonb"]);
  assert.equal((await pub()).pix, null, "depois de recebido, o link não mostra mais o Pix");
});

test("Pix no link do orçamento desde o envio, com o valor total; some se recusado ou vencido", async () => {
  const { db, admin, as, call, ops } = await createDatabase();
  const pix = (action, data = {}) => call("ms_pix", [action, JSON.stringify(data)], ["text", "jsonb"]);
  const read = (action, data) => call("ms_read", [action, JSON.stringify(data)], ["text", "jsonb"]);
  await as("authenticated", admin);
  await pix("save", { keyType: "telefone", pixKey: "+5587999998888", receiverName: "MS AUTO DETAILS", city: "Lagoa Grande", showOnLink: true });
  const clientId = (await ops("client_save", { data: { name: "Cliente Pix" } })).id;
  const make = async (price) => { const id = (await ops("quote_save", { data: { clientId, calculation: calc([{ description: "Lavagem", quantity: 2, unitPriceCents: price }]) } })).id; return { id, token: (await read("quote", { id })).quote.public_token }; };
  const pub = async (token) => { await as("anon"); const r = await call("ms_public_quote", [token], ["uuid"]); await as("authenticated", admin); return r; };

  const a = await make(6000);
  assert.equal((await pub(a.token)).pix.amount_cents, 12000, "pendente já mostra o Pix com o total");
  await call("ms_mutate", ["update_quotes", JSON.stringify({ id: a.id, status: "recusado" })], ["text", "jsonb"]);
  assert.equal((await pub(a.token)).pix, null, "recusado: sem Pix");

  const b = await make(5000);
  await db.exec("reset role");
  await db.query("update quotes set valid_until=current_date-1 where id=$1", [b.id]);
  await as("authenticated", admin);
  assert.equal((await pub(b.token)).pix, null, "vencido: sem Pix");
});
