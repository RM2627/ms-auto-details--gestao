"use client";
/* eslint-disable @next/next/no-img-element -- fotos dos serviços vêm do Storage público */

import { useRef, useState, type FormEvent } from "react";
import { ImagePlus, LoaderCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Segmented, useLoad } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { CatalogSharePanel, CategoryManager } from "@/components/catalog-tools";
import { catalogCall, removeServiceImage, serviceImageUrl, uploadServiceImage, type ServiceCategory } from "@/lib/gestao";
import { serviceImageSrc } from "@/lib/service-art";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { groupServices, initialServiceCategories, serviceInput, type Service } from "@/lib/service-catalog";
import { parseMoneyInput } from "@/lib/quote-calculator";
import { apiFetch } from "@/lib/api-client";
import { PackageManager, ServiceExtrasFields, usePricing } from "@/components/sales";
import { ClubManager } from "@/components/loyalty";
import { salesCall, servicePriceFor } from "@/lib/sales";

function brl(cents: number) { return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100); }

async function requestCatalog(method: string, body?: object) {
  const response = await apiFetch("/api/services", { method, cache: "no-store", ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Não foi possível carregar os serviços.");
  return result;
}

export async function loadServiceCatalog(): Promise<Service[]> {
  const catalog = await requestCatalog("GET");
  return catalog.initialized ? catalog.services : (await requestCatalog("POST", { action: "initialize" })).services;
}

export function ServiceForm({ service, categories, segmentOf = {}, onSaved, onCancel }: { service: Service | null; categories: string[]; segmentOf?: Record<string, string>; onSaved: () => Promise<void>; onCancel: () => void }) {
  const pricing = usePricing().data;
  const cents = (value?: number | null) => value == null ? "" : (value / 100).toFixed(2).replace(".", ",");
  const [extras, setExtras] = useState({ suv: cents(service?.priceSuvCents), pickup: cents(service?.pricePickupCents), returnDays: service?.returnDays ? String(service.returnDays) : "" });
  const [name, setName] = useState(service?.name ?? "");
  const [category, setCategory] = useState(service?.category ?? categories[0] ?? initialServiceCategories[0].name);
  const [newCategory, setNewCategory] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null), [removeImage, setRemoveImage] = useState(false);
  const [preview, setPreview] = useState(service?.imagePath ? serviceImageUrl(service.imagePath) : "");
  const imageInput = useRef<HTMLInputElement>(null);
  const [price, setPrice] = useState(service?.priceCents == null ? "" : (service.priceCents / 100).toFixed(2).replace(".", ","));
  const [description, setDescription] = useState(service?.description ?? "");
  const [minutes, setMinutes] = useState(service?.estimatedMinutes ? String(service.estimatedMinutes) : "");
  const [active, setActive] = useState(service?.active !== false);
  const [notes, setNotes] = useState(service?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError("");
    try {
      const data = serviceInput({ name, category, priceCents: parseMoneyInput(price) });
      if (minutes && (!/^\d+$/.test(minutes) || Number(minutes) < 5 || Number(minutes) > 2880)) throw new Error("Informe o tempo estimado em minutos (5 a 2.880).");
      const saved = await requestCatalog(service ? "PATCH" : "POST", { ...(service ? { id: service.id } : {}), data: { ...data, description: description.trim(), estimatedMinutes: minutes, active, notes: notes.trim() } });
      const id = service?.id ?? Number(saved?.record?.id);
      if (id) await salesCall("service_extras", { id, priceSuvCents: extras.suv.trim() ? String(parseMoneyInput(extras.suv)) : "", pricePickupCents: extras.pickup.trim() ? String(parseMoneyInput(extras.pickup)) : "", returnDays: extras.returnDays.trim() });
      if (imageFile && id) await uploadServiceImage(id, imageFile);
      else if (removeImage && service?.imagePath) await removeServiceImage(service.id);
      await onSaved();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Não foi possível salvar o serviço."); }
    finally { setSaving(false); }
  }
  return <form onSubmit={submit} className="space-y-5">
    <fieldset disabled={saving} className="space-y-4">
      <div className="space-y-2"><Label htmlFor="service-name">Nome do serviço</Label><Input id="service-name" required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Lavagem completa" /></div>
      <div className="space-y-2"><Label htmlFor="service-category">Categoria</Label>{newCategory ? <div className="flex gap-2"><Input id="service-category" required autoFocus maxLength={100} value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Nome da nova categoria" className="min-w-0 flex-1" /><Button type="button" variant="ghost" onClick={() => { setNewCategory(false); setCategory(service?.category ?? categories[0] ?? ""); }}>Escolher existente</Button></div>
        : <select id="service-category" required className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm" value={categories.includes(category) ? category : ""} onChange={(event) => { if (event.target.value === "__nova__") { setNewCategory(true); setCategory(""); } else setCategory(event.target.value); }}>{!categories.includes(category) && <option value="" disabled>Selecione</option>}{categories.map((item) => <option key={item} value={item}>{item}</option>)}<option value="__nova__">+ Nova categoria…</option></select>}
        <p className="text-xs text-neutral-500">{newCategory ? "A categoria é criada junto com o serviço e fica disponível para os próximos." : "Gerencie a lista em Categorias."}</p></div>
      <div className="space-y-2"><Label htmlFor="service-price">Preço fixo por unidade (R$)</Label><Input id="service-price" required inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} placeholder="Informe o seu preço" /></div>
      <ServiceExtrasFields value={extras} onChange={setExtras} automotive={(segmentOf[category] ?? "automotiva") === "automotiva"} settings={pricing?.settings ?? null} />
      <div className="space-y-2"><Label>Foto do serviço (opcional)</Label>
        <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; setImageFile(file); setRemoveImage(false); setPreview(URL.createObjectURL(file)); event.target.value = ""; }} />
        <div className="flex items-center gap-3">{preview ? <img src={preview} alt="Foto do serviço" className="size-20 shrink-0 rounded-xl border object-cover" /> : <div className="grid size-20 shrink-0 place-items-center rounded-xl border border-dashed text-xs text-neutral-400">Sem foto</div>}
          <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" onClick={() => imageInput.current?.click()}><ImagePlus />{preview ? "Trocar foto" : "Adicionar foto"}</Button>{preview && <Button type="button" variant="ghost" size="sm" className="text-red-700" onClick={() => { setImageFile(null); setRemoveImage(true); setPreview(""); }}><Trash2 />Remover</Button>}</div></div>
        <p className="text-xs text-neutral-500">Aparece no catálogo para clientes. A foto é reduzida automaticamente.</p></div>
      <div className="space-y-2"><Label htmlFor="service-description">Descrição para o cliente (opcional)</Label><Textarea id="service-description" maxLength={1000} rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="O que está incluído. Entra automaticamente no orçamento." /></div>
      <div className="grid grid-cols-2 gap-3"><div className="space-y-2"><Label htmlFor="service-minutes">Tempo estimado (min)</Label><Input id="service-minutes" inputMode="numeric" value={minutes} onChange={(event) => setMinutes(event.target.value)} placeholder="Ex.: 120" /></div><label className="flex items-end gap-2 pb-2 text-sm"><Checkbox checked={active} onCheckedChange={(c) => setActive(c === true)} />Disponível para orçamentos</label></div>
      <div className="space-y-2"><Label htmlFor="service-notes">Observações internas (opcional)</Label><Input id="service-notes" maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} /></div>
      <p className="text-sm leading-6 text-neutral-500">O tempo estimado sugere a duração na agenda. Este valor será usado nos novos orçamentos. Deslocamento, adicionais e descontos continuam separados. Orçamentos já salvos não mudam.</p>
    </fieldset>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <DialogFooter><Button type="button" variant="outline" disabled={saving} onClick={onCancel}>Voltar</Button><Button type="submit" disabled={saving}>{saving && <LoaderCircle className="animate-spin" />}{saving ? "Salvando..." : "Salvar serviço"}</Button></DialogFooter>
  </form>;
}

export function ServiceCatalog({ services, loading, error, onReload }: { services: Service[]; loading: boolean; error: string; onReload: () => Promise<void> }) {
  const { revision, bump } = useGestao();
  const [tab, setTab] = useState<"servicos" | "pacotes" | "clube" | "categorias" | "catalogo">("servicos");
  const pricing = usePricing().data;
  const cats = useLoad(() => catalogCall<ServiceCategory[]>("categories"), [revision, services.length, services.map((s) => s.category).join("|")]);
  // Automotivos primeiro (lavagens e extras do carro juntos), depois estofados, cada grupo na ordem das categorias.
  const categoryNames = [...(cats.data ?? [])].sort((a, b) => (a.segment === "automotiva" ? 0 : 1) - (b.segment === "automotiva" ? 0 : 1) || a.position - b.position || a.name.localeCompare(b.name)).map((c) => c.name);
  const [editing, setEditing] = useState<Service | null | undefined>();
  const [removing, setRemoving] = useState<Service | null>(null);
  const [saving, setSaving] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const [notice, setNotice] = useState("");
  const categories = categoryNames.length ? categoryNames : [...new Set([...initialServiceCategories.map((item) => item.name), ...services.map((item) => item.category)])];

  async function remove() {
    if (!removing || saving) return;
    setSaving(true); setRemoveError("");
    try {
      await requestCatalog("DELETE", { id: removing.id });
      setRemoving(null); setNotice("Serviço removido. Os orçamentos anteriores foram preservados.");
      await onReload();
    } catch (caught) { setRemoveError(caught instanceof Error ? caught.message : "Não foi possível remover."); }
    finally { setSaving(false); }
  }

  return <div className="space-y-6">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="mb-1 text-sm font-medium text-red-700">Controle da MS</p><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Serviços</h1><p className="mt-1 text-sm leading-6 text-neutral-500">Catálogo usado nos orçamentos e nas OS: preço base, descrição para o cliente, tempo estimado e disponibilidade.</p></div><Button disabled={loading || Boolean(error)} onClick={() => { setNotice(""); setEditing(null); }}><Plus />Novo serviço</Button></div>
    <Segmented label="Seções do catálogo" value={tab} onChange={setTab} options={[{ value: "servicos", label: `Serviços ${services.length}` }, { value: "pacotes", label: "Pacotes" }, { value: "clube", label: "Clube" }, { value: "categorias", label: `Categorias ${categoryNames.length}` }, { value: "catalogo", label: "Catálogo / PDF" }]} />
    {tab === "categorias" && <CategoryManager categories={cats.data ?? []} onChanged={async () => { await cats.reload(); await onReload(); bump(); }} />}
    {tab === "catalogo" && <CatalogSharePanel />}
    {tab === "pacotes" && <PackageManager services={services} />}
    {tab === "clube" && <ClubManager />}
    {tab === "servicos" && <>
    {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
    {error ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"><span>{error}</span><Button variant="outline" onClick={() => void onReload()}>Tentar novamente</Button></div>
      : loading ? <p role="status" className="py-12 text-center text-neutral-500">Carregando serviços...</p>
        : services.length === 0 ? <p className="rounded-xl border border-dashed border-neutral-300 p-8 text-center text-neutral-500">Nenhum serviço cadastrado. Use Novo serviço para começar.</p>
          : <>
            {services.some((service) => service.priceCents === null) && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">Seus serviços anteriores estão aqui. Defina os preços para selecioná-los nos orçamentos. Nenhum valor foi presumido.</p>}
            {groupServices(services, categoryNames.length ? categoryNames : undefined).map((group) => <section key={group.name} className="space-y-3"><h2 className="text-lg font-semibold">{group.name}</h2><div className="grid gap-3 xl:grid-cols-2">{group.services.map((service) => <article key={service.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white p-4"><img src={serviceImageSrc(service)} alt="" title={service.imagePath ? "Foto do serviço" : "Ilustração padrão (adicione uma foto para substituir)"} loading="lazy" className="h-14 w-[4.75rem] shrink-0 rounded-lg border object-cover" /><div className="min-w-0 flex-1 basis-44"><h3 className="break-words font-medium">{service.name}</h3><p className={`mt-1 text-sm ${service.priceCents === null ? "text-amber-700" : "font-semibold text-neutral-950"}`}>{service.priceCents === null ? "Preço a definir" : `${brl(service.priceCents)} por unidade`}{service.estimatedMinutes ? <span className="font-normal text-neutral-500"> · ~{service.estimatedMinutes >= 60 ? `${Math.floor(service.estimatedMinutes / 60)}h${service.estimatedMinutes % 60 ? String(service.estimatedMinutes % 60).padStart(2, "0") : ""}` : `${service.estimatedMinutes} min`}</span> : null}{service.active === false && <span className="ml-2 rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-500">Indisponível</span>}</p>{pricing && service.priceCents !== null && (pricing.segments[service.category] ?? "automotiva") === "automotiva" && <p className="mt-0.5 text-xs text-neutral-500">SUV {brl(servicePriceFor(service, "suv", pricing)!)} · Caminhonete {brl(servicePriceFor(service, "caminhonete", pricing)!)}</p>}{service.returnDays ? <p className="mt-0.5 text-xs text-neutral-500">Lembrar o cliente em {service.returnDays} dias</p> : null}{service.description && <p className="mt-1 line-clamp-2 text-xs text-neutral-500">{service.description}</p>}</div><div className="flex gap-2"><Button variant="outline" size="sm" aria-label={`Editar ${service.name}`} onClick={() => { setNotice(""); setEditing(service); }}><Pencil />{service.priceCents === null ? "Definir preço" : "Editar"}</Button><Button variant="ghost" size="icon" aria-label={`Remover ${service.name}`} className="text-neutral-500 hover:text-red-700" onClick={() => { setRemoveError(""); setRemoving(service); }}><Trash2 /></Button></div></article>)}</div></section>)}
          </>}
    </>}
    <Dialog open={editing !== undefined} onOpenChange={(open) => { if (!open) setEditing(undefined); }}><DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl"><DialogHeader><DialogTitle>{editing ? "Editar serviço" : "Novo serviço"}</DialogTitle><DialogDescription>Defina o valor base para os próximos orçamentos.</DialogDescription></DialogHeader>{editing !== undefined && <ServiceForm key={editing?.id ?? "new"} service={editing} categories={categories} segmentOf={Object.fromEntries((cats.data ?? []).map((c) => [c.name, c.segment]))} onCancel={() => setEditing(undefined)} onSaved={async () => { setEditing(undefined); setNotice("Serviço salvo. O novo preço está disponível para os próximos orçamentos."); await onReload(); }} />}</DialogContent></Dialog>
    <AlertDialog open={Boolean(removing)} onOpenChange={(open) => { if (!open && !saving) setRemoving(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remover {removing?.name}?</AlertDialogTitle><AlertDialogDescription>O serviço deixará de aparecer na seleção de novos orçamentos. Os orçamentos já salvos, seus valores e agendamentos não serão alterados.</AlertDialogDescription></AlertDialogHeader>{removeError && <p role="alert" className="text-sm text-red-700">{removeError}</p>}<AlertDialogFooter><AlertDialogCancel disabled={saving}>Voltar</AlertDialogCancel><Button variant="destructive" disabled={saving} onClick={() => void remove()}>{saving ? "Removendo..." : "Remover serviço"}</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
