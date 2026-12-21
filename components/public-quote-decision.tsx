"use client";
import { rpc } from "@/lib/api-client";
import { useState } from "react";
import { Check, LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const when = (value?: string | null) => value ? new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "";

export function PublicQuoteDecision({ token, status, respondedAt, decisionSource, decidedAt, expired = false, onDecided }: { token: string; status: string; respondedAt?: string | null; decisionSource?: string | null; decidedAt?: string | null; expired?: boolean; onDecided?: (quote: unknown) => void }) {
  const [busy, setBusy] = useState(""), [result, setResult] = useState(respondedAt || status !== "pendente" ? status : ""), [at, setAt] = useState(decidedAt || respondedAt || ""), [source, setSource] = useState(decisionSource || ""), [error, setError] = useState(""), [confirming, setConfirming] = useState("");
  async function decide(decision: string) {
    setBusy(decision); setError("");
    try { const r = await rpc<{ decided_at?: string }>("ms_respond_quote", { p_token: token, p_decision: decision }, false); setResult(decision); setSource("cliente_link"); setAt(r?.decided_at || new Date().toISOString()); onDecided?.(r); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível responder."); } finally { setBusy(""); setConfirming(""); }
  }
  if (result) return <div role="status" className={`rounded-2xl p-5 text-center ${result === "aprovado" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
    <p className="text-lg font-bold">Orçamento {result === "aprovado" ? "aprovado" : "recusado"}</p>
    <p className="mt-1 text-sm">{source === "interno" ? `Confirmado diretamente com a MS AUTO DETAILS${at ? ` em ${when(at)}` : ""}.` : `Resposta registrada${at ? ` em ${when(at)}` : ""}. A MS AUTO DETAILS já foi avisada.`}</p>
    {result === "aprovado" && <p className="mt-2 text-sm">A data e o horário do atendimento serão combinados com você.</p>}
  </div>;
  if (expired) return <div role="status" className="rounded-2xl bg-amber-50 p-5 text-center text-amber-900"><p className="font-bold">Este orçamento venceu</p><p className="mt-1 text-sm">Fale com a MS AUTO DETAILS para receber valores atualizados.</p></div>;
  if (confirming) return <div className="space-y-3 rounded-2xl border-2 border-neutral-900 p-4 text-center">
    <p className="font-semibold">{confirming === "aprovado" ? "Confirmar a aprovação deste orçamento?" : "Confirmar a recusa deste orçamento?"}</p>
    <p className="text-sm text-neutral-500">A resposta só pode ser enviada uma vez.</p>
    <div className="grid gap-2 sm:grid-cols-2"><Button variant="outline" className="h-12" disabled={!!busy} onClick={() => setConfirming("")}>Voltar</Button><Button className={`h-12 text-white ${confirming === "aprovado" ? "bg-emerald-700 hover:bg-emerald-800" : "bg-red-700 hover:bg-red-800"}`} disabled={!!busy} onClick={() => void decide(confirming)}>{busy ? <LoaderCircle className="animate-spin" /> : <Check />}Sim, {confirming === "aprovado" ? "aprovar" : "recusar"}</Button></div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
  </div>;
  return <div className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-2"><Button className="h-12 bg-emerald-700 text-base text-white hover:bg-emerald-800" onClick={() => setConfirming("aprovado")}><Check />Aprovar orçamento</Button><Button variant="outline" className="h-12 border-red-200 text-red-700" onClick={() => setConfirming("recusado")}><X />Recusar orçamento</Button></div>
    <p className="text-center text-sm text-neutral-500">A resposta só pode ser enviada uma vez.</p>
  </div>;
}
