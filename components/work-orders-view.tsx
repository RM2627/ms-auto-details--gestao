"use client";
import { useMemo, useState } from "react";
import { ArrowRight, Car, ClipboardCheck, FileText, MessageCircle, ScanSearch, Search, UserRound, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelectOption } from "@/components/ui/native-select";
import { AreaField, ChoiceField, Empty, ErrorBox, Loading, Modal, PageHeader, Pill, Segmented, TextField, useLoad, useOnChange, workOrderTone } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { JobContent } from "@/components/work-orders";
import { IncomeWorkflowActions } from "@/components/service-workflow";
import { ServiceStatementTab } from "@/components/balance";
import { TrackingNotify } from "@/components/tracking";
import { VehicleDiagram, damageLabel, regionLabel } from "@/components/vehicle-diagram";
import { brl, dateBR, dateTimeBR, errorMessage, hhmm, ops, plateLabel, read, vehicleName, whatsappLink, workOrderLabel, workOrderStepIndex, workOrderSteps, type WorkOrderDetail, type WorkOrderRow, type WorkOrderStatus } from "@/lib/gestao";
import { sitePath } from "@/lib/site-path";
import type { Appointment, Income } from "@/lib/types";

const eventLabel = (e: { action: string; details: Record<string, unknown> }) => {
  const d = e.details as Record<string, string>;
  switch (e.action) {
    case "aberta": return `OS aberta (nº ${d.numero})`;
    case "status": return `Etapa: ${workOrderLabel(d.de)} → ${workOrderLabel(d.para)}${d.observacao ? ` · ${d.observacao}` : ""}`;
    case "observacao": return `Observação: ${d.texto}`;
    case "ocorrencia": return `Ocorrência: ${d.texto}`;
    case "reclamacao": return `Reclamação do cliente: ${d.texto}`;
    case "garantia": return `Garantia / retorno: ${d.texto}`;
    case "agendado": return `Agendado para ${dateBR(d.data)} às ${d.hora}`;
    case "reagendado": return `Reagendado para ${dateBR(d.data)} às ${d.hora}${d.anterior ? ` (antes: ${d.anterior.split(" ").map((p, i) => i === 0 ? dateBR(p) : p).join(" ")})` : ""}`;
    case "horario_confirmado": return "Horário confirmado com o cliente";
    case "cancelado": return `Horário cancelado${d.motivo ? `: ${d.motivo}` : ""}`;
    default: return e.action;
  }
};

/** Mensagens prontas: o texto abre no WhatsApp do cliente e você confere antes de enviar. */
function messageTemplates(detail: WorkOrderDetail) {
  const a = detail.appointment, first = (detail.client?.name || a.client).split(" ")[0], company = detail.settings?.tradeName || "MS AUTO DETAILS";
  const car = detail.vehicle ? vehicleName(detail.vehicle) : "";
  return [
    { id: "confirmar", label: "Confirmar horário", text: `Olá, ${first}! Aqui é da ${company}. Passando para confirmar seu atendimento${car ? ` do ${car}` : ""} em ${dateBR(a.date)} às ${hhmm(a.time)}${a.location ? ` (${a.location})` : ""}. Podemos confirmar?` },
  ];
}

function NextStep({ detail, onDone }: { detail: WorkOrderDetail; onDone: () => void }) {
  const { bump } = useGestao();
  const status = detail.workOrder.status, index = workOrderStepIndex(status);
  const next = index >= 0 && index < workOrderSteps.length - 1 ? workOrderSteps[index + 1] : null;
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  if (!next) return null;
  async function go(target: WorkOrderStatus | WorkOrderStatus[], force = false) {
    const targets = Array.isArray(target) ? target : [target];
    setBusy(true);
    try {
      for (const t of targets) await ops("work_order_status", { id: detail.appointment.id, data: { status: t, note, force } });
      toast.success(`OS em: ${workOrderLabel(targets[targets.length - 1])}`); setNote(""); bump(); onDone();
      setTimeout(() => document.getElementById("aviso-cliente")?.scrollIntoView({ behavior: "smooth", block: "center" }), 700);
    } catch (e) { toast.error(errorMessage(e)); bump(); onDone(); } finally { setBusy(false); }
  }
  // Atalhos: dois passos num toque quando o carro chega e já começa, ou quando o cliente leva na hora.
  type Shortcut = { label: string; hint: string; to: WorkOrderStatus[] };
  const shortcut: { main: Shortcut; alt: Shortcut } | null = status === "aguardando" ? {
    main: { label: "Recebi e já vou começar", hint: "Marca recebido e em execução agora", to: ["recebido", "em_execucao"] },
    alt: { label: "Só recebi", hint: "Começo o serviço depois", to: ["recebido"] } }
    : status === "em_execucao" || status === "aguardando_finalizacao" ? {
      main: { label: "Pronto", hint: "Avisa que pode buscar", to: ["concluido"] },
      alt: { label: "Pronto e entregue", hint: "O cliente já levou o carro", to: ["concluido", "entregue"] } }
      : null;
  const big = (sc: Shortcut, primary: boolean) => <button type="button" disabled={busy} onClick={() => void go(sc.to)}
    className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left transition disabled:opacity-60 ${primary ? "bg-primary text-white hover:bg-[#b8000d]" : "border border-neutral-300 bg-white text-neutral-900 hover:bg-neutral-50"}`}>
    <span className="min-w-0 flex-1"><span className="block text-base font-semibold leading-tight">{sc.label}</span><span className={`block text-xs ${primary ? "text-white/80" : "text-neutral-500"}`}>{sc.hint}</span></span>
    <ArrowRight className="size-5 shrink-0" />
  </button>;
  const pendingPay = (next.id === "concluido" || shortcut?.main.to.includes("concluido")) && detail.income?.status === "pendente";
  return <div className="space-y-2">
    {shortcut ? <div className="grid gap-2 sm:grid-cols-2">{big(shortcut.main, true)}{big(shortcut.alt, false)}</div>
      : big({ label: next.id === "entregue" ? "Entregue" : `Avançar para “${next.label}”`, hint: next.id === "entregue" ? "O cliente buscou o carro" : next.id === "em_execucao" ? "Começar o serviço agora" : "", to: [next.id] }, true)}
    {pendingPay && <p className="text-center text-xs text-neutral-500">O pagamento continua “a receber”: registre em Extrato quando o cliente pagar.</p>}
    <details className="text-sm"><summary className="cursor-pointer text-neutral-500">Outras opções da etapa</summary>
      <div className="mt-3 space-y-3 rounded-xl border p-3">
        <TextField label="Observação da mudança (opcional)" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
        <ChoiceField label="Ir para a etapa" value="" onChange={(e) => { const t = e.target.value as WorkOrderStatus; if (!t) return; const back = workOrderSteps.findIndex((s) => s.id === t) < index; if (t === "cancelado" && !window.confirm("Cancelar esta OS? O horário também será cancelado se ainda estiver agendado. Pagamentos recebidos impedem o cancelamento.")) return; if (back && !window.confirm("Voltar a OS para uma etapa anterior? A mudança fica registrada no histórico.")) return; void go(t, back); }}>
          <NativeSelectOption value="">Selecione…</NativeSelectOption>{workOrderSteps.filter((s) => s.id !== status).map((s) => <NativeSelectOption key={s.id} value={s.id}>{s.label}</NativeSelectOption>)}<NativeSelectOption value="cancelado">Cancelar OS</NativeSelectOption>
        </ChoiceField>
      </div>
    </details>
  </div>;
}

export function WorkOrderDetailView({ appointmentId }: { appointmentId: number }) {
  const { revision, navigate, bump, clients } = useGestao();
  const { data, error, loading, reload } = useLoad(() => read<WorkOrderDetail | null>("work_order", { id: appointmentId }), [appointmentId, revision]);
  const [tab, setTab] = useState<"resumo" | "execucao" | "extrato" | "historico">("resumo");
  const [responsible, setResponsible] = useState<string | null>(null);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (loading && data === null) return <Loading />;
  if (!data) return <Empty title="Este atendimento ainda não tem OS" action={<Button onClick={async () => { await ops("work_order_open", { id: appointmentId }); bump(); }}><Wrench />Abrir ordem de serviço</Button>} />;
  const w = data.workOrder, a = data.appointment, idx = workOrderStepIndex(w.status);
  const client = clients.find((c) => c.id === a.clientId);
  const counts = (data.inspection?.marks ?? []).reduce<Record<string, number>>((acc, m) => ({ ...acc, [m.region]: (acc[m.region] || 0) + 1 }), {});
  const finished = w.status === "concluido" || w.status === "entregue";
  return <div className="space-y-5">
    <div className="rounded-2xl bg-neutral-950 p-4 text-white">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-white/50">OS nº {w.number}</p>
          <p className="truncate text-xl font-bold">{a.client}</p>
          <p className="truncate text-sm text-white/70">{[data.vehicle ? vehicleName(data.vehicle) : "", data.vehicle?.plate ? plateLabel(data.vehicle.plate) : ""].filter(Boolean).join(" · ") || "Sem veículo"}</p>
        </div>
        <Pill tone={workOrderTone(w.status)}>{workOrderLabel(w.status)}</Pill>
      </div>
      <p className="mt-2 line-clamp-2 text-sm text-white/80">{a.service}</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="text-lg font-bold">{brl(data.income?.amountCents ?? a.amountCents)}</span>
        <span className={data.income?.status === "recebido" ? "text-emerald-300" : "text-amber-300"}>{data.income?.status === "recebido" ? "Pago" : data.income?.status === "pendente" ? "A receber" : ""}</span>
        <span className="text-white/60">{dateBR(a.date)} às {hhmm(a.time)}</span>
      </div>
    </div>
    {w.status !== "cancelado" && <ol className="grid grid-cols-5 gap-1" aria-label="Etapas da OS">{workOrderSteps.map((s, i) => { const at = ({ aguardando: w.createdAt, recebido: w.receivedAt, em_execucao: w.startedAt, concluido: w.finishedAt, entregue: w.deliveredAt } as Record<string, string | null>)[s.id]; return <li key={s.id} className="min-w-0"><div className={`h-1.5 rounded-full ${i <= idx ? "bg-red-700" : "bg-neutral-200"}`} /><p className={`mt-1 truncate text-[11px] ${i === idx ? "font-semibold text-neutral-950" : "text-neutral-500"}`}>{s.short}</p>{i <= idx && at && <p className="text-[10px] text-neutral-400">{new Date(at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Recife" })}</p>}</li>; })}</ol>}
    {w.status !== "cancelado" && <NextStep detail={data} onDone={reload} />}
    <TrackingNotify detail={data} />
    <Segmented label="Seções da OS" value={tab} onChange={setTab} options={[{ value: "resumo", label: "Resumo" }, { value: "execucao", label: "Checklist e fotos" }, { value: "extrato", label: "Extrato" }, { value: "historico", label: `Histórico ${data.events.length}` }]} />
    {tab === "extrato" && <ServiceStatementTab appointmentId={a.id} finished={finished} />}
    {tab === "resumo" && <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex gap-3 rounded-xl border p-3"><UserRound className="mt-0.5 size-5 text-neutral-400" /><div className="min-w-0"><p className="font-semibold">{a.client}</p><p className="text-sm text-neutral-500">{data.client?.phone || a.phone || "Sem telefone"}</p></div></div>
        <div className="flex gap-3 rounded-xl border p-3"><Car className="mt-0.5 size-5 text-neutral-400" /><div className="min-w-0 flex-1">{data.vehicle ? <><p className="font-semibold">{vehicleName(data.vehicle)}</p><p className="text-sm text-neutral-500">{[plateLabel(data.vehicle.plate), data.vehicle.color].filter(Boolean).join(" · ") || "—"}</p></> : client?.vehicles.length ? <ChoiceField label="Vincular veículo" value="" onChange={async (e) => { try { await ops("appointment_vehicle", { id: a.id, data: { vehicleId: e.target.value } }); bump(); } catch (err) { toast.error(errorMessage(err)); } }}><NativeSelectOption value="">Selecione…</NativeSelectOption>{client.vehicles.map((v) => <NativeSelectOption key={v.id} value={v.id}>{vehicleName(v)} {plateLabel(v.plate)}</NativeSelectOption>)}</ChoiceField> : <p className="text-sm text-neutral-500">Sem veículo vinculado</p>}</div></div>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-neutral-500">Agendado</dt><dd className="font-medium">{dateBR(a.date)} · {hhmm(a.time)}</dd></div>
        <div><dt className="text-neutral-500">Valor</dt><dd className="font-medium">{brl(a.amountCents)}</dd></div>
        <div><dt className="text-neutral-500">Pagamento</dt><dd className="font-medium">{data.income ? data.income.status === "recebido" ? "Recebido" : data.income.status === "pendente" ? "A receber" : "Cancelado" : "—"}</dd></div>
        <div><dt className="text-neutral-500">Orçamento</dt><dd>{a.quoteId ? <button className="font-medium text-red-700 hover:underline" onClick={() => navigate("quotes", { open: a.quoteId! })}>#{a.quoteId}</button> : "Avulso"}</dd></div>
      </dl>
      {data.income && data.income.status !== "cancelado" && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-neutral-50 p-3 text-sm"><span>{data.income.status === "recebido" ? `Recebido em ${dateBR(data.income.date)} · ${data.income.paymentMethod}` : `Em aberto: ${brl(data.income.amountCents)}`}</span><IncomeWorkflowActions income={{ ...data.income, client: a.client, service: a.service, notes: "", createdAt: "" } as unknown as Income} phone={a.phone} onChanged={async () => { bump(); await reload(); }} /></div>}
      <ul className="divide-y rounded-xl border text-sm">{(data.quote?.calculation?.items ?? [{ description: a.service, quantity: 1, unitPriceCents: a.amountCents }]).map((item, i) => <li key={i} className="flex justify-between gap-3 p-3"><span>{item.quantity} × {item.description}</span><span className="tabular-nums text-neutral-600">{brl(item.quantity * item.unitPriceCents)}</span></li>)}</ul>
      <div className="flex items-end gap-2"><div className="flex-1"><TextField label="Responsável pelo atendimento" maxLength={120} value={responsible ?? w.responsible} onChange={(e) => setResponsible(e.target.value)} placeholder="Quem executa o serviço" /></div>{responsible !== null && responsible !== w.responsible && <Button onClick={async () => { await ops("work_order_update", { id: a.id, data: { responsible } }); toast.success("Responsável salvo."); setResponsible(null); await reload(); }}>Salvar</Button>}</div>
      <div className="rounded-xl border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">Vistoria de entrada</p>{data.inspection ? <Button size="sm" variant="outline" onClick={() => navigate("inspections", { open: data.inspection!.id })}><ScanSearch />Abrir vistoria</Button> : data.vehicle && <Button size="sm" className="bg-primary text-white hover:bg-[#b8000d]" onClick={() => navigate("inspections", { new: 1, client: a.clientId ?? "", vehicle: data.vehicle!.id, appointment: a.id })}><ScanSearch />Fazer vistoria</Button>}</div>
        {data.inspection ? <div className="mt-3 flex gap-4"><VehicleDiagram counts={counts} compact /><div className="min-w-0 flex-1 text-sm"><p className="text-neutral-500">{dateTimeBR(data.inspection.inspectedAt)}{data.inspection.odometerKm != null ? ` · ${data.inspection.odometerKm.toLocaleString("pt-BR")} km` : ""}</p><ul className="mt-2 space-y-1">{data.inspection.marks.map((m) => <li key={m.id}><strong>{regionLabel(m.region)}</strong>: {damageLabel(m.kind)}{m.notes ? ` — ${m.notes}` : ""}</li>)}{data.inspection.marks.length === 0 && <li className="text-neutral-500">Nenhuma avaria marcada.</li>}</ul><p className="mt-2 text-neutral-500">{data.inspection.photos.length} foto(s)</p></div></div> : <p className="mt-1 text-sm text-neutral-500">{data.vehicle ? "Registre o estado do veículo antes de começar." : "Vincule um veículo para fazer a vistoria."}</p>}
      </div>
      <div className="space-y-2"><p className="text-sm font-semibold">Mensagens para o cliente</p><div className="flex flex-wrap gap-2">{messageTemplates(data).map((t) => <Button key={t.id} asChild size="sm" variant="outline"><a href={whatsappLink(t.text, data.client?.phone || a.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle />{t.label}</a></Button>)}</div><p className="text-xs text-neutral-500">Abre o WhatsApp com o texto pronto; você confere e envia.</p></div>
      <div className="grid gap-2 sm:grid-cols-2"><Button asChild variant="outline" className="min-h-11"><a href={sitePath(`/documento/?tipo=os&id=${a.id}`)} target="_blank" rel="noopener"><FileText />Ordem de serviço (PDF)</a></Button>{finished && <Button asChild variant="outline" className="min-h-11"><a href={sitePath(`/documento/?tipo=comprovante&id=${a.id}`)} target="_blank" rel="noopener"><ClipboardCheck />Comprovante de conclusão</a></Button>}</div>
    </div>}
    {tab === "execucao" && <JobContent appointment={{ ...a, incomeId: data.income?.id ?? null } as unknown as Appointment} />}
    {tab === "historico" && <div className="space-y-4">
      <div className="rounded-xl border p-3"><NoteFields appointmentId={a.id} onSaved={reload} /></div>
      <ol className="space-y-2 border-l-2 border-neutral-200 pl-4 text-sm">{data.events.map((e) => <li key={e.id}><p className="text-xs text-neutral-500">{dateTimeBR(e.at)}</p><p className={["ocorrencia", "reclamacao"].includes(e.action) ? "font-medium text-red-800" : ""}>{eventLabel(e)}</p></li>)}{data.events.length === 0 && <li className="text-neutral-500">Sem registros ainda.</li>}</ol>
    </div>}
  </div>;
}

function NoteFields({ appointmentId, onSaved }: { appointmentId: number; onSaved: () => void }) {
  const { bump } = useGestao();
  const [kind, setKind] = useState("observacao"), [text, setText] = useState(""), [busy, setBusy] = useState(false);
  return <div className="space-y-3">
    <ChoiceField label="Tipo de registro" value={kind} onChange={(e) => setKind(e.target.value)}><NativeSelectOption value="observacao">Observação durante a execução</NativeSelectOption><NativeSelectOption value="ocorrencia">Ocorrência / imprevisto</NativeSelectOption><NativeSelectOption value="reclamacao">Reclamação do cliente</NativeSelectOption><NativeSelectOption value="garantia">Garantia / retorno</NativeSelectOption></ChoiceField>
    <AreaField label="Descrição" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
    <Button type="button" disabled={busy || !text.trim()} className="w-full" onClick={async () => { setBusy(true); try { await ops("work_order_note", { id: appointmentId, data: { kind, text } }); setText(""); toast.success("Registro salvo no histórico."); bump(); onSaved(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); } }}>{busy ? "Salvando..." : "Adicionar ao histórico"}</Button>
  </div>;
}

export function WorkOrdersView() {
  const { revision, params, navigate } = useGestao();
  const [scope, setScope] = useState<"abertas" | "todas">("abertas"), [status, setStatus] = useState<string>(""), [query, setQuery] = useState("");
  const { data, error, loading, reload } = useLoad(() => read<WorkOrderRow[]>("work_orders", { all: scope === "todas" ? "1" : "" }), [scope, revision]);
  const [open, setOpen] = useState<number | null>(params.open ? Number(params.open) : null);
  useOnChange(params, (p) => { if (p.open) setOpen(Number(p.open)); });
  const rows = useMemo(() => (data ?? []).filter((r) => (scope === "todas" || !["entregue", "cancelado"].includes(r.status)) && (!status || r.status === status) && (!query || `${r.number} ${r.client} ${r.vehiclePlate ?? ""} ${r.vehicleLabel ?? ""} ${r.service}`.toLowerCase().includes(query.toLowerCase()))), [data, scope, status, query]);
  const counts = (data ?? []).reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.status]: (acc[r.status] || 0) + 1 }), {});
  return <div className="space-y-5">
    <PageHeader eyebrow="Operação" title="Ordens de serviço" description="Do recebimento à entrega: cada etapa, observação e ocorrência fica registrada com data e hora." />
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap gap-2"><Segmented label="Escopo" value={scope} onChange={setScope} options={[{ value: "abertas", label: "Em andamento" }, { value: "todas", label: "Todas" }]} /></div>
      <div className="relative lg:w-72"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" /><Input value={query} onChange={(e) => setQuery(e.target.value)} className="bg-white pl-9" placeholder="Nº, cliente ou placa" aria-label="Buscar OS" /></div>
    </div>
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0"><button type="button" onClick={() => setStatus("")} className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${!status ? "border-neutral-950 bg-neutral-950 text-white" : "bg-white"}`}>Todas as etapas</button>{[...workOrderSteps, { id: "cancelado" as const, label: "Cancelado", short: "" }].filter((s) => counts[s.id]).map((s) => <button key={s.id} type="button" onClick={() => setStatus(s.id)} className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${status === s.id ? "border-neutral-950 bg-neutral-950 text-white" : "bg-white"}`}>{s.label} · {counts[s.id]}</button>)}</div>
    {error && <ErrorBox error={error} onRetry={reload} />}
    {loading && !data ? <Loading /> : rows.length === 0 ? <Empty title="Nenhuma OS aqui">A OS nasce de um atendimento agendado: em Orçamentos, Agenda ou ao aprovar com horário.</Empty> :
      <div className="grid gap-3 lg:grid-cols-2">{rows.map((r) => <button key={r.number} type="button" onClick={() => setOpen(r.appointmentId)} className="rounded-2xl border border-neutral-200 bg-white p-4 text-left transition hover:border-neutral-300 hover:shadow-sm">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-semibold text-neutral-500">OS nº {r.number} · {dateBR(r.date)} {hhmm(r.time)}</p><p className="truncate font-semibold">{r.client}</p></div><Pill tone={workOrderTone(r.status)}>{workOrderLabel(r.status)}</Pill></div>
        {r.vehicleLabel && <p className="mt-1 flex items-center gap-1.5 text-sm text-neutral-600"><Car className="size-3.5" />{r.vehicleLabel}{r.vehiclePlate ? ` · ${plateLabel(r.vehiclePlate)}` : ""}</p>}
        <p className="mt-1 line-clamp-1 text-sm text-neutral-500">{r.service}</p>
        <div className="mt-2 flex items-center justify-between text-xs text-neutral-500"><span>{r.responsible ? `Responsável: ${r.responsible}` : "Sem responsável"}</span><span>{r.inspectionId ? "Com vistoria" : "Sem vistoria"}</span></div>
      </button>)}</div>}
    <Modal open={open !== null} onOpenChange={(o) => { if (!o) { setOpen(null); if (params.open) navigate("workorders"); } }} title={open ? `Ordem de serviço` : ""} wide>{open && <WorkOrderDetailView appointmentId={open} />}</Modal>
  </div>;
}
