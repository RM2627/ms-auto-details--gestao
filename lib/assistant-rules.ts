// Assistente de orçamento: "O cliente pediu algo a mais?".
// Para cada pedido diz se já está incluso, quanto custa como adicional e quando compensa trocar de serviço.
// Regras puras (sem banco), usadas na tela e nos testes.

export type AssistRequest = { id: number; label: string; hint: string; addonServiceId: number | null; includedIn: number[]; sort: number; active: boolean };
export type AssistUpgrade = { id: number; name: string; serviceIds: number[]; replaces: number[]; sort: number; active: boolean };
export type AssistConfig = { requests: AssistRequest[]; upgrades: AssistUpgrade[] };

export type RequestStatus =
  | { kind: "incluso"; request: AssistRequest; serviceId: number }
  | { kind: "adicional"; request: AssistRequest; serviceId: number; priceCents: number }
  | { kind: "sem_adicional"; request: AssistRequest };

export type UpgradeOption = {
  upgrade: AssistUpgrade;
  /** Quanto o orçamento sobe com a troca (serviços novos − serviços trocados + adicionais que ainda faltam). */
  extraCents: number;
  /** Adicionais que continuam necessários mesmo depois da troca. */
  stillAddons: { request: AssistRequest; serviceId: number; priceCents: number }[];
  /** Pedidos que nem a troca nem um adicional resolvem. */
  uncovered: AssistRequest[];
  /** Pedidos resolvidos pela troca (ficam inclusos). */
  covers: AssistRequest[];
  removes: number[];
  /** Sai mais barato que os adicionais e resolve pelo menos o mesmo. */
  cheaper: boolean;
  /** Resolve pedidos que nenhum adicional resolve (ex.: detalhes com pincel). Não quer dizer que é mais barato. */
  solvesMore: boolean;
};

export type Analysis = {
  statuses: RequestStatus[];
  addonsCents: number;
  addonMissing: AssistRequest[];
  options: UpgradeOption[];
  best: UpgradeOption | null;
};

/** Diferença máxima (em centavos) para ainda mostrar a troca como alternativa. */
export const UPGRADE_MARGIN_CENTS = 6000;

/** Mostra o assistente só quando o orçamento tem um serviço que pode ser trocado por outro mais completo. */
export function assistantApplies(draftServiceIds: number[], config: AssistConfig | null) {
  if (!config) return false;
  const bases = new Set(config.upgrades.filter((u) => u.active).flatMap((u) => u.replaces));
  return draftServiceIds.some((id) => bases.has(id));
}

export function analyzeRequests(input: {
  draftServiceIds: number[];
  selected: number[];
  config: AssistConfig;
  priceOf: (serviceId: number) => number | null;
}): Analysis {
  const { draftServiceIds, config, priceOf } = input;
  const inDraft = new Set(draftServiceIds);
  const requests = config.requests.filter((r) => r.active && input.selected.includes(r.id)).sort((a, b) => a.sort - b.sort || a.id - b.id);

  const statuses: RequestStatus[] = requests.map((request) => {
    const inc = request.includedIn.find((id) => inDraft.has(id));
    if (inc !== undefined) return { kind: "incluso", request, serviceId: inc };
    const price = request.addonServiceId !== null ? priceOf(request.addonServiceId) : null;
    if (request.addonServiceId !== null && price !== null && !inDraft.has(request.addonServiceId)) return { kind: "adicional", request, serviceId: request.addonServiceId, priceCents: price };
    if (request.addonServiceId !== null && inDraft.has(request.addonServiceId)) return { kind: "incluso", request, serviceId: request.addonServiceId };
    return { kind: "sem_adicional", request };
  });
  const pending = statuses.filter((s) => s.kind !== "incluso").map((s) => s.request);
  const addonsCents = statuses.reduce((sum, s) => sum + (s.kind === "adicional" ? s.priceCents : 0), 0);
  const addonMissing = statuses.filter((s) => s.kind === "sem_adicional").map((s) => s.request);

  const options: UpgradeOption[] = [];
  if (pending.length) {
    for (const upgrade of config.upgrades.filter((u) => u.active).sort((a, b) => a.sort - b.sort || a.id - b.id)) {
      const removes = upgrade.replaces.filter((id) => inDraft.has(id) && !upgrade.serviceIds.includes(id));
      const replacesSomething = upgrade.replaces.some((id) => inDraft.has(id));
      const adds = upgrade.serviceIds.filter((id) => !inDraft.has(id));
      if (!replacesSomething || adds.length === 0) continue;
      // Troca que só acrescenta os mesmos adicionais, sem tirar nada, é igual a "Pôr no orçamento": não mostra.
      if (removes.length === 0 && adds.every((id) => pending.some((r) => r.addonServiceId === id))) continue;
      const prices = [...adds, ...removes].map(priceOf);
      if (prices.some((p) => p === null)) continue;
      const after = new Set([...draftServiceIds.filter((id) => !removes.includes(id)), ...upgrade.serviceIds]);
      const covers: AssistRequest[] = [], uncovered: AssistRequest[] = [], stillAddons: UpgradeOption["stillAddons"] = [];
      for (const request of pending) {
        if (request.includedIn.some((id) => after.has(id)) || (request.addonServiceId !== null && upgrade.serviceIds.includes(request.addonServiceId))) { covers.push(request); continue; }
        const price = request.addonServiceId !== null ? priceOf(request.addonServiceId) : null;
        if (request.addonServiceId !== null && price !== null) stillAddons.push({ request, serviceId: request.addonServiceId, priceCents: price });
        else uncovered.push(request);
      }
      if (covers.length === 0) continue; // a troca não resolve nenhum pedido: não faz sentido oferecer
      const extraCents = adds.reduce((s, id) => s + priceOf(id)!, 0) - removes.reduce((s, id) => s + priceOf(id)!, 0) + stillAddons.reduce((s, a) => s + a.priceCents, 0);
      options.push({ upgrade, extraCents, stillAddons, uncovered, covers, removes, cheaper: false, solvesMore: false });
    }
  }
  // Mostra a troca se ela resolve algo que o adicional não resolve, se sai mais barata ou se custa só um pouco mais.
  const visible = options.filter((o) => o.uncovered.length < addonMissing.length || o.extraCents <= addonsCents + UPGRADE_MARGIN_CENTS)
    .map((o) => ({ ...o, cheaper: o.extraCents < addonsCents && o.uncovered.length <= addonMissing.length, solvesMore: o.uncovered.length < addonMissing.length }))
    .sort((a, b) => a.uncovered.length - b.uncovered.length || a.extraCents - b.extraCents);
  // "Mais em conta" só quando é de fato mais barata; a mais barata entre elas.
  const best = visible.filter((o) => o.cheaper).sort((a, b) => a.extraCents - b.extraCents)[0] ?? null;
  return { statuses, addonsCents, addonMissing, options: visible, best };
}

const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const joinPt = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names.join("");

/** Frase pronta para o cliente, com as duas opções. */
export function assistantMessage(analysis: Analysis, baseName: string, option: UpgradeOption | null, serviceName: (id: number) => string) {
  const extras = analysis.statuses.filter((s) => s.kind !== "incluso");
  if (!extras.length) return "";
  const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  const pela = (n: string) => n.replace(/^a /, "pela ").replace(/^o /, "pelo ");
  const parts = [`Na ${baseName} não ${extras.length > 1 ? "estão inclusos" : "está incluso"}: ${joinPt(extras.map((s) => lower(s.request.label)))}.`];
  const addons = analysis.statuses.filter((s): s is Extract<RequestStatus, { kind: "adicional" }> => s.kind === "adicional");
  if (addons.length) parts.push(`Podemos fazer como adicional por ${brl(analysis.addonsCents)}${addons.length > 1 ? ` (${addons.map((a) => `${lower(serviceName(a.serviceId))} ${brl(a.priceCents)}`).join(", ")})` : ""}, pelo tempo, produto e mão de obra a mais.`);
  if (option) {
    const save = addons.length && option.extraCents < analysis.addonsCents ? `, ${brl(analysis.addonsCents - option.extraCents)} a menos que os adicionais` : "";
    parts.push(`${addons.length ? "Ou o senhor pode" : "O senhor pode"} optar ${pela(option.upgrade.name)}, que já inclui ${option.covers.length === extras.length ? "tudo isso" : joinPt(option.covers.map((r) => lower(r.label)))}${option.stillAddons.length ? ` (${joinPt(option.stillAddons.map((a) => lower(a.request.label)))} continua como adicional)` : ""}${option.extraCents > 0 ? `, por mais ${brl(option.extraCents)} no total${save}` : option.extraCents < 0 ? `, e o orçamento ainda fica ${brl(-option.extraCents)} mais barato` : ", pelo mesmo valor"}.`);
  }
  return parts.join(" ").replace(/^./, (c) => c.toUpperCase());
}
