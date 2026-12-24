import { camelize, rpc } from "@/lib/api-client";
export * from "./assistant-rules";

export async function assistantCall<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_assistant", { p_action: action, p_data: data })) as T;
}
