/* "Mini IA" do assistente: compara a fala com frases de exemplo (as que vêm prontas e as que você ensinou)
   e diz qual ação é mais parecida. Tudo no celular, sem internet e sem custo. */
import { normalizeSpeech } from "./voice-quote-rules.ts";

export type Example = { phrase: string; intent: string };

/** Frases de exemplo que já vêm com o sistema (o que você ensinar soma a estas). */
export const seedExamples: Example[] = ([
  ["quote", "orcamento pro seu moacir detalhada com cera"], ["quote", "faz um orcamento de lavagem completa"], ["quote", "quanto fica uma detalhada numa hilux"], ["quote", "preco da higienizacao dos bancos"], ["quote", "monta um orcamento"],
  ["start_quote", "inicia a os do orcamento 5"], ["start_quote", "comeca o orcamento 12"], ["start_quote", "pode comecar o servico do orcamento 8"], ["start_quote", "bota pra rodar o orcamento 3"], ["start_quote", "o cliente do orcamento 4 chegou vamos comecar"],
  ["quote_action:approve", "aprova o orcamento 12"], ["quote_action:approve", "o cliente fechou o orcamento 7"], ["quote_action:refuse", "recusa o orcamento 12"], ["quote_action:refuse", "o cliente nao quis o orcamento 9"], ["quote_action:send", "manda o orcamento 12 pro cliente"], ["quote_action:send", "envia o orcamento 4 no zap"], ["quote_action:pdf", "pdf do orcamento 12"], ["quote_action:pdf", "imprime o orcamento 3"],
  ["os:recebido", "recebi o carro do joao"], ["os:recebido", "chegou o carro da maria"], ["os:recebido", "o cliente deixou o carro"], ["os:recebido", "carro entrou no patio"],
  ["os:em_execucao", "comecei o servico do moacir"], ["os:em_execucao", "ja to lavando o carro do joao"], ["os:em_execucao", "bota o carro do wagner em execucao"], ["os:em_execucao", "iniciei a lavagem"],
  ["os:concluido", "finaliza o carro do patio"], ["os:concluido", "terminei o servico"], ["os:concluido", "o carro do moacir ficou pronto"], ["os:concluido", "acabei a lavagem"], ["os:concluido", "pode avisar que ta pronto"], ["os:concluido", "conclui a os"], ["os:concluido", "manda o aviso que o carro esta pronto"],
  ["os:entregue", "entreguei o carro da maria"], ["os:entregue", "o cliente buscou o carro"], ["os:entregue", "o moacir levou o carro"], ["os:entregue", "carro retirado"],
  ["os_note", "anota na os do moacir risco na porta"], ["os_note", "coloca uma observacao na os"], ["os_note", "registra uma ocorrencia"], ["os_note", "o cliente reclamou do cheiro"], ["os_note", "o carro chegou com amassado no para choque"], ["os_note", "bota uma observacao que tinha risco"],
  ["inspection_new", "nova vistoria do moacir"], ["inspection_new", "fazer a vistoria do carro"], ["inspection_new", "abre uma vistoria"],
  ["client_find", "cliente wagner"], ["client_find", "procura o wagner"], ["client_find", "o wagner tem cadastro"], ["client_find", "abre a ficha do wagner"], ["client_find", "de quem e essa placa"], ["client_find", "acha o cliente"],
  ["client_new", "cadastra o cliente joao"], ["client_new", "novo cliente maria"], ["client_new", "registra esse cliente"], ["client_new", "cliente novo telefone"], ["client_new", "salva o contato do cliente"],
  ["vehicle_new", "cadastra o carro do wagner"], ["vehicle_new", "coloca uma hilux pro wagner"], ["vehicle_new", "o joao comprou um carro novo"], ["vehicle_new", "adiciona outro carro no cadastro"],
  ["client_contact", "qual o telefone do wagner"], ["client_contact", "manda mensagem pro joao"], ["client_contact", "chama o moacir no zap"], ["client_contact", "liga pro cliente"], ["client_contact", "numero da maria"],
  ["schedule_new", "agenda o moacir amanha as 8"], ["schedule_new", "marca a maria sabado de manha"], ["schedule_new", "reserva um horario pro joao"], ["schedule_new", "coloca o wagner na agenda de sexta"], ["schedule_new", "o joao quer vir amanha"], ["schedule_new", "deixa marcado o joao pra quinta"], ["schedule_new", "anota na agenda o moacir"], ["schedule_new", "encaixa a maria amanha"],
  ["schedule_move", "remarca o moacir pra sexta"], ["schedule_move", "muda o horario da maria"], ["schedule_move", "o joao pediu pra passar pra tarde"], ["schedule_move", "adia o atendimento do wagner"], ["schedule_move", "passa o horario da maria pra outro dia"], ["schedule_move", "troca o dia do joao"],
  ["schedule_cancel", "cancela o horario do wagner"], ["schedule_cancel", "o joao nao vem mais"], ["schedule_cancel", "desmarca a maria"], ["schedule_cancel", "o cliente desistiu do horario"],
  ["schedule_confirm", "o moacir confirmou"], ["schedule_confirm", "confirma o horario da maria"], ["schedule_confirm", "o cliente disse que vem"],
  ["agenda", "o que eu tenho amanha"], ["agenda", "quem vem hoje"], ["agenda", "como ta a agenda de sabado"], ["agenda", "tem horario livre sexta"], ["agenda", "quais os carros de hoje"],
  ["sale", "lanca 3 lavagens simples de 50 de ontem"], ["sale", "lavei dois carros hoje 75 cada"], ["sale", "registra uma lavagem completa de 75"], ["sale", "fiz uma higienizacao hoje de 250"], ["sale", "bota no caixa duas lavagens de ontem"],
  ["payment_in", "recebi 80 do joao no pix"], ["payment_in", "o moacir pagou"], ["payment_in", "caiu um pix de 75"], ["payment_in", "a maria acertou o servico"], ["payment_in", "o cliente pagou em dinheiro"],
  ["expense", "gastei 45 de shampoo"], ["expense", "comprei uma mangueira"], ["expense", "paguei 120 de energia"], ["expense", "abasteci a moto 30 reais"], ["expense", "comprei produto"],
  ["expense_pending", "conta de agua vence dia 10"], ["expense_pending", "tenho um boleto pra pagar"], ["expense_pending", "lanca uma conta a pagar"],
  ["bill_paid", "paguei a conta de agua"], ["bill_paid", "quitei o boleto"], ["bill_paid", "a conta de luz ta paga"],
  ["pix", "gera um pix de 75 pro joao"], ["pix", "cobra o moacir no pix"], ["pix", "manda o qr do pix"], ["pix", "faz a cobranca pix"],
  ["money:recebido", "quanto eu recebi hoje"], ["money:recebido", "quanto entrou essa semana"], ["money:recebido", "quanto faturei no mes"],
  ["money:receber", "quanto tenho a receber"], ["money:receber", "quem ta me devendo"], ["money:receber", "quanto falta receber"],
  ["money:despesas", "quanto eu gastei"], ["money:despesas", "quanto foi de despesa no mes"],
  ["money:resultado", "como ta o mes"], ["money:resultado", "qual o lucro do mes"], ["money:resultado", "sobrou quanto"],
  ["money:pagar", "quais contas tenho pra pagar"], ["money:pagar", "contas a pagar"],
  ["stock_in", "chegou 5 litros de shampoo"], ["stock_in", "comprei 2 galoes de apc"], ["stock_in", "entrada no estoque"], ["stock_in", "repus o pretinho"],
  ["go:finance", "abre o financeiro"], ["go:agenda", "abre a agenda"], ["go:quotes", "mostra os orcamentos"], ["go:workorders", "mostra as os abertas"], ["go:clients", "abre os clientes"], ["go:products", "abre o estoque"], ["go:pricing", "abre a precificacao"], ["go:program", "abre o carro protegido"], ["go:settings", "abre as configuracoes"], ["go:invoices", "notas fiscais"], ["go:services", "abre o catalogo"], ["go:balance", "balanco do mes"],
  ["help", "o que voce sabe fazer"], ["help", "me ajuda"], ["help", "quais comandos"],
] as [string, string][]).map(([intent, phrase]) => ({ intent, phrase }));

const stop = new Set("o a os as de do da dos das e em no na nos nas um uma pro pra para por com que se me eu voce ja ta esta ai la aqui isso esse essa".split(" "));
const stem = (w: string) => w.length > 4 ? w.replace(/(oes|aes)$/, "ao").replace(/s$/, "").replace(/(ando|endo|indo)$/, "ar").replace(/(ei|ou|ava)$/, "ar") : w;
/** Palavras que importam: sem acento, sem números, sem palavras vazias; nomes próprios do cadastro saem também. */
export function words(text: string, names: Set<string> = new Set()) {
  return normalizeSpeech(text).split(" ").filter((w) => w && !/\d/.test(w) && !stop.has(w) && !names.has(w)).map(stem);
}

export type Guess = { intent: string; score: number };

/** As ações mais parecidas com a fala (de 0 a 1), da melhor para a pior. */
export function classify(text: string, examples: Example[], names: Set<string> = new Set()): Guess[] {
  const docs = examples.map((e) => ({ intent: e.intent, w: words(e.phrase, names) })).filter((d) => d.w.length);
  const df = new Map<string, number>();
  for (const d of docs) for (const w of new Set(d.w)) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = (w: string) => Math.log((docs.length + 1) / ((df.get(w) ?? 0) + 1)) + 1;
  const vec = (ws: string[]) => { const v = new Map<string, number>(); for (const w of ws) v.set(w, (v.get(w) ?? 0) + idf(w)); return v; };
  const norm = (v: Map<string, number>) => Math.sqrt([...v.values()].reduce((a, x) => a + x * x, 0)) || 1;
  const q = vec(words(text, names)), qn = norm(q);
  const best = new Map<string, number>();
  for (const d of docs) {
    const v = vec(d.w); let dot = 0;
    for (const [w, x] of q) dot += x * (v.get(w) ?? 0);
    const s = dot / (qn * norm(v));
    if (s > (best.get(d.intent) ?? 0)) best.set(d.intent, s);
  }
  return [...best.entries()].map(([intent, score]) => ({ intent, score: Math.round(score * 1000) / 1000 })).sort((a, b) => b.score - a.score);
}

/** Frase ensinada quase igual à fala → usa a ação ensinada direto. */
export function learnedMatch(text: string, learned: Example[], names: Set<string> = new Set()): string | null {
  if (!learned.length) return null;
  const top = classify(text, learned, names)[0];
  return top && top.score >= 0.85 ? top.intent : null;
}

/** Decide: usa direto quando tem certeza; senão, sugere as mais parecidas. */
export function decideGuess(guesses: Guess[]): { use: string | null; suggestions: Guess[] } {
  const [a, b] = guesses;
  if (a && a.score >= 0.6 && a.score - (b?.score ?? 0) >= 0.2) return { use: a.intent, suggestions: guesses.slice(0, 3) };
  return { use: null, suggestions: guesses.filter((g) => g.score >= 0.15).slice(0, 3) };
}
