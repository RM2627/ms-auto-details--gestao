"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Copy, ExternalLink, FileText, MessageCircle, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Panel } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { catalogCall, errorMessage, segmentLabels, whatsappLink, type CatalogSegment, type ServiceCategory } from "@/lib/gestao";
import { sitePath } from "@/lib/site-path";

/** Categorias próprias: criadas aqui ficam disponíveis na hora para os serviços. */
export function CategoryManager({ categories, onChanged }: { categories: ServiceCategory[]; onChanged: () => Promise<void> | void }) {
  const [name, setName] = useState(""), [segment, setSegment] = useState<CatalogSegment>("automotiva"), [editing, setEditing] = useState<{ id: number; name: string } | null>(null), [busy, setBusy] = useState(false);
  async function run(action: string, data: Record<string, unknown>, message?: string) {
    setBusy(true);
    try { await catalogCall(action, data); if (message) toast.success(message); await onChanged(); return true; }
    catch (e) { toast.error(errorMessage(e)); return false; } finally { setBusy(false); }
  }
  const segments = (Object.keys(segmentLabels) as CatalogSegment[]).map((seg) => ({ seg, items: categories.filter((c) => (c.segment ?? "automotiva") === seg) }));
  return <Panel title="Categorias" description="Crie, renomeie e ordene. Cada categoria pertence a uma área, que separa o catálogo entre estética automotiva e higienização de estofados.">
    <form className="mb-4 flex flex-wrap gap-2" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && await run("category_save", { name, segment }, `Categoria “${name.trim()}” criada.`)) setName(""); }}>
      <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="Nova categoria (ex.: Vitrificação)" aria-label="Nome da nova categoria" className="h-11 min-w-0 flex-1 basis-48" />
      <select value={segment} onChange={(e) => setSegment(e.target.value as CatalogSegment)} aria-label="Área da nova categoria" className="h-11 min-w-0 rounded-md border bg-white px-2 text-sm">{(Object.keys(segmentLabels) as CatalogSegment[]).map((k) => <option key={k} value={k}>{segmentLabels[k]}</option>)}</select>
      <Button type="submit" disabled={busy || !name.trim()} className="h-11 shrink-0"><Plus />Criar</Button>
    </form>
    <div className="space-y-4">{segments.map(({ seg, items }) => <div key={seg}>
    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">{segmentLabels[seg]}</h3>
    <ul className="divide-y rounded-xl border">
      {items.map((c, index) => <li key={c.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2">
        {editing?.id === c.id ? <form className="flex min-w-0 flex-1 basis-full gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run("category_save", { id: c.id, name: editing.name }, "Categoria renomeada. Os serviços dela foram atualizados.")) setEditing(null); }}>
          <Input autoFocus value={editing.name} onChange={(e) => setEditing({ id: c.id, name: e.target.value })} maxLength={100} aria-label="Novo nome da categoria" className="h-9 min-w-0 flex-1" />
          <Button size="icon-sm" type="submit" disabled={busy} aria-label="Salvar nome"><Check /></Button><Button size="icon-sm" variant="ghost" type="button" aria-label="Cancelar" onClick={() => setEditing(null)}><X /></Button>
        </form> : <>
          <div className="min-w-0 flex-1 basis-full sm:basis-0"><p className="truncate font-medium">{c.name}</p><p className="text-xs text-neutral-500">{c.services ? `${c.services} serviço(s)` : "Sem serviços ainda"}</p></div>
          <Button size="icon-sm" variant="ghost" disabled={busy || index === 0} aria-label={`Subir ${c.name}`} onClick={() => void run("category_move", { id: c.id, direction: "up" })}><ArrowUp /></Button>
          <Button size="icon-sm" variant="ghost" disabled={busy || index === items.length - 1} aria-label={`Descer ${c.name}`} onClick={() => void run("category_move", { id: c.id, direction: "down" })}><ArrowDown /></Button>
          <select value={c.segment ?? "automotiva"} disabled={busy} style={{ marginLeft: "auto" }} aria-label={`Área de ${c.name}`} title="Mudar de área" className="h-8 max-w-28 rounded-md border bg-white px-1 text-xs" onChange={(e) => void run("category_save", { id: c.id, name: c.name, segment: e.target.value }, `“${c.name}” agora está em ${segmentLabels[e.target.value as CatalogSegment]}.`)}>{(Object.keys(segmentLabels) as CatalogSegment[]).map((k) => <option key={k} value={k}>{k === "automotiva" ? "Automotiva" : "Estofados"}</option>)}</select>
          <Button size="icon-sm" variant="ghost" aria-label={`Renomear ${c.name}`} onClick={() => setEditing({ id: c.id, name: c.name })}><Pencil /></Button>
          <Button size="icon-sm" variant="ghost" disabled={busy || c.services > 0} title={c.services ? "Mova ou exclua os serviços desta categoria antes" : undefined} aria-label={`Excluir ${c.name}`} className="text-red-700" onClick={() => { if (window.confirm(`Excluir a categoria “${c.name}”?`)) void run("category_delete", { id: c.id }, "Categoria excluída."); }}><Trash2 /></Button>
        </>}
      </li>)}
      {items.length === 0 && <li className="px-3 py-4 text-center text-sm text-neutral-500">Nenhuma categoria nesta área.</li>}
    </ul></div>)}</div>
  </Panel>;
}

/** Catálogo para clientes: PDF a qualquer momento e, se ativado, uma página pública para enviar por link. */
export function CatalogSharePanel() {
  const { settings, reloadSettings } = useGestao();
  const [busy, setBusy] = useState(false), [copied, setCopied] = useState(false), [area, setArea] = useState<"" | CatalogSegment>("");
  const isPublic = Boolean(settings?.catalogPublic);
  const showPrices = settings?.catalogShowPrices !== false;
  const link = typeof window !== "undefined" ? new URL(sitePath(`/catalogo/${area ? `?area=${area}` : ""}`), window.location.origin).toString() : "";
  const pdf = (prices: boolean) => sitePath(`/documento/?tipo=catalogo${prices ? "" : "&precos=0"}${area ? `&area=${area}` : ""}`);
  async function save(data: Record<string, unknown>) {
    setBusy(true);
    try { await catalogCall("catalog_settings", data); await reloadSettings(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  const message = `Conheça os serviços${area ? ` de ${segmentLabels[area].toLowerCase()}` : ""} da ${settings?.tradeName || "MS AUTO DETAILS"}:\n${link}`;
  return <Panel title="Catálogo para clientes" description="Mostra somente serviços disponíveis e com preço definido, separados por categoria, com a descrição de cada um. O tempo estimado não aparece para o cliente.">
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Área do catálogo" className="grid grid-cols-3 gap-1 rounded-xl bg-neutral-100 p-1 text-sm">{([["", "Tudo"], ["automotiva", "Automotiva"], ["estofados", "Estofados"]] as const).map(([k, label]) => <button key={k} type="button" role="radio" aria-checked={area === k} onClick={() => setArea(k)} className={`min-h-10 rounded-lg px-2 font-medium ${area === k ? "bg-white shadow-sm" : "text-neutral-600"}`}>{label}</button>)}</div>
      <p className="-mt-2 text-xs text-neutral-500">{area ? `PDF e link mostram só ${segmentLabels[area].toLowerCase()}.` : "PDF e link mostram as duas áreas, cada uma com seu título."}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button asChild className="min-h-11 bg-primary text-white hover:bg-[#b8000d]"><a href={pdf(true)} target="_blank" rel="noopener"><FileText />Catálogo em PDF (com preços)</a></Button>
        <Button asChild variant="outline" className="min-h-11"><a href={pdf(false)} target="_blank" rel="noopener"><FileText />PDF sem preços</a></Button>
      </div>
      <div className="space-y-3 rounded-xl border p-3">
        <label className="flex items-start gap-3"><Checkbox checked={isPublic} disabled={busy} onCheckedChange={(c) => void save({ public: c === true })} className="mt-0.5" /><span><span className="block text-sm font-medium">Publicar catálogo por link</span><span className="block text-xs text-neutral-500">Qualquer pessoa com o link vê os serviços. Desligado, a página mostra “catálogo indisponível”.</span></span></label>
        <label className="flex items-start gap-3"><Checkbox checked={showPrices} disabled={busy} onCheckedChange={(c) => void save({ showPrices: c === true })} className="mt-0.5" /><span><span className="block text-sm font-medium">Mostrar preços no link</span><span className="block text-xs text-neutral-500">Desmarque para enviar só a lista de serviços e pedir que o cliente solicite um orçamento.</span></span></label>
        {isPublic && <div className="space-y-2">
          <div className="flex gap-2"><Input readOnly value={link} aria-label="Link do catálogo" className="min-w-0 flex-1 text-xs" /><Button variant="outline" onClick={async () => { await navigator.clipboard.writeText(link).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? <Check /> : <Copy />}{copied ? "Copiado" : "Copiar"}</Button></div>
          <div className="grid gap-2 sm:grid-cols-2"><Button asChild variant="outline"><a href={whatsappLink(message)} target="_blank" rel="noopener noreferrer"><MessageCircle />Enviar no WhatsApp</a></Button><Button asChild variant="outline"><a href={link} target="_blank" rel="noopener"><ExternalLink />Ver como o cliente vê</a></Button></div>
        </div>}
      </div>
    </div>
  </Panel>;
}
