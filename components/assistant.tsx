"use client";
/* Assistente de orçamento: "O cliente pediu algo a mais?" (no orçamento) e o ajuste dos pedidos e trocas (em Configurações). */
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft, Check, Copy, Lightbulb, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorBox, Loading, Modal, Panel, TextField, useLoad, Form } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { addCatalogService, type QuoteDraft } from "@/lib/quote-calculator";
import type { Service } from "@/lib/service-catalog";
import { analyzeRequests, assistantApplies, assistantCall, assistantMessage, type AssistConfig, type AssistRequest, type AssistUpgrade, type UpgradeOption } from "@/lib/assistant";

const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const ids = (v: unknown) => (Array.isArray(v) ? v : []).map(Number);
function normalize(raw: AssistConfig): AssistConfig {
  return {
    requests: raw.requests.map((r) => ({ ...r, includedIn: ids(r.includedIn), addonServiceId: r.addonServiceId === null ? null : Number(r.addonServiceId) })),
    upgrades: raw.upgrades.map((u) => ({ ...u, serviceIds: ids(u.serviceIds), replaces: ids(u.replaces) })),
  };
}

export function useAssistantConfig() {
  const { revision } = useGestao();
  return useLoad(async () => normalize(await assistantCall<AssistConfig>("config")), [revision]);
}

/* ------------------------------ no orçamento ------------------------------ */
export function QuoteAssistant({ draft, onChange, services, priceOf }: { draft: QuoteDraft; onChange: (d: QuoteDraft) => void; services: Service[]; priceOf: (s: Service) => number | null }) {
  const config = useAssistantConfig().data;
  const [selected, setSelected] = useState<number[]>([]);
  const [open, setOpen] = useState(false);
  const draftIds = draft.items.map((i) => i.catalogServiceId).filter((id): id is number => typeof id === "number");
  const byId = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);
  const price = (id: number) => { const s = byId.get(id); return s && s.active !== false ? priceOf(s) : null; };
  if (!config || !assistantApplies(draftIds, config)) return null;
  const analysis = analyzeRequests({ draftServiceIds: draftIds, selected, config, priceOf: price });
  const baseId = draftIds.find((id) => config.upgrades.some((u) => u.replaces.includes(id)));
  const baseName = baseId ? byId.get(baseId)?.name ?? "lavagem" : "lavagem";
  const name = (id: number) => byId.get(id)?.name ?? "";
  const requests = config.requests.filter((r) => r.active).sort((a, b) => a.sort - b.sort || a.id - b.id);
  const toggle = (id: number) => setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id]);

  function addServices(draftIn: QuoteDraft, list: number[]) {
    let d = draftIn;
    for (const id of list) { const s = byId.get(id); const p = price(id); if (s && p !== null && !d.items.some((i) => i.catalogServiceId === id)) d = addCatalogService(d, { ...s, priceCents: p }); }
    return d;
  }
  function addAddons() {
    const list = analysis.statuses.flatMap((s) => s.kind === "adicional" ? [s.serviceId] : []);
    onChange(addServices(draft, list)); setSelected([]); toast.success(list.length > 1 ? "Adicionais colocados no orçamento." : "Adicional colocado no orçamento.");
  }
  function applyUpgrade(o: UpgradeOption) {
    let d: QuoteDraft = { ...draft, items: draft.items.filter((i) => !(i.catalogServiceId && o.removes.includes(i.catalogServiceId))) };
    if (!d.items.length) d = { ...d, items: [{ id: 0, description: "", quantity: "1", unitPrice: "" }] };
    d = addServices(d, [...o.upgrade.serviceIds, ...o.stillAddons.map((a) => a.serviceId)]);
    onChange(d); setSelected([]); toast.success(`Trocado para ${o.upgrade.name.replace(/^a /, "")}.`);
  }
  const suggested = analysis.best ?? analysis.options.find((o) => o.solvesMore) ?? analysis.options[0] ?? null;
  const message = assistantMessage(analysis, baseName, suggested, name);
  const addons = analysis.statuses.filter((s) => s.kind === "adicional");

  return <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3 sm:p-4">
    <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 text-left">
      <Lightbulb className="size-4 shrink-0 text-amber-600" /><span className="min-w-0 flex-1 font-semibold text-neutral-900">O cliente pediu algo a mais?</span>
      <span className="text-xs text-amber-800">{selected.length ? `${selected.length} marcado${selected.length > 1 ? "s" : ""}` : open ? "Fechar" : "Abrir"}</span>
    </button>
    {open && <div className="mt-3 space-y-3">
      <p className="text-xs leading-5 text-neutral-600">Marque o que ele pediu. O sistema mostra o que já está incluso na {baseName}, o que é adicional e quando compensa trocar para um serviço mais completo.</p>
      <div className="flex flex-wrap gap-1.5">{requests.map((r) => { const on = selected.includes(r.id); return <button key={r.id} type="button" aria-pressed={on} title={r.hint} onClick={() => toggle(r.id)}
        className={`rounded-full border px-3 py-1.5 text-sm transition ${on ? "border-neutral-950 bg-neutral-950 text-white" : "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300"}`}>{r.label}</button>; })}</div>

      {analysis.statuses.length > 0 && <ul className="divide-y rounded-xl border bg-white text-sm">{analysis.statuses.map((s) => <li key={s.request.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-2">
        <span className="font-medium">{s.request.label}</span>
        {s.kind === "incluso" ? <span className="flex items-center gap-1 text-xs font-medium text-emerald-700"><Check className="size-3.5" />Já incluso</span>
          : s.kind === "adicional" ? <span className="text-xs text-neutral-600">{name(s.serviceId)} <b className="whitespace-nowrap text-neutral-900">+ {brl(s.priceCents)}</b></span>
            : <span className="text-xs text-amber-800">Não tem como adicional{s.request.includedIn.length ? ` · vem na ${s.request.includedIn.map(name).filter(Boolean).join(" ou ")}` : ""}</span>}
      </li>)}</ul>}

      {addons.length > 0 && <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white p-3">
        <p className="min-w-0 flex-1 text-sm">{addons.length > 1 ? "Como adicionais" : "Como adicional"}: <b className="whitespace-nowrap">+ {brl(analysis.addonsCents)}</b>{analysis.addonMissing.length > 0 && <span className="block text-xs text-amber-800">Fica de fora: {analysis.addonMissing.map((r) => r.label.toLowerCase()).join(", ")}, que não existe como adicional.</span>}</p>
        <Button type="button" size="sm" onClick={addAddons}><Plus />Pôr no orçamento</Button>
      </div>}

      {analysis.options.map((o) => <div key={o.upgrade.id} className={`rounded-xl border p-3 ${analysis.best?.upgrade.id === o.upgrade.id ? "border-emerald-300 bg-emerald-50" : "bg-white"}`}>
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium"><ArrowRightLeft className="mr-1 inline size-3.5" />Trocar para {o.upgrade.name.replace(/^a /, "")}</p>
            <p className="text-xs text-neutral-600">Já inclui {o.covers.map((r) => r.label.toLowerCase()).join(", ")}{o.stillAddons.length ? `; ainda leva ${o.stillAddons.map((a) => name(a.serviceId).toLowerCase()).join(", ")}` : ""}.</p>
            <p className="mt-1">{o.extraCents >= 0 ? <>+ <b>{brl(o.extraCents)}</b> no total</> : <><b>{brl(-o.extraCents)}</b> a menos</>}
              {addons.length > 0 && o.extraCents < analysis.addonsCents && <span className="text-xs text-emerald-800"> ({brl(analysis.addonsCents - o.extraCents)} a menos que os adicionais)</span>}
</p>
            {analysis.best?.upgrade.id === o.upgrade.id && <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white"><Sparkles className="size-3" />Mais em conta</span>}
            {!o.cheaper && o.solvesMore && <span className="mt-1 block text-xs text-sky-800">Custa mais, mas inclui o que não existe como adicional: {analysis.addonMissing.filter((r) => !o.uncovered.includes(r)).map((r) => r.label.toLowerCase()).join(", ")}.</span>}
          </div>
          <Button type="button" size="sm" variant="outline" className="bg-white" onClick={() => applyUpgrade(o)}>Trocar</Button>
        </div>
      </div>)}

      {message && <div className="rounded-xl bg-white p-3 text-sm">
        <p className="mb-1 text-xs font-medium text-neutral-500">Para falar com o cliente</p>
        <p className="leading-6 text-neutral-800">{message}</p>
        <Button type="button" size="sm" variant="outline" className="mt-2" onClick={async () => { try { await navigator.clipboard.writeText(message); toast.success("Mensagem copiada."); } catch { toast.error("Não foi possível copiar."); } }}><Copy />Copiar</Button>
      </div>}
    </div>}
  </div>;
}

/* ------------------------------ em Configurações ------------------------------ */
function ServiceChecks({ services, value, onChange }: { services: Service[]; value: number[]; onChange: (v: number[]) => void }) {
  return <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border p-2">{services.map((s) => <label key={s.id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-neutral-50">
    <Checkbox checked={value.includes(s.id)} onCheckedChange={(v) => onChange(v === true ? [...value, s.id] : value.filter((x) => x !== s.id))} />{s.name}</label>)}</div>;
}

function RequestForm({ request, services, onDone }: { request: AssistRequest | null; services: Service[]; onDone: () => void }) {
  const [v, setV] = useState({ label: request?.label ?? "", hint: request?.hint ?? "", addon: request?.addonServiceId ? String(request.addonServiceId) : "", included: request?.includedIn ?? [], active: request?.active ?? true });
  return <Form submitLabel="Salvar pedido" onSubmit={async () => { await assistantCall("request_save", { id: request?.id, label: v.label, hint: v.hint, addonServiceId: v.addon || null, includedIn: v.included, active: v.active }); toast.success("Pedido salvo."); onDone(); }}>
    <TextField label="Pedido do cliente" required maxLength={80} value={v.label} onChange={(e) => setV({ ...v, label: e.target.value })} placeholder="Ex.: Lavar os bancos" />
    <TextField label="Explicação curta (opcional)" maxLength={200} value={v.hint} onChange={(e) => setV({ ...v, hint: e.target.value })} />
    <label className="block space-y-1"><span className="block text-sm font-medium">Adicional que resolve</span>
      <select className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm" value={v.addon} onChange={(e) => setV({ ...v, addon: e.target.value })}>
        <option value="">Nenhum (só trocando de serviço)</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <div className="space-y-1"><p className="text-sm font-medium">Já vem incluso em</p><ServiceChecks services={services} value={v.included} onChange={(included) => setV({ ...v, included })} /></div>
    <label className="flex items-center gap-2 text-sm"><Checkbox checked={v.active} onCheckedChange={(x) => setV({ ...v, active: x === true })} />Mostrar no orçamento</label>
  </Form>;
}

function UpgradeForm({ upgrade, services, onDone }: { upgrade: AssistUpgrade | null; services: Service[]; onDone: () => void }) {
  const [v, setV] = useState({ name: upgrade?.name ?? "", serviceIds: upgrade?.serviceIds ?? [], replaces: upgrade?.replaces ?? [], active: upgrade?.active ?? true });
  return <Form submitLabel="Salvar troca" onSubmit={async () => { await assistantCall("upgrade_save", { id: upgrade?.id, ...v }); toast.success("Troca salva."); onDone(); }}>
    <TextField label="Nome que aparece para o cliente" required maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Ex.: a Lavagem detalhada" />
    <div className="space-y-1"><p className="text-sm font-medium">Serviços da troca</p><ServiceChecks services={services} value={v.serviceIds} onChange={(serviceIds) => setV({ ...v, serviceIds })} /></div>
    <div className="space-y-1"><p className="text-sm font-medium">Substitui (quando o orçamento tem)</p><ServiceChecks services={services} value={v.replaces} onChange={(replaces) => setV({ ...v, replaces })} /></div>
    <label className="flex items-center gap-2 text-sm"><Checkbox checked={v.active} onCheckedChange={(x) => setV({ ...v, active: x === true })} />Usar esta troca</label>
  </Form>;
}

export function AssistantSettingsPanel() {
  const { services } = useGestao();
  const { data, error, reload } = useAssistantConfig();
  const [editing, setEditing] = useState<{ kind: "request" | "upgrade"; item: AssistRequest | AssistUpgrade | null } | null>(null);
  const title = <span className="flex items-center gap-2"><Lightbulb className="size-4 text-amber-600" />Assistente de orçamento</span>;
  if (error) return <Panel title={title}><ErrorBox error={error} onRetry={reload} /></Panel>;
  if (!data) return <Panel title={title}><Loading /></Panel>;
  const active = services.filter((s) => s.active !== false);
  const name = (id: number) => services.find((s) => s.id === id)?.name ?? "?";
  const done = () => { setEditing(null); reload(); };
  return <Panel title={title} description="Pedidos comuns do cliente: o que já vem incluso em cada serviço, qual adicional resolve e quando oferecer um serviço mais completo.">
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex items-center justify-between"><p className="font-medium">Pedidos</p><Button size="sm" variant="outline" onClick={() => setEditing({ kind: "request", item: null })}><Plus />Novo</Button></div>
        <ul className="divide-y rounded-xl border text-sm">{data.requests.map((r) => <li key={r.id} className={`flex items-start gap-2 px-3 py-2 ${r.active ? "" : "opacity-50"}`}>
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing({ kind: "request", item: r })}>
            <span className="font-medium">{r.label}</span>
            <span className="block text-xs text-neutral-500">{r.addonServiceId ? `Adicional: ${name(r.addonServiceId)}` : "Sem adicional"}{r.includedIn.length ? ` · Incluso em: ${r.includedIn.map(name).join(", ")}` : ""}</span>
          </button>
          <Button size="icon" variant="ghost" aria-label={`Apagar ${r.label}`} onClick={async () => { await assistantCall("request_delete", { id: r.id }); reload(); }}><Trash2 className="size-4 text-neutral-500" /></Button>
        </li>)}</ul>
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between"><p className="font-medium">Trocas por um serviço mais completo</p><Button size="sm" variant="outline" onClick={() => setEditing({ kind: "upgrade", item: null })}><Plus />Nova</Button></div>
        <ul className="divide-y rounded-xl border text-sm">{data.upgrades.map((u) => <li key={u.id} className={`flex items-start gap-2 px-3 py-2 ${u.active ? "" : "opacity-50"}`}>
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing({ kind: "upgrade", item: u })}>
            <span className="font-medium">{u.serviceIds.map(name).join(" + ")}</span>
            <span className="block text-xs text-neutral-500">No lugar de: {u.replaces.map(name).join(" ou ")}</span>
          </button>
          <Button size="icon" variant="ghost" aria-label="Apagar troca" onClick={async () => { await assistantCall("upgrade_delete", { id: u.id }); reload(); }}><Trash2 className="size-4 text-neutral-500" /></Button>
        </li>)}</ul>
      </div>
    </div>
    <Modal open={Boolean(editing)} onOpenChange={(o) => { if (!o) setEditing(null); }} title={editing?.kind === "upgrade" ? "Troca de serviço" : "Pedido do cliente"}>
      {editing?.kind === "request" && <RequestForm request={editing.item as AssistRequest | null} services={active} onDone={done} />}
      {editing?.kind === "upgrade" && <UpgradeForm upgrade={editing.item as AssistUpgrade | null} services={active} onDone={done} />}
    </Modal>
  </Panel>;
}
