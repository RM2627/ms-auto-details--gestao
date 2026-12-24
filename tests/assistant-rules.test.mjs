import assert from "node:assert/strict";
import test from "node:test";
import { analyzeRequests, assistantApplies, assistantMessage } from "../lib/assistant-rules.ts";

// ids: 1 externa 35, 3 completa 75, 4 detalhada 220, 6 bancos 120, 30 higienização interna 250, 32 plásticos 70, 35 motor 100, 50 cera manut 20, 51 teto 100, 52 oxi 80
const price = { 1: 3500, 3: 7500, 4: 22000, 6: 12000, 30: 25000, 32: 7000, 35: 10000, 50: 2000, 51: 10000, 52: 8000 };
const R = (id, label, addon, inc) => ({ id, label, hint: "", addonServiceId: addon, includedIn: inc, sort: id, active: true });
const config = {
  requests: [R(1, "Cera (brilho)", 50, [4]), R(2, "Plásticos externos", 32, [4]), R(3, "Motor", 35, []), R(4, "Lavar os bancos", 6, [30]), R(5, "Limpar o teto", 51, [30]), R(6, "Cheiro", 52, [30]), R(7, "Detalhes com pincel", null, [4]), R(8, "Limpar por dentro", null, [3, 4, 30])],
  upgrades: [
    { id: 1, name: "a Lavagem completa", serviceIds: [3], replaces: [1], sort: 1, active: true },
    { id: 2, name: "a Lavagem detalhada", serviceIds: [4], replaces: [1, 3], sort: 2, active: true },
    { id: 3, name: "a Higienização interna completa com lavagem externa", serviceIds: [30, 1], replaces: [1, 3], sort: 3, active: true },
  ],
};
const run = (draft, selected) => analyzeRequests({ draftServiceIds: draft, selected, config, priceOf: (id) => price[id] ?? null });

test("só aparece quando há uma lavagem que pode ser trocada", () => {
  assert.equal(assistantApplies([3], config), true);
  assert.equal(assistantApplies([6], config), false);
});

test("cera na completa: adicional, sem sugerir troca cara", () => {
  const a = run([3], [1]);
  assert.equal(a.statuses[0].kind, "adicional"); assert.equal(a.addonsCents, 2000);
  assert.equal(a.options.length, 0, "detalhada custa 145 a mais: passa da margem");
});

test("cera + plásticos: mostra a detalhada como alternativa próxima", () => {
  const a = run([3], [1, 2]);
  assert.equal(a.addonsCents, 9000);
  assert.equal(a.options[0].upgrade.id, 2); assert.equal(a.options[0].extraCents, 14500);
  assert.equal(a.best, null, "não é mais barata");
});

test("bancos + teto + cheiro: higienização interna sai mais em conta", () => {
  const a = run([3], [4, 5, 6]);
  assert.equal(a.addonsCents, 30000);
  const h = a.options.find((o) => o.upgrade.id === 3);
  assert.equal(h.extraCents, 25000 + 3500 - 7500); // troca a completa pela higienização + externa
  assert.ok(h.cheaper); assert.equal(a.best.upgrade.id, 3);
  const msg = assistantMessage(a, "Lavagem completa", a.best, (id) => ({ 6: "Higienização de bancos", 51: "Limpeza do teto", 52: "Oxi-sanitização" })[id]);
  assert.match(msg, /^Na Lavagem completa não estão inclusos: lavar os bancos, limpar o teto e cheiro\./);
  assert.match(msg, /adicional por R\$\s?300,00/);
  assert.match(msg, /optar pela Higienização interna completa com lavagem externa, que já inclui tudo isso/);
  assert.match(msg, /mais R\$\s?210,00 no total, R\$\s?90,00 a menos que os adicionais/);
});

test("troca que já traz o adicional não cobra ele de novo", () => {
  const cfg = { requests: [R(9, "Proteger a pintura", 5, [])], upgrades: [{ id: 9, name: "a Lavagem detalhada com Proteção e acabamento", serviceIds: [4, 5], replaces: [3, 4], sort: 1, active: true }] };
  let a = analyzeRequests({ draftServiceIds: [3], selected: [9], config: cfg, priceOf: (id) => ({ 3: 7500, 4: 10000, 5: 4000 })[id] ?? null });
  assert.equal(a.addonsCents, 4000);
  assert.equal(a.options[0].extraCents, 10000 + 4000 - 7500, "só soma a proteção uma vez");
  assert.equal(a.options[0].stillAddons.length, 0);
  a = analyzeRequests({ draftServiceIds: [4], selected: [9], config: cfg, priceOf: (id) => ({ 4: 22000, 5: 4000 })[id] ?? null });
  assert.equal(a.options.length, 0, "na detalhada a troca seria igual ao adicional");
});

test("caso do teste: adicionais R$ 210 + pincel não viram 'mais em conta' na detalhada", () => {
  const a = run([3], [1, 2, 4, 7]); // cera 20 + plásticos 70 + bancos 120 + pincel (sem adicional)
  assert.equal(a.addonsCents, 21000);
  const det = a.options.find((o) => o.upgrade.id === 2);
  assert.equal(det.extraCents, 22000 - 7500 + 12000); // ainda leva os bancos
  assert.equal(det.cheaper, false); assert.equal(det.solvesMore, true);
  assert.equal(a.best, null);
});

test("pedido já incluso e pedido sem adicional (só a troca resolve)", () => {
  let a = run([4], [1, 2]);
  assert.deepEqual(a.statuses.map((s) => s.kind), ["incluso", "incluso"]);
  assert.equal(a.options.length, 0);
  a = run([3], [7]);
  assert.equal(a.statuses[0].kind, "sem_adicional");
  assert.equal(a.options[0].upgrade.id, 2); assert.ok(a.options[0].solvesMore); assert.equal(a.best, null, "resolve, mas não é mais barata");
  a = run([1], [8]);
  assert.equal(a.options[0].upgrade.id, 1, "limpar por dentro na externa: completa é a mais em conta");
});

test("frase não diz 'tudo isso' quando a troca não cobre tudo", () => {
  const a = run([3], [1, 4, 7]);
  const det = a.options.find((o) => o.upgrade.id === 2);
  const msg = assistantMessage(a, "Lavagem completa", det, (id) => ({ 50: "Cera de manutenção", 6: "Higienização de bancos" })[id]);
  assert.match(msg, /optar pela Lavagem detalhada, que já inclui cera \(brilho\) e detalhes com pincel \(lavar os bancos continua como adicional\)/);
});
