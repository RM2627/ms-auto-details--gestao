"use client";
/* Página pública "Acompanhe seu serviço": o cliente abre pelo link que recebe no WhatsApp.
   Atualiza sozinha e, se o cliente permitir, avisa com notificação quando a etapa muda. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BellRing, Car, Check, MessageCircle, ShieldCheck, ShieldOff } from "lucide-react";
import { PixCode } from "@/components/pix";
import { pixPayload } from "@/lib/pix";
import { rpc, camelize } from "@/lib/api-client";
import { sitePath } from "@/lib/site-path";
import { publicStepIndex, publicSteps } from "@/lib/tracking-rules";
import { PLAN_LABEL, dateLabel, memberStatus, monthName, planPrice, type ProgramCharge, type ProgramPayment, type ProgramPlan, type ProgramVisit } from "@/lib/program-rules";
import { parseProgramSettings, todayISO } from "@/lib/program";

const money = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v / 100);
const when = (iso?: string | null) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
type PublicWorkOrder = {
  number: number; status: string; createdAt: string; receivedAt: string | null; startedAt: string | null; finishedAt: string | null; deliveredAt: string | null;
  date: string; time: string; client: string; amountCents: number; paid: boolean;
  vehicle: { brand: string; model: string; color: string } | null;
  items: { description: string; quantity: number }[];
  company: { tradeName: string; contact: string; instagram: string } | null;
  pix: { key: string; name: string; city: string; amountCents: number } | null;
  photos?: { stage: "before" | "after"; key: string }[];
};

type PublicProgram = { plan: ProgramPlan; payment: ProgramPayment; weekday: number; time: string; visits: ProgramVisit[]; charges: ProgramCharge[]; settings: Record<string, unknown> };

/** Selo do Programa Carro Protegido, para quem participa. */
function ProtectedSeal({ program }: { program: PublicProgram }) {
  const settings = parseProgramSettings(program.settings);
  const today = todayISO();
  const st = memberStatus({ plan: program.plan, payment: program.payment, charges: program.charges, weekday: program.weekday, visits: program.visits.map((v) => ({ ...v, realMinutes: null })) }, settings, today);
  const mName = monthName(today.slice(0, 7));
  if (st.state === "sem_entrada") return null;
  const ok = st.state === "protegido";
  const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return <section className={`rounded-2xl p-4 ${ok ? "bg-neutral-950 text-white" : "border border-red-200 bg-red-50 text-red-900"}`}>
    <div className="flex items-center gap-3">
      <span className={`grid size-10 shrink-0 place-items-center rounded-full ${ok ? "bg-red-600" : "bg-red-100"}`}>{ok ? <ShieldCheck className="size-5" /> : <ShieldOff className="size-5" />}</span>
      <div><p className="font-bold">{ok ? "Carro protegido MS" : "Proteção vencida"}</p>
        <p className={`text-sm ${ok ? "text-neutral-300" : ""}`}>{ok ? `Plano ${PLAN_LABEL[program.plan].toLowerCase()} · válido até ${dateLabel(st.validUntil!)}` : "Agende uma Detalhada com Proteção para voltar ao preço do plano."}</p></div>
    </div>
    {ok && <dl className="mt-3 grid grid-cols-2 gap-y-1 text-sm">
      <dt className="text-neutral-400">Próxima lavagem</dt><dd className="text-right">{dateLabel(st.nextDate)}, {program.time}</dd>
      {program.payment === "mensal" && st.monthCharge
        ? <><dt className="text-neutral-400">Mês de {mName}</dt><dd className={`text-right font-semibold ${st.monthCharge.status === "recebido" ? "text-emerald-400" : "text-amber-300"}`}>{st.monthCharge.status === "recebido" ? "pago ✓" : "a pagar"}</dd>
          <dt className="text-neutral-400">Lavagens do mês</dt><dd className="text-right">{Math.min(st.usedThisMonth, st.monthCharge.washes)} de {st.monthCharge.washes} usadas</dd></>
        : <><dt className="text-neutral-400">Lavagens neste mês</dt><dd className="text-right">{st.usedThisMonth}</dd>
          <dt className="text-neutral-400">Sua lavagem sai por</dt><dd className="text-right font-semibold">{brl(planPrice(program.plan, settings, program.payment))}</dd></>}
      {st.renewalDue && <><dt className="text-neutral-400">Renovação</dt><dd className="text-right">{st.renewalDue.slice(8, 10)}/{st.renewalDue.slice(5, 7)}{st.renewalEligible ? ` · ${brl(settings.renewalCents)}` : ""}</dd></>}
    </dl>}
    {ok && <p className="mt-2 text-xs text-neutral-400">A lavagem não acumula: se faltar no dia, vale a da próxima vez. Para manter a proteção, evite lavar com detergente ou em lava-rápido com escovas.</p>}
  </section>;
}

const photoUrl = (key: string) => `${(process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "")}/storage/v1/object/public/os-cliente/${key}`;

/** Antes e depois: fotos lado a lado, tocar abre grande. */
function BeforeAfter({ photos }: { photos: { stage: "before" | "after"; key: string }[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const groups = [{ stage: "before", label: "Antes" }, { stage: "after", label: "Depois" }].map((g) => ({ ...g, list: photos.filter((p) => p.stage === g.stage) })).filter((g) => g.list.length);
  return <section className="space-y-3 rounded-2xl border p-4">
    <h2 className="font-bold">Antes e depois</h2>
    {groups.map((g) => <div key={g.stage} className="space-y-1.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{g.label}</p>
      <div className="flex snap-x gap-2 overflow-x-auto pb-1">{g.list.map((p) => <button key={p.key} type="button" onClick={() => setOpen(p.key)} className="w-40 shrink-0 snap-start overflow-hidden rounded-xl bg-neutral-100 sm:w-48">
        {/* eslint-disable-next-line @next/next/no-img-element -- foto do Storage */}
        <img src={photoUrl(p.key)} alt={`${g.label} do serviço`} loading="lazy" className="aspect-[4/3] w-full object-cover" />
      </button>)}</div>
    </div>)}
    {open && <div role="dialog" aria-label="Foto" className="fixed inset-0 z-50 grid place-items-center bg-black/90 p-3" onClick={() => setOpen(null)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- foto do Storage */}
      <img src={photoUrl(open)} alt="Foto do serviço" className="max-h-full max-w-full rounded-lg object-contain" />
      <span className="absolute right-4 top-4 rounded-full bg-white/15 px-3 py-1 text-sm text-white">Fechar</span>
    </div>}
  </section>;
}

const headline: Record<string, { title: string; text: string }> = {
  aguardando: { title: "Serviço agendado", text: "Estamos esperando seu veículo." },
  recebido: { title: "Veículo recebido", text: "Seu veículo já está com a gente. O serviço vai começar." },
  em_execucao: { title: "Em execução", text: "Estamos cuidando do seu veículo agora." },
  aguardando_finalizacao: { title: "Quase pronto", text: "Estamos finalizando os últimos detalhes." },
  concluido: { title: "Pronto para retirar!", text: "O serviço foi concluído. Pode vir buscar." },
  entregue: { title: "Entregue", text: "Obrigado pela confiança!" },
  cancelado: { title: "Serviço cancelado", text: "Fale com a gente se tiver alguma dúvida." },
};

async function notify(title: string, body: string) {
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration() ?? await navigator.serviceWorker.register(sitePath("/sw.js"), { scope: sitePath("/") });
      await reg.showNotification(title, { body, icon: sitePath("/apple-touch-icon.png"), tag: "ms-acompanhar" });
      return;
    }
    new Notification(title, { body });
  } catch { /* sem notificação: a página continua mostrando a etapa */ }
}

export default function TrackingPage() {
  const [data, setData] = useState<PublicWorkOrder | null>(null), [error, setError] = useState("");
  const [alerts, setAlerts] = useState<NotificationPermission | "indisponivel">("default");
  const last = useRef<string | null>(null), token = useRef("");
  const [program, setProgram] = useState<PublicProgram | null>(null);

  const load = useCallback(async () => {
    try {
      const result = camelize(await rpc("ms_public_work_order", { p_token: token.current }, false)) as PublicWorkOrder | null;
      if (!result) throw new Error("Serviço não encontrado. Peça um novo link à MS AUTO DETAILS.");
      if (last.current && last.current !== result.status && typeof Notification !== "undefined" && Notification.permission === "granted") {
        const h = headline[result.status] ?? headline.aguardando;
        void notify(`${result.company?.tradeName || "MS AUTO DETAILS"}: ${h.title}`, h.text);
      }
      last.current = result.status;
      setData(result); setError("");
      rpc("ms_public_program", { p_token: token.current }, false).then((p) => setProgram(p ? camelize(p) as PublicProgram : null), () => undefined);
      document.title = `${headline[result.status]?.title ?? "Seu serviço"} — ${result.company?.tradeName || "MS AUTO DETAILS"}`;
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar."); }
  }, []);

  useEffect(() => {
    token.current = new URLSearchParams(window.location.search).get("t") || "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token.current)) { queueMicrotask(() => setError("Link de acompanhamento inválido.")); return; }
    queueMicrotask(() => setAlerts(typeof Notification === "undefined" ? "indisponivel" : Notification.permission));
    void load();
    const timer = setInterval(() => { void load(); }, 30_000);
    const onShow = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onShow); };
  }, [load]);

  if (!data) return <main className="grid min-h-screen place-items-center bg-neutral-950 p-5"><section className="max-w-lg rounded-2xl bg-white p-7"><h1 className="mb-3 text-xl font-black italic text-red-700">MS AUTO DETAILS</h1><p role={error ? "alert" : "status"}>{error || "Carregando…"}</p></section></main>;
  const company = data.company?.tradeName || "MS AUTO DETAILS", h = headline[data.status] ?? headline.aguardando;
  const step = publicStepIndex(data.status), canceled = data.status === "cancelado", ready = data.status === "concluido";
  const vehicle = data.vehicle ? [data.vehicle.brand, data.vehicle.model].filter(Boolean).join(" ") : "";
  const digits = (data.company?.contact || "").replace(/\D/g, ""), phone = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;
  const times: Record<string, string | null> = { aguardando: null, recebido: data.receivedAt, em_execucao: data.startedAt, concluido: data.finishedAt, entregue: data.deliveredAt };
  let pixCode = "";
  if (data.pix && !data.paid) { try { pixCode = pixPayload({ key: data.pix.key, name: data.pix.name, city: data.pix.city, amountCents: data.pix.amountCents, txid: `OS${data.number}` }); } catch { pixCode = ""; } }

  return <main className="min-h-screen bg-neutral-950 px-3 py-6 text-neutral-900 sm:py-10">
    <article className="mx-auto max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl">
      <header className="bg-neutral-950 px-6 py-5 text-white">
        <p className="text-lg font-black italic"><span className="text-red-600">{company.split(" ")[0]}</span> {company.split(" ").slice(1).join(" ")}</p>
        <p className="text-sm text-neutral-400">Acompanhe seu serviço · OS nº {String(data.number).padStart(4, "0")}</p>
      </header>
      <div className="space-y-6 p-6">
        <section className={`rounded-2xl p-5 text-center ${canceled ? "bg-neutral-100" : ready ? "bg-emerald-600 text-white" : "bg-red-50"}`} aria-live="polite">
          <p className="text-sm">{data.client ? `Olá, ${data.client}!` : "Olá!"}</p>
          <h1 className="mt-1 text-2xl font-black">{h.title}</h1>
          <p className={`mt-1 text-sm ${ready ? "text-emerald-50" : "text-neutral-600"}`}>{h.text}</p>
        </section>

        {!canceled && <ol className="space-y-0" aria-label="Etapas do serviço">{publicSteps.map((s, i) => {
          const done = i < step, current = i === step, t = times[s.id];
          return <li key={s.id} className="flex gap-3">
            <div className="flex flex-col items-center"><span className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${done ? "bg-red-700 text-white" : current ? "bg-red-700 text-white ring-4 ring-red-100" : "bg-neutral-200 text-neutral-500"}`}>{done ? <Check className="size-4" /> : i + 1}</span>{i < publicSteps.length - 1 && <span className={`w-0.5 flex-1 ${i < step ? "bg-red-700" : "bg-neutral-200"}`} style={{ minHeight: 20 }} />}</div>
            <div className="pb-4"><p className={`font-semibold ${current ? "text-neutral-950" : done ? "text-neutral-700" : "text-neutral-400"}`}>{s.label}</p>
              <p className="text-xs text-neutral-500">{s.id === "aguardando" ? `${data.date.split("-").reverse().join("/")} às ${data.time}` : t ? when(t) : ""}</p></div>
          </li>;
        })}</ol>}

        <section className="space-y-2 rounded-2xl border p-4 text-sm">
          {vehicle && <p className="flex items-center gap-2 font-semibold"><Car className="size-4 text-neutral-400" />{vehicle}{data.vehicle?.color ? ` · ${data.vehicle.color}` : ""}</p>}
          <ul className="space-y-1">{data.items.map((i, k) => <li key={k}>{i.quantity > 1 ? `${i.quantity}× ` : ""}{i.description}</li>)}</ul>
          <p className="flex justify-between border-t pt-2"><span className="text-neutral-500">Valor</span><strong className="tabular-nums">{money(data.amountCents)}</strong></p>
          {data.paid && <p className="font-medium text-emerald-700"><Check className="mr-1 inline size-4" />Pagamento recebido. Obrigado!</p>}
        </section>

        {program && <ProtectedSeal program={program} />}
        {data.photos && data.photos.length > 0 && <BeforeAfter photos={data.photos} />}

        {pixCode && <section className={`rounded-2xl border p-5 ${ready ? "border-emerald-300 bg-emerald-50" : "border-neutral-200"}`}>
          <h2 className="text-lg font-bold">Pagar com Pix</h2>
          <p className="mb-4 mt-1 text-sm text-neutral-600">Escaneie o QR Code no app do seu banco ou copie o código.</p>
          <PixCode code={pixCode} amountCents={data.pix!.amountCents} receiver={data.pix!.name} />
        </section>}

        {!canceled && data.status !== "entregue" && alerts !== "indisponivel" && <section className="rounded-2xl bg-neutral-50 p-4 text-sm">
          {alerts === "granted" ? <p className="flex items-center gap-2 text-emerald-800"><BellRing className="size-4" />Avisos ligados. Deixe esta página aberta (pode ser em segundo plano) para ser avisado quando a etapa mudar.</p>
            : alerts === "denied" ? <p className="text-neutral-500">Os avisos estão bloqueados no seu navegador. A página continua se atualizando sozinha.</p>
            : <button type="button" className="flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-3 font-semibold text-white" onClick={async () => { try { setAlerts(await Notification.requestPermission()); } catch { setAlerts("denied"); } }}><Bell className="size-4" />Avisar-me quando mudar de etapa</button>}
        </section>}

        {phone && <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-xl border border-emerald-600 px-4 py-3 font-semibold text-emerald-700"><MessageCircle className="size-4" />Falar com a {company}</a>}
        <p className="text-center text-xs text-neutral-400">Esta página se atualiza sozinha.</p>
      </div>
    </article>
  </main>;
}
