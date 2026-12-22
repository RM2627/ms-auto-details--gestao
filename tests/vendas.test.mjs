import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createDatabase } from "./harness.mjs";

const calc = (items, extra = {}) => ({ items, travelCents: 0, extraCents: 0, discount: { type: "fixed", value: 0 }, ...extra });

test("Porte, pacotes e lembrete de retorno: banco e acesso", async () => {
  const { db, admin, other, as, call, ops, mutate } = await createDatabase();
  const sales = (action, data = {}) => call("ms_sales", [action, JSON.stringify(data)], ["text", "jsonb"]);

  // A segunda aplicação do arquivo não pode falhar nem desfazer ajustes.
  await db.exec("reset role");
  const ids = {};
  for (const [name, category, price] of [["Lavagem completa", "Lavagem e estética automotiva", 7000], ["Higienização de bancos automotivos", "Lavagem e estética automotiva", 12000], ["Sofá 3 lugares", "Higienização de sofás", 11000], ["Hidratação de bancos de couro", "Lavagem e estética automotiva", 15000]]) {
    ids[name] = (await db.query("insert into services(name,category,price_cents) values($1,$2,$3) returning id", [name, category, price])).rows[0].id;
  }
  await db.query("update service_categories set segment='estofados' where name='Higienização de sofás'");
  await db.query("delete from sales_settings");
  await db.exec(readFileSync(new URL("../supabase/vendas.sql", import.meta.url), "utf8"));
  const days = Object.fromEntries((await db.query("select name,return_days from services")).rows.map((r) => [r.name, r.return_days]));
  assert.equal(days["Lavagem completa"], 30);
  assert.equal(days["Higienização de bancos automotivos"], 180);
  assert.equal(days["Sofá 3 lugares"], 180);
  assert.equal(days["Hidratação de bancos de couro"], 120);
  await db.query("update services set return_days=45 where name='Lavagem completa'");
  await db.exec(readFileSync(new URL("../supabase/vendas.sql", import.meta.url), "utf8"));
  assert.equal((await db.query("select return_days from services where name='Lavagem completa'")).rows[0].return_days, 45, "reaplicar não sobrescreve");

  await as("anon");
  await assert.rejects(sales("pricing"), /permission denied/);
  await as("authenticated", other);
  await assert.rejects(sales("pricing"), /administrador/);
  await as("authenticated", admin);

  // Porte: acréscimo padrão de 20% / 30%, arredondado para cima em 0 ou 5; preço próprio vale mais.
  const pricing = await sales("pricing");
  assert.equal(Number(pricing.settings.suv_percent), 20);
  assert.equal(pricing.segments["Higienização de sofás"], "estofados");
  await sales("service_extras", { id: ids["Higienização de bancos automotivos"], priceSuvCents: "14000", pricePickupCents: "", returnDays: "180" });
  await assert.rejects(sales("service_extras", { id: ids["Lavagem completa"], returnDays: "3" }), /7 e 730/);
  await db.exec("reset role");
  assert.deepEqual((await db.query("select ms_size_price(7000,null,20) a, ms_size_price(7000,null,30) b, ms_size_price(12100,null,20) c, ms_size_price(7000,8000,20) d")).rows[0], { a: 8500, b: 9500, c: 15000, d: 8000 });
  await as("authenticated", admin);

  // Pacotes
  await assert.rejects(sales("package_save", { name: "Só um", priceCents: "1000", items: [{ serviceId: ids["Lavagem completa"], quantity: 1 }] }), /2 a 20/);
  const pkg = await sales("package_save", { name: "Completa + Bancos", description: "Carro limpo por dentro e por fora.", priceCents: "17000", items: [{ serviceId: ids["Lavagem completa"], quantity: 1 }, { serviceId: ids["Higienização de bancos automotivos"], quantity: 1 }] });
  assert.equal(pkg.separate_cents, 19000);
  assert.equal(pkg.automotive, true);
  assert.equal(pkg.price_suv_cents, 20500);
  assert.equal(pkg.items[1].name, "Higienização de bancos automotivos");
  const sofa = await sales("package_save", { name: "Sala", priceCents: "20000", items: [{ serviceId: ids["Sofá 3 lugares"], quantity: 2 }, { serviceId: ids["Sofá 3 lugares"], quantity: 1 }] });
  assert.equal(sofa.automotive, false);
  assert.equal(sofa.price_suv_cents, null);

  // Catálogo (impresso e público) recebe os pacotes e os preços por porte.
  const cat = await call("ms_catalog", ["catalog", JSON.stringify({ prices: true })], ["text", "jsonb"]);
  assert.equal(cat.packages.length, 2);
  const auto = cat.categories.find((c) => c.segment === "automotiva").services.find((s) => s.name === "Higienização de bancos automotivos");
  assert.equal(auto.price_suv_cents, 14000);
  assert.equal(auto.price_pickup_cents, 16000);
  const sofas = cat.categories.find((c) => c.segment === "estofados").services[0];
  assert.equal(sofas.price_suv_cents, undefined, "estofados não têm porte");
  const onlyAuto = await call("ms_catalog", ["catalog", JSON.stringify({ prices: true, segment: "automotiva" })], ["text", "jsonb"]);
  assert.deepEqual(onlyAuto.packages.map((p) => p.name), ["Completa + Bancos"]);
  const noPrices = await call("ms_catalog", ["catalog", JSON.stringify({ prices: false })], ["text", "jsonb"]);
  assert.equal(noPrices.packages[0].price_cents, null);

  // O orçamento guarda o porte e o pacote de cada item.
  const clientId = (await ops("client_save", { data: { name: "Maria Retorno", phone: "(87) 99999-0000" } })).id;
  const q = (await ops("quote_save", { data: { clientId, calculation: calc([{ description: "Completa + Bancos", quantity: 1, unitPriceCents: 20500, packageId: pkg.id }, { description: "Hidratação de bancos de couro", quantity: 1, unitPriceCents: 18000, serviceId: ids["Hidratação de bancos de couro"] }], { vehicleSize: "suv" }) } })).id;
  await db.exec("reset role");
  const saved = (await db.query("select calculation from quotes where id=$1", [q])).rows[0].calculation;
  assert.equal(saved.vehicleSize, "suv");
  assert.equal(saved.items[0].packageId, pkg.id);
  await as("authenticated", admin);

  // Lembrete: serviço concluído há tempo suficiente aparece; o do pacote vira os serviços dele.
  const { appointment_id: aid } = await ops("quote_approve", { id: q, data: { schedule: { date: "2026-01-10", time: "09:00", durationMinutes: "120" } } });
  await mutate("update_appointments", { id: aid, status: "concluido" });
  await db.exec("reset role");
  await db.query("update appointments set completed_date='2026-01-10' where id=$1", [aid]);
  await as("authenticated", admin);
  let due = (await sales("returns")).items;
  assert.deepEqual(due.map((r) => r.service_name).sort(), ["Hidratação de bancos de couro", "Higienização de bancos automotivos", "Lavagem completa"]);
  assert.equal(due[0].client_name, "Maria Retorno");
  assert.match((await sales("returns")).message, /\{nome\}/);

  const lav = due.find((r) => r.service_name === "Lavagem completa");
  await sales("return_mark", { clientId, status: "chamado", items: [{ serviceId: lav.service_id, lastDate: lav.last_date }] });
  due = (await sales("returns")).items;
  assert.equal(due.some((r) => r.service_name === "Lavagem completa"), false);
  await sales("return_mark", { clientId, status: "desfazer", items: [{ serviceId: lav.service_id, lastDate: lav.last_date }] });
  assert.equal((await sales("returns")).items.length, 3);
  await sales("return_mark", { clientId, status: "adiado", days: 7, items: due.map((r) => ({ serviceId: r.service_id, lastDate: r.last_date })) });
  assert.equal((await sales("returns")).items.length, 1, "adiados somem até a nova data");
  await assert.rejects(sales("return_mark", { clientId, status: "qualquer", items: [] }), /inválido/);

  // Um novo agendamento depois do último serviço tira o cliente da lista.
  await mutate("create_appointments", { data: { clientId, date: "2099-01-01", time: "10:00", service: "Lavagem", amountCents: 7000 } });
  assert.equal((await sales("returns")).items.length, 0);

  // Configurações
  await assert.rejects(sales("settings_save", { suvPercent: "abc", pickupPercent: "30", returnLeadDays: "3", returnMessage: "Oi" }), /acréscimos/);
  const st = await sales("settings_save", { suvPercent: "25", pickupPercent: "40,5", returnLeadDays: "5", returnMessage: "Oi {nome}" });
  assert.equal(Number(st.pickup_percent), 40.5);

  await sales("package_delete", { id: sofa.id });
  assert.equal((await sales("pricing")).packages.length, 1);
  await as("anon");
  await assert.rejects(db.query("select * from service_packages"), /permission denied/);
});
