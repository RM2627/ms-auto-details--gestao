/* Acompanhe seu serviço e cartão fidelidade: acesso ao banco + regras (em tracking-rules.ts). */
import { camelize, rpc } from "@/lib/api-client";

export * from "@/lib/tracking-rules";

export async function trackingCall<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_tracking", { p_action: action, p_data: data })) as T;
}
