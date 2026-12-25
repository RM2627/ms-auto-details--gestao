import assert from "node:assert/strict";
import test from "node:test";
import { bandFor, extraTimeDetail, extraTimeMinutes, extraTimePriceCents, formatMinutes, hourCostCents, learnFromJobs, minutesFor, priceBreakdown, quoteHealth, ranking, reviewRow, roundUp5, timeWarning } from "../lib/pricing-rules.ts";

const S = { fixedCostsCents: 120000, salaryCents: 300000, equipmentCents: 15000, productiveHours: 120, marginPercent: 30, cardFeeHundredths: 0, suvTimePercent: 20, pickupTimePercent: 35 };
const services = [
  { id: 1, name: "Lavagem completa", category: "A", priceCents: 9000, estimatedMinutes: 90, productCostCents: 1200 },
  { id: 2, name: "Higienização interna", category: "A", priceCents: 25000, estimatedMinutes: 180, productCostCents: 1800 },
  { id: 3, name: "Cera", category: "A", priceCents: 2000, estimatedMinutes: null, productCostCents: null },
];

test("hora, arredondamento e conta aberta", () => {
  assert.equal(hourCostCents(S), 3625);
  assert.equal(roundUp5(10001), 10500);
  assert.equal(roundUp5(10000), 10000);
  assert.equal(minutesFor(90, "suv", S), 108);
  assert.equal(minutesFor(90, "caminhonete", S), 122);
  const b = priceBreakdown(108, 1200, S);
  assert.equal(b.laborCents, 6525);
  assert.equal(b.costCents, 7725);
  assert.equal(b.suggestedCents, 11500, "77,25 ÷ 0,7 = 110,36 → 115");
  assert.equal(b.suggestedCents % 500, 0);
  assert.equal(bandFor(7000, b), "abaixo");
  assert.equal(bandFor(9000, b), "pouco");
  assert.equal(bandFor(11000, b), "saudavel", "até R$5 abaixo do sugerido ainda é saudável");
  assert.equal(formatMinutes(108), "1h48"); assert.equal(formatMinutes(60), "1h"); assert.equal(formatMinutes(30), "30 min");
});

test("taxa da maquininha entra no preço sugerido", () => {
  const comTaxa = priceBreakdown(60, 0, { ...S, cardFeeHundredths: 500 });
  assert.equal(comTaxa.suggestedCents, roundUp5(3625 / 0.65));
});

test("adicional pelo tempo", () => {
  assert.equal(extraTimePriceCents(30, S), 3000, "18,13 ÷ 0,7 = 25,89 → 30");
  assert.equal(extraTimeMinutes(extraTimeDetail(45)), 45);
  assert.equal(extraTimeMinutes("Outra coisa"), 0);
});

test("termômetro do orçamento", () => {
  const h = quoteHealth({ items: [{ serviceId: 1, quantity: 1, unitPriceCents: 9000 }, { serviceId: 3, quantity: 1, unitPriceCents: 2000 }, { quantity: 1, unitPriceCents: 3000, details: extraTimeDetail(30) }], totalCents: 14000, size: "suv", services, settings: S });
  assert.equal(h.minutes, 108 + 30);
  assert.equal(h.productCents, 1200);
  assert.deepEqual(h.missing, ["Cera"]);
  assert.equal(h.perHourCents, Math.round((14000 - 1200) * 60 / 138));
  assert.equal(quoteHealth({ items: [{ serviceId: 1, quantity: 1, unitPriceCents: 9000 }], totalCents: 9000, size: "carro", services, settings: { ...S, fixedCostsCents: 0, salaryCents: 0, equipmentCents: 0 } }), null, "sem a hora configurada não mostra");
  assert.equal(quoteHealth({ items: [{ serviceId: 3, quantity: 1, unitPriceCents: 2000 }], totalCents: 2000, size: "carro", services, settings: S }), null, "sem tempo nenhum não mostra");
});

const jobs = [
  { id: 1, date: "2026-12-01", status: "concluido", amountCents: 34000, realMinutes: 300, productCostCents: 3000, otherCostCents: 0, vehicleSize: null, items: [{ serviceId: 1, quantity: 1, unitPriceCents: 9000 }, { serviceId: 2, quantity: 1, unitPriceCents: 25000 }] },
  { id: 2, date: "2026-12-02", status: "concluido", amountCents: 9000, realMinutes: 156, productCostCents: 0, otherCostCents: 0, vehicleSize: "suv", items: [{ serviceId: 1, quantity: 1, unitPriceCents: 9000 }] },
  { id: 3, date: "2026-12-03", status: "agendado", amountCents: 9000, realMinutes: null, productCostCents: 0, otherCostCents: 0, vehicleSize: null, items: [{ serviceId: 1, quantity: 1, unitPriceCents: 9000 }] },
];

test("aprende o tempo real e o gasto de produto", () => {
  const l = learnFromJobs(jobs, services, S);
  const completa = l.get(1);
  // Job 1: 300 min divididos 90:180 → 100 min. Job 2: 156 min em SUV ÷ 1,2 → 130 min. Média 115.
  assert.equal(completa.realSamples, 2);
  assert.equal(completa.realMinutes, 115);
  assert.equal(completa.productCostCents, 1000, "só conta serviços com produto lançado");
  assert.deepEqual(timeWarning(90, completa), { kind: "mais", realMinutes: 115 });
  assert.equal(timeWarning(110, completa), null);
  assert.equal(timeWarning(90, { ...completa, realSamples: 1 }), null, "precisa de 2 medições");
});

test("ranking de lucro por hora", () => {
  const r = ranking(jobs, services, S);
  assert.equal(r[0].name, "Higienização interna");
  const higi = r[0];
  assert.equal(higi.minutes, 200);
  assert.equal(higi.revenueCents, 25000);
  assert.equal(higi.perHourCents, Math.round((25000 - 2000) * 60 / 200));
  const completa = r.find((x) => x.serviceId === 1);
  assert.equal(completa.count, 3);
  assert.equal(completa.minutes, 100 + 156 + 90, "sem medição usa o tempo estimado");
  assert.equal(completa.measured, true);
});

test("revisão do catálogo", () => {
  const rows = reviewRow(services[0], S);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].suggestedCents, priceBreakdown(90, 1200, S).suggestedCents);
  assert.equal(rows[1].current, null);
  assert.equal(rows[1].band, null);
  assert.equal(reviewRow(services[2], S), null);
});
