"use client";
/* Assistente da MS: microfone em todas as telas. Fala → entende → mostra o que vai fazer → você confirma. */
import { useState, type ReactNode } from "react";
import { ArrowRight, CalendarDays, Car, Check, CircleDollarSign, FileText, MessageCircle, Mic, Phone, Play, Plus, Square, UserPlus, UserRound, Wand2, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Modal } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { useSpeech } from "@/components/use-speech";
import { TrackingNotify } from "@/components/tracking";
import { defaultDuration, startNow } from "@/components/quotes";
import { addDays, brl, dateBR, errorMessage, hhmm, ops, plateLabel, read, vehicleName, whatsappLink, workOrderLabel, type AppointmentRow, type ClientRow, type Overview, type QuoteDetail, type Report, type WorkOrderDetail, type WorkOrderRow } from "@/lib/gestao";
import { findClients, parseCommand, periodRange, pickWorkOrder, stepsTo, type Command, type OsRow, type OsStep, type Who } from "@/lib/voice-assistant-rules";
import { ClientForm, VehicleForm } from "@/components/pickers";
import { parseVoiceQuote } from "@/lib/voice-quote-rules";

const stepVerb: Record<OsStep, string> = { recebido: "Receber o carro", em_execucao: "Começar o serviço", concluido: "Finalizar o serviço", entregue: "Marcar como entregue" };

type Plan =
  | { kind: "start_quote"; detail: QuoteDetail; action: "approve" | "schedule" | "steps" | "none"; appointmentId?: number; steps?: OsStep[]; note?: string }
  | { kind: "os"; row: OsRow; steps: OsStep[]; to: OsStep }
  | { kind: "choose"; to: OsStep; alsoStart?: boolean; options: OsRow[]; reason: string }
  | { kind: "info"; title: string; lines: { left: string; right?: string }[]; empty?: string; go?: { view: string; label: string; params?: Record<string, string | number> } }
  | { kind: "client"; client: ClientRow; note?: string; focus?: "whatsapp" | "telefone" }
  | { kind: "clients"; list: ClientRow[]; title: string; then: "show" | "vehicle" | "contact"; carText?: string; plate?: string; whatsapp?: boolean }
  | { kind: "register_client"; who: Who; carText: string; existing: ClientRow[]; form: boolean }
  | { kind: "register_vehicle"; client: ClientRow; carText: string; plate: string }
  | { kind: "error"; text: string };

export function VoiceAssistant() {
  const { services, clients, navigate, bump, reloadClients } = useGestao();
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null), [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ text: string; detail?: WorkOrderDetail; appointmentId?: number } | null>(null);
  const speech = useSpeech((t) => void understand(t));
  const looksLikeQuote = (t: string) => parseVoiceQuote(t, { services, clients, pricing: null }).items.length > 0;

  async function understand(text: string) {
    if (!text.trim()) return;
    setPlan(null); setDone(null);
    const c: Command = parseCommand(text, new Date(), looksLikeQuote);
    try {
      if (c.kind === "quote") { setOpen(false); navigate("quotes", { new: 1, fala: c.text }); return; }
      if (c.kind === "go") { setOpen(false); navigate(c.view, c.params ?? {}); toast.success(`Abrindo ${c.label}.`); return; }
      if (c.kind === "unknown") { setPlan({ kind: "error", text: "Não entendi o pedido. Tente: “cliente Wagner”, “cadastra o cliente João, telefone…”, “inicia a OS do orçamento 5”, “finaliza o carro do pátio”, “o que eu tenho amanhã?”, “quanto recebi hoje?” ou fale um orçamento." }); return; }
      if (c.kind === "start_quote") { setPlan(await planQuote(c.quoteId)); return; }
      if (c.kind === "client_find" || c.kind === "client_contact") {
        const list = findClients(clients, c.who);
        const label = c.who.name || (c.who.plate ? `placa ${plateLabel(c.who.plate)}` : c.who.phone);
        const focus = c.kind === "client_contact" ? (c.whatsapp ? "whatsapp" as const : "telefone" as const) : undefined;
        if (list.length === 1) setPlan({ kind: "client", client: list[0], focus, note: c.who.plate ? `Dono da placa ${plateLabel(c.who.plate)}.` : undefined });
        else if (list.length > 1) setPlan({ kind: "clients", list, title: `Achei ${list.length} clientes com “${label}”. Qual?`, then: c.kind === "client_contact" ? "contact" : "show", whatsapp: c.kind === "client_contact" && c.whatsapp });
        else setPlan({ kind: "register_client", who: c.who, carText: "", existing: [], form: false });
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
      if (plan.kind === "start_quote") {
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
  function reset() { setPlan(null); setDone(null); speech.setText(""); }

  return <>
    <button type="button" aria-label="Assistente por voz" onClick={() => { reset(); setOpen(true); }}
      className="fixed bottom-24 right-4 z-30 grid size-14 place-items-center rounded-full bg-neutral-950 text-white shadow-lg shadow-black/25 transition active:scale-95 lg:bottom-6 lg:right-6">
      <Mic className="size-6" />
    </button>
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

        {plan?.kind === "client" && <ClientCard client={plan.client} note={plan.note} focus={plan.focus}
          onGo={(view, params) => { setOpen(false); navigate(view, params); }} onAddCar={() => setPlan({ kind: "register_vehicle", client: plan.client, carText: "", plate: "" })} />}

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
  return <div className="grid grid-cols-2 gap-2 pt-1">
    <Button className="min-h-11 bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy} onClick={onConfirm}><Check />{busy ? "Fazendo..." : label}</Button>
    <Button variant="outline" className="min-h-11" disabled={busy} onClick={onCancel}>Cancelar</Button>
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
