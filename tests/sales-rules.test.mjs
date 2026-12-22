import assert from "node:assert/strict";
import test from "node:test";
import { addPackageToDraft, elapsedLabel, groupReturns, packageDetails, repriceDraft, returnMessage, roundUp5, servicePriceFor, sizedPrice, whatsappLink } from "../lib/sales-rules.ts";

const settings = { suvPercent: "20", pickupPercent: 30, returnLeadDays: 3, returnMessage: "" };
const pricing = { settings, segments: { "Lavagem": "automotiva", "Sofás": "estofados" }, packages: [] };
const lav = { id: 1, name: "Lavagem completa", category: "Lavagem", priceCents: 7000 };
const bancos = { id: 2, name: "Higienização de bancos", category: "Lavagem", priceCents: 12000, priceSuvCents: 14000 };
const sofa = { id: 3, name: "Sofá 3 lugares", category: "Sofás", priceCents: 11000 };

test("preço por porte: hatch/sedã normal, SUV e caminhonete com acréscimo arredondado em 0 ou 5", () => {
  assert.equal(roundUp5(8401), 8500);
  assert.equal(roundUp5(8500), 8500);
  assert.equal(sizedPrice(7000, null, "carro", settings), 7000);
  assert.equal(sizedPrice(7000, null, "suv", settings), 8500);
  assert.equal(sizedPrice(7000, null, "caminhonete", settings), 9500);
  assert.equal(sizedPrice(12100, null, "suv", settings), 15000, "mesmo resultado do banco");
  assert.equal(servicePriceFor(bancos, "suv", pricing), 14000, "preço próprio vale mais que o %");
  assert.equal(servicePriceFor(bancos, "caminhonete", pricing), 16000);
  assert.equal(servicePriceFor(sofa, "caminhonete", pricing), 11000, "estofados não mudam");
});

test("trocar o porte atualiza só itens do catálogo e pacotes", () => {
  const pkg = { id: 9, name: "Completa + Bancos", description: "", active: true, position: 1, priceCents: 17000, priceSuvCents: null, pricePickupCents: null, ownSuvCents: null, ownPickupCents: 21000, automotive: true, separateCents: 19000, items: [{ serviceId: 1, name: "Lavagem completa", quantity: 1, active: true }, { serviceId: 2, name: "Higienização de bancos", quantity: 1, active: true }] };
  let draft = { items: [{ id: 0, description: "", quantity: "1", unitPrice: "" }], travel: "", extra: "", discountType: "fixed", discountValue: "" };
  draft = addPackageToDraft(draft, pkg, "carro", settings);
  assert.equal(draft.items.length, 1, "ocupa a linha vazia");
  assert.equal(draft.items[0].unitPrice, "170,00");
  assert.match(draft.items[0].details, /^Inclui: Lavagem completa e Higienização de bancos\./);
  draft = addPackageToDraft(draft, pkg, "carro", settings);
  assert.equal(draft.items[0].quantity, "2", "tocar de novo aumenta a quantidade");
  draft = { ...draft, items: [...draft.items, { id: 5, description: "Lavagem completa", quantity: "1", unitPrice: "70,00", catalogServiceId: 1 }, { id: 6, description: "Avulso", quantity: "1", unitPrice: "33,00" }] };
  const p2 = { ...pricing, packages: [pkg] };
  const suv = repriceDraft(draft, "suv", [lav, bancos, sofa], p2);
  assert.equal(suv.vehicleSize, "suv");
  assert.deepEqual(suv.items.map((i) => i.unitPrice), ["205,00", "85,00", "33,00"]);
  const pickup = repriceDraft(suv, "caminhonete", [lav, bancos, sofa], p2);
  assert.deepEqual(pickup.items.map((i) => i.unitPrice), ["210,00", "95,00", "33,00"]);
  assert.deepEqual(repriceDraft(pickup, "carro", [lav, bancos, sofa], p2).items.map((i) => i.unitPrice), ["170,00", "70,00", "33,00"]);
  assert.equal(packageDetails({ ...pkg, items: [{ name: "Sofá", quantity: 2 }], description: "Na sua casa." }), "Inclui: 2× Sofá. Na sua casa.");
});

test("lembrete de retorno: mensagem, tempo e agrupamento por cliente", () => {
  assert.equal(elapsedLabel(12), "12 dias");
  assert.equal(elapsedLabel(32), "1 mês");
  assert.equal(elapsedLabel(185), "6 meses");
  assert.equal(elapsedLabel(370), "1 ano");
  assert.equal(returnMessage("Olá, {nome}! Já faz {tempo} ({servicos}).", "Maria Silva", ["Lavagem completa", "Sofá 3 lugares"], 32), "Olá, Maria! Já faz 1 mês (lavagem completa e sofá 3 lugares).");
  assert.equal(whatsappLink("(87) 99999-0000", "Oi"), "https://wa.me/5587999990000?text=Oi");
  const rows = [
    { clientId: 1, clientName: "Maria", phone: "", serviceId: 1, serviceName: "A", lastDate: "2026-01-10", dueDate: "2026-02-09", returnDays: 30, reminderStatus: null },
    { clientId: 2, clientName: "João", phone: "", serviceId: 1, serviceName: "A", lastDate: "2025-12-01", dueDate: "2025-12-31", returnDays: 30, reminderStatus: null },
    { clientId: 1, clientName: "Maria", phone: "", serviceId: 2, serviceName: "B", lastDate: "2026-01-10", dueDate: "2026-01-20", returnDays: 10, reminderStatus: null },
  ];
  const groups = groupReturns(rows);
  assert.deepEqual(groups.map((g) => [g.clientName, g.items.length, g.dueDate]), [["João", 1, "2025-12-31"], ["Maria", 2, "2026-01-20"]]);
});
