/* Confirmação, clube e indicação: acesso ao banco + regras (em loyalty-rules.ts). */
import { camelize, rpc } from "@/lib/api-client";

export * from "@/lib/loyalty-rules";

export async function loyaltyCall<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_loyalty", { p_action: action, p_data: data })) as T;
}
