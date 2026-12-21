"use client";
/* Notas fiscais — fase 1 (nota guiada): o sistema prepara os rascunhos a partir dos ganhos recebidos;
   a nota é emitida no Emissor Nacional e o número é registrado aqui. Nada é enviado ao governo por este site. */
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AlertTriangle, Ban, Copy, Download, ExternalLink, FileCheck2, Pencil, Settings2, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelectOption } from "@/components/ui/native-select";
import { AreaField, ChoiceField, Empty, ErrorBox, Form, Loading, Modal, PageHeader, Panel, Pill, Segmented, TextField, useLoad } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { camelize, rpc } from "@/lib/api-client";
import { brl, dateBR, errorMessage, localToday } from "@/lib/gestao";

export const EMISSOR_NACIONAL = "https://www.nfse.gov.br/EmissorNacional";

type Segment = "automotiva" | "estofados";
type Regime = "a_definir" | "mei" | "simples" | "outro";
type GroupMode = "atendimento" | "dia" | "mes";
type InvoiceItem = { id: number; incomeId: number | null; serviceDate: string; service: string; amountCents: number; warning: string | null };
export type Invoice = {
  id: number; clientId: number | null; clientName: string; clientDocument: string; clientEmail: string; clientAddress: string;
  segment: Segment; taxCode: string; description: string; periodStart: string; periodEnd: string; totalCents: number;
  status: "rascunho" | "emitida" | "cancelada" | "dispensada"; number: string; accessKey: string; issuedOn: string | null; reason: string; items: InvoiceItem[];
};
type Pending = { id: number; date: string; clientId: number | null; client: string; service: string; amountCents: number; segment: Segment | "misto" | null; billing: "por_atendimento" | "mensal"; clientDocument: string };
type State = {
  settings: { regime: Regime; groupMode: GroupMode; startDate: string; notes: string };
  profiles: { segment: Segment; taxCode: string; description: string }[];
  pending: Pending[]; pendingCount: number; drafts: Invoice[];
  monthlyClients: { id: number; name: string }[]; clients: { id: number; name: string }[];
};

export async function invoicesCall<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_invoices", { p_action: action, p_data: data })) as T;
}

const segmentName: Record<Segment, string> = { automotiva: "Estética automotiva", estofados: "Estofados" };
const regimeName: Record<Regime, string> = { a_definir: "Ainda não definido", mei: "MEI", simples: "Simples Nacional (ME/EPP)", outro: "Outro regime" };
const groupName: Record<GroupMode, string> = { atendimento: "Uma nota por atendimento", dia: "Juntar os serviços do mesmo cliente no mesmo dia", mes: "Juntar os serviços do mesmo cliente no mês" };
const statusTone = { rascunho: "amber", emitida: "green", cancelada: "red", dispensada: "neutral" } as const;
const statusName = { rascunho: "Rascunho", emitida: "Emitida", cancelada: "Cancelada", dispensada: "Sem nota" } as const;
const periodLabel = (i: { periodStart: string; periodEnd: string }) => i.periodStart === i.periodEnd ? dateBR(i.periodStart) : `${dateBR(i.periodStart)} a ${dateBR(i.periodEnd)}`;

async function copy(text: string, label: string) {
  try { await navigator.clipboard.writeText(text); toast.success(`${label} copiado.`); } catch { toast.error("Não foi possível copiar. Selecione o texto e copie manualmente."); }
}

function CopyRow({ label, value, multiline = false }: { label: string; value: string; multiline?: boolean }) {
  return <div className="rounded-xl border border-neutral-200 p-3">
    <div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{label}</p>{value && <Button type="button" size="sm" variant="outline" onClick={() => copy(value, label)}><Copy />Copiar</Button>}</div>
    {value ? <p className={`mt-1 break-words text-sm text-neutral-900 ${multiline ? "whitespace-pre-line" : ""}`}>{value}</p> : <p className="mt-1 text-sm text-amber-700">Não informado</p>}
  </div>;
}

/* ------------------------------ formulários ------------------------------ */
function GuideModal({ invoice, onIssued }: { invoice: Invoice; onIssued: () => void }) {
  return <div className="space-y-3">
    <ol className="list-decimal space-y-1 pl-5 text-sm text-neutral-600">
      <li>Abra o Emissor Nacional e entre com a conta da empresa.</li>
      <li>Em uma nova nota, copie cada campo abaixo para o campo correspondente.</li>
      <li>Confira tudo e emita. Depois, volte aqui e registre o número da nota.</li>
    </ol>
    <a href={EMISSOR_NACIONAL} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 text-sm font-semibold text-white hover:bg-neutral-800"><ExternalLink className="size-4" />Abrir o Emissor Nacional</a>
    <CopyRow label="CPF / CNPJ do cliente (tomador)" value={invoice.clientDocument} />
    <CopyRow label="Nome do cliente" value={invoice.clientName} />
    {invoice.clientEmail && <CopyRow label="E-mail do cliente" value={invoice.clientEmail} />}
    {invoice.clientAddress && <CopyRow label="Endereço do cliente" value={invoice.clientAddress} />}
    <CopyRow label="Código do serviço" value={invoice.taxCode} />
    <CopyRow label="Descrição do serviço" value={invoice.description} multiline />
    <CopyRow label="Valor do serviço" value={(invoice.totalCents / 100).toFixed(2).replace(".", ",")} />
    <CopyRow label="Data de competência" value={dateBR(invoice.periodEnd)} />
    {!invoice.clientDocument && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">O cliente está sem CPF/CNPJ no cadastro. Confira com o contador se a nota pode sair sem identificar o cliente ou complete o cadastro em Clientes.</p>}
    <Button type="button" className="min-h-11 w-full bg-primary text-white hover:bg-[#b8000d]" onClick={onIssued}><FileCheck2 />Já emiti — registrar o número</Button>
  </div>;
}

function IssueForm({ invoice, onDone }: { invoice: Invoice; onDone: () => void }) {
  const [v, setV] = useState({ number: "", accessKey: "", issuedOn: localToday() });
  return <Form submitLabel="Registrar como emitida" onSubmit={async () => { await invoicesCall("mark_issued", { id: invoice.id, ...v }); toast.success("Nota registrada como emitida."); onDone(); }}>
    <p className="text-sm text-neutral-600">{invoice.clientName} · {brl(invoice.totalCents)}</p>
    <TextField label="Número da nota" required maxLength={60} value={v.number} onChange={(e) => setV({ ...v, number: e.target.value })} />
    <TextField label="Chave de acesso (opcional)" maxLength={80} value={v.accessKey} onChange={(e) => setV({ ...v, accessKey: e.target.value })} hint="Aparece na nota emitida. Ajuda a encontrá-la depois." />
    <TextField label="Data de emissão" type="date" required value={v.issuedOn} onChange={(e) => setV({ ...v, issuedOn: e.target.value })} />
  </Form>;
}

function EditDraftForm({ invoice, onDone }: { invoice: Invoice; onDone: () => void }) {
  const [v, setV] = useState({ description: invoice.description, taxCode: invoice.taxCode });
  return <Form submitLabel="Salvar rascunho" onSubmit={async () => { await invoicesCall("draft_update", { id: invoice.id, ...v }); toast.success("Rascunho atualizado."); onDone(); }}>
    <TextField label="Código do serviço" maxLength={40} value={v.taxCode} onChange={(e) => setV({ ...v, taxCode: e.target.value })} hint="Definido com o seu contador." />
    <AreaField label="Descrição do serviço na nota" required rows={8} maxLength={2000} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
    <p className="text-xs text-neutral-500">O rascunho existe só no sistema da MS. Nada é enviado ao governo.</p>
  </Form>;
}

function ReasonForm({ label, submitLabel, hint, onSubmit }: { label: string; submitLabel: string; hint?: string; onSubmit: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  return <Form submitLabel={submitLabel} onSubmit={() => onSubmit(reason)}>
    <AreaField label={label} required rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} hint={hint} />
  </Form>;
}

function ClosePeriodForm({ state, onDone }: { state: State; onDone: () => void }) {
  const [until, setUntil] = useState(localToday()), [includeOpenMonth, setIncludeOpenMonth] = useState(false);
  const usesMonth = state.settings.groupMode === "mes" || state.monthlyClients.length > 0;
  return <Form submitLabel="Gerar rascunhos" onSubmit={async () => {
    const r = await invoicesCall<{ created: number; needsProfile: number }>("close_period", { until, includeOpenMonth });
    toast.success(r.created ? `${r.created} rascunho(s) criado(s).` : "Nenhum rascunho novo.");
    if (r.needsProfile) toast.warning(`${r.needsProfile} serviço(s) precisam que você escolha a área (automotiva ou estofados) antes.`);
    onDone();
  }}>
    <p className="text-sm text-neutral-600">Junta os serviços recebidos que ainda estão sem nota e monta um rascunho por cliente e por área. <strong>Forma atual:</strong> {groupName[state.settings.groupMode].toLowerCase()}{state.monthlyClients.length ? `; clientes mensais: ${state.monthlyClients.map((c) => c.name).join(", ")}` : ""}.</p>
    <TextField label="Incluir serviços recebidos até" type="date" required value={until} onChange={(e) => setUntil(e.target.value)} />
    {usesMonth && <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 size-4 accent-red-700" checked={includeOpenMonth} onChange={(e) => setIncludeOpenMonth(e.target.checked)} /><span>Incluir também o mês que ainda não terminou<span className="block text-xs text-neutral-500">Desmarcado, os serviços agrupados por mês só entram depois que o mês acabar.</span></span></label>}
    <p className="text-xs text-neutral-500">Os rascunhos podem ser conferidos, editados ou descartados. Confirme com o seu contador o prazo de emissão aceito.</p>
  </Form>;
}

function SettingsForm({ state, onDone }: { state: State; onDone: () => void }) {
  const [s, setS] = useState({ regime: state.settings.regime, grouping: state.settings.groupMode, startDate: state.settings.startDate, notes: state.settings.notes });
  const [profiles, setProfiles] = useState(state.profiles);
  const [addClient, setAddClient] = useState("");
  const monthlyIds = new Set(state.monthlyClients.map((c) => c.id));
  async function billing(id: number, value: "mensal" | "por_atendimento") {
    try { await invoicesCall("client_billing", { id, billing: value }); toast.success(value === "mensal" ? "Cliente passa a ter nota mensal." : "Cliente volta para nota por atendimento."); onDone(); } catch (e) { toast.error(errorMessage(e)); }
  }
  return <div className="space-y-5">
    <Form submitLabel="Salvar configurações de nota" onSubmit={async () => {
      await invoicesCall("settings_save", s);
      for (const p of profiles) await invoicesCall("profile_save", { segment: p.segment, taxCode: p.taxCode, description: p.description });
      toast.success("Configurações de nota salvas."); onDone();
    }}>
      <ChoiceField label="Regime da empresa" value={s.regime} onChange={(e) => setS({ ...s, regime: e.target.value as Regime })} hint="Só informativo: o módulo funciona igual em qualquer regime. Defina quando o CNPJ estiver aberto.">{(Object.keys(regimeName) as Regime[]).map((r) => <NativeSelectOption key={r} value={r}>{regimeName[r]}</NativeSelectOption>)}</ChoiceField>
      <ChoiceField label="Como montar as notas" value={s.grouping} onChange={(e) => setS({ ...s, grouping: e.target.value as GroupMode })} hint="Confirme com o contador. Clientes marcados como mensais sempre recebem uma nota por mês.">{(Object.keys(groupName) as GroupMode[]).map((g) => <NativeSelectOption key={g} value={g}>{groupName[g]}</NativeSelectOption>)}</ChoiceField>
      <TextField label="Considerar serviços recebidos a partir de" type="date" required value={s.startDate} onChange={(e) => setS({ ...s, startDate: e.target.value })} hint="Serviços anteriores a esta data não aparecem na fila." />
      {profiles.map((p, i) => <fieldset key={p.segment} className="space-y-3 rounded-xl border border-neutral-200 p-3"><legend className="px-1 text-sm font-semibold">{segmentName[p.segment]}</legend>
        <TextField label="Código do serviço na nota" maxLength={40} value={p.taxCode} onChange={(e) => setProfiles(profiles.map((x, j) => j === i ? { ...x, taxCode: e.target.value } : x))} hint="Definido com o contador. Pode ficar em branco por enquanto." />
        <TextField label="Texto de abertura da descrição" maxLength={300} value={p.description} onChange={(e) => setProfiles(profiles.map((x, j) => j === i ? { ...x, description: e.target.value } : x))} />
      </fieldset>)}
      <AreaField label="Anotações (orientações do contador)" rows={3} maxLength={2000} value={s.notes} onChange={(e) => setS({ ...s, notes: e.target.value })} />
    </Form>
    <Panel title="Clientes com nota mensal" description="Ex.: frotas, concessionárias ou planos mensais com cobrança combinada por mês.">
      {state.monthlyClients.length === 0 ? <p className="text-sm text-neutral-500">Nenhum cliente mensal.</p> : <ul className="space-y-2">{state.monthlyClients.map((c) => <li key={c.id} className="flex items-center justify-between gap-2 text-sm"><span>{c.name}</span><Button type="button" size="sm" variant="ghost" onClick={() => billing(c.id, "por_atendimento")}>Remover</Button></li>)}</ul>}
      <div className="mt-3 flex gap-2"><ChoiceField label="Adicionar cliente" value={addClient} onChange={(e) => setAddClient(e.target.value)}><NativeSelectOption value="">Escolha um cliente</NativeSelectOption>{state.clients.filter((c) => !monthlyIds.has(c.id)).map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>)}</ChoiceField><Button type="button" className="mt-6" disabled={!addClient} onClick={() => { void billing(Number(addClient), "mensal"); setAddClient(""); }}>Adicionar</Button></div>
    </Panel>
  </div>;
}

/* --------------------------------- listas --------------------------------- */
function InvoiceCard({ invoice, actions }: { invoice: Invoice; actions?: ReactNode }) {
  const warnings = invoice.items.filter((i) => i.warning);
  return <div className="rounded-2xl border border-neutral-200 bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><p className="font-semibold">{invoice.clientName}</p><p className="text-sm text-neutral-500">{invoice.clientDocument || "Sem CPF/CNPJ"} · {periodLabel(invoice)} · {segmentName[invoice.segment]}{invoice.taxCode ? ` · código ${invoice.taxCode}` : ""}</p></div>
      <div className="text-right"><p className="text-lg font-bold tabular-nums">{brl(invoice.totalCents)}</p><Pill tone={statusTone[invoice.status]}>{statusName[invoice.status]}{invoice.number ? ` nº ${invoice.number}` : ""}</Pill></div>
    </div>
    <ul className="mt-3 space-y-1 text-sm text-neutral-600">{invoice.items.map((i) => <li key={i.id} className="flex justify-between gap-3"><span className="min-w-0 truncate">{dateBR(i.serviceDate)} · {i.service}</span><span className="tabular-nums">{brl(i.amountCents)}</span></li>)}</ul>
    {invoice.reason && <p className="mt-2 text-sm text-neutral-500">Motivo: {invoice.reason}</p>}
    {invoice.issuedOn && <p className="mt-2 text-sm text-neutral-500">Emitida em {dateBR(invoice.issuedOn)}{invoice.accessKey ? ` · chave ${invoice.accessKey}` : ""}</p>}
    {warnings.length > 0 && <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{warnings.map((w) => <p key={w.id} className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{w.service}: {w.warning}{invoice.status === "emitida" ? " Verifique se a nota precisa ser cancelada ou substituída." : " Descarte e gere o rascunho de novo."}</p>)}</div>}
    {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
  </div>;
}

function History({ revision, onChanged }: { revision: number; onChanged: () => void }) {
  const [month, setMonth] = useState(localToday().slice(0, 7)), [status, setStatus] = useState<"emitida" | "outras">("emitida");
  const [cancelling, setCancelling] = useState<Invoice | null>(null);
  const { data, error, reload } = useLoad(() => invoicesCall<Invoice[]>("list", { month }), [month, revision]);
  const rows = (data ?? []).filter((i) => status === "emitida" ? i.status === "emitida" : i.status !== "emitida");
  function exportCsv() {
    const lines = [["Número", "Emissão", "Cliente", "CPF/CNPJ", "Área", "Código", "Valor", "Situação", "Chave", "Motivo"], ...(data ?? []).map((i) => [i.number, i.issuedOn ? dateBR(i.issuedOn) : "", i.clientName, i.clientDocument, segmentName[i.segment], i.taxCode, (i.totalCents / 100).toFixed(2).replace(".", ","), statusName[i.status], i.accessKey, i.reason])];
    const csv = "\ufeff" + lines.map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `notas-ms-${month}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2"><Input aria-label="Mês" type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44 bg-white" /><Segmented label="Situação" value={status} onChange={setStatus} options={[{ value: "emitida", label: "Emitidas" }, { value: "outras", label: "Canceladas e sem nota" }]} /><Button variant="outline" disabled={!data?.length} onClick={exportCsv}><Download />Planilha do mês</Button></div>
    {error && <ErrorBox error={error} onRetry={reload} />}
    {!data ? <Loading /> : rows.length === 0 ? <Empty title="Nada neste mês">{status === "emitida" ? "As notas registradas como emitidas aparecem aqui." : "Notas canceladas e serviços marcados como sem nota aparecem aqui."}</Empty> :
      <div className="space-y-3">{rows.map((i) => <InvoiceCard key={i.id} invoice={i} actions={i.status === "emitida" ? <Button size="sm" variant="outline" onClick={() => setCancelling(i)}><Ban />Registrar cancelamento</Button> : i.status === "dispensada" ? <Button size="sm" variant="outline" onClick={async () => { try { await invoicesCall("discard", { id: i.id }); toast.success("Os serviços voltaram para a fila."); onChanged(); } catch (e) { toast.error(errorMessage(e)); } }}><Undo2 />Desfazer</Button> : null} />)}</div>}
    <Modal open={Boolean(cancelling)} onOpenChange={(o) => !o && setCancelling(null)} title="Registrar cancelamento" description="Cancele primeiro a nota no Emissor Nacional. Aqui os serviços voltam para a fila, para emitir de novo se precisar.">
      {cancelling && <ReasonForm label="Motivo do cancelamento" submitLabel="Registrar cancelamento" onSubmit={async (reason) => { await invoicesCall("cancel", { id: cancelling.id, reason }); toast.success("Cancelamento registrado."); setCancelling(null); onChanged(); }} />}
    </Modal>
  </div>;
}

/* --------------------------------- tela --------------------------------- */
export function InvoicesView() {
  const { revision, bump, navigate } = useGestao();
  const [tab, setTab] = useState<"fila" | "rascunhos" | "historico">("fila");
  const [modal, setModal] = useState<null | { kind: "close" } | { kind: "settings" } | { kind: "dismiss" } | { kind: "guide" | "issue" | "edit"; invoice: Invoice }>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const { data, error, reload } = useLoad(() => invoicesCall<State>("state"), [revision]);
  const changed = () => { setModal(null); setSelected([]); reload(); bump(); };
  const pendingTotal = useMemo(() => (data?.pending ?? []).reduce((s, p) => s + p.amountCents, 0), [data]);
  async function setSegment(id: number, segment: string) {
    try { await invoicesCall("income_profile", { id, segment }); reload(); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function discard(invoice: Invoice) {
    if (!window.confirm("Descartar este rascunho? Os serviços voltam para a fila.")) return;
    try { await invoicesCall("discard", { id: invoice.id }); toast.success("Rascunho descartado."); changed(); } catch (e) { toast.error(errorMessage(e)); }
  }
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading label="Carregando notas..." />;
  const title = modal?.kind === "close" ? "Fechar período" : modal?.kind === "settings" ? "Configurações de nota" : modal?.kind === "dismiss" ? "Marcar como sem nota" : modal?.kind === "guide" ? "Preencher no Emissor Nacional" : modal?.kind === "issue" ? "Registrar nota emitida" : "Editar rascunho";
  return <div className="space-y-5">
    <PageHeader eyebrow="Financeiro" title="Notas fiscais" description="O sistema prepara as notas a partir dos serviços recebidos. A emissão é feita no Emissor Nacional e o número fica registrado aqui." actions={<><Button variant="outline" onClick={() => setModal({ kind: "settings" })}><Settings2 />Configurar</Button><Button className="bg-primary text-white hover:bg-[#b8000d]" disabled={data.pendingCount === 0} onClick={() => setModal({ kind: "close" })}>Fechar período</Button></>} />
    {data.settings.regime === "a_definir" && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">O regime da empresa ainda não foi definido. Tudo aqui funciona do mesmo jeito; quando o CNPJ estiver aberto, ajuste o regime, os códigos de serviço e a forma de agrupar em <button type="button" className="font-semibold underline" onClick={() => setModal({ kind: "settings" })}>Configurar</button>, com o seu contador.</p>}
    <Segmented label="Seção" value={tab} onChange={setTab} options={[{ value: "fila", label: `Aguardando nota${data.pendingCount ? ` ${data.pendingCount}` : ""}` }, { value: "rascunhos", label: `Rascunhos${data.drafts.length ? ` ${data.drafts.length}` : ""}` }, { value: "historico", label: "Histórico" }]} />

    {tab === "fila" && (data.pending.length === 0 ? <Empty title="Nenhum serviço aguardando nota">Quando um serviço for marcado como recebido em Ganhos, ele aparece aqui. Serviços recebidos antes de {dateBR(data.settings.startDate)} não entram.</Empty> : <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-neutral-600"><span>{data.pendingCount} serviço(s) · {brl(pendingTotal)}</span>{selected.length > 0 && <Button size="sm" variant="outline" onClick={() => setModal({ kind: "dismiss" })}>Marcar {selected.length} como sem nota</Button>}</div>
      <ul className="space-y-2">{data.pending.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-3">
        <input type="checkbox" aria-label={`Selecionar ${p.service}`} className="size-4 accent-red-700" checked={selected.includes(p.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, p.id] : selected.filter((x) => x !== p.id))} />
        <div className="min-w-0 flex-1"><p className="truncate font-medium">{p.client}</p><p className="truncate text-sm text-neutral-500">{dateBR(p.date)} · {p.service}</p>
          <div className="mt-1 flex flex-wrap gap-1">{p.billing === "mensal" && <Pill tone="blue">Nota mensal</Pill>}{!p.clientDocument && <Pill tone="amber">Sem CPF/CNPJ</Pill>}{p.segment === "automotiva" || p.segment === "estofados" ? <Pill>{segmentName[p.segment]}</Pill> : null}</div></div>
        {(p.segment === null || p.segment === "misto") && <ChoiceField label={p.segment === "misto" ? "Tem as duas áreas — escolha uma" : "Escolha a área"} value="" onChange={(e) => void setSegment(p.id, e.target.value)}><NativeSelectOption value="">Escolher</NativeSelectOption><NativeSelectOption value="automotiva">Estética automotiva</NativeSelectOption><NativeSelectOption value="estofados">Estofados</NativeSelectOption></ChoiceField>}
        <p className="font-semibold tabular-nums">{brl(p.amountCents)}</p>
      </li>)}</ul>
      {data.pendingCount > data.pending.length && <p className="text-xs text-neutral-500">Mostrando os {data.pending.length} mais antigos.</p>}
    </div>)}

    {tab === "rascunhos" && (data.drafts.length === 0 ? <Empty title="Nenhum rascunho" action={data.pendingCount ? <Button onClick={() => setModal({ kind: "close" })}>Fechar período</Button> : undefined}>Use “Fechar período” para montar as notas dos serviços recebidos. O rascunho fica só no sistema: nada é enviado ao governo.</Empty> :
      <div className="space-y-3">{data.drafts.map((d) => <InvoiceCard key={d.id} invoice={d} actions={<>
        <Button size="sm" className="bg-neutral-950 text-white hover:bg-neutral-800" onClick={() => setModal({ kind: "guide", invoice: d })}><ExternalLink />Preencher no Emissor</Button>
        <Button size="sm" variant="outline" onClick={() => setModal({ kind: "issue", invoice: d })}><FileCheck2 />Registrar emissão</Button>
        <Button size="sm" variant="outline" onClick={() => setModal({ kind: "edit", invoice: d })}><Pencil />Editar</Button>
        <Button size="sm" variant="ghost" onClick={() => void discard(d)}><Trash2 />Descartar</Button>
      </>} />)}</div>)}

    {tab === "historico" && <History revision={revision} onChanged={changed} />}
    {data.settings.notes && <Panel title="Anotações do contador"><p className="whitespace-pre-line text-sm text-neutral-600">{data.settings.notes}</p></Panel>}
    <p className="text-xs text-neutral-500">Precisa completar o CPF/CNPJ de um cliente? <button type="button" className="underline" onClick={() => navigate("clients")}>Abrir Clientes</button>.</p>

    <Modal open={Boolean(modal)} onOpenChange={(o) => !o && setModal(null)} title={title} wide={modal?.kind === "settings" || modal?.kind === "guide"}>
      {modal?.kind === "close" && <ClosePeriodForm state={data} onDone={() => { changed(); setTab("rascunhos"); }} />}
      {modal?.kind === "settings" && <SettingsForm state={data} onDone={() => { reload(); }} />}
      {modal?.kind === "dismiss" && <ReasonForm label="Por que estes serviços ficam sem nota?" hint="Ex.: orientação do contador. Pode ser desfeito no Histórico." submitLabel="Marcar como sem nota" onSubmit={async (reason) => { await invoicesCall("dismiss", { incomeIds: selected, reason }); toast.success("Marcados como sem nota."); changed(); }} />}
      {modal?.kind === "guide" && <GuideModal invoice={modal.invoice} onIssued={() => setModal({ kind: "issue", invoice: modal.invoice })} />}
      {modal?.kind === "issue" && <IssueForm invoice={modal.invoice} onDone={changed} />}
      {modal?.kind === "edit" && <EditDraftForm invoice={modal.invoice} onDone={changed} />}
    </Modal>
  </div>;
}

/** Aviso no painel inicial: serviços aguardando nota e rascunhos abertos. */
export function InvoicesReminder() {
  const { revision, navigate } = useGestao();
  const { data } = useLoad(() => invoicesCall<{ pendingCount: number; draftCount: number }>("summary"), [revision]);
  if (!data || (!data.pendingCount && !data.draftCount)) return null;
  return <button type="button" onClick={() => navigate("invoices")} className="flex w-full items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-left text-sm text-amber-900"><FileCheck2 className="size-5 shrink-0" /><span>Notas fiscais: {data.pendingCount ? `${data.pendingCount} serviço(s) aguardando nota` : ""}{data.pendingCount && data.draftCount ? " · " : ""}{data.draftCount ? `${data.draftCount} rascunho(s) para emitir` : ""} → Ver notas</span></button>;
}
