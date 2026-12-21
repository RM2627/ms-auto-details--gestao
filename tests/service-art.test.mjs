import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { serviceArtName } from "../lib/service-art-rules.ts";

const cases = {
  "Lavagem externa": "lavagem-externa", "Limpeza interna": "limpeza-interna", "Lavagem completa": "lavagem-completa", "Lavagem detalhada": "lavagem-detalhada",
  "Proteção e acabamento": "protecao", "Higienização de bancos automotivos": "bancos-automotivos", "Revitalização de faróis": "farois",
  "Sofá 2 lugares": "sofa-2", "Sofá 3 lugares": "sofa-3", "Sofá 4 lugares": "sofa-4", "Sofá 5 lugares": "sofa-5", "Sofá de canto": "sofa-canto", "Sofá retrátil": "sofa-retratil", "Sofá modular": "sofa-modular", "Sofá-cama": "sofa-cama",
  "Higienização de poltrona": "poltrona", "Higienização de cadeira estofada": "cadeira", "Higienização de puff": "puff", "Higienização de banco estofado": "banco-estofado",
  "Higienização de colchão solteiro": "colchao-solteiro", "Higienização de colchão casal": "colchao-casal", "Higienização de colchão queen": "colchao-queen", "Higienização de colchão king": "colchao-king",
  "Higienização de almofadas": "almofadas", "Higienização de cabeceira estofada": "cabeceira", "Higienização de bancos automotivos avulsos": "bancos-avulsos",
  "Descontaminação mecânica da pintura (Clay Bar)": "clay-bar", "Hidratação de bancos de couro": "couro", "Cristalização de vidros (repelência à água)": "cristalizacao-vidros",
  "Higienização interna completa": "higienizacao-interna", "Impermeabilização de estofados": "impermeabilizacao", "Revitalização de plásticos externos": "plasticos",
  "Descontaminação de vidros": "vidros", "Limpeza técnica do assoalho e parte inferior do veículo": "assoalho", "Limpeza técnica do motor": "motor",
};

test("ilustração certa para cada serviço do catálogo", () => {
  for (const [name, art] of Object.entries(cases)) {
    assert.equal(serviceArtName(name), art, name);
    assert.ok(existsSync(new URL(`../public/servicos/${art}.svg`, import.meta.url)), `arquivo ${art}.svg`);
  }
  assert.equal(serviceArtName("Serviço novo qualquer", "Outros", "estofados"), "sofa-3");
  assert.equal(serviceArtName("Serviço novo qualquer", "Outros", "automotiva"), "lavagem-externa");
});
