import assert from "node:assert/strict";
import test from "node:test";
import { comboPrice, comboSuggestions, packageMatches, removePackageParts } from "../lib/combo-rules.ts";

const price = { 3: 7500, 4: 22000, 5: 4000, 6: 12000, 38: 2000, 39: 8000, 9: 11000, 24: 1500 };
const C = (id, triggers, suggest, sort = id) => ({ id, triggerIds: triggers, suggestServiceId: suggest, reason: "porque sim", sort, active: true });
const config = { discountPercent: 0, combos: [C(1, [3], 38), C(2, [4], 5), C(3, [6], 39), C(4, [9], 24)] };
const priceOf = (id) => price[id] ?? null;

test("desconto de combo arredonda para baixo de 5 em 5", () => {
  assert.equal(comboPrice(20000, 10), 18000);
  assert.equal(comboPrice(7000, 10), 6000);
  assert.equal(comboPrice(2000, 0), 2000);
});

test("sugere só o que combina com o orçamento, sem repetir nem o que já vem incluso", () => {
  let s = comboSuggestions({ draftServiceIds: [3, 6], config, priceOf });
  assert.deepEqual(s.map((x) => x.combo.suggestServiceId), [38, 39]);
  s = comboSuggestions({ draftServiceIds: [3, 6, 39], config, priceOf });
  assert.deepEqual(s.map((x) => x.combo.suggestServiceId), [38], "oxi já está no orçamento");
  s = comboSuggestions({ draftServiceIds: [3, 4], config, priceOf, includedIds: [38] });
  assert.deepEqual(s.map((x) => x.combo.suggestServiceId), [5], "cera já vem na detalhada");
  s = comboSuggestions({ draftServiceIds: [9], config: { ...config, discountPercent: 10 }, priceOf });
  assert.equal(s[0].comboPriceCents, 1000, "almofada 15 com 10% → 13,50 → arredonda para 10");
  s = comboSuggestions({ draftServiceIds: [3, 6], config, priceOf, dismissed: [1] });
  assert.deepEqual(s.map((x) => x.combo.suggestServiceId), [39]);
});

test("pacote mais barato e troca dos avulsos pelo pacote", () => {
  const draft = { items: [{ id: 0, description: "Lavagem completa", quantity: "1", unitPrice: "75,00", catalogServiceId: 3 }, { id: 1, description: "Bancos", quantity: "2", unitPrice: "120,00", catalogServiceId: 6 }], travel: "", extra: "", discountType: "fixed", discountValue: "" };
  const pkgs = [{ id: 7, name: "Completa + Bancos", active: true, items: [{ serviceId: 3, quantity: 1 }, { serviceId: 6, quantity: 1 }] }];
  const m = packageMatches(draft, pkgs, () => 18000, priceOf);
  assert.equal(m[0].savingCents, 7500 + 12000 - 18000);
  assert.equal(packageMatches(draft, pkgs, () => 20000, priceOf).length, 0, "pacote mais caro: não sugere");
  const after = removePackageParts(draft, pkgs[0].items);
  assert.deepEqual(after.items.map((i) => [i.catalogServiceId, i.quantity]), [[6, "1"]]);
});
