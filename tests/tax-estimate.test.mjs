import assert from "node:assert/strict";
import test from "node:test";
import { effectiveRbt12, estimateTaxes, grossUp, simplesEffectiveRate } from "../lib/tax-estimate.ts";

const table = [{ ate: 180000, aliquota: 6, deduzir: 0 }, { ate: 360000, aliquota: 11.2, deduzir: 9360 }, { ate: 720000, aliquota: 13.5, deduzir: 17640 }, { ate: 1800000, aliquota: 16, deduzir: 35640 }, { ate: 3600000, aliquota: 21, deduzir: 125640 }, { ate: 4800000, aliquota: 33, deduzir: 648000 }];
const settings = { regime: "simples", meiDasCents: 8605, meiLimitCents: 11000000, simplesTable: table, tableLabel: "" };

test("alíquota efetiva do Simples", () => {
  assert.deepEqual(simplesEffectiveRate(10000000, table), { rate: 6, band: 1, overLimit: false }); // R$ 100 mil
  assert.equal(simplesEffectiveRate(30000000, table).rate, 8.08); // R$ 300 mil: (300000×11,2% − 9360)/300000
  assert.equal(simplesEffectiveRate(30000000, table).band, 2);
  assert.equal(simplesEffectiveRate(600000000, table).overLimit, true);
});

test("RBT12 de empresa nova: média × 12", () => {
  assert.equal(effectiveRbt12({ month: "2027-01", monthReceivedCents: 500000, rbt12Cents: 0, firstIncomeDate: "2027-01-05", yearReceivedCents: 0 }), 6000000);
  assert.equal(effectiveRbt12({ month: "2027-04", monthReceivedCents: 0, rbt12Cents: 1500000, firstIncomeDate: "2027-01-05", yearReceivedCents: 0 }), 6000000);
  assert.equal(effectiveRbt12({ month: "2028-02", monthReceivedCents: 0, rbt12Cents: 9000000, firstIncomeDate: "2027-01-05", yearReceivedCents: 0 }), 9000000);
});

test("estimativas por serviço e por mês", () => {
  const ctx = { month: "2028-02", monthReceivedCents: 1000000, rbt12Cents: 30000000, firstIncomeDate: "2026-01-01", yearReceivedCents: 0 };
  const svc = estimateTaxes(20000, ctx, settings, "servico");
  assert.equal(svc.simples.taxCents, 1616); // 8,08% de R$ 200
  assert.equal(svc.mei.taxCents, 172); // DAS proporcional: 8605 × 200/10000
  assert.equal(estimateTaxes(1000000, ctx, settings, "mes").mei.taxCents, 8605);
  assert.equal(estimateTaxes(20000, ctx, settings, "servico", false).mei.taxCents, 169); // ainda não recebido: 8605 × 200/10200
});

test("preço com imposto embutido", () => {
  assert.equal(grossUp(10000, 10.5), 11174); // arredonda para cima: sobra pelo menos R$ 100
  assert.equal(grossUp(10000, 0), 10000);
  assert.throws(() => grossUp(100, 100));
});
