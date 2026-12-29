"use client";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { AlertTriangle, Car, Check, ChevronDown, Plus, Search, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Form, TextField, AreaField } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { ops, plateLabel, vehicleName, type ClientRow, type Vehicle } from "@/lib/gestao";
import { loyaltyCall } from "@/lib/loyalty";
import { sizeLabels } from "@/lib/sales-rules";
import { cleanPlate, isPlate, parseVehicleText, suggestModels } from "@/lib/vehicle-rules";

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function ClientFields({ value, onChange, part = "all" }: { value: Record<string, string>; onChange: (next: Record<string, string>) => void; part?: "all" | "main" | "extra" }) {
  const set = (key: string) => (e: { target: { value: string } }) => onChange({ ...value, [key]: e.target.value });
  const main = <>
    <div className="sm:col-span-2"><TextField label="Nome do cliente" required maxLength={200} value={value.name ?? ""} onChange={set("name")} autoComplete="off" /></div>
    <div className={part === "main" ? "sm:col-span-2" : ""}><TextField label="Telefone / WhatsApp" type="tel" inputMode="tel" maxLength={40} value={value.phone ?? ""} onChange={set("phone")} placeholder="(87) 9 9999-9999" /></div>
  </>;
  const extra = <>
    <TextField label="E-mail (opcional)" type="email" maxLength={200} value={value.email ?? ""} onChange={set("email")} />
    <div className="sm:col-span-2"><TextField label="Endereço (opcional)" maxLength={500} value={value.address ?? ""} onChange={set("address")} hint="Usado como local sugerido quando o atendimento for na casa do cliente." /></div>
    <TextField label="CPF/CNPJ (opcional)" maxLength={30} value={value.document ?? ""} onChange={set("document")} hint="Só se precisar constar em documentos." />
    <div className="sm:col-span-2"><AreaField label="Observações internas (opcional)" maxLength={2000} rows={2} value={value.notes ?? ""} onChange={set("notes")} /></div>
  </>;
  return <div className="grid gap-4 sm:grid-cols-2">{part !== "extra" && main}{part !== "main" && extra}</div>;
}

/** Caixa "Mais detalhes" fechada por padrão, para o cadastro rápido não ficar cheio. */
function MoreDetails({ children, label = "Mais detalhes (opcional)" }: { children: ReactNode; label?: string }) {
  return <details className="group rounded-xl border border-neutral-200 bg-white">
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium text-neutral-700 [&::-webkit-details-marker]:hidden">{label}<ChevronDown className="size-4 text-neutral-400 transition group-open:rotate-180" /></summary>
    <div className="space-y-4 border-t border-neutral-100 p-3">{children}</div>
  </details>;
}

type VehicleValue = { brand: string; model: string; version: string; year: string; plate: string; color: string; notes: string };
const emptyVehicle = (): VehicleValue => ({ brand: "", model: "", version: "", year: "", plate: "", color: "", notes: "" });

/** Campo único do carro ("Onix prata 2020") + placa. A placa é a chave: se já existe, mostra de quem é. */
function QuickVehicleFields({ text, onText, v, onChange, ownerId, onUseOwner, required = false }: {
  text: string; onText: (text: string) => void; v: VehicleValue; onChange: (v: VehicleValue) => void;
  ownerId?: number; onUseOwner?: (clientId: number, vehicleId: number) => void; required?: boolean;
}) {
  const { clients } = useGestao();
  const parsed = parseVehicleText(text);
  const suggestions = suggestModels(text);
  function typeCar(next: string) {
    onText(next);
    const p = parseVehicleText(next);
    onChange({ ...v, brand: p.brand, model: p.model, version: p.version, year: p.year, color: p.color, plate: p.plate && !v.plate ? p.plate : v.plate });
  }
  const box = useRef<HTMLDivElement>(null);
  // Tocou na sugestão: troca pelo nome certo e deixa o cursor no fim para continuar ("prata 2021").
  function pick(name: string) {
    const next = [name, parsed.color, parsed.year].filter(Boolean).join(" ") + " ";
    typeCar(next);
    requestAnimationFrame(() => { const input = box.current?.querySelector("input"); input?.focus(); input?.setSelectionRange(next.length, next.length); });
  }
  const plate = cleanPlate(v.plate);
  const owner = plate.length === 7 ? clients.flatMap((c) => c.vehicles.map((vh) => ({ c, vh }))).find((x) => x.vh.plate === plate) : undefined;
  const preview = [v.brand, v.model, v.version].filter(Boolean).join(" ");
  return <div className="space-y-3">
    <div ref={box} className="space-y-1.5">
      <TextField label={required ? "Carro" : "Carro (opcional)"} required={required} maxLength={120} value={text} onChange={(e) => typeCar(e.target.value)} placeholder="Ex.: Onix prata, Hilux 2020, HB20" autoComplete="off" />
      {suggestions.length > 0 && <div className="flex flex-wrap gap-1.5">{suggestions.map((m) => <button key={m.brand + m.name} type="button" onClick={() => pick(m.name)} className="rounded-full border border-neutral-200 bg-white px-3 py-1 text-sm text-neutral-700 hover:border-neutral-300"><span className="font-medium">{m.name}</span> <span className="text-neutral-400">{m.brand}</span></button>)}</div>}
      {preview && (parsed.size || v.brand) && <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-neutral-500"><Car className="size-3.5" /><span className="font-medium text-neutral-700">{preview}</span>{[v.color, v.year].filter(Boolean).map((x) => <span key={x}>· {x}</span>)}{parsed.size && <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">{sizeLabels[parsed.size]}</span>}</p>}
    </div>
    <TextField label="Placa (opcional)" maxLength={8} value={v.plate} onChange={(e) => onChange({ ...v, plate: e.target.value.toUpperCase() })} placeholder="ABC1D23" autoCapitalize="characters" autoComplete="off"
      hint={plate.length >= 7 && !isPlate(plate) ? "Formato: ABC1234 ou ABC1D23." : "Com a placa, você acha o cliente depois só digitando ela."} />
    {owner && owner.c.id !== ownerId && <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      <AlertTriangle className="size-4 shrink-0" /><span className="min-w-0 flex-1">Essa placa já é do <b>{vehicleName(owner.vh) || owner.vh.model}</b> de <b>{owner.c.name}</b>.</span>
      {onUseOwner && <Button type="button" size="sm" variant="outline" className="bg-white" onClick={() => onUseOwner(owner.c.id, owner.vh.id)}>Usar {owner.c.name.split(" ")[0]}</Button>}
    </div>}
  </div>;
}

function plateTaken(clients: ClientRow[], plate: string, exceptVehicle?: number) {
  const p = cleanPlate(plate);
  return p ? clients.flatMap((c) => c.vehicles.map((v) => ({ c, v }))).find((x) => x.v.plate === p && x.v.id !== exceptVehicle) : undefined;
}

/** Carro já entendido de um texto ("Compass prata 2021") + placa, para abrir o cadastro preenchido. */
function vehicleFromText(text: string, plate: string): VehicleValue {
  const p = parseVehicleText(text);
  return { ...emptyVehicle(), brand: p.brand, model: p.model, version: p.version, year: p.year, color: p.color, plate: cleanPlate(plate) || p.plate };
}

export function ClientForm({ client, onSaved, submitLabel = "Salvar cliente", presetPlate = "", presetCar = "", onUseOwner }: { client?: Partial<ClientRow>; onSaved: (id: number, vehicleId?: number) => Promise<void> | void; submitLabel?: string; presetPlate?: string; presetCar?: string; onUseOwner?: (clientId: number, vehicleId: number) => void }) {
  const { clients } = useGestao();
  const editing = Boolean(client?.id);
  const [value, setValue] = useState<Record<string, string>>({ name: client?.name ?? "", phone: client?.phone ?? "", email: client?.email ?? "", address: client?.address ?? "", document: client?.document ?? "", notes: client?.notes ?? "" });
  // Só no cadastro novo; depois, a indicação fica na aba "Clube e indicação" do cliente.
  const [referredBy, setReferredBy] = useState("");
  const [carText, setCarText] = useState(presetCar), [car, setCar] = useState<VehicleValue>(() => presetCar ? vehicleFromText(presetCar, presetPlate) : { ...emptyVehicle(), plate: presetPlate });
  const referral = !editing && clients.length > 0 && <label className="block space-y-1"><span className="block text-sm font-medium">Indicado por (opcional)</span>
    <select className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm" value={referredBy} onChange={(e) => setReferredBy(e.target.value)}>
      <option value="">Ninguém</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
    <span className="block text-xs text-neutral-500">Quem indicou e o novo cliente ganham desconto de indicação.</span></label>;
  if (editing) return <Form submitLabel={submitLabel} onSubmit={async () => { const { id } = await ops<{ id: number }>("client_save", { id: client?.id, data: value }); await onSaved(id); }}><ClientFields value={value} onChange={setValue} /></Form>;
  return <Form submitLabel={submitLabel} onSubmit={async () => {
    const hasCar = Boolean(car.model.trim());
    if (!hasCar && cleanPlate(car.plate)) throw new Error("Escreva o carro da placa (ex.: Onix prata).");
    if (hasCar && cleanPlate(car.plate) && !isPlate(car.plate)) throw new Error("Placa inválida. Use o formato ABC1234 ou ABC1D23.");
    const taken = plateTaken(clients, car.plate);
    if (taken) throw new Error(`A placa ${plateLabel(taken.v.plate)} já é de ${taken.c.name}. Use o cadastro dele.`);
    const { id } = await ops<{ id: number }>("client_save", { data: value });
    if (referredBy) await loyaltyCall("client_referral", { clientId: id, referredBy });
    let vehicleId: number | undefined;
    if (hasCar) {
      try { vehicleId = (await ops<{ id: number }>("vehicle_save", { data: { clientId: id, ...car } })).id; }
      catch (e) { toast.error(`Cliente cadastrado, mas o carro não: ${e instanceof Error ? e.message : "confira os dados"}`); }
    }
    await onSaved(id, vehicleId);
  }}>
    <ClientFields value={value} onChange={setValue} part="main" />
    <QuickVehicleFields text={carText} onText={setCarText} v={car} onChange={setCar} onUseOwner={onUseOwner} />
    <MoreDetails>
      <ClientFields value={value} onChange={setValue} part="extra" />
      {referral}
      {car.model && <VehicleDetailFields v={car} onChange={setCar} />}
    </MoreDetails>
  </Form>;
}

function VehicleDetailFields({ v, onChange, withPlate = false }: { v: VehicleValue; onChange: (v: VehicleValue) => void; withPlate?: boolean }) {
  const set = (key: keyof VehicleValue) => (e: { target: { value: string } }) => onChange({ ...v, [key]: e.target.value });
  return <div className="space-y-3">
    <div className="grid grid-cols-2 gap-3">
      <TextField label="Marca" maxLength={60} value={v.brand} onChange={set("brand")} placeholder="Ex.: Fiat" />
      <TextField label="Modelo" required maxLength={80} value={v.model} onChange={set("model")} placeholder="Ex.: Argo" />
      <TextField label="Versão" maxLength={80} value={v.version} onChange={set("version")} placeholder="Ex.: Drive 1.3" />
      <TextField label="Ano" inputMode="numeric" maxLength={4} value={v.year} onChange={set("year")} placeholder="2021" />
      {withPlate && <TextField label="Placa" maxLength={8} value={v.plate} onChange={(e) => onChange({ ...v, plate: e.target.value.toUpperCase() })} placeholder="ABC1D23" autoCapitalize="characters" />}
      <TextField label="Cor" maxLength={40} value={v.color} onChange={set("color")} />
    </div>
    <AreaField label="Observações do carro (opcional)" maxLength={1000} rows={2} value={v.notes} onChange={set("notes")} />
  </div>;
}

export function VehicleForm({ clientId, vehicle, onSaved, onCancel, presetCar = "", presetPlate = "" }: { clientId: number; vehicle?: Vehicle; onSaved: (id: number) => Promise<void> | void; onCancel?: () => void; presetCar?: string; presetPlate?: string }) {
  const { clients } = useGestao();
  const [v, setV] = useState<VehicleValue>(() => !vehicle && (presetCar || presetPlate) ? vehicleFromText(presetCar, presetPlate) : { brand: vehicle?.brand ?? "", model: vehicle?.model ?? "", version: vehicle?.version ?? "", year: vehicle?.year ? String(vehicle.year) : "", plate: vehicle?.plate ?? "", color: vehicle?.color ?? "", notes: vehicle?.notes ?? "" });
  const [text, setText] = useState(presetCar);
  return <Form submitLabel={vehicle ? "Salvar veículo" : "Cadastrar veículo"} secondary={onCancel && <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>}
    onSubmit={async () => {
      if (!v.model.trim()) throw new Error("Escreva o carro (ex.: Onix prata).");
      const taken = plateTaken(clients, v.plate, vehicle?.id);
      if (taken) throw new Error(`A placa ${plateLabel(taken.v.plate)} já é de ${taken.c.name}.`);
      const { id } = await ops<{ id: number }>("vehicle_save", { id: vehicle?.id, data: { clientId, ...v } }); await onSaved(id);
    }}>
    {vehicle ? <VehicleDetailFields v={v} onChange={setV} withPlate /> : <>
      <QuickVehicleFields text={text} onText={setText} v={v} onChange={setV} ownerId={clientId} required />
      {v.model && <MoreDetails label="Ajustar marca, modelo, ano e cor"><VehicleDetailFields v={v} onChange={setV} /></MoreDetails>}
    </>}
  </Form>;
}

/** Busca e seleciona um cliente já cadastrado (por nome, telefone ou placa), ou cadastra um novo sem sair do fluxo. */
export function ClientPicker({ value, onChange }: { value: number | null; onChange: (client: ClientRow | null, vehicleId?: number) => void }) {
  const { clients, reloadClients } = useGestao();
  const [query, setQuery] = useState(""), [creating, setCreating] = useState(false);
  const selected = clients.find((c) => c.id === value) ?? null;
  const plateQuery = cleanPlate(query);
  const matches = useMemo(() => {
    const q = normalize(query.trim()), digits = query.replace(/\D/g, "");
    return clients.filter((c) => !q || normalize(c.name).includes(q) || (digits.length >= 3 && c.phone.replace(/\D/g, "").includes(digits)) || (plateQuery.length >= 3 && c.vehicles.some((v) => v.plate.includes(plateQuery)))).slice(0, 8);
  }, [clients, query, plateQuery]);
  const plateOf = (c: ClientRow) => plateQuery.length >= 3 ? c.vehicles.find((v) => v.plate.includes(plateQuery)) : undefined;
  const looksPlate = isPlate(plateQuery) && /\d/.test(query);
  if (selected) return <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-emerald-700"><UserRound className="size-5" /></span>
    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{selected.name}</p><p className="truncate text-sm text-neutral-600">{selected.phone || "Sem telefone"}{selected.completedCount >= 2 ? " · Cliente recorrente" : ""}</p></div>
    <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}><X />Trocar</Button>
  </div>;
  const choose = (c: ClientRow | undefined, vehicleId?: number) => { setCreating(false); setQuery(""); onChange(c ?? null, vehicleId); };
  if (creating) return <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 sm:p-4">
    <div className="mb-3 flex items-center justify-between"><p className="font-semibold">Novo cliente</p><Button type="button" variant="ghost" size="sm" onClick={() => setCreating(false)}>Voltar à busca</Button></div>
    <ClientForm client={{ name: query && !/\d/.test(query) ? query : "" }} presetPlate={looksPlate ? plateQuery : ""} submitLabel="Cadastrar e selecionar"
      onUseOwner={(cid, vid) => choose(clients.find((c) => c.id === cid), vid)}
      onSaved={async (id, vehicleId) => { const rows = await reloadClients(); choose(rows.find((c) => c.id === id), vehicleId); }} />
  </div>;
  return <div className="space-y-2">
    <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" /><Input aria-label="Buscar cliente" value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 bg-white pl-9" placeholder="Nome, telefone ou placa" autoComplete="off" /></div>
    <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border border-neutral-200 bg-white">
      {matches.map((c) => { const hit = plateOf(c); return <li key={c.id}><button type="button" onClick={() => choose(c, hit?.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-neutral-50"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span>
        <span className="block truncate text-xs text-neutral-500">{hit ? <><Car className="mr-1 inline size-3.5" />{vehicleName(hit) || hit.model} · {plateLabel(hit.plate)}</> : [c.phone, c.vehicles.map((v) => v.model + (v.plate ? ` ${plateLabel(v.plate)}` : "")).join(", ")].filter(Boolean).join(" · ") || "Sem telefone"}</span></span>{c.completedCount >= 2 && <span className="text-xs font-medium text-emerald-700">Recorrente</span>}</button></li>; })}
      {matches.length === 0 && <li className="px-3 py-4 text-center text-sm text-neutral-500">{clients.length ? looksPlate ? "Nenhum carro com essa placa." : "Nenhum cliente encontrado." : "Nenhum cliente cadastrado ainda."}</li>}
    </ul>
    <Button type="button" variant="outline" className="w-full border-dashed" onClick={() => setCreating(true)}><Plus />{looksPlate && matches.length === 0 ? `Cadastrar cliente com a placa ${plateLabel(plateQuery)}` : "Cadastrar novo cliente"}</Button>
  </div>;
}

/** Escolhe um dos veículos do cliente; permite cadastrar outro na hora. */
export function VehiclePicker({ client, value, onChange, optional = true }: { client: ClientRow; value: number | null; onChange: (id: number | null) => void; optional?: boolean }) {
  const { reloadClients } = useGestao();
  const [creating, setCreating] = useState(false);
  const vehicles = client.vehicles;
  if (creating) return <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 sm:p-4"><p className="mb-3 font-semibold">Outro carro de {client.name}</p><VehicleForm clientId={client.id} onCancel={() => setCreating(false)} onSaved={async (id) => { await reloadClients(); setCreating(false); onChange(id); }} /></div>;
  return <div className="space-y-2">
    <Label>Veículo{optional ? " (opcional para estofados e serviços sem veículo)" : ""}</Label>
    <div className="grid gap-2 sm:grid-cols-2">
      {vehicles.map((v) => { const active = v.id === value; return <button key={v.id} type="button" aria-pressed={active} onClick={() => onChange(active && optional ? null : v.id)} className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${active ? "border-red-600 bg-red-50 ring-2 ring-red-600/20" : "border-neutral-200 bg-white hover:border-neutral-300"}`}><Car className={`size-5 shrink-0 ${active ? "text-red-700" : "text-neutral-400"}`} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{vehicleName(v) || v.model}</span><span className="block truncate text-xs text-neutral-500">{[plateLabel(v.plate), v.color].filter(Boolean).join(" · ") || "Sem placa"}</span></span>{active && <Check className="size-4 text-red-700" />}</button>; })}
      <button type="button" onClick={() => setCreating(true)} className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-300 p-3 text-sm font-medium text-neutral-600 hover:bg-neutral-50"><Plus className="size-4" />{vehicles.length ? "Outro carro" : "Cadastrar carro"}</button>
    </div>
  </div>;
}
