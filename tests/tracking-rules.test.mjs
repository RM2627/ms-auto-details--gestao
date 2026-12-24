import assert from "node:assert/strict";
import test from "node:test";
import { normalizeMessages, publicStepIndex, stageFor, trackingMessage } from "../lib/tracking-rules.ts";

test("mensagem do acompanhamento e etapas", () => {
  assert.equal(trackingMessage("Olá, {nome}! Seu {veiculo} está pronto! Valor: {valor}. Link: {link}", { client: "Maria Souza", vehicle: "Onix", link: "https://x/acompanhar/?t=1", amountCents: 12000 }),
    "Olá, Maria! Seu Onix está pronto! Valor: R$ 120,00. Link: https://x/acompanhar/?t=1");
  assert.equal(trackingMessage("Seu {veiculo} chegou.", { client: "A", vehicle: "", link: "", amountCents: 0 }), "Seu veículo chegou.");
  assert.equal(stageFor("aguardando"), null);
  assert.equal(stageFor("aguardando_finalizacao"), "em_execucao");
  assert.equal(stageFor("concluido"), "concluido");
  assert.equal(publicStepIndex("aguardando_finalizacao"), 2);
  assert.equal(publicStepIndex("entregue"), 4);
  assert.equal(normalizeMessages({ recebido: "R", emExecucao: "E", concluido: "P", entregue: "X" }).em_execucao, "E");
  assert.equal(trackingMessage(undefined, { client: "A", vehicle: "", link: "", amountCents: 0 }), "");
});
