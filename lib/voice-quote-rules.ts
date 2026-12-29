/* Orçamento por áudio: transforma o que foi falado ("seu Moacir, Hilux, detalhada com
   cristalização do para-brisa, dez de desconto") em cliente, carro, serviços e valores.
   Regras puras, sem banco e sem internet: o texto vem do reconhecimento de voz do celular. */
import { vehicleModels, vehicleSizeOf } from "./vehicle-rules.ts";
import { addCatalogService, emptyQuoteDraft, type QuoteDraft } from "./quote-calculator.ts";
import { addPackageToDraft } from "./sales-rules.ts";
import { servicePriceFor, packagePriceFor, type PricingData, type VehicleSize } from "./sales-rules.ts";
import type { Service } from "./service-catalog";

/* ------------------------------ texto ------------------------------ */
const numberWords: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500,
};

/** Sem acento, minúsculo, "para-brisa" junto, números por extenso viram dígitos ("vinte e cinco" → 25). */
export function normalizeSpeech(text: string) {
  let t = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  t = t.replace(/r\$\s*/g, " ").replace(/(\d+),(\d{2})/g, "$1.$2").replace(/(\d)\.(\d{3})\b/g, "$1$2");
  t = t.replace(/para[\s-]*brisas?/g, "parabrisa").replace(/porta[\s-]*malas/g, "portamalas").replace(/clay[\s-]*bar/g, "claybar");
  t = t.replace(/[^a-z0-9%.\s]/g, " ").replace(/\.(?!\d)/g, " ");
  // "lavagem externa e interna" / "por fora e por dentro" é o que precisa, não a Lavagem externa
  t = t.replace(/\b(lavagem\s+(geral\s+)?)?(externa\s+e\s+(a\s+)?interna|interna\s+e\s+(a\s+)?externa|por\s+fora\s+e\s+por\s+dentro|por\s+dentro\s+e\s+por\s+fora)\b/g, " externa interna ");
  const tokens = t.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (numberWords[tokens[i]] === undefined || (tokens[i] === "um" || tokens[i] === "uma") && !/^(real|reais|%|por)$/.test(tokens[i + 1] ?? "")) { out.push(tokens[i]); continue; }
    let value = numberWords[tokens[i]];
    while (tokens[i + 1] === "e" && numberWords[tokens[i + 2]] !== undefined && numberWords[tokens[i + 2]] < value) { value += numberWords[tokens[i + 2]]; i += 2; }
    out.push(String(value));
  }
  return out.join(" ");
}

const stop = new Set(["de", "do", "da", "dos", "das", "e", "com", "a", "o", "as", "os", "no", "na", "nos", "nas", "em", "um", "uma", "para", "pra", "pro", "por", "ao", "à"]);
/** Plural simples: "rodas" → "roda", "vidros" → "vidro", "plasticos" → "plastico". */
const stem = (w: string) => w.length > 4 && w.endsWith("es") && /(oes|aes)$/.test(w) ? w.slice(0, -3) + "ao" : w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w;
const contentWords = (text: string) => normalizeSpeech(text).split(" ").filter((w) => !stop.has(w)).map(stem);

/* --------------------------- apelidos --------------------------- */
/** Jeitos de falar cada serviço. Chave: parte do nome do serviço no catálogo. */
const builtinAliases: [RegExp, string[]][] = [
  [/^lavagem completa$/i, ["completa", "lavagem completa", "lavagem normal", "lavagem simples"]],
  [/^lavagem externa$/i, ["lavagem externa", "lavagem so por fora", "so externa", "lavagem por fora"]],
  [/^lavagem detalhada$/i, ["detalhada", "lavagem detalhada"]],
  [/^detalhada com prote/i, ["detalhada com protecao", "detalhada com cera protecao", "detalhada protecao", "detalhada com selante"]],
  [/cristaliza/i, ["cristalizacao", "cristalizacao parabrisa", "cristalizacao vidro", "repelente agua", "cristalizar parabrisa", "cristalizar vidro"]],
  [/descontamina.*pintura|clay/i, ["descontaminacao pintura", "descontaminar pintura", "claybar", "descontaminacao mecanica"]],
  [/descontamina.*vidro/i, ["descontaminacao vidro", "descontaminar vidro"]],
  [/higieniza.*bancos automotivos$/i, ["higienizacao banco", "higienizar banco", "lavar banco", "lavagem banco", "limpeza banco"]],
  [/higieniza.*interna/i, ["higienizacao interna", "higienizacao completa", "higienizar interior"]],
  [/^prote.*acabamento/i, ["cera protecao", "selante", "protecao e acabamento", "protecao"]],
  [/cera de manuten/i, ["cera manutencao", "cera liquida", "cera"]],
  [/revitaliza.*far/i, ["farol", "revitalizacao farol", "polir farol"]],
  [/revitaliza.*pl.stico/i, ["revitalizacao plastico", "revitalizar plastico", "plastico externo"]],
  [/oxi|oz.nio/i, ["ozonio", "oxisanitizacao", "oxi sanitizacao", "tirar cheiro", "tira cheiro", "tirar odor", "mau cheiro", "cheiro cigarro", "cheiro mofo", "cheiro"]],
  [/motor/i, ["motor", "limpeza motor", "lavar motor"]],
  [/teto/i, ["teto", "limpeza teto", "limpar teto"]],
  [/hidrata.*couro/i, ["hidratacao couro", "hidratar couro", "banco couro"]],
  [/piche/i, ["piche", "adesivo", "cola"]],
  [/pelos/i, ["pelo", "pelo cachorro", "pelo gato", "pelo animal"]],
  [/assoalho/i, ["assoalho", "chassi", "parte baixo", "embaixo carro", "parte inferior"]],
];

type Phrase = { words: string[]; serviceId?: number; packageId?: number };

/** Todas as frases que identificam serviços e combos: o nome e os apelidos. */
export function buildPhrases(services: Pick<Service, "id" | "name" | "active">[], packages: { id: number; name: string; active?: boolean }[] = []): Phrase[] {
  const list: Phrase[] = [];
  for (const s of services) {
    if (s.active === false) continue;
    const clean = s.name.replace(/\(.*?\)/g, " ");
    const names = new Set([s.name, clean]);
    for (const [re, aliases] of builtinAliases) if (re.test(s.name.trim())) aliases.forEach((a) => names.add(a));
    for (const n of names) { const words = contentWords(n); if (words.length) list.push({ words, serviceId: s.id }); }
  }
  for (const p of packages) {
    if (p.active === false) continue;
    const words = contentWords(p.name); if (words.length) list.push({ words, packageId: p.id });
  }
  return list;
}

/* ---------------------- o que o serviço cobre ---------------------- */
/** Partes do carro / trabalhos que aparecem tanto na fala quanto na descrição do serviço. */
const featureWords: [string, string, RegExp][] = [
  ["caixa_roda", "caixa de roda", /\bcaixas? (de |da |das )?rodas?\b/],
  ["rodas", "rodas e pneus", /\b(rodas?|pneus?|calotas?)\b/],
  ["externa", "parte de fora", /\b(externa|externo|por fora|carroceria|lataria|lado de fora)\b/],
  ["interna", "parte de dentro", /\b(interna|interno|interior|por dentro|aspiracao|aspirar|aspirad[ao]|aspirador|carpetes?|tapetes?)\b/],
  ["vidros", "vidros", /\bvidros?\b/],
  ["detalhes", "detalhes com pincel", /\b(pinceis|pincel|emblemas?|frisos?|grades?|frestas?|minuciosa|detalhes)\b/],
  ["bancos_lavagem", "lavagem dos bancos", /\b(lav(ar|agem|a) (d?os |d?o )?bancos?|higieniza\w* (d?os |d?o )?bancos?|extra(cao|tora)|bancos? lavad)/],
  ["teto", "teto", /\bteto\b/],
  ["motor", "motor", /\bmotor\b/],
  ["cera", "cera", /\bcera\b/],
  ["protecao", "cera de proteção", /\b(cera de protecao|selante|protecao (na |da )?pintura)\b/],
  ["plasticos", "plásticos", /\bplasticos?\b/],
  ["cintos", "cintos", /\bcintos?\b/],
  ["piche", "piche", /\bpiche\b/],
  ["portamalas", "porta-malas", /\bportamalas\b/],
  ["painel", "painel", /\b(painel|console)\b/],
];
export const featureLabel = Object.fromEntries(featureWords.map(([k, label]) => [k, label])) as Record<string, string>;

/** O básico de cada lavagem, mesmo que a descrição do catálogo esteja curta. */
const washBasics: [RegExp, string[]][] = [
  [/^lavagem externa$/i, ["externa", "rodas", "caixa_roda", "vidros"]],
  [/^lavagem completa$/i, ["externa", "interna", "rodas", "caixa_roda", "vidros", "painel", "portamalas"]],
  [/^lavagem detalhada$/i, ["externa", "interna", "rodas", "caixa_roda", "vidros", "painel", "portamalas", "detalhes", "plasticos", "cera"]],
  [/^detalhada com prote/i, ["externa", "interna", "rodas", "caixa_roda", "vidros", "painel", "portamalas", "detalhes", "plasticos", "cintos", "cera", "protecao"]],
];
/** O que o serviço cobre: o básico pelo nome + o que a descrição diz. */
export function serviceFeatures(s: Pick<Service, "name" | "description">) {
  const f = featuresOf(`${s.name}. ${s.description ?? ""}`);
  for (const [re, keys] of washBasics) if (re.test(s.name.trim())) keys.forEach((k) => f.add(k));
  return f;
}

/** O que um trecho de texto menciona. "Não inclui ..." é ignorado. */
export function featuresOf(text: string): Set<string> {
  const kept = text.split(/(?<=[.!?])\s+/).filter((s) => !/\bn[aã]o (inclui|vem|faz|tem)\b|^n[aã]o\b|j[aá] vem inclus/i.test(s.trim())).join(" ");
  let t = normalizeSpeech(kept);
  const found = new Set<string>();
  for (const [key, , re] of featureWords) {
    if (re.test(t)) { found.add(key); if (key === "caixa_roda") t = t.replace(new RegExp(re.source, "g"), " "); }
  }
  if (found.has("protecao")) found.add("cera");
  return found;
}

/* ---------------------------- resultado ---------------------------- */
export type VoiceItem = { serviceId?: number; packageId?: number; name: string; priceCents: number | null; reason: "falado" | "cobre" | "adicional"; covers?: string[] };
export type VoiceQuote = {
  transcript: string;
  client: { id: number; name: string } | null;
  clientOptions: { id: number; name: string }[];
  spokenName: string;
  vehicleId: number | null;
  vehicleModel: string;
  size: VehicleSize | null;
  items: VoiceItem[];
  /** Outra escolha que também cobre o que foi pedido (ex.: detalhada em vez de completa + teto). */
  alternative: { items: VoiceItem[]; totalCents: number } | null;
  discount: { type: "fixed" | "percent"; value: number } | null;
  extraCents: number;
  travelCents: number;
  /** O que foi pedido e nenhum serviço do catálogo cobre. */
  uncovered: string[];
};

type ClientLike = { id: number; name: string; vehicles: { id: number; brand?: string; model?: string }[] };

function findSpans(tokens: string[], phrase: string[], used: boolean[]) {
  const spans: number[][] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (used[i] || tokens[i] !== phrase[0]) continue;
    // as palavras da frase em ordem, com até 2 palavras soltas entre elas ("cristalização do para-brisa")
    const pos = [i]; let j = i;
    for (let k = 1; k < phrase.length; k++) {
      let found = -1;
      for (let m = j + 1; m <= j + 3 && m < tokens.length; m++) if (!used[m] && tokens[m] === phrase[k]) { found = m; break; }
      if (found < 0) break;
      pos.push(found); j = found;
    }
    if (pos.length === phrase.length) spans.push(pos);
  }
  return spans;
}

/** Valor em centavos de "10", "10.50", "25". */
const cents = (n: string) => Math.round(Number(n) * 100);

function readMoney(text: string) {
  let discount: VoiceQuote["discount"] = null, extraCents = 0, travelCents = 0;
  const pct = text.match(/(\d+(?:\.\d+)?)\s*(%|por cento)\s*(de )?desconto|desconto (de )?(\d+(?:\.\d+)?)\s*(%|por cento)/);
  if (pct) discount = { type: "percent", value: Math.round(Number(pct[1] ?? pct[5]) * 100) };
  else {
    const fixed = text.match(/(\d+(?:\.\d+)?)\s*(reais |real )?(de )?desconto|desconto (de |dando )?(\d+(?:\.\d+)?)/) ?? text.match(/(?:da|dar|dou|faco|faz|tira|tirar|abate|abater|descontar?)\s+(\d+(?:\.\d+)?)\s*(reais)?/);
    if (fixed) discount = { type: "fixed", value: cents(fixed[1] ?? fixed[5]) };
  }
  const travel = text.match(/(deslocamento|taxa de deslocamento|buscar e levar|leva e traz|busca e entrega)\s*(de )?(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(reais )?(de |do |para o |pro )?deslocamento/);
  if (travel) travelCents = cents(travel[3] ?? travel[4]);
  const extra = text.match(/(?:mais|adicional de|acrescenta|acrescentar|cobra|cobrar)\s+(\d+(?:\.\d+)?)\s*(reais)?(?! de desconto| desconto| de deslocamento| deslocamento)/);
  if (extra && !/desconto|deslocamento/.test(text.slice(extra.index ?? 0, (extra.index ?? 0) + extra[0].length + 30))) extraCents = cents(extra[1]);
  return { discount, extraCents, travelCents };
}

function findSize(text: string, tokens: string[]): { size: VehicleSize | null; model: string } {
  let best: { name: string; size: VehicleSize; len: number } | null = null;
  for (const m of vehicleModels) {
    const mw = normalizeSpeech(m.name).split(" ");
    for (let i = 0; i < tokens.length; i++) {
      if (tokens.slice(i, i + mw.length).join(" ") === mw.join(" ") || tokens[i] === mw.join("")) {
        if (!best || mw.join("").length > best.len) best = { name: m.name, size: m.size, len: mw.join("").length };
      }
    }
  }
  if (/\b(caminhonete|picape|pickup|pick up)\b/.test(text)) return { size: "caminhonete", model: best?.name ?? "" };
  if (/\bsuv\b/.test(text)) return { size: "suv", model: best?.name ?? "" };
  if (/\b(hatch|sedan|seda|carro pequeno|carro popular)\b/.test(text) && !best) return { size: "carro", model: "" };
  return best ? { size: best.size, model: best.name } : { size: null, model: "" };
}

function findClient(tokens: string[], clients: ClientLike[], skip: Set<number>) {
  const usable = tokens.map((t, i) => skip.has(i) ? "" : t);
  const scored = clients.map((c) => {
    const words = normalizeSpeech(c.name).split(" ").filter((w) => w.length > 2 && !stop.has(w));
    const hits = words.filter((w) => usable.includes(w));
    return { c, score: hits.length, first: words[0] && usable.includes(words[0]) ? 1 : 0 };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || b.first - a.first);
  if (!scored.length) return { client: null, options: [] as ClientLike[] };
  const top = scored.filter((x) => x.score === scored[0].score && x.first === scored[0].first).map((x) => x.c);
  return top.length === 1 ? { client: top[0], options: [] as ClientLike[] } : { client: null, options: top.slice(0, 5) };
}

/** Nome falado depois de "pro", "do seu", "cliente"... quando o cliente não está cadastrado. */
function spokenClientName(text: string) {
  const m = text.match(/\b(?:pro|pra|para o|para a|do|da|cliente|seu|dona|senhor|senhora)\s+(?:seu |dona |senhor |senhora |o |a )?([a-z]{3,})/);
  if (!m) return "";
  const bad = /^(cliente|carro|orcamento|servico|lavagem|detalhada|completa|externa|interna|precisa|quer|queria|chegou|esta|tem|que|vai|pediu|mandou|disse|falou|parabrisa|pintura|vidros?|bancos?|motor|teto|desconto|reais|deslocamento|carros?)$/;
  if (bad.test(m[1]) || vehicleModels.some((v) => normalizeSpeech(v.name).replace(/ /g, "") === m[1])) return "";
  return m[1][0].toUpperCase() + m[1].slice(1);
}

/** Menor custo que cobre tudo o que foi pedido: um serviço base (lavagem) + adicionais, se precisar. */
function cover(needs: Set<string>, services: Service[], size: VehicleSize, pricing: PricingData | null, haveBase: boolean, already: Set<number>) {
  const usable = services.filter((s) => s.active !== false && s.priceCents !== null && (!pricing || (pricing.segments[s.category] ?? "automotiva") === "automotiva") && !/carro protegido|renova/i.test(`${s.name} ${s.description ?? ""}`.slice(0, 60)) && !already.has(s.id));
  const info = usable.map((s) => ({ s, f: serviceFeatures(s), price: servicePriceFor(s, size, pricing) ?? s.priceCents ?? 0 }));
  const isBase = (f: Set<string>) => f.has("externa") || f.has("interna");
  const bases = info.filter((x) => isBase(x.f) && /lavagem|detalhada/i.test(x.s.name));
  const extras = info.filter((x) => !bases.includes(x));
  const baseKeys = ["externa", "interna", "rodas", "caixa_roda", "vidros", "painel", "portamalas", "detalhes"];
  const baseNeeds = [...needs].filter((n) => baseKeys.includes(n));
  const fillWith = (remaining: Set<string>) => {
    const picked: typeof info = []; const left = new Set(remaining);
    for (const need of remaining) {
      if (!left.has(need)) continue;
      const opt = extras.filter((x) => x.f.has(need)).sort((a, b) => a.price - b.price)[0];
      if (opt) { picked.push(opt); opt.f.forEach((k) => left.delete(k)); }
    }
    return { picked, left };
  };
  const plans: { base: (typeof info)[number] | null; picked: typeof info; left: Set<string>; total: number }[] = [];
  const baseNeeded = !haveBase && baseNeeds.length > 0;
  // a lavagem base tem que cobrir sozinha a parte de lavar (fora, dentro, rodas...); adicionais só completam o resto
  const okBases = bases.filter((b) => baseNeeds.every((n) => b.f.has(n)));
  const baseList = baseNeeded ? (okBases.length ? okBases : [...bases].sort((a, b) => baseNeeds.filter((n) => b.f.has(n)).length - baseNeeds.filter((n) => a.f.has(n)).length).slice(0, 1)) : [null];
  for (const base of baseList) {
    const remaining = new Set([...needs].filter((n) => !base?.f.has(n) && !(base && baseKeys.includes(n))));
    const { picked, left } = fillWith(remaining);
    if (base) baseNeeds.filter((n) => !base.f.has(n)).forEach((n) => left.add(n));
    plans.push({ base, picked, left, total: (base?.price ?? 0) + picked.reduce((a, x) => a + x.price, 0) });
  }
  plans.sort((a, b) => a.left.size - b.left.size || a.total - b.total);
  const toItems = (p: (typeof plans)[number]) => [
    ...(p.base ? [{ serviceId: p.base.s.id, name: p.base.s.name, priceCents: p.base.price, reason: "cobre" as const, covers: [...needs].filter((n) => p.base!.f.has(n)) }] : []),
    ...p.picked.map((x) => ({ serviceId: x.s.id, name: x.s.name, priceCents: x.price, reason: "adicional" as const, covers: [...needs].filter((n) => x.f.has(n)) })),
  ];
  const best = plans[0];
  const alt = plans.slice(1).find((p) => p.left.size === best.left.size && p.base && p.base !== best.base && p.picked.length < best.picked.length + 1 && p.total !== best.total);
  return { items: toItems(best), left: [...best.left], alternative: alt ? { items: toItems(alt), totalCents: alt.total } : null };
}

/** Lê a fala inteira e monta o orçamento. */
export function parseVoiceQuote(transcript: string, ctx: { services: Service[]; clients: ClientLike[]; pricing: PricingData | null; currentSize?: VehicleSize }): VoiceQuote {
  const text = normalizeSpeech(transcript);
  const rawTokens = text.split(" ").filter(Boolean);
  const keep = rawTokens.map((w, i) => ({ w: stem(w), i })).filter((x) => !stop.has(rawTokens[x.i]));
  const tokens = keep.map((x) => x.w);
  const used = tokens.map(() => false);

  const { size: spokenSize, model } = findSize(text, rawTokens);
  // cliente pelo nome; o carro dele, se falou o modelo ou se só tem um
  const { client, options } = findClient(rawTokens, ctx.clients, new Set());
  let vehicleId: number | null = null;
  if (client) {
    const own = model ? client.vehicles.find((v) => normalizeSpeech(`${v.model ?? ""}`).includes(normalizeSpeech(model))) : null;
    // falou um modelo que não é o carro cadastrado dele: não escolhe carro nenhum (o porte vem do modelo falado)
    vehicleId = own?.id ?? (!model && client.vehicles.length === 1 ? client.vehicles[0].id : null);
  }
  const ownSize = client && vehicleId ? vehicleSizeOf(client.vehicles.find((v) => v.id === vehicleId)) : null;
  const size: VehicleSize = spokenSize ?? ownSize ?? ctx.currentSize ?? "carro";

  // 1) serviços e combos falados pelo nome (a frase mais longa ganha)
  const phrases = buildPhrases(ctx.services, ctx.pricing?.packages ?? []).sort((a, b) => b.words.length - a.words.length || b.words.join("").length - a.words.join("").length);
  const items: VoiceItem[] = [];
  const named = new Set<number>();
  for (const p of phrases) {
    for (const span of findSpans(tokens, p.words, used)) {
      if (span.some((i) => used[i])) continue;
      span.forEach((i) => { used[i] = true; });
      if (p.serviceId && !named.has(p.serviceId)) {
        const s = ctx.services.find((x) => x.id === p.serviceId)!;
        named.add(s.id);
        items.push({ serviceId: s.id, name: s.name, priceCents: servicePriceFor(s, size, ctx.pricing), reason: "falado" });
      } else if (p.packageId && !items.some((x) => x.packageId === p.packageId)) {
        const pkg = ctx.pricing?.packages.find((x) => x.id === p.packageId);
        if (pkg) items.push({ packageId: pkg.id, name: pkg.name, priceCents: ctx.pricing ? packagePriceFor(pkg, size, ctx.pricing.settings) : pkg.priceCents, reason: "falado" });
      }
    }
  }
  // Detalhada com Proteção já inclui a detalhada e a cera de proteção
  const protectionCombo = items.find((x) => x.serviceId && /^detalhada com prote/i.test(x.name));
  const covered = new Set<string>();
  for (const it of items) {
    const s = ctx.services.find((x) => x.id === it.serviceId);
    if (s) serviceFeatures(s).forEach((f) => covered.add(f));
    if (it.packageId) ctx.pricing?.packages.find((p) => p.id === it.packageId)?.items.forEach((pi) => { const ps = ctx.services.find((x) => x.id === pi.serviceId); if (ps) serviceFeatures(ps).forEach((f) => covered.add(f)); });
  }
  const final = protectionCombo ? items.filter((x) => x === protectionCombo || !(x.serviceId && /^(lavagem detalhada|prote.*acabamento)$/i.test(x.name))) : items;

  // 2) o resto da fala: o que o cliente precisa ("caixa de roda, rodas, externa e interna")
  const usedRaw = new Set(keep.filter((_, k) => used[k]).map((x) => x.i));
  const leftover = rawTokens.filter((_, i) => !usedRaw.has(i)).join(" ");
  const needs = new Set([...featuresOf(leftover)].filter((f) => !covered.has(f)));
  if (needs.has("cera") && (covered.has("cera") || needs.has("protecao"))) needs.delete("cera");
  if (needs.has("detalhes") && covered.has("externa")) needs.delete("detalhes");
  let alternative: VoiceQuote["alternative"] = null, uncovered: string[] = [];
  if (needs.size) {
    const haveBase = final.some((x) => { const s = ctx.services.find((y) => y.id === x.serviceId); return Boolean(s && /lavagem|detalhada/i.test(s.name)); }) || final.some((x) => x.packageId);
    const r = cover(needs, ctx.services, size, ctx.pricing, haveBase, named);
    final.push(...r.items);
    uncovered = r.left.map((k) => featureLabel[k] ?? k);
    if (r.alternative) alternative = { items: [...final.filter((x) => x.reason === "falado"), ...r.alternative.items], totalCents: r.alternative.totalCents };
  }

  // a lavagem principal primeiro, como num orçamento feito à mão
  const isWash = (it: VoiceItem) => /^(lavagem|detalhada)/i.test(it.name) ? 0 : 1;
  final.sort((a, b) => isWash(a) - isWash(b));
  const money = readMoney(text);
  return {
    transcript: transcript.trim(), client: client ? { id: client.id, name: client.name } : null, clientOptions: options.map((c) => ({ id: c.id, name: c.name })),
    spokenName: client || options.length ? "" : spokenClientName(text), vehicleId, vehicleModel: model, size: spokenSize ?? ownSize, items: final, alternative, ...money, uncovered,
  };
}

const moneyText = (c: number) => (c / 100).toFixed(2).replace(".", ",");

/** Orçamento pronto para o formulário: itens do catálogo com o preço do porte, desconto e adicionais. */
export function voiceDraft(result: Pick<VoiceQuote, "items" | "size" | "discount" | "extraCents" | "travelCents">, services: Service[], pricing: PricingData | null): QuoteDraft {
  const size = result.size ?? "carro";
  let draft: QuoteDraft = { ...emptyQuoteDraft(), vehicleSize: size };
  for (const item of result.items) {
    if (item.packageId) {
      const pkg = pricing?.packages.find((p) => p.id === item.packageId);
      if (pkg && pricing) draft = addPackageToDraft(draft, pkg, size, pricing.settings);
      continue;
    }
    const s = services.find((x) => x.id === item.serviceId);
    if (!s || item.priceCents === null) continue;
    draft = addCatalogService(draft, { id: s.id, name: s.name, description: s.description, priceCents: item.priceCents });
  }
  if (result.discount) draft = { ...draft, discountType: result.discount.type, discountValue: moneyText(result.discount.value) };
  if (result.extraCents) draft = { ...draft, extra: moneyText(result.extraCents) };
  if (result.travelCents) draft = { ...draft, travel: moneyText(result.travelCents) };
  return draft;
}
