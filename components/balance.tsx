"use client";
/* Extrato do serviço, balanço mensal e preço com imposto embutido. Tudo com imposto ESTIMADO, para apoio:
   a apuração oficial é feita pelo contador. */
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Download, FileText, Percent, Plus, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelectOption } from "@/components/ui/native-select";
import { ChoiceField, ErrorBox, Form, Loading, PageHeader, Panel, TextField, useLoad } from "@/components/kit";
import { camelize, rpc } from "@/lib/api-client";
import { brl, dateBR, localToday, paymentLabels } from "@/lib/gestao";
import { sitePath } from "@/lib/site-path";
import { calculateQuoteDraft, parseMoneyInput, type QuoteCalculation, type QuoteDraft } from "@/lib/quote-calculator";
import { estimateTaxes, grossUp, simplesEffectiveRate, effectiveRbt12, type Regime, type TaxContext, type TaxSettings } from "@/lib/tax-estimate";

export async function taxCall<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_tax", { p_action: action, p_data: data })) as T;
}

const regimeLabels: Record<Regime, string> = { a_definir: "Ainda não definido", mei: "MEI", simples: "Simples Nacional", outro: "Outro" };
const pct = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const showMei = (r: Regime) => r !== "simples";
const showSimples = (r: Regime) => r !== "mei";
const payment = (m: string) => (paymentLabels as Record<string, string>)[m] ?? m;
const monthLabel = (ym: string) => { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); };

export function EstimateNotice() {
  return <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">Os impostos aqui são <strong>estimativas</strong> para você ter noção do que sobra. A apuração oficial e a escolha do regime são do contador. Confira as alíquotas em Configurações → Impostos.</p>;
}

function Row({ label, value, strong = false, negative = false, hint }: { label: ReactNode; value: number; strong?: boolean; negative?: boolean; hint?: ReactNode }) {
  return <div className={`flex items-baseline justify-between gap-3 py-1.5 ${strong ? "border-t border-neutral-300 pt-2.5 text-base font-bold" : "text-sm"}`}>
    <span>{label}{hint && <span className="block text-xs font-normal text-neutral-500">{hint}</span>}</span>
    <span className={`shrink-0 tabular-nums ${negative || value < 0 ? "text-red-700" : ""}`}>{(negative && value > 0) || value < 0 ? "− " : ""}{brl(Math.abs(value))}</span>
  </div>;
}

/* ------------------------------ extrato do serviço ------------------------------ */
type CostLine = { name?: string; description?: string; costCents?: number; amountCents?: number };
export type ServiceStatementData = {
  appointment: { id: number; date: string; completedDate: string | null; client: string; service: string; amountCents: number; status: string };
  workOrder: { number: number; status: string } | null;
  vehicle: { brand: string; model: string; plate: string } | null;
  calculation: QuoteCalculation | null;
  income: { id: number; amountCents: number; status: string; paymentMethod: string; date: string; invoice: { status: string; number: string } | null } | null;
  productCosts: CostLine[]; otherCosts: CostLine[];
  context: TaxContext; settings: TaxSettings;
};

export function ServiceStatementContent({ d }: { d: ServiceStatementData }) {
  const total = d.income?.amountCents ?? d.appointment.amountCents;
  const products = d.productCosts.reduce((s, c) => s + (c.costCents ?? 0), 0), others = d.otherCosts.reduce((s, c) => s + (c.amountCents ?? 0), 0);
  const est = estimateTaxes(total, d.context, d.settings, "servico", d.income?.status === "recebido");
  const regime = d.settings.regime;
  const lines = d.calculation?.items ?? [{ description: d.appointment.service, quantity: 1, unitPriceCents: total }];
  const invoice = d.income?.invoice;
  const result = (tax: number) => total - products - others - tax;
  return <div className="space-y-5">
    <section>
      <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Serviço</h3>
      <p className="font-semibold">{d.appointment.client}{d.vehicle ? ` · ${[d.vehicle.brand, d.vehicle.model].filter(Boolean).join(" ")}${d.vehicle.plate ? ` (${d.vehicle.plate})` : ""}` : ""}</p>
      <p className="text-sm text-neutral-600">{d.workOrder ? `OS nº ${d.workOrder.number} · ` : ""}{d.appointment.completedDate ? `Concluído em ${dateBR(d.appointment.completedDate)}` : `Agendado para ${dateBR(d.appointment.date)}`}</p>
    </section>
    <section>
      <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Valores cobrados</h3>
      {lines.map((i, n) => <Row key={n} label={`${i.quantity > 1 ? `${i.quantity}× ` : ""}${i.description}`} value={i.quantity * i.unitPriceCents} />)}
      {d.calculation?.travelCents ? <Row label="Deslocamento" value={d.calculation.travelCents} /> : null}
      {d.calculation?.extraCents ? <Row label="Adicionais" value={d.calculation.extraCents} /> : null}
      {d.calculation?.discountCents ? <Row label="Desconto" value={d.calculation.discountCents} negative /> : null}
      <Row label="Total do serviço" value={total} strong />
      <p className="mt-1 text-sm text-neutral-600">{d.income ? d.income.status === "recebido" ? `Recebido em ${dateBR(d.income.date)} · ${payment(d.income.paymentMethod)}` : d.income.status === "pendente" ? "Pagamento ainda a receber" : "Cobrança cancelada" : "Sem cobrança registrada"}{invoice ? ` · Nota: ${invoice.status === "emitida" ? `emitida nº ${invoice.number}` : invoice.status === "dispensada" ? "sem nota" : "em rascunho"}` : d.income?.status === "recebido" ? " · Nota: aguardando" : ""}</p>
    </section>
    {(products > 0 || others > 0) && <section>
      <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Custos do serviço</h3>
      {d.productCosts.map((c, n) => <Row key={`p${n}`} label={c.name} value={c.costCents ?? 0} negative />)}
      {d.otherCosts.map((c, n) => <Row key={`o${n}`} label={c.description} value={c.amountCents ?? 0} negative />)}
    </section>}
    <section>
      <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Imposto estimado e sobra</h3>
      <div className={`grid gap-3 ${showMei(regime) && showSimples(regime) ? "sm:grid-cols-2" : ""}`}>
        {showMei(regime) && <div className="rounded-xl border p-3"><p className="text-sm font-semibold">Se for MEI</p><Row label="Parte do DAS do mês" value={est.mei.taxCents} negative hint={est.mei.note} /><Row label="Sobra estimada" value={result(est.mei.taxCents)} strong /></div>}
        {showSimples(regime) && <div className="rounded-xl border p-3"><p className="text-sm font-semibold">Se for Simples Nacional</p><Row label={`Imposto (${pct(est.simples.rate ?? 0)})`} value={est.simples.taxCents} negative hint={est.simples.note} /><Row label="Sobra estimada" value={result(est.simples.taxCents)} strong /></div>}
      </div>
      {total > 0 && <p className="mt-2 text-xs text-neutral-500">Margem estimada: {showSimples(regime) ? `${pct(Math.round((result(est.simples.taxCents) / total) * 1000) / 10)} no Simples` : ""}{showSimples(regime) && showMei(regime) ? " · " : ""}{showMei(regime) ? `${pct(Math.round((result(est.mei.taxCents) / total) * 1000) / 10)} no MEI` : ""}.</p>}
    </section>
  </div>;
}

export function ServiceStatementTab({ appointmentId, finished }: { appointmentId: number; finished: boolean }) {
  const { data, error, reload } = useLoad(() => taxCall<ServiceStatementData>("service", { id: appointmentId }), [appointmentId]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return <div className="space-y-4">
    {!finished && <p className="rounded-lg bg-sky-50 p-3 text-sm text-sky-900">Prévia: o extrato fica completo quando a OS é concluída e o pagamento é registrado.</p>}
    <ServiceStatementContent d={data} />
    <EstimateNotice />
    <Button asChild variant="outline" className="min-h-11 w-full"><a href={sitePath(`/documento/?tipo=extrato&id=${appointmentId}`)} target="_blank" rel="noopener"><FileText />Extrato em PDF (só para a MS)</a></Button>
  </div>;
}

/* --------------------------------- balanço mensal --------------------------------- */
export type MonthData = {
  incomes: { id: number; date: string; client: string; service: string; amountCents: number; paymentMethod: string; appointmentId: number | null; costCents: number; invoice: { status: string; number: string } | null }[];
  pendingCents: number;
  expenses: { id: number; date: string; description: string; category: string; amountCents: number; paymentMethod: string }[];
  pendingExpensesCents: number;
  history: { month: string; receivedCents: number; spentCents: number; context: TaxContext }[];
  context: TaxContext; settings: TaxSettings;
};

export function summarizeMonth(d: MonthData) {
  const received = d.incomes.reduce((s, i) => s + i.amountCents, 0), spent = d.expenses.reduce((s, e) => s + e.amountCents, 0);
  const est = estimateTaxes(received, d.context, d.settings, "mes");
  const byCategory = Object.entries(d.expenses.reduce<Record<string, number>>((acc, e) => ({ ...acc, [e.category]: (acc[e.category] ?? 0) + e.amountCents }), {})).sort((a, b) => b[1] - a[1]);
  const invoices = { issued: d.incomes.filter((i) => i.invoice?.status === "emitida").length, none: d.incomes.filter((i) => i.invoice?.status === "dispensada").length };
  return { received, spent, est, byCategory, invoices, meiResult: received - spent - est.mei.taxCents, simplesResult: received - spent - est.simples.taxCents };
}

export function MonthSummaryContent({ d }: { d: MonthData }) {
  const s = summarizeMonth(d), regime = d.settings.regime;
  const limitUsed = d.context.yearReceivedCents / d.settings.meiLimitCents;
  return <div className="space-y-5">
    <section>
      <Row label={`Recebido no mês (${d.incomes.length} ${d.incomes.length === 1 ? "serviço" : "serviços"})`} value={s.received} />
      <Row label="Despesas pagas no mês" value={s.spent} negative />
      {showMei(regime) && <Row label="Imposto estimado — MEI (DAS do mês)" value={s.est.mei.taxCents} negative />}
      {showSimples(regime) && <Row label={`Imposto estimado — Simples (${pct(s.est.simples.rate ?? 0)})`} value={s.est.simples.taxCents} negative hint={`Faixa ${s.est.band} · receita de 12 meses considerada: ${brl(s.est.rbt12Cents)}`} />}
      {showMei(regime) && <Row label={showSimples(regime) ? "Sobra estimada se for MEI" : "Sobra estimada"} value={s.meiResult} strong />}
      {showSimples(regime) && <Row label={showMei(regime) ? "Sobra estimada se for Simples" : "Sobra estimada"} value={s.simplesResult} strong />}
      <p className="mt-2 text-sm text-neutral-600">A receber de serviços do mês: {brl(d.pendingCents)} · Despesas a pagar: {brl(d.pendingExpensesCents)} · Notas: {s.invoices.issued} emitida(s){s.invoices.none ? `, ${s.invoices.none} sem nota` : ""} de {d.incomes.length}</p>
      {showMei(regime) && <div className="mt-3"><p className="text-xs text-neutral-500">Limite do MEI no ano: {brl(d.context.yearReceivedCents)} de {brl(d.settings.meiLimitCents)} ({pct(Math.round(limitUsed * 1000) / 10)})</p><div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-200"><div className={`h-full ${limitUsed >= 0.8 ? "bg-red-600" : "bg-emerald-600"}`} style={{ width: `${Math.min(100, limitUsed * 100)}%` }} /></div></div>}
    </section>
    <section>
      <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Serviços recebidos</h3>
      {d.incomes.length === 0 ? <p className="text-sm text-neutral-500">Nenhum recebimento neste mês.</p> : <table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-neutral-500"><th className="py-1.5 font-medium">Data</th><th className="font-medium">Cliente · serviço</th><th className="hidden font-medium sm:table-cell">Nota</th><th className="text-right font-medium">Valor</th></tr></thead>
        <tbody>{d.incomes.map((i) => <tr key={i.id} className="border-b border-neutral-100 align-top"><td className="py-1.5 pr-2 tabular-nums">{dateBR(i.date).slice(0, 5)}</td><td className="pr-2"><span className="font-medium">{i.client}</span><span className="block text-xs text-neutral-500">{i.service} · {payment(i.paymentMethod)}</span></td><td className="hidden pr-2 text-xs sm:table-cell">{i.invoice?.status === "emitida" ? `nº ${i.invoice.number}` : i.invoice?.status === "dispensada" ? "sem nota" : "aguardando"}</td><td className="text-right tabular-nums">{brl(i.amountCents)}</td></tr>)}</tbody></table>}
    </section>
    <section>
      <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Despesas por categoria</h3>
      {s.byCategory.length === 0 ? <p className="text-sm text-neutral-500">Nenhuma despesa paga neste mês.</p> : s.byCategory.map(([c, v]) => <Row key={c} label={c} value={v} negative />)}
    </section>
  </div>;
}

function History({ d }: { d: MonthData }) {
  const rows = d.history.map((h) => { const est = estimateTaxes(h.receivedCents, h.context, d.settings, "mes"); const tax = d.settings.regime === "mei" ? est.mei.taxCents : est.simples.taxCents; return { ...h, tax, result: h.receivedCents - h.spentCents - tax }; });
  const max = Math.max(1, ...rows.map((r) => Math.max(r.receivedCents, r.spentCents + r.tax)));
  return <Panel title="Últimos 6 meses" description={`Recebido × despesas + imposto estimado (${d.settings.regime === "mei" ? "MEI" : "Simples"}).`}>
    <div className="flex items-end gap-3 overflow-x-auto pb-1">{rows.map((r) => <div key={r.month} className="flex min-w-14 flex-1 flex-col items-center gap-1">
      <div className="flex h-32 items-end gap-1"><div title={`Recebido ${brl(r.receivedCents)}`} className="w-4 rounded-t bg-emerald-600" style={{ height: `${(r.receivedCents / max) * 100}%` }} /><div title={`Despesas + imposto ${brl(r.spentCents + r.tax)}`} className="w-4 rounded-t bg-red-600" style={{ height: `${((r.spentCents + r.tax) / max) * 100}%` }} /></div>
      <p className="text-[11px] capitalize text-neutral-500">{monthLabel(r.month).split(" ")[0].slice(0, 3)}</p><p className={`text-[11px] font-semibold tabular-nums ${r.result < 0 ? "text-red-700" : ""}`}>{brl(r.result).replace(",00", "")}</p>
    </div>)}</div>
    <p className="mt-2 flex gap-4 text-xs text-neutral-500"><span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-emerald-600" />Recebido</span><span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-red-600" />Despesas + imposto</span></p>
  </Panel>;
}

export function monthCsv(d: MonthData) {
  const s = summarizeMonth(d), q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`, money = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  const lines: unknown[][] = [["SERVIÇOS RECEBIDOS"], ["Data", "Cliente", "Serviço", "Forma de pagamento", "Valor", "Custos lançados", "Nota fiscal"],
    ...d.incomes.map((i) => [dateBR(i.date), i.client, i.service, payment(i.paymentMethod), money(i.amountCents), money(i.costCents), i.invoice?.status === "emitida" ? `nº ${i.invoice.number}` : i.invoice?.status === "dispensada" ? "sem nota" : "aguardando"]),
    [], ["DESPESAS PAGAS"], ["Data", "Descrição", "Categoria", "Forma de pagamento", "Valor"], ...d.expenses.map((e) => [dateBR(e.date), e.description, e.category, payment(e.paymentMethod), money(e.amountCents)]),
    [], ["RESUMO (impostos estimados)"], ["Recebido", money(s.received)], ["Despesas", money(s.spent)], ["Imposto estimado MEI", money(s.est.mei.taxCents)], ["Sobra estimada MEI", money(s.meiResult)],
    [`Imposto estimado Simples (${(s.est.simples.rate ?? 0).toString().replace(".", ",")}%)`, money(s.est.simples.taxCents)], ["Sobra estimada Simples", money(s.simplesResult)], ["A receber", money(d.pendingCents)], ["Despesas a pagar", money(d.pendingExpensesCents)]];
  return "\ufeff" + lines.map((l) => l.map(q).join(";")).join("\r\n");
}

export function BalanceView() {
  const [month, setMonth] = useState(localToday().slice(0, 7));
  const { data, error, reload } = useLoad(() => taxCall<MonthData>("month", { month }), [month]);
  function exportCsv() {
    if (!data) return;
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([monthCsv(data)], { type: "text/csv;charset=utf-8" })); a.download = `balanco-ms-${month}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }
  return <div className="space-y-5">
    <PageHeader eyebrow="Financeiro" title="Balanço mensal" description="O que entrou, o que saiu e o que sobra depois do imposto estimado." actions={<><Input aria-label="Mês" type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44 bg-white" /><Button variant="outline" disabled={!data} onClick={exportCsv}><Download />Planilha</Button><Button asChild variant="outline"><a href={sitePath(`/documento/?tipo=balanco&mes=${month}`)} target="_blank" rel="noopener"><FileText />PDF</a></Button></>} />
    {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : <>
      <div className="grid gap-3 sm:grid-cols-3">{(() => { const s = summarizeMonth(data); const res = data.settings.regime === "mei" ? s.meiResult : s.simplesResult; return <>
        <div className="rounded-2xl border bg-white p-4"><p className="text-xs uppercase tracking-wide text-neutral-500">Recebido</p><p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">{brl(s.received)}</p></div>
        <div className="rounded-2xl border bg-white p-4"><p className="text-xs uppercase tracking-wide text-neutral-500">Despesas + imposto estimado</p><p className="mt-1 text-2xl font-bold tabular-nums text-red-700">{brl(s.spent + (data.settings.regime === "mei" ? s.est.mei.taxCents : s.est.simples.taxCents))}</p></div>
        <div className="rounded-2xl bg-neutral-950 p-4 text-white"><p className="text-xs uppercase tracking-wide text-neutral-400">Sobra estimada{data.settings.regime === "a_definir" || data.settings.regime === "outro" ? " (Simples)" : ""}</p><p className="mt-1 text-2xl font-bold tabular-nums">{brl(res)}</p></div>
      </>; })()}</div>
      <Panel title={`Detalhe de ${monthLabel(month)}`} description={`Regime: ${regimeLabels[data.settings.regime]}.`}><MonthSummaryContent d={data} /></Panel>
      <History d={data} />
      <EstimateNotice />
    </>}
  </div>;
}

/* ------------------------------ configurações ------------------------------ */
export function TaxSettingsPanel() {
  const { data, error, reload } = useLoad(() => taxCall<TaxSettings>("get"), []);
  const [v, setV] = useState<{ regime: Regime; das: string; limit: string; label: string; table: { ate: string; aliquota: string; deduzir: string }[] } | null>(null);
  if (error) return <Panel title="Impostos (estimativa)"><ErrorBox error={error} onRetry={reload} /></Panel>;
  if (!data) return <Panel title="Impostos (estimativa)"><Loading /></Panel>;
  const f = v ?? { regime: data.regime, das: (data.meiDasCents / 100).toFixed(2).replace(".", ","), limit: String(data.meiLimitCents / 100), label: data.tableLabel, table: data.simplesTable.map((b) => ({ ate: String(b.ate), aliquota: String(b.aliquota).replace(".", ","), deduzir: String(b.deduzir) })) };
  const set = (p: Partial<typeof f>) => setV({ ...f, ...p });
  const num = (t: string) => { const n = Number(t.replace(/\./g, "").replace(",", ".")); if (!Number.isFinite(n)) throw new Error("Confira os números da tabela."); return n; };
  return <Panel title="Impostos (estimativa)" description="Usado no extrato do serviço, no balanço mensal e no preço com imposto embutido. Confira com o seu contador: as tabelas mudam em 2027.">
    <Form submitLabel="Salvar impostos" onSubmit={async () => {
      await taxCall("save", { regime: f.regime, meiDasCents: String(parseMoneyInput(f.das)), meiLimitCents: String(Math.round(num(f.limit) * 100)), tableLabel: f.label, simplesTable: f.table.map((b) => ({ ate: num(b.ate), aliquota: num(b.aliquota), deduzir: num(b.deduzir) })) });
      setV(null); toast.success("Impostos salvos."); reload();
    }}>
      <div className="grid gap-4 sm:grid-cols-3">
        <ChoiceField label="Regime da empresa" value={f.regime} onChange={(e) => set({ regime: e.target.value as Regime })} hint="O mesmo usado nas notas fiscais.">{(Object.keys(regimeLabels) as Regime[]).map((r) => <NativeSelectOption key={r} value={r}>{regimeLabels[r]}</NativeSelectOption>)}</ChoiceField>
        <TextField label="DAS mensal do MEI (R$)" inputMode="decimal" value={f.das} onChange={(e) => set({ das: e.target.value })} hint="Muda todo ano com o salário mínimo." />
        <TextField label="Limite anual do MEI (R$)" inputMode="numeric" value={f.limit} onChange={(e) => set({ limit: e.target.value })} hint="R$ 110.000 em 2027." />
      </div>
      <TextField label="Tabela do Simples (nome)" maxLength={120} value={f.label} onChange={(e) => set({ label: e.target.value })} />
      <div className="overflow-x-auto"><table className="w-full min-w-[28rem] text-sm"><thead><tr className="text-left text-xs text-neutral-500"><th className="pb-1 font-medium">Faixa</th><th className="font-medium">Receita em 12 meses até (R$)</th><th className="font-medium">Alíquota (%)</th><th className="font-medium">Parcela a deduzir (R$)</th><th /></tr></thead>
        <tbody>{f.table.map((b, i) => <tr key={i}><td className="py-1 pr-2 text-neutral-500">{i + 1}ª</td>{(["ate", "aliquota", "deduzir"] as const).map((k) => <td key={k} className="py-1 pr-2"><Input aria-label={`${k} faixa ${i + 1}`} inputMode="decimal" value={b[k]} onChange={(e) => set({ table: f.table.map((x, j) => j === i ? { ...x, [k]: e.target.value } : x) })} className="bg-white" /></td>)}<td><Button type="button" variant="ghost" size="icon" aria-label={`Remover faixa ${i + 1}`} disabled={f.table.length <= 1} onClick={() => set({ table: f.table.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></Button></td></tr>)}</tbody></table></div>
      <Button type="button" variant="outline" size="sm" disabled={f.table.length >= 8} onClick={() => set({ table: [...f.table, { ate: "", aliquota: "", deduzir: "" }] })}><Plus />Adicionar faixa</Button>
      <p className="text-xs text-neutral-500">Vem preenchida com o Anexo III de 2026 (serviços de lavagem e estética automotiva). A reforma prevê uma tabela própria para 2027 e 2028: peça os números ao contador e atualize aqui.</p>
    </Form>
  </Panel>;
}

/* ------------------------- preço com imposto embutido ------------------------- */
let rateCache: { settings: TaxSettings; context: TaxContext } | null = null;
/** Arredonda o total para cima até o próximo valor terminado em 0 ou 5.
    Ex.: 113,20 → 115; 116,00 → 120; 117,03 → 120; 74,47 → 75. Se já terminar em 0 ou 5, fica como está. */
export function roundUpPrice(cents: number) {
  return Math.ceil(cents / 500) * 500;
}
const roundUpReais = roundUpPrice;
const toText = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
const cents = (text: string) => { try { return parseMoneyInput(text, true); } catch { return null; } };

/** Aumenta os preços na proporção do imposto e acerta só o TOTAL num valor redondo (de 5 em 5 reais).
    A diferença do arredondamento vai para o item principal (quantidade 1); se não houver, para "Outros adicionais". */
function adjustToTarget(draft: QuoteDraft, factor: number, targetCents: number): QuoteDraft {
  // Cada valor vai para o múltiplo de R$ 5 mais próximo; a diferença final fica no item principal,
  // então todos os valores do orçamento terminam em 0 ou 5 e o total bate com o arredondado.
  const scale = (text: string) => { const c = cents(text); return c ? toText(Math.max(500, Math.round(c * factor / 500) * 500)) : text; };
  let next: QuoteDraft = { ...draft, items: draft.items.map((i) => ({ ...i, unitPrice: scale(i.unitPrice) })), travel: scale(draft.travel), extra: scale(draft.extra) };
  const main = next.items.reduce<{ id: number; price: number } | null>((best, i) => { const c = cents(i.unitPrice); return i.quantity === "1" && c !== null && (!best || c > best.price) ? { id: i.id, price: c } : best; }, null);
  for (let attempt = 0; attempt < 4; attempt++) {
    let total: number;
    try { total = calculateQuoteDraft(next).totalCents; } catch { return next; }
    const diff = targetCents - total;
    if (diff === 0) break;
    const keep = draft.discountType === "percent" ? 1 - (Number(draft.discountValue.replace(",", ".")) || 0) / 100 : 1;
    const step = Math.ceil(diff / (keep > 0 ? keep : 1));
    if (main) next = { ...next, items: next.items.map((i) => i.id === main.id ? { ...i, unitPrice: toText(Math.max(0, (cents(i.unitPrice) ?? 0) + step)) } : i) };
    else {
      // Sem item único: a diferença vai no item mais caro, dividida pela quantidade (sem criar "adicional" no orçamento).
      const top = next.items.reduce<{ id: number; price: number; qty: number } | null>((best, i) => { const c = cents(i.unitPrice), q = Number(i.quantity); return c !== null && q >= 1 && (!best || c > best.price) ? { id: i.id, price: c, qty: q } : best; }, null);
      if (!top) break;
      const perUnit = Math.ceil(step / top.qty / 500) * 500;
      next = { ...next, items: next.items.map((i) => i.id === top.id ? { ...i, unitPrice: toText(Math.max(0, top.price + perUnit)) } : i) };
      break;
    }
  }
  return next;
}

/** Mostra quanto cobrar para cobrir o imposto estimado e ajusta os preços do orçamento, se você quiser. */
export function TaxCover({ draft, onChange, totalCents }: { draft: QuoteDraft; onChange: (d: QuoteDraft) => void; totalCents: number }) {
  const { data } = useLoad(() => rateCache ? Promise.resolve(rateCache) : taxCall<{ settings: TaxSettings; context: TaxContext }>("rate").then((r) => (rateCache = r)), []);
  const suggested = useMemo(() => data ? simplesEffectiveRate(effectiveRbt12(data.context), data.settings.simplesTable).rate : null, [data]);
  const [rate, setRate] = useState<string | null>(null), [undo, setUndo] = useState<QuoteDraft | null>(null);
  if (!data || totalCents <= 0) return null;
  const mei = data.settings.regime === "mei";
  const value = rate ?? (mei ? "0" : String(suggested ?? 0).replace(".", ","));
  const r = Number(value.replace(",", "."));
  const valid = Number.isFinite(r) && r >= 0 && r < 60;
  const gross = valid ? roundUpReais(grossUp(totalCents, r)) : totalCents;
  const button = undo
    ? <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={() => { onChange(undo); setUndo(null); }}><Undo2 />Desfazer</Button>
    : <Button type="button" size="sm" variant="outline" className="min-h-10" disabled={!valid || r <= 0} onClick={() => { setUndo(draft); onChange(adjustToTarget(draft, 1 / (1 - r / 100), gross)); toast.success("Preços ajustados para cobrir o imposto."); }}><Percent />Ajustar preços</Button>;
  return <div className="space-y-2 rounded-xl border border-neutral-200 bg-white p-3 text-sm">
    <div className="flex items-end justify-between gap-3">
      <div className="w-32 shrink-0"><label className="text-xs font-medium text-neutral-600" htmlFor="tax-cover-rate">Imposto estimado</label><div className="relative mt-1"><Input id="tax-cover-rate" inputMode="decimal" value={value} onChange={(e) => { setRate(e.target.value); setUndo(null); }} className="h-10 pr-8" /><Percent className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-neutral-400" /></div></div>
      {button}
    </div>
    <p className="leading-6 text-neutral-700">{undo && valid ? <>Preços ajustados para cobrir {pct(r)} de imposto, com valores terminados em 0 ou 5.</> : valid && r > 0 ? <>Para cobrir o imposto e sobrar o valor do orçamento, cobre <strong className="text-neutral-950">{brl(gross)}</strong>.</> : mei ? "No MEI o imposto é fixo por mês, não por serviço. Informe um % se quiser embutir mesmo assim." : "Informe o % de imposto para ver o preço que cobre o imposto."}</p>
    <p className="text-xs leading-5 text-neutral-500">{mei ? `Regime MEI · DAS de ${brl(data.settings.meiDasCents)} por mês.` : `% sugerido: alíquota estimada do Simples neste mês${data.settings.regime === "a_definir" ? " (regime ainda não definido)" : ""}.`}</p>
  </div>;
}
