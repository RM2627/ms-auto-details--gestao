/* Assistente da MS por voz: entende o pedido falado e diz o que fazer (sem banco, sem internet).
   "inicia a OS do orçamento 5", "finaliza o carro do pátio", "o que eu tenho amanhã?"... */
import { cleanPlate } from "./vehicle-rules.ts";
import { findPlate, normalizeSpeech } from "./voice-quote-rules.ts";

export type OsStep = "recebido" | "em_execucao" | "concluido" | "entregue";
export type Target = { osNumber?: number; quoteId?: number; name?: string; plate?: string };
export type Period = "hoje" | "ontem" | "semana" | "mes" | "mes_passado";
export type Command =
  | { kind: "start_quote"; quoteId: number }
  | { kind: "os_step"; to: OsStep; alsoStart?: boolean; target: Target }
  | { kind: "agenda"; date: string; label: string }
  | { kind: "money"; what: "recebido" | "receber" | "despesas" | "resultado" | "pagar"; period: Period }
  | { kind: "go"; view: string; label: string; params?: Record<string, string | number> }
  | { kind: "quote"; text: string }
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

/** Lê a fala e devolve um pedido. Quando não parece nenhum comando, é orçamento (se tiver serviço) ou "não entendi". */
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

  // iniciar a OS de um orçamento: "inicia a OS do orçamento 5", "começa o orçamento 12"
  const quoteNo = text.match(/\borcamento\s*(?:numero|n|no)?\s*(\d{1,6})\b/);
  if (quoteNo && has(/\b(inicia|iniciar|inicie|comeca|comecar|comece|abre|abrir|abra|bota|botar|coloca|colocar|executa|executar|aprova|aprovar|aprovou|pode comecar|vamos comecar|da inicio)\b/)) return { kind: "start_quote", quoteId: Number(quoteNo[1]) };

  // etapas da OS
  const target = readTarget(text, tokens);
  if (has(/\b(entreguei|entregue|entregar|entrega|levou|buscou|veio buscar|retirou|pegou o carro)\b/)) return { kind: "os_step", to: "entregue", target };
  if (has(/\b(finaliza|finalizar|finalize|finalizei|finalizado|termina|terminar|terminei|terminou|ficou pronto|ficou pronta|ta pronto|esta pronto|pronto|conclui|concluir|concluido|acabei|acabou)\b/)) return { kind: "os_step", to: "concluido", target };
  if (has(/\b(recebi o carro|recebi a|chegou o carro|chegou a|carro chegou|deixou o carro|recebe o carro|recebendo o carro|entrou no patio)\b/) || (has(/\brecebi\b/) && !has(/\d/))) return { kind: "os_step", to: "recebido", alsoStart: has(/\b(comecar|comecando|comecei|iniciar|ja vou|ja comecei|ja comeca)\b/), target };
  if (has(/\b(inicia|iniciar|inicie|comeca|comecar|comecei|comece|executar|bota pra lavar|vou comecar)\b/) && (target.osNumber || target.name || target.plate)) return { kind: "os_step", to: "em_execucao", target };

  // ir para uma tela
  if (has(/\b(abre|abrir|abra|mostra|mostrar|vai pra|vai para|ir pra|ir para|entra|entrar|ver|leva)\b/)) {
    for (const [re, view, label] of screens) if (re.test(text)) return { kind: "go", view, label, ...(view === "quotes" && /aguardando|pendente/.test(text) ? { params: { filter: "pendente" } } : {}) };
  }

  if (looksLikeQuote(transcript) || has(/\borcamento\b/)) return { kind: "quote", text: transcript };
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
