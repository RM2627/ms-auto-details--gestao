import assert from "node:assert/strict";
import test from "node:test";
import { clubRemaining, confirmMessage, whenLabel } from "../lib/loyalty-rules.ts";

test("mensagem de confirmação: hoje, amanhã ou dia; primeiro nome e serviço", () => {
  const now = new Date(2026, 11, 23, 10, 0);
  assert.equal(whenLabel("2026-12-23", now), "hoje");
  assert.equal(whenLabel("2026-12-24", now), "amanhã");
  assert.equal(whenLabel("2027-01-02", now), "no dia 02/01");
  assert.equal(confirmMessage("Olá, {nome}! Seu horário {quando} às {hora}: {servico}.", { client: "Maria Souza", date: "2026-12-24", time: "09:00:00", service: "1× Lavagem completa" }, now),
    "Olá, Maria! Seu horário amanhã às 09:00: lavagem completa.");
  assert.equal(confirmMessage("{servico}", { client: "A", date: "2026-12-24", time: "09:00", service: "1× Lavagem detalhada + 2× Sofá 3 lugares + 1× Revitalização de faróis" }, now),
    "lavagem detalhada, 2× sofá 3 lugares e revitalização de faróis");
});

test("clube: quanto ainda resta no mês", () => {
  const member = { items: [{ serviceId: 1, name: "Lavagem", quantity: 4, used: 3 }] };
  assert.equal(clubRemaining(member, 1), 1);
  assert.equal(clubRemaining(member, 1, 1), 0, "conta o que já está no orçamento");
  assert.equal(clubRemaining(member, 2), 0);
  assert.equal(clubRemaining(null, 1), 0);
});
