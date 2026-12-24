/* Acompanhe seu serviço e cartão fidelidade: regras puras (sem acesso ao banco). */

export type TrackingStage = "recebido" | "em_execucao" | "concluido" | "entregue";
export const trackingStages: TrackingStage[] = ["recebido", "em_execucao", "concluido", "entregue"];
export const trackingStageLabels: Record<TrackingStage, string> = { recebido: "Veículo recebido", em_execucao: "Em execução", concluido: "Pronto", entregue: "Entregue" };
export type TrackingMessages = Record<TrackingStage, string>;
export type LoyaltyCard = { enabled: boolean; goal: number; count: number; earned: number; used: number; available: number; progress: number; nextKey: string; reward: { serviceId: number; name: string; priceCents: number | null } | null };

/** Etapa da mensagem para o status atual da OS ("aguardando_finalizacao" usa a de execução). */
export function stageFor(status: string): TrackingStage | null {
  if (status === "recebido") return "recebido";
  if (status === "em_execucao" || status === "aguardando_finalizacao") return "em_execucao";
  if (status === "concluido") return "concluido";
  if (status === "entregue") return "entregue";
  return null;
}

/** Monta a mensagem: {nome}, {veiculo}, {link} e {valor}. */
export function trackingMessage(template: string | null | undefined, v: { client: string; vehicle: string; link: string; amountCents: number }) {
  const first = v.client.trim().split(/\s+/)[0] || v.client;
  const value = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v.amountCents / 100).replace(/\u00a0/g, " ");
  return (template ?? "").replaceAll("{nome}", first).replaceAll("{veiculo}", v.vehicle || "veículo").replaceAll("{link}", v.link).replaceAll("{valor}", value)
    .replace(/\s+([.,!?])/g, "$1").replace(/[ \t]{2,}/g, " ").trim();
}

/** Linha do tempo pública: em que passo a OS está (0 a 4). */
export const publicSteps = [
  { id: "aguardando", label: "Agendado" },
  { id: "recebido", label: "Recebido" },
  { id: "em_execucao", label: "Em execução" },
  { id: "concluido", label: "Pronto" },
  { id: "entregue", label: "Entregue" },
] as const;
export function publicStepIndex(status: string) {
  if (status === "aguardando_finalizacao") return 2;
  const i = publicSteps.findIndex((s) => s.id === status);
  return i < 0 ? 0 : i;
}

/** O banco devolve as chaves das mensagens já convertidas (em_execucao → emExecucao); volta para o nome da etapa. */
export function normalizeMessages(m: Record<string, string> | null | undefined): TrackingMessages {
  const get = (snake: string, camel: string) => m?.[snake] ?? m?.[camel] ?? "";
  return { recebido: get("recebido", "recebido"), em_execucao: get("em_execucao", "emExecucao"), concluido: get("concluido", "concluido"), entregue: get("entregue", "entregue") };
}
