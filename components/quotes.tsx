"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Calculator, CalendarCheck2, CalendarPlus, Car, Check, ClipboardCheck, Clock, FileText, MessageCircle, Pencil, Play, Plus, Search, Send, ThumbsDown, UserRound, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { AreaField, Empty, ErrorBox, Form, Loading, Modal, PageHeader, Pill, Segmented, TextField, quoteTone, useLoad, useOnChange } from "@/components/kit";
import { ClientPicker, VehiclePicker } from "@/components/pickers";
import { QuoteBenefits } from "@/components/loyalty";
import { QuoteProgram } from "@/components/program";
import { usePricing } from "@/components/sales";
import { repriceDraft, sizeLabels } from "@/lib/sales-rules";
import { vehicleSizeOf } from "@/lib/vehicle-rules";
import { useGestao } from "@/components/gestao-context";
import { ConfirmAction, useOperations } from "@/components/operations-shared";
import { QuoteCalculator, QuoteTotals } from "@/components/quote-calculator";
import { QuoteShareContent } from "@/components/quote-share";
import { VoiceQuote } from "@/components/voice-quote";
import { PixChargeButton } from "@/components/pix";
import { calculateQuoteDraft, draftFromCalculation, emptyQuoteDraft, type QuoteDraft } from "@/lib/quote-calculator";
import { addDays, brl, dateBR, dateTimeBR, decisionLabel, errorMessage, hhmm, localToday, ops, plateLabel, quoteStatusLabel, read, vehicleName, type AppointmentRow, type ClientRow, type QuoteDetail } from "@/lib/gestao";
import { sitePath } from "@/lib/site-path";
import type { Quote } from "@/lib/types";

/* ------------------------------ agenda ------------------------------ */
export type ScheduleValue = { date: string; time: string; durationMinutes: string; location: string };

/** Data, horário e duração, mostrando o que já está marcado no dia escolhido. */
export function ScheduleFields({ value, onChange, ignoreId }: { value: ScheduleValue; onChange: (value: ScheduleValue) => void; ignoreId?: number | null }) {
  const { settings } = useGestao();
  const [loaded, setLoaded] = useState<{ date: string; rows: AppointmentRow[] } | null>(null);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(value.date);
  useEffect(() => {
    if (!validDate) return;
    let active = true;
    read<AppointmentRow[]>("calendar", { start: value.date, end: addDays(value.date, 1) }).then((rows) => { if (active) setLoaded({ date: value.date, rows: rows.filter((r) => r.status !== "cancelado" && r.id !== ignoreId) }); }, () => {});
    return () => { active = false; };
  }, [value.date, ignoreId, validDate]);
  const day = validDate && loaded?.date === value.date ? loaded.rows : null;
  const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const conflict = day && /^\d\d:\d\d/.test(value.time) ? day.find((r) => toMin(hhmm(r.time)) < toMin(value.time) + Number(value.durationMinutes || 60) && toMin(value.time) < toMin(hhmm(r.time)) + r.durationMinutes) : null;
  const free = useMemo(() => {
    if (!day || !settings?.openingTime || !settings?.closingTime) return null;
    const open = toMin(hhmm(settings.openingTime)), close = toMin(hhmm(settings.closingTime));
    const busy = day.map((r) => [toMin(hhmm(r.time)), toMin(hhmm(r.time)) + r.durationMinutes]).sort((a, b) => a[0] - b[0]);
    const gaps: [number, number][] = []; let cursor = open;
    for (const [s, e] of busy) { if (s > cursor) gaps.push([cursor, Math.min(s, close)]); cursor = Math.max(cursor, e); }
    if (cursor < close) gaps.push([cursor, close]);
    const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    return gaps.filter(([s, e]) => e - s >= 30).map(([s, e]) => ({ start: fmt(s), label: `${fmt(s)}–${fmt(e)}` }));
  }, [day, settings]);
  const set = (key: keyof ScheduleValue) => (e: { target: { value: string } }) => onChange({ ...value, [key]: e.target.value });
  return <div className="space-y-3">
    <div className="grid grid-cols-2 gap-3">
      <TextField label="Data" type="date" required value={value.date} onChange={set("date")} />
      <TextField label="Horário" type="time" required value={value.time} onChange={set("time")} />
      <TextField label="Duração (min)" type="number" min={15} max={1440} step={5} required value={value.durationMinutes} onChange={set("durationMinutes")} />
      <TextField label="Local (opcional)" maxLength={300} value={value.location} onChange={set("location")} placeholder="Estúdio ou endereço" />
    </div>
    {day && <div className="rounded-xl bg-neutral-50 p-3 text-sm">
      <p className="font-medium text-neutral-700">{day.length ? `Já marcado em ${dateBR(value.date)}:` : `Nenhum atendimento em ${dateBR(value.date)}.`}</p>
      {day.length > 0 && <ul className="mt-1 space-y-0.5 text-neutral-600">{day.map((r) => <li key={r.id}>{hhmm(r.time)} · {r.durationMinutes} min · {r.client}</li>)}</ul>}
      {free && free.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5"><span className="text-xs text-neutral-500">Livre:</span>{free.map((f) => <button key={f.start} type="button" onClick={() => onChange({ ...value, time: f.start })} className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">{f.label}</button>)}</div>}
    </div>}
    {conflict && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-sm text-amber-900">Esse horário encosta no atendimento de {conflict.client} às {hhmm(conflict.time)}. O sistema vai recusar o conflito.</p>}
  </div>;
}

export function defaultDuration(detail: QuoteDetail | null, services: { id: number; estimatedMinutes?: number | null }[]) {
  const items = detail?.quote.calculation?.items ?? [];
  if (!items.length || items.some((i) => !i.serviceId || !services.find((s) => s.id === i.serviceId)?.estimatedMinutes)) return "60";
  return String(Math.min(1440, items.reduce((sum, i) => sum + (services.find((s) => s.id === i.serviceId)!.estimatedMinutes ?? 0) * i.quantity, 0)));
}

function WorkOrderOption({ open, setOpen, responsible, setResponsible }: { open: boolean; setOpen: (v: boolean) => void; responsible: string; setResponsible: (v: string) => void }) {
  return <div className="space-y-3 rounded-xl border border-neutral-200 p-3">
    <label className="flex items-start gap-3"><Checkbox checked={open} onCheckedChange={(c) => setOpen(c === true)} className="mt-0.5" /><span><span className="block text-sm font-medium">Abrir a ordem de serviço agora</span><span className="block text-xs text-neutral-500">Os serviços do orçamento viram o checklist da OS.</span></span></label>
    {open && <TextField label="Responsável pelo atendimento (opcional)" maxLength={120} value={responsible} onChange={(e) => setResponsible(e.target.value)} />}
  </div>;
}

/* ---------------------------- decisões ---------------------------- */
/** Hora atual (HH:MM), arredondada para baixo em 5 minutos. */
function nowHHMM() { const d = new Date(); const m = Math.floor(d.getMinutes() / 5) * 5; return `${String(d.getHours()).padStart(2, "0")}:${String(m).padStart(2, "0")}`; }

type StartMode = "agora" | "agendar" | "depois";

function StartModePicker({ value, onChange, allowLater = true }: { value: StartMode; onChange: (m: StartMode) => void; allowLater?: boolean }) {
  const options: { value: StartMode; title: string; text: string; icon: ReactNode }[] = [
    { value: "agora", title: "Começar agora", text: "O cliente está aqui", icon: <Play className="size-5" /> },
    { value: "agendar", title: "Agendar horário", text: "Escolher dia e hora", icon: <CalendarPlus className="size-5" /> },
    ...(allowLater ? [{ value: "depois" as const, title: "Agendar depois", text: "Só registrar", icon: <Clock className="size-5" /> }] : []),
  ];
  return <div className={`grid gap-2 ${allowLater ? "grid-cols-3" : "grid-cols-2"}`} role="radiogroup" aria-label="Quando o serviço começa">
    {options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
      className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-center transition ${value === o.value ? (o.value === "agora" ? "border-emerald-600 bg-emerald-600 text-white" : "border-neutral-950 bg-neutral-950 text-white") : "border-neutral-200 bg-white text-neutral-800 hover:border-neutral-300"}`}>
      {o.icon}<span className="text-sm font-semibold leading-tight">{o.title}</span><span className={`text-[11px] leading-tight ${value === o.value ? "text-white/80" : "text-neutral-500"}`}>{o.text}</span>
    </button>)}
  </div>;
}

/** Cliente na loja: agenda para agora, abre a OS e já coloca em execução. */
export async function startNow(quoteId: number, action: "quote_approve" | "quote_schedule", base: Record<string, unknown>, durationMinutes: string, responsible: string) {
  const schedule = { date: localToday(), time: nowHHMM(), durationMinutes, location: "", startNow: true };
  const data = action === "quote_approve" ? { ...base, schedule, openWorkOrder: true, responsible } : { ...schedule, openWorkOrder: true, responsible };
  const result = await ops<{ appointmentId?: number; workOrderNumber?: number }>(action, { id: quoteId, data });
  if (result.appointmentId) {
    await ops("work_order_status", { id: result.appointmentId, data: { status: "recebido" } });
    await ops("work_order_status", { id: result.appointmentId, data: { status: "em_execucao" } });
  }
  return result;
}

/* ---------------------------- decisões ---------------------------- */
export function ApproveForm({ detail, onDone, onStarted }: { detail: QuoteDetail; onDone: () => Promise<void> | void; onStarted?: (appointmentId: number) => void }) {
  const { services, bump } = useGestao();
  const q = detail.quote;
  const [note, setNote] = useState(""), [mode, setMode] = useState<StartMode>("agendar");
  const [schedule, setSchedule] = useState<ScheduleValue>({ date: localToday(), time: "", durationMinutes: defaultDuration(detail, services), location: detail.client?.address ?? "" });
  const [openWo, setOpenWo] = useState(true), [responsible, setResponsible] = useState("");
  const label = mode === "agora" ? <><Play />Aprovar e começar agora</> : mode === "agendar" ? <><Check />Registrar aprovação e agendar</> : <><Check />Registrar aprovação</>;
  return <Form submitLabel={label} onSubmit={async () => {
    if (mode === "agora") {
      const result = await startNow(q.id, "quote_approve", { note }, schedule.durationMinutes, responsible);
      toast.success(`Aprovado e em execução${result.workOrderNumber ? ` · OS nº ${result.workOrderNumber}` : ""}`);
      bump(); await onDone();
      if (result.appointmentId) onStarted?.(result.appointmentId);
      return;
    }
    const withSchedule = mode === "agendar";
    const result = await ops<{ appointmentId?: number; workOrderNumber?: number }>("quote_approve", { id: q.id, data: { note, ...(withSchedule ? { schedule, openWorkOrder: openWo, responsible } : {}) } });
    toast.success(withSchedule ? `Aprovado e agendado${result.workOrderNumber ? ` · OS nº ${result.workOrderNumber}` : ""}` : "Aprovação registrada. Agende quando combinar o horário.");
    bump(); await onDone();
  }}>
    <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">A aprovação ficará registrada como <strong>feita no painel pela MS</strong>, com data, hora e o seu usuário — não como resposta do cliente pelo link.</div>
    <AreaField label="Como o cliente confirmou? (opcional)" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: aprovou aqui na loja" />
    <StartModePicker value={mode} onChange={setMode} />
    {mode === "agora" && <StartNowFields duration={schedule.durationMinutes} setDuration={(v) => setSchedule({ ...schedule, durationMinutes: v })} responsible={responsible} setResponsible={setResponsible} />}
    {mode === "agendar" && <><ScheduleFields value={schedule} onChange={setSchedule} ignoreId={q.appointment?.id} /><WorkOrderOption open={openWo} setOpen={setOpenWo} responsible={responsible} setResponsible={setResponsible} /></>}
  </Form>;
}

function StartNowFields({ duration, setDuration, responsible, setResponsible }: { duration: string; setDuration: (v: string) => void; responsible: string; setResponsible: (v: string) => void }) {
  return <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
    <p className="text-sm text-emerald-900">Entra na agenda de hoje às <strong>{nowHHMM()}</strong>, a ordem de serviço é aberta e já fica <strong>em execução</strong>. Não precisa escolher horário.</p>
    <div className="grid grid-cols-2 gap-3">
      <TextField label="Tempo previsto (min)" inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} />
      <TextField label="Responsável (opcional)" maxLength={120} value={responsible} onChange={(e) => setResponsible(e.target.value)} />
    </div>
  </div>;
}

export function ScheduleQuoteForm({ detail, onDone, onStarted }: { detail: QuoteDetail; onDone: () => Promise<void> | void; onStarted?: (appointmentId: number) => void }) {
  const { services, bump } = useGestao();
  const q = detail.quote, current = q.appointment && q.appointment.status !== "cancelado" ? q.appointment : null;
  const [schedule, setSchedule] = useState<ScheduleValue>({ date: current?.date ?? localToday(), time: current ? hhmm(current.time) : "", durationMinutes: String(current?.durationMinutes ?? defaultDuration(detail, services)), location: current?.location ?? detail.client?.address ?? "" });
  const [openWo, setOpenWo] = useState(!q.workOrderNumber), [responsible, setResponsible] = useState("");
  const [mode, setMode] = useState<StartMode>("agendar");
  return <Form submitLabel={mode === "agora" ? <><Play />Começar agora</> : <><CalendarCheck2 />{current ? "Salvar novo horário" : "Confirmar agendamento"}</>} onSubmit={async () => {
    if (mode === "agora") {
      const result = await startNow(q.id, "quote_schedule", {}, schedule.durationMinutes, responsible);
      toast.success(`Serviço em execução${result.workOrderNumber ? ` · OS nº ${result.workOrderNumber}` : ""}`);
      bump(); await onDone();
      if (result.appointmentId) onStarted?.(result.appointmentId);
      return;
    }
    await ops("quote_schedule", { id: q.id, data: { ...schedule, openWorkOrder: !q.workOrderNumber && openWo, responsible } });
    toast.success(current ? "Atendimento reagendado." : "Atendimento agendado."); bump(); await onDone();
  }}>
    <StartModePicker value={mode} onChange={setMode} allowLater={false} />
    {mode === "agora" ? <StartNowFields duration={schedule.durationMinutes} setDuration={(v) => setSchedule({ ...schedule, durationMinutes: v })} responsible={responsible} setResponsible={setResponsible} />
      : <><ScheduleFields value={schedule} onChange={setSchedule} ignoreId={current?.id} />
        {!q.workOrderNumber && <WorkOrderOption open={openWo} setOpen={setOpenWo} responsible={responsible} setResponsible={setResponsible} />}</>}
  </Form>;
}

export function RefuseForm({ detail, onDone }: { detail: QuoteDetail; onDone: () => Promise<void> | void }) {
  const { bump } = useGestao();
  const [note, setNote] = useState("");
  return <Form submitLabel={<><ThumbsDown />Registrar recusa</>} onSubmit={async () => { await ops("quote_refuse", { id: detail.quote.id, data: { note } }); toast.success("Recusa registrada."); bump(); await onDone(); }}>
    <p className="text-sm text-neutral-600">O valor sai de “A receber”, o agendamento e a OS ligados são cancelados. Nada é apagado: o histórico continua disponível. Pagamentos recebidos e serviços concluídos impedem a recusa.</p>
    <AreaField label="Motivo (opcional)" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
  </Form>;
}

/* ----------------------------- editor ----------------------------- */
export function QuoteEditor({ quoteId, presetClientId, presetDraft, approvedFlow = false, onSaved, voiceText = "" }: { voiceText?: string; quoteId?: number; presetClientId?: number; presetDraft?: QuoteDraft; approvedFlow?: boolean; onSaved: (id: number, next: "send" | "approve" | "none") => void }) {
  const { clients, services, settings } = useGestao();
  const pricing = usePricing().data;
  const existing = useLoad(() => quoteId ? read<QuoteDetail>("quote", { id: quoteId }) : Promise.resolve(null), [quoteId]);
  const [clientId, setClientId] = useState<number | null>(presetClientId ?? null), [vehicleId, setVehicleId] = useState<number | null>(null);
  const [draft, setDraft] = useState<QuoteDraft>(() => presetDraft ?? emptyQuoteDraft());
  const [date, setDate] = useState(localToday()), [validUntil, setValidUntil] = useState(""), [terms, setTerms] = useState(""), [notes, setNotes] = useState("");
  const [ready, setReady] = useState(!quoteId), [busy, setBusy] = useState<"" | "send" | "approve" | "none" | "pdf">(""), [error, setError] = useState("");
  const [validTouched, setValidTouched] = useState(false);
  if (quoteId && existing.data && !ready) {
    const q = existing.data.quote;
    setClientId(q.clientId); setVehicleId(q.vehicleId); setDate(q.date); setValidUntil(q.validUntil ?? ""); setTerms(q.terms); setNotes(q.notes);
    if (q.calculation) setDraft(draftFromCalculation(q.calculation));
    setReady(true);
  }
  if (!quoteId && !validTouched && settings?.defaultValidityDays && !validUntil) setValidUntil(addDays(localToday(), settings.defaultValidityDays));
  const client = clients.find((c) => c.id === clientId) ?? null;
  // Escolheu o carro: o porte (SUV, caminhonete) já vem pelo modelo e os preços se ajustam.
  function pickVehicle(id: number | null, owner: ClientRow | null = client) {
    setVehicleId(id);
    const size = vehicleSizeOf(owner?.vehicles.find((v) => v.id === id));
    if (!size || !pricing || (draft.vehicleSize ?? "carro") === size) return;
    setDraft((d) => repriceDraft(d, size, services, pricing));
    toast.info(`Porte: ${sizeLabels[size]} (pelo modelo do carro).`);
  }
  if (quoteId && !ready) return existing.error ? <ErrorBox error={existing.error} /> : <Loading />;
  if (existing.data && existing.data.quote.status !== "pendente") return <ErrorBox error="Somente orçamentos aguardando aprovação podem ser editados." />;
  async function save(next: "send" | "approve" | "none" | "pdf") {
    if (busy) return;
    setBusy(next); setError("");
    // abre a aba já no toque (o navegador bloqueia janela aberta depois de esperar o banco)
    const tab = next === "pdf" ? window.open("", "_blank") : null;
    try {
      if (!clientId) throw new Error("Selecione ou cadastre o cliente.");
      const calculation = calculateQuoteDraft(draft);
      const { id } = await ops<{ id: number }>("quote_save", { id: quoteId, data: { clientId, vehicleId, date, validUntil, terms, notes, calculation } });
      toast.success(quoteId ? "Orçamento atualizado." : `Orçamento #${id} criado.`);
      if (next === "pdf") {
        const url = sitePath(`/documento/?tipo=orcamento&id=${id}`);
        if (tab) tab.location.href = url; else window.open(url, "_blank");
      }
      onSaved(id, next === "pdf" ? "none" : next);
    } catch (e) { tab?.close(); setError(errorMessage(e)); } finally { setBusy(""); }
  }
  const step = (n: number, title: string, done: boolean) => <h3 className="mb-3 flex items-center gap-2 font-semibold"><span className={`grid size-6 place-items-center rounded-full text-xs ${done ? "bg-emerald-600 text-white" : "bg-neutral-900 text-white"}`}>{done ? <Check className="size-3.5" /> : n}</span>{title}</h3>;
  return <div className="space-y-6">
    {!quoteId && <VoiceQuote initialText={voiceText} services={services} clients={clients} pricing={pricing ?? null} currentSize={draft.vehicleSize} hasClient={Boolean(clientId)} busy={Boolean(busy)}
      onPdf={() => void save("pdf")}
      onApply={({ draft: next, clientId: cid, vehicleId: vid }) => {
        if (cid) { setClientId(cid); setVehicleId(vid); }
        else if (vehicleId && !next.vehicleSize) next = { ...next, vehicleSize: draft.vehicleSize };
        setDraft(next);
      }} />}
    <section>{step(1, "Cliente", Boolean(client))}<ClientPicker value={clientId} onChange={(c, vid) => { setClientId(c?.id ?? null); pickVehicle(vid ?? (c?.vehicles.length === 1 ? c.vehicles[0].id : null), c); }} /></section>
    {client && <section>{step(2, "Veículo", Boolean(vehicleId))}<VehiclePicker client={client} value={vehicleId} onChange={(id) => pickVehicle(id)} /></section>}
    <section>{step(client ? 3 : 2, "Serviços e valores", false)}{client && <div className="mb-4 space-y-3"><QuoteProgram clientId={client.id} vehicleId={vehicleId} draft={draft} onChange={setDraft} /><QuoteBenefits clientId={client.id} draft={draft} onChange={setDraft} /></div>}<QuoteCalculator draft={draft} onChange={setDraft} services={services} disabled={Boolean(busy)} /></section>
    <section className="space-y-4">{step(client ? 4 : 3, "Condições", false)}
      <div className="grid grid-cols-2 gap-3"><TextField label="Data do orçamento" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /><TextField label="Válido até" type="date" value={validUntil} onChange={(e) => { setValidTouched(true); setValidUntil(e.target.value); }} hint={settings?.defaultValidityDays ? `Padrão: ${settings.defaultValidityDays} dias` : "Opcional"} /></div>
      <AreaField label="Condições e observações para o cliente" rows={3} maxLength={3000} value={terms} onChange={(e) => setTerms(e.target.value)} hint={settings?.quoteTerms ? "Em branco, o documento usa as condições padrão das Configurações." : "Aparece no link e no documento do orçamento."} />
      <AreaField label="Anotações internas (o cliente não vê)" rows={2} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} />
    </section>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="sticky bottom-0 -mx-5 grid gap-2 border-t border-neutral-100 bg-white/95 px-5 py-3 backdrop-blur sm:grid-cols-2">
      {quoteId ? <Button className="min-h-11 sm:col-span-2" disabled={Boolean(busy)} onClick={() => void save("none")}>{busy ? "Salvando..." : "Salvar alterações"}</Button> : <>
        {approvedFlow ? <>
          <Button className="min-h-11 bg-emerald-600 text-white hover:bg-emerald-700" disabled={Boolean(busy)} onClick={() => void save("approve")}><ClipboardCheck />{busy === "approve" ? "Salvando..." : "Salvar e registrar aprovação"}</Button>
          <Button variant="outline" className="min-h-11" disabled={Boolean(busy)} onClick={() => void save("send")}><Send />{busy === "send" ? "Salvando..." : "Salvar e enviar ao cliente"}</Button>
        </> : <>
        <Button className="min-h-11 bg-primary text-white hover:bg-[#b8000d]" disabled={Boolean(busy)} onClick={() => void save("send")}><Send />{busy === "send" ? "Salvando..." : "Salvar e enviar ao cliente"}</Button>
        <Button variant="outline" className="min-h-11 border-emerald-300 text-emerald-800 hover:bg-emerald-50" disabled={Boolean(busy)} onClick={() => void save("approve")}><ClipboardCheck />{busy === "approve" ? "Salvando..." : "Salvar — cliente já aprovou"}</Button>
        </>}
      </>}
    </div>
  </div>;
}

/* ----------------------------- detalhe ----------------------------- */
export type QuotePanel = "view" | "share" | "approve" | "schedule" | "refuse" | "edit";
export function QuoteDetailView({ id, initial = "view", onClose }: { id: number; initial?: QuotePanel; onClose: () => void }) {
  const { revision, navigate, bump } = useGestao();
  const { data, error, reload } = useLoad(() => read<QuoteDetail>("quote", { id }), [id, revision]);
  const [panel, setPanel] = useState<QuotePanel>(initial);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const q = data.quote, active = q.appointment && q.appointment.status !== "cancelado" ? q.appointment : null;
  const back = <Button variant="ghost" size="sm" onClick={() => setPanel("view")}>← Voltar ao orçamento</Button>;
  if (panel === "share") return <div className="space-y-3">{back}<QuoteShareContent quote={q as unknown as Quote} /></div>;
  const openOs = (appointmentId: number) => { onClose(); navigate("workorders", { open: appointmentId }); };
  if (panel === "approve") return <div className="space-y-3">{back}<ApproveForm detail={data} onDone={async () => { await reload(); setPanel("view"); }} onStarted={openOs} /></div>;
  if (panel === "schedule") return <div className="space-y-3">{back}<ScheduleQuoteForm detail={data} onDone={async () => { await reload(); setPanel("view"); }} onStarted={openOs} /></div>;
  if (panel === "refuse") return <div className="space-y-3">{back}<RefuseForm detail={data} onDone={async () => { await reload(); setPanel("view"); }} /></div>;
  if (panel === "edit") return <div className="space-y-3">{back}<QuoteEditor quoteId={q.id} onSaved={async () => { bump(); await reload(); setPanel("view"); }} /></div>;
  const calc = q.calculation;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-2"><Pill tone={quoteTone(q.status)}>{quoteStatusLabel[q.status]}</Pill>{q.decisionSource && <span className="text-xs text-neutral-500">{decisionLabel(q.decisionSource, q.decidedAt)}</span>}</div>
    {q.decisionNote && <p className="rounded-lg bg-neutral-50 p-3 text-sm text-neutral-600">“{q.decisionNote}”</p>}
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex gap-3 rounded-xl border p-3"><UserRound className="mt-0.5 size-5 text-neutral-400" /><div className="min-w-0"><p className="font-semibold">{q.client}</p><p className="text-sm text-neutral-500">{q.phone || "Sem telefone"}</p></div></div>
      <div className="flex gap-3 rounded-xl border p-3"><Car className="mt-0.5 size-5 text-neutral-400" /><div className="min-w-0"><p className="font-semibold">{data.vehicle ? vehicleName(data.vehicle) : "Sem veículo"}</p><p className="text-sm text-neutral-500">{data.vehicle ? [plateLabel(data.vehicle.plate), data.vehicle.color].filter(Boolean).join(" · ") || "—" : "Serviço sem veículo vinculado"}</p></div></div>
    </div>
    {calc ? <div className="space-y-3"><ul className="divide-y rounded-xl border">{calc.items.map((item, i) => <li key={i} className="flex justify-between gap-4 p-3"><div className="min-w-0"><p className="font-medium">{item.description}</p>{item.details && <p className="mt-0.5 text-sm text-neutral-500">{item.details}</p>}<p className="mt-0.5 text-xs text-neutral-500">{item.quantity} × {brl(item.unitPriceCents)}</p></div><span className="shrink-0 font-semibold tabular-nums">{brl(item.quantity * item.unitPriceCents)}</span></li>)}</ul><div className="rounded-xl bg-red-50 p-4"><QuoteTotals calculation={calc} /></div></div>
      : <div className="flex justify-between rounded-xl border p-3"><span>{q.service}</span><strong>{brl(q.amountCents)}</strong></div>}
    <dl className="grid grid-cols-2 gap-3 text-sm"><div><dt className="text-neutral-500">Emitido em</dt><dd className="font-medium">{dateBR(q.date)}</dd></div><div><dt className="text-neutral-500">Válido até</dt><dd className="font-medium">{dateBR(q.validUntil)}</dd></div>
      {q.income && <div><dt className="text-neutral-500">Financeiro</dt><dd className="font-medium">{q.income.status === "recebido" ? "Recebido" : q.income.status === "pendente" ? "A receber" : "Cancelado"}</dd></div>}
      {active && <div><dt className="text-neutral-500">Atendimento</dt><dd className="font-medium">{dateBR(active.date)} às {hhmm(active.time)}</dd></div>}
      {q.workOrderNumber && <div><dt className="text-neutral-500">Ordem de serviço</dt><dd><button className="font-medium text-red-700 underline-offset-2 hover:underline" onClick={() => { onClose(); navigate("workorders", { open: active?.id ?? q.appointment!.id }); }}>OS nº {q.workOrderNumber}</button></dd></div>}
    </dl>
    {q.terms && <div className="text-sm"><p className="font-medium">Condições</p><p className="whitespace-pre-wrap text-neutral-600">{q.terms}</p></div>}
    {q.notes && <div className="text-sm"><p className="font-medium">Anotações internas</p><p className="whitespace-pre-wrap text-neutral-600">{q.notes}</p></div>}
    <div className="grid gap-2 sm:grid-cols-2">
      {q.status === "pendente" && <Button className="min-h-11 bg-primary text-white hover:bg-[#b8000d]" onClick={() => setPanel("share")}><MessageCircle />Enviar ao cliente</Button>}
      {q.status !== "aprovado" && <Button variant="outline" className="min-h-11 border-emerald-300 text-emerald-800 hover:bg-emerald-50" onClick={() => setPanel("approve")}><ClipboardCheck />{q.status === "recusado" ? "Reaprovar no painel" : "Registrar aprovação"}</Button>}
      {q.status === "aprovado" && q.income?.status === "pendente" && <PixChargeButton size="default" className="min-h-11" amountCents={q.income.amountCents} reference={`ORC${q.id}`} phone={q.phone} clientName={q.client} />}
      {q.status === "pendente" && <PixChargeButton size="default" className="min-h-11" amountCents={q.amountCents} reference={`ORC${q.id}`} phone={q.phone} clientName={q.client} />}
      {q.status === "aprovado" && <Button className="min-h-11 bg-primary text-white hover:bg-[#b8000d]" onClick={() => setPanel("schedule")}><CalendarPlus />{active ? "Reagendar" : "Agendar atendimento"}</Button>}
      {active && !q.workOrderNumber && <Button variant="outline" className="min-h-11" onClick={async () => { try { await ops("work_order_open", { id: active.id }); toast.success("Ordem de serviço aberta."); bump(); await reload(); } catch (e) { toast.error(errorMessage(e)); } }}><Wrench />Gerar ordem de serviço</Button>}
      {q.status === "pendente" && <Button variant="outline" className="min-h-11" onClick={() => setPanel("edit")}><Pencil />Editar</Button>}
      <Button asChild variant="outline" className="min-h-11"><a href={sitePath(`/documento/?tipo=orcamento&id=${q.id}`)} target="_blank" rel="noopener"><FileText />Documento / PDF</a></Button>
      {q.status !== "pendente" && <Button variant="outline" className="min-h-11" onClick={() => setPanel("share")}><MessageCircle />Compartilhar</Button>}
      {q.status !== "recusado" && <Button variant="ghost" className="min-h-11 text-red-700 hover:bg-red-50" onClick={() => setPanel("refuse")}><ThumbsDown />Registrar recusa</Button>}
    </div>
    <div className="flex justify-end border-t pt-3"><ConfirmAction label="Excluir orçamento" description={`O orçamento #${q.id}${active || q.appointment ? ", o agendamento, a OS e o valor a receber ligados a ele" : ""} serão apagados definitivamente${q.workOrderNumber ? " (a vistoria, se houver, é mantida no veículo)" : ""}. Não é possível excluir se houver pagamento recebido. Não dá para desfazer.`} onConfirm={async () => { await ops("quote_delete", { id: q.id }); toast.success(`Orçamento #${q.id} excluído.`); bump(); onClose(); }} /></div>
    {data.events.length > 0 && <div><p className="mb-2 text-sm font-semibold">Histórico</p><ol className="space-y-1.5 border-l-2 border-neutral-200 pl-4 text-sm">{data.events.map((e) => <li key={e.id}><span className="text-neutral-500">{dateTimeBR(e.at)}</span> · {eventText(e.action)}</li>)}</ol></div>}
  </div>;
}
const eventText = (action: string) => ({ criado: "Orçamento criado", editado: "Orçamento editado", aprovado_interno: "Aprovação registrada no painel", recusado_interno: "Recusa registrada no painel", aprovado_cliente_link: "Cliente aprovou pelo link", recusado_cliente_link: "Cliente recusou pelo link" } as Record<string, string>)[action] ?? action;

/* ------------------------------ lista ------------------------------ */
type Filter = "todos" | "pendente" | "sem_agenda" | "agendado" | "recusado";
export function QuotesView() {
  const { data } = useOperations();
  const { clients, params, navigate } = useGestao();
  const [filter, setFilter] = useState<Filter>(params.filter === "pendente" ? "pendente" : "todos"), [query, setQuery] = useState("");
  const [open, setOpen] = useState<{ id: number; panel: QuotePanel } | null>(params.open ? { id: Number(params.open), panel: params.panel === "share" || params.panel === "approve" ? params.panel : "view" } : null), [creating, setCreating] = useState(Boolean(params.new));
  const panelParam = (v: unknown): QuotePanel => v === "share" || v === "approve" ? v : "view";
  useOnChange(params, (p) => { if (p.new) setCreating(true); if (p.open) setOpen({ id: Number(p.open), panel: panelParam(p.panel) }); if (p.filter === "pendente") setFilter("pendente"); });
  const vehicles = useMemo(() => new Map(clients.flatMap((c) => c.vehicles.map((v) => [v.id, v] as const))), [clients]);
  const rows = data.quotes.filter((q) => {
    const scheduled = Boolean(q.appointmentId);
    if (filter === "pendente" && q.status !== "pendente") return false;
    if (filter === "sem_agenda" && !(q.status === "aprovado" && !scheduled)) return false;
    if (filter === "agendado" && !(q.status === "aprovado" && scheduled)) return false;
    if (filter === "recusado" && q.status !== "recusado") return false;
    const v = q.vehicleId ? vehicles.get(q.vehicleId) : null;
    return !query || `${q.client} ${q.service} ${q.id} ${v?.plate ?? ""} ${v?.model ?? ""}`.toLowerCase().includes(query.toLowerCase());
  });
  const count = (f: Filter) => data.quotes.filter((q) => f === "pendente" ? q.status === "pendente" : f === "sem_agenda" ? q.status === "aprovado" && !q.appointmentId : f === "agendado" ? q.status === "aprovado" && Boolean(q.appointmentId) : f === "recusado" ? q.status === "recusado" : true).length;
  return <div className="space-y-5">
    <PageHeader eyebrow="Comercial" title="Orçamentos" description="Envie para o cliente aprovar pelo link ou registre a aprovação aqui mesmo, já com data e horário." actions={<><Button variant="outline" className="min-h-11" onClick={() => navigate("calculator")}><Calculator />Calculadora</Button><Button className="min-h-11 bg-primary text-white hover:bg-[#b8000d]" onClick={() => setCreating(true)}><Plus />Novo orçamento</Button></>} />
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0"><Segmented label="Filtrar orçamentos" value={filter} onChange={setFilter} options={[{ value: "todos", label: `Todos ${count("todos")}` }, { value: "pendente", label: `Aguardando ${count("pendente")}` }, { value: "sem_agenda", label: `Aprovados sem horário ${count("sem_agenda")}` }, { value: "agendado", label: `Agendados ${count("agendado")}` }, { value: "recusado", label: `Recusados ${count("recusado")}` }]} /></div>
      <div className="relative lg:w-72"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" /><Input value={query} onChange={(e) => setQuery(e.target.value)} className="bg-white pl-9" placeholder="Cliente, serviço, placa ou nº" aria-label="Buscar orçamento" /></div>
    </div>
    {rows.length === 0 ? <Empty title={data.quotes.length ? "Nada neste filtro" : "Nenhum orçamento ainda"} action={!data.quotes.length && <Button onClick={() => setCreating(true)}><Plus />Criar o primeiro</Button>}>{data.quotes.length ? "Troque o filtro ou a busca." : "Selecione o cliente, o veículo e os serviços; o total é calculado automaticamente."}</Empty> :
      <div className="grid gap-3 lg:grid-cols-2">{rows.map((q) => { const v = q.vehicleId ? vehicles.get(q.vehicleId) : null; return <button key={q.id} type="button" onClick={() => setOpen({ id: q.id, panel: "view" })} className="group rounded-2xl border border-neutral-200 bg-white p-4 text-left transition hover:border-neutral-300 hover:shadow-sm">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs text-neutral-500">#{q.id} · {dateBR(q.date)}</p><p className="truncate font-semibold text-neutral-950">{q.client}</p></div><p className="shrink-0 text-lg font-bold tabular-nums">{brl(q.amountCents)}</p></div>
        {v && <p className="mt-1 flex items-center gap-1.5 truncate text-sm text-neutral-600"><Car className="size-3.5" />{vehicleName(v)}{v.plate ? ` · ${plateLabel(v.plate)}` : ""}</p>}
        <p className="mt-1 line-clamp-1 text-sm text-neutral-500">{q.service}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2"><Pill tone={quoteTone(q.status)}>{quoteStatusLabel[q.status]}</Pill>{q.status === "aprovado" && <Pill tone={q.appointmentId ? "blue" : "amber"}>{q.appointmentId ? "Agendado" : "Sem horário"}</Pill>}{q.decisionSource && <span className="text-xs text-neutral-500">{q.decisionSource === "cliente_link" ? "pelo cliente (link)" : "no painel"}</span>}{q.status === "pendente" && q.validUntil && q.validUntil < localToday() && <Pill tone="red">Vencido</Pill>}</div>
      </button>; })}</div>}
    <Modal open={creating} onOpenChange={setCreating} title="Novo orçamento" description="Os dados do cliente e do veículo são reaproveitados — nada precisa ser digitado de novo." wide>
      <QuoteEditor voiceText={typeof params.fala === "string" ? params.fala : ""} presetClientId={params.client ? Number(params.client) : undefined} onSaved={(id, next) => { setCreating(false); navigate("quotes"); setOpen({ id, panel: next === "send" ? "share" : next === "approve" ? "approve" : "view" }); }} />
    </Modal>
    <Modal open={Boolean(open)} onOpenChange={(o) => { if (!o) { setOpen(null); if (params.open) navigate("quotes"); } }} title={open ? `Orçamento #${open.id}` : ""} wide>
      {open && <QuoteDetailView key={`${open.id}-${open.panel}`} id={open.id} initial={open.panel} onClose={() => setOpen(null)} />}
    </Modal>
  </div>;
}
