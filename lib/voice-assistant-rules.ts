/* Assistente da MS por voz: entende o pedido falado e diz o que fazer (sem banco, sem internet).
   "inicia a OS do orçamento 5", "finaliza o carro do pátio", "o que eu tenho amanhã?"... */
import { cleanPlate } from "./vehicle-rules.ts";
import { carTextFromSpeech, findPhone, findPlate, isColorWord, isModelWord, normalizeSpeech, prettyName } from "./voice-quote-rules.ts";

export type OsStep = "recebido" | "em_execucao" | "concluido" | "entregue";
export type Target = { osNumber?: number; quoteId?: number; name?: string; plate?: string };
/** Quem: nome, placa ou telefone falados. */
export type Who = { name: string; plate: string; phone: string };
export type Period = "hoje" | "ontem" | "semana" | "mes" | "mes_passado";
export type Command =
  | { kind: "start_quote"; quoteId: number }
  | { kind: "os_step"; to: OsStep; alsoStart?: boolean; target: Target }
  | { kind: "agenda"; date: string; label: string }
  | { kind: "money"; what: "recebido" | "receber" | "despesas" | "resultado" | "pagar"; period: Period }
  | { kind: "go"; view: string; label: string; params?: Record<string, string | number> }
  | { kind: "quote"; text: string }
  | { kind: "client_find"; who: Who; carText: string }
  | { kind: "client_new"; who: Who; carText: string }
  | { kind: "vehicle_new"; who: Who; carText: string }
  | { kind: "client_contact"; who: Who; whatsapp: boolean }
  | { kind: "schedule_new"; text: string; date: string; dateLabel: string; time: string }
  | { kind: "schedule_move"; who: Who; date: string; dateLabel: string; time: string }
  | { kind: "schedule_cancel"; who: Who; date: string }
  | { kind: "schedule_confirm"; who: Who; date: string }
  | { kind: "payment_in"; who: Who; amountCents: number | null; method: string }
  | { kind: "sale"; who: Who; count: number; service: string; unitCents: number | null; date: string; dateLabel: string; method: string; paid: boolean }
  | { kind: "expense"; description: string; category: string; amountCents: number; method: string; pending: boolean; date: string }
  | { kind: "bill_paid"; description: string; method: string }
  | { kind: "pix"; who: Who; amountCents: number | null; quoteId: number | null }
  | { kind: "os_note"; target: Target; note: "observacao" | "ocorrencia" | "reclamacao" | "garantia"; text: string }
  | { kind: "quote_action"; quoteId: number; action: "approve" | "refuse" | "send" | "pdf" | "open" }
  | { kind: "stock_in"; product: string; quantity: number; unit: "ml" | "g" | "un"; costCents: number; method: string }
  | { kind: "inspection_new"; who: Who }
  | { kind: "help" }
  | { kind: "unknown"; text: string };

const weekdays = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "hoje", "amanhã", "depois de amanhã", "sábado", "dia 30" → data (a partir de hoje). */
export function spokenDate(text: string, today: Date): { date: string; label: string } | null {
  const t = ` ${text} `;
  const plus = (n: number) => { const d = new Date(today); d.setDate(d.getDate() + n); return d; };
  if (/ depois de amanha /.test(t)) return { date: iso(plus(2)), label: "depois de amanhã" };
  if (/ amanha /.test(t)) return { date: iso(plus(1)), label: "amanhã" };
  if (/ hoje /.test(t)) return { date: iso(today), label: "hoje" };
  if (/ ontem /.test(t)) return { date: iso(plus(-1)), label: "ontem" };
  const wd = weekdays.findIndex((w) => new RegExp(` ${w}( feira)? `).test(t));
  if (wd >= 0) { const n = (wd - today.getDay() + 7) % 7; return { date: iso(plus(n)), label: n === 0 ? "hoje" : weekdays[wd].replace("terca", "terça").replace("sabado", "sábado") + (wd > 0 && wd < 6 ? "-feira" : "") }; }
  const day = t.match(/ dia (\d{1,2})(?: de (\w+))? /);
  if (day) {
    const months = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
    const m = day[2] ? months.indexOf(day[2]) : -1;
    const d = new Date(today.getFullYear(), m >= 0 ? m : today.getMonth(), Number(day[1]));
    if (d < new Date(today.getFullYear(), today.getMonth(), today.getDate())) d.setMonth(d.getMonth() + (m >= 0 ? 12 : 1));
    return { date: iso(d), label: `dia ${Number(day[1])}` };
  }
  return null;
}

const screens: [RegExp, string, string, Record<string, string | number>?][] = [
  [/\b(painel|inicio|tela inicial)\b/, "overview", "Painel"],
  [/\bagenda\b/, "agenda", "Agenda"],
  [/\borcamentos? (aguardando|pendentes?)\b/, "quotes", "Orçamentos"],
  [/\borcamentos\b/, "quotes", "Orçamentos"],
  [/\bcalculadora\b/, "calculator", "Calculadora"],
  [/\b(ordens? de servico|os abertas|as os|patio)\b/, "workorders", "Ordens de serviço"],
  [/\bcarro protegido|programa\b/, "program", "Carro Protegido"],
  [/\bvistorias?\b/, "inspections", "Vistorias"],
  [/\bclientes\b/, "clients", "Clientes e veículos"],
  [/\b(catalogo|servicos cadastrados|tabela de precos?)\b/, "services", "Catálogo de serviços"],
  [/\b(estoque|produtos)\b/, "products", "Produtos e estoque"],
  [/\b(financeiro|relatorios?|contas a pagar)\b/, "finance", "Relatórios e contas"],
  [/\bprecificacao\b/, "pricing", "Precificação"],
  [/\bbalanco\b/, "balance", "Balanço mensal"],
  [/\bganhos\b/, "incomes", "Ganhos"],
  [/\bdespesas\b/, "expenses", "Despesas"],
  [/\bnotas? fiscais?\b/, "invoices", "Notas fiscais"],
  [/\bconfiguracoes\b/, "settings", "Configurações"],
];

/** Quem é o carro/serviço de que se fala: "OS 12", "orçamento 5", "do Moacir", "placa MOA 1C23". */
function readTarget(text: string, tokens: string[]): Target {
  const target: Target = {};
  const os = text.match(/\b(?:os|ordem de servico|ordem)\s*(?:numero|n|no)?\s*(\d{1,6})\b/);
  if (os) target.osNumber = Number(os[1]);
  const q = text.match(/\borcamento\s*(?:numero|n|no)?\s*(\d{1,6})\b/);
  if (q) target.quoteId = Number(q[1]);
  const plate = findPlate(tokens).plate;
  if (plate) target.plate = plate;
  const who = text.match(/\b(?:do|da|de|pro|pra|cliente)\s+(?:seu |dona |senhor |senhora |o |a )?([a-z]{2,}(?: (?:da|de|do|dos|das) [a-z]{2,}| [a-z]{3,})?)/);
  const bad = /^(carro|servico|patio|orcamento|os|ordem|cliente|hoje|amanha|agora|momento|vez|lavagem|placa|pix|dinheiro|cartao|que|uma|um)\b/;
  if (who && !bad.test(who[1])) target.name = who[1].split(" ").filter((w, i) => i === 0 || !/^(que|ta|esta|ficou|pronto|ja|pode|e)$/.test(w)).join(" ").split(/ (?:que|ta|esta|ficou|pronto|ja|pode|e)\b/)[0];
  return target;
}

/* ----------------------------- clientes ----------------------------- */
// Palavras de comando e enchimento: o que sobra é o nome ("procura o cliente Wagner" → Wagner).
const filler = new Set(("cliente clientes procura procurar procure busca buscar busque acha achar ache encontra encontrar encontre pesquisa pesquisar pesquise " +
  "localiza localizar abre abrir abra mostra mostrar mostre ver veja olha olhar ficha cadastro cadastros cadastra cadastrar cadastre registra registrar registre " +
  "adiciona adicionar adicione inclui incluir inclua coloca colocar bota botar salva salvar novo nova tem existe ja ta esta sistema " +
  "no na nos nas do da de dos das o a os as e um uma qual quem eh dono proprietario seu senhor senhora sr sra " +
  "telefone fone numero zap whatsapp wpp contato celular liga ligar ligue chama chamar manda mandar mande envia enviar mensagem msg " +
  "pro pra para com que por favor ai la aqui me meu minha mais outro outra carro carros veiculo veiculos moto placa ano cor dele dela deles " +
  "chamado chamada nome se sobre dados info informacao informacoes pessoa nao sim tudo bem oi ola claude assistente agora hoje " +
  "em execucao orcamento os servico lavagem esse essa este esta isso algum alguma alguem dona bom boa dia tarde noite obrigado obrigada valeu teste certo beleza tchau " +
  "remarca remarcar remarque reagenda reagendar cancela cancelar cancele desmarca desmarcar desmarque confirma confirmar confirme confirmou vem vir vai mais " +
  "recebi recebido pagou pago paguei acertou quitou caiu fez mandou gera gerar gere cobra cobrar cobranca pix reais real conto dinheiro cartao " +
  "agenda agendar agende marca marcar marque reserva reservar horario horarios atendimento marcado pras pelas umas as " +
  "amanha ontem depois segunda terca quarta quinta sexta sabado domingo feira dia meia manha noite meio " +
  "anota anotar anote observacao ocorrencia reclamou reclamacao garantia vistoria fazer faz inicia iniciar comeca comecar lanca lancar lance deixa deixar bora vamos ta to tava").split(" "));

/** Nome falado depois de tirar comando, placa, telefone e carro (até 4 palavras, aceitando "da", "dos"...). */
export function nameFromSpeech(transcript: string): string {
  const text = normalizeSpeech(transcript), tokens = text.split(" ").filter(Boolean);
  const skip = new Set([...findPlate(tokens).idx, ...findPhone(tokens).idx]);
  let words: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    const nameLike = !skip.has(i) && /^[a-z]{2,}$/.test(w) && !filler.has(w) && !isModelWord(w) && !isColorWord(w);
    const link = /^(de|da|do|dos|das)$/.test(w) && words.length > 0 && /^[a-z]{3,}$/.test(tokens[i + 1] ?? "") && !filler.has(tokens[i + 1]) && !isModelWord(tokens[i + 1]);
    if (nameLike || link) { words.push(w); if (words.length >= 5) break; continue; }
    if (words.length && !/^(de|da|do|dos|das)$/.test(w)) break;
  }
  while (words.length && /^(de|da|do|dos|das)$/.test(words[words.length - 1])) words = words.slice(0, -1);
  return words.length ? prettyName(words, transcript) : "";
}

/** Placa falada fora do formato ("placa 00101"): guarda do jeito que veio, para você corrigir no cadastro. */
function plateSaid(tokens: string[]) {
  const i = tokens.indexOf("placa");
  if (i < 0) return "";
  let acc = "";
  for (let j = i + 1; j < tokens.length && acc.length < 7; j++) { if (!/^[a-z0-9]{1,7}$/.test(tokens[j]) || (acc && /^[a-z]{4,}$/.test(tokens[j]))) break; acc += tokens[j]; }
  return acc.toUpperCase().slice(0, 8);
}

function whoOf(transcript: string): Who {
  const tokens = normalizeSpeech(transcript).split(" ").filter(Boolean);
  return { name: nameFromSpeech(transcript), plate: findPlate(tokens).plate || plateSaid(tokens), phone: findPhone(tokens).phone };
}

/* ------------------------- hora, valor, forma ------------------------- */
/** "às 8", "8 e meia", "14h", "2 da tarde", "meio dia", "8:30" → "08:30". */
export function spokenTime(text: string): string {
  const t = ` ${text} `;
  if (/ meio dia /.test(t)) return / meio dia e meia /.test(t) ? "12:30" : "12:00";
  const m = t.match(/ (?:as|pras|para as|pelas|umas|por volta das) (\d{1,2})(?:[:h.](\d{2})| e (meia|\d{1,2}))?(?: (?:horas?|h))?(?: da (manha|tarde|noite))? /)
    ?? t.match(/ (\d{1,2})(?:[:h](\d{2})?| horas?)(?: e (meia|\d{1,2}))?(?: da (manha|tarde|noite))? /)
    ?? t.match(/ (\d{1,2})(?:[:h.](\d{2}))?(?: e (meia))? da (manha|tarde|noite) /);
  if (!m) return "";
  let h = Number(m[1]);
  const min = m[2] ?? (m[3] === "meia" ? "30" : m[3] && /^\d+$/.test(m[3]) ? m[3] : "0");
  const part = m[4] ?? "";
  if ((part === "tarde" || part === "noite") && h < 12) h += 12;
  else if (!part && h >= 1 && h <= 6) h += 12; // "às 2" num lava-jato é de tarde
  if (h > 23 || Number(min) > 59) return "";
  return `${String(h).padStart(2, "0")}:${String(Number(min) || 0).padStart(2, "0")}`;
}

/** Primeiro valor em reais da fala ("80", "80 reais", "45.50"). Ignora telefone, placa, ano, data e hora. */
export function spokenMoney(text: string): number | null {
  const t = ` ${text} `
    .replace(/ (?:as|pras|pelas|umas) \d{1,2}(?:[:h.]\d{2})?(?: e (?:meia|\d{1,2}))?(?: (?:horas?|h))? /g, " ")
    .replace(/ \d{1,2}(?:[:h]\d{2}| horas?) /g, " ").replace(/ dia \d{1,2} /g, " ").replace(/ (?:19|20)\d{2} /g, " ");
  const m = t.match(/ (\d+(?:\.\d{1,2})?) (?:reais|real|conto|contos|pila) /)
    ?? t.match(/ (?:de|por|foi|deu|custou|paguei|gastei|recebi|pagou|valor|cobra|cobrar|total|me deu|mandou|caiu|acertou|quitou|deixou|abasteci|recebido) (\d+(?:\.\d{1,2})?) /);
  if (!m) return null;
  const v = Math.round(Number(m[1]) * 100);
  return v > 0 && v <= 100_000_000 ? v : null;
}

export function spokenMethod(text: string): string {
  return /\bpix\b/.test(text) ? "pix" : /\b(dinheiro|especie|cash)\b/.test(text) ? "dinheiro" : /\b(cartao|credito|debito|maquininha)\b/.test(text) ? "cartao" : /\b(transferencia|ted)\b/.test(text) ? "transferencia" : "";
}

const expenseCategories: [RegExp, string][] = [
  [/\b(shampoo|cera|produtos?|apc|desengraxante|pretinho|silicone|microfibra|panos?|esponja|escova|pincel|limpador|selante|aromatizante|toalha|luva|vitrificador|revitalizador|hidratante)\b/, "Produtos"],
  [/\b(lavadora|aspirador|extratora|politriz|compressor|mangueira|equipamento|maquina|ferramenta|lixadeira)\b/, "Equipamentos"],
  [/\b(gasolina|combustivel|diesel|etanol|alcool|posto)\b/, "Combustível"],
  [/\b(propaganda|anuncio|marketing|panfleto|instagram|impulsionar|impulsionamento|banner)\b/, "Marketing"],
  [/\b(conserto|manutencao|reparo|pedreiro|eletricista|encanador|reforma)\b/, "Manutenção"],
  [/\b(ajudante|diaria|lanche|almoco|ajuda de custo)\b/, "Ajuda de custo"],
];
export function expenseCategory(text: string) { return expenseCategories.find(([re]) => re.test(text))?.[1] ?? "Outros"; }

const notWhat = /^(pix|dinheiro|cartao|reais|real|hoje|ontem|amanha|despesa|gasto|valor|conta|um|uma|o|a)$/;
/** O que foi comprado/pago: "45 de shampoo" → "Shampoo"; "conta de energia" → "Conta de energia". */
export function expenseDescription(text: string) {
  const conta = text.match(/\bconta (?:de |da |do )?([a-z]+)/);
  if (conta) return `Conta de ${conta[1]}`;
  const words = text.split(" ");
  for (let i = 0; i < words.length; i++) {
    if (!/^(de|com|em|no|na|um|uma)$/.test(words[i])) continue;
    const w = words[i + 1] ?? "";
    if (!/^[a-z]{3,}$/.test(w) || notWhat.test(w)) continue;
    const next = words[i + 2] ?? "";
    const two = /^[a-z]{4,}$/.test(next) && !/^(no|na|pix|dinheiro|cartao|hoje|ontem|que|reais|real|pra|para|e|por|vence)$/.test(next) && expenseCategory(next) === expenseCategory(w) ? ` ${next}` : "";
    return (w + two)[0].toUpperCase() + (w + two).slice(1);
  }
  const cat = expenseCategory(text);
  return cat === "Outros" ? "Despesa" : cat;
}

/** Devolve os acentos das palavras como foram ditas ("Conta de agua" → "Conta de água"). */
function withAccents(text: string, original: string) {
  const orig = new Map<string, string>();
  for (const w of original.split(/[^\p{L}]+/u).filter(Boolean)) { const n = normalizeSpeech(w); if (!orig.has(n)) orig.set(n, w.toLowerCase()); }
  const out = text.split(" ").map((w) => orig.get(normalizeSpeech(w)) ?? w).join(" ");
  return out[0].toUpperCase() + out.slice(1);
}

/** Lê a fala e devolve um pedido. Quando não parece nenhum comando, é orçamento (se tiver serviço) ou "não entendi". */
const countWords: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, quinze: 15, vinte: 20 };
const saleThings = "lavagens?|carros?|servicos?|polimentos?|higienizac(?:ao|oes)|cristalizac(?:ao|oes)|vitrificac(?:ao|oes)|motos?|sofas?|colchoes?|colchao|detalhadas?|completas?";
/** "lança 3 lavagens simples de 50 reais de ontem" → serviço feito (uma receita por carro). */
export function parseSale(transcript: string, today = new Date()): Extract<Command, { kind: "sale" }> {
  const text = normalizeSpeech(transcript);
  const cm = text.match(new RegExp(`\\b(\\d{1,2}|${Object.keys(countWords).join("|")})\\s+(?:${saleThings})\\b`));
  const count = cm ? Math.min(30, Math.max(1, /^\d+$/.test(cm[1]) ? Number(cm[1]) : countWords[cm[1]])) : 1;
  const when = spokenDate(text, today) ?? { date: iso(today), label: "hoje" };
  const rest = text.replace(cm?.[0] ?? "\u0000", " ").replace(/\bdia \d{1,2}\b/g, " ");
  let money = spokenMoney(rest);
  if (!money) { const n = rest.match(/\b(\d{2,5}(?:\.\d{1,2})?)\b/); if (n) money = Math.round(Number(n[1]) * 100); }
  if (money && count > 1 && /\b(total|no total|ao todo|tudo)\b/.test(text) && !/\b(cada|cada um|por carro|cada carro)\b/.test(text)) money = Math.round(money / count);
  const paid = !/\b(fiado|a receber|vai pagar|nao pagou|nao pagaram|ainda nao (pagou|pagaram)|paga depois|pagar depois|pendente|deve|devendo)\b/.test(text);
  const service = text
    .replace(/\b(lanca|lancar|lance|lancei|lanco|registra|registrar|registre|registrei|bota|coloca|fiz|fizemos|lavei|lavamos|fechei|mais)\b/g, " ")
    .replace(/\b(no|na|pro|pra|para o|para a) (caixa|sistema|financeiro)\b/g, " ")
    .replace(/\b(de|a|por|com|valor|cada|um|por carro|total|ao todo|foi|todas?|todos?|os|as|o|a|e|que|eu|no|na|em)\b/g, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(reais|real|conto|contos|pila)?\b/g, " ")
    .replace(/\b(hoje|ontem|anteontem|amanha|dia|segunda|terca|quarta|quinta|sexta|sabado|domingo|feira|passad[oa])\b/g, " ")
    .replace(/\b(pix|dinheiro|cartao|credito|debito|especie|transferencia|fiado|receber|pagou|pago|pagos|recebido|recebidos|pendente|carros?)\b/g, " ")
    .replace(new RegExp(`\\b(${Object.keys(countWords).join("|")})\\b`, "g"), " ")
    .replace(/\b(do|da|dos|das) [a-z]+.*$/, " ")
    .replace(/\s+/g, " ").trim()
    .replace(/\b(lavagens)\b/, "lavagem").replace(/\b(servicos)\b/, "servico").replace(/\b(simples|completas|detalhadas|externas)\b/, (w) => w.replace(/s$/, "").replace(/^simple$/, "simples"));
  const name = withAccents(service || "lavagem", transcript);
  const whoText = (transcript.match(/\b(?:do|da|pro|pra|para o|para a)\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ú]+(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÀ-ú]+)?)/) ?? [])[1] ?? "";
  return { kind: "sale", who: { name: whoText, plate: "", phone: "" }, count, service: name.charAt(0).toUpperCase() + name.slice(1), unitCents: money, date: when.date, dateLabel: when.label, method: spokenMethod(text) || "pix", paid };
}

export function parseCommand(transcript: string, today = new Date(), looksLikeQuote: (text: string) => boolean = () => false): Command {
  const text = normalizeSpeech(transcript);
  const tokens = text.split(" ").filter(Boolean);
  const has = (re: RegExp) => re.test(text);

  // dinheiro: perguntas (quanto recebi, a receber, despesas, resultado)
  if (has(/\b(quanto|qual|como|mostra|ver)\b/) && has(/\b(recebi|recebido|entrou|ganhei|faturei|faturamento|ganhos?|a receber|receber|devendo|devem|gastei|despesas?|gastos?|lucro|resultado|sobrou|saldo|caixa|contas? a pagar|pagar|ta o mes|esta o mes)\b/)) {
    const period: Period = has(/\bhoje\b/) ? "hoje" : has(/\bontem\b/) ? "ontem" : has(/\bsemana\b/) ? "semana" : has(/\bmes passado\b/) ? "mes_passado" : has(/\bmes\b/) ? "mes" : "hoje";
    const what = has(/\b(a receber|devendo|devem|falta receber)\b/) ? "receber" : has(/\bcontas? a pagar|tenho (pra|para) pagar\b/) ? "pagar" : has(/\b(gastei|despesas?|gastos?)\b/) ? "despesas" : has(/\b(lucro|resultado|sobrou|saldo|como (ta|esta) o mes)\b/) ? "resultado" : "recebido";
    return { kind: "money", what, period: what === "resultado" && period === "hoje" && !has(/\bhoje\b/) ? "mes" : period };
  }

  // agenda do dia
  if (has(/\b(o que (eu )?tenho|que eu tenho|agenda (de|do|da|pra|para)|quem (vem|esta marcado|ta marcado)|horarios? (livres?|marcados?)|tem horario|compromissos?|marcado (pra|para))\b/)) {
    const d = spokenDate(text, today) ?? { date: iso(today), label: "hoje" };
    return { kind: "agenda", ...d };
  }

  if (has(/\b(o que (voce|vc) (sabe|faz|consegue)|ajuda|como (eu )?uso|quais (os )?comandos|o que eu posso (pedir|falar))\b/)) return { kind: "help" };

  // ações num orçamento pelo número
  const quoteRef = text.match(/\borcamento\s*(?:numero|n|no)?\s*(\d{1,6})\b/);
  if (quoteRef) {
    const id = Number(quoteRef[1]);
    if (has(/\b(recusa|recusar|recusou|recuse|nao quis|desistiu|reprova)\b/)) return { kind: "quote_action", quoteId: id, action: "refuse" };
    if (has(/\bpix\b/)) return { kind: "pix", who: { name: "", plate: "", phone: "" }, amountCents: null, quoteId: id };
    if (has(/\b(manda|mandar|mande|envia|enviar|envie|compartilha|passa)\b/)) return { kind: "quote_action", quoteId: id, action: "send" };
    if (has(/\b(pdf|documento|imprime|imprimir)\b/)) return { kind: "quote_action", quoteId: id, action: "pdf" };
    if (has(/\b(aprova|aprovar|aprovou|aprovado|fechou|fechado)\b/) && !has(/\b(comeca|comecar|inicia|iniciar|executa|ja vou|os)\b/)) return { kind: "quote_action", quoteId: id, action: "approve" };
    if (has(/\b(mostra|ver|veja|como (ta|esta)|qual)\b/) && !has(/\b(os|ordem|inicia|comeca)\b/)) return { kind: "quote_action", quoteId: id, action: "open" };
  }

  // iniciar a OS de um orçamento: "inicia a OS do orçamento 5", "começa o orçamento 12"
  const quoteNo = text.match(/\borcamento\s*(?:numero|n|no)?\s*(\d{1,6})\b/);
  if (quoteNo && has(/\b(inicia|iniciar|inicie|comeca|comecar|comece|abre|abrir|abra|bota|botar|coloca|colocar|executa|executar|aprova|aprovar|aprovou|pode comecar|vamos comecar|da inicio)\b/)) return { kind: "start_quote", quoteId: Number(quoteNo[1]) };

  // agenda: marcar, remarcar, cancelar, confirmar
  const when = spokenDate(text, today), at = spokenTime(text);
  if (has(/\b(remarca|remarcar|remarque|reagenda|reagendar|muda o horario|mudar o horario|troca o horario|passa o horario)\b/) && (when || at)) {
    return { kind: "schedule_move", who: whoOf(transcript), date: when?.date ?? "", dateLabel: when?.label ?? "", time: at };
  }
  if (has(/\b(cancela|cancelar|cancele|desmarca|desmarcar|desmarque|nao vem mais|nao vai vir|nao vai mais vir)\b/) && has(/\b(horario|agendamento|agenda|marcado|atendimento|vem|vir|desmarca|desmarcar|desmarque)\b/)) return { kind: "schedule_cancel", who: whoOf(transcript), date: when?.date ?? "" };
  if (has(/\b(confirma|confirmar|confirmou|confirme)\b/) && has(/\b(horario|agendamento|vem|vir|marcado|atendimento|confirmou)\b/)) return { kind: "schedule_confirm", who: whoOf(transcript), date: when?.date ?? "" };
  if (has(/\b(agenda|agendar|agende|marca|marcar|marque|reserva|reservar)\b/) && (when || at) && !has(/\b(o que|quem|tem horario|como esta|ta a agenda)\b/)) {
    const d = when ?? { date: iso(today), label: "hoje" };
    return { kind: "schedule_new", text: transcript, date: d.date, dateLabel: d.label, time: at };
  }

  // estoque: "chegou 5 litros de shampoo, paguei 80"
  const amount = spokenMoney(text), method = spokenMethod(text);
  const qty = text.match(/\b(\d+(?:\.\d+)?) ?(litros?|ml|mililitros?|galao|galoes|kg|quilos?|gramas?|unidades?|frascos?|potes?|pacotes?|caixas?|rolos?)\b/);
  if (qty && has(/\b(chegou|chegaram|comprei|entrada|entrou|repus|repor|reposicao|estoque)\b/)) {
    const n = Number(qty[1]), u = qty[2];
    const [quantity, unit]: [number, "ml" | "g" | "un"] = /^litros?$/.test(u) ? [n * 1000, "ml"] : /^(galao|galoes)$/.test(u) ? [n * 5000, "ml"] : /^(ml|mililitros?)$/.test(u) ? [n, "ml"] : /^(kg|quilos?)$/.test(u) ? [n * 1000, "g"] : /^gramas?$/.test(u) ? [n, "g"] : [n, "un"];
    const after = text.slice((qty.index ?? 0) + qty[0].length).replace(/^\s*(de|do|da)\s+/, "");
    const product = after.split(" ").filter(Boolean).slice(0, 3).join(" ").replace(/ (no|na|por|pix|dinheiro|cartao|paguei|que|e|custou|foi|deu|de \d).*$/, "").replace(/ \d.*$/, "");
    const cost = spokenMoney(text.replace(qty[0], " ")) ?? 0;
    return { kind: "stock_in", product, quantity: Math.round(quantity), unit, costCents: cost, method: method || "pix" };
  }

  // serviço feito: "lança 3 lavagens simples de 50 de ontem", "lavei 2 carros hoje, 75 cada no pix"
  if (has(/\b(lanca|lancar|lance|lancei|lanco|registra|registrar|registre|registrei|fiz|fizemos|lavei|lavamos)\b/) && has(new RegExp(`\\b(${saleThings}|lavagem|servico|higienizacao|polimento|simples)\\b`)) && !has(/\b(despesa|gastei|gasto|conta de|paguei|comprei|orcamento|agenda|agendar)\b/)) {
    return parseSale(transcript, today);
  }

  // dinheiro que entrou
  if (has(/\b(recebi|recebido|me pagou|pagou|acertou|quitou|caiu (o|um) pix|fez o pix|mandou o pix)\b/) && !has(/\b(recebi o carro|recebi a |chegou o carro|paguei)\b/) && (amount || has(/\b(pagou|acertou|quitou|me pagou)\b/))) {
    return { kind: "payment_in", who: whoOf(transcript.replace(/\b(pix|dinheiro|cart[aã]o|reais|real)\b/gi, " ")), amountCents: amount, method: method || "pix" };
  }
  // despesas e contas
  if (has(/\b(paguei|pago|quitei)\b/) && has(/\bconta\b/) && !amount) return { kind: "bill_paid", description: withAccents(expenseDescription(text), transcript), method: method || "pix" };
  if (has(/\b(gastei|gasto|paguei|comprei|despesa|conta de|conta da|conta do|vence|vencendo|a pagar|tenho que pagar|boleto)\b/) && amount) {
    const pending = has(/\b(vence|vencendo|a pagar|tenho que pagar|vou pagar|pra pagar|para pagar|boleto)\b/) && !has(/\b(paguei|pago|gastei)\b/);
    return { kind: "expense", description: withAccents(expenseDescription(text), transcript), category: expenseCategory(text), amountCents: amount, method: method || "pix", pending, date: pending && when ? when.date : iso(today) };
  }
  if (has(/\bpix\b/) && has(/\b(gera|gerar|gere|manda|mandar|mande|cobra|cobrar|cobranca|faz|fazer|cria|criar|envia|enviar|qr)\b/)) return { kind: "pix", who: whoOf(transcript.replace(/\bpix\b/gi, " ")), amountCents: amount, quoteId: null };

  // anotar na OS: "anota na OS do Moacir: risco na porta traseira"
  const noteWord = text.match(/\b(anota|anotar|anote|observacao|ocorrencia|reclamou|reclamacao|garantia)\b/);
  if (noteWord) {
    const kindNote = /ocorrencia/.test(noteWord[1]) ? "ocorrencia" as const : /reclam/.test(noteWord[1]) ? "reclamacao" as const : /garantia/.test(noteWord[1]) ? "garantia" as const : "observacao" as const;
    const rest = transcript.replace(/^.*?\b(anota|anotar|anote|observa[cç][aã]o|ocorr[eê]ncia|reclamou|reclama[cç][aã]o|garantia)\b\s*(que\s|:)?\s*/i, "");
    const body = rest.replace(/^(na|no|da|do)\s+(os|ordem de servi[cç]o|carro|servi[cç]o)(\s+(n[uú]mero\s+)?\d+)?(\s+d[oa]\s+(seu\s+|dona\s+)?[\p{L}]+)?\s*[:,.-]?\s*/iu, "").trim();
    const before = body ? transcript.slice(0, Math.max(0, transcript.lastIndexOf(body))) : transcript;
    const target = readTarget(normalizeSpeech(before), normalizeSpeech(before).split(" ").filter(Boolean));
    const nm = nameFromSpeech(before);
    if (!target.osNumber && !target.quoteId && !target.plate) target.name = nm ? normalizeSpeech(nm) : undefined;
    if (!target.name) delete target.name;
    return { kind: "os_note", target, note: kindNote, text: body };
  }

  if (has(/\bvistoria\b/) && has(/\b(nova|novo|faz|fazer|abre|abrir|comeca|comecar|inicia|iniciar|cria|criar|registra|registrar)\b/)) return { kind: "inspection_new", who: whoOf(transcript.replace(/vistoria/gi, " ")) };

  // cadastrar cliente ou carro
  const register = has(/\b(cadastra|cadastrar|cadastre|cadastro novo|novo cadastro|registra|registrar|registre|adiciona|adicionar|adicione|novo cliente|nova cliente|cliente novo|cliente nova)\b/)
    || (has(/\b(inclui|incluir|salva|salvar|cria|criar|coloca|colocar|bota|botar)\b/) && (has(/\b(cliente|carro|veiculo|moto|telefone|placa|contato|cadastro)\b/) || Boolean(carTextFromSpeech(transcript))));
  if (register && !has(/\b(orcamento|servico|despesa|gasto|execucao|executar|lavar|lavando|patio|pronto|finaliza|agenda|agendar|horario)\b/)) {
    const who = whoOf(transcript), carText = carTextFromSpeech(transcript);
    const newPerson = has(/\b(cliente novo|novo cliente|nova cliente|cliente nova|cadastra o cliente|cadastrar o cliente|cadastra a cliente|cadastrar a cliente|cadastra cliente|cadastrar cliente)\b/);
    const forSomeone = /\b(carro|veiculo|moto)\s+(d[oa]|pr[oa]|para [oa])\b/.test(text) || /\b(no|ao) cadastro d[oa]\b/.test(text) || /\b(pr[oa]|para [oa]|d[oa])\s+(seu |dona )?[a-z]+\b.*$/.test(text) && Boolean(carText || who.plate) && !newPerson;
    if (who.name && (carText || who.plate || has(/\b(carro|veiculo|moto)\b/)) && forSomeone && !newPerson) return { kind: "vehicle_new", who, carText };
    return { kind: "client_new", who, carText };
  }

  // telefone / WhatsApp de um cliente
  if (has(/\b(telefone|numero|zap|whatsapp|wpp|contato|celular|liga|ligar|ligue|mensagem|msg)\b/) && !has(/\d{4}/)) {
    const who = whoOf(transcript);
    if (who.name || who.plate) return { kind: "client_contact", who, whatsapp: has(/\b(zap|whatsapp|wpp|mensagem|msg|manda|mandar|mande|envia|enviar|chama|chamar)\b/) };
  }

  // etapas da OS
  const target = readTarget(text, tokens);
  if (has(/\b(entreguei|entregue|entregar|entrega|levou|buscou|veio buscar|retirou|pegou o carro)\b/)) return { kind: "os_step", to: "entregue", target };
  if (has(/\b(finaliza|finalizar|finalize|finalizei|finalizado|termina|terminar|terminei|terminou|ficou pronto|ficou pronta|ta pronto|esta pronto|pronto|conclui|concluir|concluido|acabei|acabou)\b/)) return { kind: "os_step", to: "concluido", target };
  if (has(/\b(recebi o carro|recebi a|chegou o carro|chegou a|carro chegou|deixou o carro|recebe o carro|recebendo o carro|entrou no patio)\b/) || (has(/\brecebi\b/) && !has(/\d/))) return { kind: "os_step", to: "recebido", alsoStart: has(/\b(comecar|comecando|comecei|iniciar|ja vou|ja comecei|ja comeca)\b/), target };
  if (has(/\b(inicia|iniciar|inicie|comeca|comecar|comecei|comece|executar|execucao|bota pra lavar|coloca pra lavar|vou comecar|ja comecei)\b/) && (target.osNumber || target.name || target.plate)) return { kind: "os_step", to: "em_execucao", target };

  // ir para uma tela
  if (has(/\b(abre|abrir|abra|mostra|mostrar|vai pra|vai para|ir pra|ir para|entra|entrar|ver|leva)\b/)) {
    for (const [re, view, label] of screens) if (re.test(text)) return { kind: "go", view, label, ...(view === "quotes" && /aguardando|pendente/.test(text) ? { params: { filter: "pendente" } } : {}) };
  }

  if (looksLikeQuote(transcript) || has(/\borcamento\b/)) return { kind: "quote", text: transcript };

  // procurar cliente: "cliente Wagner", "procura o Wagner", "o Wagner tem cadastro?", "de quem é a placa ABC1234", ou só o nome
  const who = whoOf(transcript);
  const searchWords = has(/\b(cliente|procura|procurar|procure|busca|buscar|busque|acha|achar|ache|encontra|encontrar|pesquisa|pesquisar|localiza|ficha|cadastro|cadastrado|dono|de quem|quem e|placa)\b/);
  const onlyName = who.name && who.name.split(" ").length <= 5 && tokens.filter((t) => !filler.has(t) && !isModelWord(t) && !isColorWord(t) && !/^\d+$/.test(t) && t !== normalizeSpeech(who.plate).toLowerCase()).length <= who.name.split(" ").length + 1;
  if ((searchWords || onlyName || carTextFromSpeech(transcript)) && (who.name || who.plate || who.phone)) return { kind: "client_find", who, carText: carTextFromSpeech(transcript) };
  return { kind: "unknown", text: transcript };
}

/* ------------------------- qual OS é essa? ------------------------- */
export type OsRow = { number: number; appointmentId: number; status: string; client: string; clientId: number | null; vehiclePlate: string | null; vehicleLabel: string | null; quoteId: number | null; date: string; service: string };

/** De onde cada etapa sai: finalizar pega o carro em execução ("no pátio"), entregar pega o que está pronto... */
const fromSteps: Record<OsStep, string[]> = {
  recebido: ["aguardando"],
  em_execucao: ["aguardando", "recebido"],
  concluido: ["em_execucao", "aguardando_finalizacao", "recebido", "aguardando"],
  entregue: ["concluido", "em_execucao", "aguardando_finalizacao"],
};

export function pickWorkOrder(rows: OsRow[], step: OsStep, target: Target): { row: OsRow | null; options: OsRow[]; reason: string } {
  const open = rows.filter((r) => !["entregue", "cancelado"].includes(r.status));
  let list = open;
  const norm = (s: string) => normalizeSpeech(s);
  if (target.osNumber) list = rows.filter((r) => r.number === target.osNumber);
  else if (target.quoteId) list = rows.filter((r) => r.quoteId === target.quoteId);
  else if (target.plate) list = open.filter((r) => cleanPlate(r.vehiclePlate ?? "") === target.plate);
  else if (target.name) {
    const words = target.name.split(" ").filter((w) => w.length > 2 && !/^(da|de|do|dos|das)$/.test(w));
    list = open.filter((r) => words.every((w) => norm(r.client).split(" ").includes(w)));
    if (!list.length) list = open.filter((r) => words.some((w) => norm(r.client).split(" ").includes(w)) || words.some((w) => norm(r.vehicleLabel ?? "").split(" ").includes(w)));
  }
  if (!list.length) return { row: null, options: [], reason: target.osNumber ? `Não achei a OS nº ${target.osNumber}.` : target.quoteId ? `O orçamento ${target.quoteId} não tem OS.` : target.name || target.plate ? `Não achei OS aberta de ${target.name ?? target.plate}.` : "Não tem nenhuma OS aberta." };
  // sem dizer qual: usa a que está na etapa certa (ex.: a única em execução = "a do pátio")
  for (const status of fromSteps[step]) {
    const at = list.filter((r) => r.status === status);
    if (at.length === 1) return { row: at[0], options: [], reason: "" };
    if (at.length > 1) return { row: null, options: at, reason: "Tem mais de um carro nessa etapa. Qual?" };
  }
  if (list.length === 1) return { row: list[0], options: [], reason: "" };
  return { row: null, options: list.slice(0, 6), reason: "Qual destas?" };
}

/** As etapas que faltam para chegar onde foi pedido (o sistema anda uma etapa por vez). */
export function stepsTo(current: string, to: OsStep, alsoStart = false): OsStep[] {
  const order: OsStep[] = ["recebido", "em_execucao", "concluido", "entregue"];
  const at = current === "aguardando" ? -1 : current === "aguardando_finalizacao" ? 1 : order.indexOf(current as OsStep);
  const goal = alsoStart && to === "recebido" ? 1 : order.indexOf(to);
  return order.slice(at + 1, goal + 1);
}

export function periodRange(period: Period, today = new Date()): { start: string; end: string; label: string } {
  const d = (y: number, m: number, day: number) => iso(new Date(y, m, day));
  const y = today.getFullYear(), m = today.getMonth(), day = today.getDate();
  if (period === "hoje") return { start: d(y, m, day), end: d(y, m, day + 1), label: "hoje" };
  if (period === "ontem") return { start: d(y, m, day - 1), end: d(y, m, day), label: "ontem" };
  if (period === "semana") { const back = (today.getDay() + 6) % 7; return { start: d(y, m, day - back), end: d(y, m, day + 1), label: "nesta semana" }; }
  if (period === "mes_passado") return { start: d(y, m - 1, 1), end: d(y, m, 1), label: "no mês passado" };
  return { start: d(y, m, 1), end: d(y, m + 1, 1), label: "neste mês" };
}

/* --------------------------- achar o cliente --------------------------- */
export type ClientLite = { id: number; name: string; phone: string; vehicles: { id: number; plate: string; model?: string; brand?: string }[] };

/** Clientes que batem com o nome (todas as palavras; senão o primeiro nome), a placa ou o telefone. */
export function findClients<T extends ClientLite>(clients: T[], who: Who): T[] {
  if (who.plate) { const byPlate = clients.filter((c) => c.vehicles.some((v) => cleanPlate(v.plate ?? "") === who.plate)); if (byPlate.length || !who.name) return byPlate; }
  if (who.phone) { const d = who.phone.replace(/\D/g, ""); const byPhone = clients.filter((c) => { const p = c.phone.replace(/\D/g, ""); return p.length >= 8 && (p.endsWith(d.slice(-8)) || d.endsWith(p.slice(-8))); }); if (byPhone.length || !who.name) return byPhone; }
  if (!who.name) return [];
  const words = normalizeSpeech(who.name).split(" ").filter((w) => w.length > 1 && !/^(de|da|do|dos|das)$/.test(w));
  const nameWords = (c: ClientLite) => normalizeSpeech(c.name).split(" ");
  const all = clients.filter((c) => words.every((w) => nameWords(c).includes(w)));
  if (all.length) return all;
  // "Wagner" falado, "Wágner" ou "Vagner" cadastrado: aceita uma letra de diferença no primeiro nome
  const close = (a: string, b: string) => a === b || (Math.abs(a.length - b.length) <= 1 && a.length > 3 && editDistance(a, b) <= 1);
  const fuzzy = clients.filter((c) => close(nameWords(c)[0] ?? "", words[0]) && words.slice(1).every((w) => nameWords(c).includes(w)));
  if (fuzzy.length) return fuzzy;
  // falou outras palavras junto ("caderno do Moacir"): vale o cliente de qualquer palavra que bata com o nome
  return words.length > 1 ? clients.filter((c) => words.some((w) => w.length > 3 && nameWords(c).includes(w))) : [];
}

function editDistance(a: string, b: string) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

/* ------------------- pedir como uma ação escolhida ------------------- */
/** Ações que o assistente sabe fazer, com o nome que aparece no "Você quis dizer…?". */
export const intents: { id: string; label: string; group: string }[] = [
  { id: "quote", label: "Fazer um orçamento", group: "Orçamento" },
  { id: "start_quote", label: "Iniciar a OS de um orçamento (pelo número)", group: "Orçamento" },
  { id: "quote_action:approve", label: "Aprovar um orçamento", group: "Orçamento" },
  { id: "quote_action:refuse", label: "Recusar um orçamento", group: "Orçamento" },
  { id: "quote_action:send", label: "Mandar um orçamento pro cliente", group: "Orçamento" },
  { id: "quote_action:pdf", label: "PDF de um orçamento", group: "Orçamento" },
  { id: "os:recebido", label: "Recebi o carro", group: "Ordem de serviço" },
  { id: "os:em_execucao", label: "Começar o serviço", group: "Ordem de serviço" },
  { id: "os:concluido", label: "Finalizar o serviço (pronto) e avisar", group: "Ordem de serviço" },
  { id: "os:entregue", label: "Carro entregue", group: "Ordem de serviço" },
  { id: "os_note", label: "Anotar na OS", group: "Ordem de serviço" },
  { id: "inspection_new", label: "Nova vistoria", group: "Ordem de serviço" },
  { id: "client_find", label: "Procurar cliente", group: "Clientes" },
  { id: "client_new", label: "Cadastrar cliente", group: "Clientes" },
  { id: "vehicle_new", label: "Cadastrar carro de um cliente", group: "Clientes" },
  { id: "client_contact", label: "Telefone / WhatsApp de cliente", group: "Clientes" },
  { id: "schedule_new", label: "Agendar", group: "Agenda" },
  { id: "schedule_move", label: "Remarcar horário", group: "Agenda" },
  { id: "schedule_cancel", label: "Cancelar horário", group: "Agenda" },
  { id: "schedule_confirm", label: "Confirmar horário", group: "Agenda" },
  { id: "agenda", label: "Ver a agenda do dia", group: "Agenda" },
  { id: "sale", label: "Lançar serviço feito (carros lavados)", group: "Dinheiro" },
  { id: "payment_in", label: "Recebi um pagamento", group: "Dinheiro" },
  { id: "expense", label: "Lançar despesa (já paga)", group: "Dinheiro" },
  { id: "expense_pending", label: "Lançar conta a pagar", group: "Dinheiro" },
  { id: "bill_paid", label: "Paguei uma conta", group: "Dinheiro" },
  { id: "pix", label: "Gerar cobrança Pix", group: "Dinheiro" },
  { id: "money:recebido", label: "Quanto recebi", group: "Dinheiro" },
  { id: "money:receber", label: "Quanto tenho a receber", group: "Dinheiro" },
  { id: "money:despesas", label: "Quanto gastei", group: "Dinheiro" },
  { id: "money:resultado", label: "Como está o mês (resultado)", group: "Dinheiro" },
  { id: "money:pagar", label: "Contas a pagar", group: "Dinheiro" },
  { id: "stock_in", label: "Entrada no estoque", group: "Estoque" },
  ...screens.filter(([, v], i, a) => a.findIndex(([, w]) => w === v) === i).map(([, view, label]) => ({ id: `go:${view}`, label: `Abrir ${label}`, group: "Telas" })),
  { id: "help", label: "O que o assistente sabe fazer", group: "Ajuda" },
];
export const intentLabel = (id: string) => intents.find((i) => i.id === id)?.label ?? id;

/** O nome da ação de um pedido entendido (para aprender quando você corrige). */
export function commandIntent(c: Command): string {
  switch (c.kind) {
    case "os_step": return c.alsoStart ? "os:em_execucao" : `os:${c.to}`;
    case "money": return `money:${c.what}`;
    case "go": return `go:${c.view}`;
    case "quote_action": return c.action === "open" ? "quote" : `quote_action:${c.action}`;
    case "expense": return c.pending ? "expense_pending" : "expense";
    case "unknown": return "";
    default: return c.kind;
  }
}

/** Lê a fala como a ação escolhida, aproveitando nome, data, hora, valor, placa... que estiverem nela. */
export function parseAs(intent: string, transcript: string, today = new Date()): Command {
  const text = normalizeSpeech(transcript), tokens = text.split(" ").filter(Boolean);
  const [kind, sub] = intent.split(":");
  const who = whoOf(transcript), when = spokenDate(text, today), at = spokenTime(text);
  const amount = spokenMoney(text), method = spokenMethod(text) || "pix";
  const num = text.match(/\b(\d{1,6})\b/);
  switch (kind) {
    case "quote": return { kind: "quote", text: transcript };
    case "start_quote": return num ? { kind: "start_quote", quoteId: Number(num[1]) } : { kind: "unknown", text: transcript };
    case "quote_action": return num ? { kind: "quote_action", quoteId: Number(num[1]), action: sub as "approve" } : { kind: "unknown", text: transcript };
    case "os": return { kind: "os_step", to: sub as OsStep, target: readTarget(text, tokens) };
    case "os_note": { const c = parseCommand(`anota ${transcript}`, today); return c.kind === "os_note" ? c : { kind: "os_note", target: readTarget(text, tokens), note: "observacao", text: transcript }; }
    case "inspection_new": return { kind: "inspection_new", who };
    case "client_find": return { kind: "client_find", who, carText: carTextFromSpeech(transcript) };
    case "client_new": return { kind: "client_new", who, carText: carTextFromSpeech(transcript) };
    case "vehicle_new": return { kind: "vehicle_new", who, carText: carTextFromSpeech(transcript) };
    case "client_contact": return { kind: "client_contact", who, whatsapp: /\b(zap|whatsapp|wpp|mensagem|msg)\b/.test(text) };
    case "schedule_new": { const d = when ?? { date: iso(today), label: "hoje" }; return { kind: "schedule_new", text: transcript, date: d.date, dateLabel: d.label, time: at }; }
    case "schedule_move": return { kind: "schedule_move", who, date: when?.date ?? "", dateLabel: when?.label ?? "", time: at };
    case "schedule_cancel": return { kind: "schedule_cancel", who, date: when?.date ?? "" };
    case "schedule_confirm": return { kind: "schedule_confirm", who, date: when?.date ?? "" };
    case "agenda": { const d = when ?? { date: iso(today), label: "hoje" }; return { kind: "agenda", date: d.date, label: d.label }; }
    case "sale": return parseSale(transcript, today);
    case "payment_in": return { kind: "payment_in", who: whoOf(transcript.replace(/\b(pix|dinheiro|cart[aã]o|reais|real)\b/gi, " ")), amountCents: amount, method };
    case "expense": case "expense_pending": return amount ? { kind: "expense", description: withAccents(expenseDescription(text), transcript), category: expenseCategory(text), amountCents: amount, method, pending: kind === "expense_pending", date: kind === "expense_pending" && when ? when.date : iso(today) } : { kind: "unknown", text: transcript };
    case "bill_paid": return { kind: "bill_paid", description: withAccents(expenseDescription(text), transcript), method };
    case "pix": return { kind: "pix", who: whoOf(transcript.replace(/\bpix\b/gi, " ")), amountCents: amount, quoteId: /orcamento/.test(text) && num ? Number(num[1]) : null };
    case "money": { const period: Period = /\bontem\b/.test(text) ? "ontem" : /\bsemana\b/.test(text) ? "semana" : /\bmes passado\b/.test(text) ? "mes_passado" : /\bmes\b/.test(text) || sub === "resultado" ? "mes" : "hoje"; return { kind: "money", what: sub as "recebido", period }; }
    case "stock_in": { const c = parseCommand(`chegou ${transcript}`, today); return c.kind === "stock_in" ? c : { kind: "unknown", text: transcript }; }
    case "go": { const s = screens.find(([, v]) => v === sub); return s ? { kind: "go", view: s[1], label: s[2] } : { kind: "unknown", text: transcript }; }
    case "help": return { kind: "help" };
    default: return { kind: "unknown", text: transcript };
  }
}
