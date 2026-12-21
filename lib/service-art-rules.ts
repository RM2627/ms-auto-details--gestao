/* Escolha da ilustração padrão pelo nome do serviço (sem dependências, testável). */

const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Ordem importa: os termos mais específicos vêm primeiro. */
const RULES: [RegExp, string][] = [
  [/farol|farois/, "farois"],
  [/motor/, "motor"],
  [/assoalho|parte inferior|chassi/, "assoalho"],
  [/clay|descontaminacao mecanica|descontaminacao da pintura/, "clay-bar"],
  [/cristaliza|repelen/, "cristalizacao-vidros"],
  [/vidro|para-brisa|parabrisa/, "vidros"],
  [/plastico/, "plasticos"],
  [/couro/, "couro"],
  [/impermeabiliza/, "impermeabilizacao"],
  [/bancos automotivos avulsos/, "bancos-avulsos"],
  [/banco(s)? automotivo|banco(s)? do carro/, "bancos-automotivos"],
  [/higienizacao interna/, "higienizacao-interna"],
  [/interna|interior/, "limpeza-interna"],
  [/protecao|vitrifica|cera|selante|acabamento/, "protecao"],
  [/polimento|espelhamento/, "polimento"],
  [/detalhada|detalhamento/, "lavagem-detalhada"],
  [/lavagem completa|completa/, "lavagem-completa"],
  [/sofa de canto|canto/, "sofa-canto"],
  [/retratil|reclinavel/, "sofa-retratil"],
  [/modular/, "sofa-modular"],
  [/sofa-cama|sofa cama/, "sofa-cama"],
  [/sofa.*\b5\b|5 lugares/, "sofa-5"],
  [/sofa.*\b4\b|4 lugares/, "sofa-4"],
  [/sofa.*\b2\b|2 lugares/, "sofa-2"],
  [/sofa/, "sofa-3"],
  [/poltrona/, "poltrona"],
  [/cadeira/, "cadeira"],
  [/puff|pufe/, "puff"],
  [/banco estofado|banqueta/, "banco-estofado"],
  [/colchao.*king/, "colchao-king"],
  [/colchao.*queen/, "colchao-queen"],
  [/colchao.*(casal|duplo)/, "colchao-casal"],
  [/colchao|berco/, "colchao-solteiro"],
  [/almofada/, "almofadas"],
  [/cabeceira/, "cabeceira"],
  [/estofad/, "sofa-3"],
  [/lavagem|lava|externa|carro|veiculo|moto/, "lavagem-externa"],
];

/** Nome do arquivo da ilustração mais adequada ao serviço. */
export function serviceArtName(name: string, category = "", segment?: string | null) {
  const text = norm(`${name} ${category}`);
  for (const [re, file] of RULES) if (re.test(norm(name))) return file;
  for (const [re, file] of RULES) if (re.test(text)) return file;
  return segment === "estofados" ? "sofa-3" : "lavagem-externa";
}

