"use client";
/* Programa Carro Protegido: participantes, avisos do dia, regras e preços, e o atalho dentro do orçamento. */
import { useState } from "react";
import { toast } from "sonner";
import { CalendarCheck, CalendarClock, Check, MessageCircle, Pencil, Plus, ShieldCheck, ShieldOff, Timer, UserMinus } from "lucide-react";
import { PixChargeButton } from "@/components/pix";
import { Button } from "@/components/ui/button";
import { ChoiceField, ErrorBox, Form, Loading, PageHeader, Panel, TextField, useLoad } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { ClientPicker, VehiclePicker } from "@/components/pickers";
import { usePricingConfig } from "@/components/pricing";
import { brl, plateLabel, whatsappLink } from "@/lib/gestao";
import { parseMoneyInput, type QuoteDraft, type QuoteItemDraft } from "@/lib/quote-calculator";
import { hourCostCents } from "@/lib/pricing";
import {
  PLAN_LABEL, PLAN_PER_MONTH, WEEKDAYS, dateLabel, monthName, monthPrice, nextMonthKey, washesToCharge, loadClientProgram, loadMembers, loadProgramSettings, memberAlerts, memberStatus, planPrice, programCall,
  timeLimitMinutes, todayISO, type MemberStatus, type ProgramMember, type ProgramPayment, type ProgramPlan, type ProgramSettings,
} from "@/lib/program";

const money = (cents: number | null | undefined) => cents == null ? "" : (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PLANS: ProgramPlan[] = ["semanal", "quinzenal", "mensal"];
const nextId = (items: QuoteItemDraft[]) => Math.max(-1, ...items.map((row) => row.id)) + 1;

function SealTag({ st }: { st: MemberStatus }) {
  if (st.state === "protegido") return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800"><ShieldCheck className="size-3.5" />Protegido até {st.validUntil!.slice(8, 10)}/{st.validUntil!.slice(5, 7)}</span>;
  if (st.state === "vencido") return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800"><ShieldOff className="size-3.5" />Selo vencido</span>;
  return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">Falta a Detalhada</span>;
}

/** Valor da manutenção que paga a hora (usa a tela Precificação, se preenchida). */
function useTimeLimit(settings: ProgramSettings | null) {
  const pricing = usePricingConfig().data;
  return (plan: ProgramPlan, payment: ProgramPayment = "avulso") => {
    if (!pricing || !settings) return null;
    const hour = hourCostCents(pricing.settings);
    const product = pricing.services.find((s) => s.id === settings.maintenanceServiceId)?.productCostCents ?? 600;
    return timeLimitMinutes(planPrice(plan, settings, payment), product, hour);
  };
}

/* ------------------------------ Formulário de participante ------------------------------ */
function MemberForm({ member, clientId: fixedClient, vehicleId: fixedVehicle, settings, onSaved, onCancel }: {
  member?: ProgramMember; clientId?: number; vehicleId?: number | null; settings: ProgramSettings; onSaved: () => void; onCancel?: () => void;
}) {
  const { clients } = useGestao();
  const [clientId, setClientId] = useState<number | null>(member?.clientId ?? fixedClient ?? null);
  const [vehicleId, setVehicleId] = useState<number | null>(member?.vehicleId ?? fixedVehicle ?? null);
  const [plan, setPlan] = useState<ProgramPlan>(member?.plan ?? "quinzenal");
  const [payment, setPayment] = useState<ProgramPayment>(member?.payment ?? "avulso");
  const [weekday, setWeekday] = useState(String(member?.weekday ?? 6));
  const [time, setTime] = useState(member?.time ?? "08:00");
  const [notes, setNotes] = useState(member?.notes ?? "");
  const client = clients.find((c) => c.id === clientId) ?? null;
  return <Form submitLabel={member ? "Salvar mudanças" : "Colocar no programa"} secondary={onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>} onSubmit={async () => {
    if (!clientId) throw new Error("Escolha o cliente.");
    await programCall("member_save", { id: member?.id, clientId, vehicleId, plan, payment, weekday, time, notes });
    toast.success(member ? "Participante atualizado." : `${client?.name ?? "Cliente"} entrou no Carro Protegido.`);
    onSaved();
  }}>
    {!member && fixedClient == null && <ClientPicker value={clientId} onChange={(c, vid) => { setClientId(c?.id ?? null); setVehicleId(vid ?? (c?.vehicles.length === 1 ? c.vehicles[0].id : null)); }} />}
    {client && <VehiclePicker client={client} value={vehicleId} onChange={setVehicleId} />}
    <div className="space-y-1.5"><p className="text-sm font-medium">Plano</p>
      <div className="grid grid-cols-3 gap-2">{PLANS.map((p) => <button key={p} type="button" onClick={() => setPlan(p)} className={`rounded-xl border p-2 text-center text-sm ${plan === p ? "border-red-600 bg-red-50 font-semibold text-red-700" : "border-neutral-200 bg-white"}`}>
        {PLAN_LABEL[p]}<span className="block text-xs font-normal text-neutral-500">{PLAN_PER_MONTH[p]}× no mês</span></button>)}</div>
    </div>
    <div className="space-y-1.5"><p className="text-sm font-medium">Como paga</p>
      <div className="grid grid-cols-2 gap-2">{(["avulso", "mensal"] as ProgramPayment[]).map((pay) => <button key={pay} type="button" onClick={() => setPayment(pay)} className={`rounded-xl border p-2 text-left text-sm ${payment === pay ? "border-red-600 bg-red-50 font-semibold text-red-700" : "border-neutral-200 bg-white"}`}>
        {pay === "avulso" ? "A cada lavagem" : "Mês pago adiantado"}
        <span className="block text-xs font-normal text-neutral-500">{brl(planPrice(plan, settings, pay))} por lavagem{pay === "mensal" && PLAN_PER_MONTH[plan] > 1 ? ` · ${brl(monthPrice(plan, settings))} no mês` : ""}</span></button>)}</div>
    </div>
    <div className="grid grid-cols-2 gap-3">
      <ChoiceField label="Dia fixo" value={weekday} onChange={(e) => setWeekday(e.target.value)}>{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</ChoiceField>
      <TextField label="Horário" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
    </div>
    <TextField label="Observações (opcional)" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: prefere que avise na véspera" />
  </Form>;
}

/* ------------------------------ Participante ------------------------------ */
function MemberCard({ m, settings, today, limit, onChanged }: { m: ProgramMember; settings: ProgramSettings; today: string; limit: number | null; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const st = memberStatus(m, settings, today);
  const car = m.vehicle ? `${m.vehicle.model}${m.vehicle.plate ? ` · ${plateLabel(m.vehicle.plate)}` : ""}` : "Qualquer carro do cliente";
  if (editing) return <li className="rounded-2xl border border-neutral-200 bg-white p-4"><p className="mb-3 font-semibold">{m.client}</p>
    <MemberForm member={m} settings={settings} onSaved={() => { setEditing(false); onChanged(); }} onCancel={() => setEditing(false)} /></li>;
  return <li className="rounded-2xl border border-neutral-200 bg-white p-4">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><p className="font-semibold">{m.client}</p><p className="text-sm text-neutral-600">{car}</p></div>
      <SealTag st={st} />
    </div>
    <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
      <span className="text-neutral-500">Plano</span><span className="text-right font-medium">{PLAN_LABEL[m.plan]} · {brl(planPrice(m.plan, settings, m.payment))}</span>
      <span className="text-neutral-500">Paga</span><span className="text-right">{m.payment === "mensal" ? `mês adiantado (${brl(monthPrice(m.plan, settings))})` : "a cada lavagem"}</span>
      <span className="text-neutral-500">Dia fixo</span><span className="text-right">{WEEKDAYS[m.weekday]}, {m.time}</span>
      {st.state !== "sem_entrada" && <><span className="text-neutral-500">Próxima lavagem</span><span className="text-right">{dateLabel(st.nextDate)}</span>
        <span className="text-neutral-500">Neste mês</span><span className="text-right">{st.usedThisMonth} {st.usedThisMonth === 1 ? "lavagem" : "lavagens"}</span>
        <span className="text-neutral-500">Renovação</span><span className="text-right">{st.renewalDue ? `${st.renewalDue.slice(8, 10)}/${st.renewalDue.slice(5, 7)}${st.renewalOpen ? (st.renewalEligible ? ` · ${brl(settings.renewalCents)}` : " · sem desconto") : ""}` : "—"}</span></>}
      {st.avgMaintenanceMinutes != null && <><span className="text-neutral-500">Tempo médio</span><span className={`text-right ${limit != null && st.avgMaintenanceMinutes > limit ? "font-semibold text-red-700" : ""}`}><Timer className="mr-1 inline size-3.5" />{st.avgMaintenanceMinutes} min{limit != null ? ` (limite ${limit})` : ""}</span></>}
    </div>
    {m.payment === "mensal" && st.state !== "sem_entrada" && <MonthBox m={m} st={st} settings={settings} today={today} onChanged={onChanged} />}
    {m.notes && <p className="mt-2 rounded-lg bg-neutral-50 px-3 py-2 text-xs text-neutral-600">{m.notes}</p>}
    <div className="mt-3 flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil />Editar</Button>
      <Button size="sm" variant="ghost" className="text-neutral-500" onClick={async () => {
        if (!window.confirm(`Tirar ${m.client} do programa? O histórico de serviços continua.`)) return;
        try { await programCall("member_end", { id: m.id }); toast.success("Participante saiu do programa."); onChanged(); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível."); }
      }}><UserMinus />Tirar do programa</Button>
    </div>
  </li>;
}

/* ------------------------------ Mês pago adiantado ------------------------------ */
function MonthBox({ m, st, settings, today, onChanged }: { m: ProgramMember; st: MemberStatus; settings: ProgramSettings; today: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const plan = washesToCharge(m, today);
  const [washes, setWashes] = useState(plan.washes);
  const month = today.slice(0, 7), name = monthName(month), Name = name[0].toUpperCase() + name.slice(1);
  const next = nextMonthKey(today), nextName = monthName(next);
  const each = planPrice(m.plan, settings, "mensal");
  const run = async (fn: () => Promise<unknown>, ok: string) => { if (busy) return; setBusy(true); try { await fn(); toast.success(ok); onChanged(); } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível."); } finally { setBusy(false); } };
  const c = st.monthCharge;
  const nextLaunched = (m.charges ?? []).some((x) => x.month === next && x.status !== "cancelado");
  const nextButton = c && !nextLaunched && Number(today.slice(8, 10)) >= 20
    ? <Button size="sm" variant="outline" className="mt-2" disabled={busy} onClick={() => run(() => programCall("charge", { id: m.id, month: next }), `Mês de ${nextName} lançado em A receber.`)}><Plus />Lançar {nextName} · {brl(monthPrice(m.plan, settings))}</Button>
    : null;
  if (!c) return <div className="mt-3 rounded-xl border border-dashed border-neutral-300 p-3 text-sm">
    <p>Mês de <b>{name}</b> ainda não lançado.</p>
    {plan.first && plan.washes < plan.full && <p className="mt-1 text-xs text-neutral-600">É o primeiro mês: cobre só as lavagens que ainda faltam em {name}. O mês cheio ({plan.full} lavagens) começa em {nextName}.</p>}
    <div className="mt-2 flex items-center gap-2">
      <span className="text-xs text-neutral-600">Lavagens</span>
      <Button size="sm" variant="outline" className="size-8 p-0" disabled={washes <= 1} onClick={() => setWashes(washes - 1)} aria-label="Menos uma lavagem">−</Button>
      <span className="w-6 text-center font-semibold">{washes}</span>
      <Button size="sm" variant="outline" className="size-8 p-0" disabled={washes >= plan.full} onClick={() => setWashes(washes + 1)} aria-label="Mais uma lavagem">+</Button>
      <span className="text-xs text-neutral-500">× {brl(each)}</span>
    </div>
    <Button size="sm" className="mt-2" disabled={busy} onClick={() => run(() => programCall("charge", { id: m.id, month, washes: String(washes) }), `Mês de ${name} lançado em A receber.`)}><Plus />Lançar {name} · {brl(each * washes)}</Button>
  </div>;
  const amount = c.amountCents ?? monthPrice(m.plan, settings);
  if (c.status === "recebido") return <div className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
    <p className="flex items-center gap-1 font-semibold"><CalendarCheck className="size-4" />{Name} pago · {brl(amount)}</p>
    <p className="mt-0.5">{Math.min(st.usedThisMonth, c.washes)} de {c.washes} {c.washes === 1 ? "lavagem usada" : "lavagens usadas"}{st.prepaidLeft > 0 ? ` · restam ${st.prepaidLeft}` : ""}</p>
    {nextButton}
  </div>;
  return <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
    <p className="font-semibold">{Name} a receber · {brl(amount)}</p>
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <PixChargeButton amountCents={amount} reference={`PROTEGIDO${m.id}`} phone={m.phone} clientName={m.client} />
      {(["pix", "dinheiro", "cartao"] as const).map((method) => <Button key={method} size="sm" variant="outline" disabled={busy} onClick={() => run(() => programCall("charge_paid", { id: m.id, month, method }), `${Name} recebido.`)}><Check />Recebi {method === "pix" ? "Pix" : method === "dinheiro" ? "dinheiro" : "cartão"}</Button>)}
    </div>
    {nextButton}
  </div>;
}

/* ------------------------------ Regras e preços ------------------------------ */
function SettingsForm({ settings, onSaved }: { settings: ProgramSettings; onSaved: () => void }) {
  const { services } = useGestao();
  const [v, setV] = useState({
    entry: String(settings.entryServiceId ?? ""), maint: String(settings.maintenanceServiceId ?? ""), renew: String(settings.renewalServiceId ?? ""),
    sem: money(settings.priceSemanal), qui: money(settings.priceQuinzenal), men: money(settings.priceMensal), ren: money(settings.renewalCents),
    pSem: money(settings.prepaidSemanal), pQui: money(settings.prepaidQuinzenal), pMen: money(settings.prepaidMensal),
    months: String(settings.renewalMonths), grace: String(settings.renewalGraceDays), vSem: String(settings.validSemanal), vQui: String(settings.validQuinzenal), vMen: String(settings.validMensal), gap: String(settings.maxGapDays),
  });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const active = services.filter((s) => s.active !== false);
  const pick = (label: string, k: "entry" | "maint" | "renew") => <ChoiceField label={label} value={v[k]} onChange={set(k)}><option value="">Escolha o serviço</option>{active.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</ChoiceField>;
  return <Form submitLabel="Salvar regras" onSubmit={async () => {
    await programCall("settings_save", {
      entryServiceId: v.entry, maintenanceServiceId: v.maint, renewalServiceId: v.renew,
      priceSemanal: String(parseMoneyInput(v.sem)), priceQuinzenal: String(parseMoneyInput(v.qui)), priceMensal: String(parseMoneyInput(v.men)), renewalCents: String(parseMoneyInput(v.ren)),
      prepaidSemanal: String(parseMoneyInput(v.pSem)), prepaidQuinzenal: String(parseMoneyInput(v.pQui)), prepaidMensal: String(parseMoneyInput(v.pMen)),
      renewalMonths: v.months, renewalGraceDays: v.grace, validSemanal: v.vSem, validQuinzenal: v.vQui, validMensal: v.vMen, maxGapDays: v.gap,
    });
    toast.success("Regras do programa salvas."); onSaved();
  }}>
    {pick("Serviço de entrada (Detalhada com Proteção)", "entry")}
    {pick("Serviço de manutenção", "maint")}
    {pick("Serviço de renovação", "renew")}
    <p className="text-sm font-medium">Preço por lavagem: pagando a cada lavagem</p>
    <div className="grid grid-cols-3 gap-3">
      <TextField label="Semanal (R$)" inputMode="decimal" value={v.sem} onChange={set("sem")} />
      <TextField label="Quinzenal (R$)" inputMode="decimal" value={v.qui} onChange={set("qui")} />
      <TextField label="Mensal (R$)" inputMode="decimal" value={v.men} onChange={set("men")} />
    </div>
    <p className="text-sm font-medium">Preço por lavagem: com o mês pago adiantado</p>
    <div className="grid grid-cols-3 gap-3">
      <TextField label="Semanal (R$)" inputMode="decimal" value={v.pSem} onChange={set("pSem")} />
      <TextField label="Quinzenal (R$)" inputMode="decimal" value={v.pQui} onChange={set("pQui")} />
      <TextField label="Mensal (R$)" inputMode="decimal" value={v.pMen} onChange={set("pMen")} />
    </div>
    <TextField label="Renovação da Detalhada (R$)" inputMode="decimal" value={v.ren} onChange={set("ren")} />
    <div className="grid grid-cols-2 gap-3">
      <TextField label="Renovar a cada (meses)" type="number" inputMode="numeric" value={v.months} onChange={set("months")} />
      <TextField label="Tolerância para renovar (dias)" type="number" inputMode="numeric" value={v.grace} onChange={set("grace")} hint="Depois disso, o selo vence." />
    </div>
    <p className="text-sm font-medium">Selo vale por quantos dias depois da última lavagem</p>
    <div className="grid grid-cols-3 gap-3">
      <TextField label="Semanal" type="number" inputMode="numeric" value={v.vSem} onChange={set("vSem")} />
      <TextField label="Quinzenal" type="number" inputMode="numeric" value={v.vQui} onChange={set("vQui")} />
      <TextField label="Mensal" type="number" inputMode="numeric" value={v.vMen} onChange={set("vMen")} />
    </div>
    <TextField label="Desconto da renovação só para quem não ficou mais de (dias) sem vir" type="number" inputMode="numeric" value={v.gap} onChange={set("gap")} />
  </Form>;
}

/* ------------------------------ Tela ------------------------------ */
export function ProgramView() {
  const { revision } = useGestao();
  const settings = useLoad(loadProgramSettings, [revision]);
  const members = useLoad(loadMembers, [revision]);
  const [adding, setAdding] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const limitFor = useTimeLimit(settings.data ?? null);
  const today = todayISO();
  if ((settings.loading && !settings.data) || (members.loading && !members.data)) return <Loading />;
  if (settings.error || !settings.data) return <ErrorBox error={settings.error || "Não foi possível carregar."} onRetry={settings.reload} />;
  if (members.error || !members.data) return <ErrorBox error={members.error || "Não foi possível carregar."} onRetry={members.reload} />;
  const s = settings.data, list = members.data;
  const configured = s.entryServiceId && s.maintenanceServiceId && s.renewalServiceId;
  const reload = () => { members.reload(); };
  const alerts = list.flatMap((m) => memberAlerts(m, memberStatus(m, s, today), s, today, { limitMinutes: limitFor(m.plan, m.payment) }).map((a) => ({ m, a })));
  const protectedCount = list.filter((m) => memberStatus(m, s, today).state === "protegido").length;

  return <div className="space-y-5">
    <PageHeader eyebrow="Fidelidade" title="Carro Protegido" description="Quem faz a Detalhada com Proteção paga menos nas lavagens de manutenção, com dia e horário fixos." />
    <div className="grid grid-cols-3 gap-2">
      {[["No programa", String(list.length)], ["Protegidos", String(protectedCount)], ["Avisos hoje", String(alerts.filter((x) => x.a.message).length)]].map(([l, n]) => <div key={l} className="rounded-2xl bg-neutral-950 p-3 text-white"><p className="text-[11px] text-neutral-400">{l}</p><p className="text-2xl font-bold">{n}</p></div>)}
    </div>

    {!configured && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Escolha os serviços de entrada, manutenção e renovação em <b>Regras e preços</b> para o programa funcionar.</p>}

    {alerts.length > 0 && <Panel title={<span className="flex items-center gap-2"><MessageCircle className="size-4 text-red-700" />Para avisar hoje</span>} description="Mensagem pronta para o WhatsApp.">
      <ul className="divide-y divide-neutral-100">{alerts.map(({ m, a }, i) => <li key={`${m.id}-${a.kind}-${i}`} className="py-3 first:pt-0 last:pb-0">
        <p className="font-semibold">{m.client} <span className="font-normal text-neutral-500">· {a.title}</span></p>
        {a.message ? <Button asChild size="sm" className="mt-2 bg-emerald-600 text-white hover:bg-emerald-700"><a href={whatsappLink(a.message, m.phone)} target="_blank" rel="noreferrer"><MessageCircle />WhatsApp</a></Button>
          : a.kind === "mes" ? <p className="mt-1 text-xs text-neutral-500">Lance o mês no cartão do participante, logo abaixo.</p>
          : <p className="mt-1 text-xs text-red-700">A lavagem deste cliente está passando do tempo que paga a sua hora. Reveja o que está incluso ou converse sobre o plano.</p>}
      </li>)}</ul>
    </Panel>}

    <Panel title={<span className="flex items-center gap-2"><ShieldCheck className="size-4 text-red-700" />Participantes</span>}
      description="O selo e as visitas saem dos serviços concluídos (OS) com os serviços do programa.">
      {adding ? <div className="mb-4 rounded-2xl border border-neutral-200 p-4"><MemberForm settings={s} onSaved={() => { setAdding(false); reload(); }} onCancel={() => setAdding(false)} /></div>
        : <Button className="mb-4 w-full" onClick={() => setAdding(true)} disabled={!configured}><Plus />Colocar cliente no programa</Button>}
      {list.length === 0 ? <p className="text-sm text-neutral-500">Ninguém no programa ainda. Ofereça para quem fizer a Detalhada com Proteção.</p>
        : <ul className="space-y-3">{list.map((m) => <MemberCard key={m.id} m={m} settings={s} today={today} limit={limitFor(m.plan, m.payment)} onChanged={reload} />)}</ul>}
    </Panel>

    <Panel title="Regras e preços" description={`Semanal ${brl(s.priceSemanal)} (mês pago ${brl(s.prepaidSemanal)}) · Quinzenal ${brl(s.priceQuinzenal)} (${brl(s.prepaidQuinzenal)}) · Mensal ${brl(s.priceMensal)} · Renovação ${brl(s.renewalCents)} a cada ${s.renewalMonths} meses`}>
      {showRules ? <SettingsForm settings={s} onSaved={() => { setShowRules(false); settings.reload(); }} />
        : <Button variant="outline" onClick={() => setShowRules(true)}>Ver e mudar as regras</Button>}
    </Panel>
  </div>;
}

/* ------------------------------ No orçamento ------------------------------ */
export function QuoteProgram({ clientId, vehicleId, draft, onChange }: { clientId: number; vehicleId: number | null; draft: QuoteDraft; onChange: (d: QuoteDraft) => void }) {
  const { revision, services } = useGestao();
  const { data, reload } = useLoad(() => loadClientProgram(clientId), [clientId, revision]);
  const [joining, setJoining] = useState(false);
  if (!data || !data.settings.enabled) return null;
  const s = data.settings, today = todayISO();
  const member = data.members.find((m) => m.vehicleId === vehicleId) ?? data.members.find((m) => m.vehicleId == null) ?? (vehicleId == null ? data.members[0] : undefined);
  const hasEntry = draft.items.some((i) => i.catalogServiceId === s.entryServiceId);
  const svc = (id: number | null) => services.find((x) => x.id === id);
  const add = (serviceId: number | null, priceCents: number, details: string) => {
    const service = svc(serviceId);
    if (!service || serviceId == null) { toast.error("Serviço do programa não encontrado no catálogo."); return; }
    const existing = draft.items.find((i) => i.catalogServiceId === serviceId);
    if (existing) { onChange({ ...draft, items: draft.items.map((i) => i.id === existing.id ? { ...i, unitPrice: money(priceCents), details } : i) }); return; }
    const empty = draft.items.find((i) => !i.description && !i.unitPrice);
    const item: QuoteItemDraft = { id: empty?.id ?? nextId(draft.items), description: service.name, quantity: "1", unitPrice: money(priceCents), catalogServiceId: serviceId, details };
    onChange({ ...draft, items: empty ? draft.items.map((i) => i.id === empty.id ? item : i) : [...draft.items, item] });
    toast.success(`${service.name}: ${brl(priceCents)}.`);
  };

  if (!member) {
    if (!hasEntry) return null;
    return <div className="rounded-xl border border-red-200 bg-red-50/60 p-3 text-sm">
      <p className="flex items-center gap-2 font-semibold text-red-900"><ShieldCheck className="size-4" />Detalhada com Proteção: ofereça o Carro Protegido</p>
      <p className="mt-1 text-neutral-700">Depois dela, as lavagens de manutenção saem por {brl(s.priceSemanal)} na semanal ({brl(s.prepaidSemanal)} com o mês pago), {brl(s.priceQuinzenal)} na quinzenal ({brl(s.prepaidQuinzenal)}) ou {brl(s.priceMensal)} na mensal.</p>
      {joining ? <div className="mt-3 rounded-xl border border-neutral-200 bg-white p-3"><MemberForm clientId={clientId} vehicleId={vehicleId} settings={s} onSaved={() => { setJoining(false); reload(); }} onCancel={() => setJoining(false)} /></div>
        : <Button type="button" size="sm" className="mt-2" onClick={() => setJoining(true)}><Plus />Colocar no programa</Button>}
    </div>;
  }
  const st = memberStatus(member, s, today);
  const planDetail = `Programa Carro Protegido · plano ${PLAN_LABEL[member.plan].toLowerCase()}.`;
  const entry = svc(s.entryServiceId);
  return <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/60 p-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="flex items-center gap-2 font-semibold text-red-900"><ShieldCheck className="size-4" />Carro Protegido · {PLAN_LABEL[member.plan]}</p>
      <SealTag st={st} />
    </div>
    <p className="flex items-center gap-1 text-xs text-neutral-600"><CalendarClock className="size-3.5" />{WEEKDAYS[member.weekday]}, {member.time}{st.state !== "sem_entrada" ? ` · ${st.usedThisMonth} ${st.usedThisMonth === 1 ? "lavagem" : "lavagens"} neste mês` : ""}</p>
    {st.state === "protegido" && member.payment === "mensal" && <p className="text-xs text-neutral-700">{st.monthCharge
      ? `${monthName(today.slice(0, 7))[0].toUpperCase() + monthName(today.slice(0, 7)).slice(1)} ${st.monthCharge.status === "recebido" ? "pago" : "lançado (a receber)"} · ${Math.min(st.usedThisMonth, st.monthCharge.washes)} de ${st.monthCharge.washes} lavagens usadas`
      : `Mês de ${monthName(today.slice(0, 7))} ainda não lançado. Lance em Carro Protegido.`}</p>}
    {st.state === "protegido" && <div className="flex flex-wrap gap-2">
      {member.payment === "mensal" && st.monthCharge && st.prepaidLeft > 0
        ? <Button type="button" size="sm" onClick={() => add(s.maintenanceServiceId, 0, `${planDetail} Lavagem do mês pago (${monthName(today.slice(0, 7))}).`)}><Check />Lavagem do mês pago · R$ 0,00</Button>
        : <Button type="button" size="sm" onClick={() => add(s.maintenanceServiceId, planPrice(member.plan, s, member.payment), member.payment === "mensal" && st.monthCharge ? `${planDetail} Lavagem a mais no mês.` : planDetail)}><Check />{member.payment === "mensal" && st.monthCharge ? "Lavagem a mais" : "Manutenção"} · {brl(planPrice(member.plan, s, member.payment))}</Button>}
      {st.renewalOpen && (st.renewalEligible
        ? <Button type="button" size="sm" variant="outline" onClick={() => add(s.renewalServiceId, s.renewalCents, `${planDetail} Renovação com desconto (lavagens em dia).`)}>Renovação · {brl(s.renewalCents)}</Button>
        : <Button type="button" size="sm" variant="outline" onClick={() => add(s.entryServiceId, entry?.priceCents ?? 0, `${planDetail} Renovação sem desconto: ficou ${st.longestGap} dias sem vir.`)}>Renovar (sem desconto) · {brl(entry?.priceCents ?? 0)}</Button>)}
    </div>}
    {st.state !== "protegido" && <>
      <p className="text-neutral-700">{st.state === "vencido" ? "O selo venceu, então a manutenção não sai pelo preço do plano. Para voltar, faça a Detalhada com Proteção." : "Para começar, falta a Detalhada com Proteção."}</p>
      {!hasEntry && entry && <Button type="button" size="sm" onClick={() => add(s.entryServiceId, entry.priceCents ?? 0, planDetail)}><Plus />{entry.name} · {brl(entry.priceCents ?? 0)}</Button>}
    </>}
  </div>;
}
