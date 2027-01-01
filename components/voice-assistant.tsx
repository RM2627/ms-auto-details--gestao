"use client";
/* Assistente da MS: microfone em todas as telas. Fala → entende → mostra o que vai fazer → você confirma. */
import { useState, type ReactNode } from "react";
import { ArrowRight, CalendarDays, Car, Check, Package, CircleDollarSign, FileText, MessageCircle, Mic, Phone, Play, Plus, Square, UserPlus, UserRound, Wand2, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Modal } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { useSpeech } from "@/components/use-speech";
import { TrackingNotify } from "@/components/tracking";
import { defaultDuration, startNow } from "@/components/quotes";
import { addDays, brl, dateBR, errorMessage, hhmm, localToday, ops, paymentLabels, plateLabel, read, vehicleName, whatsappLink, workOrderLabel, type AppointmentRow, type ClientRow, type Overview, type QuoteDetail, type Report, type WorkOrderDetail, type WorkOrderRow } from "@/lib/gestao";
import { commandIntent, findClients, intentLabel, intents, parseAs, parseCommand, periodRange, pickWorkOrder, stepsTo, type Command, type OsRow, type OsStep, type Who } from "@/lib/voice-assistant-rules";
import { ClientForm, VehicleForm } from "@/components/pickers";
import { normalizeSpeech, parseVoiceQuote, voiceDraft, type VoiceQuote } from "@/lib/voice-quote-rules";
import { calculateQuoteDraft } from "@/lib/quote-calculator";
import { cleanPlate } from "@/lib/vehicle-rules";
import { sitePath } from "@/lib/site-path";
import { usePricing } from "@/components/sales";
import { PixChargeButton } from "@/components/pix";
import { opsMutate, useOperations } from "@/components/operations-shared";
import { apiFetch, rpc } from "@/lib/api-client";
import { classify, decideGuess, learnedMatch, seedExamples, type Example } from "@/lib/voice-learning";
import type { Expense, Income } from "@/lib/types";
import type { Product } from "@/lib/operations";

async function dataCall(payload: object, method: "POST" | "PATCH") {
  const response = await apiFetch("/api/data", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const result = await response.json() as { error?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível salvar.");
}

const stepVerb: Record<OsStep, string> = { recebido: "Receber o carro", em_execucao: "Começar o serviço", concluido: "Finalizar o serviço", entregue: "Marcar como entregue" };

type Plan =
  | { kind: "start_quote"; detail: QuoteDetail; action: "approve" | "schedule" | "steps" | "none"; appointmentId?: number; steps?: OsStep[]; note?: string }
  | { kind: "os"; row: OsRow; steps: OsStep[]; to: OsStep }
  | { kind: "choose"; to: OsStep; alsoStart?: boolean; options: OsRow[]; reason: string }
  | { kind: "info"; title: string; lines: { left: string; right?: string }[]; empty?: string; go?: { view: string; label: string; params?: Record<string, string | number> } }
  | { kind: "client"; client: ClientRow; note?: string; focus?: "whatsapp" | "telefone"; carText?: string; plate?: string }
  | { kind: "clients"; list: ClientRow[]; title: string; then: "show" | "vehicle" | "contact"; carText?: string; plate?: string; whatsapp?: boolean }
  | { kind: "register_client"; who: Who; carText: string; existing: ClientRow[]; form: boolean }
  | { kind: "register_vehicle"; client: ClientRow; carText: string; plate: string }
  | { kind: "schedule_new"; voice: VoiceQuote; date: string; dateLabel: string; time: string; duration: string; busyDay: AppointmentRow[] }
  | { kind: "appt"; action: "move" | "cancel" | "confirm"; row: AppointmentRow; date: string; time: string }
  | { kind: "appts"; action: "move" | "cancel" | "confirm"; list: AppointmentRow[]; date: string; time: string; title: string }
  | { kind: "receive"; client: { id: number | null; name: string }; incomes: Income[]; amountCents: number | null; method: string; pick: number | null }
  | { kind: "expense"; c: Extract<Command, { kind: "expense" }> }
  | { kind: "sale"; c: Extract<Command, { kind: "sale" }>; clientId: number | null; amount: string; count: string }
  | { kind: "bill"; list: Expense[]; method: string }
  | { kind: "pix"; amountCents: number; reference: string; phone: string; clientName: string }
  | { kind: "note"; row: OsRow; note: string; text: string }
  | { kind: "note_pick"; options: OsRow[]; note: string; text: string }
  | { kind: "stock"; product: Product | null; options: Product[]; c: Extract<Command, { kind: "stock_in" }> }
  | { kind: "quote_act"; detail: QuoteDetail; action: "approve" | "refuse" }
  | { kind: "help" }
  | { kind: "suggest"; text: string; options: string[]; all?: boolean }
  | { kind: "error"; text: string };

/** O assistente só é carregado no primeiro toque no microfone (deixa o app abrir mais rápido). */
export default function VoiceAssistant({ openSignal }: { openSignal: number }) {
  const { services, clients, navigate, bump, reloadClients } = useGestao();
  const pricing = usePricing().data;
  const { data: opsData, products } = useOperations();
  const [open, setOpen] = useState(true);
  const [seen, setSeen] = useState(openSignal);
  const [plan, setPlan] = useState<Plan | null>(null), [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ text: string; detail?: WorkOrderDetail; appointmentId?: number } | null>(null);
  const speech = useSpeech((t) => void understand(t));
  const looksLikeQuote = (t: string) => parseVoiceQuote(t, { services, clients, pricing: pricing ?? null }).items.length > 0;

  /** Frases que você já ensinou (ficam no banco da MS). */
  const [learned, setLearned] = useState<Example[] | null>(null);
  const [guessed, setGuessed] = useState<{ text: string; intent: string; how: "regra" | "aprendido" | "parecido" | "escolhido" } | null>(null);
  if (seen !== openSignal) { setSeen(openSignal); setOpen(true); setPlan(null); setDone(null); setGuessed(null); }
  async function loadLearned() { if (learned) return learned; try { const rows = await rpc<Example[]>("ms_voice", { p_action: "list", p_data: {} }); setLearned(rows); return rows; } catch { setLearned([]); return []; } }
  async function teach(text: string, intent: string) {
    const phrase = normalizeSpeech(text).slice(0, 300);
    try { await rpc("ms_voice", { p_action: "learn", p_data: { phrase, intent } }); setLearned((l) => [{ phrase, intent }, ...(l ?? []).filter((x) => x.phrase !== phrase)]); toast.success("Aprendi. Da próxima vez já entendo."); } catch (e) { toast.error(errorMessage(e)); }
  }
  const clientNames = () => new Set(clients.flatMap((c) => normalizeSpeech(c.name).split(" ").filter((w) => w.length > 2)));

  async function understand(text: string, forced?: string) {
    if (!text.trim()) return;
    setPlan(null); setDone(null);
    const known = await loadLearned();
    let c: Command, how: "regra" | "aprendido" | "parecido" | "escolhido" = "regra";
    const learnedIntent = forced ? null : learnedMatch(text, known, clientNames());
    if (forced) { c = parseAs(forced, text); how = "escolhido"; void teach(text, forced); }
    else if (learnedIntent) { c = parseAs(learnedIntent, text); how = "aprendido"; }
    else {
      c = parseCommand(text, new Date(), looksLikeQuote);
      if (c.kind === "unknown") {
        const g = decideGuess(classify(text, [...known, ...seedExamples], clientNames()));
        if (g.use) { c = parseAs(g.use, text); how = "parecido"; }
        else { setPlan({ kind: "suggest", text, options: g.suggestions.map((x) => x.intent) }); return; }
      }
    }
    setGuessed({ text, intent: commandIntent(c), how });
    try {
      if (c.kind === "quote") { setOpen(false); navigate("quotes", { new: 1, fala: c.text }); return; }
      if (c.kind === "go") { setOpen(false); navigate(c.view, c.params ?? {}); toast.success(`Abrindo ${c.label}.`); return; }
      if (c.kind === "unknown") { setPlan({ kind: "suggest", text, options: [] }); return; }
      if (c.kind === "start_quote") { setPlan(await planQuote(c.quoteId)); return; }
      if (c.kind === "help") { setPlan({ kind: "help" }); return; }
      if (c.kind === "quote_action") {
        if (c.action === "send") { setOpen(false); navigate("quotes", { open: c.quoteId, panel: "share" }); return; }
        if (c.action === "open") { setOpen(false); navigate("quotes", { open: c.quoteId }); return; }
        if (c.action === "pdf") { window.open(sitePath(`/documento/?tipo=orcamento&id=${c.quoteId}`), "_blank"); return; }
        let detail: QuoteDetail;
        try { detail = await read<QuoteDetail>("quote", { id: c.quoteId }); } catch { setPlan({ kind: "error", text: `Não achei o orçamento nº ${c.quoteId}.` }); return; }
        setPlan({ kind: "quote_act", detail, action: c.action }); return;
      }
      if (c.kind === "inspection_new") {
        const list = findClients(clients, c.who);
        const cl = list.length === 1 ? list[0] : null;
        setOpen(false); navigate("inspections", { new: 1, ...(cl ? { client: cl.id, ...(cl.vehicles.length === 1 ? { vehicle: cl.vehicles[0].id } : {}) } : {}) });
        if (!cl && c.who.name) toast.info(list.length ? `Escolha qual ${c.who.name} na vistoria.` : `${c.who.name} não tem cadastro: cadastre na vistoria.`);
        return;
      }
      if (c.kind === "schedule_new") {
        const voice = parseVoiceQuote(c.text, { services, clients, pricing: pricing ?? null });
        const minutes = voice.items.reduce((a, it) => a + (services.find((s) => s.id === it.serviceId)?.estimatedMinutes ?? 0), 0);
        const busyDay = (await read<AppointmentRow[]>("calendar", { start: c.date, end: addDays(c.date, 1) })).filter((r) => r.status !== "cancelado");
        setPlan({ kind: "schedule_new", voice, date: c.date, dateLabel: c.dateLabel, time: c.time, duration: String(Math.min(1440, Math.max(30, minutes || 60))), busyDay });
        return;
      }
      if (c.kind === "schedule_move" || c.kind === "schedule_cancel" || c.kind === "schedule_confirm") {
        const action = c.kind === "schedule_move" ? "move" as const : c.kind === "schedule_cancel" ? "cancel" as const : "confirm" as const;
        const today = localToday();
        const rows = (await read<AppointmentRow[]>("calendar", { start: today, end: addDays(today, 60) })).filter((r) => r.status === "agendado");
        const people = findClients(clients, c.who);
        let list = c.who.name || c.who.plate ? rows.filter((r) => (r.clientId && people.some((p) => p.id === r.clientId)) || (c.who.name && normalizeSpeech(r.client).includes(normalizeSpeech(c.who.name).split(" ")[0]))) : rows;
        if (action !== "move" && c.date) list = list.filter((r) => r.date === c.date);
        const date = c.kind === "schedule_move" ? c.date : "", time = c.kind === "schedule_move" ? c.time : "";
        if (list.length === 1) setPlan({ kind: "appt", action, row: list[0], date: date || list[0].date, time: time || hhmm(list[0].time) });
        else if (list.length > 1) setPlan({ kind: "appts", action, list: list.slice(0, 8), date, time, title: "Qual horário?" });
        else setPlan({ kind: "error", text: c.who.name ? `Não achei horário marcado para ${c.who.name} daqui pra frente.` : "Não achei horário marcado. Fale o nome do cliente." });
        return;
      }
      if (c.kind === "payment_in") {
        const people = c.who.name || c.who.plate ? findClients(clients, c.who) : [];
        const person = people.length === 1 ? people[0] : null;
        const pending = opsData.incomes.filter((i) => i.status === "pendente" && (person ? i.clientId === person.id : c.who.name ? normalizeSpeech(i.client).includes(normalizeSpeech(c.who.name).split(" ")[0]) : true));
        const exact = c.amountCents ? pending.filter((i) => i.amountCents - (i.paidCents ?? 0) === c.amountCents) : pending;
        const list = exact.length ? exact : pending;
        setPlan({ kind: "receive", client: { id: person?.id ?? null, name: person?.name ?? c.who.name }, incomes: list.slice(0, 8), amountCents: c.amountCents, method: c.method, pick: list.length === 1 ? list[0].id : null });
        return;
      }
      if (c.kind === "sale") {
        // serviço do catálogo com o mesmo nome (para sugerir o preço quando não falou o valor)
        const spoken = normalizeSpeech(c.service);
        const svc = services.find((x) => normalizeSpeech(x.name) === spoken) ?? services.find((x) => spoken.length > 7 && normalizeSpeech(x.name).startsWith(spoken));
        const people = c.who.name ? findClients(clients, c.who) : [];
        const unit = c.unitCents ?? svc?.priceCents ?? null;
        setPlan({ kind: "sale", c: { ...c, service: svc?.name ?? c.service }, clientId: people.length === 1 ? people[0].id : null, amount: unit ? (unit / 100).toFixed(2).replace(".", ",").replace(",00", "") : "", count: String(c.count) });
        return;
      }
      if (c.kind === "expense") { setPlan({ kind: "expense", c }); return; }
      if (c.kind === "bill_paid") {
        const words = normalizeSpeech(c.description).split(" ").filter((w) => w.length > 3 && w !== "conta");
        const open = opsData.expenses.filter((e) => e.status === "pendente");
        const list = open.filter((e) => words.some((w) => normalizeSpeech(e.description).includes(w)));
        setPlan(list.length || open.length ? { kind: "bill", list: (list.length ? list : open).slice(0, 8), method: c.method } : { kind: "error", text: "Não tem conta a pagar lançada." });
        return;
      }
      if (c.kind === "pix") {
        if (c.quoteId) {
          const d = await read<QuoteDetail>("quote", { id: c.quoteId }).catch(() => null);
          if (!d) { setPlan({ kind: "error", text: `Não achei o orçamento nº ${c.quoteId}.` }); return; }
          setPlan({ kind: "pix", amountCents: d.quote.income?.status === "pendente" ? d.quote.income.amountCents : d.quote.amountCents, reference: `ORC${d.quote.id}`, phone: d.quote.phone, clientName: d.quote.client }); return;
        }
        const people = findClients(clients, c.who), person = people.length === 1 ? people[0] : null;
        const due = person ? opsData.incomes.find((i) => i.status === "pendente" && i.clientId === person.id) : undefined;
        const amount = c.amountCents ?? (due ? due.amountCents - (due.paidCents ?? 0) : null);
        if (!amount) { setPlan({ kind: "error", text: "Fale o valor do Pix. Ex.: “gera um Pix de 75 pro João”." }); return; }
        setPlan({ kind: "pix", amountCents: amount, reference: due?.quoteId ? `ORC${due.quoteId}` : `MS${Date.now().toString().slice(-6)}`, phone: person?.phone ?? "", clientName: person?.name ?? c.who.name });
        return;
      }
      if (c.kind === "os_note") {
        if (!c.text) { setPlan({ kind: "error", text: "Fale o que anotar. Ex.: “anota na OS do Moacir: risco na porta traseira”." }); return; }
        const rows = await read<WorkOrderRow[]>("work_orders", { all: "" });
        const pick = pickWorkOrder(rows, "concluido", c.target);
        if (pick.row) setPlan({ kind: "note", row: pick.row, note: c.note, text: c.text });
        else if (pick.options.length) setPlan({ kind: "note_pick", options: pick.options, note: c.note, text: c.text });
        else setPlan({ kind: "error", text: pick.reason });
        return;
      }
      if (c.kind === "stock_in") {
        const words = normalizeSpeech(c.product).split(" ").filter((w) => w.length > 2);
        const options = products.filter((p) => words.some((w) => normalizeSpeech(p.name).includes(w)));
        setPlan({ kind: "stock", product: options.length === 1 ? options[0] : null, options: options.length ? options : products, c });
        return;
      }
      if (c.kind === "client_find" || c.kind === "client_contact") {
        const list = findClients(clients, c.who);
        const label = c.who.name || (c.who.plate ? `placa ${plateLabel(c.who.plate)}` : c.who.phone);
        const focus = c.kind === "client_contact" ? (c.whatsapp ? "whatsapp" as const : "telefone" as const) : undefined;
        const carText = c.kind === "client_find" ? c.carText : "";
        if (list.length === 1) {
          const cl = list[0];
          const hasCar = (!c.who.plate || cl.vehicles.some((v) => cleanPlate(v.plate ?? "") === cleanPlate(c.who.plate))) && (!carText || cl.vehicles.some((v) => normalizeSpeech(`${v.brand ?? ""} ${v.model ?? ""}`).includes(normalizeSpeech(carText).split(" ")[0])));
          setPlan({ kind: "client", client: cl, focus, note: c.who.plate && hasCar ? `Dono da placa ${plateLabel(c.who.plate)}.` : undefined, ...(hasCar ? {} : { carText, plate: c.who.plate }) });
        }
        else if (list.length > 1) setPlan({ kind: "clients", list, title: `Achei ${list.length} clientes com “${label}”. Qual?`, then: c.kind === "client_contact" ? "contact" : "show", whatsapp: c.kind === "client_contact" && c.whatsapp });
        else setPlan({ kind: "register_client", who: c.who, carText, existing: [], form: false });
        return;
      }
      if (c.kind === "client_new") {
        const existing = c.who.name || c.who.plate || c.who.phone ? findClients(clients, c.who) : [];
        setPlan({ kind: "register_client", who: c.who, carText: c.carText, existing, form: existing.length === 0 });
        return;
      }
      if (c.kind === "vehicle_new") {
        const list = findClients(clients, { ...c.who, plate: "" });
        if (list.length === 1) setPlan({ kind: "register_vehicle", client: list[0], carText: c.carText, plate: c.who.plate });
        else if (list.length > 1) setPlan({ kind: "clients", list, title: `Qual ${c.who.name}?`, then: "vehicle", carText: c.carText, plate: c.who.plate });
        else setPlan({ kind: "register_client", who: c.who, carText: c.carText, existing: [], form: false });
        return;
      }
      if (c.kind === "os_step") {
        const rows = await read<WorkOrderRow[]>("work_orders", { all: "" });
        const pick = pickWorkOrder(rows, c.to, c.target);
        if (pick.row) setPlan({ kind: "os", row: pick.row, to: c.to, steps: stepsTo(pick.row.status, c.to, c.alsoStart) });
        else if (pick.options.length) setPlan({ kind: "choose", to: c.to, alsoStart: c.alsoStart, options: pick.options, reason: pick.reason });
        else setPlan({ kind: "error", text: pick.reason });
        return;
      }
      if (c.kind === "agenda") {
        const rows = (await read<AppointmentRow[]>("calendar", { start: c.date, end: addDays(c.date, 1) })).filter((r) => r.status !== "cancelado").sort((a, b) => a.time.localeCompare(b.time));
        setPlan({ kind: "info", title: `Agenda de ${c.label} (${dateBR(c.date)})`, lines: rows.map((r) => ({ left: `${hhmm(r.time)} · ${r.client}`, right: r.service })), empty: "Nenhum atendimento marcado.", go: { view: "agenda", label: "Abrir a agenda" } });
        return;
      }
      if (c.kind === "money") {
        if (c.what === "receber" || c.what === "pagar") {
          const o = await read<Overview>("overview");
          setPlan(c.what === "receber" ? { kind: "info", title: "A receber", lines: [{ left: `${o.receivableCount} lançamento(s) em aberto`, right: brl(o.receivableCents) }], go: { view: "incomes", label: "Ver ganhos" } }
            : { kind: "info", title: "Contas a pagar", lines: [{ left: `${o.payableCount} conta(s) em aberto`, right: brl(o.payableCents) }], go: { view: "finance", label: "Ver contas" } });
          return;
        }
        const range = periodRange(c.period);
        const r = await read<Report>("report", { start: range.start, end: range.end });
        const lines = c.what === "recebido" ? [{ left: "Total recebido", right: brl(r.receivedCents) }, { left: "Pagamentos", right: String(r.receivedCount) }, ...r.byMethod.map((m) => ({ left: `· ${m.method}`, right: brl(m.totalCents) }))]
          : c.what === "despesas" ? [{ left: "Total de despesas pagas", right: brl(r.expensesCents) }, ...r.byCategory.map((m) => ({ left: `· ${m.category}`, right: brl(m.totalCents) }))]
            : [{ left: "Recebido", right: brl(r.receivedCents) }, { left: "Despesas pagas", right: brl(r.expensesCents) }, { left: "Resultado", right: brl(r.receivedCents - r.expensesCents) }, { left: "Serviços concluídos", right: String(r.completedCount) }];
        setPlan({ kind: "info", title: `${c.what === "recebido" ? "Recebido" : c.what === "despesas" ? "Despesas" : "Resultado"} ${range.label}`, lines, go: { view: "finance", label: "Abrir relatórios" } });
      }
    } catch (e) { setPlan({ kind: "error", text: errorMessage(e) }); }
  }

  /** Orçamento → o que falta para o serviço estar em execução. */
  async function planQuote(id: number): Promise<Plan> {
    let detail: QuoteDetail;
    try { detail = await read<QuoteDetail>("quote", { id }); } catch { return { kind: "error", text: `Não achei o orçamento nº ${id}.` }; }
    const q = detail.quote, appt = q.appointment && q.appointment.status !== "cancelado" ? q.appointment : null;
    if (q.status === "recusado") return { kind: "error", text: `O orçamento nº ${id} (${q.client}) foi recusado. Reaprove no orçamento antes de iniciar.` };
    if (q.status === "pendente") return { kind: "start_quote", detail, action: "approve", note: "Aprova o orçamento, abre a OS e coloca em execução agora." };
    if (!appt) return { kind: "start_quote", detail, action: "schedule", note: "Coloca na agenda de hoje, abre a OS e já deixa em execução." };
    const rows = await read<WorkOrderRow[]>("work_orders", { all: "1" });
    const row = rows.find((r) => r.appointmentId === appt.id);
    const steps = stepsTo(row?.status ?? "aguardando", "em_execucao");
    if (row && !steps.length) return { kind: "start_quote", detail, action: "none", appointmentId: appt.id, note: `Este serviço já está em: ${workOrderLabel(row.status)}.` };
    return { kind: "start_quote", detail, action: "steps", appointmentId: appt.id, steps, note: row ? "Marca o carro como recebido e coloca o serviço em execução." : "Abre a OS e coloca o serviço em execução." };
  }

  async function confirm() {
    if (!plan || busy) return;
    setBusy(true);
    try {
if (plan.kind === "schedule_new") {
        const v = plan.voice, cid = v.client?.id;
        if (!cid) throw new Error("Escolha ou cadastre o cliente antes.");
        if (!/^\d\d:\d\d$/.test(plan.time)) throw new Error("Escolha o horário.");
        const calculation = calculateQuoteDraft(voiceDraft(v, services, pricing ?? null));
        const { id } = await ops<{ id: number }>("quote_save", { data: { clientId: cid, vehicleId: v.vehicleId, date: localToday(), validUntil: "", terms: "", notes: "Agendado pelo assistente de voz", calculation } });
        const r = await ops<{ appointmentId?: number; workOrderNumber?: number }>("quote_approve", { id, data: { note: "Agendado pelo assistente de voz", schedule: { date: plan.date, time: plan.time, durationMinutes: plan.duration, location: "" }, openWorkOrder: true, responsible: "" } });
        bump(); setDone({ text: `Agendado: ${v.client?.name}, ${dateBR(plan.date)} às ${plan.time}.${r.workOrderNumber ? ` OS nº ${r.workOrderNumber}.` : ""}`, appointmentId: r.appointmentId }); setPlan(null);
      } else if (plan.kind === "appt") {
        const r = plan.row;
        if (plan.action === "move") await ops("appointment_reschedule", { id: r.id, data: { date: plan.date, time: plan.time, durationMinutes: String(r.durationMinutes), location: r.location } });
        else if (plan.action === "confirm") await ops("appointment_confirm", { id: r.id });
        else { if (!r.workOrderNumber) await ops("work_order_open", { id: r.id }); await ops("work_order_status", { id: r.id, data: { status: "cancelado", note: "Cancelado pelo assistente de voz", force: true } }); }
        bump(); setDone({ text: plan.action === "move" ? `${r.client}: remarcado para ${dateBR(plan.date)} às ${plan.time}.` : plan.action === "confirm" ? `${r.client}: horário de ${dateBR(r.date)} às ${hhmm(r.time)} confirmado.` : `${r.client}: horário de ${dateBR(r.date)} às ${hhmm(r.time)} cancelado.` }); setPlan(null);
      } else if (plan.kind === "sale") {
        const unit = Math.round(Number(plan.amount.replace(/\./g, "").replace(",", ".")) * 100), n = Math.floor(Number(plan.count));
        if (!unit || unit <= 0) throw new Error("Informe o valor de cada serviço.");
        if (!n || n < 1 || n > 30) throw new Error("Quantidade entre 1 e 30.");
        if (!plan.c.service.trim()) throw new Error("Informe o serviço.");
        const person = plan.clientId ? clients.find((x) => x.id === plan.clientId) : null;
        for (let i = 0; i < n; i++) await dataCall({ resource: "incomes", data: { date: plan.c.date, client: person?.name || plan.c.who.name || "Cliente avulso", clientId: person ? String(person.id) : "", service: plan.c.service.trim(), amountCents: unit, paymentMethod: plan.c.method, status: plan.c.paid ? "recebido" : "pendente", notes: "Serviço lançado pelo assistente de voz" } }, "POST");
        bump(); setDone({ text: `Lançado: ${n} × ${plan.c.service} de ${brl(unit)} = ${brl(unit * n)} em ${dateBR(plan.c.date)} (${plan.c.paid ? `recebido no ${paymentLabels[plan.c.method] ?? plan.c.method}` : "a receber"}).` });
      } else if (plan.kind === "receive") {
        if (plan.pick) {
          const inc = plan.incomes.find((i) => i.id === plan.pick)!;
          await dataCall({ resource: "incomes", id: inc.id, status: "recebido", data: { date: localToday(), paymentMethod: plan.method } }, "PATCH");
          bump(); setDone({ text: `Recebido: ${brl(inc.amountCents)} de ${inc.client} (${paymentLabels[plan.method] ?? plan.method}).` });
        } else {
          if (!plan.amountCents) throw new Error("Fale o valor recebido.");
          await dataCall({ resource: "incomes", data: { date: localToday(), client: plan.client.name || "Cliente", clientId: plan.client.id ? String(plan.client.id) : "", service: "Recebimento avulso", amountCents: plan.amountCents, paymentMethod: plan.method, status: "recebido", notes: "Lançado pelo assistente de voz" } }, "POST");
          bump(); setDone({ text: `Ganho avulso lançado: ${brl(plan.amountCents)}${plan.client.name ? ` de ${plan.client.name}` : ""}.` });
        }
        setPlan(null);
      } else if (plan.kind === "expense") {
        const e = plan.c;
        await dataCall({ resource: "expenses", data: { date: e.date, description: e.description, category: e.category, amountCents: e.amountCents, paymentMethod: e.method, status: e.pending ? "pendente" : "pago", supplier: "", notes: "Lançado pelo assistente de voz" } }, "POST");
        bump(); setDone({ text: e.pending ? `Conta a pagar lançada: ${e.description}, ${brl(e.amountCents)}, vence ${dateBR(e.date)}.` : `Despesa lançada: ${e.description}, ${brl(e.amountCents)} (${e.category}).` }); setPlan(null);
      } else if (plan.kind === "note") {
        await ops("work_order_note", { id: plan.row.appointmentId, data: { kind: plan.note, text: plan.text } });
        bump(); setDone({ text: `Anotado na OS nº ${plan.row.number} (${plan.row.client}).`, appointmentId: plan.row.appointmentId }); setPlan(null);
      } else if (plan.kind === "stock") {
        const p = plan.product; if (!p) throw new Error("Escolha o produto.");
        const c = plan.c;
        if (c.unit !== p.unit) throw new Error(`O produto ${p.name} é controlado em ${p.unit}. Registre a entrada pela tela de estoque.`);
        await opsMutate({ action: "stock", data: { operationId: crypto.randomUUID(), productId: p.id, quantityMilli: c.quantity * 1000, costCents: c.costCents, mode: c.costCents ? "purchase" : "opening", date: localToday(), method: c.method } });
        bump(); setDone({ text: `Entrada no estoque: ${c.quantity.toLocaleString("pt-BR")} ${p.unit} de ${p.name}${c.costCents ? `, despesa de ${brl(c.costCents)} lançada` : ""}.` }); setPlan(null);
      } else if (plan.kind === "quote_act") {
        const q = plan.detail.quote;
        await ops(plan.action === "approve" ? "quote_approve" : "quote_refuse", { id: q.id, data: { note: "Pelo assistente de voz" } });
        bump(); setDone({ text: plan.action === "approve" ? `Orçamento nº ${q.id} (${q.client}) aprovado. Agende quando combinar o horário.` : `Orçamento nº ${q.id} (${q.client}) recusado.` }); setPlan(null);
      }
      else if (plan.kind === "start_quote") {
        const q = plan.detail.quote;
        let appointmentId = plan.appointmentId;
        if (plan.action === "approve" || plan.action === "schedule") {
          const r = await startNow(q.id, plan.action === "approve" ? "quote_approve" : "quote_schedule", { note: "Aprovado pelo assistente de voz" }, defaultDuration(plan.detail, services), "");
          appointmentId = r.appointmentId;
        } else if (plan.action === "steps" && appointmentId) {
          const rows = await read<WorkOrderRow[]>("work_orders", { all: "1" });
          if (!rows.some((r) => r.appointmentId === appointmentId)) await ops("work_order_open", { id: appointmentId });
          for (const s of plan.steps ?? []) await ops("work_order_status", { id: appointmentId, data: { status: s } });
        }
        bump();
        setDone({ text: `Orçamento nº ${q.id} (${q.client}) em execução.`, appointmentId });
        setPlan(null);
      } else if (plan.kind === "os") {
        for (const s of plan.steps) await ops("work_order_status", { id: plan.row.appointmentId, data: { status: s } });
        bump();
        const detail = await read<WorkOrderDetail | null>("work_order", { id: plan.row.appointmentId });
        setDone({ text: `OS nº ${plan.row.number} (${plan.row.client}): ${workOrderLabel(plan.to === "recebido" && plan.steps.includes("em_execucao") ? "em_execucao" : plan.to)}.`, detail: detail ?? undefined, appointmentId: plan.row.appointmentId });
        setPlan(null);
      }
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }

  function openOs(id?: number) { if (!id) return; setOpen(false); navigate("workorders", { open: id }); }
  function reset() { setPlan(null); setDone(null); setGuessed(null); speech.setText(""); }

  return <>
    <Modal open={open} onOpenChange={(o) => { if (!o && speech.listening) speech.stop(); setOpen(o); }} title="Assistente MS" description="Fale o que precisa. Nada é feito sem você confirmar.">
      <div className="space-y-3">
        {speech.supported !== false ? <Button type="button" onClick={() => speech.listening ? speech.stop() : (reset(), speech.start())} disabled={busy}
          className={`min-h-14 w-full text-base ${speech.listening ? "animate-pulse bg-neutral-950 text-white hover:bg-neutral-900" : "bg-primary text-white hover:bg-[#b8000d]"}`}>
          {speech.listening ? <><Square className="fill-current" />Pronto</> : <><Mic />Tocar e falar</>}
        </Button> : <p className="rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900">Este navegador não tem reconhecimento de voz. Use o microfone do teclado na caixa abaixo.</p>}
        <Textarea rows={2} value={speech.shown} onChange={(e) => speech.setText(e.target.value)} readOnly={speech.listening} aria-label="O que você pediu" className="bg-white"
          placeholder="Ex.: cliente Wagner · cadastra o cliente João, telefone… · inicia a OS do orçamento 5 · finaliza o carro do pátio · o que eu tenho amanhã?" />
        {!speech.listening && speech.text.trim() && !plan && !done && <Button type="button" variant="outline" size="sm" onClick={() => void understand(speech.text)}><Wand2 />Fazer este pedido</Button>}

        {plan?.kind === "error" && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{plan.text}</p>}
        {plan?.kind === "suggest" && <Card icon={<Wand2 className="size-4" />} title={plan.options.length && !plan.all ? "Você quis dizer…?" : "O que você quer fazer?"}>
          <p className="text-neutral-600">Toque na ação certa. Eu guardo essa frase e da próxima vez já entendo.</p>
          {!plan.all && plan.options.length > 0 && <div className="grid gap-2">{plan.options.map((id) => <button key={id} type="button" onClick={() => void understand(plan.text, id)} className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white p-3 text-left font-medium hover:border-neutral-300">{intentLabel(id)}<ArrowRight className="size-4" /></button>)}</div>}
          {(plan.all || !plan.options.length) ? <div className="max-h-[45vh] space-y-3 overflow-y-auto">{[...new Set(intents.map((i) => i.group))].map((g) => <div key={g}><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">{g}</p><div className="flex flex-wrap gap-1.5">{intents.filter((i) => i.group === g).map((i) => <button key={i.id} type="button" onClick={() => void understand(plan.text, i.id)} className="rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-xs">{i.label}</button>)}</div></div>)}</div>
            : <Button variant="ghost" size="sm" onClick={() => setPlan({ ...plan, all: true })}>Outra coisa…</Button>}
        </Card>}
        {plan && plan.kind !== "suggest" && guessed && <div className="flex items-center justify-between gap-2 text-xs text-neutral-500">
          <span>{guessed.how === "aprendido" ? "Entendi pelo que você me ensinou" : guessed.how === "parecido" ? "Entendi pela frase mais parecida" : guessed.how === "escolhido" ? "Aprendido" : "Entendi"}: <b>{intentLabel(guessed.intent)}</b></span>
          {guessed.how !== "escolhido" && <button type="button" className="font-medium text-red-700 underline-offset-2 hover:underline" onClick={() => setPlan({ kind: "suggest", text: guessed.text, options: classify(guessed.text, [...(learned ?? []), ...seedExamples], clientNames()).map((g) => g.intent).filter((i) => i !== guessed.intent).slice(0, 3) })}>Não era isso</button>}
        </div>}

        {plan?.kind === "start_quote" && <Card icon={<Play className="size-4" />} title={`Iniciar orçamento nº ${plan.detail.quote.id}`}>
          <p className="font-semibold">{plan.detail.quote.client}</p>
          <p className="text-neutral-600">{plan.detail.quote.service} · {brl(plan.detail.quote.amountCents)}</p>
          <p className="text-neutral-600">{plan.note}</p>
          {plan.action !== "none" ? <Confirm busy={busy} label="Confirmar e começar" onConfirm={confirm} onCancel={reset} />
            : <Button variant="outline" onClick={() => openOs(plan.appointmentId)}><Wrench />Abrir a OS</Button>}
        </Card>}

        {plan?.kind === "os" && <Card icon={<Wrench className="size-4" />} title={stepVerb[plan.to]}>
          <p className="font-semibold">OS nº {plan.row.number} · {plan.row.client}</p>
          <p className="text-neutral-600">{[plan.row.vehicleLabel, plan.row.service].filter(Boolean).join(" · ")}</p>
          <p className="text-neutral-600">Agora: <strong>{workOrderLabel(plan.row.status)}</strong>{plan.steps.length ? <> → <strong>{plan.steps.map((s) => workOrderLabel(s)).join(" → ")}</strong></> : null}</p>
          {plan.to === "concluido" && <p className="text-neutral-600">Depois de confirmar, o aviso para o cliente buscar o carro já aparece pronto para enviar.</p>}
          {plan.steps.length ? <Confirm busy={busy} label="Confirmar" onConfirm={confirm} onCancel={reset} /> : <p className="text-emerald-700">Já está nessa etapa.</p>}
        </Card>}

        {plan?.kind === "choose" && <Card icon={<Wrench className="size-4" />} title={`${stepVerb[plan.to]}: ${plan.reason}`}>
          <div className="grid gap-2">{plan.options.map((r) => <button key={r.appointmentId} type="button" onClick={() => setPlan({ kind: "os", row: r, to: plan.to, steps: stepsTo(r.status, plan.to, plan.alsoStart) })}
            className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white p-3 text-left hover:border-neutral-300">
            <span className="min-w-0"><span className="block truncate font-medium">OS nº {r.number} · {r.client}</span><span className="block truncate text-xs text-neutral-500">{[r.vehicleLabel, workOrderLabel(r.status)].filter(Boolean).join(" · ")}</span></span><ArrowRight className="size-4 shrink-0" /></button>)}</div>
        </Card>}

        {plan?.kind === "info" && <Card icon={plan.title.startsWith("Agenda") ? <CalendarDays className="size-4" /> : <CircleDollarSign className="size-4" />} title={plan.title}>
          {plan.lines.length ? <ul className="space-y-1">{plan.lines.map((l, i) => <li key={i} className="flex justify-between gap-3"><span className="min-w-0 truncate">{l.left}</span>{l.right && <span className="shrink-0 font-medium tabular-nums">{l.right}</span>}</li>)}</ul> : <p className="text-neutral-600">{plan.empty}</p>}
          {plan.go && <Button variant="outline" size="sm" onClick={() => { setOpen(false); navigate(plan.go!.view, plan.go!.params ?? {}); }}>{plan.go.label}</Button>}
        </Card>}

        {plan?.kind === "help" && <Card icon={<Wand2 className="size-4" />} title="O que você pode pedir">
          <ul className="list-disc space-y-1 pl-4 text-neutral-700">
            <li><b>Cliente:</b> “cliente Wagner”, “cadastra o cliente João, telefone…”, “cadastra o carro do Wagner, Onix placa…”, “manda mensagem pro Wagner”</li>
            <li><b>Orçamento:</b> fale cliente, carro e serviços · “manda o orçamento 12”, “PDF do orçamento 12”, “aprova/recusa o orçamento 12”</li>
            <li><b>OS:</b> “inicia a OS do orçamento 12”, “recebi o carro do João”, “finaliza o carro do pátio”, “entreguei o carro da Maria”, “anota na OS do Moacir: …”</li>
            <li><b>Agenda:</b> “agenda o Moacir amanhã às 8 pra lavagem completa”, “remarca o Moacir pra sexta às 14”, “cancela/confirma o horário do Wagner”, “o que eu tenho amanhã?”</li>
            <li><b>Serviço feito:</b> “lança 3 lavagens simples de 50 de ontem”, “lavei 2 carros hoje, 75 cada no Pix”, “lança uma completa do Wagner de 75, fiado”</li>
            <li><b>Dinheiro:</b> “recebi 80 do João no Pix”, “gastei 45 de shampoo”, “conta de água de 90 vence dia 10”, “paguei a conta de água”, “gera um Pix de 75 pro João”, “quanto recebi hoje?”</li>
            <li><b>Estoque e vistoria:</b> “chegou 5 litros de shampoo, paguei 80”, “nova vistoria do Moacir”</li>
            <li><b>Telas:</b> “abre o financeiro”, “abre a precificação”, “mostra os orçamentos aguardando”…</li>
          </ul>
        </Card>}

        {plan?.kind === "schedule_new" && <Card icon={<CalendarDays className="size-4" />} title={`Agendar · ${plan.dateLabel} (${dateBR(plan.date)})`}>
          {plan.voice.client ? <p className="font-semibold">{plan.voice.client.name}{plan.voice.vehicleModel ? ` · ${plan.voice.vehicleModel}` : ""}</p>
            : <p className="rounded-lg bg-amber-50 p-2 text-amber-900">{plan.voice.clientOptions.length ? <>Qual cliente? {plan.voice.clientOptions.map((o) => <button key={o.id} type="button" className="ml-1 rounded-full border border-amber-300 bg-white px-2 py-0.5 text-xs" onClick={() => setPlan({ ...plan, voice: { ...plan.voice, client: o, clientOptions: [] } })}>{o.name}</button>)}</> : <>{plan.voice.spokenName || "Cliente"} sem cadastro. <button type="button" className="underline" onClick={() => setPlan({ kind: "register_client", who: { name: plan.voice.newClient?.name ?? plan.voice.spokenName, phone: plan.voice.newClient?.phone ?? "", plate: plan.voice.newClient?.plate ?? "" }, carText: plan.voice.newClient?.carText ?? "", existing: [], form: true })}>Cadastrar</button> e depois peça de novo.</>}</p>}
          {plan.voice.items.length ? <ul>{plan.voice.items.map((it, i) => <li key={i} className="flex justify-between gap-2"><span>{it.name}</span><span className="tabular-nums">{it.priceCents !== null ? brl(it.priceCents) : "—"}</span></li>)}</ul> : <p className="text-amber-800">Não ouvi o serviço. Fale de novo com o serviço (ex.: “lavagem completa”).</p>}
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-neutral-500">Horário<input type="time" className="mt-1 block h-10 w-full rounded-md border bg-white px-2 text-sm text-neutral-900" value={plan.time} onChange={(e) => setPlan({ ...plan, time: e.target.value })} /></label>
            <label className="text-xs text-neutral-500">Duração (min)<input inputMode="numeric" className="mt-1 block h-10 w-full rounded-md border bg-white px-2 text-sm text-neutral-900" value={plan.duration} onChange={(e) => setPlan({ ...plan, duration: e.target.value })} /></label>
          </div>
          {plan.busyDay.length > 0 && <p className="text-xs text-neutral-500">Já marcado nesse dia: {plan.busyDay.map((r) => `${hhmm(r.time)} ${r.client}`).join(" · ")}</p>}
          {plan.voice.items.length > 0 && plan.voice.client && <Confirm busy={busy} label="Confirmar agendamento" onConfirm={confirm} onCancel={reset} />}
        </Card>}

        {plan?.kind === "appts" && <Card icon={<CalendarDays className="size-4" />} title={plan.title}>
          <div className="grid gap-2">{plan.list.map((r) => <button key={r.id} type="button" onClick={() => setPlan({ kind: "appt", action: plan.action, row: r, date: plan.date || r.date, time: plan.time || hhmm(r.time) })} className="rounded-xl border border-neutral-200 bg-white p-3 text-left"><span className="block font-medium">{r.client}</span><span className="block text-xs text-neutral-500">{dateBR(r.date)} às {hhmm(r.time)} · {r.service}</span></button>)}</div>
        </Card>}
        {plan?.kind === "appt" && <Card icon={<CalendarDays className="size-4" />} title={plan.action === "move" ? "Remarcar horário" : plan.action === "cancel" ? "Cancelar horário" : "Confirmar horário"}>
          <p className="font-semibold">{plan.row.client}</p>
          <p className="text-neutral-600">{plan.row.service}</p>
          <p className="text-neutral-600">Marcado: {dateBR(plan.row.date)} às {hhmm(plan.row.time)}</p>
          {plan.action === "move" && <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-neutral-500">Nova data<input type="date" className="mt-1 block h-10 w-full rounded-md border bg-white px-2 text-sm text-neutral-900" value={plan.date} onChange={(e) => setPlan({ ...plan, date: e.target.value })} /></label>
            <label className="text-xs text-neutral-500">Novo horário<input type="time" className="mt-1 block h-10 w-full rounded-md border bg-white px-2 text-sm text-neutral-900" value={plan.time} onChange={(e) => setPlan({ ...plan, time: e.target.value })} /></label>
          </div>}
          {plan.action === "cancel" && <p className="text-amber-800">O horário e a OS dele são cancelados. Pagamento já recebido impede o cancelamento.</p>}
          <Confirm busy={busy} label={plan.action === "move" ? "Remarcar" : plan.action === "cancel" ? "Cancelar horário" : "Confirmar horário"} onConfirm={confirm} onCancel={reset} />
        </Card>}

        {plan?.kind === "receive" && <Card icon={<CircleDollarSign className="size-4" />} title={`Recebimento${plan.amountCents ? ` de ${brl(plan.amountCents)}` : ""}${plan.client.name ? ` · ${plan.client.name}` : ""} (${paymentLabels[plan.method] ?? plan.method})`}>
          {plan.incomes.length > 0 ? <>
            <p className="text-neutral-600">{plan.incomes.length === 1 ? "Valor em aberto:" : "Qual valor em aberto ele pagou?"}</p>
            <div className="grid gap-2">{plan.incomes.map((i) => { const left = i.amountCents - (i.paidCents ?? 0); return <button key={i.id} type="button" onClick={() => setPlan({ ...plan, pick: i.id })} className={`rounded-xl border p-3 text-left ${plan.pick === i.id ? "border-emerald-600 bg-emerald-50" : "border-neutral-200 bg-white"}`}><span className="flex justify-between gap-2 font-medium"><span className="truncate">{i.client}</span><span className="tabular-nums">{brl(left)}</span></span><span className="block truncate text-xs text-neutral-500">{dateBR(i.date)} · {i.service}</span></button>; })}</div>
            {plan.pick && plan.amountCents && (() => { const i = plan.incomes.find((x) => x.id === plan.pick)!; const left = i.amountCents - (i.paidCents ?? 0); return left !== plan.amountCents ? <p className="rounded-lg bg-amber-50 p-2 text-amber-900">Você falou {brl(plan.amountCents)}, mas o valor em aberto é {brl(left)}. Confirmar dá baixa no valor inteiro. Pagamento parcial: registre na OS, em Extrato.</p> : null; })()}
            {plan.pick && <Confirm busy={busy} label="Confirmar recebimento" onConfirm={confirm} onCancel={reset} />}
            {plan.amountCents && <Button variant="ghost" size="sm" onClick={() => setPlan({ ...plan, incomes: [], pick: null })}>Não é nenhum desses: lançar como ganho avulso</Button>}
          </> : <>
            <p className="text-neutral-600">{plan.client.name ? `${plan.client.name} não tem valor em aberto.` : "Nenhum valor em aberto."} Lançar como <b>ganho avulso</b>{plan.amountCents ? ` de ${brl(plan.amountCents)}` : ""}?</p>
            {plan.amountCents ? <Confirm busy={busy} label="Lançar ganho" onConfirm={confirm} onCancel={reset} /> : <p className="text-amber-800">Fale o valor. Ex.: “recebi 80 do João no Pix”.</p>}
          </>}
        </Card>}

        {plan?.kind === "sale" && (() => { const unit = Math.round(Number(plan.amount.replace(/\./g, "").replace(",", ".")) * 100) || 0, n = Math.floor(Number(plan.count)) || 0; const inp = "mt-1 block h-10 w-full rounded-md border bg-white px-2 text-sm text-neutral-900"; return <Card icon={<CircleDollarSign className="size-4" />} title={`Lançar serviço feito · ${plan.c.dateLabel}`}>
          <label className="block text-xs text-neutral-500">Serviço<input list="ms-servicos-voz" className={inp} value={plan.c.service} onChange={(e) => setPlan({ ...plan, c: { ...plan.c, service: e.target.value } })} /></label>
          <datalist id="ms-servicos-voz">{services.map((x) => <option key={x.id} value={x.name} />)}</datalist>
          <div className="grid grid-cols-3 gap-2">
            <label className="text-xs text-neutral-500">Carros<input inputMode="numeric" className={inp} value={plan.count} onChange={(e) => setPlan({ ...plan, count: e.target.value.replace(/\D/g, "").slice(0, 2) })} /></label>
            <label className="text-xs text-neutral-500">Valor cada (R$)<input inputMode="decimal" className={inp} value={plan.amount} onChange={(e) => setPlan({ ...plan, amount: e.target.value.replace(/[^\d,.]/g, "") })} /></label>
            <label className="text-xs text-neutral-500">Data<input type="date" className={inp} value={plan.c.date} onChange={(e) => setPlan({ ...plan, c: { ...plan.c, date: e.target.value } })} /></label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-neutral-500">Cliente<select className={inp} value={plan.clientId ?? ""} onChange={(e) => setPlan({ ...plan, clientId: e.target.value ? Number(e.target.value) : null })}><option value="">{plan.c.who.name || "Cliente avulso"}</option>{clients.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label className="text-xs text-neutral-500">Pagamento<select className={inp} value={plan.c.paid ? plan.c.method : "pendente"} onChange={(e) => setPlan({ ...plan, c: { ...plan.c, paid: e.target.value !== "pendente", method: e.target.value === "pendente" ? plan.c.method : e.target.value } })}>{["pix", "dinheiro", "cartao", "transferencia"].map((m) => <option key={m} value={m}>Recebido · {paymentLabels[m] ?? m}</option>)}<option value="pendente">A receber (fiado)</option></select></label>
          </div>
          <p className="text-base font-semibold">{n > 1 ? `${n} × ${brl(unit)} = ` : ""}{brl(unit * n)}</p>
          <Confirm busy={busy} label={n > 1 ? `Lançar ${n} serviços` : "Lançar serviço"} onConfirm={confirm} onCancel={reset} />
        </Card>; })()}

        {plan?.kind === "expense" && <Card icon={<CircleDollarSign className="size-4" />} title={plan.c.pending ? "Lançar conta a pagar" : "Lançar despesa"}>
          <label className="block text-xs text-neutral-500">Descrição<input className="mt-1 block h-10 w-full rounded-md border bg-white px-2 text-sm text-neutral-900" value={plan.c.description} onChange={(e) => setPlan({ ...plan, c: { ...plan.c, description: e.target.value } })} /></label>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-neutral-500">Categoria<select className="mt-1 block h-10 w-full rounded-md border bg-white px-2 text-sm text-neutral-900" value={plan.c.category} onChange={(e) => setPlan({ ...plan, c: { ...plan.c, category: e.target.value } })}>{["Produtos", "Equipamentos", "Combustível", "Marketing", "Manutenção", "Ajuda de custo", "Outros"].map((x) => <option key={x}>{x}</option>)}</select></label>
            <label className="text-xs text-neutral-500">{plan.c.pending ? "Vencimento" : "Data"}<input type="date" className="mt-1 block h-10 w-full rounded-md border bg-white px-2 text-sm text-neutral-900" value={plan.c.date} onChange={(e) => setPlan({ ...plan, c: { ...plan.c, date: e.target.value } })} /></label>
          </div>
          <p className="text-base font-semibold">{brl(plan.c.amountCents)} {plan.c.pending ? "· a pagar" : `· pago no ${paymentLabels[plan.c.method] ?? plan.c.method}`}</p>
          <Confirm busy={busy} label="Lançar" onConfirm={confirm} onCancel={reset} />
        </Card>}

        {plan?.kind === "bill" && <Card icon={<CircleDollarSign className="size-4" />} title="Qual conta você pagou?">
          <div className="grid gap-2">{plan.list.map((e) => <button key={e.id} type="button" disabled={busy} onClick={async () => { setBusy(true); try { await ops("expense_pay", { id: e.id, data: { date: localToday(), paymentMethod: plan.method } }); bump(); setDone({ text: `Conta paga: ${e.description}, ${brl(e.amountCents)}.` }); setPlan(null); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); } }}
            className="flex justify-between gap-2 rounded-xl border border-neutral-200 bg-white p-3 text-left"><span><span className="block font-medium">{e.description}</span><span className="block text-xs text-neutral-500">vence {dateBR(e.date)}</span></span><span className="font-semibold tabular-nums">{brl(e.amountCents)}</span></button>)}</div>
          <p className="text-xs text-neutral-500">Tocar na conta já marca como paga hoje ({paymentLabels[plan.method] ?? plan.method}).</p>
        </Card>}

        {plan?.kind === "pix" && <Card icon={<CircleDollarSign className="size-4" />} title={`Pix de ${brl(plan.amountCents)}${plan.clientName ? ` · ${plan.clientName}` : ""}`}>
          <PixChargeButton size="default" className="min-h-11 w-full" amountCents={plan.amountCents} reference={plan.reference} phone={plan.phone} clientName={plan.clientName} />
        </Card>}

        {plan?.kind === "note_pick" && <Card icon={<Wrench className="size-4" />} title="Em qual OS anotar?">
          <p className="text-neutral-600">“{plan.text}”</p>
          <div className="grid gap-2">{plan.options.map((r) => <button key={r.appointmentId} type="button" onClick={() => setPlan({ kind: "note", row: r, note: plan.note, text: plan.text })} className="rounded-xl border border-neutral-200 bg-white p-3 text-left"><span className="block font-medium">OS nº {r.number} · {r.client}</span><span className="block text-xs text-neutral-500">{[r.vehicleLabel, workOrderLabel(r.status)].filter(Boolean).join(" · ")}</span></button>)}</div>
        </Card>}
        {plan?.kind === "note" && <Card icon={<Wrench className="size-4" />} title={`Anotar na OS nº ${plan.row.number} · ${plan.row.client}`}>
          <select className="h-10 w-full rounded-md border bg-white px-2" value={plan.note} onChange={(e) => setPlan({ ...plan, note: e.target.value })}><option value="observacao">Observação</option><option value="ocorrencia">Ocorrência</option><option value="reclamacao">Reclamação do cliente</option><option value="garantia">Garantia / retorno</option></select>
          <Textarea rows={2} value={plan.text} onChange={(e) => setPlan({ ...plan, text: e.target.value })} className="bg-white" />
          <Confirm busy={busy} label="Anotar" onConfirm={confirm} onCancel={reset} />
        </Card>}

        {plan?.kind === "stock" && <Card icon={<Package className="size-4" />} title={`Entrada no estoque · ${plan.c.quantity.toLocaleString("pt-BR")} ${plan.c.unit}`}>
          {plan.product ? <p className="font-semibold">{plan.product.name}</p> : <>
            <p className="text-neutral-600">{plan.options.length ? "Qual produto?" : "Nenhum produto cadastrado. Cadastre na tela de estoque."}</p>
            <div className="flex flex-wrap gap-1.5">{plan.options.slice(0, 10).map((p) => <button key={p.id} type="button" onClick={() => setPlan({ ...plan, product: p })} className="rounded-full border bg-white px-2.5 py-1 text-xs">{p.name}</button>)}</div>
          </>}
          <p className="text-neutral-600">{plan.c.costCents ? `Compra de ${brl(plan.c.costCents)} (${paymentLabels[plan.c.method] ?? plan.c.method}) — entra também em Despesas.` : "Sem valor falado: entra como estoque, sem despesa."}</p>
          {plan.product && plan.product.unit !== plan.c.unit && <p className="rounded-lg bg-amber-50 p-2 text-amber-900">{plan.product.name} é controlado em {plan.product.unit}, e você falou em {plan.c.unit}. Registre pela tela de estoque.</p>}
          {plan.product && <Confirm busy={busy} label="Dar entrada" onConfirm={confirm} onCancel={reset} />}
        </Card>}

        {plan?.kind === "quote_act" && <Card icon={<FileText className="size-4" />} title={`${plan.action === "approve" ? "Aprovar" : "Recusar"} orçamento nº ${plan.detail.quote.id}`}>
          <p className="font-semibold">{plan.detail.quote.client}</p>
          <p className="text-neutral-600">{plan.detail.quote.service} · {brl(plan.detail.quote.amountCents)}</p>
          {plan.action === "refuse" && <p className="text-amber-800">O valor sai de “A receber” e o horário/OS ligados são cancelados.</p>}
          <Confirm busy={busy} label={plan.action === "approve" ? "Aprovar" : "Recusar"} onConfirm={confirm} onCancel={reset} />
        </Card>}

        {plan?.kind === "client" && (plan.carText || plan.plate) && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <span className="min-w-0 flex-1">{[plan.carText, plan.plate && `placa ${plan.plate}`].filter(Boolean).join(", ")} não está no cadastro de {plan.client.name.split(" ")[0]}.</span>
          <Button size="sm" className="bg-neutral-950 text-white" onClick={() => setPlan({ kind: "register_vehicle", client: plan.client, carText: plan.carText ?? "", plate: plan.plate ?? "" })}><Car />Cadastrar esse carro</Button>
        </div>}
        {plan?.kind === "client" && <ClientCard client={plan.client} note={plan.note} focus={plan.focus}
          onGo={(view, params) => { setOpen(false); navigate(view, params); }} onAddCar={() => setPlan({ kind: "register_vehicle", client: plan.client, carText: plan.carText ?? "", plate: plan.plate ?? "" })} />}

        {plan?.kind === "clients" && <Card icon={<UserRound className="size-4" />} title={plan.title}>
          <div className="grid gap-2">{plan.list.slice(0, 8).map((c) => <button key={c.id} type="button" onClick={() => setPlan(plan.then === "vehicle" ? { kind: "register_vehicle", client: c, carText: plan.carText ?? "", plate: plan.plate ?? "" } : { kind: "client", client: c, focus: plan.then === "contact" ? (plan.whatsapp ? "whatsapp" : "telefone") : undefined })}
            className="flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white p-3 text-left hover:border-neutral-300">
            <span className="min-w-0"><span className="block truncate font-medium">{c.name}</span><span className="block truncate text-xs text-neutral-500">{[c.phone, c.vehicles.map((v) => [v.model, plateLabel(v.plate)].filter(Boolean).join(" ")).join(", ")].filter(Boolean).join(" · ") || "Sem telefone"}</span></span><ArrowRight className="size-4 shrink-0" /></button>)}</div>
        </Card>}

        {plan?.kind === "register_client" && !plan.form && <Card icon={<UserPlus className="size-4" />} title={plan.existing.length ? "Já existe cliente parecido" : `${plan.who.name || "Esse cliente"} não tem cadastro`}>
          {plan.existing.length > 0 ? <>
            <div className="grid gap-2">{plan.existing.slice(0, 5).map((c) => <button key={c.id} type="button" onClick={() => setPlan({ kind: "client", client: c })} className="rounded-xl border border-neutral-200 bg-white p-3 text-left"><span className="block font-medium">{c.name}</span><span className="block text-xs text-neutral-500">{c.phone || "Sem telefone"}</span></button>)}</div>
            <p className="text-neutral-600">É um desses? Toque nele. Se for outra pessoa com o mesmo nome, cadastre assim mesmo.</p>
          </> : <p className="text-neutral-600">Quer cadastrar agora?{[plan.who.phone && ` Telefone ${plan.who.phone}.`, plan.carText && ` Carro ${plan.carText}.`, plan.who.plate && ` Placa ${plateLabel(plan.who.plate)}.`].filter(Boolean).join("")}</p>}
          <Button className="bg-neutral-950 text-white hover:bg-neutral-800" onClick={() => setPlan({ ...plan, form: true })}><UserPlus />{plan.existing.length ? "Cadastrar outro cliente" : "Cadastrar"}</Button>
        </Card>}
        {plan?.kind === "register_client" && plan.form && <Card icon={<UserPlus className="size-4" />} title="Novo cliente">
          <p className="text-xs text-neutral-500">Já veio com o que você falou. Complete o que faltar.</p>
          <ClientForm client={{ name: plan.who.name, phone: plan.who.phone }} presetCar={plan.carText} presetPlate={plan.who.plate} submitLabel="Cadastrar cliente"
            onUseOwner={(cid) => { const c = clients.find((x) => x.id === cid); if (c) setPlan({ kind: "client", client: c }); }}
            onSaved={async (id) => { const rows = await reloadClients(); const c = rows.find((x) => x.id === id); toast.success("Cliente cadastrado."); if (c) setPlan({ kind: "client", client: c, note: "Cadastrado agora." }); }} />
        </Card>}
        {plan?.kind === "register_vehicle" && <Card icon={<Car className="size-4" />} title={`Carro de ${plan.client.name}`}>
          <VehicleForm clientId={plan.client.id} presetCar={plan.carText} presetPlate={plan.plate} onCancel={() => setPlan({ kind: "client", client: plan.client })}
            onSaved={async () => { const rows = await reloadClients(); const c = rows.find((x) => x.id === plan.client.id); toast.success("Carro cadastrado."); setPlan({ kind: "client", client: c ?? plan.client, note: "Carro cadastrado agora." }); }} />
        </Card>}

        {done && <div className="space-y-3">
          <p className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm font-medium text-emerald-900"><Check className="size-4" />{done.text}</p>
          {done.detail && <TrackingNotify detail={done.detail} />}
          <div className="grid grid-cols-2 gap-2">
            {done.appointmentId && <Button variant="outline" onClick={() => openOs(done.appointmentId)}><FileText />Abrir a OS</Button>}
            <Button variant="outline" onClick={() => { reset(); speech.start(); }}><Mic />Outro pedido</Button>
          </div>
        </div>}
      </div>
    </Modal>
  </>;
}

function Card({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <div className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-sm">
    <p className="flex items-center gap-2 font-semibold">{icon}{title}</p>
    {children}
  </div>;
}

function Confirm({ busy, label, onConfirm, onCancel }: { busy: boolean; label: string; onConfirm: () => void; onCancel: () => void }) {
  return <div className="grid grid-cols-[1fr_auto] gap-2 pt-1">
    <Button className="min-h-11 bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy} onClick={onConfirm}><Check />{busy ? "Fazendo..." : label}</Button>
    <Button variant="outline" className="min-h-11" disabled={busy} onClick={onCancel}>Voltar</Button>
  </div>;
}

/** Cliente achado pela fala: dados, carros e o que dá para fazer com ele. */
function ClientCard({ client, note, focus, onGo, onAddCar }: { client: ClientRow; note?: string; focus?: "whatsapp" | "telefone"; onGo: (view: string, params?: Record<string, string | number>) => void; onAddCar: () => void }) {
  const first = client.name.split(" ")[0];
  const digits = client.phone.replace(/\D/g, "");
  return <Card icon={<UserRound className="size-4" />} title={client.name}>
    {note && <p className="text-emerald-700">{note}</p>}
    <p className={focus ? "text-base font-semibold" : "text-neutral-700"}>{client.phone || "Sem telefone no cadastro"}</p>
    <p className="text-neutral-600">{client.completedCount ? `${client.completedCount} serviço(s) feito(s)` : "Ainda sem serviço concluído"}{client.lastServiceDate ? ` · último em ${dateBR(client.lastServiceDate)}` : ""}</p>
    {client.vehicles.length > 0 ? <ul className="space-y-0.5">{client.vehicles.map((v) => <li key={v.id} className="flex items-center gap-1.5 text-neutral-700"><Car className="size-3.5" />{vehicleName(v) || v.model}{v.plate ? ` · ${plateLabel(v.plate)}` : ""}</li>)}</ul> : <p className="text-neutral-500">Nenhum carro cadastrado.</p>}
    <div className="grid grid-cols-2 gap-2 pt-1">
      {client.phone && <Button asChild className={focus === "whatsapp" ? "bg-emerald-600 text-white hover:bg-emerald-700" : ""} variant={focus === "whatsapp" ? "default" : "outline"}><a href={whatsappLink(`Olá, ${first}! Aqui é da MS AUTO DETAILS.`, client.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle />WhatsApp</a></Button>}
      {client.phone && <Button asChild variant="outline"><a href={`tel:${digits}`}><Phone />Ligar</a></Button>}
      <Button variant="outline" onClick={() => onGo("quotes", { new: 1, client: client.id })}><FileText />Novo orçamento</Button>
      <Button variant="outline" onClick={() => onGo("clients", { open: client.id })}><UserRound />Abrir ficha</Button>
      <Button variant="outline" className="col-span-2" onClick={onAddCar}><Plus />Cadastrar outro carro</Button>
    </div>
  </Card>;
}
