import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createDatabase } from "./harness.mjs";

const dados = readFileSync(new URL("../supabase/assistente-dados.sql", import.meta.url), "utf8");

test("assistente de orçamento: dados iniciais e ajustes", async () => {
  const { db, admin, other, as, call } = await createDatabase();
  const assistant = (action, data = {}) => call("ms_assistant", [action, JSON.stringify(data)], ["text", "jsonb"]);
  await db.exec("reset role");
  const names = ["Lavagem externa", "Lavagem completa", "Lavagem detalhada", "Higienização interna completa", "Higienização de bancos automotivos", "Proteção e acabamento", "Revitalização de plásticos externos", "Limpeza técnica do motor"];
  for (const n of names) await db.query("insert into services(name,category,price_cents,description) values($1,'Lavagem e estética automotiva',5000,'Descrição antiga.')", [n]);
  await db.exec(dados);
  await db.exec(dados); // de novo: não duplica nada
  const count = async (sql) => Number((await db.query(sql)).rows[0].n);
  assert.equal(await count("select count(*) n from services where name in ('Cera de manutenção','Remoção de pelos de animal','Limpeza do teto','Oxi-sanitização (ozônio)','Remoção de piche, cola e adesivo')"), 5);
  assert.equal(await count("select price_cents n from services where name='Limpeza do teto'"), 10000);
  assert.match((await db.query("select description d from services where name='Lavagem detalhada'")).rows[0].d, /cera de manutenção/);
  assert.equal(await count("select count(*) n from quote_requests"), 15);
  assert.equal(await count("select count(*) n from quote_upgrades"), 6);
  const id = async (n) => Number((await db.query("select id from services where name=$1", [n])).rows[0].id);
  const higi = await id("Higienização interna completa"), completa = await id("Lavagem completa"), bancosId = await id("Higienização de bancos automotivos"), externa = await id("Lavagem externa");

  await as("anon"); await assert.rejects(assistant("config"), /permission denied/);
  await as("authenticated", other); await assert.rejects(assistant("config"), /administrador/);
  await as("authenticated", admin);
  const cfg = await assistant("config");
  const bancos = cfg.requests.find((r) => r.label === "Lavar os bancos");
  assert.equal(bancos.addon_service_id, bancosId);
  assert.deepEqual(bancos.included_in, [higi]);
  const troca = cfg.upgrades.find((u) => u.name.includes("lavagem externa"));
  assert.deepEqual(troca.replaces.sort(), [externa, completa].sort());

  const novo = await assistant("request_save", { label: "Banco de criança", hint: "Cadeirinha", addonServiceId: null, includedIn: [higi, higi] });
  assert.deepEqual((await assistant("config")).requests.find((r) => r.id === novo.id).included_in, [higi]);
  await assert.rejects(assistant("request_save", { label: "X", includedIn: [999999] }), /não encontrado/);
  await assert.rejects(assistant("upgrade_save", { name: "Y", serviceIds: [], replaces: [completa] }), /1 a 5/);
  await assistant("request_delete", { id: novo.id });
  assert.equal((await assistant("config")).requests.length, 15);
});
