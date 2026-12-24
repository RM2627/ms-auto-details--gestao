"use client";
import { useMemo, useState } from "react";
import { Car, Check, Plus, Search, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Form, TextField, AreaField } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { ops, plateLabel, vehicleName, type ClientRow, type Vehicle } from "@/lib/gestao";
import { loyaltyCall } from "@/lib/loyalty";

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function ClientFields({ value, onChange }: { value: Record<string, string>; onChange: (next: Record<string, string>) => void }) {
  const set = (key: string) => (e: { target: { value: string } }) => onChange({ ...value, [key]: e.target.value });
  return <div className="grid gap-4 sm:grid-cols-2">
    <div className="sm:col-span-2"><TextField label="Nome do cliente" required maxLength={200} value={value.name ?? ""} onChange={set("name")} autoComplete="off" /></div>
    <TextField label="Telefone / WhatsApp" type="tel" inputMode="tel" maxLength={40} value={value.phone ?? ""} onChange={set("phone")} placeholder="(87) 9 9999-9999" />
    <TextField label="E-mail (opcional)" type="email" maxLength={200} value={value.email ?? ""} onChange={set("email")} />
    <div className="sm:col-span-2"><TextField label="Endereço (opcional)" maxLength={500} value={value.address ?? ""} onChange={set("address")} hint="Usado como local sugerido quando o atendimento for na casa do cliente." /></div>
    <TextField label="CPF/CNPJ (opcional)" maxLength={30} value={value.document ?? ""} onChange={set("document")} hint="Só se precisar constar em documentos." />
    <div className="sm:col-span-2"><AreaField label="Observações internas (opcional)" maxLength={2000} rows={2} value={value.notes ?? ""} onChange={set("notes")} /></div>
  </div>;
}

export function ClientForm({ client, onSaved, submitLabel = "Salvar cliente" }: { client?: Partial<ClientRow>; onSaved: (id: number) => Promise<void> | void; submitLabel?: string }) {
  const { clients } = useGestao();
  const [value, setValue] = useState<Record<string, string>>({ name: client?.name ?? "", phone: client?.phone ?? "", email: client?.email ?? "", address: client?.address ?? "", document: client?.document ?? "", notes: client?.notes ?? "" });
  // Só no cadastro novo; depois, a indicação fica na aba "Clube e indicação" do cliente.
  const [referredBy, setReferredBy] = useState("");
  return <Form submitLabel={submitLabel} onSubmit={async () => {
    const { id } = await ops<{ id: number }>("client_save", { id: client?.id, data: value });
    if (!client?.id && referredBy) await loyaltyCall("client_referral", { clientId: id, referredBy });
    await onSaved(id);
  }}><ClientFields value={value} onChange={setValue} />
    {!client?.id && clients.length > 0 && <label className="block space-y-1"><span className="block text-sm font-medium">Indicado por (opcional)</span>
      <select className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm" value={referredBy} onChange={(e) => setReferredBy(e.target.value)}>
        <option value="">Ninguém</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <span className="block text-xs text-neutral-500">Quem indicou e o novo cliente ganham desconto de indicação.</span></label>}
  </Form>;
}

export function VehicleForm({ clientId, vehicle, onSaved, onCancel }: { clientId: number; vehicle?: Vehicle; onSaved: (id: number) => Promise<void> | void; onCancel?: () => void }) {
  const [v, setV] = useState({ brand: vehicle?.brand ?? "", model: vehicle?.model ?? "", version: vehicle?.version ?? "", year: vehicle?.year ? String(vehicle.year) : "", plate: vehicle?.plate ?? "", color: vehicle?.color ?? "", notes: vehicle?.notes ?? "" });
  const set = (key: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [key]: e.target.value });
  return <Form submitLabel={vehicle ? "Salvar veículo" : "Cadastrar veículo"} secondary={onCancel && <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>}
    onSubmit={async () => { const { id } = await ops<{ id: number }>("vehicle_save", { id: vehicle?.id, data: { clientId, ...v } }); await onSaved(id); }}>
    <div className="grid grid-cols-2 gap-3">
      <TextField label="Marca" maxLength={60} value={v.brand} onChange={set("brand")} placeholder="Ex.: Fiat" />
      <TextField label="Modelo" required maxLength={80} value={v.model} onChange={set("model")} placeholder="Ex.: Argo" />
      <TextField label="Versão" maxLength={80} value={v.version} onChange={set("version")} placeholder="Ex.: Drive 1.3" />
      <TextField label="Ano" inputMode="numeric" maxLength={4} value={v.year} onChange={set("year")} placeholder="2021" />
      <TextField label="Placa" maxLength={8} value={v.plate} onChange={(e) => setV({ ...v, plate: e.target.value.toUpperCase() })} placeholder="ABC1D23" autoCapitalize="characters" />
      <TextField label="Cor" maxLength={40} value={v.color} onChange={set("color")} />
    </div>
    <AreaField label="Observações (opcional)" maxLength={1000} rows={2} value={v.notes} onChange={set("notes")} />
  </Form>;
}

/** Busca e seleciona um cliente já cadastrado, ou cadastra um novo sem sair do fluxo. */
export function ClientPicker({ value, onChange }: { value: number | null; onChange: (client: ClientRow | null) => void }) {
  const { clients, reloadClients } = useGestao();
  const [query, setQuery] = useState(""), [creating, setCreating] = useState(false);
  const selected = clients.find((c) => c.id === value) ?? null;
  const matches = useMemo(() => {
    const q = normalize(query.trim()), digits = query.replace(/\D/g, "");
    const plate = query.toUpperCase().replace(/[^A-Z0-9]/g, "");
    return clients.filter((c) => !q || normalize(c.name).includes(q) || (digits.length >= 3 && c.phone.replace(/\D/g, "").includes(digits)) || (plate.length >= 3 && c.vehicles.some((v) => v.plate.includes(plate)))).slice(0, 8);
  }, [clients, query]);
  if (selected) return <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-emerald-700"><UserRound className="size-5" /></span>
    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{selected.name}</p><p className="truncate text-sm text-neutral-600">{selected.phone || "Sem telefone"}{selected.completedCount >= 2 ? " · Cliente recorrente" : ""}</p></div>
    <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}><X />Trocar</Button>
  </div>;
  if (creating) return <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 sm:p-4">
    <div className="mb-3 flex items-center justify-between"><p className="font-semibold">Novo cliente</p><Button type="button" variant="ghost" size="sm" onClick={() => setCreating(false)}>Voltar à busca</Button></div>
    <ClientForm client={{ name: query && !/\d/.test(query) ? query : "" }} submitLabel="Cadastrar e selecionar" onSaved={async (id) => { const rows = await reloadClients(); setCreating(false); setQuery(""); onChange(rows.find((c) => c.id === id) ?? null); }} />
  </div>;
  return <div className="space-y-2">
    <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" /><Input aria-label="Buscar cliente" value={query} onChange={(e) => setQuery(e.target.value)} className="h-11 bg-white pl-9" placeholder="Nome, telefone ou placa" autoComplete="off" /></div>
    <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border border-neutral-200 bg-white">
      {matches.map((c) => <li key={c.id}><button type="button" onClick={() => onChange(c)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-neutral-50"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span><span className="block truncate text-xs text-neutral-500">{[c.phone, c.vehicles.map((v) => v.model + (v.plate ? ` ${plateLabel(v.plate)}` : "")).join(", ")].filter(Boolean).join(" · ") || "Sem telefone"}</span></span>{c.completedCount >= 2 && <span className="text-xs font-medium text-emerald-700">Recorrente</span>}</button></li>)}
      {matches.length === 0 && <li className="px-3 py-4 text-center text-sm text-neutral-500">{clients.length ? "Nenhum cliente encontrado." : "Nenhum cliente cadastrado ainda."}</li>}
    </ul>
    <Button type="button" variant="outline" className="w-full border-dashed" onClick={() => setCreating(true)}><Plus />Cadastrar novo cliente</Button>
  </div>;
}

/** Escolhe um dos veículos do cliente; permite cadastrar outro na hora. */
export function VehiclePicker({ client, value, onChange, optional = true }: { client: ClientRow; value: number | null; onChange: (id: number | null) => void; optional?: boolean }) {
  const { reloadClients } = useGestao();
  const [creating, setCreating] = useState(false);
  const vehicles = client.vehicles;
  if (creating) return <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 sm:p-4"><p className="mb-3 font-semibold">Novo veículo de {client.name}</p><VehicleForm clientId={client.id} onCancel={() => setCreating(false)} onSaved={async (id) => { await reloadClients(); setCreating(false); onChange(id); }} /></div>;
  return <div className="space-y-2">
    <Label>Veículo{optional ? " (opcional para estofados e serviços sem veículo)" : ""}</Label>
    <div className="grid gap-2 sm:grid-cols-2">
      {vehicles.map((v) => { const active = v.id === value; return <button key={v.id} type="button" aria-pressed={active} onClick={() => onChange(active && optional ? null : v.id)} className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${active ? "border-red-600 bg-red-50 ring-2 ring-red-600/20" : "border-neutral-200 bg-white hover:border-neutral-300"}`}><Car className={`size-5 shrink-0 ${active ? "text-red-700" : "text-neutral-400"}`} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{vehicleName(v) || v.model}</span><span className="block truncate text-xs text-neutral-500">{[plateLabel(v.plate), v.color].filter(Boolean).join(" · ") || "Sem placa"}</span></span>{active && <Check className="size-4 text-red-700" />}</button>; })}
      <button type="button" onClick={() => setCreating(true)} className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-300 p-3 text-sm font-medium text-neutral-600 hover:bg-neutral-50"><Plus className="size-4" />Cadastrar veículo</button>
    </div>
  </div>;
}
