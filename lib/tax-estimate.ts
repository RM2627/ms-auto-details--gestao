/* Estimativa de impostos para o extrato do serviço, o balanço mensal e o preço com imposto embutido.
   É só uma ESTIMATIVA de apoio: a apuração oficial é do contador. Sem dependências (testável). */

export type Regime = "a_definir" | "mei" | "simples" | "outro";
export type SimplesBand = { ate: number; aliquota: number; deduzir: number }; // reais, %, reais
export type TaxSettings = { regime: Regime; meiDasCents: number; meiLimitCents: number; simplesTable: SimplesBand[]; tableLabel: string };
export type TaxContext = { month: string; monthReceivedCents: number; rbt12Cents: number; firstIncomeDate: string | null; yearReceivedCents: number };

const monthIndex = (ym: string) => { const [y, m] = ym.slice(0, 7).split("-").map(Number); return y * 12 + (m - 1); };

/** Receita bruta dos 12 meses anteriores, com a regra de empresa nova (média mensal × 12). */
export function effectiveRbt12(ctx: TaxContext): number {
  if (!ctx.firstIncomeDate) return ctx.monthReceivedCents * 12;
  const active = monthIndex(ctx.month) - monthIndex(ctx.firstIncomeDate);
  if (active <= 0) return ctx.monthReceivedCents * 12;
  if (active < 12) return Math.round((ctx.rbt12Cents / active) * 12);
  return ctx.rbt12Cents;
}

/** Alíquota efetiva do Simples em % = (RBT12 × nominal − parcela a deduzir) ÷ RBT12. */
export function simplesEffectiveRate(rbt12Cents: number, table: SimplesBand[]): { rate: number; band: number; overLimit: boolean } {
  const rbt12 = rbt12Cents / 100;
  const bands = [...table].sort((a, b) => a.ate - b.ate);
  if (!bands.length) return { rate: 0, band: 0, overLimit: false };
  if (rbt12 <= 0) return { rate: bands[0].aliquota, band: 1, overLimit: false };
  const idx = bands.findIndex((b) => rbt12 <= b.ate);
  const i = idx === -1 ? bands.length - 1 : idx;
  const b = bands[i];
  const rate = Math.max(0, ((rbt12 * b.aliquota) / 100 - b.deduzir) / rbt12) * 100;
  return { rate: Math.round(rate * 1000) / 1000, band: i + 1, overLimit: idx === -1 };
}

export type Estimate = { label: string; rate: number | null; taxCents: number; note: string };

/** Imposto estimado de um valor (um serviço ou o mês) para MEI e Simples. */
export function estimateTaxes(baseCents: number, ctx: TaxContext, s: TaxSettings, scope: "servico" | "mes", includedInMonth = true): { mei: Estimate; simples: Estimate; rbt12Cents: number; band: number; overLimit: boolean } {
  const rbt12 = effectiveRbt12(ctx);
  const { rate, band, overLimit } = simplesEffectiveRate(rbt12, s.simplesTable);
  // Serviço: parte do DAS proporcional ao que entrou no mês (somando este serviço, se ainda não foi recebido).
  const monthTotal = includedInMonth ? Math.max(ctx.monthReceivedCents, baseCents) : ctx.monthReceivedCents + baseCents;
  const meiTax = scope === "mes" ? s.meiDasCents : monthTotal > 0 ? Math.round((s.meiDasCents * baseCents) / monthTotal) : 0;
  return {
    mei: { label: "MEI", rate: null, taxCents: meiTax, note: scope === "mes" ? "Valor fixo do DAS do mês." : "Parte do DAS fixo do mês, proporcional ao que entrou no mês até agora." },
    simples: { label: "Simples Nacional", rate, taxCents: Math.round((baseCents * rate) / 100), note: `Alíquota efetiva estimada de ${rate.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% (faixa ${band}).` },
    rbt12Cents: rbt12, band, overLimit,
  };
}

/** Preço para que, depois do imposto de `ratePct`%, sobre `netCents`. Ex.: 10,5% e R$ 100 → R$ 111,74 (arredonda para cima). */
export function grossUp(netCents: number, ratePct: number): number {
  if (!(ratePct > 0)) return netCents;
  if (ratePct >= 100) throw new Error("Alíquota inválida.");
  return Math.ceil(netCents / (1 - ratePct / 100));
}
