"use client";
import { useMemo, useState } from "react";
import { Car, FileText, MessageCircle, Pencil, Plus, ScanSearch, Search, Star, UserRound } from "lucide-react";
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

export function ClientsView() {
  const { clients, params, navigate, reloadClients, bump } = useGestao();
  const [query, setQuery] = useState(""), [filter, setFilter] = useState<"todos" | "recorrentes">("todos");
  const [open, setOpen] = useState<number | null>(params.open ? Number(params.open) : null), [creating, setCreating] = useState(false);
  useOnChange(params, (p) => { if (p.open) setOpen(Number(p.open)); });
  const rows = useMemo(() => {
    const q = query.toLowerCase(), digits = query.replace(/\D/g, ""), plate = query.toUpperCase().replace(/[^A-Z0-9]/g, "");
    return clients.filter((c) => (filter === "todos" || c.completedCount >= 2) && (!q || c.name.toLowerCase().includes(q) || (digits.length >= 3 && c.phone.replace(/\D/g, "").includes(digits)) || (plate.length >= 3 && c.vehicles.some((v) => v.plate.includes(plate) || v.model.toUpperCase().includes(plate)))));
  }, [clients, query, filter]);
  const selected = clients.find((c) => c.id === open);
  return <div className="space-y-5">
    <PageHeader eyebrow="Relacionamento" title="Clientes e veículos" description="Cadastro único: escolha o cliente e o veículo em qualquer orçamento, vistoria ou atendimento." actions={<Button className="min-h-11 bg-primary text-white hover:bg-[#b8000d]" onClick={() => setCreating(true)}><Plus />Novo cliente</Button>} />
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center"><div className="relative flex-1 sm:max-w-md"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" /><Input value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 bg-white pl-9" placeholder="Nome, telefone, placa ou modelo" aria-label="Buscar cliente" /></div><Segmented label="Filtro" value={filter} onChange={setFilter} options={[{ value: "todos", label: `Todos ${clients.length}` }, { value: "recorrentes", label: "Recorrentes" }]} /></div>
    {rows.length === 0 ? <Empty title={clients.length ? "Nenhum cliente encontrado" : "Nenhum cliente cadastrado"} action={!clients.length && <Button onClick={() => setCreating(true)}><Plus />Cadastrar</Button>} /> :
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{rows.map((c) => <button key={c.id} type="button" onClick={() => setOpen(c.id)} className="rounded-2xl border border-neutral-200 bg-white p-4 text-left transition hover:border-neutral-300 hover:shadow-sm">
        <div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-full bg-neutral-100 text-neutral-500"><UserRound className="size-5" /></span><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="truncate font-semibold">{c.name}</p>{c.completedCount >= 2 && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Recorrente" />}</div><p className="truncate text-sm text-neutral-500">{c.phone || "Sem telefone"}</p></div></div>
        {c.vehicles.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{c.vehicles.slice(0, 3).map((v) => <span key={v.id} className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 px-2 py-1 text-xs"><Car className="size-3" />{v.model}{v.plate ? ` · ${plateLabel(v.plate)}` : ""}</span>)}{c.vehicles.length > 3 && <span className="text-xs text-neutral-500">+{c.vehicles.length - 3}</span>}</div>}
        <p className="mt-3 text-xs text-neutral-500">{c.completedCount} serviço(s){c.lastServiceDate ? ` · último em ${dateBR(c.lastServiceDate)}` : ""}{c.receivedCents ? ` · ${brl(c.receivedCents)} pagos` : ""}</p>
      </button>)}</div>}
    <Modal open={creating} onOpenChange={setCreating} title="Novo cliente" description="Depois de salvar, cadastre os veículos dele.">
      <ClientForm onSaved={async (id) => { await reloadClients(); bump(); setCreating(false); setOpen(id); toast.success("Cliente cadastrado."); }} />
    </Modal>
    <Modal open={open !== null} onOpenChange={(o) => { if (!o) { setOpen(null); if (params.open) navigate("clients"); } }} title={selected?.name ?? "Cliente"} wide>{open !== null && <ClientDetailView id={open} onDeleted={() => { setOpen(null); if (params.open) navigate("clients"); }} />}</Modal>
  </div>;
}
