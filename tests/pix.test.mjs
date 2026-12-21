import assert from "node:assert/strict";
import test from "node:test";
import { crc16, normalizePixKey, pixPayload } from "../lib/pix.ts";

test("Pix: exemplo oficial do Banco Central (chave aleatória, sem valor)", () => {
  const code = pixPayload({ key: "123e4567-e12b-12d1-a456-426655440000", name: "Fulano de Tal", city: "BRASILIA" });
  assert.equal(code, "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D");
});

test("Pix: valor, identificador e textos sem acento", () => {
  const code = pixPayload({ key: "+5587999998888", name: "MS Auto Details – Estética", city: "Petrolândia", amountCents: 35050, txid: "ORC-12" });
  assert.match(code, /5406350\.50/);
  assert.match(code, /5924MS Auto Details Estetica/);
  assert.match(code, /6011Petrolandia/);
  assert.match(code, /62090505ORC12/);
  assert.equal(code.slice(-4), crc16(code.slice(0, -4)));
});

test("Pix: padroniza e valida chaves", () => {
  assert.equal(normalizePixKey("telefone", "(87) 9 9999-8888"), "+5587999998888");
  assert.equal(normalizePixKey("cpf", "529.982.247-25"), "52998224725");
  assert.throws(() => normalizePixKey("cpf", "111.111.111-11"), /CPF inválido/);
  assert.equal(normalizePixKey("cnpj", "11.222.333/0001-81"), "11222333000181");
  assert.equal(normalizePixKey("email", " Contato@MS.com "), "contato@ms.com");
  assert.throws(() => normalizePixKey("aleatoria", "abc"), /aleatória inválida/);
  assert.throws(() => pixPayload({ key: "x", name: "", city: "Recife" }), /nome do recebedor/);
});
