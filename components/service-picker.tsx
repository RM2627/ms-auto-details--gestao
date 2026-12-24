"use client";
/* eslint-disable @next/next/no-img-element -- fotos dos serviços vêm do Storage público */
/* Seletor de serviços do catálogo para orçamentos: busca, filtro por área, agrupamento por categoria,
   foto, descrição e preço. Permite adicionar vários serviços sem fechar. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Package, Plus, Search, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/kit";
import { catalogCall, segmentLabels, type CatalogSegment, type ServiceCategory } from "@/lib/gestao";
import { serviceImageSrc } from "@/lib/service-art";
import { groupServices, type Service } from "@/lib/service-catalog";
import { packageIncludes, type ServicePackage } from "@/lib/sales";

const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function ServicePicker({ services, onAdd, addedCount, disabled = false, loading = false, priceOf = (s) => s.priceCents, packages = [], packagePrice, onAddPackage, packageCount }: {
  services: Service[];
  onAdd: (service: Service) => void;
  /** Preço no porte escolhido (SUV e caminhonete podem custar mais). */
  priceOf?: (service: Service) => number | null;
  packages?: ServicePackage[];
  packagePrice?: (pkg: ServicePackage) => number | null;
  onAddPackage?: (pkg: ServicePackage) => void;
  packageCount?: (packageId: number) => number;
  /** Quantas vezes cada serviço já está no orçamento (por id). */
  addedCount: (serviceId: number) => number;
  disabled?: boolean;
  loading?: boolean;
}) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [segment, setSegment] = useState<CatalogSegment | "todos">("todos");
  const [categories, setCategories] = useState<ServiceCategory[] | null>(null), [flash, setFlash] = useState<number | null>(null);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open || categories) return;
    let alive = true;
    catalogCall<ServiceCategory[]>("categories").then((rows) => { if (alive) setCategories(rows); }, () => { if (alive) setCategories([]); });
    return () => { alive = false; };
  }, [open, categories]);
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 900); return () => clearTimeout(t); }, [flash]);

  const active = useMemo(() => services.filter((s) => s.active !== false), [services]);
  const segmentOf = useMemo(() => new Map((categories ?? []).map((c) => [c.name, c.segment] as const)), [categories]);
  const segments = useMemo(() => [...new Set(active.map((s) => segmentOf.get(s.category)).filter(Boolean))] as CatalogSegment[], [active, segmentOf]);
  const groups = useMemo(() => {
    const q = normalize(query.trim());
    const rows = active.filter((s) => (segment === "todos" || segmentOf.get(s.category) === segment) && (!q || normalize(`${s.name} ${s.category} ${s.description ?? ""}`).includes(q)));
    const order = categories?.length ? [...categories].sort((a, b) => (a.segment === "automotiva" ? 0 : 1) - (b.segment === "automotiva" ? 0 : 1) || a.position - b.position).map((c) => c.name) : undefined;
    return groupServices(rows, order);
  }, [active, query, segment, segmentOf, categories]);
  const shownPackages = useMemo(() => {
    const q = normalize(query.trim());
    return packages.filter((p) => (segment === "todos" || (segment === "automotiva") === p.automotive) && (!q || normalize(`${p.name} ${p.description} ${packageIncludes(p)} pacote`).includes(q)));
  }, [packages, query, segment]);
  const total = groups.reduce((n, g) => n + g.services.length, 0) + shownPackages.length;
  const addedTotal = active.reduce((n, s) => n + addedCount(s.id), 0) + packages.reduce((n, p) => n + (packageCount?.(p.id) ?? 0), 0);

  return <>
    <button type="button" disabled={disabled || loading} onClick={() => setOpen(true)}
      className="group flex w-full items-center gap-3 rounded-2xl border-2 border-dashed border-red-200 bg-red-50/50 p-4 text-left transition hover:border-red-300 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-white shadow-sm transition group-hover:scale-105"><Plus className="size-5" /></span>
      <span className="min-w-0 flex-1"><span className="block font-semibold text-neutral-900">{loading ? "Carregando serviços..." : "Adicionar serviço do catálogo"}</span><span className="block text-sm text-neutral-500">Busque pelo nome, filtre pela área e toque para adicionar</span></span>
      <Search className="size-5 shrink-0 text-red-700/60" />
    </button>
    <Modal open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQuery(""); }} title="Escolher serviços" description="Toque em um serviço para adicionar. Pode escolher vários." wide>
      <div className="-mx-5 -mt-4 space-y-3 border-b border-neutral-100 bg-white px-5 pb-3 pt-4 sm:sticky sm:top-[-1rem] sm:z-10">
        <div className="relative"><Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
          <Input ref={search} autoFocus aria-label="Buscar serviço" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar: lavagem, sofá, polimento..." className="h-12 rounded-xl bg-neutral-50 pl-10 pr-10 text-base" />
          {query && <button type="button" aria-label="Limpar busca" onClick={() => { setQuery(""); search.current?.focus(); }} className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-neutral-500 hover:bg-neutral-200"><X className="size-4" /></button>}
        </div>
        {segments.length > 1 && <div className="flex gap-2 overflow-x-auto pb-0.5" role="radiogroup" aria-label="Área">
          {(["todos", ...segments] as const).map((s) => <button key={s} type="button" role="radio" aria-checked={segment === s} onClick={() => setSegment(s)}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${segment === s ? "border-neutral-950 bg-neutral-950 text-white" : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"}`}>{s === "todos" ? "Todos" : segmentLabels[s]}</button>)}
        </div>}
      </div>
      <div className="space-y-5 pt-4">
        {total === 0 && <div className="py-10 text-center text-sm text-neutral-500"><Sparkles className="mx-auto mb-2 size-6 text-neutral-300" />{query ? `Nenhum serviço encontrado para “${query}”.` : "Nenhum serviço ativo no catálogo."}<p className="mt-1 text-xs">Para algo fora do catálogo, feche e use “Adicionar item avulso”.</p></div>}
        {shownPackages.length > 0 && <section>
          <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-red-700"><Package className="size-3.5" />Pacotes<span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal">{shownPackages.length}</span></h3>
          <ul className="grid gap-2 sm:grid-cols-2">{shownPackages.map((p) => {
            const count = packageCount?.(p.id) ?? 0, price = packagePrice?.(p) ?? p.priceCents, justAdded = flash === -p.id;
            return <li key={p.id}><button type="button" disabled={price === null} onClick={() => { onAddPackage?.(p); setFlash(-p.id); }}
              className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition active:scale-[.99] disabled:opacity-55 ${justAdded ? "border-emerald-400 bg-emerald-50" : count ? "border-red-200 bg-red-50/40" : "border-red-100 bg-gradient-to-br from-red-50/70 to-white hover:border-red-200 hover:shadow-sm"}`}>
              <span className="grid h-14 w-[4.75rem] shrink-0 place-items-center rounded-lg bg-neutral-950 text-white"><Package className="size-6" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium leading-snug text-neutral-900">{p.name}</span>
                <span className="mt-0.5 block line-clamp-2 text-xs text-neutral-500">{packageIncludes(p)}</span>
                {price !== null && <span className="mt-1 block text-sm font-semibold text-neutral-950">{brl(price)}</span>}
              </span>
              <span className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold transition ${justAdded ? "bg-emerald-600 text-white" : count ? "bg-primary text-white" : "bg-neutral-100 text-neutral-500"}`} aria-hidden="true">{justAdded ? <Check className="size-4" /> : count ? `${count}×` : <Plus className="size-4" />}</span>
            </button></li>;
          })}</ul>
        </section>}
        {groups.map((g) => <section key={g.name}>
          <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">{g.name}<span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal">{g.services.length}</span></h3>
          <ul className="grid gap-2 sm:grid-cols-2">{g.services.map((s) => {
            const count = addedCount(s.id), price = priceOf(s), priced = price !== null, justAdded = flash === s.id;
            return <li key={s.id}><button type="button" disabled={!priced} onClick={() => { onAdd(s); setFlash(s.id); }}
              className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-55 ${justAdded ? "border-emerald-400 bg-emerald-50" : count ? "border-red-200 bg-red-50/40 hover:border-red-300" : "border-neutral-200 bg-white hover:border-neutral-300 hover:shadow-sm"}`}>
              <img src={serviceImageSrc(s, s.category, segmentOf.get(s.category))} alt="" loading="lazy" className="h-14 w-[4.75rem] shrink-0 rounded-lg object-cover" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium leading-snug text-neutral-900">{s.name}</span>
                {s.description && <span className="mt-0.5 block line-clamp-1 text-xs text-neutral-500">{s.description}</span>}
                <span className={`mt-1 block text-sm ${priced ? "font-semibold text-neutral-950" : "text-amber-700"}`}>{priced ? brl(price!) : "Preço a definir no catálogo"}</span>
              </span>
              <span className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold transition ${justAdded ? "bg-emerald-600 text-white" : count ? "bg-primary text-white" : "bg-neutral-100 text-neutral-500"}`} aria-hidden="true">{justAdded ? <Check className="size-4" /> : count ? `${count}×` : <Plus className="size-4" />}</span>
            </button></li>;
          })}</ul>
        </section>)}
      </div>
      <div className="sticky bottom-[-1rem] -mx-5 -mb-4 mt-5 border-t border-neutral-100 bg-white/95 px-5 py-3 backdrop-blur">
        <Button type="button" className="min-h-11 w-full bg-primary text-white hover:bg-[#b8000d]" onClick={() => { setOpen(false); setQuery(""); }}><Check />{addedTotal ? `Concluir · ${addedTotal} ${addedTotal === 1 ? "item" : "itens"} no orçamento` : "Concluir"}</Button>
      </div>
    </Modal>
  </>;
}
