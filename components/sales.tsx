"use client";
/* Preço por porte, pacotes de serviços e lembrete de retorno (telas). */
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { BellRing, CalendarClock, Car, Check, MessageCircle, Package, Pencil, Plus, Trash2, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { AreaField, Empty, ErrorBox, Form, Loading, Modal, Panel, TextField, useLoad } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { parseMoneyInput } from "@/lib/quote-calculator";
import type { Service } from "@/lib/service-catalog";
import {
  daysBetween, elapsedLabel, groupReturns, packageIncludes, packageSeparateFor, returnMessage, salesCall, sizeLabels, vehicleSizes, whatsappLink,
  type PricingData, type ReturnDue, type SalesSettings, type ServicePackage, type VehicleSize,
} from "@/lib/sales";

const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const money = (cents: number | null | undefined) => cents == null ? "" : (cents / 100).toFixed(2).replace(".", ",");
const optionalMoney = (text: string) => text.trim() ? String(parseMoneyInput(text)) : "";
const percent = (value: number | string) => String(Number(value)).replace(".", ",");

export function usePricing() {
  const { revision } = useGestao();
  return useLoad(() => salesCall<PricingData>("pricing"), [revision]);
}

/* ------------------------------ porte do veículo ------------------------------ */
export function VehicleSizePicker({ value, onChange, settings }: { value: VehicleSize; onChange: (size: VehicleSize) => void; settings: SalesSettings }) {
  const extra = (size: VehicleSize) => size === "carro" ? "preço normal" : `+${percent(size === "suv" ? settings.suvPercent : settings.pickupPercent)}%`;
  return <div className="space-y-2">
    <p className="flex items-center gap-2 text-sm font-medium text-neutral-900"><Car className="size-4 text-red-700" />Porte do veículo</p>
    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Porte do veículo">
      {vehicleSizes.map((size) => <button key={size} type="button" role="radio" aria-checked={value === size} onClick={() => onChange(size)}
        className={`rounded-xl border px-2 py-2.5 text-center transition ${value === size ? "border-neutral-950 bg-neutral-950 text-white" : "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300"}`}>
        <span className="block text-sm font-semibold leading-tight">{sizeLabels[size]}</span>
        <span className={`block text-[11px] ${value === size ? "text-neutral-300" : "text-neutral-500"}`}>{extra(size)}</span>
      </button>)}
    </div>
    <p className="text-xs leading-5 text-neutral-500">Muda só os serviços de estética automotiva. Serviços com preço próprio para SUV ou caminhonete usam esse preço.</p>
  </div>;
}

/* --------------------------------- configurações --------------------------------- */
export function SalesSettingsPanel() {
  const { bump } = useGestao();
  const { data, error, reload } = usePricing();
  const [v, setV] = useState<{ suv: string; pickup: string; lead: string; message: string } | null>(null);
  if (error) return <Panel title="Porte e retorno"><ErrorBox error={error} onRetry={reload} /></Panel>;
  if (!data) return <Panel title="Porte e retorno"><Loading /></Panel>;
  const f = v ?? { suv: percent(data.settings.suvPercent), pickup: percent(data.settings.pickupPercent), lead: String(data.settings.returnLeadDays), message: data.settings.returnMessage };
  const set = (p: Partial<typeof f>) => setV({ ...f, ...p });
  const sample = returnMessage(f.message, "Maria Silva", ["Lavagem completa", "Higienização de bancos automotivos"], 32);
  return <Panel title="Porte e retorno" description="Acréscimo de SUV e caminhonete nos serviços automotivos (hatch e sedã ficam no preço normal) e a mensagem para chamar o cliente de volta.">
    <Form submitLabel="Salvar" onSubmit={async () => {
      await salesCall("settings_save", { suvPercent: f.suv.trim(), pickupPercent: f.pickup.trim(), returnLeadDays: f.lead.trim(), returnMessage: f.message });
      setV(null); toast.success("Configuração salva."); reload(); bump();
    }}>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <TextField label="SUV (+%)" inputMode="decimal" value={f.suv} onChange={(e) => set({ suv: e.target.value })} />
        <TextField label="Caminhonete (+%)" inputMode="decimal" value={f.pickup} onChange={(e) => set({ pickup: e.target.value })} />
        <TextField label="Avisar antes (dias)" inputMode="numeric" value={f.lead} onChange={(e) => set({ lead: e.target.value })} hint="0 = só no dia." />
      </div>
      <p className="text-xs text-neutral-500">O valor calculado sobe até o próximo valor terminado em 0 ou 5. Para um preço diferente num serviço, defina-o no próprio serviço.</p>
      <AreaField label="Mensagem de retorno (WhatsApp)" rows={3} maxLength={600} value={f.message} onChange={(e) => set({ message: e.target.value })} hint="Use {nome}, {servicos} e {tempo}. Você pode editar antes de enviar." />
      <p className="rounded-xl bg-neutral-50 p-3 text-sm text-neutral-700"><span className="mb-1 block text-xs font-medium text-neutral-500">Exemplo</span>{sample}</p>
    </Form>
  </Panel>;
}

/* ------------------------------------ pacotes ------------------------------------ */
type PackageForm = { id?: number; name: string; description: string; price: string; suv: string; pickup: string; active: boolean; items: { serviceId: number; quantity: string }[] };

function PackageEditor({ pkg, services, pricing, onDone }: { pkg: ServicePackage | null; services: Service[]; pricing: PricingData; onDone: () => void }) {
  const [f, setF] = useState<PackageForm>(() => pkg ? { id: pkg.id, name: pkg.name, description: pkg.description, price: money(pkg.priceCents), suv: money(pkg.ownSuvCents), pickup: money(pkg.ownPickupCents), active: pkg.active, items: pkg.items.map((i) => ({ serviceId: i.serviceId, quantity: String(i.quantity) })) }
    : { name: "", description: "", price: "", suv: "", pickup: "", active: true, items: [] });
  const set = (p: Partial<PackageForm>) => setF({ ...f, ...p });
  const available = services.filter((s) => s.active !== false && s.priceCents !== null);
  const separate = f.items.reduce((sum, i) => sum + (services.find((s) => s.id === i.serviceId)?.priceCents ?? 0) * (Number(i.quantity) || 0), 0);
  let priceCents: number | null = null;
  try { priceCents = f.price.trim() ? parseMoneyInput(f.price) : null; } catch { /* mostra o erro ao salvar */ }
  const automotive = f.items.some((i) => { const s = services.find((x) => x.id === i.serviceId); return s && (pricing.segments[s.category] ?? "automotiva") === "automotiva"; });
  return <Form submitLabel="Salvar pacote" secondary={<Button type="button" variant="outline" onClick={onDone}>Voltar</Button>} onSubmit={async () => {
    if (f.items.length < 2) throw new Error("Escolha pelo menos 2 serviços.");
    await salesCall("package_save", { id: f.id, name: f.name, description: f.description, priceCents: String(parseMoneyInput(f.price)), priceSuvCents: optionalMoney(f.suv), pricePickupCents: optionalMoney(f.pickup), active: f.active, items: f.items.map((i) => ({ serviceId: i.serviceId, quantity: Number(i.quantity) })) });
    toast.success("Pacote salvo."); onDone();
  }}>
    <TextField label="Nome do pacote" required maxLength={120} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Completa + Bancos" />
    <div className="space-y-2">
      <p className="text-sm font-medium">Serviços do pacote</p>
      {f.items.length === 0 && <p className="rounded-xl border border-dashed p-3 text-sm text-neutral-500">Nenhum serviço ainda. Escolha abaixo.</p>}
      <ul className="space-y-2">{f.items.map((item, index) => {
        const service = services.find((s) => s.id === item.serviceId);
        return <li key={index} className="flex items-center gap-2 rounded-xl border border-neutral-200 p-2">
          <Input aria-label="Quantidade" inputMode="numeric" className="w-16 text-center" value={item.quantity} onChange={(e) => set({ items: f.items.map((x, i) => i === index ? { ...x, quantity: e.target.value } : x) })} />
          <span className="min-w-0 flex-1 text-sm"><span className="block font-medium">{service?.name ?? "Serviço removido"}</span>{service?.priceCents != null && <span className="text-xs text-neutral-500">{brl(service.priceCents)} cada</span>}</span>
          <Button type="button" variant="ghost" size="icon" aria-label="Tirar do pacote" onClick={() => set({ items: f.items.filter((_, i) => i !== index) })}><X className="size-4" /></Button>
        </li>;
      })}</ul>
      <select aria-label="Escolher serviço" className="h-11 w-full min-w-0 rounded-md border border-input bg-white px-3 text-sm" value="" disabled={f.items.length >= 20} onChange={(e) => {
        const id = Number(e.target.value); if (!id) return;
        const found = f.items.findIndex((i) => i.serviceId === id);
        set({ items: found >= 0 ? f.items.map((x, i) => i === found ? { ...x, quantity: String((Number(x.quantity) || 0) + 1) } : x) : [...f.items, { serviceId: id, quantity: "1" }] });
      }}>
        <option value="">+ Pôr um serviço no pacote...</option>
        {available.map((s) => <option key={s.id} value={s.id}>{s.name} · {brl(s.priceCents!)}</option>)}
      </select>
    </div>
    <div className="rounded-xl bg-neutral-50 p-3 text-sm">
      <p className="flex justify-between"><span className="text-neutral-500">Separado sairia por</span><span className="font-medium tabular-nums">{brl(separate)}</span></p>
      {priceCents !== null && separate > 0 && <p className={`mt-1 flex justify-between ${priceCents < separate ? "text-emerald-700" : "text-amber-700"}`}><span>{priceCents < separate ? "Cliente economiza" : "Pacote não sai mais barato"}</span><span className="font-semibold tabular-nums">{priceCents < separate ? brl(separate - priceCents) : ""}</span></p>}
    </div>
    <TextField label="Preço do pacote (R$)" required inputMode="decimal" value={f.price} onChange={(e) => set({ price: e.target.value })} placeholder="Ex.: 170,00" hint={automotive ? "Preço para hatch e sedã." : undefined} />
    {automotive && <div className="grid grid-cols-2 gap-3">
      <TextField label="SUV (opcional)" inputMode="decimal" value={f.suv} onChange={(e) => set({ suv: e.target.value })} placeholder={`+${percent(pricing.settings.suvPercent)}%`} />
      <TextField label="Caminhonete (opcional)" inputMode="decimal" value={f.pickup} onChange={(e) => set({ pickup: e.target.value })} placeholder={`+${percent(pricing.settings.pickupPercent)}%`} />
    </div>}
    <AreaField label="Descrição para o cliente (opcional)" rows={2} maxLength={400} value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder="Ex.: Carro limpo por dentro e por fora num só atendimento." hint="No orçamento entra também a lista do que o pacote inclui." />
    <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.active} onCheckedChange={(c) => set({ active: c === true })} />Disponível nos orçamentos e no catálogo</label>
  </Form>;
}

export function PackageManager({ services }: { services: Service[] }) {
  const { bump } = useGestao();
  const { data, error, reload } = usePricing();
  const [editing, setEditing] = useState<ServicePackage | null | undefined>();
  const [removing, setRemoving] = useState<ServicePackage | null>(null);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const done = () => { setEditing(undefined); reload(); bump(); };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-neutral-500">Junte serviços com um preço só. O pacote aparece na escolha de serviços do orçamento e no catálogo.</p><Button onClick={() => setEditing(null)}><Plus />Novo pacote</Button></div>
    {data.packages.length === 0 ? <Empty title="Nenhum pacote ainda">Exemplo: Lavagem completa + Higienização de bancos por um valor menor que os dois separados.</Empty>
      : <div className="grid gap-3 xl:grid-cols-2">{data.packages.map((p) => {
        const separate = packageSeparateFor(p, services, "carro", data);
        return <article key={p.id} className={`rounded-xl border bg-white p-4 ${p.active ? "border-neutral-200" : "border-dashed border-neutral-300 opacity-70"}`}>
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-red-50 text-red-700"><Package className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{p.name}{!p.active && <span className="ml-2 text-xs font-normal text-neutral-500">(desativado)</span>}</p>
              <p className="mt-0.5 text-sm text-neutral-500">{packageIncludes(p)}</p>
              <p className="mt-1 text-sm"><span className="font-bold tabular-nums">{p.priceCents != null ? brl(p.priceCents) : "—"}</span>
                {separate != null && p.priceCents != null && separate > p.priceCents && <span className="ml-2 text-xs text-neutral-500">separado <s className="tabular-nums">{brl(separate)}</s> · economia {brl(separate - p.priceCents)}</span>}</p>
              {p.automotive && p.priceSuvCents != null && <p className="text-xs text-neutral-500">SUV {brl(p.priceSuvCents)} · Caminhonete {brl(p.pricePickupCents!)}</p>}
            </div>
            <div className="flex shrink-0 gap-1"><Button size="icon" variant="ghost" aria-label={`Editar ${p.name}`} onClick={() => setEditing(p)}><Pencil className="size-4" /></Button><Button size="icon" variant="ghost" aria-label={`Excluir ${p.name}`} onClick={() => setRemoving(p)}><Trash2 className="size-4 text-red-700" /></Button></div>
          </div>
        </article>;
      })}</div>}
    <Modal open={editing !== undefined} onOpenChange={(o) => { if (!o) setEditing(undefined); }} title={editing ? "Editar pacote" : "Novo pacote"}>
      {editing !== undefined && <PackageEditor key={editing?.id ?? "novo"} pkg={editing} services={services} pricing={data} onDone={done} />}
    </Modal>
    <Modal open={Boolean(removing)} onOpenChange={(o) => { if (!o) setRemoving(null); }} title={`Excluir ${removing?.name ?? ""}?`} description="Some dos novos orçamentos e do catálogo. Orçamentos já feitos com ele não mudam.">
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button variant="outline" onClick={() => setRemoving(null)}>Voltar</Button><Button className="bg-red-700 text-white hover:bg-red-800" onClick={async () => {
        try { await salesCall("package_delete", { id: removing!.id }); toast.success("Pacote excluído."); setRemoving(null); reload(); bump(); }
        catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível excluir."); }
      }}><Trash2 />Excluir pacote</Button></div>
    </Modal>
  </div>;
}

/* ------------------------------ lembrete de retorno ------------------------------ */
export function ReturnsReminder() {
  const { revision } = useGestao();
  const { data, reload } = useLoad(() => salesCall<{ message: string; items: ReturnDue[] }>("returns"), [revision]);
  const [all, setAll] = useState(false);
  const [done, setDone] = useState<{ clientId: number; name: string; items: ReturnDue[] } | null>(null);
  const groups = useMemo(() => groupReturns(data?.items ?? []), [data]);
  if (!data || groups.length === 0) return null;
  const mark = async (group: (typeof groups)[number], status: "chamado" | "adiado" | "ignorado" | "desfazer", days?: number) => {
    await salesCall("return_mark", { clientId: group.clientId, status, days, items: group.items.map((i) => ({ serviceId: i.serviceId, lastDate: i.lastDate })) });
  };
  const visible = all ? groups : groups.slice(0, 3);
  return <Panel title={<span className="flex items-center gap-2"><BellRing className="size-4 text-red-700" />Clientes para chamar de volta <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">{groups.length}</span></span>}
    description="Já passou (ou está chegando) o tempo de repetir o serviço. Toque em WhatsApp para enviar a mensagem pronta.">
    {done && <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800"><span><Check className="mr-1 inline size-4" />{done.name}: marcado.</span>
      <Button size="sm" variant="ghost" onClick={async () => { await salesCall("return_mark", { clientId: done.clientId, status: "desfazer", items: done.items.map((i) => ({ serviceId: i.serviceId, lastDate: i.lastDate })) }); setDone(null); reload(); }}><Undo2 />Desfazer</Button></div>}
    <ul className="divide-y divide-neutral-100">{visible.map((g) => {
      const days = daysBetween(g.lastDate);
      const late = daysBetween(g.dueDate);
      const text = returnMessage(data.message, g.clientName, g.items.map((i) => i.serviceName), days);
      const phone = g.phone.replace(/\D/g, "");
      const after = async (status: "chamado" | "adiado" | "ignorado", d?: number) => { try { await mark(g, status, d); setDone({ clientId: g.clientId, name: g.clientName, items: g.items }); reload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); } };
      return <li key={g.clientId} className="py-3 first:pt-0 last:pb-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><p className="font-semibold">{g.clientName}</p>
            <p className="text-sm text-neutral-600">{g.items.map((i) => i.serviceName).join(" · ")}</p>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-neutral-500"><CalendarClock className="size-3.5" />Último serviço há {elapsedLabel(days)}{late > 0 ? ` · passou ${late} ${late === 1 ? "dia" : "dias"} do prazo` : late === 0 ? " · prazo hoje" : ` · prazo em ${-late} ${late === -1 ? "dia" : "dias"}`}</p></div>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {phone.length >= 10 ? <Button asChild size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700"><a href={whatsappLink(g.phone, text)} target="_blank" rel="noreferrer" onClick={() => void after("chamado")}><MessageCircle />WhatsApp</a></Button>
            : <Button size="sm" variant="outline" onClick={() => void after("chamado")}><Check />Já chamei</Button>}
          <Button size="sm" variant="outline" onClick={() => void after("adiado", 7)}>Lembrar em 7 dias</Button>
          <Button size="sm" variant="ghost" className="text-neutral-500" onClick={() => void after("ignorado")}>Não chamar</Button>
        </div>
        {phone.length < 10 && <p className="mt-1 text-xs text-amber-700">Sem telefone no cadastro do cliente.</p>}
      </li>;
    })}</ul>
    {groups.length > 3 && <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => setAll(!all)}>{all ? "Mostrar menos" : `Ver todos (${groups.length})`}</Button>}
  </Panel>;
}

/** Campos extras do serviço no catálogo: preços por porte e prazo de retorno. */
export function ServiceExtrasFields({ value, onChange, automotive, settings }: {
  value: { suv: string; pickup: string; returnDays: string };
  onChange: (value: { suv: string; pickup: string; returnDays: string }) => void;
  automotive: boolean;
  settings: SalesSettings | null;
}) {
  return <div className="space-y-3 rounded-xl border border-neutral-200 p-3">
    {automotive && <><p className="text-sm font-medium">Preço por porte <span className="font-normal text-neutral-500">(hatch e sedã usam o preço acima)</span></p>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="SUV (R$)" inputMode="decimal" value={value.suv} onChange={(e) => onChange({ ...value, suv: e.target.value })} placeholder={settings ? `Automático: +${percent(settings.suvPercent)}%` : "Automático"} />
        <TextField label="Caminhonete (R$)" inputMode="decimal" value={value.pickup} onChange={(e) => onChange({ ...value, pickup: e.target.value })} placeholder={settings ? `Automático: +${percent(settings.pickupPercent)}%` : "Automático"} />
      </div>
      <p className="text-xs text-neutral-500">Deixe vazio para calcular pelo acréscimo das Configurações.</p></>}
    <TextField label="Lembrar de chamar o cliente depois de (dias)" inputMode="numeric" value={value.returnDays} onChange={(e) => onChange({ ...value, returnDays: e.target.value })} placeholder="Vazio = sem lembrete" hint="Ex.: 30 para lavagem, 180 para higienização. Conta a partir da conclusão do serviço." />
  </div>;
}

export { sizeLabels };
