"use client";
import { useEffect, useState } from "react";
import { Clock3, MessageCircle, Printer } from "lucide-react";
import { Brand } from "@/components/brand";
import { camelize, rpc } from "@/lib/api-client";
import type { CatalogData } from "@/lib/gestao";

const money = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v / 100);
const duration = (m?: number | null) => !m ? "" : m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}` : `${m} min`;

/** Catálogo público de serviços (só aparece se a MS ativar a publicação). */
export default function PublicCatalogPage() {
  const [data, setData] = useState<CatalogData | null>(null), [state, setState] = useState<"loading" | "off" | "error" | "ok">("loading");
  useEffect(() => {
    let active = true;
    rpc("ms_public_catalog", {}, false).then((result) => { if (!active) return; if (!result) { setState("off"); return; } const d = camelize(result) as CatalogData; setData(d); setState("ok"); document.title = `Serviços — ${d.company?.tradeName || "MS AUTO DETAILS"}`; }).catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, []);
  if (state !== "ok" || !data) return <main className="grid min-h-screen place-items-center bg-neutral-950 p-5"><section className="max-w-md rounded-2xl bg-white p-7 text-center"><Brand tone="light" size="md" /><p role={state === "loading" ? "status" : "alert"} className="mt-4 text-neutral-700">{state === "loading" ? "Carregando catálogo…" : state === "off" ? "O catálogo não está disponível no momento. Fale com a MS AUTO DETAILS." : "Não foi possível carregar o catálogo agora. Tente novamente."}</p></section></main>;
  const company = data.company, digits = (company?.contact || "").replace(/\D/g, "");
  const wa = digits.length >= 10 ? `https://wa.me/${digits.length <= 11 ? `55${digits}` : digits}` : "";
  return <main className="min-h-screen bg-neutral-950 px-3 py-6 text-neutral-900 sm:px-4 sm:py-10 print:bg-white print:p-0">
    <article className="mx-auto max-w-3xl overflow-hidden rounded-3xl bg-white shadow-2xl print:max-w-none print:rounded-none print:shadow-none">
      <header className="relative overflow-hidden bg-black px-6 pb-7 pt-8 text-white">
        <div className="absolute inset-y-0 right-0 w-28 translate-x-10 -skew-x-[18deg] bg-[#d9000f]" aria-hidden />
        <div className="relative flex flex-wrap items-end justify-between gap-4 pr-10"><Brand name={company?.tradeName} size="md" /><div className="text-right"><p className="text-[11px] uppercase tracking-[.25em] text-neutral-400">Catálogo de serviços</p>{company?.instagram && <p className="mt-1 text-sm text-neutral-300">{company.instagram}</p>}</div></div>
      </header>
      <div className="h-1 bg-[#d9000f]" />
      <nav aria-label="Categorias" className="sticky top-0 z-10 flex gap-2 overflow-x-auto border-b bg-white/95 px-4 py-3 backdrop-blur print:hidden">{data.categories.map((c, i) => <a key={c.name} href={`#cat-${i}`} className="shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium hover:border-neutral-950">{c.name}</a>)}</nav>
      <div className="space-y-8 p-5 sm:p-8">
        {data.categories.length === 0 && <p className="text-center text-neutral-500">Nenhum serviço publicado ainda.</p>}
        {data.categories.map((c, i) => <section key={c.name} id={`cat-${i}`} className="scroll-mt-16"><h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><span className="h-5 w-1.5 rounded bg-[#d9000f]" />{c.name}</h2>
          <ul className="divide-y rounded-2xl border">{c.services.map((s) => <li key={s.name} className="flex justify-between gap-4 p-4 break-inside-avoid"><div className="min-w-0"><p className="font-semibold">{s.name}</p>{s.description && <p className="mt-1 text-sm leading-6 text-neutral-600">{s.description}</p>}{s.estimatedMinutes ? <p className="mt-1 inline-flex items-center gap-1 text-xs text-neutral-500"><Clock3 className="size-3.5" />Cerca de {duration(s.estimatedMinutes)}</p> : null}</div>{data.showPrices && s.priceCents != null && <p className="shrink-0 text-lg font-bold tabular-nums">{money(s.priceCents)}</p>}</li>)}</ul>
        </section>)}
        <div className="flex flex-wrap justify-center gap-2 print:hidden">{wa && <a href={`${wa}?text=${encodeURIComponent("Olá! Vi o catálogo de serviços e gostaria de um orçamento.")}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#d9000f] px-4 font-semibold text-white"><MessageCircle className="size-4" />Pedir orçamento</a>}<button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 font-medium"><Printer className="size-4" />Salvar PDF</button></div>
        <p className="text-center text-xs leading-5 text-neutral-500">{data.showPrices ? "Valores por unidade de serviço." : "Solicite um orçamento para receber os valores."}{company?.contact ? ` Contato: ${company.contact}.` : ""}</p>
      </div>
    </article>
  </main>;
}
