"use client";
/* Orçamento por áudio: fala → texto (reconhecimento de voz do próprio celular, grátis) → orçamento montado. */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AlertTriangle, Car, Check, FileText, Mic, Sparkles, Square, UserPlus, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { brl, plateLabel } from "@/lib/gestao";
import { ClientForm, VehicleForm } from "@/components/pickers";
import { useGestao } from "@/components/gestao-context";
import { sizeLabels, type PricingData, type VehicleSize } from "@/lib/sales-rules";
import { featureLabel, parseVoiceQuote, voiceDraft, type VoiceItem, type VoiceQuote } from "@/lib/voice-quote-rules";
import type { QuoteDraft } from "@/lib/quote-calculator";
import type { Service } from "@/lib/service-catalog";
import type { ClientRow } from "@/lib/gestao";

type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
};
function recognitionClass(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noop = () => () => {};

export type VoiceApply = { draft: QuoteDraft; clientId: number | null; vehicleId: number | null };

export function VoiceQuote({ services, clients, pricing, currentSize, hasClient, onApply, onPdf, busy }: {
  services: Service[]; clients: ClientRow[]; pricing: PricingData | null; currentSize?: VehicleSize; hasClient: boolean;
  onApply: (value: VoiceApply) => void; onPdf: () => void; busy: boolean;
}) {
  const supported = useSyncExternalStore(noop, () => Boolean(recognitionClass()), () => null);
  const [listening, setListening] = useState(false);
  const [text, setText] = useState(""), [interim, setInterim] = useState("");
  const [result, setResult] = useState<VoiceQuote | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [registering, setRegistering] = useState<"" | "client" | "vehicle">("");
  const { reloadClients } = useGestao();
  const rec = useRef<Recognition | null>(null), want = useRef(false), base = useRef(""), session = useRef("");

  useEffect(() => () => { want.current = false; rec.current?.abort(); }, []);

  function build(transcript: string, clientOverride?: number) {
    if (!transcript.trim()) return;
    const r = parseVoiceQuote(transcript, { services, clients, pricing, currentSize });
    let parsed = r;
    if (clientOverride) {
      const c = clients.find((x) => x.id === clientOverride);
      if (c) parsed = { ...r, client: { id: c.id, name: c.name }, clientOptions: [], vehicleId: c.vehicles.length === 1 ? c.vehicles[0].id : r.vehicleId };
    }
    setResult(parsed); setPicked(clientOverride ?? null); setRegistering("");
    if (!parsed.items.length) { toast.warning("Não achei nenhum serviço do catálogo na fala. Confira o texto ou fale de novo."); return; }
    onApply({ draft: voiceDraft(parsed, services, pricing), clientId: parsed.client?.id ?? null, vehicleId: parsed.client ? parsed.vehicleId : null });
  }

  function start() {
    const Klass = recognitionClass();
    if (!Klass) return;
    const r = new Klass();
    r.lang = "pt-BR"; r.continuous = true; r.interimResults = true;
    base.current = ""; session.current = ""; setText(""); setInterim(""); setResult(null);
    r.onresult = (e) => {
      let finals = "", partial = "";
      for (let i = 0; i < e.results.length; i++) { const piece = e.results[i][0].transcript; if (e.results[i].isFinal) finals += ` ${piece}`; else partial += ` ${piece}`; }
      session.current = finals.trim();
      setText(`${base.current} ${session.current}`.trim()); setInterim(partial.trim());
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      want.current = false; setListening(false);
      toast.error(e.error === "not-allowed" || e.error === "service-not-allowed" ? "Permita o uso do microfone para o site da MS." : e.error === "network" ? "O reconhecimento de voz precisa de internet." : "Não consegui ouvir. Tente de novo ou digite.");
    };
    // No Android a escuta para sozinha depois de um silêncio: continua até você tocar em Pronto.
    r.onend = () => {
      base.current = `${base.current} ${session.current}`.trim(); session.current = "";
      if (want.current) { try { r.start(); return; } catch { /* segue para encerrar */ } }
      setListening(false); setInterim("");
      build(base.current);
    };
    rec.current = r; want.current = true;
    try { r.start(); setListening(true); } catch { want.current = false; toast.error("Não consegui ligar o microfone."); }
  }
  function stop() { want.current = false; rec.current?.stop(); }

  /** Cadastrou o cliente (ou o carro) pela fala: seleciona no orçamento, com o porte do carro. */
  async function registered(clientId: number, vehicleId?: number) {
    await reloadClients();
    setRegistering("");
    if (!result) return;
    const next: VoiceQuote = { ...result, client: { id: clientId, name: result.newClient?.name || result.client?.name || "" }, clientOptions: [], newClient: null, newVehicle: null, vehicleId: vehicleId ?? null };
    setResult(next);
    onApply({ draft: voiceDraft(next, services, pricing), clientId, vehicleId: vehicleId ?? null });
    toast.success(vehicleId ? "Cadastrado e selecionado no orçamento." : "Cliente cadastrado e selecionado.");
  }

  function useAlternative() {
    if (!result?.alternative) return;
    const next = { ...result, items: result.alternative.items, alternative: { items: result.items, totalCents: 0 } };
    setResult(next);
    onApply({ draft: voiceDraft(next, services, pricing), clientId: next.client?.id ?? null, vehicleId: next.client ? next.vehicleId : null });
  }

  const reasonText = (i: VoiceItem) => i.reason === "falado" ? "você falou" : `cobre: ${(i.covers ?? []).map((k) => featureLabel[k] ?? k).join(", ")}`;
  const altTotal = result?.alternative ? result.alternative.items.reduce((a, i) => a + (i.priceCents ?? 0), 0) : 0;

  return <section className="space-y-3 rounded-2xl border border-red-200 bg-gradient-to-b from-red-50 to-white p-4">
    <div className="flex items-start gap-3">
      <div className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-white"><Mic className="size-5" /></div>
      <div className="min-w-0">
        <h3 className="font-semibold">Falar orçamento</h3>
        <p className="text-sm text-neutral-600">Fale o cliente, o carro e os serviços — pelo nome ou pelo que o cliente precisa. O orçamento se monta sozinho.</p>
      </div>
    </div>

    {supported !== false && <Button type="button" onClick={listening ? stop : start} disabled={busy}
      className={`min-h-14 w-full text-base ${listening ? "animate-pulse bg-neutral-950 text-white hover:bg-neutral-900" : "bg-primary text-white hover:bg-[#b8000d]"}`}>
      {listening ? <><Square className="fill-current" />Pronto — montar orçamento</> : <><Mic />Tocar e falar</>}
    </Button>}
    {supported === false && <p className="rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900">Este navegador não tem reconhecimento de voz. Use o Chrome, ou toque no microfone do teclado e fale dentro da caixa abaixo.</p>}

    {(listening || interim) && <p className="text-xs font-medium text-red-700">Ouvindo… pode falar à vontade, pausas não atrapalham.</p>}
    <div className="space-y-2">
      <Textarea rows={3} value={interim ? `${text} ${interim}`.trim() : text} onChange={(e) => setText(e.target.value)} readOnly={listening} aria-label="O que foi falado"
        placeholder="Ex.: pro seu Moacir, Hilux, detalhada com cristalização do para-brisa e descontaminação da pintura, dez de desconto" className="bg-white" />
      {!listening && text.trim() && <Button type="button" variant="outline" size="sm" onClick={() => build(text)}><Wand2 />{result ? "Montar de novo com o texto corrigido" : "Montar orçamento com este texto"}</Button>}
    </div>

    {result && result.items.length > 0 && <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-3 text-sm">
      <p className="flex items-center gap-1.5 font-semibold text-emerald-800"><Check className="size-4" />Orçamento montado — confira abaixo</p>
      <ul className="space-y-1.5">{result.items.map((i, k) => <li key={k} className="flex justify-between gap-3">
        <span className="min-w-0"><span className="font-medium">{i.name}</span><span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[11px] ${i.reason === "falado" ? "bg-neutral-100 text-neutral-600" : "bg-sky-100 text-sky-800"}`}>{reasonText(i)}</span></span>
        <span className="shrink-0 tabular-nums">{i.priceCents !== null ? brl(i.priceCents) : "sem preço"}</span>
      </li>)}</ul>
      {(result.discount || result.extraCents > 0 || result.travelCents > 0) && <p className="text-neutral-600">{[
        result.discount && `Desconto: ${result.discount.type === "percent" ? `${result.discount.value / 100}%` : brl(result.discount.value)}`,
        result.extraCents > 0 && `Adicional: ${brl(result.extraCents)}`, result.travelCents > 0 && `Deslocamento: ${brl(result.travelCents)}`,
      ].filter(Boolean).join(" · ")}</p>}
      <p className="text-neutral-600">{result.client ? <>Cliente: <strong>{result.client.name}</strong></> : null}{result.size ? <>{result.client ? " · " : ""}Porte: <strong>{sizeLabels[result.size]}</strong>{result.vehicleModel ? ` (${result.vehicleModel})` : ""}</> : null}</p>

      {result.alternative && <button type="button" onClick={useAlternative} className="flex w-full items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 p-2 text-left text-sky-900">
        <Sparkles className="size-4 shrink-0" /><span>Também cobre: <strong>{result.alternative.items.filter((i) => i.reason !== "falado").map((i) => i.name).join(" + ")}</strong>{altTotal ? ` (${brl(altTotal)})` : ""} — tocar para trocar</span>
      </button>}
      {result.clientOptions.length > 0 && !picked && <div className="space-y-1.5 rounded-lg bg-amber-50 p-2 text-amber-900"><p>Qual cliente?</p><div className="flex flex-wrap gap-1.5">{result.clientOptions.map((c) => <button key={c.id} type="button" onClick={() => build(text, c.id)} className="rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium">{c.name}</button>)}</div></div>}
      {!result.client && !result.clientOptions.length && !hasClient && result.newClient && registering !== "client" && <NewAsk
        title={<>{result.newClient.name ? <>“{result.newClient.name}”</> : "Esse cliente"} não tem cadastro. Quer cadastrar agora?</>}
        facts={[result.newClient.phone && `Telefone ${result.newClient.phone}`, result.newClient.carText && `Carro ${result.newClient.carText}`, result.newClient.plate && `Placa ${plateLabel(result.newClient.plate)}`].filter(Boolean) as string[]}
        missing={[!result.newClient.name && "nome", !result.newClient.phone && "telefone", !result.newClient.carText && "carro", !result.newClient.plate && "placa"].filter(Boolean) as string[]}
        action="Cadastrar cliente" onYes={() => setRegistering("client")} />}
      {registering === "client" && result.newClient && <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
        <div className="mb-2 flex items-center justify-between"><p className="font-semibold">Novo cliente (pela fala)</p><Button type="button" variant="ghost" size="sm" onClick={() => setRegistering("")}>Agora não</Button></div>
        <p className="mb-3 text-xs text-neutral-500">Já veio preenchido com o que você falou. Complete o que faltar e confira a placa.</p>
        <ClientForm client={{ name: result.newClient.name, phone: result.newClient.phone }} presetCar={result.newClient.carText} presetPlate={result.newClient.plate} submitLabel="Cadastrar e usar no orçamento"
          onUseOwner={(cid, vid) => void registered(cid, vid)} onSaved={(id, vid) => registered(id, vid)} />
      </div>}
      {!result.client && !result.clientOptions.length && !hasClient && !result.newClient && <p className="flex gap-1.5 rounded-lg bg-amber-50 p-2 text-amber-900"><AlertTriangle className="mt-0.5 size-4 shrink-0" />Não ouvi o nome do cliente. Escolha logo abaixo ou fale de novo com o nome.</p>}
      {result.client && result.newVehicle && registering !== "vehicle" && <NewAsk
        title={<>{result.newVehicle.carText || "Esse carro"}{result.newVehicle.plate ? ` (${plateLabel(result.newVehicle.plate)})` : ""} não está no cadastro de {result.client.name}. Cadastrar o carro?</>}
        facts={[]} missing={[!result.newVehicle.carText && "modelo", !result.newVehicle.plate && "placa"].filter(Boolean) as string[]}
        action="Cadastrar carro" icon={<Car className="size-4" />} onYes={() => setRegistering("vehicle")} />}
      {registering === "vehicle" && result.client && result.newVehicle && <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
        <p className="mb-3 font-semibold">Carro de {result.client.name}</p>
        <VehicleForm clientId={result.client.id} presetCar={result.newVehicle.carText} presetPlate={result.newVehicle.plate} onCancel={() => setRegistering("")} onSaved={(vid) => registered(result.client!.id, vid)} />
      </div>}
      {result.uncovered.length > 0 && <p className="flex gap-1.5 rounded-lg bg-amber-50 p-2 text-amber-900"><AlertTriangle className="mt-0.5 size-4 shrink-0" />Nenhum serviço do catálogo cobre: {result.uncovered.join(", ")}. Acrescente à mão se precisar.</p>}

      <Button type="button" className="min-h-12 w-full bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy || !hasClient} onClick={onPdf}>
        <FileText />{busy ? "Salvando..." : "Salvar e abrir o PDF"}
      </Button>
    </div>}
  </section>;
}

/** Pergunta curta: "não tem cadastro, quer cadastrar?" com o que já foi entendido e o que falta. */
function NewAsk({ title, facts, missing, action, onYes, icon }: { title: ReactNode; facts: string[]; missing: string[]; action: string; onYes: () => void; icon?: ReactNode }) {
  return <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
    <p className="font-medium">{title}</p>
    {facts.length > 0 && <p className="text-xs">Já entendi: {facts.join(" · ")}</p>}
    {missing.length > 0 && <p className="text-xs">Falta: {missing.join(", ")} — você completa no cadastro.</p>}
    <Button type="button" size="sm" className="bg-neutral-950 text-white hover:bg-neutral-800" onClick={onYes}>{icon ?? <UserPlus className="size-4" />}{action}</Button>
  </div>;
}
