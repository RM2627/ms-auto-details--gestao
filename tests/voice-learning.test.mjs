import assert from "node:assert/strict";
import test from "node:test";
import { createDatabase } from "./harness.mjs";
import { classify, decideGuess, learnedMatch, seedExamples } from "../lib/voice-learning.ts";
import { commandIntent, intents, parseAs, parseCommand } from "../lib/voice-assistant-rules.ts";

const names = new Set(["wagner", "moacir", "joao", "maria"]);
const top = (t, extra = []) => classify(t, [...extra, ...seedExamples], names)[0]?.intent;

test("frases nunca vistas caem na ação mais parecida", () => {
  assert.equal(top("o carro do Wagner tá pronto pode avisar ele"), "os:concluido");
  assert.equal(top("quero ver quem tá devendo"), "money:receber");
  assert.equal(top("abasteci 50 reais"), "expense");
  assert.equal(top("tô lavando o carro da maria"), "os:em_execucao");
  assert.equal(top("deixa marcado o joão pra quinta"), "schedule_new");
  assert.equal(top("o rapaz da hilux branca levou o carro"), "os:entregue");
  assert.equal(decideGuess([{ intent: "a", score: 0.8 }, { intent: "b", score: 0.3 }]).use, "a");
  assert.equal(decideGuess([{ intent: "a", score: 0.5 }, { intent: "b", score: 0.45 }]).use, null);
});

test("o que você ensina vale na próxima vez, e o nome do cliente não atrapalha", () => {
  const taught = [{ phrase: "bota no caderno que o moacir ta devendo", intent: "money:receber" }];
  assert.equal(learnedMatch("bota no caderno que o Wagner tá devendo", taught, names), "money:receber");
  assert.equal(learnedMatch("abre o financeiro", taught, names), null);
});

test("ler a fala como a ação escolhida aproveita nome, data, hora e valor", () => {
  const d = new Date(2026, 11, 29);
  assert.deepEqual(parseAs("schedule_new", "deixa marcado o joão pra quinta às 9", d), { kind: "schedule_new", text: "deixa marcado o joão pra quinta às 9", date: "2026-12-31", dateLabel: "quinta-feira", time: "09:00" });
  assert.deepEqual(parseAs("payment_in", "lança aí que o Moacir acertou 90 no dinheiro", d), { kind: "payment_in", who: { name: "Moacir", plate: "", phone: "" }, amountCents: 9000, method: "dinheiro" });
  assert.equal(parseAs("os:concluido", "o carro do Wagner tá pronto", d).target.name, "wagner");
  assert.equal(parseAs("money:receber", "quem ta me devendo", d).what, "receber");
  assert.equal(parseAs("go:finance", "x", d).view, "finance");
  assert.equal(parseAs("start_quote", "bora no 12", d).quoteId, 12);
  assert.equal(parseAs("expense", "abasteci 50 reais", d).amountCents, 5000);
  // toda ação da lista sabe ser lida
  for (const i of intents) assert.notEqual(parseAs(i.id, "teste 12 do wagner 50 reais amanhã às 8", d).kind, undefined, i.id);
  assert.equal(commandIntent(parseCommand("gastei 45 de shampoo", d)), "expense");
  assert.equal(commandIntent(parseCommand("conta de água de 90 vence dia 10", d)), "expense_pending");
});

test("banco: guarda, atualiza e esquece frases ensinadas; só o administrador", async () => {
  const { as, admin, other, call } = await createDatabase();
  const voice = (action, data = {}) => call("ms_voice", [action, JSON.stringify(data)], ["text", "jsonb"]);
  await as("anon"); await assert.rejects(voice("list"), /permission denied/);
  await as("authenticated", other); await assert.rejects(voice("list"), /administrador/);
  await as("authenticated", admin);
  await voice("learn", { phrase: "Bota no caderno", intent: "money:receber" });
  await voice("learn", { phrase: "bota no caderno", intent: "payment_in" });
  assert.deepEqual(await voice("list"), [{ phrase: "bota no caderno", intent: "payment_in" }]);
  await assert.rejects(voice("learn", { phrase: "x", intent: "drop table; --" }), /inválida/);
  await assert.rejects(voice("learn", { phrase: "", intent: "help" }), /frase/);
  await voice("forget", { phrase: "bota no caderno" });
  assert.deepEqual(await voice("list"), []);
});
