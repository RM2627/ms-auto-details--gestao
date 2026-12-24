/* Confirmação de agendamento, clube mensal e indicação: regras puras (sem acesso ao banco). */

export type Confirmation = { id: number; date: string; time: string; client: string; phone: string; service: string; requestedAt: string | null };
export type ClubItem = { serviceId: number; name: string; quantity: number; used?: number };
export type ClubPlan = { id: number; name: string; description: string; priceCents: number; active: boolean; members: number; separateCents: number | null; items: ClubItem[] };
export type ClubMember = { id: number; clientId: number; client: string; phone: string; planId: number; plan: string; priceCents: number; status: string; startDate: string; month: string; charge: { incomeId: number | null; status: string | null; amountCents: number | null } | null; items: (ClubItem & { used: number })[] };
export type ReferralReward = { key: string; label: string; percent: number | string };
export type ClientLoyalty = { referredBy: { id: number; name: string } | null; referrals: { id: number; name: string; done: boolean }[]; rewards: ReferralReward[]; member: ClubMember | null; plans: ClubPlan[] };
export type LoyaltySettings = { confirmMessage: string; referralNewPercent: number | string; referralReferrerPercent: number | string };

const pad = (n: number) => String(n).padStart(2, "0");
function isoDay(offset: number, now: Date) { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

/** "hoje", "amanhã" ou "no dia 25/12". */
export function whenLabel(date: string, now = new Date()) {
  if (date === isoDay(0, now)) return "hoje";
  if (date === isoDay(1, now)) return "amanhã";
  const [, m, d] = date.split("-");
  return `no dia ${d}/${m}`;
}

/** Mensagem de confirmação: {nome}, {quando}, {hora} e {servico}. */
export function confirmMessage(template: string, c: Pick<Confirmation, "client" | "date" | "time" | "service">, now = new Date()) {
  const first = c.client.trim().split(/\s+/)[0] || c.client;
  // "1× Lavagem detalhada + 1× Revitalização de faróis" → "lavagem detalhada e revitalização de faróis"
  const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
  const parts = c.service.split(/\s*\+\s*/).map((part) => part.trim()).filter(Boolean).map((part) => {
    const m = part.match(/^(\d+)× (.*)$/);
    return !m ? lower(part) : m[1] === "1" ? lower(m[2]) : `${m[1]}× ${lower(m[2])}`;
  });
  const service = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}` : parts.join("");
  return template.replaceAll("{nome}", first).replaceAll("{quando}", whenLabel(c.date, now)).replaceAll("{hora}", c.time.slice(0, 5)).replaceAll("{servico}", service);
}

/** Quantos usos do clube ainda restam para o serviço neste mês, contando o que já está no orçamento aberto. */
export function clubRemaining(member: ClubMember | null, serviceId: number, inDraft = 0) {
  const item = member?.items.find((i) => i.serviceId === serviceId);
  if (!item) return 0;
  return Math.max(0, item.quantity - item.used - inDraft);
}
