import { camelize, rpc } from "@/lib/api-client";
import { DEFAULT_PRICING, type PricedService, type PricingJob, type PricingSettings } from "./pricing-rules";
export * from "./pricing-rules";

export async function pricingCall<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_pricing", { p_action: action, p_data: data })) as T;
}

export type PricingConfig = { settings: PricingSettings; fixedCostsHintCents: number; monthsWithExpenses: number; services: PricedService[] };

const num = (v: unknown, d = 0) => (v === null || v === undefined || v === "" ? d : Number(v));
const opt = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

export async function loadPricingConfig(): Promise<PricingConfig> {
  const raw = await pricingCall<{ settings: Record<string, unknown>; fixedCostsHintCents: number; monthsWithExpenses: number; services: Record<string, unknown>[] }>("config");
  const s = raw.settings ?? {};
  const settings = Object.fromEntries(Object.entries(DEFAULT_PRICING).map(([k, d]) => [k, num(s[k], d)])) as PricingSettings;
  return {
    settings, fixedCostsHintCents: num(raw.fixedCostsHintCents), monthsWithExpenses: num(raw.monthsWithExpenses),
    services: raw.services.map((x) => ({ id: Number(x.id), name: String(x.name), category: String(x.category), priceCents: opt(x.priceCents), priceSuvCents: opt(x.priceSuvCents), pricePickupCents: opt(x.pricePickupCents), estimatedMinutes: opt(x.estimatedMinutes), productCostCents: opt(x.productCostCents), active: x.active !== false })),
  };
}

export async function loadPricingJobs(months = 3): Promise<PricingJob[]> {
  const raw = await pricingCall<Record<string, unknown>[]>("jobs", { months: String(months) });
  return raw.map((j) => ({
    id: Number(j.id), date: String(j.date), status: String(j.status), amountCents: num(j.amountCents), realMinutes: opt(j.realMinutes),
    productCostCents: num(j.productCostCents), otherCostCents: num(j.otherCostCents), vehicleSize: (j.vehicleSize as string | null) ?? null,
    items: ((j.items as Record<string, unknown>[]) ?? []).map((i) => ({ serviceId: Number(i.serviceId), quantity: num(i.quantity, 1), unitPriceCents: num(i.unitPriceCents) })),
  }));
}
