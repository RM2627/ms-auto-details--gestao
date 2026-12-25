import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createDatabase } from "./harness.mjs";

const dados = readFileSync(new URL("../supabase/combos-dados.sql", import.meta.url), "utf8");

test("combinações sugeridas: dados iniciais, desconto e permissões", async () => {
  const { db, admin, other, as, call } = await createDatabase();
  const combos = (action, data = {}) => call("ms_combos", [action, JSON.stringify(data)], ["text", "jsonb"]);
  await db.exec("reset role");
  for (const [n, active] of [["Lavagem completa", true], ["Cera de manutenção", true], ["Sofá 3 lugares", true], ["Higienização de almofadas", true], ["Higienização de bancos automotivos", true], ["Oxi-sanitização (ozônio)", false]]) {
    await db.query("insert into services(name,category,price_cents,active) select $1,'X',5000,$2 where not exists(select 1 from services where name=$1)", [n, active]);
  }
  await db.exec(dados); await db.exec(dados);
  const rows = (await db.query("select s.name from quote_combos c join services s on s.id=c.suggest_service_id order by c.sort")).rows.map((r) => r.name);
  assert.ok(rows.includes("Cera de manutenção") && rows.includes("Higienização de almofadas"));
  assert.ok(!rows.includes("Oxi-sanitização (ozônio)"), "não sugere serviço desativado");
  assert.equal(new Set(rows).size, rows.length, "rodar de novo não duplica");
  const id = async (n) => Number((await db.query("select id from services where name=$1", [n])).rows[0].id);
  const completa = await id("Lavagem completa"), cera = await id("Cera de manutenção");

  await as("anon"); await assert.rejects(combos("config"), /permission denied/);
  await as("authenticated", other); await assert.rejects(combos("config"), /administrador/);
  await as("authenticated", admin);
  assert.equal((await combos("config")).discount_percent, 0);
  await combos("discount_save", { percent: "10" });
  assert.equal((await combos("config")).discount_percent, 10);
  await assert.rejects(combos("discount_save", { percent: "80" }), /0 a 50/);
  await assert.rejects(combos("combo_save", { triggerIds: [completa], suggestServiceId: completa }), /próprio gatilho/);
  const novo = await combos("combo_save", { triggerIds: [completa], suggestServiceId: cera, reason: "Teste" });
  await combos("combo_delete", { id: novo.id });
  assert.equal((await combos("config")).combos.length, rows.length);
});
