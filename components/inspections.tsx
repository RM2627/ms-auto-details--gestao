"use client";
/* eslint-disable @next/next/no-img-element -- fotos privadas são exibidas por endereço temporário (blob:) */
import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Car, FileText, ImagePlus, LoaderCircle, Plus, ScanSearch, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelectOption } from "@/components/ui/native-select";
import { AreaField, ChoiceField, Empty, ErrorBox, Form, Loading, Modal, PageHeader, Pill, TextField, useLoad, useOnChange } from "@/components/kit";
import { ClientPicker, VehiclePicker } from "@/components/pickers";
import { useGestao } from "@/components/gestao-context";
import { VehicleDiagram, damageKinds, damageLabel, otherRegions, regionLabel } from "@/components/vehicle-diagram";
import { apiFetch } from "@/lib/api-client";
import { ConfirmAction } from "@/components/operations-shared";
import { addDays, dateBR, dateTimeBR, errorMessage, hhmm, localToday, ops, plateLabel, privatePhotoUrl, read, uploadInspectionPhoto, vehicleName, type AppointmentRow, type InspectionDetail, type InspectionRow, type PhotoRef } from "@/lib/gestao";
import { sitePath } from "@/lib/site-path";

const fuelLevels = ["Reserva", "1/4", "1/2", "3/4", "Cheio"];

export function PrivateImage({ id, alt, className = "" }: { id: string; alt: string; className?: string }) {
  const [src, setSrc] = useState(""), [failed, setFailed] = useState(false);
  useEffect(() => { let active = true; privatePhotoUrl(id).then((url) => { if (active) setSrc(url); }).catch(() => { if (active) setFailed(true); }); return () => { active = false; }; }, [id]);
  if (failed) return <div className={`grid place-items-center bg-neutral-100 text-xs text-neutral-500 ${className}`}>Foto indisponível</div>;
  return src ? <img src={src} alt={alt} loading="lazy" className={`object-cover ${className}`} /> : <div className={`animate-pulse bg-neutral-100 ${className}`} />;
}

function PhotoInput({ inspectionId, region, onUploaded, label = "Fotografar" }: { inspectionId: number; region: string; onUploaded: () => void; label?: string }) {
  const camera = useRef<HTMLInputElement>(null), gallery = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(0);
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files); setPending(list.length);
    let ok = 0;
    for (const file of list) { try { await uploadInspectionPhoto(inspectionId, file, region, ""); ok++; } catch (e) { toast.error(errorMessage(e)); } finally { setPending((n) => n - 1); } }
    if (ok) { toast.success(`${ok} foto(s) salva(s).`); onUploaded(); }
    if (camera.current) camera.current.value = ""; if (gallery.current) gallery.current.value = "";
  }
  return <div className="flex flex-wrap gap-2">
    <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void upload(e.target.files)} />
    <input ref={gallery} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => void upload(e.target.files)} />
    <Button type="button" disabled={pending > 0} onClick={() => camera.current?.click()} className="min-h-11 flex-1 bg-neutral-950 text-white hover:bg-neutral-800">{pending ? <LoaderCircle className="animate-spin" /> : <Camera />}{pending ? `Enviando ${pending}...` : label}</Button>
    <Button type="button" variant="outline" disabled={pending > 0} onClick={() => gallery.current?.click()} className="min-h-11"><ImagePlus />Galeria</Button>
  </div>;
}

function RegionPanel({ detail, region, onChanged, onClose }: { detail: InspectionDetail; region: string; onChanged: () => void; onClose: () => void }) {
  const [kind, setKind] = useState("risco"), [notes, setNotes] = useState(""), [busy, setBusy] = useState(false);
  const marks = detail.marks.filter((m) => m.region === region), photos = detail.photos.filter((p) => p.region === region);
  return <div id="painel-regiao" className="scroll-mt-4 space-y-4 rounded-2xl border-2 border-red-600 bg-white p-4">
    <div className="flex items-center justify-between gap-2"><p className="font-semibold">{regionLabel(region)}</p><Button variant="ghost" size="icon" aria-label="Fechar região" onClick={onClose}><X /></Button></div>
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tipo de avaria">{damageKinds.map((k) => <button key={k.code} type="button" role="radio" aria-checked={kind === k.code} onClick={() => setKind(k.code)} className={`min-h-9 rounded-full border px-3 text-sm ${kind === k.code ? "border-red-700 bg-red-700 text-white" : "bg-white"}`}>{k.label}</button>)}</div>
    <Input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Detalhe (tamanho, posição...)" aria-label="Detalhe da avaria" />
    <Button disabled={busy} className="min-h-11 w-full bg-primary text-white hover:bg-[#b8000d]" onClick={async () => { setBusy(true); try { await ops("inspection_mark_add", { data: { id: crypto.randomUUID(), inspectionId: detail.inspection.id, region, kind, notes } }); setNotes(""); onChanged(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); } }}><Plus />Marcar {damageLabel(kind).toLowerCase()}</Button>
    {marks.length > 0 && <ul className="space-y-1.5">{marks.map((m) => <li key={m.id} className="flex items-center justify-between gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm"><span><strong>{damageLabel(m.kind)}</strong>{m.notes ? ` — ${m.notes}` : ""}</span><Button variant="ghost" size="icon-sm" aria-label="Remover marcação" onClick={async () => { if (!window.confirm("Remover esta marcação?")) return; await ops("inspection_mark_delete", { id: m.id }); onChanged(); }}><Trash2 className="size-4" /></Button></li>)}</ul>}
    <PhotoInput inspectionId={detail.inspection.id} region={region} onUploaded={onChanged} label="Foto desta região" />
    {photos.length > 0 && <div className="grid grid-cols-3 gap-2">{photos.map((p) => <PrivateImage key={p.id} id={p.id} alt={regionLabel(region)} className="aspect-square w-full rounded-lg" />)}</div>}
  </div>;
}

export function InspectionEditor({ id, onDeleted }: { id: number; onDeleted?: () => void }) {
  const { revision, bump, navigate } = useGestao();
  const { data, error, reload } = useLoad(() => read<InspectionDetail>("inspection", { id }), [id, revision]);
  const [region, setRegion] = useState<string | null>(null), [editing, setEditing] = useState(false), [viewing, setViewing] = useState<PhotoRef | null>(null);
  const counts = useMemo(() => (data?.marks ?? []).reduce<Record<string, number>>((acc, m) => ({ ...acc, [m.region]: (acc[m.region] || 0) + 1 }), {}), [data]);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const n = data.inspection, refresh = () => { void reload(); bump(); };
  const byRegion = data.photos.reduce<Record<string, PhotoRef[]>>((acc, p) => { const key = p.region || "geral"; (acc[key] ||= []).push(p); return acc; }, {});
  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-neutral-50 p-3 text-sm">
      <div><p className="font-semibold">{data.client.name} · {vehicleName(data.vehicle)}{data.vehicle.plate ? ` · ${plateLabel(data.vehicle.plate)}` : ""}</p><p className="text-neutral-600">{dateTimeBR(n.inspectedAt)}{n.odometerKm != null ? ` · ${n.odometerKm.toLocaleString("pt-BR")} km` : ""}{n.fuelLevel ? ` · combustível ${n.fuelLevel}` : ""}</p>{data.appointment && <button className="text-red-700 hover:underline" onClick={() => navigate("workorders", { open: data.appointment!.id })}>Atendimento de {dateBR(data.appointment.date)} às {hhmm(data.appointment.time)}</button>}</div>
      <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setEditing((v) => !v)}>{editing ? "Fechar dados" : "Editar dados"}</Button><Button asChild size="sm" variant="outline"><a href={sitePath(`/documento/?tipo=vistoria&id=${n.id}`)} target="_blank" rel="noopener"><FileText />Relatório PDF</a></Button><ConfirmAction label="Excluir vistoria" description={`A vistoria, as ${data.marks.length} marcação(ões) e as ${data.photos.length} foto(s) serão apagadas definitivamente. A OS ligada continua existindo, só sem a vistoria. Não dá para desfazer.`} onConfirm={async () => { for (const p of data.photos) { const r = await apiFetch("/api/photos", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: p.id }) }); if (!r.ok) throw new Error((await r.json()).error || "Não foi possível apagar uma foto."); } await ops("inspection_delete", { id: n.id }); toast.success("Vistoria excluída."); bump(); onDeleted?.(); }} /></div>
    </div>
    {editing && <InspectionFields initial={data} onSaved={() => { setEditing(false); refresh(); }} />}
    <div className="grid gap-5 md:grid-cols-[300px_1fr]">
      <div className="mx-auto w-full max-w-[300px]"><VehicleDiagram counts={counts} selected={region ?? undefined} onSelect={(c) => { setRegion(c === region ? null : c); if (c !== region) setTimeout(() => document.getElementById("painel-regiao")?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50); }} /></div>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">{otherRegions.map((r) => <button key={r.code} type="button" onClick={() => setRegion(r.code === region ? null : r.code)} className={`rounded-full border px-3 py-1.5 text-sm ${region === r.code ? "border-red-700 bg-red-700 text-white" : counts[r.code] ? "border-red-300 bg-red-50 text-red-800" : "bg-white"}`}>{r.label}{counts[r.code] ? ` · ${counts[r.code]}` : ""}</button>)}</div>
        {region ? <RegionPanel detail={data} region={region} onChanged={refresh} onClose={() => setRegion(null)} /> : <div className="rounded-2xl border border-dashed p-4 text-sm text-neutral-500">Selecione uma região no desenho ou nos botões acima para marcar riscos, amassados, manchas e fotografar o detalhe.</div>}
        <div className="space-y-2"><p className="font-semibold">Fotos gerais do veículo</p><PhotoInput inspectionId={n.id} region="geral" onUploaded={refresh} label="Fotografar estado geral" /></div>
        <div><p className="mb-2 font-semibold">Avarias registradas ({data.marks.length})</p>{data.marks.length === 0 ? <p className="text-sm text-neutral-500">Nenhuma avaria marcada.</p> : <ul className="space-y-1 text-sm">{data.marks.map((m) => <li key={m.id}><button type="button" className="text-left hover:underline" onClick={() => setRegion(m.region)}><strong>{regionLabel(m.region)}</strong>: {damageLabel(m.kind)}{m.notes ? ` — ${m.notes}` : ""}</button></li>)}</ul>}</div>
      </div>
    </div>
    {data.photos.length > 0 && <div className="space-y-3"><p className="font-semibold">Fotografias ({data.photos.length})</p>{Object.entries(byRegion).map(([code, list]) => <div key={code}><p className="mb-1.5 text-sm text-neutral-600">{regionLabel(code)}</p><div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{list.map((p) => <button key={p.id} type="button" onClick={() => setViewing(p)} className="overflow-hidden rounded-lg"><PrivateImage id={p.id} alt={regionLabel(code)} className="aspect-square w-full" /></button>)}</div></div>)}</div>}
    <Modal open={Boolean(viewing)} onOpenChange={(o) => !o && setViewing(null)} title={viewing ? regionLabel(viewing.region || "geral") : ""}>{viewing && <div className="space-y-3"><PrivateImage id={viewing.id} alt="Foto da vistoria" className="w-full rounded-xl" /><p className="text-sm text-neutral-500">{dateTimeBR(viewing.createdAt)}</p><Button variant="outline" className="w-full text-red-700" onClick={async () => { if (!window.confirm("Excluir esta foto definitivamente? Ela também sai do relatório de vistoria.")) return; const r = await apiFetch("/api/photos", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: viewing.id }) }); if (!r.ok) { toast.error((await r.json()).error); return; } setViewing(null); refresh(); }}><Trash2 />Excluir foto</Button></div>}</Modal>
  </div>;
}

function InspectionFields({ initial, preset, onSaved }: { initial?: InspectionDetail; preset?: { clientId?: number; vehicleId?: number; appointmentId?: number }; onSaved: (id: number) => void }) {
  const { clients } = useGestao();
  const [clientId, setClientId] = useState<number | null>(initial?.client.id ?? preset?.clientId ?? null);
  const [vehicleId, setVehicleId] = useState<number | null>(initial?.vehicle.id ?? preset?.vehicleId ?? null);
  const [appointmentId, setAppointmentId] = useState<string>(String(initial?.inspection.appointmentId ?? preset?.appointmentId ?? ""));
  const [km, setKm] = useState(initial?.inspection.odometerKm != null ? String(initial.inspection.odometerKm) : ""), [fuel, setFuel] = useState(initial?.inspection.fuelLevel ?? "");
  const [notes, setNotes] = useState(initial?.inspection.generalNotes ?? ""), [belongings, setBelongings] = useState(initial?.inspection.belongings ?? "");
  const client = clients.find((c) => c.id === clientId) ?? null;
  const { data: appts } = useLoad(() => clientId ? read<AppointmentRow[]>("calendar", { start: addDays(localToday(), -14), end: addDays(localToday(), 30) }).then((rows) => rows.filter((r) => r.clientId === clientId && r.status !== "cancelado")) : Promise.resolve([] as AppointmentRow[]), [clientId]);
  return <Form submitLabel={initial ? "Salvar dados" : "Iniciar vistoria"} onSubmit={async () => {
    if (!clientId || !vehicleId) throw new Error("Selecione o cliente e o veículo.");
    const { id } = await ops<{ id: number }>("inspection_save", { id: initial?.inspection.id, data: { clientId, vehicleId, appointmentId, odometerKm: km, fuelLevel: fuel, generalNotes: notes, belongings } });
    onSaved(id);
  }}>
    {!initial && <><ClientPicker value={clientId} onChange={(c) => { setClientId(c?.id ?? null); setVehicleId(c?.vehicles.length === 1 ? c.vehicles[0].id : null); setAppointmentId(""); }} />{client && <VehiclePicker client={client} value={vehicleId} onChange={setVehicleId} optional={false} />}</>}
    {client && (appts?.length ?? 0) > 0 && <ChoiceField label="Atendimento relacionado (opcional)" value={appointmentId} onChange={(e) => setAppointmentId(e.target.value)} hint="Ligando ao atendimento, a vistoria aparece na OS."><NativeSelectOption value="">Nenhum</NativeSelectOption>{appts!.map((a) => <NativeSelectOption key={a.id} value={a.id}>{dateBR(a.date)} {hhmm(a.time)} · {a.service.slice(0, 60)}</NativeSelectOption>)}</ChoiceField>}
    <div className="grid grid-cols-2 gap-3"><TextField label="Quilometragem" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} placeholder="Ex.: 45120" /><div className="space-y-1.5"><p className="text-sm font-medium">Combustível</p><div className="flex flex-wrap gap-1">{fuelLevels.map((f) => <button key={f} type="button" aria-pressed={fuel === f} onClick={() => setFuel(fuel === f ? "" : f)} className={`min-h-9 rounded-lg border px-2 text-xs font-medium ${fuel === f ? "border-neutral-950 bg-neutral-950 text-white" : "bg-white"}`}>{f}</button>)}</div></div></div>
    <AreaField label="Observações gerais" rows={2} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Estado geral, sujeira, odores, itens com defeito..." />
    <AreaField label="Pertences deixados no veículo" rows={2} maxLength={2000} value={belongings} onChange={(e) => setBelongings(e.target.value)} placeholder="Ex.: cadeirinha, guarda-chuva, documentos" />
  </Form>;
}

export function InspectionsView() {
  const { revision, params, navigate } = useGestao();
  const { data, error, loading, reload } = useLoad(() => read<InspectionRow[]>("inspections"), [revision]);
  const [query, setQuery] = useState(""), [creating, setCreating] = useState(Boolean(params.new)), [open, setOpen] = useState<number | null>(params.open ? Number(params.open) : null);
  useOnChange(params, (p) => { if (p.new) setCreating(true); if (p.open) setOpen(Number(p.open)); });
  const rows = (data ?? []).filter((r) => !query || `${r.client} ${r.vehicleLabel} ${r.vehiclePlate}`.toLowerCase().includes(query.toLowerCase()));
  const preset = params.new ? { clientId: params.client ? Number(params.client) : undefined, vehicleId: params.vehicle ? Number(params.vehicle) : undefined, appointmentId: params.appointment ? Number(params.appointment) : undefined } : undefined;
  return <div className="space-y-5">
    <PageHeader eyebrow="Operação" title="Vistorias" description="Registre o estado do veículo na chegada: avarias marcadas no desenho, fotos por região e quilometragem." actions={<Button className="min-h-11 bg-primary text-white hover:bg-[#b8000d]" onClick={() => setCreating(true)}><ScanSearch />Nova vistoria</Button>} />
    <div className="relative max-w-md"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" /><Input value={query} onChange={(e) => setQuery(e.target.value)} className="bg-white pl-9" placeholder="Cliente, modelo ou placa" aria-label="Buscar vistoria" /></div>
    {error && <ErrorBox error={error} onRetry={reload} />}
    {loading && !data ? <Loading /> : rows.length === 0 ? <Empty title="Nenhuma vistoria registrada" action={<Button onClick={() => setCreating(true)}><Camera />Fazer a primeira</Button>}>Pelo celular, as fotos são tiradas direto pela câmera.</Empty> :
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{rows.map((r) => <button key={r.id} type="button" onClick={() => setOpen(r.id)} className="rounded-2xl border border-neutral-200 bg-white p-4 text-left hover:border-neutral-300 hover:shadow-sm">
        <p className="text-xs text-neutral-500">{dateTimeBR(r.inspectedAt)}</p><p className="mt-0.5 font-semibold">{r.client}</p>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-neutral-600"><Car className="size-3.5" />{r.vehicleLabel}{r.vehiclePlate ? ` · ${plateLabel(r.vehiclePlate)}` : ""}</p>
        <div className="mt-2 flex gap-2"><Pill tone={r.marks ? "red" : "green"}>{r.marks} avaria(s)</Pill><Pill>{r.photos} foto(s)</Pill>{r.appointmentId && <Pill tone="blue">Ligada a atendimento</Pill>}</div>
      </button>)}</div>}
    <Modal open={creating} onOpenChange={(o) => { setCreating(o); if (!o && params.new) navigate("inspections"); }} title="Nova vistoria de entrada" description="Primeiro os dados do veículo; em seguida, marcações e fotos." wide>
      <InspectionFields preset={preset} onSaved={(id) => { setCreating(false); setOpen(id); toast.success("Vistoria iniciada. Agora marque as avarias e fotografe."); }} />
    </Modal>
    <Modal open={open !== null} onOpenChange={(o) => { if (!o) { setOpen(null); if (params.open || params.new) navigate("inspections"); } }} title="Vistoria do veículo" wide>{open && <InspectionEditor id={open} onDeleted={() => { setOpen(null); if (params.open || params.new) navigate("inspections"); }} />}</Modal>
  </div>;
}
