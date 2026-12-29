import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { normalizeSpeech, featuresOf, parseVoiceQuote } from "../lib/voice-quote-rules.ts";

const services = JSON.parse(fs.readFileSync(new URL("./fixtures/servicos-ms.json", import.meta.url), "utf8"));
const segments = { "Lavagem e estética automotiva": "automotiva", "Extras e adicionais": "automotiva", "Colchões": "estofados", "Higienização de sofás": "estofados", "Outros estofados": "estofados", "Poltronas e cadeiras": "estofados" };
const pricing = { settings: { suvPercent: 15, pickupPercent: 25 }, segments, packages: [{ id: 7, name: "Combo Brilho", description: "", active: true, position: 1, priceCents: 9000, priceSuvCents: null, pricePickupCents: null, ownSuvCents: null, ownPickupCents: null, automotive: true, separateCents: null, items: [{ serviceId: 3, name: "Lavagem completa", quantity: 1, active: true }, { serviceId: 38, name: "Cera de manutenção", quantity: 1, active: true }] }] };
const clients = [{ id: 1, name: "Moacir (teste)", vehicles: [{ id: 9, brand: "Toyota", model: "Hilux" }] }, { id: 2, name: "João Silva", vehicles: [] }, { id: 3, name: "João Pedro", vehicles: [] }, { id: 4, name: "Maria das Graças", vehicles: [{ id: 11, model: "Onix" }, { id: 12, model: "Compass" }] }];
const parse = (t) => parseVoiceQuote(t, { services, clients, pricing });
const names = (r) => r.items.map((i) => i.name);

test("texto falado vira texto comparável", () => {
  assert.equal(normalizeSpeech("Cristalização do Para-brisa, vinte e cinco reais"), "cristalizacao do parabrisa 25 reais");
  assert.equal(normalizeSpeech("R$ 1.250,50 de desconto"), "1250.50 de desconto");
  assert.equal(normalizeSpeech("um banco"), "um banco");
});

test("o que o serviço cobre sai da descrição, sem o que ela diz que não inclui", () => {
  const externa = services.find((s) => s.id === 1);
  const f = featuresOf(`${externa.name}. ${externa.description}`);
  assert.ok(f.has("externa") && f.has("caixa_roda") && f.has("rodas"));
  assert.ok(!f.has("interna"));
  const completa = services.find((s) => s.id === 3);
  assert.ok(!featuresOf(completa.description).has("teto"));
});

test("pelo que o cliente precisa: caixa de roda, rodas, externa e interna = lavagem completa", () => {
  const r = parse("O cliente precisa de um serviço que cubra a caixa de rodas, as rodas que tem um detalhamento ali, uma lavagem externa e interna");
  assert.deepEqual(names(r), ["Lavagem completa"]);
  assert.equal(r.items[0].priceCents, 7500);
  assert.equal(r.items[0].reason, "cobre");
  assert.equal(r.alternative?.items[0].name, "Lavagem detalhada");
});

test("pelo nome: detalhada com cristalização do para-brisa e descontaminação da pintura", () => {
  const r = parse("Eu quero uma detalhada com cristalização de para-brisa, com também a descontaminação de pintura");
  assert.deepEqual(names(r), ["Lavagem detalhada", "Descontaminação mecânica da pintura (Clay Bar)", "Cristalização de vidros (repelência à água)"]);
  assert.ok(r.items.every((i) => i.reason === "falado"));
  assert.equal(r.uncovered.length, 0);
});

test("cliente, carro do cliente, porte, Detalhada com Proteção e desconto", () => {
  const r = parse("orçamento pro seu Moacir, Hilux, detalhada com cera de proteção e higienização dos bancos, dá dez reais de desconto");
  assert.equal(r.client?.id, 1); assert.equal(r.vehicleId, 9); assert.equal(r.size, "caminhonete");
  assert.deepEqual(names(r), ["Detalhada com Proteção", "Higienização de bancos automotivos"]);
  assert.deepEqual(r.discount, { type: "fixed", value: 1000 });
});

test("dois clientes com o mesmo nome: pergunta qual", () => {
  const r = parse("lavagem completa pro João, limpar o motor também, 10% de desconto");
  assert.equal(r.client, null);
  assert.deepEqual(r.clientOptions.map((c) => c.name), ["João Silva", "João Pedro"]);
  assert.deepEqual(names(r), ["Lavagem completa", "Limpeza técnica do motor"]);
  assert.deepEqual(r.discount, { type: "percent", value: 1000 });
  assert.equal(parse("completa pro João Pedro").client?.id, 3);
});

test("cliente com dois carros: escolhe pelo modelo falado", () => {
  const r = parse("Maria, o Compass dela, lavagem completa");
  assert.equal(r.client?.id, 4); assert.equal(r.vehicleId, 12); assert.equal(r.size, "suv");
  assert.equal(r.items[0].priceCents, 9000); // 75 + 15%, arredondado para cima em R$ 5
  assert.equal(parse("Maria, lavagem completa").vehicleId, null);
});

test("cliente que não está cadastrado: guarda o nome falado", () => {
  const r = parse("Cliente Carlos, Compass, lavagem por fora e por dentro com aspiração");
  assert.equal(r.client, null); assert.equal(r.spokenName, "Carlos");
  assert.deepEqual(names(r), ["Lavagem completa"]);
  assert.equal(parse("o cliente precisa de uma completa").spokenName, "");
});

test("deslocamento, adicional e combos", () => {
  const a = parse("completa com cera mais 20 reais de deslocamento");
  assert.equal(a.travelCents, 2000); assert.equal(a.extraCents, 0);
  const b = parse("detalhada mais 30 reais de produto");
  assert.equal(b.extraCents, 3000); assert.equal(b.discount, null);
  assert.deepEqual(names(parse("faz o combo brilho")), ["Combo Brilho"]);
});

test("detalhes e cheiro", () => {
  assert.equal(names(parse("o cliente quer lavar por fora com detalhes nos emblemas e frisos, por dentro aspirar tudo"))[0], "Lavagem detalhada");
  assert.deepEqual(names(parse("o carro tá com cheiro de cigarro, faz uma completa e tira o cheiro")), ["Lavagem completa", "Oxi-sanitização (ozônio)"]);
  assert.deepEqual(names(parse("só uma lavagem por fora no Onix")), ["Lavagem externa"]);
});

test("serviço inativo e estofados não entram por engano", () => {
  assert.ok(!names(parse("completa e impermeabilização")).includes("Impermeabilização de estofados"));
  assert.ok(!names(parse("precisa lavar por fora e por dentro")).some((n) => /sofá|almofada|colchão/i.test(n)));
});

test("vira o formulário do orçamento com preço do porte e total certo", async () => {
  const { voiceDraft } = await import("../lib/voice-quote-rules.ts");
  const { calculateQuoteDraft } = await import("../lib/quote-calculator.ts");
  const r = parse("orçamento pro seu Moacir, detalhada com cera de proteção e higienização dos bancos, dá dez reais de desconto");
  assert.equal(r.size, "caminhonete"); // pelo carro cadastrado dele
  const draft = voiceDraft(r, services, pricing);
  assert.equal(draft.vehicleSize, "caminhonete");
  const calc = calculateQuoteDraft(draft);
  assert.equal(calc.items.length, 2);
  assert.equal(calc.items[0].serviceId, 41);
  assert.equal(calc.totalCents, 31500 + 15000 - 1000);
  const p = calculateQuoteDraft(voiceDraft(parse("combo brilho 10% de desconto mais 20 de deslocamento"), services, pricing));
  assert.equal(p.items[0].packageId, 7); assert.equal(p.discount.value, 1000); assert.equal(p.travelCents, 2000);
});

test("catálogo com descrição curta ainda escolhe a lavagem certa; carro falado diferente do cadastrado", () => {
  const short = services.map((s) => /^Lavagem (externa|completa|detalhada)$/.test(s.name) ? { ...s, description: "Exemplo." } : s);
  const r = parseVoiceQuote("precisa lavar a caixa de roda, as rodas, por fora e por dentro", { services: short, clients, pricing });
  assert.deepEqual(r.items.map((i) => i.name), ["Lavagem completa"]);
  const m = parseVoiceQuote("seu Moacir, Onix, lavagem completa", { services, clients, pricing });
  assert.equal(m.client?.id, 1); assert.equal(m.vehicleId, null); assert.equal(m.size, "carro");
});

test("cliente sem cadastro: nome completo, telefone, carro e placa para abrir o cadastro preenchido", () => {
  const r = parse("cliente Carlos Alberto, Compass prata 2021 placa ABC 1D23 telefone 87 9 8888 7777, lavagem completa, dez de desconto");
  assert.deepEqual(r.newClient, { name: "Carlos Alberto", phone: "(87) 9 8888-7777", plate: "ABC1D23", carText: "Compass Prata 2021" });
  assert.equal(r.size, "suv"); assert.deepEqual(names(r), ["Lavagem completa"]); assert.deepEqual(r.discount, { type: "fixed", value: 1000 });
  const m = parse("pra dona Josefa Aparecida, zap oitenta e sete nove nove nove oito oito sete sete sete sete, higienização dos bancos");
  assert.equal(m.newClient?.name, "Josefa Aparecida"); assert.equal(m.newClient?.phone, "(87) 9 9988-7777");
  assert.equal(parse("lavagem completa pro Zé").newClient?.name, "Zé");
  assert.equal(parse("pro seu Antônio das Neves placa a b c 1 2 3 4 completa").newClient?.name, "Antônio das Neves");
  assert.equal(parse("pro seu Antônio das Neves placa a b c 1 2 3 4 completa").newClient?.plate, "ABC1234");
});

test("placa cadastrada acha o cliente e o carro; carro novo de cliente cadastrado pergunta se cadastra", () => {
  const withPlate = clients.map((c) => c.id === 1 ? { ...c, vehicles: [{ id: 9, brand: "Toyota", model: "Hilux", plate: "MOA1C23" }] } : c);
  const r = parseVoiceQuote("placa MOA 1C23 detalhada", { services, clients: withPlate, pricing });
  assert.equal(r.client?.id, 1); assert.equal(r.vehicleId, 9); assert.equal(r.size, "caminhonete"); assert.equal(r.newClient, null);
  const n = parseVoiceQuote("orçamento pro seu Moacir, Onix branco placa QWE 2R45, completa", { services, clients: withPlate, pricing });
  assert.deepEqual(n.newVehicle, { plate: "QWE2R45", carText: "Onix Branco" }); assert.equal(n.vehicleId, null);
  // os números do telefone e da placa não viram preço nem desconto
  const t = parse("cliente Pedro telefone 87 9 9999 1010 completa");
  assert.equal(t.discount, null); assert.equal(t.extraCents, 0);
});
