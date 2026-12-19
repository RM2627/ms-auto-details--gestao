"use client";
import { useMemo, useState } from "react";
import { CalendarClock, Car, Check, ChevronLeft, ChevronRight, ClipboardList, FileText, MapPin, Plus, ScanSearch, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Empty, ErrorBox, Form, Loading, Modal, PageHeader, Pill, Segmented, useLoad, workOrderTone } from "@/components/kit";
import { ScheduleFields, type ScheduleValue } from "@/components/quotes";
import { useGestao } from "@/components/gestao-context";
import { AppointmentWorkflowActions } from "@/components/service-workflow";
import { addDays, brl, dateBR, errorMessage, hhmm, localToday, ops, plateLabel, read, workOrderLabel, type AppointmentRow } from "@/lib/gestao";
import type { Appointment } from "@/lib/types";

type Mode = "dia" | "semana" | "mes";
const weekStart = (date: string) => { const d = new Date(`${date}T12:00:00Z`); return addDays(date, -((d.getUTCDay() + 6) % 7)); };
const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
const weekday = (date: string, style: "short" | "long" = "short") => new Date(`${date}T12:00:00Z`).toLocaleDateString("pt-BR", { weekday: style, timeZone: "UTC" }).replace(".", "");

function RescheduleForm({ row, onDone }: { row: AppointmentRow; onDone: () => void }) {
  const { bump } = useGestao();
  const [value, setValue] = useState<ScheduleValue>({ date: row.date, time: hhmm(row.time), durationMinutes: String(row.durationMinutes), location: row.location });
  return <Form submitLabel="Salvar novo horário" onSubmit={async () => { await ops("appointment_reschedule", { id: row.id, data: value }); toast.success("Atendimento reagendado."); bump(); onDone(); }}>
    <ScheduleFields value={value} onChange={setValue} ignoreId={row.id} />
  </Form>;
}

export function AppointmentCard({ row, compact = false }: { row: AppointmentRow; compact?: boolean }) {
  const { navigate, bump } = useGestao();
  const [rescheduling, setRescheduling] = useState(false);
  const end = (() => { const [h, m] = hhmm(row.time).split(":").map(Number); const t = h * 60 + m + row.durationMinutes; return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; })();
  const cancelled = row.status === "cancelado";
  return <article className={`rounded-2xl border bg-white p-4 ${cancelled ? "border-dashed border-neutral-300 opacity-70" : "border-neutral-200"}`}>
    <div className="flex gap-3">
      <div className="w-16 shrink-0 text-center"><p className="text-lg font-bold tabular-nums">{hhmm(row.time)}</p><p className="text-xs text-neutral-500">até {end}</p></div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5"><p className="font-semibold text-neutral-950">{row.client}</p>
          {row.status === "concluido" ? <Pill tone="green">Concluído</Pill> : cancelled ? <Pill tone="red">Cancelado</Pill> : row.confirmedAt ? <Pill tone="green"><Check className="size-3" />Confirmado</Pill> : <Pill tone="amber">A confirmar</Pill>}
          {row.workOrderStatus && <Pill tone={workOrderTone(row.workOrderStatus)}>OS {row.workOrderNumber} · {workOrderLabel(row.workOrderStatus)}</Pill>}
        </div>
        {row.vehicleLabel && <p className="mt-1 flex items-center gap-1.5 text-sm text-neutral-600"><Car className="size-3.5" />{row.vehicleLabel}{row.vehiclePlate ? ` · ${plateLabel(row.vehiclePlate)}` : ""}</p>}
        <p className="mt-1 line-clamp-2 text-sm text-neutral-500">{row.service} · {brl(row.amountCents)}</p>
        {row.location && <p className="mt-1 flex items-center gap-1 text-xs text-neutral-500"><MapPin className="size-3" />{row.location}</p>}
        {row.quoteId && <p className="mt-1 text-xs text-neutral-500">Orçamento #{row.quoteId} · {row.quoteDecisionSource === "cliente_link" ? "aprovado pelo cliente" : "aprovado no painel"}{row.incomeStatus ? ` · ${row.incomeStatus === "recebido" ? "pago" : row.incomeStatus === "pendente" ? "a receber" : "financeiro cancelado"}` : ""}</p>}
      </div>
    </div>
    {!compact && !cancelled && <div className="mt-3 flex flex-wrap gap-2 border-t border-neutral-100 pt-3">
      {row.status === "agendado" && !row.confirmedAt && <Button size="sm" variant="outline" onClick={async () => { try { await ops("appointment_confirm", { id: row.id }); toast.success("Horário confirmado."); bump(); } catch (e) { toast.error(errorMessage(e)); } }}><Check />Confirmar horário</Button>}
      {row.workOrderNumber ? <Button size="sm" variant="outline" onClick={() => navigate("workorders", { open: row.id })}><Wrench />Abrir OS</Button>
        : <Button size="sm" variant="outline" onClick={async () => { try { await ops("work_order_open", { id: row.id }); toast.success("Ordem de serviço aberta."); bump(); navigate("workorders", { open: row.id }); } catch (e) { toast.error(errorMessage(e)); } }}><Wrench />Gerar OS</Button>}
      {row.vehicleId && <Button size="sm" variant="outline" onClick={() => navigate("inspections", { new: 1, client: row.clientId ?? "", vehicle: row.vehicleId ?? "", appointment: row.id })}><ScanSearch />Vistoria</Button>}
      {row.status === "agendado" && <Button size="sm" variant="outline" onClick={() => setRescheduling(true)}><CalendarClock />Reagendar</Button>}
      {row.quoteId && <Button size="sm" variant="ghost" onClick={() => navigate("quotes", { open: row.quoteId! })}><FileText />Orçamento</Button>}
      <AppointmentWorkflowActions appointment={row as unknown as Appointment} onChanged={async () => bump()} />
    </div>}
    <Modal open={rescheduling} onOpenChange={setRescheduling} title={`Reagendar · ${row.client}`} description="O valor a receber e a OS continuam ligados a este atendimento.">
      <RescheduleForm row={row} onDone={() => setRescheduling(false)} />
    </Modal>
  </article>;
}

export function AgendaView({ onLegacyAdd }: { onLegacyAdd: (date?: string) => void }) {
  const { revision, navigate } = useGestao();
  const [mode, setMode] = useState<Mode>("semana"), [selected, setSelected] = useState(localToday());
  const range = useMemo(() => {
    if (mode === "dia") return { start: selected, end: addDays(selected, 1) };
    if (mode === "semana") { const s = weekStart(selected); return { start: s, end: addDays(s, 7) }; }
    const s = weekStart(monthStart(selected)); return { start: s, end: addDays(s, 42) };
  }, [mode, selected]);
  const { data, error, loading, reload } = useLoad(() => read<AppointmentRow[]>("calendar", range), [range.start, range.end, revision]);
  const rows = data ?? [];
  const byDay = (date: string) => rows.filter((r) => r.date === date).sort((a, b) => a.time.localeCompare(b.time));
  const shift = (dir: number) => setSelected(mode === "dia" ? addDays(selected, dir) : mode === "semana" ? addDays(selected, 7 * dir) : (() => { const d = new Date(`${monthStart(selected)}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + dir); return d.toISOString().slice(0, 10); })());
  const title = mode === "mes" ? new Date(`${selected}T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }) : mode === "semana" ? `${dateBR(range.start, { day: "2-digit", month: "short" })} – ${dateBR(addDays(range.end, -1), { day: "2-digit", month: "short", year: "numeric" })}` : `${weekday(selected, "long")}, ${dateBR(selected, { day: "2-digit", month: "long" })}`;
  const days = Array.from({ length: mode === "semana" ? 7 : mode === "mes" ? 42 : 1 }, (_, i) => addDays(range.start, i));
  const today = localToday();
  const dayList = byDay(selected);
  const active = (date: string) => byDay(date).filter((r) => r.status !== "cancelado");

  return <div className="space-y-5">
    <PageHeader eyebrow="Operação" title="Agenda" description="Aprovar um orçamento não marca horário sozinho: o agendamento é uma etapa própria, protegida contra conflitos." actions={<><Button variant="outline" onClick={() => onLegacyAdd(selected)}><Plus />Horário avulso</Button><Button className="bg-primary text-white hover:bg-[#b8000d]" onClick={() => navigate("quotes", { new: 1 })}><Plus />Novo atendimento</Button></>} />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2"><Button variant="outline" size="icon" aria-label="Anterior" onClick={() => shift(-1)}><ChevronLeft /></Button><Button variant="outline" onClick={() => setSelected(today)}>Hoje</Button><Button variant="outline" size="icon" aria-label="Próximo" onClick={() => shift(1)}><ChevronRight /></Button><p className="ml-1 font-semibold capitalize">{title}</p></div>
      <Segmented label="Visualização" value={mode} onChange={setMode} options={[{ value: "dia", label: "Dia" }, { value: "semana", label: "Semana" }, { value: "mes", label: "Mês" }]} />
    </div>
    {error && <ErrorBox error={error} onRetry={reload} />}
    {mode !== "dia" && <div className={`grid gap-1 rounded-2xl border border-neutral-200 bg-white p-2 ${mode === "semana" ? "grid-cols-7" : "grid-cols-7"}`}>
      {mode === "mes" && ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"].map((d) => <p key={d} className="pb-1 text-center text-[11px] font-semibold uppercase text-neutral-400">{d}</p>)}
      {days.map((date) => { const list = active(date), isSel = date === selected, other = mode === "mes" && date.slice(0, 7) !== selected.slice(0, 7); return <button key={date} type="button" onClick={() => setSelected(date)} aria-pressed={isSel} aria-label={`${dateBR(date)}: ${list.length} atendimento(s)`}
        className={`flex min-w-0 flex-col items-center gap-1 rounded-xl p-1.5 transition ${mode === "semana" ? "min-h-20" : "min-h-14"} ${isSel ? "bg-neutral-950 text-white" : date === today ? "bg-red-50 text-red-800" : "hover:bg-neutral-50"} ${other ? "opacity-40" : ""}`}>
        {mode === "semana" && <span className="text-[11px] font-semibold uppercase opacity-70">{weekday(date)}</span>}
        <span className="text-sm font-bold tabular-nums">{Number(date.slice(8))}</span>
        {list.length > 0 && <span className={`rounded-full px-1.5 text-[11px] font-bold ${isSel ? "bg-white text-neutral-950" : "bg-red-700 text-white"}`}>{list.length}</span>}
        {mode === "semana" && list.slice(0, 2).map((r) => <span key={r.id} className="hidden w-full truncate text-[11px] opacity-80 md:block">{hhmm(r.time)} {r.client.split(" ")[0]}</span>)}
      </button>; })}
    </div>}
    <section className="space-y-3">
      <h2 className="font-semibold capitalize">{weekday(selected, "long")}, {dateBR(selected, { day: "2-digit", month: "long" })}{selected === today ? " · hoje" : ""}</h2>
      {loading && !data ? <Loading /> : dayList.length === 0 ? <Empty title="Dia livre" action={<Button variant="outline" onClick={() => navigate("quotes", { new: 1 })}><ClipboardList />Criar atendimento</Button>}>Nenhum atendimento marcado nesta data.</Empty> : <div className="grid gap-3 xl:grid-cols-2">{dayList.map((row) => <AppointmentCard key={row.id} row={row} />)}</div>}
    </section>
  </div>;
}

