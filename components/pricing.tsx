"use client";
/* Precificação pelo tempo: Minha hora de trabalho, tempo e custo de cada serviço com preço sugerido,
   ranking de lucro por hora e, no orçamento, o termômetro e os botões de tempo extra. */
import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Clock, Gauge, Plus, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorBox, Form, Loading, PageHeader, Panel, Segmented, TextField, useLoad } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { usePricing } from "@/components/sales";
import { isAutomotive, sizedPrice, type PricingData } from "@/lib/sales-rules";
import { parseMoneyInput, type QuoteDraft } from "@/lib/quote-calculator";
import {
  BAND_TEXT, EXTRA_TIME_LABEL, TIME_STEPS, bandFor, extraTimeDetail, extraTimeMinutes, extraTimePriceCents, formatMinutes, hourCostCents,
  isConfigured, learnFromJobs, loadPricingConfig, loadPricingJobs, minutesFor, priceBreakdown, pricingCall, quoteHealth, ranking, timeWarning,
  type Band, type PricedService, type PricingSettings, type ServiceLearning, type VehicleSize,
} from "@/lib/pricing";

const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const money = (cents: number | null | undefined) => cents == null ? "" : (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SIZE_LABEL: Record<VehicleSize, string> = { carro: "Hatch e sedã", suv: "SUV", caminhonete: "Caminhonete" };
const BAND_STYLE: Record<Band, string> = {
  abaixo: "border-red-200 bg-red-50 text-red-800",
  pouco: "border-amber-200 bg-amber-50 text-amber-900",
  saudavel: "border-emerald-200 bg-emerald-50 text-emerald-800",
};
const BAND_DOT: Record<Band, string> = { abaixo: "🔴", pouco: "🟡", saudavel: "🟢" };

export function usePricingConfig() {
  const { revision } = useGestao();
  return useLoad(loadPricingConfig, [revision]);
}

function BandTag({ band }: { band: Band }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${BAND_STYLE[band]}`}>{BAND_DOT[band]} {BAND_TEXT[band]}</span>;
}

/* ------------------------------ Minha hora de trabalho ------------------------------ */
function HourForm({ settings, hint, hintMonths, onSaved }: { settings: PricingSettings; hint: number; hintMonths: number; onSaved: () => void }) {
  const [v, setV] = useState({
    fixed: money(settings.fixedCostsCents), salary: money(settings.salaryCents), equipment: money(settings.equipmentCents),
    hours: String(settings.productiveHours), margin: String(settings.marginPercent), fee: String(settings.cardFeeHundredths / 100).replace(".", ","),
    suv: String(settings.suvTimePercent), pickup: String(settings.pickupTimePercent),
  });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  let preview: PricingSettings | null = null;
  try { preview = parse(); } catch { preview = null; }
  function parse(): PricingSettings {
    const int = (s: string, label: string, max: number, min = 0) => { const n = Number(s.trim()); if (!/^\d+$/.test(s.trim()) || n < min || n > max) throw new Error(`Confira ${label}.`); return n; };
    const fee = v.fee.trim() ? Math.round(Number(v.fee.trim().replace(",", ".")) * 100) : 0;
    if (!Number.isFinite(fee) || fee < 0 || fee > 2000) throw new Error("Confira a taxa da maquininha (0 a 20%).");
    return {
      fixedCostsCents: parseMoneyInput(v.fixed, true), salaryCents: parseMoneyInput(v.salary, true), equipmentCents: parseMoneyInput(v.equipment, true),
      productiveHours: int(v.hours, "as horas trabalhadas (1 a 400)", 400, 1), marginPercent: int(v.margin, "o lucro desejado (0 a 80%)", 80),
      cardFeeHundredths: fee, suvTimePercent: int(v.suv, "o tempo a mais da SUV", 200), pickupTimePercent: int(v.pickup, "o tempo a mais da caminhonete", 200),
    };
  }
  return <Form submitLabel="Salvar minha hora" onSubmit={async () => {
    const s = parse();
    await pricingCall("settings_save", Object.fromEntries(Object.entries(s).map(([k, n]) => [k, String(n)])));
    toast.success("Hora de trabalho salva."); onSaved();
  }}>
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField label="Custos fixos do mês (R$)" inputMode="decimal" value={v.fixed} onChange={set("fixed")} placeholder="0,00"
        hint={hintMonths > 0 ? `Pelo Extrato, a média dos últimos 3 meses (sem produtos e equipamentos) é ${brl(hint)}.` : "Água, luz, aluguel, MEI, internet, celular."} />
      <TextField label="Quanto você quer tirar por mês (R$)" inputMode="decimal" value={v.salary} onChange={set("salary")} placeholder="0,00" hint="O seu salário." />
      <TextField label="Desgaste de equipamentos por mês (R$)" inputMode="decimal" value={v.equipment} onChange={set("equipment")} placeholder="0,00" hint="Ex.: lavadora de R$ 1.800 que dura 3 anos ≈ R$ 50 por mês." />
      <TextField label="Horas que você trabalha em carro no mês" type="number" inputMode="numeric" min={1} max={400} value={v.hours} onChange={set("hours")} hint="Só o tempo com a mão no serviço. Sem deslocamento e tempo parado." />
    </div>
    <div className="rounded-2xl bg-neutral-950 p-4 text-white">
      <p className="text-xs uppercase tracking-wide text-neutral-400">Custo da sua hora</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{preview ? brl(hourCostCents(preview)) : "—"}</p>
      <p className="mt-1 text-xs text-neutral-400">{preview ? `(${brl(preview.fixedCostsCents)} + ${brl(preview.salaryCents)} + ${brl(preview.equipmentCents)}) ÷ ${preview.productiveHours} h` : "Confira os valores acima."}</p>
    </div>
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <TextField label="Lucro desejado (%)" type="number" inputMode="numeric" min={0} max={80} value={v.margin} onChange={set("margin")} hint="Para guardar e reinvestir." />
      <TextField label="Taxa da maquininha (%)" inputMode="decimal" value={v.fee} onChange={set("fee")} hint="0 se não quiser contar." />
      <TextField label="SUV leva a mais (%)" type="number" inputMode="numeric" min={0} max={200} value={v.suv} onChange={set("suv")} />
      <TextField label="Caminhonete leva a mais (%)" type="number" inputMode="numeric" min={0} max={200} value={v.pickup} onChange={set("pickup")} />
    </div>
  </Form>;
}

/* ------------------------------ Tempo e custo de cada serviço ------------------------------ */
function effectivePrice(s: PricedService, size: VehicleSize, pricing: PricingData | null) {
  if (s.priceCents == null) return null;
  if (size === "carro") return s.priceCents;
  if (!pricing) return size === "suv" ? s.priceSuvCents ?? null : s.pricePickupCents ?? null;
  return sizedPrice(s.priceCents, size === "suv" ? s.priceSuvCents : s.pricePickupCents, size, pricing.settings);
}

function ServiceRow({ service, settings, learned, pricing, onSaved }: { service: PricedService; settings: PricingSettings; learned?: ServiceLearning; pricing: PricingData | null; onSaved: () => void }) {
  const [minutes, setMinutes] = useState(service.estimatedMinutes ? String(service.estimatedMinutes) : "");
  const [product, setProduct] = useState(money(service.productCostCents));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const auto = pricing ? isAutomotive(service, pricing.segments) : true;
  const min = /^\d+$/.test(minutes) ? Number(minutes) : 0;
  let productCents = 0, productOk = true;
  try { productCents = product.trim() ? parseMoneyInput(product) : learned?.productCostCents ?? 0; } catch { productOk = false; }
  const changed = minutes !== (service.estimatedMinutes ? String(service.estimatedMinutes) : "") || product !== money(service.productCostCents);
  const warn = timeWarning(service.estimatedMinutes, learned);
  const sizes: VehicleSize[] = auto ? ["carro", "suv", "caminhonete"] : ["carro"];
  const rows = min >= 5 && productOk ? sizes.map((size) => {
    const b = priceBreakdown(minutesFor(min, size, settings), productCents, settings);
    const current = effectivePrice(service, size, pricing);
    return { size, current, ...b, band: current == null ? null : bandFor(current, b) };
  }) : [];
  const main = rows[0];

  async function save(extra: Record<string, string> = {}, message = "Serviço atualizado.") {
    if (busy) return;
    if (minutes && (min < 5 || min > 2880)) { toast.error("Use um tempo de 5 a 2.880 minutos."); return; }
    if (!productOk) { toast.error("Confira o custo de produto."); return; }
    setBusy(true);
    try {
      await pricingCall("service_save", { id: service.id, estimatedMinutes: minutes, productCostCents: product.trim() ? String(parseMoneyInput(product)) : "", ...extra });
      toast.success(message); onSaved();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setBusy(false); }
  }

  return <li className="rounded-2xl border border-neutral-200 bg-white p-3 sm:p-4">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-medium text-neutral-950">{service.name}</p>
        <p className="text-xs text-neutral-500">Preço atual {service.priceCents == null ? "não definido" : brl(service.priceCents)}{service.active === false ? " · desativado" : ""}</p>
      </div>
      {main?.band && <BandTag band={main.band} />}
    </div>
    <div className="mt-3 grid grid-cols-2 gap-3">
      <label className="space-y-1 text-sm"><span className="font-medium">Tempo (min)</span><Input type="number" inputMode="numeric" min={5} max={2880} value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="Ex.: 90" /></label>
      <label className="space-y-1 text-sm"><span className="font-medium">Produto por serviço (R$)</span><Input inputMode="decimal" value={product} onChange={(e) => setProduct(e.target.value)} placeholder={learned?.productCostCents != null ? `Média: ${money(learned.productCostCents)}` : "0,00"} /></label>
    </div>
    {warn && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900"><Clock className="mr-1 inline size-3.5" />
      {warn.kind === "sem" ? `Pelas OS, este serviço leva em média ${formatMinutes(warn.realMinutes)}.` : `Você estima ${formatMinutes(service.estimatedMinutes ?? 0)}, mas leva em média ${formatMinutes(warn.realMinutes)} (${learned?.realSamples} serviços medidos).`}
      {" "}<button type="button" className="font-semibold underline" onClick={() => setMinutes(String(warn.realMinutes))}>Usar {formatMinutes(warn.realMinutes)}</button>
    </p>}
    {!product.trim() && learned?.productCostCents != null && <p className="mt-2 text-xs text-neutral-500">Sem custo de produto preenchido: usando a média do estoque, {brl(learned.productCostCents)}.</p>}
    {main ? <div className="mt-3 rounded-xl bg-neutral-50 p-3 text-sm">
      <p className="text-neutral-600">{formatMinutes(main.minutes)} × sua hora = {brl(main.laborCents)} · produtos {brl(main.productCents)} · <b>custo {brl(main.costCents)}</b></p>
      <p className="mt-1 text-base">Preço sugerido: <b className="tabular-nums">{brl(main.suggestedCents)}</b></p>
      {main.current != null && main.current >= main.suggestedCents && <p className="mt-1 text-xs text-emerald-800">Seu preço já cobre o custo e o lucro desejado.</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {(main.current == null || main.current < main.suggestedCents) && <Button type="button" size="sm" disabled={busy} onClick={() => save({ priceCents: String(main.suggestedCents) }, `Preço de ${service.name} agora é ${brl(main.suggestedCents)}.`)}>Usar {brl(main.suggestedCents)}</Button>}
        {rows.length > 1 && <Button type="button" size="sm" variant="outline" onClick={() => setOpen(!open)}>SUV e caminhonete<ChevronDown className={`transition ${open ? "rotate-180" : ""}`} /></Button>}
      </div>
      {open && <ul className="mt-3 space-y-2 border-t border-neutral-200 pt-3">{rows.slice(1).map((r) => <li key={r.size} className="flex flex-wrap items-center justify-between gap-2">
        <span>{SIZE_LABEL[r.size]} · {formatMinutes(r.minutes)} · atual {r.current == null ? "—" : brl(r.current)} · sugerido <b>{brl(r.suggestedCents)}</b> {r.band && <BandTag band={r.band} />}</span>
        {(r.current == null || r.current < r.suggestedCents) && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => save({ [r.size === "suv" ? "priceSuvCents" : "pricePickupCents"]: String(r.suggestedCents) }, `Preço de ${SIZE_LABEL[r.size]} atualizado.`)}>Usar</Button>}
      </li>)}</ul>}
    </div> : <p className="mt-3 text-xs text-neutral-500">Preencha o tempo para ver o preço sugerido.</p>}
    {changed && <Button type="button" className="mt-3 w-full" variant="secondary" disabled={busy} onClick={() => save()}>Salvar tempo e produto</Button>}
  </li>;
}

/* ------------------------------ Ranking ------------------------------ */
function Ranking({ services, settings }: { services: PricedService[]; settings: PricingSettings }) {
  const [months, setMonths] = useState<"1" | "3" | "12">("1");
  const jobs = useLoad(() => loadPricingJobs(Number(months)), [months]);
  const hour = hourCostCents(settings);
  const rows = jobs.data ? ranking(jobs.data, services, settings) : [];
  return <Panel title={<span className="flex items-center gap-2"><TrendingUp className="size-4 text-red-700" />Qual serviço vale mais a pena</span>} description="Quanto cada serviço deixa por hora: recebido menos produtos e custos, dividido pelo tempo. Usa o tempo real da OS quando existe.">
    <Segmented label="Período" value={months} onChange={setMonths} options={[{ value: "1", label: "Este mês" }, { value: "3", label: "3 meses" }, { value: "12", label: "12 meses" }]} />
    {jobs.loading ? <Loading /> : jobs.error ? <ErrorBox error={jobs.error} onRetry={jobs.reload} /> : !rows.length
      ? <p className="mt-4 text-sm text-neutral-500">Ainda não há serviços com tempo neste período. Os serviços aparecem aqui quando têm tempo preenchido ou foram feitos com OS.</p>
      : <ul className="mt-4 space-y-2">{rows.map((r, i) => {
        const band: Band = r.perHourCents < hour ? "abaixo" : r.perHourCents < hour / Math.max(0.1, 1 - settings.marginPercent / 100) ? "pouco" : "saudavel";
        return <li key={r.serviceId} className="flex items-center gap-3 rounded-xl border border-neutral-200 p-3">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-neutral-100 text-xs font-bold">{i + 1}</span>
          <div className="min-w-0 flex-1"><p className="truncate font-medium">{r.name}</p><p className="text-xs text-neutral-500">{r.count}× · {formatMinutes(r.minutes)} {r.measured ? "medidos" : "estimados"} · recebido {brl(r.revenueCents)}</p></div>
          <div className="text-right"><p className="font-bold tabular-nums">{brl(r.perHourCents)}/h</p>{hour > 0 && <p className="text-[11px]">{BAND_DOT[band]}</p>}</div>
        </li>;
      })}</ul>}
    {hour > 0 && rows.length > 0 && <p className="mt-3 text-xs text-neutral-500">Sua hora custa {brl(hour)}. Abaixo disso, o serviço não paga a sua hora.</p>}
  </Panel>;
}

/* ------------------------------ Tela ------------------------------ */
export function PricingView() {
  const config = usePricingConfig();
  const pricing = usePricing().data ?? null;
  const jobs = useLoad(() => loadPricingJobs(12), [config.data]);
  const [filter, setFilter] = useState<"todos" | "sem">("todos");
  if (config.loading && !config.data) return <Loading />;
  if (config.error || !config.data) return <ErrorBox error={config.error || "Não foi possível carregar."} onRetry={config.reload} />;
  const { settings, services } = config.data;
  const learned = learnFromJobs(jobs.data ?? [], services, settings);
  const active = services.filter((s) => s.active !== false);
  const missing = active.filter((s) => !s.estimatedMinutes).length;
  const shown = filter === "sem" ? active.filter((s) => !s.estimatedMinutes) : active;
  const categories = [...new Set(shown.map((s) => s.category))];
  return <div className="space-y-5">
    <PageHeader eyebrow="Financeiro" title="Precificação" description="Quanto vale a sua hora, quanto cada serviço custa e o preço que paga a conta com lucro." />
    <Panel title={<span className="flex items-center gap-2"><Gauge className="size-4 text-red-700" />Minha hora de trabalho</span>} description="A base de todas as contas. Nada muda nos preços sem você tocar em “Usar”.">
      <HourForm key={JSON.stringify(settings)} settings={settings} hint={config.data.fixedCostsHintCents} hintMonths={config.data.monthsWithExpenses} onSaved={config.reload} />
    </Panel>
    {isConfigured(settings) ? <>
      <Panel title={<span className="flex items-center gap-2"><Clock className="size-4 text-red-700" />Tempo e custo de cada serviço</span>} description="Preencha o tempo de cada serviço em carro de porte normal. O sistema calcula o preço sugerido, arredondado de 5 em 5.">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Segmented label="Mostrar" value={filter} onChange={setFilter} options={[{ value: "todos", label: "Todos" }, { value: "sem", label: `Sem tempo (${missing})` }]} />
        </div>
        {!shown.length ? <p className="text-sm text-neutral-500">Todos os serviços já têm tempo. 👍</p> : categories.map((c) => <div key={c} className="mb-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">{c}</p>
          <ul className="space-y-3">{shown.filter((s) => s.category === c).map((s) => <ServiceRow key={`${s.id}-${s.estimatedMinutes}-${s.productCostCents}-${s.priceCents}-${s.priceSuvCents}-${s.pricePickupCents}`} service={s} settings={settings} learned={learned.get(s.id)} pricing={pricing} onSaved={config.reload} />)}</ul>
        </div>)}
      </Panel>
      <Ranking services={services} settings={settings} />
    </> : <p className="rounded-2xl border border-dashed border-neutral-300 bg-white p-5 text-sm text-neutral-600">Preencha a sua hora de trabalho para ver o preço sugerido de cada serviço e o ranking.</p>}
  </div>;
}

/* ------------------------------ No orçamento ------------------------------ */
export function QuoteThermometer({ draft, onChange, totalCents }: { draft: QuoteDraft; onChange: (d: QuoteDraft) => void; totalCents: number }) {
  const config = usePricingConfig().data;
  if (!config || !isConfigured(config.settings)) return null;
  const { settings, services } = config;
  const size = (draft.vehicleSize ?? "carro") as VehicleSize;
  const items = draft.items.map((i) => {
    let unit = 0; try { unit = parseMoneyInput(i.unitPrice, true); } catch { unit = 0; }
    return { serviceId: i.catalogServiceId, quantity: /^\d+$/.test(i.quantity) ? Number(i.quantity) : 1, unitPriceCents: unit, details: i.details };
  });
  const health = quoteHealth({ items, totalCents, size, services, settings });
  const extraItem = draft.items.find((i) => extraTimeMinutes(i.details) > 0);

  function addTime(add: number) {
    if (extraItem) {
      const total = extraTimeMinutes(extraItem.details) + add;
      onChange({ ...draft, items: draft.items.map((i) => i.id === extraItem.id ? { ...i, details: extraTimeDetail(total), unitPrice: money(extraTimePriceCents(total, settings)), quantity: "1" } : i) });
      toast.success(`Tempo extra: ${formatMinutes(total)}.`);
      return;
    }
    const empty = draft.items.find((i) => !i.description && !i.unitPrice);
    const row = { description: EXTRA_TIME_LABEL, quantity: "1", unitPrice: money(extraTimePriceCents(add, settings)), details: extraTimeDetail(add) };
    onChange(empty
      ? { ...draft, items: draft.items.map((i) => i.id === empty.id ? { ...i, ...row } : i) }
      : { ...draft, items: [...draft.items, { id: Math.max(-1, ...draft.items.map((i) => i.id)) + 1, ...row }] });
    toast.success(`${EXTRA_TIME_LABEL}: +${formatMinutes(add)} (${brl(extraTimePriceCents(add, settings))}).`);
  }

  return <div className="space-y-3">
    {health && totalCents > 0 && <div className={`rounded-2xl border p-3 sm:p-4 ${BAND_STYLE[health.band]}`} aria-live="polite">
      <p className="text-sm">Você ganha</p>
      <p className="text-2xl font-bold tabular-nums">{brl(health.perHourCents)}/hora</p>
      <p className="mt-1 text-sm">Leva cerca de {formatMinutes(health.minutes)}{size !== "carro" ? ` (${size === "suv" ? "SUV" : "caminhonete"})` : ""} · sobra {brl(health.earnedCents)} depois de {brl(health.productCents)} em produtos{health.feeCents ? ` e ${brl(health.feeCents)} de taxa` : ""}.</p>
      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm"><BandTag band={health.band} /><span>Sua hora custa {brl(health.hourCents)}.</span></p>
      {health.band === "abaixo" && <p className="mt-2 text-sm font-medium">Esse valor não cobre o custo do serviço ({brl(health.costCents)}). Confira antes de mandar para o cliente.</p>}
      {health.missing.length > 0 && <p className="mt-2 text-xs opacity-80">Sem tempo cadastrado: {health.missing.join(", ")}. Preencha em Precificação para a conta ficar certa.</p>}
    </div>}
    <div className="rounded-2xl border border-neutral-200 bg-white p-3 sm:p-4">
      <p className="flex items-center gap-2 text-sm font-medium"><Clock className="size-4 text-red-700" />Pedido fora do catálogo? Cobre pelo tempo</p>
      <p className="mt-1 text-xs text-neutral-500">Entra como “{EXTRA_TIME_LABEL}”. O valor sai da sua hora, com lucro, arredondado de 5 em 5.{extraItem ? ` Agora: ${formatMinutes(extraTimeMinutes(extraItem.details))}.` : ""}</p>
      <div className="mt-2 grid grid-cols-3 gap-2">{TIME_STEPS.map((m) => <Button key={m} type="button" variant="outline" className="h-auto flex-col gap-0 py-2" onClick={() => addTime(m)}><span className="flex items-center gap-1 font-semibold"><Plus className="size-3.5" />{formatMinutes(m)}</span><span className="text-xs font-normal text-neutral-500">{brl(extraTimePriceCents(m, settings))}</span></Button>)}</div>
    </div>
  </div>;
}
