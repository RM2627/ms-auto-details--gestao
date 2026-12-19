"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NativeSelectOption } from "@/components/ui/native-select";
import { ChoiceField, Empty, ErrorBox, Form, Loading, Modal, PageHeader, Panel, Segmented, Stat, TextField, useLoad } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { ProfitsView } from "@/components/profits";
import { addDays, brl, dateBR, localToday, ops, paymentLabels, read, type Report } from "@/lib/gestao";

function PayForm({ id, amount, onDone }: { id: number; amount: number; onDone: () => void }) {
  const { bump } = useGestao();
  const [date, setDate] = useState(localToday()), [method, setMethod] = useState("pix");
  return <Form submitLabel={`Confirmar pagamento de ${brl(amount)}`} onSubmit={async () => { await ops("expense_pay", { id, data: { date, paymentMethod: method } }); toast.success("Conta marcada como paga."); bump(); onDone(); }}>
    <TextField label="Data do pagamento" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
    <ChoiceField label="Forma de pagamento" value={method} onChange={(e) => setMethod(e.target.value)}>{["pix", "dinheiro", "cartao", "transferencia"].map((m) => <NativeSelectOption key={m} value={m}>{paymentLabels[m]}</NativeSelectOption>)}</ChoiceField>
    <p className="text-sm text-neutral-500">A despesa passa a contar no saldo na data do pagamento.</p>
  </Form>;
}

const periods = { mes: "Este mês", anterior: "Mês anterior", trimestre: "Últimos 3 meses", ano: "Este ano" } as const;
function periodRange(p: keyof typeof periods) {
  const today = localToday(), first = `${today.slice(0, 7)}-01`;
  const monthShift = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
  if (p === "mes") return { start: first, end: monthShift(first, 1) };
  if (p === "anterior") return { start: monthShift(first, -1), end: first };
  if (p === "trimestre") return { start: monthShift(first, -2), end: monthShift(first, 1) };
  return { start: `${today.slice(0, 4)}-01-01`, end: `${Number(today.slice(0, 4)) + 1}-01-01` };
}

export function FinanceView({ onNewExpense }: { onNewExpense: () => void }) {
  const { revision, navigate } = useGestao();
  const [period, setPeriod] = useState<keyof typeof periods>("mes"), [tab, setTab] = useState<"resumo" | "pagar" | "lucro">("resumo"), [paying, setPaying] = useState<{ id: number; amount: number } | null>(null);
  const range = periodRange(period);
  const { data, error, reload } = useLoad(() => read<Report>("report", range), [range.start, range.end, revision]);
  return <div className="space-y-5">
    <PageHeader eyebrow="Financeiro" title="Relatórios e contas" description="Números calculados a partir dos pagamentos e despesas registrados — nada estimado." actions={<><Button variant="outline" onClick={() => navigate("incomes")}>Ganhos</Button><Button variant="outline" onClick={() => navigate("expenses")}>Despesas</Button><Button className="bg-primary text-white hover:bg-[#b8000d]" onClick={onNewExpense}>Nova despesa / conta</Button></>} />
    <div className="flex flex-wrap items-center justify-between gap-3"><Segmented label="Seção" value={tab} onChange={setTab} options={[{ value: "resumo", label: "Resumo" }, { value: "pagar", label: `Contas a pagar${data?.payables.length ? ` ${data.payables.length}` : ""}` }, { value: "lucro", label: "Lucro por serviço" }]} />{tab === "resumo" && <Segmented label="Período" value={period} onChange={setPeriod} options={Object.entries(periods).map(([value, label]) => ({ value: value as keyof typeof periods, label }))} />}</div>
    {error && <ErrorBox error={error} onRetry={reload} />}
    {tab === "lucro" ? <ProfitsView /> : !data ? <Loading /> : tab === "pagar" ? (data.payables.length === 0 ? <Empty title="Nenhuma conta a pagar">Ao lançar uma despesa, escolha “A pagar” para acompanhar vencimentos aqui.</Empty> :
      <div className="space-y-2">{data.payables.map((e) => <div key={e.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-4 ${e.date < localToday() ? "border-red-200" : "border-neutral-200"}`}><div><p className="font-semibold">{e.description}</p><p className="text-sm text-neutral-500">{e.category}{e.supplier ? ` · ${e.supplier}` : ""} · vence {dateBR(e.date)}{e.date < localToday() ? " · vencida" : e.date <= addDays(localToday(), 3) ? " · vence em breve" : ""}</p></div><div className="flex items-center gap-3"><p className="text-lg font-bold tabular-nums">{brl(e.amountCents)}</p><Button size="sm" onClick={() => setPaying({ id: e.id, amount: e.amountCents })}>Pagar</Button></div></div>)}</div>) : <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Recebido" value={brl(data.receivedCents)} detail={`${data.receivedCount} pagamento(s)`} tone="green" />
        <Stat label="Despesas pagas" value={brl(data.expensesCents)} tone="red" />
        <Stat label="Resultado" value={brl(data.receivedCents - data.expensesCents)} tone={data.receivedCents >= data.expensesCents ? "green" : "red"} />
        <Stat label="Ticket médio" value={data.receivedCount ? brl(Math.round(data.receivedCents / data.receivedCount)) : "—"} />
        <Stat label="Serviços concluídos" value={data.completedCount} />
        <Stat label="Orçamentos" value={`${data.quotesApproved}/${data.quotesTotal}`} detail={data.quotesTotal ? `${Math.round((data.quotesApproved / data.quotesTotal) * 100)}% aprovados · ${data.quotesRefused} recusados` : "Nenhum no período"} />
        <Stat label="Clientes novos" value={data.newClients} />
        <Stat label="Clientes que voltaram" value={data.returningClients} detail="2+ serviços, com atendimento no período" />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Serviços mais vendidos">{data.topServices.length ? <ol className="space-y-2 text-sm">{data.topServices.map((s) => <li key={s.name} className="flex justify-between gap-3"><span className="truncate">{s.name} <span className="text-neutral-500">× {s.quantity}</span></span><span className="font-semibold tabular-nums">{brl(s.totalCents)}</span></li>)}</ol> : <p className="text-sm text-neutral-500">Sem serviços concluídos.</p>}</Panel>
        <Panel title="Recebimentos por forma">{data.byMethod.length ? <ul className="space-y-2 text-sm">{data.byMethod.map((m) => <li key={m.method} className="flex justify-between"><span>{paymentLabels[m.method] ?? m.method} <span className="text-neutral-500">({m.count})</span></span><span className="font-semibold tabular-nums">{brl(m.totalCents)}</span></li>)}</ul> : <p className="text-sm text-neutral-500">Sem recebimentos.</p>}</Panel>
        <Panel title="Despesas por categoria">{data.byCategory.length ? <ul className="space-y-2 text-sm">{data.byCategory.map((c) => <li key={c.category} className="flex justify-between"><span>{c.category}</span><span className="font-semibold tabular-nums">{brl(c.totalCents)}</span></li>)}</ul> : <p className="text-sm text-neutral-500">Sem despesas pagas.</p>}</Panel>
      </div>
    </div>}
    <Modal open={Boolean(paying)} onOpenChange={(o) => !o && setPaying(null)} title="Registrar pagamento da conta">{paying && <PayForm id={paying.id} amount={paying.amount} onDone={() => setPaying(null)} />}</Modal>
  </div>;
}
