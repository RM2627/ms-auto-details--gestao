"use client";
import { useState } from "react";
import { AlertTriangle, CalendarClock, ChevronRight, FileText, ScanSearch, UserPlus, Wrench } from "lucide-react";
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { ErrorBox, Loading, PageHeader, Panel, Pill, Stat, useLoad, workOrderTone } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { InvoicesReminder } from "@/components/invoices";
import { ReturnsReminder } from "@/components/sales";
import { ConfirmationsReminder } from "@/components/loyalty";
import { brl, dateBR, hhmm, localToday, read, workOrderLabel, workOrderSteps, type Overview, type Report } from "@/lib/gestao";

const chartConfig = { recebido: { label: "Recebido", color: "#171717" }, despesas: { label: "Despesas", color: "#d9000f" } } satisfies ChartConfig;

export function OverviewView() {
  const { revision, navigate, settings } = useGestao();
  const [month, setMonth] = useState(localToday().slice(0, 7));
  const today = localToday();
  const { data, error, reload } = useLoad(() => read<Overview>("overview", { today, month }), [month, revision]);
  const start = (() => { const d = new Date(`${month}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 5); return d.toISOString().slice(0, 10); })();
  const end = (() => { const d = new Date(`${month}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); })();
  const chart = useLoad(() => read<Report>("report", { start, end }), [start, end, revision]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading label="Montando o painel..." />;
  const ticket = data.monthReceivedCount ? Math.round(data.monthReceivedCents / data.monthReceivedCount) : 0;
  const balance = data.monthReceivedCents - data.monthExpensesCents;
  // As chaves vêm convertidas para camelCase (em_execucao → emExecucao).
  const wo = (status: string) => (data.workOrders as Record<string, number>)[status.replace(/_([a-z])/g, (_, l: string) => l.toUpperCase())] || 0;
  const openOrders = workOrderSteps.filter((s) => !["concluido", "entregue"].includes(s.id)).reduce((n, s) => n + wo(s.id), 0) + wo("aguardando_finalizacao");
  const hour = new Date().getHours();
  const chartData = (chart.data?.byMonth ?? []).map((m) => ({ month: new Date(`${m.month}-01T12:00:00Z`).toLocaleDateString("pt-BR", { month: "short", timeZone: "UTC" }).replace(".", ""), recebido: m.receivedCents / 100, despesas: m.expensesCents / 100 }));
  return <div className="space-y-6">
    <PageHeader eyebrow={new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })} title={`${hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite"}${settings?.tradeName ? `, ${settings.tradeName}` : ""}`} description="O que precisa da sua atenção agora." actions={<Input aria-label="Mês dos indicadores" type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-full bg-white sm:w-44" />} />

    <InvoicesReminder />
    <ConfirmationsReminder />
    <ReturnsReminder />

    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {[{ icon: FileText, label: "Novo orçamento", go: () => navigate("quotes", { new: 1 }) }, { icon: ScanSearch, label: "Nova vistoria", go: () => navigate("inspections", { new: 1 }) }, { icon: UserPlus, label: "Novo cliente", go: () => navigate("clients") }, { icon: CalendarClock, label: "Ver agenda", go: () => navigate("agenda") }].map(({ icon: Icon, label, go }) => <button key={label} type="button" onClick={go} className="flex min-h-14 items-center gap-3 rounded-2xl bg-neutral-950 px-4 text-left text-sm font-semibold text-white transition hover:bg-neutral-800"><Icon className="size-5 text-red-400" />{label}</button>)}
    </div>

    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,.7fr)]">
      <Panel title={`Hoje · ${data.today.length} atendimento(s)`} actions={<Button size="sm" variant="ghost" onClick={() => navigate("agenda")}>Agenda<ChevronRight /></Button>}>
        {data.today.length === 0 ? <p className="text-sm text-neutral-500">Nenhum atendimento hoje.</p> : <ul className="space-y-2">{data.today.map((a) => <li key={a.id}><button type="button" onClick={() => a.workOrderNumber ? navigate("workorders", { open: a.id }) : navigate("agenda")} className="flex w-full items-center gap-3 rounded-xl border p-3 text-left hover:bg-neutral-50"><span className="w-12 text-center font-bold tabular-nums">{hhmm(a.time)}</span><span className="min-w-0 flex-1"><span className="block truncate font-medium">{a.client}</span><span className="block truncate text-xs text-neutral-500">{a.vehicleLabel ? `${a.vehicleLabel} · ` : ""}{a.service}</span></span>{a.workOrderStatus ? <Pill tone={workOrderTone(a.workOrderStatus)}>{workOrderLabel(a.workOrderStatus)}</Pill> : a.status === "concluido" ? <Pill tone="green">Concluído</Pill> : <Pill tone={a.confirmedAt ? "green" : "amber"}>{a.confirmedAt ? "Confirmado" : "A confirmar"}</Pill>}</button></li>)}</ul>}
        {data.upcoming.length > 0 && <><p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-neutral-500">Próximos 7 dias</p><ul className="space-y-1.5 text-sm">{data.upcoming.map((a) => <li key={a.id} className="flex items-center justify-between gap-3"><span className="min-w-0 truncate"><span className="font-medium">{dateBR(a.date, { weekday: "short", day: "2-digit" })} {hhmm(a.time)}</span> · {a.client}{a.vehicleLabel ? ` · ${a.vehicleLabel}` : ""}</span>{!a.confirmedAt && <span className="shrink-0 text-xs text-amber-700">a confirmar</span>}</li>)}</ul></>}
      </Panel>
      <div className="min-w-0 space-y-5">
        <Panel title="Precisa de ação" bodyClassName="space-y-2">
          <button type="button" onClick={() => navigate("quotes")} className="flex w-full items-center justify-between rounded-xl bg-amber-50 p-3 text-left"><span className="text-sm"><span className="block font-semibold text-amber-900">{data.pendingQuotes.length} orçamento(s) aguardando</span><span className="text-amber-800">{brl(data.pendingQuotes.reduce((s, q) => s + q.amountCents, 0))} em negociação{data.pendingQuotes.some((q) => q.validUntil && q.validUntil < today) ? " · há vencidos" : ""}</span></span><ChevronRight className="size-4 text-amber-700" /></button>
          {data.approvedUnscheduled.length > 0 && <div className="rounded-xl bg-sky-50 p-3"><p className="text-sm font-semibold text-sky-900">Aprovados sem horário</p><ul className="mt-1 space-y-1">{data.approvedUnscheduled.slice(0, 4).map((q) => <li key={q.id}><button type="button" className="flex w-full justify-between gap-2 text-left text-sm text-sky-900 hover:underline" onClick={() => navigate("quotes", { open: q.id })}><span className="truncate">#{q.id} {q.client}</span><span className="shrink-0">{q.decisionSource === "cliente_link" ? "pelo link" : "no painel"}</span></button></li>)}</ul></div>}
          <button type="button" onClick={() => navigate("workorders")} className="flex w-full items-center justify-between rounded-xl bg-violet-50 p-3 text-left"><span className="text-sm"><span className="block font-semibold text-violet-900">{openOrders} OS em andamento</span><span className="text-violet-800">{wo("em_execucao")} em execução · {wo("aguardando_finalizacao")} aguardando finalização</span></span><Wrench className="size-4 text-violet-700" /></button>
          {data.lowStock.length > 0 && <button type="button" onClick={() => navigate("products")} className="flex w-full items-start gap-2 rounded-xl bg-red-50 p-3 text-left text-sm text-red-900"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span><span className="font-semibold">Repor estoque:</span> {data.lowStock.map((p) => p.name).join(", ")}</span></button>}
        </Panel>
      </div>
    </div>

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Recebido no mês" value={brl(data.monthReceivedCents)} detail={`${data.monthReceivedCount} pagamento(s)`} tone="green" onClick={() => navigate("finance")} />
      <Stat label="Despesas pagas no mês" value={brl(data.monthExpensesCents)} detail={`Saldo ${brl(balance)}`} tone="red" onClick={() => navigate("expenses")} />
      <Stat label="A receber (total)" value={brl(data.receivableCents)} detail={`${data.receivableCount} lançamento(s) em aberto`} tone="amber" onClick={() => navigate("incomes")} />
      <Stat label="Contas a pagar" value={brl(data.payableCents)} detail={`${data.payableCount} conta(s) pendente(s)`} onClick={() => navigate("finance")} />
      <Stat label="Ticket médio do mês" value={ticket ? brl(ticket) : "—"} detail="Recebido ÷ nº de pagamentos" />
      <Stat label="Serviços concluídos no mês" value={data.monthCompletedCount} />
    </div>

    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,.7fr)]">
      <Panel title="Recebido x despesas" description="Últimos 6 meses, valores efetivamente pagos">
        {chart.error ? <ErrorBox error={chart.error} /> : <ChartContainer config={chartConfig} className="aspect-auto h-[240px] w-full"><BarChart data={chartData} margin={{ left: -18, right: 4, top: 8 }}><CartesianGrid vertical={false} strokeDasharray="3 3" /><XAxis dataKey="month" tickLine={false} axisLine={false} /><ChartTooltip cursor={false} content={<ChartTooltipContent formatter={(value, name) => <><span className="text-muted-foreground">{chartConfig[name as keyof typeof chartConfig]?.label}</span><span className="ml-auto font-mono font-medium">{brl(Number(value) * 100)}</span></>} />} /><Bar dataKey="recebido" fill="var(--color-recebido)" radius={[5, 5, 0, 0]} /><Bar dataKey="despesas" fill="var(--color-despesas)" radius={[5, 5, 0, 0]} /></BarChart></ChartContainer>}
      </Panel>
      <Panel title="Serviços mais vendidos" description="Concluídos no mês, por valor">
        {data.topServices.length === 0 ? <p className="text-sm text-neutral-500">Sem serviços concluídos neste mês.</p> : <ol className="space-y-3">{data.topServices.map((s, i) => { const max = data.topServices[0].totalCents || 1; return <li key={s.name}><div className="flex justify-between gap-3 text-sm"><span className="truncate"><span className="text-neutral-400">{i + 1}.</span> {s.name} <span className="text-neutral-500">× {s.quantity}</span></span><span className="shrink-0 font-semibold tabular-nums">{brl(s.totalCents)}</span></div><div className="mt-1 h-1.5 rounded-full bg-neutral-100"><div className="h-1.5 rounded-full bg-red-700" style={{ width: `${Math.max(4, (s.totalCents / max) * 100)}%` }} /></div></li>; })}</ol>}
      </Panel>
    </div>
    <p className="text-center text-xs text-neutral-400">Indicadores calculados com os registros do sistema · {dateBR(today)}</p>
  </div>;
}
