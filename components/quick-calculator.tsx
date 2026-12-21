"use client";
/* Calculadora rápida: monta o valor na conversa com o cliente, sem salvar nada.
   Se o cliente aprovar, abre o orçamento já preenchido para completar os dados do cliente. */
import { useState } from "react";
import { toast } from "sonner";
import { ClipboardCheck, Copy, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, PageHeader } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { QuoteCalculator } from "@/components/quote-calculator";
import { QuoteEditor } from "@/components/quotes";
import { calculateQuoteDraft, emptyQuoteDraft, type QuoteCalculation, type QuoteDraft } from "@/lib/quote-calculator";
import { brl } from "@/lib/gestao";

const STORAGE_KEY = "ms-calculadora-rascunho";
function loadDraft(): QuoteDraft {
  try { const raw = window.localStorage.getItem(STORAGE_KEY); if (raw) { const d = JSON.parse(raw) as QuoteDraft; if (Array.isArray(d.items) && d.items.length) return d; } } catch { /* sem armazenamento: começa vazio */ }
  return emptyQuoteDraft();
}
function saveDraft(draft: QuoteDraft | null) {
  try { if (draft) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft)); else window.localStorage.removeItem(STORAGE_KEY); } catch { /* ignora */ }
}

function summaryText(calc: QuoteCalculation, company: string) {
  const lines = calc.items.map((i) => `• ${i.quantity > 1 ? `${i.quantity}× ` : ""}${i.description} — ${brl(i.quantity * i.unitPriceCents)}`);
  if (calc.travelCents) lines.push(`• Deslocamento — ${brl(calc.travelCents)}`);
  if (calc.extraCents) lines.push(`• Adicionais — ${brl(calc.extraCents)}`);
  if (calc.discountCents) lines.push(`• Desconto — −${brl(calc.discountCents)}`);
  return `${company ? `${company}\n` : ""}Orçamento estimado:\n${lines.join("\n")}\nTotal: ${brl(calc.totalCents)}`;
}

export function CalculatorView() {
  const { services, settings, navigate, bump } = useGestao();
  const [draft, setDraftState] = useState<QuoteDraft>(loadDraft);
  const [flow, setFlow] = useState<null | "approved" | "send">(null);
  const setDraft = (d: QuoteDraft) => { setDraftState(d); saveDraft(d); };
  let calc: QuoteCalculation | null = null;
  try { calc = calculateQuoteDraft(draft); } catch { calc = null; }
  const ready = Boolean(calc && calc.items.length && calc.totalCents >= 0);
  function start(next: "approved" | "send") {
    try { calculateQuoteDraft(draft); setFlow(next); } catch (e) { toast.error(e instanceof Error ? e.message : "Confira os itens antes de continuar."); }
  }
  async function copySummary() {
    if (!calc) return;
    try { await navigator.clipboard.writeText(summaryText(calc, settings?.tradeName ?? "")); toast.success("Resumo copiado. Cole no WhatsApp, se quiser."); } catch { toast.error("Não foi possível copiar."); }
  }
  return <div className="space-y-5 pb-28 lg:pb-0">
    <PageHeader eyebrow="Comercial" title="Calculadora" description="Monte o valor durante a conversa com o cliente. Nada é salvo até ele aprovar." actions={<Button variant="outline" onClick={() => { if (window.confirm("Limpar a calculadora?")) setDraft(emptyQuoteDraft()); }}><RotateCcw />Limpar</Button>} />
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <div className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5"><QuoteCalculator draft={draft} onChange={setDraft} services={services} /></div>
      <aside className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 border-t border-neutral-200 bg-white/95 p-3 shadow-[0_-8px_24px_rgba(0,0,0,.06)] backdrop-blur lg:sticky lg:top-6 lg:rounded-2xl lg:border lg:p-5 lg:shadow-none">
        <div className="flex items-center justify-between gap-3 lg:block">
          <div><p className="text-xs font-medium uppercase tracking-wide text-neutral-500">Total</p><p className="text-2xl font-bold tabular-nums lg:mt-1 lg:text-3xl">{brl(calc?.totalCents ?? 0)}</p><p className="hidden text-sm text-neutral-500 lg:block">{calc ? `${calc.items.length} ${calc.items.length === 1 ? "item" : "itens"}` : "Confira os itens"}</p></div>
          <Button className="min-h-11 bg-emerald-600 text-white hover:bg-emerald-700 lg:mt-4 lg:w-full" disabled={!ready} onClick={() => start("approved")}><ClipboardCheck />Cliente aprovou</Button>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 lg:mt-3 lg:grid-cols-1">
          <Button variant="outline" className="min-h-10" disabled={!ready} onClick={() => start("send")}><Send />Enviar orçamento</Button>
          <Button variant="ghost" className="min-h-10" disabled={!ready} onClick={() => void copySummary()}><Copy />Copiar resumo</Button>
        </div>
        <p className="mt-3 hidden text-xs leading-5 text-neutral-500 lg:block">“Cliente aprovou” abre o orçamento com estes itens: escolha ou cadastre o cliente e agende. “Enviar orçamento” salva e gera o link para o cliente decidir depois.</p>
      </aside>
    </div>
    <Modal open={Boolean(flow)} onOpenChange={(o) => !o && setFlow(null)} title={flow === "approved" ? "Cliente aprovou — dados do cliente" : "Novo orçamento"} description="Os itens da calculadora já estão no orçamento. Agora escolha ou cadastre o cliente." wide>
      {flow && <QuoteEditor presetDraft={draft} approvedFlow={flow === "approved"} onSaved={(id, next) => { saveDraft(null); setDraftState(emptyQuoteDraft()); setFlow(null); bump(); navigate("quotes", { open: id, panel: next === "send" ? "share" : next === "approve" ? "approve" : "view" }); }} />}
    </Modal>
  </div>;
}
