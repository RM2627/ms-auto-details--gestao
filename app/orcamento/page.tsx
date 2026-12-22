"use client";
import { useEffect, useState } from "react";
import { Car, MessageCircle, Printer } from "lucide-react";
import { Brand } from "@/components/brand";
import { PublicQuoteDecision } from "@/components/public-quote-decision";
import { PixCode } from "@/components/pix";
import { pixPayload } from "@/lib/pix";
import { rpc, camelize } from "@/lib/api-client";
import type { QuoteCalculation } from "@/lib/quote-calculator";

const money = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v / 100);
const date = (v?: string | null) => v ? String(v).slice(0, 10).split("-").reverse().join("/") : "";
type PublicQuote = {
  id: number; date: string; validUntil: string | null; client: string; service: string; amountCents: number; calculation: QuoteCalculation | null;
  status: string; respondedAt: string | null; decisionSource: "cliente_link" | "interno" | null; decidedAt: string | null; terms: string; expired: boolean;
  vehicle: { brand: string; model: string; version: string; year: number | null; color: string } | null;
  company: { tradeName: string; contact: string; instagram: string; defaultTerms: string } | null;
  pix?: { key: string; name: string; city: string; amountCents: number } | null;
};

export default function PublicQuotePage() {
  const [quote, setQuote] = useState<PublicQuote | null>(null), [token, setToken] = useState(""), [error, setError] = useState("");
  useEffect(() => {
    let active = true; const value = new URLSearchParams(window.location.search).get("token") || "";
    (async () => {
      try {
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error("Link de orçamento inválido.");
        const result = camelize(await rpc("ms_public_quote", { p_token: value }, false)) as PublicQuote | null;
        if (!result) throw new Error("Orçamento não encontrado. Solicite um novo link à MS AUTO DETAILS.");
        if (active) { setQuote(result); setToken(value); document.title = `Orçamento ${String(result.id).padStart(4, "0")} — ${result.company?.tradeName || "MS AUTO DETAILS"}`; }
      } catch (e) { if (active) setError(e instanceof Error ? e.message : "Não foi possível carregar o orçamento."); }
    })();
    return () => { active = false; };
  }, []);
  if (!quote) return <main className="grid min-h-screen place-items-center bg-neutral-950 p-5"><section className="max-w-lg rounded-2xl bg-white p-7"><h1 className="mb-3 text-xl font-black italic text-red-700">MS AUTO DETAILS</h1><p role={error ? "alert" : "status"}>{error || "Carregando orçamento…"}</p></section></main>;
  const calc = quote.calculation, company = quote.company, terms = quote.terms || company?.defaultTerms || "";
  const v = quote.vehicle, vehicle = v ? [v.brand, v.model, v.version, v.year].filter(Boolean).join(" ") : "";
  const digits = (company?.contact || "").replace(/\D/g, "");
  return <main className="min-h-screen bg-neutral-950 px-3 py-6 text-neutral-900 sm:px-4 sm:py-10 print:bg-white print:p-0">
    <article className="mx-auto max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl print:max-w-none print:rounded-none print:shadow-none">
      <header className="relative overflow-hidden bg-black px-6 pb-6 pt-7 text-white">
        <div className="absolute inset-y-0 right-0 w-24 translate-x-10 -skew-x-[18deg] bg-[#d9000f]" aria-hidden />
        <div className="relative flex items-end justify-between gap-4"><Brand name={company?.tradeName} size="md" /><div className="pr-8 text-right"><p className="text-[11px] uppercase tracking-[.25em] text-neutral-400">Orçamento</p><p className="font-mono text-2xl font-bold">Nº {String(quote.id).padStart(4, "0")}</p></div></div>
      </header>
      <div className="h-1 bg-[#d9000f]" />
      <div className="space-y-6 p-5 sm:p-7">
        <section className="grid gap-3 sm:grid-cols-2">
          <div><p className="text-xs uppercase tracking-wider text-neutral-500">Preparado para</p><h1 className="text-2xl font-bold">{quote.client}</h1><p className="mt-1 text-sm text-neutral-500">Emitido em {date(quote.date)}{quote.validUntil ? ` · válido até ${date(quote.validUntil)}` : ""}</p></div>
          {vehicle && <div className="flex items-start gap-3 rounded-2xl bg-neutral-100 p-3"><Car className="mt-0.5 size-5 text-red-700" /><div><p className="text-xs uppercase tracking-wider text-neutral-500">Veículo</p><p className="font-semibold">{vehicle}</p>{v?.color && <p className="text-sm text-neutral-500">{v.color}</p>}</div></div>}
        </section>
        <section className="space-y-3"><h2 className="font-bold">Serviços{calc?.vehicleSize ? <span className="ml-2 text-sm font-normal text-neutral-500">· valores para {calc.vehicleSize === "suv" ? "SUV" : "caminhonete"}</span> : null}</h2>
          {calc?.items?.length ? <div className="divide-y rounded-2xl border">{calc.items.map((item, index) => <div key={index} className="flex justify-between gap-4 p-4"><div className="min-w-0"><p className="font-semibold">{item.description}</p>{item.details && <p className="mt-1 text-sm leading-6 text-neutral-600">{item.details}</p>}<p className="mt-1 text-sm text-neutral-500">{item.quantity} × {money(item.unitPriceCents)}</p></div><strong className="shrink-0 tabular-nums">{money(item.quantity * item.unitPriceCents)}</strong></div>)}</div> : <div className="flex justify-between rounded-2xl border p-4"><span>{quote.service}</span><strong>{money(quote.amountCents)}</strong></div>}
          {calc && calc.subtotalCents !== quote.amountCents && <div className="flex justify-between px-1 text-sm text-neutral-600"><span>Subtotal dos serviços</span><span className="tabular-nums">{money(calc.subtotalCents)}</span></div>}
          {calc?.travelCents ? <div className="flex justify-between px-1 text-sm"><span>Deslocamento</span><span className="tabular-nums">{money(calc.travelCents)}</span></div> : null}
          {calc?.extraCents ? <div className="flex justify-between px-1 text-sm"><span>Outros adicionais</span><span className="tabular-nums">{money(calc.extraCents)}</span></div> : null}
          {calc?.discountCents ? <div className="flex justify-between px-1 text-sm text-emerald-700"><span>Desconto{calc.discount.type === "percent" ? ` (${(calc.discount.value / 100).toLocaleString("pt-BR")}%)` : ""}</span><span className="tabular-nums">− {money(calc.discountCents)}</span></div> : null}
          <div className="flex items-center justify-between rounded-2xl bg-neutral-950 px-5 py-4 text-white"><span className="text-sm font-semibold uppercase tracking-wider">Total</span><span className="text-2xl font-black tabular-nums">{money(quote.amountCents)}</span></div>
        </section>
        {terms && <section><h2 className="mb-1 font-bold">Condições</h2><p className="whitespace-pre-wrap text-sm leading-6 text-neutral-700">{terms}</p></section>}
        <div className="print:hidden"><PublicQuoteDecision token={token} status={quote.status} respondedAt={quote.respondedAt} decisionSource={quote.decisionSource} decidedAt={quote.decidedAt} expired={quote.expired} onDecided={(r) => { if (r) setQuote(camelize(r) as PublicQuote); }} /></div>
        {quote.pix && <PublicPix quote={quote} />}
        <div className="flex flex-wrap justify-center gap-2 print:hidden">
          {digits.length >= 10 && <a href={`https://wa.me/${digits.length <= 11 ? `55${digits}` : digits}?text=${encodeURIComponent(`Olá! Tenho uma dúvida sobre o orçamento nº ${String(quote.id).padStart(4, "0")}.`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium"><MessageCircle className="size-4" />Falar com a {company?.tradeName || "MS"}</a>}
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium"><Printer className="size-4" />Salvar PDF</button>
        </div>
        <p className="text-center text-xs leading-5 text-neutral-500">Página exclusiva deste orçamento. Nenhum outro dado da {company?.tradeName || "MS AUTO DETAILS"} é exibido.{company?.contact ? ` Contato: ${company.contact}.` : ""}</p>
      </div>
    </article>
  </main>;
}

function PublicPix({ quote }: { quote: PublicQuote }) {
  const pix = quote.pix!;
  let code = "";
  try { code = pixPayload({ key: pix.key, name: pix.name, city: pix.city, amountCents: pix.amountCents, txid: `ORC${quote.id}` }); } catch { return null; }
  return <section className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 print:hidden" aria-labelledby="pix-title">
    <h2 id="pix-title" className="text-lg font-bold">Pagar com Pix</h2>
    <p className="mb-4 mt-1 text-sm text-neutral-600">Escaneie o QR Code no app do seu banco ou copie o código. Depois, envie o comprovante para a {quote.company?.tradeName || "MS AUTO DETAILS"}.</p>
    <PixCode code={code} amountCents={pix.amountCents} receiver={pix.name} />
  </section>;
}
