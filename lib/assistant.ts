import { camelize, rpc } from "@/lib/api-client";
export * from "./assistant-rules";

export async function assistantCall<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_assistant", { p_action: action, p_data: data })) as T;
}
export * from "./combo-rules";

export async function combosCall<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_combos", { p_action: action, p_data: data })) as T;
}
