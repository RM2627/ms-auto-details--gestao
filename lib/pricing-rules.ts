/* Precificação pelo tempo: quanto vale a hora, preço sugerido, termômetro do orçamento e o que o sistema aprende com as OS. */

export type PricingSettings = {
  fixedCostsCents: number;
  salaryCents: number;
  equipmentCents: number;
  productiveHours: number;
  marginPercent: number;
  /** Taxa da maquininha em centésimos de %: 3,5% = 350. */
  cardFeeHundredths: number;
  suvTimePercent: number;
  pickupTimePercent: number;
};
export type VehicleSize = "carro" | "suv" | "caminhonete";
export type PricedService = {
  id: number; name: string; category: string; priceCents: number | null;
  priceSuvCents?: number | null; pricePickupCents?: number | null;
  estimatedMinutes?: number | null; productCostCents?: number | null; active?: boolean;
};
export type PricingJob = {
  id: number; date: string; status: string; amountCents: number; realMinutes: number | null;
  productCostCents: number; otherCostCents: number; vehicleSize?: string | null;
  items: { serviceId: number; quantity: number; unitPriceCents: number }[];
};
export type Band = "abaixo" | "pouco" | "saudavel";

export const DEFAULT_PRICING: PricingSettings = { fixedCostsCents: 0, salaryCents: 0, equipmentCents: 0, productiveHours: 120, marginPercent: 30, cardFeeHundredths: 0, suvTimePercent: 20, pickupTimePercent: 35 };
export const TIME_STEPS = [15, 30, 60] as const;
export const EXTRA_TIME_LABEL = "Serviço adicional";
const EXTRA_TIME_DETAIL = /^Tempo extra de mão de obra: (\d{1,4}) min/;

/** Preço sempre terminando em 0 ou 5 reais, arredondando para cima. */
export function roundUp5(cents: number) {
  if (cents <= 0) return 0;
  return Math.ceil(cents / 500) * 500;
}

/** Custo da hora: custos fixos + o que você quer tirar + desgaste, divididos pelas horas trabalhadas em carro. */
export function hourCostCents(s: PricingSettings) {
  if (!s.productiveHours) return 0;
  return Math.round((s.fixedCostsCents + s.salaryCents + s.equipmentCents) / s.productiveHours);
}
export function isConfigured(s: PricingSettings) {
  return hourCostCents(s) > 0;
}

export function sizeFactor(size: VehicleSize | string | null | undefined, s: PricingSettings) {
  if (size === "suv") return 1 + s.suvTimePercent / 100;
  if (size === "caminhonete") return 1 + s.pickupTimePercent / 100;
  return 1;
}
export function minutesFor(baseMinutes: number, size: VehicleSize | string | null | undefined, s: PricingSettings) {
  return Math.round(baseMinutes * sizeFactor(size, s));
}

/** Quanto do preço sobra depois do lucro desejado e da taxa da maquininha (nunca menos de 10%). */
function keepShare(s: PricingSettings) {
  return Math.max(0.1, 1 - s.marginPercent / 100 - s.cardFeeHundredths / 10_000);
}

export type PriceBreakdown = { minutes: number; laborCents: number; productCents: number; costCents: number; suggestedCents: number };

/** A conta aberta: tempo × hora + produtos = custo; custo ÷ (1 − lucro − taxa) = preço sugerido. */
export function priceBreakdown(minutes: number, productCents: number, s: PricingSettings): PriceBreakdown {
  const laborCents = Math.round(hourCostCents(s) * minutes / 60);
  const costCents = laborCents + productCents;
  return { minutes, laborCents, productCents, costCents, suggestedCents: roundUp5(costCents / keepShare(s)) };
}

/** 🔴 abaixo do custo · 🟡 paga a conta, lucra pouco · 🟢 preço saudável. */
export function bandFor(priceCents: number, b: Pick<PriceBreakdown, "costCents" | "suggestedCents">): Band {
  if (priceCents < b.costCents) return "abaixo";
  if (priceCents < b.suggestedCents - 500) return "pouco";
  return "saudavel";
}
export const BAND_TEXT: Record<Band, string> = { abaixo: "Abaixo do custo", pouco: "Paga a conta, lucra pouco", saudavel: "Preço saudável" };

/** Valor da mão de obra extra (botões +15 min, +30 min, +1h), já com lucro e taxa, terminando em 0 ou 5. */
export function extraTimePriceCents(minutes: number, s: PricingSettings) {
  return priceBreakdown(minutes, 0, s).suggestedCents;
}
export function extraTimeDetail(minutes: number) {
  return `Tempo extra de mão de obra: ${minutes} min`;
}
export function extraTimeMinutes(details?: string | null) {
  const m = (details ?? "").match(EXTRA_TIME_DETAIL);
  return m ? Number(m[1]) : 0;
}
export function formatMinutes(minutes: number) {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h}h${String(r).padStart(2, "0")}` : `${h}h`;
}

export type QuoteHealthItem = { serviceId?: number; quantity: number; unitPriceCents: number; details?: string };
export type QuoteHealth = {
  minutes: number; productCents: number; feeCents: number; earnedCents: number;
  perHourCents: number; costCents: number; band: Band; missing: string[]; hourCents: number;
};

/** Termômetro do orçamento: quanto você ganha por hora neste serviço. */
export function quoteHealth({ items, totalCents, size, services, settings }: {
  items: QuoteHealthItem[]; totalCents: number; size: VehicleSize; services: PricedService[]; settings: PricingSettings;
}): QuoteHealth | null {
  const byId = new Map(services.map((s) => [s.id, s]));
  let base = 0, extra = 0, productCents = 0;
  const missing: string[] = [];
  for (const item of items) {
    const q = Math.max(1, item.quantity || 1);
    const extraMin = extraTimeMinutes(item.details);
    if (extraMin) { extra += extraMin * q; continue; }
    if (!item.serviceId) continue;
    const s = byId.get(item.serviceId);
    if (!s) continue;
    if (s.estimatedMinutes) base += s.estimatedMinutes * q; else missing.push(s.name);
    productCents += (s.productCostCents ?? 0) * q;
  }
  const minutes = minutesFor(base, size, settings) + extra;
  if (!minutes || !isConfigured(settings)) return null;
  const hourCents = hourCostCents(settings);
  const feeCents = Math.round(totalCents * settings.cardFeeHundredths / 10_000);
  const earnedCents = totalCents - productCents - feeCents;
  const b = priceBreakdown(minutes, productCents, settings);
  return {
    minutes, productCents, feeCents, earnedCents, hourCents,
    perHourCents: Math.round(earnedCents * 60 / minutes),
    costCents: b.costCents, band: bandFor(totalCents, b), missing,
  };
}

/** Divide o tempo e os custos de um serviço feito entre os itens, pelo tempo estimado de cada um (ou pelo preço). */
export function splitJob(job: PricingJob, services: Map<number, PricedService>) {
  const parts = job.items.map((i) => {
    const s = services.get(i.serviceId);
    const est = s?.estimatedMinutes ?? 0;
    return { ...i, weightTime: est * i.quantity, weightPrice: i.unitPriceCents * i.quantity };
  });
  const totalTime = parts.reduce((a, p) => a + p.weightTime, 0);
  const totalPrice = parts.reduce((a, p) => a + p.weightPrice, 0);
  const useTime = totalTime > 0 && parts.every((p) => p.weightTime > 0);
  const totalWeight = useTime ? totalTime : totalPrice;
  // Desconto, deslocamento e adicionais: o valor recebido é dividido na mesma proporção dos itens.
  const scale = totalPrice > 0 ? job.amountCents / totalPrice : 0;
  return parts.map((p) => {
    const share = totalWeight > 0 ? (useTime ? p.weightTime : p.weightPrice) / totalWeight : 1 / Math.max(1, parts.length);
    return {
      serviceId: p.serviceId, quantity: p.quantity, share,
      revenueCents: Math.round(p.weightPrice * scale),
      realMinutes: job.realMinutes == null ? null : job.realMinutes * share,
      productCostCents: job.productCostCents * share,
      otherCostCents: job.otherCostCents * share,
    };
  });
}

export type ServiceLearning = { serviceId: number; realSamples: number; realMinutes: number | null; productSamples: number; productCostCents: number | null };

/** O que o sistema aprendeu: tempo real médio (em carro de porte normal) e gasto médio de produto por serviço. */
export function learnFromJobs(jobs: PricingJob[], services: PricedService[], settings: PricingSettings): Map<number, ServiceLearning> {
  const byId = new Map(services.map((s) => [s.id, s]));
  const acc = new Map<number, { t: number; tn: number; p: number; pn: number }>();
  for (const job of jobs) {
    if (!job.items.length) continue;
    const factor = sizeFactor(job.vehicleSize, settings);
    for (const part of splitJob(job, byId)) {
      const a = acc.get(part.serviceId) ?? { t: 0, tn: 0, p: 0, pn: 0 };
      if (part.realMinutes != null) { a.t += part.realMinutes / factor; a.tn += part.quantity; }
      if (job.productCostCents > 0) { a.p += part.productCostCents; a.pn += part.quantity; }
      acc.set(part.serviceId, a);
    }
  }
  const out = new Map<number, ServiceLearning>();
  for (const [id, a] of acc) out.set(id, {
    serviceId: id, realSamples: a.tn, realMinutes: a.tn ? Math.round(a.t / a.tn) : null,
    productSamples: a.pn, productCostCents: a.pn ? Math.round(a.p / a.pn) : null,
  });
  return out;
}

/** Aviso quando o tempo real passa muito do estimado (ou fica bem abaixo). Pede pelo menos 2 serviços medidos. */
export function timeWarning(estimated: number | null | undefined, l: ServiceLearning | undefined) {
  if (!l || l.realMinutes == null || l.realSamples < 2) return null;
  if (!estimated) return { kind: "sem" as const, realMinutes: l.realMinutes };
  const diff = l.realMinutes - estimated;
  if (Math.abs(diff) < 15 || Math.abs(diff) / estimated < 0.2) return null;
  return { kind: diff > 0 ? "mais" as const : "menos" as const, realMinutes: l.realMinutes };
}

export type RankingRow = { serviceId: number; name: string; count: number; revenueCents: number; costCents: number; minutes: number; measured: boolean; perHourCents: number };

/** Ranking do período: quanto cada serviço deixa por hora (recebido − produtos − custos, pelo tempo). */
export function ranking(jobs: PricingJob[], services: PricedService[], settings: PricingSettings): RankingRow[] {
  const byId = new Map(services.map((s) => [s.id, s]));
  const rows = new Map<number, RankingRow & { measuredMin: number }>();
  for (const job of jobs) {
    for (const part of splitJob(job, byId)) {
      const s = byId.get(part.serviceId);
      if (!s) continue;
      const estimated = s.estimatedMinutes ? minutesFor(s.estimatedMinutes, job.vehicleSize, settings) * part.quantity : 0;
      const minutes = part.realMinutes ?? estimated;
      if (!minutes) continue;
      const r = rows.get(s.id) ?? { serviceId: s.id, name: s.name, count: 0, revenueCents: 0, costCents: 0, minutes: 0, measured: false, perHourCents: 0, measuredMin: 0 };
      r.count += part.quantity;
      r.revenueCents += part.revenueCents;
      r.costCents += Math.round(part.productCostCents + part.otherCostCents);
      r.minutes += minutes;
      if (part.realMinutes != null) r.measuredMin += minutes;
      rows.set(s.id, r);
    }
  }
  return [...rows.values()].map(({ measuredMin, ...r }) => ({
    ...r, minutes: Math.round(r.minutes), measured: measuredMin >= r.minutes / 2,
    perHourCents: Math.round((r.revenueCents - r.costCents) * 60 / r.minutes),
  })).sort((a, b) => b.perHourCents - a.perHourCents);
}

/** Linha da revisão do catálogo: preço atual × sugerido para cada porte. */
export function reviewRow(s: PricedService, settings: PricingSettings, learned?: ServiceLearning) {
  const minutes = s.estimatedMinutes ?? null;
  if (!minutes) return null;
  const product = s.productCostCents ?? learned?.productCostCents ?? 0;
  const sizes: { size: VehicleSize; current: number | null }[] = [
    { size: "carro", current: s.priceCents },
    { size: "suv", current: s.priceSuvCents ?? null },
    { size: "caminhonete", current: s.pricePickupCents ?? null },
  ];
  return sizes.map(({ size, current }) => {
    const b = priceBreakdown(minutesFor(minutes, size, settings), product, settings);
    return { size, current, ...b, band: current == null ? null : bandFor(current, b) };
  });
}
