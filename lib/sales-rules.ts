/* Preço por porte, pacotes e lembrete de retorno: regras puras, sem acesso ao banco.
   Os mesmos arredondamentos estão no banco (ms_size_price). */
import type { CatalogSegment } from "@/lib/gestao";
import type { QuoteDraft, QuoteItemDraft } from "@/lib/quote-calculator";
import type { Service } from "@/lib/service-catalog";

export type VehicleSize = "carro" | "suv" | "caminhonete";
export const vehicleSizes: VehicleSize[] = ["carro", "suv", "caminhonete"];
export const sizeLabels: Record<VehicleSize, string> = { carro: "Hatch / Sedã", suv: "SUV", caminhonete: "Caminhonete" };

export type SalesSettings = { suvPercent: number | string; pickupPercent: number | string; returnLeadDays: number; returnMessage: string };
export type ServicePackage = {
  id: number; name: string; description: string; active: boolean; position: number;
  priceCents: number | null; priceSuvCents: number | null; pricePickupCents: number | null;
  ownSuvCents: number | null; ownPickupCents: number | null;
  automotive: boolean; separateCents: number | null;
  items: { serviceId: number; name: string; quantity: number; active: boolean }[];
};
export type PricingData = { settings: SalesSettings; segments: Record<string, CatalogSegment>; packages: ServicePackage[] };
export type ReturnDue = { clientId: number; clientName: string; phone: string; serviceId: number; serviceName: string; lastDate: string; dueDate: string; returnDays: number; reminderStatus: string | null };

/** Arredonda para cima no próximo valor terminado em 0 ou 5 (R$ 5 em R$ 5). */
export function roundUp5(cents: number) { return Math.ceil(cents / 500) * 500; }

export function sizedPrice(base: number, own: number | null | undefined, size: VehicleSize, settings: Pick<SalesSettings, "suvPercent" | "pickupPercent">) {
  if (size === "carro") return base;
  if (own != null) return own;
  const percent = Number(size === "suv" ? settings.suvPercent : settings.pickupPercent) || 0;
  return roundUp5(Math.round(base * (100 + percent) / 100));
}

export function isAutomotive(service: Pick<Service, "category">, segments: Record<string, CatalogSegment>) {
  return (segments[service.category] ?? "automotiva") === "automotiva";
}

export function servicePriceFor(service: Service, size: VehicleSize, pricing: PricingData | null): number | null {
  if (service.priceCents === null) return null;
  if (!pricing || !isAutomotive(service, pricing.segments)) return service.priceCents;
  return sizedPrice(service.priceCents, size === "suv" ? service.priceSuvCents : service.pricePickupCents, size, pricing.settings);
}

export function packagePriceFor(pkg: ServicePackage, size: VehicleSize, settings: SalesSettings) {
  if (pkg.priceCents === null) return null;
  if (!pkg.automotive) return pkg.priceCents;
  return sizedPrice(pkg.priceCents, size === "suv" ? pkg.ownSuvCents : pkg.ownPickupCents, size, settings);
}

/** Soma dos serviços avulsos do pacote, no mesmo porte, para mostrar a economia. */
export function packageSeparateFor(pkg: ServicePackage, services: Service[], size: VehicleSize, pricing: PricingData) {
  let total = 0;
  for (const item of pkg.items) {
    const service = services.find((s) => s.id === item.serviceId);
    const price = service ? servicePriceFor(service, size, pricing) : null;
    if (price === null) return null;
    total += price * item.quantity;
  }
  return total;
}

export function packageIncludes(pkg: Pick<ServicePackage, "items">) {
  const names = pkg.items.map((item) => item.quantity > 1 ? `${item.quantity}× ${item.name}` : item.name);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names.join("");
}

export function packageDetails(pkg: ServicePackage) {
  return [`Inclui: ${packageIncludes(pkg)}.`, pkg.description.trim()].filter(Boolean).join(" ").slice(0, 500);
}

const money = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
const nextId = (items: QuoteItemDraft[]) => Math.max(-1, ...items.map((row) => row.id)) + 1;

export function addPackageToDraft(draft: QuoteDraft, pkg: ServicePackage, size: VehicleSize, settings: SalesSettings): QuoteDraft {
  const price = packagePriceFor(pkg, size, settings);
  if (price === null) throw new Error("Defina o preço deste pacote.");
  const existing = draft.items.find((item) => item.packageId === pkg.id);
  if (existing && /^\d+$/.test(existing.quantity) && Number(existing.quantity) < 1000) {
    return { ...draft, items: draft.items.map((item) => item.id === existing.id ? { ...item, quantity: String(Number(item.quantity) + 1) } : item) };
  }
  const empty = draft.items.find((item) => !item.description && !item.unitPrice);
  const item: QuoteItemDraft = { id: empty?.id ?? nextId(draft.items), description: pkg.name, quantity: "1", unitPrice: money(price), packageId: pkg.id, details: packageDetails(pkg) };
  return { ...draft, items: empty ? draft.items.map((row) => row.id === empty.id ? item : row) : [...draft.items, item] };
}

/** Troca o porte e atualiza o preço dos itens do catálogo e dos pacotes que dependem dele. */
export function repriceDraft(draft: QuoteDraft, size: VehicleSize, services: Service[], pricing: PricingData): QuoteDraft {
  return {
    ...draft,
    vehicleSize: size,
    items: draft.items.map((item) => {
      if (item.packageId) {
        const pkg = pricing.packages.find((p) => p.id === item.packageId);
        const price = pkg ? packagePriceFor(pkg, size, pricing.settings) : null;
        return price === null ? item : { ...item, unitPrice: money(price) };
      }
      if (item.catalogServiceId) {
        const service = services.find((s) => s.id === item.catalogServiceId);
        const price = service ? servicePriceFor(service, size, pricing) : null;
        return price === null ? item : { ...item, unitPrice: money(price) };
      }
      return item;
    }),
  };
}

/** "45 dias", "1 mês", "6 meses", "1 ano". */
export function elapsedLabel(days: number) {
  if (days >= 335) { const years = Math.round(days / 365); return years <= 1 ? "1 ano" : `${years} anos`; }
  if (days >= 55) { const months = Math.round(days / 30); return months === 1 ? "1 mês" : `${months} meses`; }
  if (days >= 28) return "1 mês";
  return `${days} dias`;
}

export function daysBetween(fromIso: string, to = new Date()) {
  const [y, m, d] = fromIso.slice(0, 10).split("-").map(Number);
  const from = Date.UTC(y, m - 1, d), today = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((today - from) / 86_400_000);
}

const lower = (name: string) => name.charAt(0).toLowerCase() + name.slice(1);
export function joinNames(names: string[]) {
  const list = names.map(lower);
  return list.length > 1 ? `${list.slice(0, -1).join(", ")} e ${list[list.length - 1]}` : list.join("");
}

/** Monta a mensagem de retorno: {nome}, {servicos} e {tempo}. */
export function returnMessage(template: string, client: string, services: string[], days: number) {
  const first = client.trim().split(/\s+/)[0] || client;
  return template.replaceAll("{nome}", first).replaceAll("{servicos}", joinNames(services)).replaceAll("{tempo}", elapsedLabel(days));
}

export function whatsappLink(phone: string, text: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** Agrupa os serviços vencidos por cliente: uma mensagem por pessoa. */
export function groupReturns(rows: ReturnDue[]) {
  const map = new Map<number, { clientId: number; clientName: string; phone: string; dueDate: string; lastDate: string; items: ReturnDue[] }>();
  for (const row of rows) {
    const group = map.get(row.clientId) ?? { clientId: row.clientId, clientName: row.clientName, phone: row.phone, dueDate: row.dueDate, lastDate: row.lastDate, items: [] };
    group.items.push(row);
    if (row.dueDate < group.dueDate) group.dueDate = row.dueDate;
    if (row.lastDate < group.lastDate) group.lastDate = row.lastDate;
    map.set(row.clientId, group);
  }
  return [...map.values()].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.clientName.localeCompare(b.clientName));
}
