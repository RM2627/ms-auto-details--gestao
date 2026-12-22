"use client";
/* eslint-disable @next/next/no-img-element -- fotos dos serviços vêm do Storage público */
import { useEffect, useState } from "react";
import { MessageCircle, Printer } from "lucide-react";
import { Brand } from "@/components/brand";
import { camelize, rpc } from "@/lib/api-client";
import { asSegment, groupBySegment, segmentLabels, type CatalogData, type CatalogSegment } from "@/lib/gestao";
import { serviceImageSrc } from "@/lib/service-art";

const money = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v / 100);

/** Catálogo público de serviços (só aparece se a MS ativar a publicação). */
export default function PublicCatalogPage() {
  const [data, setData] = useState<CatalogData | null>(null), [state, setState] = useState<"loading" | "off" | "error" | "ok">("loading");
  const [area, setArea] = useState<CatalogSegment | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setArea(asSegment(new URLSearchParams(window.location.search).get("area")));
    read(); window.addEventListener("popstate", read); return () => window.removeEventListener("popstate", read);
  }, []);
  function chooseArea(next: CatalogSegment | null) {
    const url = new URL(window.location.href); if (next) url.searchParams.set("area", next); else url.searchParams.delete("area");
    window.history.pushState(null, "", url); setArea(next); window.scrollTo({ top: 0 });
  }
  useEffect(() => {
    if (area === undefined) return;
    let active = true;
    rpc("ms_public_catalog", area ? { p_area: area } : {}, false).then((result) => { if (!active) return; if (!result) { setState("off"); return; } const d = camelize(result) as CatalogData; setData(d); setState("ok"); document.title = `${area ? segmentLabels[area] : "Serviços"} — ${d.company?.tradeName || "MS AUTO DETAILS"}`; }).catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, [area]);
  if (state !== "ok" || !data) return <main className="grid min-h-screen place-items-center bg-neutral-950 p-5"><section className="max-w-md rounded-2xl bg-white p-7 text-center"><Brand tone="light" size="md" /><p role={state === "loading" ? "status" : "alert"} className="mt-4 text-neutral-700">{state === "loading" ? "Carregando catálogo…" : state === "off" ? "O catálogo não está disponível no momento. Fale com a MS AUTO DETAILS." : "Não foi possível carregar o catálogo agora. Tente novamente."}</p></section></main>;
  const company = data.company, digits = (company?.contact || "").replace(/\D/g, "");
  const wa = digits.length >= 10 ? `https://wa.me/${digits.length <= 11 ? `55${digits}` : digits}` : "";
  return <main className="min-h-screen bg-neutral-950 px-3 py-6 text-neutral-900 sm:px-4 sm:py-10 print:bg-white print:p-0">
    <article className="mx-auto max-w-3xl overflow-hidden rounded-3xl bg-white shadow-2xl print:max-w-none print:rounded-none print:shadow-none">
      <header className="relative overflow-hidden bg-black px-6 pb-7 pt-8 text-white">
        <div className="absolute inset-y-0 right-0 w-28 translate-x-10 -skew-x-[18deg] bg-[#d9000f]" aria-hidden />
        <div className="relative flex flex-wrap items-end justify-between gap-4 pr-10"><Brand name={company?.tradeName} size="md" /><div className="text-right"><p className="text-[11px] uppercase tracking-[.25em] text-neutral-400">Catálogo de serviços</p>{area && <p className="mt-1 font-semibold">{segmentLabels[area]}</p>}{company?.instagram && <p className="mt-1 text-sm text-neutral-300">{company.instagram}</p>}</div></div>
      </header>
      <div className="h-1 bg-[#d9000f]" />
      <div className="sticky top-0 z-10 border-b bg-white/95 backdrop-blur print:hidden">
        <div role="tablist" aria-label="Área" className="flex gap-1 px-4 pt-3">{([[null, "Tudo"], ["automotiva", segmentLabels.automotiva], ["estofados", segmentLabels.estofados]] as const).map(([k, label]) => <button key={label} type="button" role="tab" aria-selected={(area ?? null) === k} onClick={() => chooseArea(k)} className={`min-h-10 rounded-full px-3 text-sm font-semibold ${(area ?? null) === k ? "bg-neutral-950 text-white" : "text-neutral-600 hover:bg-neutral-100"}`}>{label}</button>)}</div>
        <nav aria-label="Categorias" className="flex gap-2 overflow-x-auto px-4 py-3">{data.categories.map((c, i) => <a key={c.name} href={`#cat-${i}`} className="shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium hover:border-neutral-950">{c.name}</a>)}</nav>
      </div>
      <div className="space-y-8 p-5 sm:p-8">
        {data.categories.length === 0 && <p className="text-center text-neutral-500">Nenhum serviço publicado {area ? "nesta área " : ""}ainda.</p>}
        {(data.packages?.length ?? 0) > 0 && <section><h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><span className="h-5 w-1.5 rounded bg-[#d9000f]" />Pacotes</h2>
          <ul className="grid gap-3 sm:grid-cols-2">{data.packages!.map((p) => <li key={p.id} className="break-inside-avoid rounded-2xl border-2 border-neutral-950 p-4">
            <p className="font-bold">{p.name}</p>
            <p className="mt-1 text-sm text-neutral-700">Inclui: {p.items.map((i) => i.quantity > 1 ? `${i.quantity}× ${i.name}` : i.name).join(" + ")}</p>
            {p.description && <p className="mt-1 text-sm text-neutral-500">{p.description}</p>}
            {data.showPrices && p.priceCents != null && <p className="mt-2 text-xl font-black tabular-nums">{money(p.priceCents)}{p.separateCents != null && p.separateCents > p.priceCents && <span className="ml-2 text-sm font-normal text-neutral-500">separado <s>{money(p.separateCents)}</s></span>}</p>}
            {data.showPrices && p.automotive && p.priceSuvCents != null && p.pricePickupCents != null && <p className="text-xs text-neutral-500 tabular-nums">SUV {money(p.priceSuvCents)} · Caminhonete {money(p.pricePickupCents)}</p>}
          </li>)}</ul></section>}
        {groupBySegment(data.categories).map((g) => <div key={g.segment} className="space-y-8">
          {!area && <h2 className="border-b-2 border-neutral-950 pb-2 text-xl font-black uppercase tracking-wide">{segmentLabels[g.segment]}</h2>}
          {area && <h2 className="sr-only">{segmentLabels[g.segment]}</h2>}
          {g.categories.map((c) => { const i = data.categories.indexOf(c); return <section key={c.name} id={`cat-${i}`} className="scroll-mt-32"><h3 className="mb-3 flex items-center gap-2 text-lg font-bold"><span className="h-5 w-1.5 rounded bg-[#d9000f]" />{c.name}</h3>
          <ul className="divide-y rounded-2xl border">{c.services.map((s) => <li key={s.name} className="flex gap-4 p-4 break-inside-avoid"><img src={serviceImageSrc(s, c.name, c.segment)} alt={s.name} loading="lazy" className="h-24 w-32 shrink-0 rounded-xl object-cover sm:h-28 sm:w-[9.25rem]" /><div className="flex min-w-0 flex-1 flex-col justify-between gap-2 sm:flex-row sm:items-start"><div className="min-w-0"><p className="font-semibold">{s.name}</p>{s.description && <p className="mt-1 text-sm leading-6 text-neutral-600">{s.description}</p>}</div>{data.showPrices && s.priceCents != null && <div className="shrink-0 sm:text-right"><p className="text-lg font-bold tabular-nums">{money(s.priceCents)}</p>{s.priceSuvCents != null && s.pricePickupCents != null && (s.priceSuvCents !== s.priceCents || s.pricePickupCents !== s.priceCents) && <p className="text-xs text-neutral-500 tabular-nums">SUV {money(s.priceSuvCents)}<br className="max-sm:hidden" /><span className="sm:hidden"> · </span>Caminhonete {money(s.pricePickupCents)}</p>}</div>}</div></li>)}</ul>
        </section>; })}
        </div>)}
        <div className="flex flex-wrap justify-center gap-2 print:hidden">{wa && <a href={`${wa}?text=${encodeURIComponent("Olá! Vi o catálogo de serviços e gostaria de um orçamento.")}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#d9000f] px-4 font-semibold text-white"><MessageCircle className="size-4" />Pedir orçamento</a>}<button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 font-medium"><Printer className="size-4" />Salvar PDF</button></div>
        <p className="text-center text-xs leading-5 text-neutral-500">{data.showPrices ? "Valores por unidade de serviço." : "Solicite um orçamento para receber os valores."}{company?.contact ? ` Contato: ${company.contact}.` : ""}</p>
      </div>
    </article>
  </main>;
}
