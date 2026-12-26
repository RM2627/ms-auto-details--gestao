import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "./harness.mjs";

const calc = (items) => ({ items, travelCents: 0, extraCents: 0, discount: { type: "fixed", value: 0 } });

test("programa Carro Protegido: configuração, participantes, visitas e selo no link", async () => {
  const { db, admin, other, as, call, ops } = await createDatabase();
  const program = (action, data = {}) => call("ms_program", [action, JSON.stringify(data)], ["text", "jsonb"]);
  const svc = async (name, price) => Number((await db.query("insert into services(name,category,price_cents) values($1,'Lavagem e estética automotiva',$2) returning id", [name, price])).rows[0].id);
  const entry = await svc("Detalhada com Proteção", 25000), maint = await svc("Lavagem de manutenção (Carro Protegido)", 6500), renew = await svc("Renovação da Detalhada com Proteção", 20000);

  await as("anon"); await assert.rejects(program("config"), /permission denied/);
  await as("authenticated", other); await assert.rejects(program("members"), /administrador/);
  await as("authenticated", admin);

  const cfg = await program("config");
  assert.equal(cfg.settings.price_semanal, 5500, "a cada lavagem");
  assert.equal(cfg.settings.prepaid_semanal, 5000, "com o mês pago");
  assert.equal(cfg.settings.entry_service_id, null);
  const base = { entryServiceId: String(entry), maintenanceServiceId: String(maint), renewalServiceId: String(renew), priceSemanal: "5500", priceQuinzenal: "6500", priceMensal: "6500", prepaidSemanal: "5000", prepaidQuinzenal: "6000", prepaidMensal: "6500", renewalCents: "20000", renewalMonths: "6", renewalGraceDays: "30", validSemanal: "14", validQuinzenal: "21", validMensal: "45", maxGapDays: "30" };
  await assert.rejects(program("settings_save", { ...base, renewalServiceId: String(maint) }), /diferente/);
  await assert.rejects(program("settings_save", { ...base, entryServiceId: "999999" }), /três serviços/);
  await program("settings_save", base);
  assert.equal((await program("config")).settings.entry_service_id, entry);

  const clientId = (await ops("client_save", { data: { name: "Ana Exemplo", phone: "(87) 90000-0001" } })).id;
  const otherClient = (await ops("client_save", { data: { name: "Beto Teste", phone: "(87) 90000-0002" } })).id;
  await db.exec("reset role");
  const carId = Number((await db.query("insert into vehicles(client_id,brand,model,plate) values($1,'Chevrolet','Onix','ABC1D23') returning id", [clientId])).rows[0].id);
  const otherCar = Number((await db.query("insert into vehicles(client_id,brand,model,plate) values($1,'Fiat','Uno','XYZ9A87') returning id", [otherClient])).rows[0].id);
  await as("authenticated", admin);

  await assert.rejects(program("member_save", { clientId, vehicleId: otherCar, plan: "semanal", weekday: "6", time: "08:00" }), /não é do cliente/);
  await assert.rejects(program("member_save", { clientId, vehicleId: carId, plan: "diario", weekday: "6", time: "08:00" }), /plano/);
  await assert.rejects(program("member_save", { clientId, vehicleId: carId, plan: "semanal", weekday: "6", time: "25:00" }), /horário/);
  const m = await program("member_save", { clientId, vehicleId: carId, plan: "semanal", weekday: "6", time: "08:00", notes: "Prefere cedo" });
  assert.equal(m.plan, "semanal");
  assert.equal(m.time, "08:00");
  assert.equal(m.vehicle.plate, "ABC1D23");
  assert.deepEqual(m.visits, []);
  await assert.rejects(program("member_save", { clientId, vehicleId: carId, plan: "mensal", weekday: "1", time: "09:00" }), /já está no programa/);

  // Detalhada com Proteção concluída, depois uma manutenção.
  const done = async (serviceId, description, price, date) => {
    const q = (await ops("quote_save", { data: { clientId, vehicleId: carId, calculation: calc([{ description, quantity: 1, unitPriceCents: price, serviceId }]) } })).id;
    const r = await ops("quote_approve", { id: q, data: { schedule: { date, time: "08:00", durationMinutes: "60" }, openWorkOrder: true } });
    for (const s of ["recebido", "em_execucao", "concluido"]) await ops("work_order_status", { id: r.appointment_id, data: { status: s } });
    await db.exec("reset role");
    await db.query("update appointments set date=$2::date, completed_date=$2::date, vehicle_id=$3 where id=$1", [r.appointment_id, date, carId]);
    await db.query("update work_orders set started_at=now()-interval '45 minutes', finished_at=now() where appointment_id=$1", [r.appointment_id]);
    await as("authenticated", admin);
    return r.appointment_id;
  };
  const today = (await db.query("select current_date::text d")).rows[0].d;
  const daysAgo = (n) => (new Date(Date.parse(today) - n * 86400000)).toISOString().slice(0, 10);
  await done(entry, "Detalhada com Proteção", 25000, daysAgo(10));
  const last = await done(maint, "Lavagem de manutenção (Carro Protegido)", 5000, daysAgo(3));

  const members = await program("members");
  assert.equal(members.length, 1);
  assert.deepEqual(members[0].visits.map((v) => [v.date, v.kinds]), [[daysAgo(10), ["entrada"]], [daysAgo(3), ["manutencao"]]]);
  assert.equal(members[0].visits[1].real_minutes, 45);
  const client = await program("client", { clientId });
  assert.equal(client.members.length, 1);
  assert.equal(client.settings.price_semanal, 5500);
  assert.equal(client.members[0].payment, "avulso");
  assert.deepEqual(client.members[0].charges, []);

  // Mês pago adiantado: só para quem escolheu pagar o mês.
  await assert.rejects(program("charge", { id: m.id }), /cada lavagem/);
  await assert.rejects(program("member_save", { id: m.id, vehicleId: carId, plan: "semanal", payment: "anual", weekday: "6", time: "08:00" }), /forma de pagamento/);
  await program("member_save", { id: m.id, vehicleId: carId, plan: "semanal", payment: "mensal", weekday: "6", time: "08:00" });
  await assert.rejects(program("charge", { id: m.id, washes: "5" }), /quantidade/);
  await db.exec("reset role");
  const nextMonth = (await db.query("select to_char(current_date+interval '1 month','YYYY-MM') m")).rows[0].m;
  await as("authenticated", admin);
  const part = await program("charge", { id: m.id, month: nextMonth, washes: "2" });
  assert.equal(part.washes, 2, "primeiro mês só com as lavagens que faltam");
  assert.equal(part.amount_cents, 10000);
  const ch = await program("charge", { id: m.id });
  assert.equal(ch.amount_cents, 20000);
  assert.equal(ch.washes, 4);
  await assert.rejects(program("charge", { id: m.id }), /já foi lançado/);
  await assert.rejects(program("charge", { id: m.id, month: "2020-01" }), /fora do período/);
  await db.exec("reset role");
  const inc = (await db.query("select status, amount_cents, service, client_id from incomes where id=$1", [ch.income_id])).rows[0];
  assert.equal(inc.status, "pendente");
  assert.equal(inc.amount_cents, 20000);
  assert.match(inc.service, /Carro Protegido: plano semanal/);
  assert.equal(Number(inc.client_id), clientId);
  await as("authenticated", admin);
  let mine = (await program("client", { clientId })).members[0];
  assert.equal(mine.charges.length, 2);
  assert.equal(mine.charges.find((c) => c.washes === 4).status, "pendente");
  await assert.rejects(program("charge_paid", { id: m.id, method: "cheque" }), /forma de pagamento/);
  await program("charge_paid", { id: m.id, method: "pix" });
  mine = (await program("client", { clientId })).members[0];
  assert.equal(mine.charges.find((c) => c.washes === 4).status, "recebido");
  await assert.rejects(program("charge_paid", { id: m.id, method: "pix" }), /Não há cobrança/);
  await program("member_save", { id: m.id, vehicleId: carId, plan: "semanal", payment: "avulso", weekday: "6", time: "08:00" });
  assert.equal((await program("client", { clientId: otherClient })).members.length, 0);

  // Link de acompanhamento mostra o selo, sem dados pessoais.
  await db.exec("reset role");
  const token = (await db.query("select public_token from work_orders where appointment_id=$1", [last])).rows[0].public_token;
  await as("anon");
  const pub = await call("ms_public_program", [token], ["uuid"]);
  assert.equal(pub.plan, "semanal");
  assert.equal(pub.visits.length, 2);
  assert.equal(pub.settings.entry_service_id, undefined);
  assert.equal(pub.client, undefined);
  assert.equal(pub.charges.length, 2);
  assert.equal(pub.charges.find((c) => c.washes === 4).status, "recebido");
  assert.equal(pub.charges[0].income_id, undefined);
  assert.equal(await call("ms_public_program", ["00000000-0000-0000-0000-000000000000"], ["uuid"]), null);
  await as("authenticated", admin);

  // Mudar plano e encerrar.
  const changed = await program("member_save", { id: m.id, vehicleId: carId, plan: "quinzenal", weekday: "5", time: "16:30" });
  assert.equal(changed.plan, "quinzenal");
  await program("member_end", { id: m.id });
  assert.equal((await program("members")).length, 0);
  await assert.rejects(program("member_end", { id: m.id }), /não encontrado/);
  await as("anon");
  assert.equal(await call("ms_public_program", [token], ["uuid"]), null, "encerrado não aparece no link");
});
