import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "./harness.mjs";

const calc = (items) => ({ items, travelCents: 0, extraCents: 0, discount: { type: "fixed", value: 0 } });

test("Notas fiscais: fila, rascunhos, emissão guiada, cancelamento e dispensa", async (t) => {
  const { db, admin, other, as, call, ops } = await createDatabase();
  const inv = (action, data = {}) => call("ms_invoices", [action, JSON.stringify(data)], ["text", "jsonb"]);
  const mutate = (action, data) => call("ms_mutate", [action, JSON.stringify(data)], ["text", "jsonb"]);
  await db.exec("reset role");
  const svc = async (segment) => (await db.query("select s.id,s.name from services s join service_categories c on c.name=s.category where c.segment=$1 order by s.id limit 1", [segment])).rows[0];
  const auto = await svc("automotiva"), estof = await svc("estofados");
  assert.ok(auto && estof, "o catálogo inicial tem serviços das duas áreas");
  await db.exec("update invoice_settings set start_date='2026-01-01'");

  // Cria um orçamento aprovado e registra o recebimento integral, pelo fluxo normal do sistema.
  let slot = 0;
  async function received(clientId, items, date) {
    await as("authenticated", admin);
    const quote = (await ops("quote_save", { data: { clientId, calculation: calc(items) } })).id;
    slot += 1;
    await ops("quote_approve", { id: quote, data: { schedule: { date, time: `${String(6 + (slot % 12)).padStart(2, "0")}:00` } } });
    await db.exec("reset role");
    const income = (await db.query("select id from incomes where quote_id=$1", [quote])).rows[0].id;
    await as("authenticated", admin);
    await mutate("update_incomes", { id: income, status: "recebido", data: { date, paymentMethod: "pix" } });
    return income;
  }

  let ana, frota, i1, i2, i3, i4, i5;
  await t.test("acesso só para administrador", async () => {
    await as("anon");
    await assert.rejects(inv("state"), /permission denied/);
    for (const table of ["invoices", "invoice_items", "invoice_settings", "invoice_profiles", "client_invoice_prefs", "income_invoice_profile"]) await assert.rejects(db.query(`select * from ${table}`), /permission denied/);
    await as("authenticated", other);
    await assert.rejects(inv("state"), /administrador/);
  });

  await t.test("só ganhos recebidos entram na fila, com a área identificada pelo catálogo", async () => {
    await as("authenticated", admin);
    ana = (await ops("client_save", { data: { name: "Ana Fictícia", document: "000.000.000-00" } })).id;
    frota = (await ops("client_save", { data: { name: "Frota Fictícia LTDA", document: "00.000.000/0001-00" } })).id;
    i1 = await received(ana, [{ description: auto.name, quantity: 1, unitPriceCents: 35000, serviceId: auto.id }], "2026-11-03");
    i2 = await received(ana, [{ description: auto.name, quantity: 1, unitPriceCents: 20000, serviceId: auto.id }], "2026-11-03");
    i3 = await received(ana, [{ description: estof.name, quantity: 1, unitPriceCents: 15000, serviceId: estof.id }], "2026-11-03");
    i4 = await received(frota, [{ description: auto.name, quantity: 1, unitPriceCents: 10000, serviceId: auto.id }], "2026-11-05");
    i5 = await received(frota, [{ description: auto.name, quantity: 1, unitPriceCents: 12000, serviceId: auto.id }, { description: estof.name, quantity: 1, unitPriceCents: 5000, serviceId: estof.id }], "2026-11-20");
    // Um ganho só a receber não entra.
    const pendingQuote = (await ops("quote_save", { data: { clientId: ana, calculation: calc([{ description: auto.name, quantity: 1, unitPriceCents: 999, serviceId: auto.id }]) } })).id;
    await ops("quote_approve", { id: pendingQuote, data: { schedule: { date: "2026-11-25", time: "19:00" } } });
    const state = await inv("state");
    assert.equal(state.pending_count, 5);
    const seg = Object.fromEntries(state.pending.map((p) => [p.id, p.segment]));
    assert.deepEqual([seg[i1], seg[i2], seg[i3], seg[i4], seg[i5]], ["automotiva", "automotiva", "estofados", "automotiva", "misto"]);
  });

  await t.test("fechar o período: um rascunho por atendimento, separando as áreas; misto espera escolha", async () => {
    const r = await inv("close_period", { until: "2026-11-30" });
    assert.deepEqual([r.created, r.needs_profile], [4, 1]);
    const state = await inv("state");
    assert.equal(state.drafts.length, 4);
    assert.equal(state.pending_count, 1);
    const d = state.drafts.find((x) => x.items[0].income_id === i1);
    assert.equal(d.client_document, "000.000.000-00");
    assert.match(d.description, /Serviços de estética automotiva/);
    assert.match(d.description, /03\/11\/2026 – .* – R\$ 350,00/);
    // Um ganho não pode estar em dois rascunhos.
    await db.exec("reset role");
    await assert.rejects(db.query("insert into invoice_items(invoice_id,income_id,service_date,service,amount_cents) values($1,$2,'2026-11-03','x',1)", [d.id, i1]), /duplicate key/);
    await as("authenticated", admin);
    // Descartar devolve os ganhos à fila.
    for (const x of state.drafts) await inv("discard", { id: x.id });
    assert.equal((await inv("state")).pending_count, 5);
  });

  await t.test("agrupar por dia junta o mesmo cliente e a mesma área; cliente mensal fica para o mês fechado", async () => {
    await inv("settings_save", { regime: "a_definir", grouping: "dia", startDate: "2026-01-01", notes: "" });
    await inv("profile_save", { segment: "automotiva", taxCode: "14.01.01", description: "Serviços de estética automotiva" });
    await inv("client_billing", { id: frota, billing: "mensal" });
    await inv("income_profile", { id: i5, segment: "automotiva" });
    // Até 25/11 o mês de novembro não fechou: a frota (mensal) ainda não entra.
    let r = await inv("close_period", { until: "2026-11-25" });
    assert.equal(r.created, 2); // Ana: automotiva (2 serviços somados) + estofados
    let drafts = (await inv("state")).drafts;
    const anaAuto = drafts.find((x) => x.segment === "automotiva");
    assert.equal(anaAuto.total_cents, 55000);
    assert.equal(anaAuto.items.length, 2);
    assert.equal(anaAuto.tax_code, "14.01.01");
    assert.match(anaAuto.description, /Total: R\$ 550,00/);
    r = await inv("close_period", { until: "2026-11-30" });
    assert.equal(r.created, 1);
    drafts = (await inv("state")).drafts;
    const fr = drafts.find((x) => x.client_id === frota);
    assert.deepEqual([fr.total_cents, fr.items.length, fr.period_start, fr.period_end], [27000, 2, "2026-11-05", "2026-11-20"]);
  });

  let issued;
  await t.test("marcar como emitida, editar só rascunho, cancelar devolve à fila", async () => {
    const drafts = (await inv("state")).drafts;
    issued = drafts.find((x) => x.client_id === frota);
    await assert.rejects(inv("mark_issued", { id: issued.id, number: "", issuedOn: "2026-12-01" }), /número/);
    const done = await inv("mark_issued", { id: issued.id, number: "123", accessKey: "3550 3082 0000", issuedOn: "2026-12-01" });
    assert.deepEqual([done.status, done.number, done.access_key], ["emitida", "123", "355030820000"]);
    await assert.rejects(inv("draft_update", { id: issued.id, description: "x" }), /rascunho/);
    await assert.rejects(inv("discard", { id: issued.id }), /emitida não pode ser descartada/);
    const list = await inv("list", { month: "2026-12" });
    assert.equal(list.length, 1);
    await assert.rejects(inv("cancel", { id: issued.id, reason: "" }), /motivo/);
    await inv("cancel", { id: issued.id, reason: "Valor errado" });
    assert.equal((await inv("state")).pending.filter((p) => p.client_id === frota).length, 2);
  });

  await t.test("aviso quando o ganho muda depois do rascunho; apagar o ganho não é bloqueado", async () => {
    const draft = (await inv("state")).drafts.find((x) => x.items.some((i) => i.income_id === i3));
    await mutate("update_incomes", { id: i3, status: "pendente" });
    let again = (await inv("state")).drafts.find((x) => x.id === draft.id);
    assert.match(again.items[0].warning, /não está mais como recebido/);
    await db.exec("reset role");
    await db.query("delete from incomes where id=$1", [i3]);
    await as("authenticated", admin);
    again = (await inv("state")).drafts.find((x) => x.id === draft.id);
    assert.equal(again.items[0].income_id, null);
    assert.match(again.items[0].warning, /apagado/);
  });

  await t.test("dispensar com motivo tira da fila; descartar a dispensa devolve", async () => {
    const ids = (await inv("state")).pending.map((p) => p.id);
    await assert.rejects(inv("dismiss", { incomeIds: ids, reason: "" }), /motivo/);
    await inv("dismiss", { incomeIds: ids, reason: "Orientação do contador" });
    assert.equal((await inv("state")).pending_count, 0);
    const dismissed = await inv("list", { month: "2026-11", status: "dispensada" });
    assert.equal(dismissed.length, 1);
    await inv("discard", { id: dismissed[0].id });
    assert.equal((await inv("state")).pending_count, ids.length);
  });

  await t.test("ganhos antes da data de início não aparecem", async () => {
    await inv("settings_save", { regime: "mei", grouping: "atendimento", startDate: "2026-12-01", notes: "" });
    assert.equal((await inv("state")).pending_count, 0);
    assert.equal((await inv("summary")).draft_count >= 1, true);
  });

  await t.test("item sem vínculo ao catálogo é reconhecido pelo nome do serviço", async () => {
    const id = await received(ana, [{ description: estof.name, quantity: 1, unitPriceCents: 4000 }], "2026-12-02");
    await as("authenticated", admin);
    assert.equal((await inv("state")).pending.find((p) => p.id === id).segment, "estofados");
  });
});
