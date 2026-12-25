"use client";
/* Sugestões no orçamento: "Combina bem com" e pacote mais barato. E o ajuste das combinações em Configurações. */
import { useState } from "react";
import { toast } from "sonner";
import { Package, Plus, Sparkles, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorBox, Form, Loading, Modal, Panel, TextField, useLoad } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { usePricing } from "@/components/sales";
import { useAssistantConfig } from "@/components/assistant";
import { addCatalogService, type QuoteDraft } from "@/lib/quote-calculator";
import { addPackageToDraft, packagePriceFor } from "@/lib/sales-rules";
import type { Service } from "@/lib/service-catalog";
import { comboSuggestions, combosCall, packageMatches, removePackageParts, type Combo, type ComboConfig } from "@/lib/assistant";

const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export function useComboConfig() {
  const { revision } = useGestao();
  return useLoad(async () => {
    const raw = await combosCall<ComboConfig>("config");
    return { discountPercent: Number(raw.discountPercent) || 0, combos: raw.combos.map((c) => ({ ...c, triggerIds: (c.triggerIds ?? []).map(Number), suggestServiceId: Number(c.suggestServiceId) })) } as ComboConfig;
  }, [revision]);
}

export function QuoteSuggestions({ draft, onChange, services, priceOf }: { draft: QuoteDraft; onChange: (d: QuoteDraft) => void; services: Service[]; priceOf: (s: Service) => number | null }) {
  const config = useComboConfig().data;
  const assistant = useAssistantConfig().data;
  const pricing = usePricing().data;
  const [dismissed, setDismissed] = useState<number[]>([]);
  const byId = new Map(services.map((s) => [s.id, s]));
  const price = (id: number) => { const s = byId.get(id); return s && s.active !== false ? priceOf(s) : null; };
  const draftIds = draft.items.map((i) => i.catalogServiceId).filter((id): id is number => typeof id === "number");
  // O que já vem incluso em algo do orçamento (ex.: cera de manutenção na Lavagem detalhada) não é sugerido.
  const includedIds = (assistant?.requests ?? []).filter((r) => r.addonServiceId !== null && r.includedIn.some((id) => draftIds.includes(id))).map((r) => r.addonServiceId as number);
  const suggestions = config ? comboSuggestions({ draftServiceIds: draftIds, config, priceOf: price, includedIds, dismissed }) : [];
  const size = draft.vehicleSize ?? "carro";
  const matches = pricing ? packageMatches(draft, pricing.packages, (id) => { const p = pricing.packages.find((x) => x.id === id); return p ? packagePriceFor(p, size, pricing.settings) : null; }, price) : [];
  if (!suggestions.length && !matches.length) return null;

  function add(serviceId: number, cents: number, comboId: number) {
    const s = byId.get(serviceId); if (!s) return;
    onChange(addCatalogService(draft, { ...s, priceCents: cents }));
    setDismissed((d) => [...d, comboId]);
    toast.success(`${s.name} no orçamento.`);
  }
  function applyPackage(packageId: number) {
    const pkg = pricing?.packages.find((p) => p.id === packageId); if (!pkg || !pricing) return;
    onChange(addPackageToDraft(removePackageParts(draft, pkg.items), pkg, size, pricing.settings));
    toast.success(`Trocado pelo pacote ${pkg.name}.`);
  }

  return <div className="space-y-2">
    {matches.slice(0, 1).map((m) => <div key={m.packageId} className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
      <Package className="size-4 shrink-0 text-emerald-700" />
      <p className="min-w-0 flex-1">Esses serviços formam o pacote <b>{m.name}</b>: economiza <b className="whitespace-nowrap">{brl(m.savingCents)}</b> ({brl(m.packageCents)} em vez de {brl(m.separateCents)}).</p>
      <Button type="button" size="sm" onClick={() => applyPackage(m.packageId)}>Usar o pacote</Button>
    </div>)}
    {suggestions.length > 0 && <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-3 sm:p-4">
      <p className="mb-2 flex items-center gap-2 font-semibold text-neutral-900"><Sparkles className="size-4 text-sky-600" />Combina bem com</p>
      <ul className="space-y-2">{suggestions.map((s) => { const svc = byId.get(s.combo.suggestServiceId); return <li key={s.combo.id} className="flex items-start gap-2 rounded-xl bg-white p-3 text-sm">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{svc?.name}</p>
          {s.combo.reason && <p className="text-xs leading-5 text-neutral-600">{s.combo.reason}</p>}
          <p className="mt-1">{s.comboPriceCents < s.priceCents ? <><span className="text-xs text-neutral-400 line-through">{brl(s.priceCents)}</span> <b>{brl(s.comboPriceCents)}</b> <span className="text-xs text-sky-700">no combo</span></> : <b>+ {brl(s.priceCents)}</b>}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Button type="button" size="sm" variant="outline" className="bg-white" onClick={() => add(s.combo.suggestServiceId, s.comboPriceCents, s.combo.id)}><Plus />Adicionar</Button>
          <button type="button" className="flex items-center gap-1 text-xs text-neutral-500" onClick={() => setDismissed((d) => [...d, s.combo.id])}><X className="size-3" />Agora não</button>
        </div>
      </li>; })}</ul>
    </div>}
  </div>;
}

/* ------------------------------ em Configurações ------------------------------ */
function ComboForm({ combo, services, onDone }: { combo: Combo | null; services: Service[]; onDone: () => void }) {
  const [v, setV] = useState({ triggers: combo?.triggerIds ?? [], suggest: combo ? String(combo.suggestServiceId) : "", reason: combo?.reason ?? "", active: combo?.active ?? true });
  return <Form submitLabel="Salvar combinação" onSubmit={async () => { await combosCall("combo_save", { id: combo?.id, triggerIds: v.triggers, suggestServiceId: v.suggest, reason: v.reason, active: v.active }); toast.success("Combinação salva."); onDone(); }}>
    <div className="space-y-1"><p className="text-sm font-medium">Quando o orçamento tiver</p>
      <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border p-2">{services.map((s) => <label key={s.id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-neutral-50">
        <Checkbox checked={v.triggers.includes(s.id)} onCheckedChange={(x) => setV({ ...v, triggers: x === true ? [...v.triggers, s.id] : v.triggers.filter((id) => id !== s.id) })} />{s.name}</label>)}</div></div>
    <label className="block space-y-1"><span className="block text-sm font-medium">Sugerir</span>
      <select required className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm" value={v.suggest} onChange={(e) => setV({ ...v, suggest: e.target.value })}>
        <option value="">Escolher serviço…</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <TextField label="Motivo para falar ao cliente" maxLength={160} value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} placeholder="Ex.: Com o vidro limpo, a repelência pega melhor." />
    <label className="flex items-center gap-2 text-sm"><Checkbox checked={v.active} onCheckedChange={(x) => setV({ ...v, active: x === true })} />Sugerir no orçamento</label>
  </Form>;
}

export function ComboSettingsPanel() {
  const { services } = useGestao();
  const { data, error, reload } = useComboConfig();
  const [editing, setEditing] = useState<{ combo: Combo | null } | null>(null);
  const [pct, setPct] = useState<string | null>(null);
  const title = <span className="flex items-center gap-2"><Sparkles className="size-4 text-sky-600" />Combinações sugeridas</span>;
  if (error) return <Panel title={title}><ErrorBox error={error} onRetry={reload} /></Panel>;
  if (!data) return <Panel title={title}><Loading /></Panel>;
  const active = services.filter((s) => s.active !== false);
  const name = (id: number) => services.find((s) => s.id === id)?.name ?? "?";
  return <Panel title={title} description="O que o orçamento oferece sozinho quando tem certo serviço, com o motivo para falar ao cliente.">
    <div className="space-y-4">
      <Form submitLabel="Salvar desconto" onSubmit={async () => { await combosCall("discount_save", { percent: (pct ?? String(data.discountPercent)).trim() }); setPct(null); reload(); toast.success("Desconto de combo salvo."); }}>
        <TextField label="Desconto de combo (%)" inputMode="numeric" value={pct ?? String(data.discountPercent)} onChange={(e) => setPct(e.target.value)} hint="Desconto no serviço sugerido quando o cliente leva junto. 0 = sem desconto. O preço fica arredondado de 5 em 5." />
      </Form>
      <div className="flex items-center justify-between"><p className="font-medium">Combinações</p><Button size="sm" variant="outline" onClick={() => setEditing({ combo: null })}><Plus />Nova</Button></div>
      <ul className="divide-y rounded-xl border text-sm">{data.combos.map((c) => <li key={c.id} className={`flex items-start gap-2 px-3 py-2 ${c.active ? "" : "opacity-50"}`}>
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing({ combo: c })}>
          <span className="font-medium">{name(c.suggestServiceId)}</span>
          <span className="block text-xs text-neutral-500">Quando tiver: {c.triggerIds.map(name).join(", ")}</span>
        </button>
        <Button size="icon" variant="ghost" aria-label="Apagar combinação" onClick={async () => { await combosCall("combo_delete", { id: c.id }); reload(); }}><Trash2 className="size-4 text-neutral-500" /></Button>
      </li>)}</ul>
    </div>
    <Modal open={Boolean(editing)} onOpenChange={(o) => { if (!o) setEditing(null); }} title="Combinação">
      {editing && <ComboForm combo={editing.combo} services={active} onDone={() => { setEditing(null); reload(); }} />}
    </Modal>
  </Panel>;
}
