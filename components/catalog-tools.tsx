"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Copy, ExternalLink, FileText, MessageCircle, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Panel } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { catalogCall, errorMessage, whatsappLink, type ServiceCategory } from "@/lib/gestao";
import { sitePath } from "@/lib/site-path";

/** Categorias próprias: criadas aqui ficam disponíveis na hora para os serviços. */
export function CategoryManager({ categories, onChanged }: { categories: ServiceCategory[]; onChanged: () => Promise<void> | void }) {
  const [name, setName] = useState(""), [editing, setEditing] = useState<{ id: number; name: string } | null>(null), [busy, setBusy] = useState(false);
  async function run(action: string, data: Record<string, unknown>, message?: string) {
    setBusy(true);
    try { await catalogCall(action, data); if (message) toast.success(message); await onChanged(); return true; }
    catch (e) { toast.error(errorMessage(e)); return false; } finally { setBusy(false); }
  }
  return <Panel title="Categorias" description="Crie, renomeie e ordene. Uma categoria nova já aparece para escolher nos serviços.">
    <form className="mb-4 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && await run("category_save", { name }, `Categoria “${name.trim()}” criada.`)) setName(""); }}>
      <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="Nova categoria (ex.: Vitrificação)" aria-label="Nome da nova categoria" className="h-11 min-w-0 flex-1" />
      <Button type="submit" disabled={busy || !name.trim()} className="h-11 shrink-0"><Plus />Criar</Button>
    </form>
    <ul className="divide-y rounded-xl border">
      {categories.map((c, index) => <li key={c.id} className="flex items-center gap-2 px-3 py-2">
        {editing?.id === c.id ? <form className="flex min-w-0 flex-1 gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run("category_save", { id: c.id, name: editing.name }, "Categoria renomeada. Os serviços dela foram atualizados.")) setEditing(null); }}>
          <Input autoFocus value={editing.name} onChange={(e) => setEditing({ id: c.id, name: e.target.value })} maxLength={100} aria-label="Novo nome da categoria" className="h-9 min-w-0 flex-1" />
          <Button size="icon-sm" type="submit" disabled={busy} aria-label="Salvar nome"><Check /></Button><Button size="icon-sm" variant="ghost" type="button" aria-label="Cancelar" onClick={() => setEditing(null)}><X /></Button>
        </form> : <>
          <div className="min-w-0 flex-1"><p className="truncate font-medium">{c.name}</p><p className="text-xs text-neutral-500">{c.services ? `${c.services} serviço(s)` : "Sem serviços ainda"}</p></div>
          <Button size="icon-sm" variant="ghost" disabled={busy || index === 0} aria-label={`Subir ${c.name}`} onClick={() => void run("category_move", { id: c.id, direction: "up" })}><ArrowUp /></Button>
          <Button size="icon-sm" variant="ghost" disabled={busy || index === categories.length - 1} aria-label={`Descer ${c.name}`} onClick={() => void run("category_move", { id: c.id, direction: "down" })}><ArrowDown /></Button>
          <Button size="icon-sm" variant="ghost" aria-label={`Renomear ${c.name}`} onClick={() => setEditing({ id: c.id, name: c.name })}><Pencil /></Button>
          <Button size="icon-sm" variant="ghost" disabled={busy || c.services > 0} title={c.services ? "Mova ou exclua os serviços desta categoria antes" : undefined} aria-label={`Excluir ${c.name}`} className="text-red-700" onClick={() => { if (window.confirm(`Excluir a categoria “${c.name}”?`)) void run("category_delete", { id: c.id }, "Categoria excluída."); }}><Trash2 /></Button>
        </>}
      </li>)}
      {categories.length === 0 && <li className="px-3 py-4 text-center text-sm text-neutral-500">Nenhuma categoria ainda.</li>}
    </ul>
  </Panel>;
}

/** Catálogo para clientes: PDF a qualquer momento e, se ativado, uma página pública para enviar por link. */
export function CatalogSharePanel() {
  const { settings, reloadSettings } = useGestao();
  const [busy, setBusy] = useState(false), [copied, setCopied] = useState(false);
  const isPublic = Boolean(settings?.catalogPublic);
  const showPrices = settings?.catalogShowPrices !== false;
  const link = typeof window !== "undefined" ? new URL(sitePath("/catalogo/"), window.location.origin).toString() : "";
  async function save(data: Record<string, unknown>) {
    setBusy(true);
    try { await catalogCall("catalog_settings", data); await reloadSettings(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  const message = `Conheça os serviços da ${settings?.tradeName || "MS AUTO DETAILS"}:\n${link}`;
  return <Panel title="Catálogo para clientes" description="Mostra somente serviços disponíveis e com preço definido, separados por categoria, com a descrição de cada um.">
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2">
        <Button asChild className="min-h-11 bg-primary text-white hover:bg-[#b8000d]"><a href={sitePath("/documento/?tipo=catalogo")} target="_blank" rel="noopener"><FileText />Catálogo em PDF (com preços)</a></Button>
        <Button asChild variant="outline" className="min-h-11"><a href={sitePath("/documento/?tipo=catalogo&precos=0")} target="_blank" rel="noopener"><FileText />PDF sem preços</a></Button>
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
