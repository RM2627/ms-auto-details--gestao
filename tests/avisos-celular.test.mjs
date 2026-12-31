import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "./harness.mjs";

test("banco: avisos do celular — chave própria, só leitura e desligável", async () => {
  const { db, as, admin, other, call } = await createDatabase();
  const device = (action, data = {}) => call("ms_notify_device", [action, JSON.stringify(data)], ["text", "jsonb"]);
  const feed = (token, since = null) => call("ms_notify_feed", [token, since], ["text", "timestamptz"]);

  // só o administrador liga um celular
  await as("anon"); await assert.rejects(device("create"), /permission denied/);
  await as("authenticated", other); await assert.rejects(device("create"), /administrador/);
  await as("authenticated", admin);
  const { id, token } = await device("create", { label: "S23 do Matheus" });
  assert.match(token, /^[0-9a-f]{64}$/);
  const list = await device("list");
  assert.equal(list.length, 1); assert.equal(list[0].label, "S23 do Matheus");
  assert.equal(JSON.stringify(list).includes(token), false, "a chave nunca volta na lista");

  // dados de exemplo
  await db.exec("reset role");
  const today = (await db.query("select (now() at time zone 'America/Recife')::date d")).rows[0].d.toISOString().slice(0, 10);
  const wd = (await db.query("select extract(dow from (now() at time zone 'America/Recife')::date)::int w")).rows[0].w;
  await db.exec(`
    insert into clients(name,phone) values('Wagner','87999990000'),('Moacir','');
    insert into quotes(date,client,service,amount_cents,public_token) values('${today}','Wagner','Lavagem completa',7500,gen_random_uuid());
    insert into appointments(date,time,client,service,amount_cents) values('${today}','09:00','Wagner','Lavagem completa',7500);
    insert into expenses(date,description,category,amount_cents,status) values('${today}','Luz','Contas',12000,'pendente'),('${today}'::date+20,'Aluguel','Contas',50000,'pendente');
    insert into incomes(date,client,service,amount_cents,status) values('${today}'::date-10,'Moacir','Lavagem',5000,'pendente');
    insert into products(name,unit,stock_milli,minimum_milli) values('Shampoo','ml',500000,1000000),('Cera','g',900000,100000);
    insert into quotes(date,client,service,amount_cents) values('${today}'::date-4,'Moacir','Polimento',30000);
    insert into program_members(client_id,plan,weekday,time,payment) values(2,'semanal',${wd},'08:00','mensal');
  `);
  const token2 = (await db.query("select public_token t from quotes limit 1")).rows[0].t;

  // o cliente aprova pelo link
  await as("anon");
  await call("ms_respond_quote", [token2, "aprovado"], ["uuid", "text"]);

  // o celular lê o resumo só com a chave (sem login)
  const f = await feed(token);
  assert.equal(f.quote_responses.length, 1); assert.equal(f.quote_responses[0].decision, "aprovado"); assert.equal(f.quote_responses[0].client, "Wagner");
  assert.equal(f.appointments.length, 1); assert.equal(f.appointments[0].time, "09:00");
  assert.deepEqual(f.bills.map((b) => b.description), ["Luz"]);
  assert.equal(f.overdue.count, 1); assert.equal(f.overdue.total_cents, 5000);
  assert.equal(f.appointments[0].confirmed, false); assert.equal(f.appointments[0].arrived, false);
  assert.deepEqual(f.quotes_waiting.map((q) => q.client), ["Moacir"]);
  assert.deepEqual(f.cars_ready, []);
  assert.deepEqual(f.low_stock, ["Shampoo"]);
  assert.equal(f.program.length, 1); assert.equal(f.program[0].wash_today, true); assert.equal(f.program[0].charge_missing, true);

  // "desde" filtra o que já foi avisado
  const later = await feed(token, new Date(Date.now() + 60_000).toISOString());
  assert.equal(later.quote_responses.length, 0);

  // chave errada ou desligada não lê nada
  await assert.rejects(feed("x"), /inválida/);
  await assert.rejects(feed("0".repeat(64)), /desligado/);
  await as("authenticated", admin); await device("revoke", { id });
  await as("anon"); await assert.rejects(feed(token), /desligado/);

  // ninguém lê a tabela direto
  await as("authenticated", admin); await assert.rejects(db.query("select * from notify_devices"), /permission denied/);
});
