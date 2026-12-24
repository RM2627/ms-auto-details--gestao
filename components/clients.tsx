"use client";
import { useMemo, useState } from "react";
import { Car, Copy, Download, FileText, MessageCircle, Pencil, Plus, ScanSearch, Search, Star, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelectOption } from "@/components/ui/native-select";
import { ChoiceField, Empty, ErrorBox, Form, Loading, Modal, PageHeader, Pill, Segmented, quoteTone, useLoad, useOnChange, workOrderTone } from "@/components/kit";
import { ClientForm, VehicleForm } from "@/components/pickers";
import { ClientLoyaltyTab } from "@/components/loyalty";
import { useGestao } from "@/components/gestao-context";
import { useOperations } from "@/components/operations-shared";
import { ConfirmAction, opsMutate } from "@/components/operations-shared";
import { brl, dateBR, dateTimeBR, hhmm, ops, plateLabel, quoteStatusLabel, read, vehicleName, whatsappLink, workOrderLabel, type ClientRow, type Vehicle } from "@/lib/gestao";

type ClientDetail = {
  client: ClientRow; vehicles: Vehicle[];
  quotes: { id: number; date: string; service: string; amountCents: number; status: "pendente" | "aprovado" | "recusado"; decisionSource: string | null; vehicleId: number | null }[];
  appointments: { id: number; date: string; time: string; service: string; amountCents: number; status: string; vehicleId: number | null; workOrderStatus: string | null; workOrderNumber: number | null }[];
  incomes: { id: number; date: string; service: string; amountCents: number; status: string; paymentMethod: string }[];
  inspections: { id: number; inspectedAt: string; vehicleId: number; marks: number; photos: number }[];
};
type VehicleHistory = {
  vehicle: Vehicle & { clientName: string };
  quotes: { id: number; date: string; service: string; amountCents: number; status: "pendente" | "aprovado" | "recusado" }[];
  appointments: { id: number; date: string; time: string; service: string; status: string; completedDate: string | null; workOrderNumber: number | null; workOrderStatus: string | null }[];
  inspections: { id: number; inspectedAt: string; odometerKm: number | null; appointmentId: number | null; marks: number; photos: number }[];
  photos: { id: string; stage: string; region: string; caption: string; createdAt: string }[];
};

export function VehicleHistoryView({ id }: { id: number }) {
  const { navigate, revision } = useGestao();
  const { data, error, reload } = useLoad(() => read<VehicleHistory>("vehicle", { id }), [id, revision]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const v = data.vehicle;
  type Item = { at: string; kind: string; title: string; detail: string; action?: () => void };
  const items: Item[] = [
    ...data.appointments.map((a) => ({ at: `${a.completedDate ?? a.date}T${hhmm(a.time)}`, kind: a.status === "concluido" ? "Serviço realizado" : a.status === "cancelado" ? "Atendimento cancelado" : "Atendimento agendado", title: a.service, detail: `${dateBR(a.completedDate ?? a.date)}${a.workOrderNumber ? ` · OS nº ${a.workOrderNumber} (${workOrderLabel(a.workOrderStatus)})` : ""}`, action: a.workOrderNumber ? () => navigate("workorders", { open: a.id }) : undefined })),
    ...data.inspections.map((n) => ({ at: n.inspectedAt, kind: "Vistoria", title: `${n.marks} avaria(s) · ${n.photos} foto(s)`, detail: `${dateTimeBR(n.inspectedAt)}${n.odometerKm != null ? ` · ${n.odometerKm.toLocaleString("pt-BR")} km` : ""}`, action: () => navigate("inspections", { open: n.id }) })),
    ...data.quotes.map((q) => ({ at: `${q.date}T00:00`, kind: `Orçamento #${q.id} · ${quoteStatusLabel[q.status]}`, title: q.service, detail: `${dateBR(q.date)} · ${brl(q.amountCents)}`, action: () => navigate("quotes", { open: q.id }) })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return <div className="space-y-4">
    <div className="rounded-xl bg-neutral-50 p-3"><p className="font-semibold">{vehicleName(v)}</p><p className="text-sm text-neutral-600">{[plateLabel(v.plate), v.color, `Cliente: ${v.clientName}`].filter(Boolean).join(" · ")}</p>{v.notes && <p className="mt-1 text-sm text-neutral-500">{v.notes}</p>}</div>
    <div className="grid grid-cols-3 gap-2 text-center text-sm"><div className="rounded-xl border p-2"><p className="text-lg font-bold">{data.appointments.filter((a) => a.status === "concluido").length}</p><p className="text-neutral-500">serviços</p></div><div className="rounded-xl border p-2"><p className="text-lg font-bold">{data.inspections.length}</p><p className="text-neutral-500">vistorias</p></div><div className="rounded-xl border p-2"><p className="text-lg font-bold">{data.photos.length}</p><p className="text-neutral-500">fotos</p></div></div>
    <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => navigate("quotes", { new: 1, client: v.clientId })}><FileText />Novo orçamento</Button><Button size="sm" variant="outline" onClick={() => navigate("inspections", { new: 1, client: v.clientId, vehicle: v.id })}><ScanSearch />Nova vistoria</Button></div>
    {items.length === 0 ? <p className="text-sm text-neutral-500">Nenhum histórico para este veículo ainda.</p> : <ol className="space-y-2 border-l-2 border-neutral-200 pl-4">{items.map((i, k) => <li key={k}><button type="button" disabled={!i.action} onClick={i.action} className="w-full rounded-lg p-1 text-left enabled:hover:bg-neutral-50"><p className="text-xs font-semibold text-red-800">{i.kind}</p><p className="text-sm font-medium">{i.title}</p><p className="text-xs text-neutral-500">{i.detail}</p></button></li>)}</ol>}
  </div>;
}

function LegacyLink({ client }: { client: ClientRow }) {
  const { data, onChanged } = useOperations();
  const [selected, setSelected] = useState("");
  const names: Record<string, string> = { quotes: "Orçamento", appointments: "Agendamento", incomes: "Ganho" };
  const candidates = [...data.quotes.filter((r) => !r.clientId).map((r) => ({ resource: "quotes", ...r })), ...data.appointments.filter((r) => !r.clientId && !r.quoteId).map((r) => ({ resource: "appointments", ...r })), ...data.incomes.filter((r) => !r.clientId && !r.quoteId && !r.appointmentId).map((r) => ({ resource: "incomes", ...r }))];
  if (!candidates.length) return null;
  return <details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Vincular registro antigo sem cliente ({candidates.length})</summary><div className="mt-3"><Form submitLabel="Vincular" onSubmit={async () => { const [resource, id] = selected.split(":"); await opsMutate({ action: "assign_client", resource, id: Number(id), clientId: client.id }); setSelected(""); await onChanged(); toast.success("Registro vinculado."); }}>
    <ChoiceField label="Registro" required value={selected} onChange={(e) => setSelected(e.target.value)}><NativeSelectOption value="">Selecione o registro correto</NativeSelectOption>{candidates.map((r) => <NativeSelectOption key={`${r.resource}-${r.id}`} value={`${r.resource}:${r.id}`}>{names[r.resource]} #{r.id} · {r.client} · {dateBR(r.date)}</NativeSelectOption>)}</ChoiceField>
    <p className="text-xs text-neutral-500">O vínculo também vale para o orçamento, agendamento e ganho relacionados. Os valores não mudam.</p>
  </Form></div></details>;
}

function ClientDetailView({ id, onDeleted }: { id: number; onDeleted: () => void }) {
  const { revision, bump, reloadClients, navigate } = useGestao();
  const { data, error, reload } = useLoad(() => read<ClientDetail>("client", { id }), [id, revision]);
  const [tab, setTab] = useState<"historico" | "veiculos" | "clube" | "dados">("historico");
  const [vehicleForm, setVehicleForm] = useState<Vehicle | "new" | null>(null), [history, setHistory] = useState<number | null>(null);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const c = data.client, vehicles = new Map(data.vehicles.map((v) => [v.id, v]));
  const received = data.incomes.filter((i) => i.status === "recebido").reduce((s, i) => s + i.amountCents, 0), open = data.incomes.filter((i) => i.status === "pendente").reduce((s, i) => s + i.amountCents, 0);
  const done = data.appointments.filter((a) => a.status === "concluido").length;
  const vLabel = (vid: number | null) => vid && vehicles.get(vid) ? ` · ${vehicles.get(vid)!.model}` : "";
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">{done >= 2 && <Pill tone="green"><Star className="size-3" />Cliente recorrente</Pill>}<span className="text-sm text-neutral-500">{c.phone || "Sem telefone"}{c.email ? ` · ${c.email}` : ""}</span>{c.phone && <Button asChild size="sm" variant="outline"><a href={whatsappLink("", c.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle />WhatsApp</a></Button>}</div>
    <div className="grid grid-cols-3 gap-2 text-center text-sm"><div className="rounded-xl border p-2"><p className="font-bold">{done}</p><p className="text-xs text-neutral-500">serviços</p></div><div className="rounded-xl border p-2"><p className="font-bold">{brl(received)}</p><p className="text-xs text-neutral-500">pago</p></div><div className="rounded-xl border p-2"><p className="font-bold">{brl(open)}</p><p className="text-xs text-neutral-500">a receber</p></div></div>
    <div className="flex flex-wrap gap-2"><Button size="sm" className="bg-primary text-white hover:bg-[#b8000d]" onClick={() => navigate("quotes", { new: 1, client: c.id })}><FileText />Novo orçamento</Button><Button size="sm" variant="outline" onClick={() => navigate("inspections", { new: 1, client: c.id })}><ScanSearch />Nova vistoria</Button></div>
    <Segmented label="Seções" value={tab} onChange={setTab} options={[{ value: "historico", label: "Histórico" }, { value: "veiculos", label: `Veículos ${data.vehicles.filter((v) => v.active).length}` }, { value: "clube", label: "Clube e indicação" }, { value: "dados", label: "Dados" }]} />
    {tab === "clube" && <ClientLoyaltyTab clientId={id} />}
    {tab === "dados" && <><ClientForm client={c} onSaved={async () => { await reloadClients(); bump(); toast.success("Cliente atualizado."); }} /><p className="text-xs text-neutral-500">Editar o cadastro não altera nomes já impressos em orçamentos antigos.</p><LegacyLink client={c} /><div className="border-t pt-4"><ConfirmAction label="Excluir cliente" description="O cliente e os veículos dele serão apagados definitivamente. Só é possível excluir quem não tem orçamentos, atendimentos, pagamentos ou vistorias — se tiver, exclua esses registros antes." onConfirm={async () => { await ops("client_delete", { id: c.id }); await reloadClients(); bump(); toast.success("Cliente excluído."); onDeleted(); }} /></div></>}
    {tab === "veiculos" && <div className="space-y-2">
      {data.vehicles.map((v) => <div key={v.id} className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${v.active ? "" : "opacity-60"}`}><Car className="size-5 text-neutral-400" /><div className="min-w-0 flex-1"><p className="font-medium">{vehicleName(v)}{!v.active && " (arquivado)"}</p><p className="text-sm text-neutral-500">{[plateLabel(v.plate), v.color].filter(Boolean).join(" · ") || "Sem placa"}</p></div><div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => setHistory(v.id)}>Histórico</Button><Button size="sm" variant="ghost" aria-label="Editar veículo" onClick={() => setVehicleForm(v)}><Pencil /></Button><Button size="sm" variant="ghost" onClick={async () => { await ops("vehicle_archive", { id: v.id, active: !v.active }); await reloadClients(); bump(); }}>{v.active ? "Arquivar" : "Reativar"}</Button><ConfirmAction label="Excluir" description={`${vehicleName(v)} será apagado definitivamente. Só é possível excluir veículo sem orçamentos, atendimentos ou vistorias; nesse caso, use Arquivar.`} onConfirm={async () => { await ops("vehicle_delete", { id: v.id }); await reloadClients(); bump(); toast.success("Veículo excluído."); }} /></div></div>)}
      <Button variant="outline" className="w-full border-dashed" onClick={() => setVehicleForm("new")}><Plus />Cadastrar veículo</Button>
    </div>}
    {tab === "historico" && <div className="space-y-4 text-sm">
      <section><p className="mb-1.5 font-semibold">Atendimentos</p>{data.appointments.length ? <ul className="divide-y rounded-xl border">{data.appointments.map((a) => <li key={a.id}><button type="button" className="flex w-full items-center justify-between gap-3 p-2.5 text-left hover:bg-neutral-50" onClick={() => a.workOrderNumber ? navigate("workorders", { open: a.id }) : navigate("agenda")}><span className="min-w-0"><span className="block truncate">{a.service}{vLabel(a.vehicleId)}</span><span className="text-xs text-neutral-500">{dateBR(a.date)} {hhmm(a.time)} · {brl(a.amountCents)}</span></span>{a.workOrderStatus ? <Pill tone={workOrderTone(a.workOrderStatus)}>OS {a.workOrderNumber}</Pill> : <Pill tone={a.status === "concluido" ? "green" : a.status === "cancelado" ? "red" : "blue"}>{a.status}</Pill>}</button></li>)}</ul> : <p className="text-neutral-500">Nenhum atendimento.</p>}</section>
      <section><p className="mb-1.5 font-semibold">Orçamentos</p>{data.quotes.length ? <ul className="divide-y rounded-xl border">{data.quotes.map((q) => <li key={q.id}><button type="button" className="flex w-full items-center justify-between gap-3 p-2.5 text-left hover:bg-neutral-50" onClick={() => navigate("quotes", { open: q.id })}><span className="min-w-0"><span className="block truncate">#{q.id} · {q.service}{vLabel(q.vehicleId)}</span><span className="text-xs text-neutral-500">{dateBR(q.date)} · {brl(q.amountCents)}</span></span><Pill tone={quoteTone(q.status)}>{quoteStatusLabel[q.status]}</Pill></button></li>)}</ul> : <p className="text-neutral-500">Nenhum orçamento.</p>}</section>
      <section><p className="mb-1.5 font-semibold">Pagamentos</p>{data.incomes.length ? <ul className="divide-y rounded-xl border">{data.incomes.map((i) => <li key={i.id} className="flex items-center justify-between gap-3 p-2.5"><span className="min-w-0"><span className="block truncate">{i.service}</span><span className="text-xs text-neutral-500">{dateBR(i.date)} · {i.paymentMethod}</span></span><span className={`shrink-0 font-semibold ${i.status === "recebido" ? "text-emerald-700" : i.status === "cancelado" ? "text-neutral-400 line-through" : ""}`}>{brl(i.amountCents)}</span></li>)}</ul> : <p className="text-neutral-500">Nenhum pagamento.</p>}</section>
      <section><p className="mb-1.5 font-semibold">Vistorias</p>{data.inspections.length ? <ul className="divide-y rounded-xl border">{data.inspections.map((n) => <li key={n.id}><button type="button" className="flex w-full justify-between p-2.5 text-left hover:bg-neutral-50" onClick={() => navigate("inspections", { open: n.id })}><span>{dateTimeBR(n.inspectedAt)}{vLabel(n.vehicleId)}</span><span className="text-neutral-500">{n.marks} avaria(s) · {n.photos} foto(s)</span></button></li>)}</ul> : <p className="text-neutral-500">Nenhuma vistoria.</p>}</section>
      {c.notes && <section><p className="font-semibold">Observações</p><p className="whitespace-pre-wrap text-neutral-600">{c.notes}</p></section>}
    </div>}
    <Modal open={vehicleForm !== null} onOpenChange={(o) => !o && setVehicleForm(null)} title={vehicleForm === "new" ? "Cadastrar veículo" : "Editar veículo"}>{vehicleForm !== null && <VehicleForm clientId={c.id} vehicle={vehicleForm === "new" ? undefined : vehicleForm} onSaved={async () => { await reloadClients(); bump(); setVehicleForm(null); toast.success("Veículo salvo."); }} />}</Modal>
    <Modal open={history !== null} onOpenChange={(o) => !o && setHistory(null)} title="Histórico do veículo" wide>{history !== null && <VehicleHistoryView id={history} />}</Modal>
  </div>;
}

type ClientSort = "nome" | "gasto" | "servicos" | "sumidos" | "recentes";
const sortLabels: Record<ClientSort, string> = { nome: "Nome (A–Z)", gasto: "Quem mais gastou", servicos: "Quem mais fez serviços", sumidos: "Há mais tempo sem vir", recentes: "Atendidos por último" };
const daysSince = (iso: string | null) => { if (!iso) return null; const [y, m, d] = iso.slice(0, 10).split("-").map(Number); const now = new Date(); return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, m - 1, d)) / 86_400_000); };
const agoLabel = (days: number) => days <= 0 ? "hoje" : days === 1 ? "ontem" : days < 60 ? `há ${days} dias` : days < 365 ? `há ${Math.round(days / 30)} meses` : `há ${Math.round(days / 365)} ${Math.round(days / 365) === 1 ? "ano" : "anos"}`;

export function ClientsView() {
  const { clients, params, navigate, reloadClients, bump } = useGestao();
  const [query, setQuery] = useState(""), [filter, setFilter] = useState<"todos" | "recorrentes" | "sumidos">("todos");
  const [sort, setSort] = useState<ClientSort>("nome");
  const [open, setOpen] = useState<number | null>(params.open ? Number(params.open) : null), [creating, setCreating] = useState(false);
  useOnChange(params, (p) => { if (p.open) setOpen(Number(p.open)); });
  // "Sumidos": já fizeram serviço e não voltam há 60 dias ou mais.
  const isAway = (c: (typeof clients)[number]) => (daysSince(c.lastServiceDate) ?? -1) >= 60;
  const rows = useMemo(() => {
    const q = query.toLowerCase(), digits = query.replace(/\D/g, ""), plate = query.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const list = clients.filter((c) => (filter === "todos" || (filter === "recorrentes" ? c.completedCount >= 2 : isAway(c))) && (!q || c.name.toLowerCase().includes(q) || (digits.length >= 3 && c.phone.replace(/\D/g, "").includes(digits)) || (plate.length >= 3 && c.vehicles.some((v) => v.plate.includes(plate) || v.model.toUpperCase().includes(plate)))));
    const byName = (a: (typeof list)[number], b: (typeof list)[number]) => a.name.localeCompare(b.name, "pt-BR");
    const last = (c: (typeof list)[number]) => c.lastServiceDate ?? "";
    return [...list].sort((a, b) => sort === "gasto" ? b.receivedCents - a.receivedCents || b.completedCount - a.completedCount || byName(a, b)
      : sort === "servicos" ? b.completedCount - a.completedCount || b.receivedCents - a.receivedCents || byName(a, b)
      : sort === "recentes" ? last(b).localeCompare(last(a)) || byName(a, b)
      : sort === "sumidos" ? (a.lastServiceDate ? 0 : 1) - (b.lastServiceDate ? 0 : 1) || last(a).localeCompare(last(b)) || byName(a, b)
      : byName(a, b));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clients, query, filter, sort]);
  const selected = clients.find((c) => c.id === open);
  const totalSpent = rows.reduce((sum, c) => sum + c.receivedCents, 0), totalServices = rows.reduce((sum, c) => sum + c.completedCount, 0);
  const ranked = sort === "gasto" || sort === "servicos";
  const copyList = async () => {
    const lines = rows.filter((c) => c.phone).map((c) => `${c.name} — ${c.phone}`);
    if (!lines.length) { toast.error("Nenhum cliente desta lista tem telefone."); return; }
    try { await navigator.clipboard.writeText(lines.join("\n")); toast.success(`${lines.length} contatos copiados.`); } catch { toast.error("Não foi possível copiar."); }
  };
  const downloadCsv = () => {
    const esc = (v: string) => `"${v.replaceAll('"', '""')}"`;
    const head = ["Cliente", "Telefone", "Serviços concluídos", "Total gasto (R$)", "Ticket médio (R$)", "Último serviço"];
    const body = rows.map((c) => [c.name, c.phone, String(c.completedCount), (c.receivedCents / 100).toFixed(2).replace(".", ","), c.completedCount ? (c.receivedCents / c.completedCount / 100).toFixed(2).replace(".", ",") : "", c.lastServiceDate ? dateBR(c.lastServiceDate) : ""]);
    const csv = "\ufeff" + [head, ...body].map((r) => r.map(esc).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `clientes-ms-${sortLabels[sort].toLowerCase().replace(/[^a-z0-9]+/gi, "-")}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  return <div className="space-y-5">
    <PageHeader eyebrow="Relacionamento" title="Clientes e veículos" description="Cadastro único: escolha o cliente e o veículo em qualquer orçamento, vistoria ou atendimento." actions={<Button className="min-h-11 bg-primary text-white hover:bg-[#b8000d]" onClick={() => setCreating(true)}><Plus />Novo cliente</Button>} />
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <div className="relative flex-1 lg:max-w-md"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" /><Input value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 bg-white pl-9" placeholder="Nome, telefone, placa ou modelo" aria-label="Buscar cliente" /></div>
      <Segmented label="Filtro" value={filter} onChange={setFilter} options={[{ value: "todos", label: `Todos ${clients.length}` }, { value: "recorrentes", label: "Recorrentes" }, { value: "sumidos", label: "Sumidos" }]} />
      <label className="flex items-center gap-2 text-sm"><span className="shrink-0 text-neutral-500">Ordenar</span>
        <select aria-label="Ordenar clientes" className="h-11 min-w-0 flex-1 rounded-md border border-input bg-white px-3 text-sm lg:w-56 lg:flex-none" value={sort} onChange={(e) => setSort(e.target.value as ClientSort)}>
          {(Object.keys(sortLabels) as ClientSort[]).map((k) => <option key={k} value={k}>{sortLabels[k]}</option>)}</select></label>
    </div>
    {filter === "sumidos" && <p className="text-sm text-neutral-500">Clientes que já fizeram serviço e não voltam há 60 dias ou mais — bons para uma campanha de retorno.</p>}
    {rows.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-neutral-100 px-4 py-3 text-sm">
      <p><strong>{rows.length}</strong> {rows.length === 1 ? "cliente" : "clientes"} · <strong>{totalServices}</strong> serviços · <strong>{brl(totalSpent)}</strong> recebidos</p>
      <div className="flex gap-2"><Button size="sm" variant="outline" onClick={copyList}><Copy />Copiar contatos</Button><Button size="sm" variant="outline" onClick={downloadCsv}><Download />Planilha</Button></div>
    </div>}
    {rows.length === 0 ? <Empty title={clients.length ? "Nenhum cliente encontrado" : "Nenhum cliente cadastrado"} action={!clients.length && <Button onClick={() => setCreating(true)}><Plus />Cadastrar</Button>} /> :
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{rows.map((c, index) => {
        const days = daysSince(c.lastServiceDate);
        return <button key={c.id} type="button" onClick={() => setOpen(c.id)} className="rounded-2xl border border-neutral-200 bg-white p-4 text-left transition hover:border-neutral-300 hover:shadow-sm">
          <div className="flex items-start gap-3">
            {ranked && (sort === "gasto" ? c.receivedCents > 0 : c.completedCount > 0) ? <span className={`grid size-10 shrink-0 place-items-center rounded-full text-sm font-black ${index === 0 ? "bg-amber-400 text-amber-950" : index === 1 ? "bg-neutral-300 text-neutral-800" : index === 2 ? "bg-orange-300 text-orange-950" : "bg-neutral-100 text-neutral-600"}`}>{index + 1}º</span>
              : <span className="grid size-10 shrink-0 place-items-center rounded-full bg-neutral-100 text-neutral-500"><UserRound className="size-5" /></span>}
            <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="truncate font-semibold">{c.name}</p>{c.completedCount >= 2 && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Recorrente" />}</div><p className="truncate text-sm text-neutral-500">{c.phone || "Sem telefone"}</p></div>
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-neutral-50 p-2.5 text-center">
            <div><dt className="text-[11px] text-neutral-500">Gastou</dt><dd className={`text-sm font-bold tabular-nums ${sort === "gasto" ? "text-red-700" : ""}`}>{brl(c.receivedCents)}</dd></div>
            <div><dt className="text-[11px] text-neutral-500">Serviços</dt><dd className={`text-sm font-bold tabular-nums ${sort === "servicos" ? "text-red-700" : ""}`}>{c.completedCount}</dd></div>
            <div><dt className="text-[11px] text-neutral-500">Último</dt><dd className={`text-sm font-bold ${sort === "sumidos" && days !== null && days >= 60 ? "text-amber-700" : ""}`}>{days === null ? "—" : agoLabel(days)}</dd></div>
          </dl>
          {c.completedCount > 0 && <p className="mt-2 text-xs text-neutral-500">Ticket médio {brl(Math.round(c.receivedCents / c.completedCount))}</p>}
          {c.vehicles.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{c.vehicles.slice(0, 3).map((v) => <span key={v.id} className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 px-2 py-1 text-xs"><Car className="size-3" />{v.model}{v.plate ? ` · ${plateLabel(v.plate)}` : ""}</span>)}{c.vehicles.length > 3 && <span className="text-xs text-neutral-500">+{c.vehicles.length - 3}</span>}</div>}
        </button>;
      })}</div>}
    <Modal open={creating} onOpenChange={setCreating} title="Novo cliente" description="Depois de salvar, cadastre os veículos dele.">
      <ClientForm onSaved={async (id) => { await reloadClients(); bump(); setCreating(false); setOpen(id); toast.success("Cliente cadastrado."); }} />
    </Modal>
    <Modal open={open !== null} onOpenChange={(o) => { if (!o) { setOpen(null); if (params.open) navigate("clients"); } }} title={selected?.name ?? "Cliente"} wide>{open !== null && <ClientDetailView id={open} onDeleted={() => { setOpen(null); if (params.open) navigate("clients"); }} />}</Modal>
  </div>;
}
