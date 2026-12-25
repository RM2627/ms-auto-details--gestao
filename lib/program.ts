import { camelize, rpc } from "@/lib/api-client";
import { DEFAULT_PROGRAM, type ProgramMember, type ProgramSettings, type ProgramVisit } from "./program-rules";
export * from "./program-rules";

export async function programCall<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_program", { p_action: action, p_data: data })) as T;
}

const opt = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
export function parseProgramSettings(raw: Record<string, unknown> | null | undefined): ProgramSettings {
  const s = raw ?? {};
  const out = { ...DEFAULT_PROGRAM } as Record<string, unknown>;
  for (const k of Object.keys(DEFAULT_PROGRAM)) {
    if (!(k in s)) continue;
    if (k === "enabled") out[k] = s[k] !== false;
    else if (k.endsWith("ServiceId")) out[k] = opt(s[k]);
    else out[k] = Number(s[k]);
  }
  return out as ProgramSettings;
}
export function parseMember(raw: Record<string, unknown>): ProgramMember {
  return {
    ...(raw as unknown as ProgramMember),
    id: Number(raw.id), clientId: Number(raw.clientId), vehicleId: opt(raw.vehicleId), weekday: Number(raw.weekday),
    payment: raw.payment === "mensal" ? "mensal" : "avulso",
    charges: ((raw.charges as Record<string, unknown>[]) ?? []).map((c) => ({ month: String(c.month), washes: Number(c.washes), amountCents: opt(c.amountCents) ?? undefined, status: String(c.status), incomeId: opt(c.incomeId) })),
    visits: ((raw.visits as Record<string, unknown>[]) ?? []).map((v) => ({ date: String(v.date), kinds: (v.kinds as ProgramVisit["kinds"]) ?? [], realMinutes: opt(v.realMinutes) })),
  };
}
export async function loadProgramSettings() {
  return parseProgramSettings((await programCall<{ settings: Record<string, unknown> }>("config")).settings);
}
export async function loadMembers() {
  return (await programCall<Record<string, unknown>[]>("members")).map(parseMember);
}
export async function loadClientProgram(clientId: number) {
  const r = await programCall<{ settings: Record<string, unknown>; members: Record<string, unknown>[] }>("client", { clientId });
  return { settings: parseProgramSettings(r.settings), members: r.members.map(parseMember) };
}
/** Hoje no fuso do aparelho, como AAAA-MM-DD. */
export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
