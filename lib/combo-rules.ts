// Sugestões no orçamento: "Combina bem com" e "pacote mais barato". Regras puras, usadas na tela e nos testes.
import type { QuoteDraft, QuoteItemDraft } from "./quote-calculator";

export type Combo = { id: number; triggerIds: number[]; suggestServiceId: number; reason: string; sort: number; active: boolean };
export type ComboConfig = { discountPercent: number; combos: Combo[] };
export type ComboSuggestion = { combo: Combo; priceCents: number; comboPriceCents: number };
export type PackageMatch = { packageId: number; name: string; packageCents: number; separateCents: number; savingCents: number };

/** Desconto de combo arredondado para baixo de 5 em 5 (R$ 200 com 10% → R$ 180; R$ 70 com 10% → R$ 60). */
export function comboPrice(priceCents: number, percent: number) {
  if (!percent) return priceCents;
  return Math.max(0, Math.floor(priceCents * (100 - percent) / 100 / 500) * 500);
}

const qty = (item: QuoteItemDraft) => /^\d+$/.test(item.quantity) ? Number(item.quantity) : 1;

/** Até 3 sugestões do que combina com o orçamento, sem repetir o que já está nele nem o que já vem incluso. */
export function comboSuggestions(input: {
  draftServiceIds: number[];
  config: ComboConfig;
  priceOf: (serviceId: number) => number | null;
  /** Serviços que já estão cobertos por algo do orçamento (ex.: cera já vem na Lavagem detalhada). */
  includedIds?: number[];
  dismissed?: number[];
  limit?: number;
}): ComboSuggestion[] {
  const inDraft = new Set(input.draftServiceIds);
  const skip = new Set([...(input.includedIds ?? []), ...input.draftServiceIds]);
  const out: ComboSuggestion[] = [];
  for (const combo of [...input.config.combos].filter((c) => c.active).sort((a, b) => a.sort - b.sort || a.id - b.id)) {
    if (input.dismissed?.includes(combo.id) || skip.has(combo.suggestServiceId)) continue;
    if (!combo.triggerIds.some((id) => inDraft.has(id))) continue;
    if (out.some((s) => s.combo.suggestServiceId === combo.suggestServiceId)) continue;
    const price = input.priceOf(combo.suggestServiceId);
    if (price === null) continue;
    out.push({ combo, priceCents: price, comboPriceCents: comboPrice(price, input.config.discountPercent) });
    if (out.length >= (input.limit ?? 3)) break;
  }
  return out;
}

/** Pacotes que o orçamento já forma com serviços avulsos e que sairiam mais baratos. */
export function packageMatches(draft: QuoteDraft, packages: { id: number; name: string; active: boolean; items: { serviceId: number; quantity: number }[] }[],
  packagePrice: (packageId: number) => number | null, servicePrice: (serviceId: number) => number | null): PackageMatch[] {
  const have = new Map<number, number>();
  for (const item of draft.items) if (item.catalogServiceId && !item.packageId) have.set(item.catalogServiceId, (have.get(item.catalogServiceId) ?? 0) + qty(item));
  const out: PackageMatch[] = [];
  for (const pkg of packages) {
    if (!pkg.active || pkg.items.length < 2) continue;
    if (!pkg.items.every((i) => (have.get(i.serviceId) ?? 0) >= i.quantity)) continue;
    const pc = packagePrice(pkg.id);
    const parts = pkg.items.map((i) => { const p = servicePrice(i.serviceId); return p === null ? null : p * i.quantity; });
    if (pc === null || parts.some((p) => p === null)) continue;
    const separate = parts.reduce<number>((s, p) => s + (p ?? 0), 0);
    if (pc < separate) out.push({ packageId: pkg.id, name: pkg.name, packageCents: pc, separateCents: separate, savingCents: separate - pc });
  }
  return out.sort((a, b) => b.savingCents - a.savingCents);
}

/** Tira do orçamento os serviços avulsos que o pacote substitui (só a quantidade do pacote). */
export function removePackageParts(draft: QuoteDraft, items: { serviceId: number; quantity: number }[]): QuoteDraft {
  const left = new Map(items.map((i) => [i.serviceId, i.quantity]));
  const rows: QuoteItemDraft[] = [];
  for (const item of draft.items) {
    const need = item.catalogServiceId && !item.packageId ? left.get(item.catalogServiceId) ?? 0 : 0;
    if (!need) { rows.push(item); continue; }
    const q = qty(item), take = Math.min(q, need);
    left.set(item.catalogServiceId!, need - take);
    if (q > take) rows.push({ ...item, quantity: String(q - take) });
  }
  return { ...draft, items: rows.length ? rows : [{ id: 0, description: "", quantity: "1", unitPrice: "" }] };
}
