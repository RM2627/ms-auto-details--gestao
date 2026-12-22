/* Preço por porte, pacotes e lembrete de retorno: acesso ao banco + regras (em sales-rules.ts). */
import { camelize, rpc } from "@/lib/api-client";

export * from "@/lib/sales-rules";

export async function salesCall<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_sales", { p_action: action, p_data: data })) as T;
}
