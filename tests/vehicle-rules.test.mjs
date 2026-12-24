import assert from "node:assert/strict";
import test from "node:test";
import { cleanPlate, isPlate, parseVehicleText, suggestModels, vehicleSizeOf } from "../lib/vehicle-rules.ts";

test("um campo só vira marca, modelo, cor, ano e porte", () => {
  assert.deepEqual(parseVehicleText("onix prata 2020"), { brand: "Chevrolet", model: "Onix", version: "", year: "2020", color: "Prata", plate: "", size: "carro" });
  const t = parseVehicleText("vw t-cross 2022 cinza");
  assert.equal(t.brand, "Volkswagen"); assert.equal(t.model, "T-Cross"); assert.equal(t.size, "suv");
  assert.equal(parseVehicleText("hilux preta").size, "caminhonete");
  assert.equal(parseVehicleText("Onix Plus LT 1.0 branco").version, "LT 1.0");
  const p = parseVehicleText("Peugeot 2008 2021"); assert.equal(p.model, "2008"); assert.equal(p.year, "2021");
  assert.equal(parseVehicleText("Gol G5 abc1d23").plate, "ABC1D23");
  const x = parseVehicleText("Land Rover Defender"); assert.equal(x.brand, "Land Rover"); assert.equal(x.model, "Defender"); assert.equal(x.size, null);
  assert.equal(parseVehicleText("carro do sítio").model, "Carro do sítio");
});

test("placa, sugestões e porte de carro já cadastrado", () => {
  assert.equal(cleanPlate("abc-1d23"), "ABC1D23");
  assert.ok(isPlate("ABC1234")); assert.ok(isPlate("abc1d23")); assert.ok(!isPlate("AB12345"));
  assert.deepEqual(suggestModels("hil").map((m) => m.name), ["Hilux"]);
  assert.deepEqual(suggestModels("onix"), []);
  assert.equal(vehicleSizeOf({ brand: "Toyota", model: "SW4" }), "suv");
  assert.equal(vehicleSizeOf({ brand: "Marca B", model: "SUV Exemplo" }), null);
});
