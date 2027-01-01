import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createDatabase } from "./harness.mjs";

const calc = (items, extra = {}) => ({ items, travelCents: 0, extraCents: 0, discount: { type: "fixed", value: 0 }, ...extra });

test("Evolução: veículos, fluxos de aprovação, agenda, OS, vistoria e financeiro", async (t) => {
  const { db, schema, admin, other, as, call, ops, read, dashboard } = await createDatabase();
  let clientId, vehicleId, quoteA, quoteB, appointmentB;

  await t.test("novas funções recusam visitante e usuário sem autorização", async () => {
    await as("anon");
    await assert.rejects(read("settings"), /permission denied/);
    await assert.rejects(ops("client_save", { data: { name: "X" } }), /permission denied/);
    for (const table of ["vehicles", "inspections", "inspection_marks", "ms_events", "company_settings"]) await assert.rejects(db.query(`select * from ${table}`), /permission denied/);
    await as("authenticated", other);
    await assert.rejects(read("clients"), /administrador/);
    await assert.rejects(ops("vehicle_save", { data: {} }), /administrador/);
  });

  await t.test("cliente com vários veículos, placa validada e sem duplicidade", async () => {
    await as("authenticated", admin);
    clientId = (await ops("client_save", { data: { name: "Cliente Fictício", phone: "(00) 90000-0000", email: "cliente@example.test" } })).id;
    vehicleId = (await ops("vehicle_save", { data: { clientId, brand: "Marca A", model: "Modelo X", year: "2020", plate: "abc-1d23", color: "Prata" } })).id;
    await ops("vehicle_save", { data: { clientId, brand: "Marca B", model: "Modelo Y", plate: "" } });
    await assert.rejects(ops("vehicle_save", { data: { clientId, model: "Outro", plate: "ABC1D23" } }), /Já existe/);
    await assert.rejects(ops("vehicle_save", { data: { clientId, model: "Outro", plate: "12345" } }), /Placa inválida/);
    await assert.rejects(ops("vehicle_save", { data: { clientId, model: "" } }), /modelo/);
    const clients = await read("clients");
    const row = clients.find((c) => c.id === clientId);
    assert.equal(row.vehicles.length, 2);
    assert.equal(row.vehicles.find((v) => v.id === vehicleId).plate, "ABC1D23");
  });

  await t.test("Fluxo A: orçamento pelo link registra decisão do cliente; agendamento é etapa própria", async () => {
    const other = await ops("client_save", { data: { name: "Outro" } });
    await assert.rejects(ops("quote_save", { data: { clientId: other.id, vehicleId, calculation: calc([{ description: "Lavagem", quantity: 1, unitPriceCents: 100 }]) } }), /não pertence/);
    quoteA = (await ops("quote_save", { data: { clientId, vehicleId, validUntil: "2099-01-01", notes: "INTERNO", terms: "Condição de teste", calculation: calc([{ description: "Polimento", quantity: 1, unitPriceCents: 50000, details: "Descrição ao cliente", serviceId: 3 }], { discount: { type: "fixed", value: 5000 } }) } })).id;
    let quote = (await read("quote", { id: quoteA })).quote;
    assert.equal(quote.amount_cents, 45000);
    assert.equal(quote.calculation.items[0].details, "Descrição ao cliente");
    assert.equal((await dashboard()).incomes.some((i) => i.quote_id === quoteA), false);
    await ops("quote_save", { id: quoteA, data: { clientId, vehicleId, validUntil: "2099-01-01", calculation: calc([{ description: "Polimento", quantity: 2, unitPriceCents: 50000 }]) } });
    const token = quote.public_token;
    await as("anon");
    const pub = await call("ms_public_quote", [token], ["uuid"]);
    assert.equal(pub.amount_cents, 100000);
    assert.equal(pub.vehicle.model, "Modelo X");
    assert.equal(pub.vehicle.plate, undefined, "placa não aparece no link");
    assert.equal(pub.notes, undefined);
    assert.equal(pub.phone, undefined);
    await call("ms_respond_quote", [token, "aprovado"], ["uuid", "text"]);
    await as("authenticated", admin);
    quote = (await read("quote", { id: quoteA })).quote;
    assert.equal(quote.decision_source, "cliente_link");
    assert.equal(quote.decided_by, null);
    assert.ok(quote.decided_at);
    assert.equal(quote.appointment, null, "aprovação não agenda automaticamente");
    assert.equal(quote.income.status, "pendente");
    await assert.rejects(ops("quote_save", { id: quoteA, data: { clientId, calculation: calc([{ description: "X", quantity: 1, unitPriceCents: 1 }]) } }), /pendentes/);
    const overview = await read("overview", { today: "2026-12-01" });
    assert.ok(overview.approved_unscheduled.some((q) => q.id === quoteA));
    const sched = await ops("quote_schedule", { id: quoteA, data: { date: "2026-12-10", time: "09:00", durationMinutes: 120 } });
    assert.ok(sched.appointment_id);
    assert.equal((await read("quote", { id: quoteA })).quote.income.appointment_id, sched.appointment_id);
  });

  await t.test("Fluxo B: aprovação interna com horário e OS, sem se passar pelo cliente", async () => {
    quoteB = (await ops("quote_save", { data: { clientId, vehicleId, calculation: calc([{ description: "Higienização interna", quantity: 1, unitPriceCents: 30000 }]) } })).id;
    await assert.rejects(ops("quote_schedule", { id: quoteB, data: { date: "2026-12-11", time: "09:00" } }), /aprovação/);
    await assert.rejects(ops("quote_approve", { id: quoteB, data: { schedule: { date: "2026-12-10", time: "10:00", durationMinutes: 60 } } }), /Conflito/);
    // A transação inteira volta: o orçamento continua pendente após o conflito.
    assert.equal((await read("quote", { id: quoteB })).quote.status, "pendente");
    const result = await ops("quote_approve", { id: quoteB, data: { note: "Confirmado por telefone", schedule: { date: "2026-12-11", time: "08:00", durationMinutes: 180 }, openWorkOrder: true, responsible: "Equipe" } });
    appointmentB = result.appointment_id;
    assert.ok(result.work_order_number);
    const { quote, events } = await read("quote", { id: quoteB });
    assert.equal(quote.decision_source, "interno");
    assert.equal(quote.decided_by, admin);
    assert.equal(quote.public_responded_at, null, "não registra resposta pelo link");
    assert.ok(events.some((e) => e.action === "aprovado_interno"));
    await assert.rejects(ops("quote_approve", { id: quoteB }), /já está aprovado/);
    const token = quote.public_token;
    await as("anon");
    await assert.rejects(call("ms_respond_quote", [token, "recusado"], ["uuid", "text"]), /já foi respondido/);
    await as("authenticated", admin);
  });

  await t.test("orçamento antigo enviado pelo link pode ser aprovado depois no painel", async () => {
    const id = (await ops("quote_save", { data: { clientId, calculation: calc([{ description: "Lavagem", quantity: 1, unitPriceCents: 8000 }]) } })).id;
    await ops("quote_approve", { id, data: { schedule: { date: "2026-12-12", time: "14:00" } } });
    const { quote } = await read("quote", { id });
    assert.equal(quote.status, "aprovado");
    assert.equal(quote.appointment.date, "2026-12-12");
    assert.equal((await dashboard()).quotes.filter((q) => q.id === id).length, 1);
  });

  await t.test("agenda: reagendar evita conflito, confirma e cancelar mantém orçamento aprovado", async () => {
    await assert.rejects(ops("appointment_reschedule", { id: appointmentB, data: { date: "2026-12-10", time: "10:30" } }), /Conflito/);
    await ops("appointment_reschedule", { id: appointmentB, data: { date: "2026-12-13", time: "08:00" } });
    await ops("appointment_confirm", { id: appointmentB });
    const cal = await read("calendar", { start: "2026-12-01", end: "2026-12-31" });
    const row = cal.find((a) => a.id === appointmentB);
    assert.equal(row.date, "2026-12-13");
    assert.ok(row.confirmed_at);
    assert.equal(row.quote_decision_source, "interno");
    assert.equal(row.vehicle_plate, "ABC1D23");
    await assert.rejects(read("calendar", { start: "2026-01-01", end: "2026-12-31" }), /Período/);
  });

  await t.test("OS segue as etapas, registra histórico e conclui o atendimento", async () => {
    let detail = await read("work_order", { id: appointmentB });
    assert.equal(detail.work_order.status, "aguardando");
    assert.equal(detail.work_order.checklist[0].label, "Higienização interna");
    assert.match(detail.work_order.item_description, /Modelo X/);
    await ops("work_order_status", { id: appointmentB, data: { status: "recebido" } });
    await ops("work_order_status", { id: appointmentB, data: { status: "em_execucao" } });
    await assert.rejects(ops("work_order_status", { id: appointmentB, data: { status: "recebido" } }), /etapa anterior/);
    await ops("work_order_note", { id: appointmentB, data: { kind: "ocorrencia", text: "Mancha antiga não saiu totalmente" } });
    await ops("work_order_status", { id: appointmentB, data: { status: "concluido" } });
    detail = await read("work_order", { id: appointmentB });
    assert.equal(detail.appointment.status, "concluido");
    assert.ok(detail.work_order.started_at && detail.work_order.finished_at);
    assert.equal(detail.income.status, "pendente", "concluir não inventa pagamento");
    assert.ok(detail.events.some((e) => e.action === "ocorrencia"));
    await ops("work_order_status", { id: appointmentB, data: { status: "entregue" } });
    await assert.rejects(ops("work_order_status", { id: appointmentB, data: { status: "cancelado" } }), /encerrada/);
    const list = await read("work_orders");
    assert.equal(list.find((w) => w.appointment_id === appointmentB).status, "entregue");
  });

  await t.test("vistoria com marcações e fotos fica ligada ao veículo e à OS", async () => {
    const quote = (await ops("quote_save", { data: { clientId, vehicleId, calculation: calc([{ description: "Vitrificação", quantity: 1, unitPriceCents: 90000 }]) } })).id;
    const { appointment_id } = await ops("quote_approve", { id: quote, data: { schedule: { date: "2026-12-20", time: "08:00" }, openWorkOrder: true } });
    await assert.rejects(ops("inspection_save", { data: { clientId: 999999, vehicleId } }), /cliente/);
    const inspection = (await ops("inspection_save", { data: { clientId, vehicleId, appointmentId: appointment_id, odometerKm: "45.120", fuelLevel: "1/2", generalNotes: "Riscos leves" } })).id;
    const mark = randomUUID();
    await ops("inspection_mark_add", { data: { id: mark, inspectionId: inspection, region: "porta_dianteira_esq", kind: "risco", notes: "Risco de 10 cm" } });
    await ops("inspection_mark_add", { data: { id: mark, inspectionId: inspection, region: "porta_dianteira_esq", kind: "risco" } });
    await assert.rejects(ops("inspection_mark_add", { data: { id: randomUUID(), inspectionId: inspection, region: "x; drop", kind: "risco" } }), /Região/);
    await assert.rejects(ops("inspection_mark_add", { data: { id: randomUUID(), inspectionId: inspection, region: "capo", kind: "explosao" } }), /check/);
    const photo = randomUUID();
    await ops("inspection_photo_add", { data: { id: photo, inspectionId: inspection, region: "porta_dianteira_esq", objectKey: `v${inspection}/${photo}`, contentType: "image/jpeg", size: 2000, caption: "Detalhe" } });
    await assert.rejects(ops("inspection_photo_add", { data: { id: randomUUID(), inspectionId: inspection, objectKey: "outro/caminho", contentType: "image/jpeg", size: 2000 } }), /Confira/);
    const detail = await read("inspection", { id: inspection });
    assert.equal(detail.inspection.odometer_km, 45120);
    assert.equal(detail.marks.length, 1);
    assert.equal(detail.photos.length, 1);
    assert.equal((await read("work_order", { id: appointment_id })).work_order.inspection_id, inspection);
    const vehicle = await read("vehicle", { id: vehicleId });
    assert.equal(vehicle.inspections[0].marks, 1);
    assert.ok(vehicle.photos.some((p) => p.id === photo));
    assert.ok(vehicle.appointments.length >= 2);
  });

  await t.test("contas a pagar não entram no saldo até o pagamento", async () => {
    const { mutate, query } = { mutate: (a, d) => call("ms_mutate", [a, JSON.stringify(d)], ["text", "jsonb"]), query: (a, d) => call("ms_query", [a, JSON.stringify(d)], ["text", "jsonb"]) };
    const e = await mutate("create_expenses", { data: { date: "2026-12-05", description: "Fornecedor fictício", category: "Produtos", amountCents: 12345, status: "pendente" } });
    assert.equal((await query("financial", { month: "2026-12" })).spent_cents, 0);
    let overview = await read("overview", { today: "2026-12-05", month: "2026-12" });
    assert.equal(overview.payable_cents, 12345);
    await ops("expense_pay", { id: e.id, data: { date: "2026-12-06", paymentMethod: "pix" } });
    await assert.rejects(ops("expense_pay", { id: e.id, data: {} }), /já paga/);
    assert.equal((await query("financial", { month: "2026-12" })).spent_cents, 12345);
    overview = await read("overview", { today: "2026-12-05", month: "2026-12" });
    assert.equal(overview.payable_cents, 0);
    // os serviços do teste são lançados com a data de hoje: o ranking olha o mês atual
    const now = new Date(Date.now() - 3 * 3600_000).toISOString();
    const current = await read("overview", { today: now.slice(0, 10), month: now.slice(0, 7) });
    assert.ok(current.top_services.some((s) => s.name === "Higienização interna"));
    const tomorrow = new Date(Date.now() + 21 * 3600_000).toISOString().slice(0, 10);
    const report = await read("report", { start: "2026-12-01", end: tomorrow > "2027-01-01" ? tomorrow : "2027-01-01" });
    assert.equal(report.expenses_cents, 12345);
    assert.equal(report.completed_count, 1);
  });

  await t.test("recusa interna cancela agenda e OS sem apagar histórico", async () => {
    const q = (await ops("quote_save", { data: { clientId, calculation: calc([{ description: "Lavagem", quantity: 1, unitPriceCents: 7000 }]) } })).id;
    const { appointment_id } = await ops("quote_approve", { id: q, data: { schedule: { date: "2026-12-22", time: "08:00" }, openWorkOrder: true } });
    await ops("quote_refuse", { id: q, data: { note: "Cliente desistiu" } });
    const { quote } = await read("quote", { id: q });
    assert.equal(quote.status, "recusado");
    assert.equal(quote.appointment.status, "cancelado");
    assert.equal(quote.income.status, "cancelado");
    assert.equal((await read("work_order", { id: appointment_id })).work_order.status, "cancelado");
  });

  await t.test("configurações da empresa e reaplicação do esquema preservam dados", async () => {
    await ops("settings_save", { data: { tradeName: "MS AUTO DETAILS", phone: "(00) 0000-0000", quoteTerms: "Termos fictícios", defaultValidityDays: "7" } });
    await db.exec("reset role");
    await db.exec(schema);
    await as("authenticated", admin);
    assert.equal((await read("settings")).quote_terms, "Termos fictícios");
    assert.equal((await read("clients")).find((c) => c.id === clientId).vehicles.length, 2);
    assert.equal((await read("quote", { id: quoteB })).quote.decision_source, "interno");
  });

  await db.close();
});

test("Exclusões: vistoria, veículo, cliente e orçamento com agenda e OS", async () => {
  const { as, admin, ops, read, call } = await createDatabase();
  await as("authenticated", admin);
  const clientId = (await ops("client_save", { data: { name: "Teste exclusão" } })).id;
  const vehicleId = (await ops("vehicle_save", { data: { clientId, model: "Carro teste" } })).id;
  const quote = (await ops("quote_save", { data: { clientId, vehicleId, calculation: calc([{ description: "Lavagem", quantity: 1, unitPriceCents: 5000 }]) } })).id;
  const { appointment_id } = await ops("quote_approve", { id: quote, data: { schedule: { date: "2027-01-05", time: "09:00" }, openWorkOrder: true } });
  const inspection = (await ops("inspection_save", { data: { clientId, vehicleId, appointmentId: appointment_id } })).id;
  await ops("inspection_mark_add", { data: { id: randomUUID(), inspectionId: inspection, region: "capo", kind: "risco" } });
  const photo = randomUUID();
  await ops("inspection_photo_add", { data: { id: photo, inspectionId: inspection, region: "capo", objectKey: `v${inspection}/${photo}`, contentType: "image/jpeg", size: 100 } });
  await assert.rejects(ops("client_delete", { id: clientId }), /histórico/);
  await assert.rejects(ops("vehicle_delete", { id: vehicleId }), /histórico/);
  await assert.rejects(ops("inspection_delete", { id: inspection }), /fotos/);
  await call("ms_mutate", ["operation_photo_delete", JSON.stringify({ id: photo })], ["text", "jsonb"]);
  await ops("inspection_delete", { id: inspection });
  assert.equal((await read("work_order", { id: appointment_id })).work_order.inspection_id, null);
  const income = (await read("quote", { id: quote })).quote.income;
  await call("ms_mutate", ["update_incomes", JSON.stringify({ id: income.id, status: "recebido", data: { date: "2027-01-05", paymentMethod: "pix" } })], ["text", "jsonb"]);
  await assert.rejects(ops("quote_delete", { id: quote }), /pagamento recebido/);
  await call("ms_mutate", ["update_incomes", JSON.stringify({ id: income.id, status: "pendente" })], ["text", "jsonb"]);
  await ops("quote_delete", { id: quote });
  await assert.rejects(read("quote", { id: quote }), /não encontrado/);
  assert.equal(await read("work_order", { id: appointment_id }), null);
  await ops("vehicle_delete", { id: vehicleId });
  await ops("client_delete", { id: clientId });
  assert.equal((await read("clients")).some((c) => c.id === clientId), false);
});

test("Catálogo: categorias ficam disponíveis, renomeiam serviços e o link público é opcional", async () => {
  const { as, admin, call, mutate } = await createDatabase();
  const cat = (a, d = {}) => call("ms_catalog", [a, JSON.stringify(d)], ["text", "jsonb"]);
  await as("anon");
  await assert.rejects(cat("categories"), /permission denied/);
  assert.equal(await call("ms_public_catalog"), null, "catálogo público desligado por padrão");
  await as("authenticated", admin);
  const initial = await cat("categories");
  assert.ok(initial.some((c) => c.name === "Colchões"), "categorias iniciais disponíveis");
  assert.equal(initial.find((c) => c.name === "Colchões").segment, "estofados");
  assert.equal(initial.find((c) => c.name === "Lavagem e estética automotiva").segment, "automotiva");
  const { id } = await cat("category_save", { name: "Vitrificação" });
  assert.ok((await cat("categories")).some((c) => c.name === "Vitrificação" && c.services === 0), "categoria nova sem serviços já aparece");
  await assert.rejects(cat("category_save", { name: "vitrificação" }), /Já existe/);
  await mutate("service_create", { data: { name: "Vitrificação 3 anos", category: "Vitrificação", priceCents: 90000, description: "Proteção", active: true } });
  await mutate("service_create", { data: { name: "Serviço oculto", category: "Vitrificação", priceCents: 1000, active: false } });
  await mutate("service_create", { data: { name: "Novo", category: "Categoria criada pelo serviço", priceCents: 500 } });
  assert.ok((await cat("categories")).some((c) => c.name === "Categoria criada pelo serviço"));
  await assert.rejects(cat("category_delete", { id }), /ainda tem serviços/);
  await cat("category_save", { id, name: "Proteção de pintura" });
  let doc = await cat("catalog", { prices: true });
  const group = doc.categories.find((c) => c.name === "Proteção de pintura");
  assert.deepEqual(group.services.map((s) => s.name), ["Vitrificação 3 anos"], "só serviços ativos com preço");
  assert.equal(group.services[0].price_cents, 90000);
  // subir/descer troca só com a vizinha da mesma área
  const auto = (list) => list.filter((c) => c.segment === "automotiva").map((c) => c.id);
  const before = auto(await cat("categories"));
  await cat("category_move", { id: before[1], direction: "up" });
  assert.equal(auto(await cat("categories"))[0], before[1]);
  const firstStof = (await cat("categories")).find((c) => c.segment === "estofados");
  await cat("category_move", { id: firstStof.id, direction: "up" });
  assert.equal((await cat("categories")).find((c) => c.segment === "estofados").id, firstStof.id, "não pula para a outra área");
  await cat("catalog_settings", { public: true, showPrices: false });
  assert.ok((await cat("catalog", { segment: "estofados" })).categories.every((c) => c.segment === "estofados"));
  await as("anon");
  doc = await call("ms_public_catalog");
  const onlyCars = await call("ms_public_catalog", ["automotiva"], ["text"]);
  assert.ok(onlyCars.categories.length > 0 && onlyCars.categories.every((c) => c.segment === "automotiva"));
  assert.equal(doc.show_prices, false);
  assert.equal(doc.categories.find((c) => c.name === "Proteção de pintura").services[0].price_cents ?? null, null, "preço oculto");
  assert.equal(JSON.stringify(doc).includes("Serviço oculto"), false);
  await as("authenticated", admin);
  const empty = (await cat("categories")).find((c) => c.services === 0);
  if (empty) await cat("category_delete", { id: empty.id });
});

test("Foto do serviço: caminho validado e exibido no catálogo", async () => {
  const { as, admin, call, mutate } = await createDatabase();
  const cat = (a, d = {}) => call("ms_catalog", [a, JSON.stringify(d)], ["text", "jsonb"]);
  await as("authenticated", admin);
  const { record } = { record: await mutate("service_create", { data: { name: "Com foto", category: "Colchões", priceCents: 100 } }) };
  const path = `s${record.id}/${randomUUID()}.jpg`;
  await assert.rejects(cat("service_image", { id: record.id, path: "s999/x.jpg" }), /Imagem inválida/);
  assert.equal((await cat("service_image", { id: record.id, path })).old, "");
  assert.equal((await cat("catalog")).categories.find((c) => c.name === "Colchões").services.find((s) => s.name === "Com foto").image_path, path);
  assert.equal((await cat("service_image", { id: record.id, path: "" })).old, path);
});
