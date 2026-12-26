/* Programa Carro Protegido: selo, preço da manutenção, renovação e próximas lavagens. Regras puras, sem banco. */

export type ProgramPlan = "semanal" | "quinzenal" | "mensal";
export type ProgramPayment = "avulso" | "mensal";
export type ProgramCharge = { month: string; washes: number; amountCents?: number; status: string; incomeId?: number | null };
export type VisitKind = "entrada" | "renovacao" | "manutencao";
export type ProgramSettings = {
  enabled: boolean; entryServiceId: number | null; maintenanceServiceId: number | null; renewalServiceId: number | null;
  priceSemanal: number; priceQuinzenal: number; priceMensal: number; prepaidSemanal: number; prepaidQuinzenal: number; prepaidMensal: number; renewalCents: number; renewalMonths: number; renewalGraceDays: number;
  validSemanal: number; validQuinzenal: number; validMensal: number; maxGapDays: number;
};
export type ProgramVisit = { date: string; kinds: VisitKind[]; realMinutes: number | null };
export type ProgramMember = {
  id: number; clientId: number; vehicleId: number | null; plan: ProgramPlan; payment?: ProgramPayment; charges?: ProgramCharge[]; weekday: number; time: string; startDate: string; status: string; notes: string;
  client: string; phone: string; vehicle: { brand: string; model: string; plate: string; color: string } | null; visits: ProgramVisit[];
};

export const DEFAULT_PROGRAM: ProgramSettings = {
  enabled: true, entryServiceId: null, maintenanceServiceId: null, renewalServiceId: null,
  priceSemanal: 5500, priceQuinzenal: 6500, priceMensal: 6500, prepaidSemanal: 5000, prepaidQuinzenal: 6000, prepaidMensal: 6500, renewalCents: 20000, renewalMonths: 6, renewalGraceDays: 30,
  validSemanal: 14, validQuinzenal: 21, validMensal: 45, maxGapDays: 30,
};
export const PLAN_LABEL: Record<ProgramPlan, string> = { semanal: "Semanal", quinzenal: "Quinzenal", mensal: "Mensal" };
export const PLAN_PER_MONTH: Record<ProgramPlan, number> = { semanal: 4, quinzenal: 2, mensal: 1 };
const PLAN_INTERVAL: Record<ProgramPlan, number> = { semanal: 7, quinzenal: 14, mensal: 28 };
export const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Preço da lavagem de manutenção: a cada lavagem, ou com o mês pago adiantado. */
export function planPrice(plan: ProgramPlan, s: ProgramSettings, payment: ProgramPayment = "avulso") {
  if (payment === "mensal") return plan === "semanal" ? s.prepaidSemanal : plan === "quinzenal" ? s.prepaidQuinzenal : s.prepaidMensal;
  return plan === "semanal" ? s.priceSemanal : plan === "quinzenal" ? s.priceQuinzenal : s.priceMensal;
}
/** Valor do mês pago adiantado. */
export function monthPrice(plan: ProgramPlan, s: ProgramSettings) {
  return planPrice(plan, s, "mensal") * PLAN_PER_MONTH[plan];
}
export const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const monthName = (yyyyMm: string) => MONTHS[Number(yyyyMm.slice(5, 7)) - 1] ?? yyyyMm;
function planValidity(plan: ProgramPlan, s: ProgramSettings) {
  return plan === "semanal" ? s.validSemanal : plan === "quinzenal" ? s.validQuinzenal : s.validMensal;
}

/* Datas como "AAAA-MM-DD", sem fuso. */
const toDay = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return Date.UTC(y, m - 1, d) / 86_400_000; };
const fromDay = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
export const addDays = (iso: string, days: number) => fromDay(toDay(iso) + days);
export const daysBetween = (from: string, to: string) => toDay(to) - toDay(from);
export function addMonths(iso: string, months: number) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}
const weekdayOf = (iso: string) => new Date(toDay(iso) * 86_400_000).getUTCDay();
export function dateLabel(iso: string) {
  const [, m, d] = iso.split("-");
  return `${WEEKDAYS[weekdayOf(iso)]}, ${d}/${m}`;
}

export type MemberState = "sem_entrada" | "protegido" | "vencido";
export type MemberStatus = {
  state: MemberState; lastVisit: string | null; lastCycle: string | null; validUntil: string | null; daysLeft: number | null;
  renewalDue: string | null; daysToRenewal: number | null; renewalOpen: boolean; renewalEligible: boolean; longestGap: number;
  priceNowCents: number | null; nextDate: string; usedThisMonth: number; perMonth: number; avgMaintenanceMinutes: number | null; measured: number;
  /** Mês pago adiantado: cobrança deste mês e quantas lavagens pagas ainda restam. */
  monthCharge: ProgramCharge | null; prepaidLeft: number;
};

/** Situação do participante hoje: selo, preço da manutenção, renovação e próxima lavagem. */
export function memberStatus(m: Pick<ProgramMember, "plan" | "weekday" | "visits" | "payment" | "charges">, s: ProgramSettings, today: string): MemberStatus {
  const visits = [...m.visits].filter((v) => v.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const cycles = visits.filter((v) => v.kinds.includes("entrada") || v.kinds.includes("renovacao"));
  const lastCycle = cycles.at(-1)?.date ?? null;
  const lastVisit = visits.at(-1)?.date ?? null;
  const perMonth = PLAN_PER_MONTH[m.plan];
  const month = today.slice(0, 7);
  const usedThisMonth = visits.filter((v) => v.date.slice(0, 7) === month && v.kinds.includes("manutencao")).length;
  const maint = visits.filter((v) => v.kinds.length === 1 && v.kinds[0] === "manutencao" && v.realMinutes != null).slice(-8);
  const monthCharge = (m.charges ?? []).find((c) => c.month === month && c.status !== "cancelado") ?? null;
  const prepaidLeft = monthCharge ? Math.max(0, monthCharge.washes - usedThisMonth) : 0;
  const avgMaintenanceMinutes = maint.length ? Math.round(maint.reduce((a, v) => a + (v.realMinutes ?? 0), 0) / maint.length) : null;

  // Próxima lavagem: o dia da semana combinado, respeitando o intervalo do plano desde a última visita.
  const earliest = lastVisit ? addDays(lastVisit, PLAN_INTERVAL[m.plan] - 4) : today;
  let nextDate = earliest > today ? earliest : today;
  while (weekdayOf(nextDate) !== m.weekday) nextDate = addDays(nextDate, 1);

  if (!lastCycle || !lastVisit) {
    return { state: "sem_entrada", lastVisit, lastCycle, validUntil: null, daysLeft: null, renewalDue: null, daysToRenewal: null, renewalOpen: false, renewalEligible: false, longestGap: 0, priceNowCents: null, nextDate, usedThisMonth, perMonth, avgMaintenanceMinutes, measured: maint.length, monthCharge, prepaidLeft };
  }
  const renewalDue = addMonths(lastCycle, s.renewalMonths);
  const byVisit = addDays(lastVisit, planValidity(m.plan, s));
  const byRenewal = addDays(renewalDue, s.renewalGraceDays);
  const validUntil = byVisit < byRenewal ? byVisit : byRenewal;
  const protectedNow = today <= validUntil;
  // Maior intervalo sem vir desde a última Detalhada (até hoje).
  const since = visits.filter((v) => v.date >= lastCycle).map((v) => v.date);
  let longestGap = 0;
  for (let i = 1; i < since.length; i++) longestGap = Math.max(longestGap, daysBetween(since[i - 1], since[i]));
  longestGap = Math.max(longestGap, daysBetween(since.at(-1)!, today));
  const daysToRenewal = daysBetween(today, renewalDue);
  return {
    state: protectedNow ? "protegido" : "vencido", lastVisit, lastCycle, validUntil, daysLeft: daysBetween(today, validUntil),
    renewalDue, daysToRenewal, renewalOpen: daysToRenewal <= 15, renewalEligible: protectedNow && longestGap <= s.maxGapDays, longestGap,
    priceNowCents: protectedNow ? planPrice(m.plan, s, m.payment) : null, nextDate, usedThisMonth, perMonth, avgMaintenanceMinutes, measured: maint.length, monthCharge, prepaidLeft,
  };
}

/** Até quantos minutos a lavagem de manutenção paga a sua hora. */
export function timeLimitMinutes(priceCents: number, productCents: number, hourCents: number) {
  if (hourCents <= 0) return null;
  return Math.floor((priceCents - productCents) * 60 / hourCents);
}

export type ProgramAlert = { kind: "lavagem" | "selo" | "renovacao" | "tempo" | "mes"; title: string; message: string | null };

const first = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** O que avisar hoje para cada participante (com a mensagem pronta para o WhatsApp). */
export function memberAlerts(m: ProgramMember, st: MemberStatus, s: ProgramSettings, today: string, opts: { limitMinutes?: number | null } = {}): ProgramAlert[] {
  const out: ProgramAlert[] = [];
  const name = first(m.client);
  const car = m.vehicle ? `${m.vehicle.model}${m.vehicle.plate ? ` (${m.vehicle.plate})` : ""}` : "seu carro";
  if (st.state === "sem_entrada") {
    out.push({ kind: "selo", title: "Falta a Detalhada com Proteção", message: `Olá, ${name}! Aqui é da MS Auto Details. Para começar o Programa Carro Protegido, vamos agendar a Detalhada com Proteção do ${car}? Depois dela, as suas lavagens de manutenção saem por ${money(planPrice(m.plan, s))}, ou ${money(planPrice(m.plan, s, "mensal"))} deixando o mês pago.` });
    return out;
  }
  const untilNext = daysBetween(today, st.nextDate);
  if (st.state === "protegido" && untilNext <= 1) {
    out.push({ kind: "lavagem", title: untilNext === 0 ? "Lavagem hoje" : "Lavagem amanhã", message: `Olá, ${name}! Aqui é da MS Auto Details. Lembrando da lavagem de manutenção do ${car} ${untilNext === 0 ? "hoje" : "amanhã"} (${dateLabel(st.nextDate)}) às ${m.time}. Podemos confirmar?` });
  }
  if (st.state === "protegido" && st.daysLeft != null && st.daysLeft <= 5) {
    out.push({ kind: "selo", title: `Selo vence em ${st.daysLeft} ${st.daysLeft === 1 ? "dia" : "dias"}`, message: `Olá, ${name}! A proteção do ${car} está valendo até ${dateLabel(st.validUntil!)}. Vamos agendar a lavagem de manutenção para manter o preço especial de ${money(planPrice(m.plan, s, m.payment))}?` });
  }
  if (st.state === "vencido") {
    out.push({ kind: "selo", title: "Selo vencido", message: `Olá, ${name}! Sentimos sua falta na MS. A proteção do ${car} venceu. Para voltar ao Programa Carro Protegido, é só agendar uma Detalhada com Proteção.` });
  }
  if (st.state === "protegido" && st.renewalOpen) {
    out.push({ kind: "renovacao", title: st.renewalEligible ? "Renovação com desconto" : "Hora da renovação", message: st.renewalEligible
      ? `Olá, ${name}! Já são ${s.renewalMonths} meses de Carro Protegido. A renovação da Detalhada com Proteção do ${car} sai por ${money(s.renewalCents)}, com desconto por você ter mantido as lavagens em dia. Qual o melhor dia?`
      : `Olá, ${name}! Chegou a hora de renovar a Detalhada com Proteção do ${car} para manter o selo do Programa Carro Protegido. Qual o melhor dia?` });
  }
  if (st.state === "protegido" && m.payment === "mensal") {
    const mm = today.slice(0, 7);
    if (!st.monthCharge) out.push({ kind: "mes", title: `Mês de ${monthName(mm)} ainda não lançado`, message: null });
    else if (st.monthCharge.status === "pendente") out.push({ kind: "mes", title: `Mês de ${monthName(mm)} a receber · ${money(st.monthCharge.amountCents ?? monthPrice(m.plan, s))}`, message: `Olá, ${name}! Aqui é da MS Auto Details. O Carro Protegido de ${monthName(mm)} (${st.monthCharge.washes} ${st.monthCharge.washes === 1 ? "lavagem" : "lavagens"}) fica em ${money(st.monthCharge.amountCents ?? monthPrice(m.plan, s))}. Pode pagar pelo Pix, e as lavagens do mês já ficam garantidas.` });
  }
  if (opts.limitMinutes != null && st.avgMaintenanceMinutes != null && st.measured >= 2 && st.avgMaintenanceMinutes > opts.limitMinutes) {
    out.push({ kind: "tempo", title: `Leva ${st.avgMaintenanceMinutes} min em média (limite ${opts.limitMinutes} min)`, message: null });
  }
  return out;
}

/** Quantas vezes o dia fixo ainda cai neste mês, a partir de hoje. */
export function weekdaysLeftInMonth(weekday: number, today: string) {
  let d = today, n = 0;
  while (d.slice(0, 7) === today.slice(0, 7)) { if (weekdayOf(d) === weekday) n++; d = addDays(d, 1); }
  return n;
}
/** Lavagens a lançar no mês: no primeiro mês, só as que ainda cabem até o fim do mês (mínimo 1). */
export function washesToCharge(m: Pick<ProgramMember, "plan" | "weekday" | "charges" | "visits">, today: string) {
  const full = PLAN_PER_MONTH[m.plan];
  const first = !(m.charges ?? []).some((c) => c.status !== "cancelado");
  if (!first) return { washes: full, full, first };
  const visitedToday = m.visits.some((v) => v.date === today);
  const left = weekdaysLeftInMonth(m.weekday, visitedToday ? addDays(today, 1) : today);
  const washes = m.plan === "semanal" ? left : m.plan === "quinzenal" ? Math.ceil(left / 2) : left > 0 ? 1 : 0;
  return { washes: Math.max(1, Math.min(full, washes)), full, first };
}
export function nextMonthKey(today: string) {
  return addMonths(`${today.slice(0, 7)}-01`, 1).slice(0, 7);
}
