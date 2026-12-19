"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { read, type ClientRow, type Settings } from "@/lib/gestao";
import type { Service } from "@/lib/service-catalog";

/** Dados de apoio usados em todas as telas: clientes com veículos, catálogo e dados da empresa. */
type Gestao = {
  clients: ClientRow[]; settings: Settings | null; services: Service[];
  reloadClients: () => Promise<ClientRow[]>; reloadSettings: () => Promise<void>;
  /** Sinal incrementado a cada alteração relevante, para telas recarregarem. */
  revision: number; bump: () => void;
  navigate: (view: string, params?: Record<string, string | number>) => void;
  params: Record<string, string | number>;
};
const Ctx = createContext<Gestao | null>(null);
export function useGestao() { const value = useContext(Ctx); if (!value) throw new Error("Gestão indisponível."); return value; }

export function GestaoProvider({ children, services, navigate, params, revision, bump }: { children: ReactNode; services: Service[]; navigate: Gestao["navigate"]; params: Gestao["params"]; revision: number; bump: () => void }) {
  const [clients, setClients] = useState<ClientRow[]>([]), [settings, setSettings] = useState<Settings | null>(null);
  const reloadClients = useCallback(async () => { const rows = await read<ClientRow[]>("clients"); setClients(rows); return rows; }, []);
  const reloadSettings = useCallback(async () => { setSettings(await read<Settings>("settings")); }, []);
  useEffect(() => { let active = true; read<ClientRow[]>("clients").then((rows) => { if (active) setClients(rows); }, () => {}); return () => { active = false; }; }, [revision]);
  useEffect(() => { let active = true; read<Settings>("settings").then((row) => { if (active) setSettings(row); }, () => {}); return () => { active = false; }; }, []);
  return <Ctx.Provider value={{ clients, settings, services, reloadClients, reloadSettings, revision, bump, navigate, params }}>{children}</Ctx.Provider>;
}
