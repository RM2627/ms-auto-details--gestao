"use client";
/* Acompanhe seu serviço (aviso ao cliente na OS) e cartão fidelidade (configurações). */
import { useState } from "react";
import { toast } from "sonner";
import { Copy, FileText, Gift, MessageCircle, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { AreaField, ErrorBox, Form, Loading, Panel, TextField, useLoad } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { whatsappLink, type WorkOrderDetail } from "@/lib/gestao";
import { sitePath, trackingLink } from "@/lib/site-path";
import { normalizeMessages, stageFor, trackingCall, trackingMessage, trackingStageLabels, trackingStages, type TrackingMessages, type TrackingStage } from "@/lib/tracking";

type TrackingSettings = { messages: TrackingMessages; cardEnabled: boolean; cardGoal: number; cardRewardServiceId: number | null; cardServiceIds: number[] };

/** Na OS: botão para avisar o cliente da etapa atual, com o link de acompanhamento. */
export function TrackingNotify({ detail }: { detail: WorkOrderDetail }) {
  const { data } = useLoad(() => trackingCall<TrackingSettings>("settings"), []);
  const token = detail.workOrder.publicToken;
  if (!token || detail.workOrder.status === "cancelado") return null;
  const link = typeof window === "undefined" ? "" : trackingLink(token, window.location.origin);
  const phone = detail.client?.phone || detail.appointment.phone || "";
  const vars = { client: detail.client?.name || detail.appointment.client, vehicle: detail.vehicle ? [detail.vehicle.brand, detail.vehicle.model].filter(Boolean).join(" ") : "", link, amountCents: detail.income?.amountCents ?? detail.appointment.amountCents };
  const stage = stageFor(detail.workOrder.status);
  const text = stage && data ? trackingMessage(normalizeMessages(data.messages)[stage], vars) : "";
  const linkText = trackingMessage("Olá, {nome}! Acompanhe o serviço do seu {veiculo} por este link: {link}", vars);
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast.success("Link copiado."); } catch { toast.error("Não foi possível copiar."); } };
  return <div className="space-y-3">
    {stage && data && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
      <p className="text-sm font-semibold text-emerald-900">Avisar o cliente: {trackingStageLabels[stage]}</p>
      <p className="mt-1 whitespace-pre-line text-sm text-emerald-950/80">{text}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <Button asChild className="min-h-11 bg-emerald-600 text-white hover:bg-emerald-700">
          <a href={sitePath(`/documento/?tipo=os&id=${detail.appointment.id}&msg=${encodeURIComponent(text)}&fone=${encodeURIComponent(phone)}`)} target="_blank" rel="noopener"><FileText />Enviar com o PDF da OS</a>
        </Button>
        <Button asChild variant="outline" className="min-h-11 border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50" disabled={!phone}>
          <a href={whatsappLink(text, phone)} target="_blank" rel="noopener noreferrer"><MessageCircle />Só a mensagem</a>
        </Button>
      </div>
      <p className="mt-1.5 text-xs text-emerald-900/70">Com o PDF: abre a OS, toque em “Enviar PDF + mensagem”, escolha o WhatsApp e o contato.</p>
      {!phone && <p className="mt-1 text-xs text-amber-700">Sem telefone no cadastro do cliente.</p>}
    </div>}
    <div className="rounded-xl border p-3 text-sm">
      <p className="flex items-center gap-2 font-semibold"><Radio className="size-4 text-red-700" />Acompanhe seu serviço</p>
      <p className="mt-0.5 text-neutral-500">O cliente vê a etapa, o valor e o Pix, e pode ligar os avisos no celular.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={copy}><Copy />Copiar link</Button>
        {phone && <Button asChild size="sm" variant="outline"><a href={whatsappLink(linkText, phone)} target="_blank" rel="noopener noreferrer"><MessageCircle />Mandar só o link</a></Button>}
        <Button asChild size="sm" variant="ghost"><a href={link} target="_blank" rel="noopener">Ver como o cliente vê</a></Button>
      </div>
    </div>
  </div>;
}

/** Configurações: mensagens de cada etapa e cartão fidelidade. */
export function TrackingSettingsPanel() {
  const { services } = useGestao();
  const { data, error, reload } = useLoad(() => trackingCall<TrackingSettings>("settings"), []);
  const [msgs, setMsgs] = useState<TrackingMessages | null>(null);
  const [card, setCard] = useState<{ enabled: boolean; goal: string; reward: string; ids: number[] } | null>(null);
  if (error) return <Panel title="Acompanhamento e cartão fidelidade"><ErrorBox error={error} onRetry={reload} /></Panel>;
  if (!data) return <Panel title="Acompanhamento e cartão fidelidade"><Loading /></Panel>;
  const m = msgs ?? normalizeMessages(data.messages);
  const c = card ?? { enabled: data.cardEnabled, goal: String(data.cardGoal), reward: data.cardRewardServiceId ? String(data.cardRewardServiceId) : "", ids: data.cardServiceIds.map(Number) };
  const active = services.filter((s) => s.active !== false);
  const sample = trackingMessage(m.concluido, { client: "Maria Silva", vehicle: "Onix Prata", link: "https://…/acompanhar/", amountCents: 12000 });
  return <>
    <Panel title="Mensagens do acompanhamento" description="Texto que vai para o WhatsApp do cliente em cada etapa da OS, já com o link de acompanhamento.">
      <Form submitLabel="Salvar mensagens" onSubmit={async () => { await trackingCall("messages_save", { messages: m }); setMsgs(null); reload(); toast.success("Mensagens salvas."); }}>
        {trackingStages.map((st: TrackingStage) => <AreaField key={st} label={trackingStageLabels[st]} rows={2} maxLength={600} value={m[st]} onChange={(e) => setMsgs({ ...m, [st]: e.target.value })} />)}
        <p className="text-xs text-neutral-500">Use {"{nome}"}, {"{veiculo}"}, {"{valor}"} e {"{link}"}.</p>
        <p className="rounded-xl bg-neutral-50 p-3 text-sm text-neutral-700"><span className="mb-1 block text-xs font-medium text-neutral-500">Exemplo (Pronto)</span>{sample}</p>
      </Form>
    </Panel>
    <Panel title={<span className="flex items-center gap-2"><Gift className="size-4 text-red-700" />Cartão fidelidade</span>} description="A cada tantos serviços, o cliente ganha um serviço grátis. O sistema conta sozinho pelos atendimentos concluídos.">
      <Form submitLabel="Salvar cartão" onSubmit={async () => { await trackingCall("card_save", { enabled: c.enabled, goal: c.goal.trim(), rewardServiceId: c.reward, serviceIds: c.ids }); setCard(null); reload(); toast.success("Cartão fidelidade salvo."); }}>
        <label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={c.enabled} onCheckedChange={(v) => setCard({ ...c, enabled: v === true })} />Usar cartão fidelidade</label>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="A cada quantos serviços" inputMode="numeric" value={c.goal} onChange={(e) => setCard({ ...c, goal: e.target.value })} hint="Ex.: 10 = na 11ª ele ganha o prêmio." />
          <label className="space-y-1"><span className="block text-sm font-medium">O cliente ganha</span>
            <select className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm" value={c.reward} onChange={(e) => setCard({ ...c, reward: e.target.value })}>
              <option value="">Escolher serviço…</option>{active.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        </div>
        <div className="space-y-2"><p className="text-sm font-medium">Quais serviços contam</p>
          <p className="text-xs text-neutral-500">Nenhum marcado = cada atendimento concluído conta 1, seja qual for o serviço.</p>
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border p-2">{active.map((s) => <label key={s.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-neutral-50"><Checkbox checked={c.ids.includes(s.id)} onCheckedChange={(v) => setCard({ ...c, ids: v === true ? [...c.ids, s.id] : c.ids.filter((x) => x !== s.id) })} />{s.name}</label>)}</div>
        </div>
      </Form>
    </Panel>
  </>;
}
