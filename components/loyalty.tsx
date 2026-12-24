"use client";
/* Confirmação de agendamento pelo WhatsApp, clube mensal e indicação com desconto (telas). */
import { useState } from "react";
import { toast } from "sonner";
import { CalendarCheck, Check, Crown, Gift, MessageCircle, Pencil, Plus, Trash2, UserRound, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { AreaField, Empty, ErrorBox, Form, Loading, Modal, Panel, Pill, TextField, useLoad } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { PixChargeButton } from "@/components/pix";
import { ops } from "@/lib/gestao";
import { parseMoneyInput, type QuoteDraft, type QuoteItemDraft } from "@/lib/quote-calculator";
import { whatsappLink } from "@/lib/sales";
import { trackingCall, type LoyaltyCard } from "@/lib/tracking";
import {
  clubRemaining, confirmMessage, loyaltyCall, whenLabel,
  type ClientLoyalty, type ClubMember, type ClubPlan, type Confirmation, type LoyaltySettings,
} from "@/lib/loyalty";

const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const money = (cents: number | null | undefined) => cents == null ? "" : (cents / 100).toFixed(2).replace(".", ",");
const pct = (v: number | string) => String(Number(v)).replace(".", ",");
const monthName = (iso: string) => new Date(`${iso.slice(0, 7)}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "long" });
const hhmmOf = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Não foi possível salvar.");

/* ------------------------- confirmação de agendamento ------------------------- */
export function ConfirmationsReminder() {
  const { revision, bump } = useGestao();
  const { data, reload } = useLoad(() => loyaltyCall<{ message: string; items: Confirmation[] }>("confirmations"), [revision]);
  if (!data || data.items.length === 0) return null;
  return <Panel title={<span className="flex items-center gap-2"><CalendarCheck className="size-4 text-red-700" />Confirmar horários <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">{data.items.length}</span></span>}
    description="Clientes de hoje e amanhã que ainda não confirmaram. Toque em WhatsApp para mandar a mensagem pronta.">
    <ul className="divide-y divide-neutral-100">{data.items.map((a) => {
      const text = confirmMessage(data.message, a);
      const hasPhone = a.phone.replace(/\D/g, "").length >= 10;
      return <li key={a.id} className="py-3 first:pt-0 last:pb-0">
        <p className="font-semibold">{a.client}</p>
        <p className="text-sm text-neutral-600"><span className="font-medium capitalize">{whenLabel(a.date)}</span> às {a.time} · {a.service}</p>
        {a.requestedAt && <p className="mt-0.5 text-xs text-amber-700">Mensagem enviada às {hhmmOf(a.requestedAt)} · aguardando resposta</p>}
        {!hasPhone && <p className="mt-0.5 text-xs text-amber-700">Sem telefone no cadastro.</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {hasPhone && <Button asChild size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700"><a href={whatsappLink(a.phone, text)} target="_blank" rel="noreferrer" onClick={() => { void loyaltyCall("confirm_request", { id: a.id }).then(reload, fail); }}><MessageCircle />{a.requestedAt ? "Mandar de novo" : "WhatsApp"}</a></Button>}
          <Button size="sm" variant="outline" onClick={async () => { try { await ops("appointment_confirm", { id: a.id }); toast.success(`${a.client}: horário confirmado.`); reload(); bump(); } catch (e) { fail(e); } }}><Check />Confirmou</Button>
        </div>
      </li>;
    })}</ul>
  </Panel>;
}

/* --------------------------------- configurações --------------------------------- */
export function LoyaltySettingsPanel() {
  const { data, error, reload } = useLoad(() => loyaltyCall<LoyaltySettings>("settings"), []);
  const [v, setV] = useState<{ msg: string; nw: string; ref: string } | null>(null);
  if (error) return <Panel title="Confirmação e indicação"><ErrorBox error={error} onRetry={reload} /></Panel>;
  if (!data) return <Panel title="Confirmação e indicação"><Loading /></Panel>;
  const f = v ?? { msg: data.confirmMessage, nw: pct(data.referralNewPercent), ref: pct(data.referralReferrerPercent) };
  const set = (p: Partial<typeof f>) => setV({ ...f, ...p });
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const sample = confirmMessage(f.msg, { client: "Maria Silva", date: `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`, time: "09:00", service: "Lavagem completa" });
  return <Panel title="Confirmação e indicação" description="Mensagem para confirmar o horário com o cliente e os descontos de quem indica e de quem é indicado.">
    <Form submitLabel="Salvar" onSubmit={async () => { await loyaltyCall("settings_save", { confirmMessage: f.msg, referralNewPercent: f.nw.trim(), referralReferrerPercent: f.ref.trim() }); setV(null); reload(); toast.success("Configuração salva."); }}>
      <AreaField label="Mensagem de confirmação (WhatsApp)" rows={3} maxLength={600} value={f.msg} onChange={(e) => set({ msg: e.target.value })} hint="Use {nome}, {quando}, {hora} e {servico}." />
      <p className="rounded-xl bg-neutral-50 p-3 text-sm text-neutral-700"><span className="mb-1 block text-xs font-medium text-neutral-500">Exemplo</span>{sample}</p>
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Desconto de quem foi indicado (%)" inputMode="decimal" value={f.nw} onChange={(e) => set({ nw: e.target.value })} hint="No primeiro serviço." />
        <TextField label="Desconto de quem indicou (%)" inputMode="decimal" value={f.ref} onChange={(e) => set({ ref: e.target.value })} hint="Libera quando o indicado conclui o 1º serviço." />
      </div>
      <p className="text-xs text-neutral-500">Use 0 para desligar um dos descontos. Cada desconto vale uma vez, num orçamento.</p>
    </Form>
  </Panel>;
}

/* --------------------------------- clube: planos --------------------------------- */
type PlanForm = { id?: number; name: string; description: string; price: string; active: boolean; items: { serviceId: number; quantity: string }[] };

function PlanEditor({ plan, onDone }: { plan: ClubPlan | null; onDone: () => void }) {
  const { services } = useGestao();
  const [f, setF] = useState<PlanForm>(() => plan ? { id: plan.id, name: plan.name, description: plan.description, price: money(plan.priceCents), active: plan.active, items: plan.items.map((i) => ({ serviceId: i.serviceId, quantity: String(i.quantity) })) } : { name: "", description: "", price: "", active: true, items: [] });
  const set = (p: Partial<PlanForm>) => setF({ ...f, ...p });
  const available = services.filter((s) => s.active !== false && s.priceCents !== null);
  const separate = f.items.reduce((sum, i) => sum + (services.find((s) => s.id === i.serviceId)?.priceCents ?? 0) * (Number(i.quantity) || 0), 0);
  let price: number | null = null; try { price = f.price.trim() ? parseMoneyInput(f.price) : null; } catch { /* erro aparece ao salvar */ }
  return <Form submitLabel="Salvar plano" secondary={<Button type="button" variant="outline" onClick={onDone}>Voltar</Button>} onSubmit={async () => {
    await loyaltyCall("plan_save", { id: f.id, name: f.name, description: f.description, priceCents: String(parseMoneyInput(f.price)), active: f.active, items: f.items.map((i) => ({ serviceId: i.serviceId, quantity: Number(i.quantity) })) });
    toast.success("Plano salvo."); onDone();
  }}>
    <TextField label="Nome do plano" required maxLength={120} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Clube Lavagem" />
    <div className="space-y-2">
      <p className="text-sm font-medium">O que o sócio tem por mês</p>
      {f.items.length === 0 && <p className="rounded-xl border border-dashed p-3 text-sm text-neutral-500">Nenhum serviço ainda. Escolha abaixo.</p>}
      <ul className="space-y-2">{f.items.map((item, index) => {
        const s = services.find((x) => x.id === item.serviceId);
        return <li key={index} className="flex items-center gap-2 rounded-xl border border-neutral-200 p-2">
          <Input aria-label="Vezes por mês" inputMode="numeric" className="w-16 text-center" value={item.quantity} onChange={(e) => set({ items: f.items.map((x, i) => i === index ? { ...x, quantity: e.target.value } : x) })} />
          <span className="min-w-0 flex-1 text-sm"><span className="block font-medium">{s?.name ?? "Serviço removido"}</span><span className="text-xs text-neutral-500">vezes por mês</span></span>
          <Button type="button" variant="ghost" size="icon" aria-label="Tirar do plano" onClick={() => set({ items: f.items.filter((_, i) => i !== index) })}><X className="size-4" /></Button>
        </li>;
      })}</ul>
      <select aria-label="Escolher serviço" className="h-11 w-full min-w-0 rounded-md border border-input bg-white px-3 text-sm" value="" onChange={(e) => {
        const id = Number(e.target.value); if (!id) return;
        const found = f.items.findIndex((i) => i.serviceId === id);
        set({ items: found >= 0 ? f.items.map((x, i) => i === found ? { ...x, quantity: String((Number(x.quantity) || 0) + 1) } : x) : [...f.items, { serviceId: id, quantity: "1" }] });
      }}>
        <option value="">+ Pôr um serviço no plano...</option>
        {available.map((s) => <option key={s.id} value={s.id}>{s.name} · {brl(s.priceCents!)}</option>)}
      </select>
    </div>
    <div className="rounded-xl bg-neutral-50 p-3 text-sm">
      <p className="flex justify-between"><span className="text-neutral-500">Avulso sairia por mês</span><span className="font-medium tabular-nums">{brl(separate)}</span></p>
      {price !== null && separate > 0 && price < separate && <p className="mt-1 flex justify-between text-emerald-700"><span>Sócio economiza por mês</span><span className="font-semibold tabular-nums">{brl(separate - price)}</span></p>}
    </div>
    <TextField label="Mensalidade (R$)" required inputMode="decimal" value={f.price} onChange={(e) => set({ price: e.target.value })} placeholder="Ex.: 200,00" />
    <AreaField label="Descrição (opcional)" rows={2} maxLength={400} value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder="Ex.: Os serviços não usados não acumulam para o mês seguinte." />
    <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.active} onCheckedChange={(c) => set({ active: c === true })} />Aceitando novos sócios</label>
  </Form>;
}

function UsageLine({ member }: { member: ClubMember }) {
  return <ul className="mt-1 space-y-0.5 text-sm">{member.items.map((i) => <li key={i.serviceId} className="flex justify-between gap-3"><span className="text-neutral-600">{i.name}</span><span className={`tabular-nums ${i.used >= i.quantity ? "font-semibold text-red-700" : "text-neutral-800"}`}>{i.used} de {i.quantity}</span></li>)}</ul>;
}

function ChargeStatus({ member, onChanged }: { member: ClubMember; onChanged: () => void }) {
  const month = monthName(member.month);
  if (member.charge?.status === "recebido") return <Pill tone="green"><Check className="size-3" />Mensalidade de {month} paga</Pill>;
  if (member.charge?.status === "pendente") return <div className="flex flex-wrap items-center gap-2"><Pill tone="amber">Mensalidade de {month} a receber</Pill><PixChargeButton amountCents={member.charge.amountCents ?? member.priceCents} reference={`CLUBE${member.id}`} phone={member.phone} clientName={member.client} /></div>;
  return <Button size="sm" variant="outline" onClick={async () => { try { await loyaltyCall("member_charge", { id: member.id }); toast.success(`Mensalidade de ${month} lançada em A receber.`); onChanged(); } catch (e) { fail(e); } }}><Plus />Lançar mensalidade de {month}</Button>;
}

export function ClubManager() {
  const { revision, bump } = useGestao();
  const { data, error, reload } = useLoad(() => loyaltyCall<{ plans: ClubPlan[]; members: ClubMember[] }>("plans"), [revision]);
  const [editing, setEditing] = useState<ClubPlan | null | undefined>();
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const done = () => { setEditing(undefined); reload(); bump(); };
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-neutral-500">Planos com serviços por mês por um valor fixo. O cliente entra no clube pela ficha dele, em Clientes.</p><Button onClick={() => setEditing(null)}><Plus />Novo plano</Button></div>
    {data.plans.length === 0 ? <Empty title="Nenhum plano ainda">Exemplo: Clube Lavagem — 4 lavagens completas por mês por R$ 200.</Empty>
      : <div className="grid gap-3 xl:grid-cols-2">{data.plans.map((p) => <article key={p.id} className={`rounded-xl border bg-white p-4 ${p.active ? "border-neutral-200" : "border-dashed opacity-70"}`}>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700"><Crown className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{p.name}{!p.active && <span className="ml-2 text-xs font-normal text-neutral-500">(não aceita novos)</span>}</p>
            <p className="text-sm text-neutral-500">{p.items.map((i) => `${i.quantity}× ${i.name}`).join(" + ")} por mês</p>
            <p className="mt-1 text-sm"><span className="font-bold tabular-nums">{brl(p.priceCents)}</span>/mês{p.separateCents != null && p.separateCents > p.priceCents && <span className="ml-2 text-xs text-neutral-500">avulso <s>{brl(p.separateCents)}</s></span>}</p>
            <p className="text-xs text-neutral-500">{p.members} {p.members === 1 ? "sócio" : "sócios"}</p>
          </div>
          <div className="flex shrink-0 gap-1"><Button size="icon" variant="ghost" aria-label={`Editar ${p.name}`} onClick={() => setEditing(p)}><Pencil className="size-4" /></Button>
            {p.members === 0 && <Button size="icon" variant="ghost" aria-label={`Excluir ${p.name}`} onClick={async () => { try { await loyaltyCall("plan_delete", { id: p.id }); toast.success("Plano excluído."); done(); } catch (e) { fail(e); } }}><Trash2 className="size-4 text-red-700" /></Button>}</div>
        </div>
      </article>)}</div>}
    {data.members.length > 0 && <section className="space-y-2"><h3 className="flex items-center gap-2 font-semibold"><Users className="size-4" />Sócios ativos</h3>
      <ul className="divide-y rounded-xl border bg-white">{data.members.map((m) => <li key={m.id} className="space-y-2 p-3">
        <div className="flex justify-between gap-3"><p className="font-semibold">{m.client}</p><p className="text-sm text-neutral-500">{m.plan}</p></div>
        <UsageLine member={m} />
        <ChargeStatus member={m} onChanged={() => { reload(); bump(); }} />
      </li>)}</ul></section>}
    <Modal open={editing !== undefined} onOpenChange={(o) => { if (!o) setEditing(undefined); }} title={editing ? "Editar plano" : "Novo plano do clube"}>
      {editing !== undefined && <PlanEditor key={editing?.id ?? "novo"} plan={editing} onDone={done} />}
    </Modal>
  </div>;
}

/* ------------------------- ficha do cliente: clube e indicação ------------------------- */
export function ClientLoyaltyTab({ clientId }: { clientId: number }) {
  const { clients, revision, bump } = useGestao();
  const { data, error, reload } = useLoad(() => loyaltyCall<ClientLoyalty>("client", { clientId }), [clientId, revision]);
  const [planId, setPlanId] = useState("");
  const [refBy, setRefBy] = useState<string | null>(null);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const changed = () => { reload(); bump(); };
  const refValue = refBy ?? (data.referredBy ? String(data.referredBy.id) : "");
  return <div className="space-y-5 text-sm">
    <section className="space-y-3 rounded-xl border border-neutral-200 p-3">
      <h3 className="flex items-center gap-2 font-semibold"><Crown className="size-4 text-amber-600" />Clube</h3>
      {data.member ? <>
        <p><span className="font-medium">{data.member.plan}</span> · {brl(data.member.priceCents)}/mês · desde {new Date(`${data.member.startDate}T12:00:00`).toLocaleDateString("pt-BR")}</p>
        <div><p className="text-xs font-medium text-neutral-500">Uso em {monthName(data.member.month)}</p><UsageLine member={data.member} /></div>
        <ChargeStatus member={data.member} onChanged={changed} />
        <div className="flex flex-wrap gap-2 border-t pt-3">
          {data.plans.filter((p) => p.id !== data.member!.planId).length > 0 && <select aria-label="Trocar de plano" className="h-9 rounded-md border border-input bg-white px-2 text-sm" value="" onChange={async (e) => { if (!e.target.value) return; try { await loyaltyCall("member_change", { id: data.member!.id, planId: e.target.value }); toast.success("Plano trocado."); changed(); } catch (er) { fail(er); } }}>
            <option value="">Trocar de plano...</option>{data.plans.filter((p) => p.id !== data.member!.planId).map((p) => <option key={p.id} value={p.id}>{p.name} · {brl(p.priceCents)}</option>)}</select>}
          <Button size="sm" variant="ghost" className="text-red-700" onClick={async () => { if (!window.confirm(`Tirar ${data.member!.client} do clube? Mensalidades já lançadas continuam no financeiro.`)) return; try { await loyaltyCall("member_change", { id: data.member!.id, status: "cancelado" }); toast.success("Saiu do clube."); changed(); } catch (e) { fail(e); } }}>Sair do clube</Button>
        </div>
      </> : data.plans.length === 0 ? <p className="text-neutral-500">Nenhum plano criado. Crie em Catálogo → Clube.</p>
        : <div className="flex flex-col gap-2 sm:flex-row">
          <select aria-label="Plano" className="h-10 min-w-0 flex-1 rounded-md border border-input bg-white px-3" value={planId} onChange={(e) => setPlanId(e.target.value)}>
            <option value="">Escolher plano...</option>{data.plans.map((p) => <option key={p.id} value={p.id}>{p.name} · {brl(p.priceCents)}/mês</option>)}</select>
          <Button disabled={!planId} onClick={async () => { try { await loyaltyCall("member_join", { clientId, planId }); setPlanId(""); toast.success("Cliente entrou no clube."); changed(); } catch (e) { fail(e); } }}><Crown />Entrar no clube</Button>
        </div>}
    </section>
    <ClientCard clientId={clientId} />
    <section className="space-y-3 rounded-xl border border-neutral-200 p-3">
      <h3 className="flex items-center gap-2 font-semibold"><Gift className="size-4 text-red-700" />Indicação</h3>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 space-y-1"><span className="block text-sm font-medium">Indicado por</span>
          <select className="h-10 w-full rounded-md border border-input bg-white px-3" value={refValue} onChange={(e) => setRefBy(e.target.value)}>
            <option value="">Ninguém</option>{clients.filter((c) => c.id !== clientId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        {refBy !== null && refBy !== (data.referredBy ? String(data.referredBy.id) : "") && <Button onClick={async () => { try { await loyaltyCall("client_referral", { clientId, referredBy: refBy }); setRefBy(null); toast.success("Indicação salva."); changed(); } catch (e) { fail(e); } }}>Salvar</Button>}
      </div>
      {data.referrals.length > 0 && <div><p className="text-xs font-medium text-neutral-500">Indicou</p><ul className="mt-1 space-y-1">{data.referrals.map((r) => <li key={r.id} className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5"><UserRound className="size-3.5 text-neutral-400" />{r.name}</span>{r.done ? <Pill tone="green">Já fez serviço</Pill> : <Pill>Ainda não veio</Pill>}</li>)}</ul></div>}
      {data.rewards.length > 0 ? <div className="rounded-lg bg-emerald-50 p-2.5 text-emerald-900"><p className="font-medium">Descontos para usar</p><ul className="mt-1 space-y-0.5">{data.rewards.map((r) => <li key={r.key}>{pct(r.percent)}% · {r.label}</li>)}</ul><p className="mt-1 text-xs text-emerald-800">Aparecem para aplicar quando você fizer o próximo orçamento deste cliente.</p></div>
        : <p className="text-xs text-neutral-500">Sem descontos de indicação disponíveis agora.</p>}
    </section>
  </div>;
}

function ClientCard({ clientId }: { clientId: number }) {
  const { revision } = useGestao();
  const card = useLoad(() => trackingCall<LoyaltyCard>("card", { clientId }), [clientId, revision]).data;
  if (!card?.enabled) return null;
  return <section className="space-y-2 rounded-xl border border-neutral-200 p-3">
    <h3 className="flex items-center gap-2 font-semibold"><Gift className="size-4 text-red-700" />Cartão fidelidade</h3>
    <div className="flex flex-wrap gap-1.5" aria-label={`${card.progress} de ${card.goal}`}>{Array.from({ length: card.goal }, (_, i) => <span key={i} className={`grid size-7 place-items-center rounded-full border text-xs font-bold ${i < card.progress ? "border-red-700 bg-red-700 text-white" : "border-neutral-300 text-neutral-400"}`}>{i < card.progress ? <Check className="size-3.5" /> : i + 1}</span>)}</div>
    <p>{card.progress} de {card.goal} serviços{card.reward ? ` para ganhar ${card.reward.name}` : ""}.</p>
    {card.available > 0 && <p className="rounded-lg bg-emerald-50 p-2 font-medium text-emerald-900">Tem {card.available} {card.available === 1 ? "prêmio" : "prêmios"} para usar no próximo orçamento.</p>}
  </section>;
}

/* ------------------------- orçamento: benefícios do cliente ------------------------- */
const nextId = (items: QuoteItemDraft[]) => Math.max(-1, ...items.map((row) => row.id)) + 1;

export function QuoteBenefits({ clientId, draft, onChange }: { clientId: number; draft: QuoteDraft; onChange: (draft: QuoteDraft) => void }) {
  const { revision } = useGestao();
  const { data } = useLoad(() => loyaltyCall<ClientLoyalty>("client", { clientId }), [clientId, revision]);
  const card = useLoad(() => trackingCall<LoyaltyCard>("card", { clientId }), [clientId, revision]).data;
  if (!data) return null;
  const member = data.member;
  const applied = draft.referralKey;
  const rewards = data.rewards;
  const cardItem = draft.items.find((i) => i.cardReward);
  const showCard = Boolean(card?.enabled && card.reward && (card.available > 0 || cardItem));
  if (!member && rewards.length === 0 && !applied && !showCard) return null;
  const applyCardReward = () => {
    if (!card?.reward) return;
    const empty = draft.items.find((i) => !i.description && !i.unitPrice);
    const item: QuoteItemDraft = { id: empty?.id ?? nextId(draft.items), description: card.reward.name, quantity: "1", unitPrice: "0,00", catalogServiceId: card.reward.serviceId, cardReward: card.nextKey, details: `Prêmio do cartão fidelidade (a cada ${card.goal} serviços).` };
    onChange({ ...draft, items: empty ? draft.items.map((i) => i.id === empty.id ? item : i) : [...draft.items, item] });
  };
  const inDraft = (serviceId: number) => draft.items.filter((i) => i.clubMemberId && i.catalogServiceId === serviceId).reduce((s, i) => s + (Number(i.quantity) || 0), 0);
  const addFromClub = (serviceId: number, name: string) => {
    const existing = draft.items.find((i) => i.clubMemberId && i.catalogServiceId === serviceId);
    if (existing) { onChange({ ...draft, items: draft.items.map((i) => i.id === existing.id ? { ...i, quantity: String((Number(i.quantity) || 0) + 1) } : i) }); return; }
    const empty = draft.items.find((i) => !i.description && !i.unitPrice);
    const item: QuoteItemDraft = { id: empty?.id ?? nextId(draft.items), description: name, quantity: "1", unitPrice: "0,00", catalogServiceId: serviceId, clubMemberId: member!.id, details: `Incluído no ${member!.plan} (mensalidade).` };
    onChange({ ...draft, items: empty ? draft.items.map((i) => i.id === empty.id ? item : i) : [...draft.items, item] });
  };
  return <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-sm">
    {member && <div className="space-y-2">
      <p className="flex items-center gap-2 font-semibold text-amber-900"><Crown className="size-4" />Sócio do {member.plan}</p>
      <ul className="space-y-1.5">{member.items.map((i) => {
        const left = clubRemaining(member, i.serviceId, inDraft(i.serviceId));
        return <li key={i.serviceId} className="flex items-center justify-between gap-2">
          <span className="min-w-0"><span className="block font-medium">{i.name}</span><span className="text-xs text-neutral-600">{i.used + inDraft(i.serviceId)} de {i.quantity} usados em {monthName(member.month)}</span></span>
          <Button type="button" size="sm" variant="outline" disabled={left <= 0} onClick={() => addFromClub(i.serviceId, i.name)}>{left > 0 ? "Usar do clube" : "Esgotado no mês"}</Button>
        </li>;
      })}</ul>
      <p className="text-xs text-neutral-600">O serviço do clube entra no orçamento por R$ 0,00. A mensalidade é cobrada à parte.</p>
    </div>}
    {showCard && card?.reward && <div className={member ? "border-t border-amber-200 pt-3" : ""}>
      <p className="flex items-center gap-2 font-semibold text-amber-900"><Gift className="size-4" />Cartão fidelidade</p>
      {cardItem ? <div className="mt-1 flex items-center justify-between gap-2"><span className="text-emerald-800"><Check className="mr-1 inline size-4" />Prêmio no orçamento: {card.reward.name} grátis.</span>
        <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...draft, items: draft.items.filter((i) => i.id !== cardItem.id) })}>Tirar</Button></div>
        : <div className="mt-1 flex items-center justify-between gap-2"><span>Completou {card.goal} serviços: ganhou <strong>{card.reward.name}</strong> grátis{card.available > 1 ? ` (${card.available} prêmios)` : ""}.</span>
          <Button type="button" size="sm" onClick={applyCardReward}>Usar prêmio</Button></div>}
    </div>}
    {(rewards.length > 0 || applied) && <div className={member || showCard ? "border-t border-amber-200 pt-3" : ""}>
      <p className="flex items-center gap-2 font-semibold text-amber-900"><Gift className="size-4" />Desconto de indicação</p>
      {applied ? <div className="mt-1 flex items-center justify-between gap-2"><span className="text-emerald-800"><Check className="mr-1 inline size-4" />Aplicado neste orçamento.</span>
        <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...draft, referralKey: undefined, discountType: "fixed", discountValue: "" })}>Tirar</Button></div>
        : <ul className="mt-1 space-y-1.5">{rewards.map((r) => <li key={r.key} className="flex items-center justify-between gap-2"><span>{pct(r.percent)}% · {r.label}</span>
          <Button type="button" size="sm" onClick={() => onChange({ ...draft, referralKey: r.key, discountType: "percent", discountValue: Number(r.percent).toFixed(2).replace(".", ",") })}>Aplicar</Button></li>)}</ul>}
    </div>}
  </div>;
}
