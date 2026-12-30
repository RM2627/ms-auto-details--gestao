/* eslint-disable @next/next/no-img-element -- logotipo da MS na tela de bloqueio */
"use client";
/* Tela de bloqueio por digital (aparece por cima de tudo) e o painel para ligar/desligar em Configurações. */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Fingerprint, LogOut, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/kit";
import { signOut } from "@/lib/api-client";
import { sitePath } from "@/lib/site-path";
import { biometryAvailable, biometryError, lastActive, lockDelays, markActive, readLock, registerBiometry, saveLock, shouldLock, verifyBiometry, type LockConfig } from "@/lib/app-lock";

const noop = () => () => {};
function useIsClient() { return useSyncExternalStore(noop, () => true, () => false); }

export function AppLock() {
  const client = useIsClient();
  const [locked, setLocked] = useState<boolean | null>(null);
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const tried = useRef(false);

  const lockedRef = useRef<boolean | null>(null);
  useEffect(() => { lockedRef.current = locked; }, [locked]);
  // Ao abrir: decide se pede a digital.
  useEffect(() => {
    if (!client) return;
    const t = setTimeout(() => { const cfg = readLock(); if (shouldLock(cfg, lastActive(), Date.now(), true)) { tried.current = false; setLocked(true); } else setLocked(false); }, 0);
    return () => clearTimeout(t);
  }, [client]);
  // Ao sair do app: anota a hora. Ao voltar: confere o tempo fora.
  useEffect(() => {
    if (!client) return;
    const onVis = () => {
      if (document.visibilityState === "hidden") { if (lockedRef.current === false) markActive(); return; }
      if (lockedRef.current === false && shouldLock(readLock(), lastActive(), Date.now(), false)) { tried.current = false; setLocked(true); }
    };
    const beat = setInterval(() => { if (document.visibilityState === "visible" && lockedRef.current === false) markActive(); }, 20_000);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onVis);
    return () => { clearInterval(beat); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("pagehide", onVis); };
  }, [client]);

  async function unlock() {
    if (busy) return;
    setBusy(true); setMsg("");
    try {
      const cfg = readLock();
      if (await verifyBiometry(cfg.credentialId)) { markActive(); setLocked(false); }
      else setMsg("Não foi possível confirmar. Tente de novo.");
    } catch (e) { setMsg(biometryError(e)); } finally { setBusy(false); }
  }
  // Já pede a digital ao aparecer a tela (se o navegador deixar sem toque; senão, fica o botão).
  const unlockRef = useRef(unlock);
  useEffect(() => { unlockRef.current = unlock; });
  useEffect(() => { if (locked && !tried.current) { tried.current = true; const t = setTimeout(() => void unlockRef.current(), 350); return () => { clearTimeout(t); tried.current = false; }; } }, [locked]);

  // enquanto decide (primeiro instante), já cobre a tela se a digital estiver ligada
  if (!(locked === true || (locked === null && client && readLock().enabled))) return null;
  return <div role="dialog" aria-modal="true" aria-label="App bloqueado" className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-neutral-950 px-6 text-center text-white">
    <img src={sitePath("/marca/logo.png")} alt="MS Auto Details" className="size-24" />
    <div className="space-y-1"><h1 className="text-xl font-semibold">Gestão MS bloqueada</h1><p className="text-sm text-neutral-400">Use a digital do celular para entrar.</p></div>
    <Button onClick={() => void unlock()} disabled={busy} className="min-h-14 w-full max-w-xs bg-primary text-base text-white hover:bg-[#b8000d]"><Fingerprint className="size-6" />{busy ? "Aguardando a digital…" : "Desbloquear com digital"}</Button>
    {msg && <p className="max-w-xs text-sm text-amber-300">{msg}</p>}
    <button type="button" className="mt-4 flex items-center gap-1.5 text-sm text-neutral-400 underline-offset-4 hover:text-white hover:underline" onClick={() => { saveLock(null); void signOut().finally(() => { location.href = sitePath("/login/"); }); }}>
      <LogOut className="size-4" />Sair e entrar com e-mail e senha
    </button>
    <p className="max-w-xs text-xs text-neutral-500">Sair desliga a digital neste celular. Depois de entrar com a senha, ligue de novo em Configurações.</p>
  </div>;
}

export function AppLockSettingsPanel({ userLabel }: { userLabel: string }) {
  const client = useIsClient();
  const [cfg, setCfg] = useState<LockConfig>(() => client ? readLock() : { enabled: false, credentialId: "", delayMinutes: 5 });
  const [available, setAvailable] = useState<boolean | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { let alive = true; void biometryAvailable().then((v) => { if (alive) setAvailable(v); }); return () => { alive = false; }; }, []);
  useEffect(() => { if (client) { const t = setTimeout(() => setCfg(readLock()), 0); return () => clearTimeout(t); } }, [client]);

  async function turnOn() {
    setBusy(true);
    try {
      const credentialId = await registerBiometry(userLabel);
      if (!(await verifyBiometry(credentialId))) throw new Error("A digital não foi confirmada.");
      const next = { enabled: true, credentialId, delayMinutes: cfg.delayMinutes };
      saveLock(next); markActive(); setCfg(next); toast.success("Bloqueio por digital ligado neste celular.");
    } catch (e) { toast.error(biometryError(e)); } finally { setBusy(false); }
  }
  function turnOff() { saveLock(null); setCfg({ enabled: false, credentialId: "", delayMinutes: cfg.delayMinutes }); toast.success("Bloqueio por digital desligado neste celular."); }
  function setDelay(v: number) { const next = { ...cfg, delayMinutes: v }; setCfg(next); if (next.enabled) { saveLock(next); toast.success("Tempo do bloqueio salvo."); } }

  return <Panel title={<span className="flex items-center gap-2"><Fingerprint className="size-5" />Bloqueio por digital</span>} description="Pede a digital do celular para abrir a gestão. Vale só para este aparelho; a digital não sai do celular.">
    <div className="space-y-4 text-sm">
      {available === false && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">Este aparelho ou navegador não oferece digital para sites. No celular, use o Chrome (ou o app da MS instalado por ele) e confira se a digital está cadastrada no Android.</p>}
      <p className={`flex items-center gap-2 font-medium ${cfg.enabled ? "text-emerald-700" : "text-neutral-600"}`}><ShieldCheck className="size-4" />{cfg.enabled ? "Ligado neste celular" : "Desligado neste celular"}</p>
      <label className="block max-w-sm text-neutral-600">Pedir a digital
        <select className="mt-1 block h-10 w-full rounded-md border border-neutral-200 bg-white px-2 text-neutral-900" value={cfg.delayMinutes} onChange={(e) => setDelay(Number(e.target.value))}>
          {lockDelays.map((d) => <option key={d.v} value={d.v}>{d.label}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        {cfg.enabled ? <>
          <Button variant="outline" disabled={busy} onClick={async () => { setBusy(true); try { if (await verifyBiometry(cfg.credentialId)) toast.success("Digital conferida."); else toast.error("A digital não foi confirmada."); } catch (e) { toast.error(biometryError(e)); } finally { setBusy(false); } }}><Fingerprint />Testar digital</Button>
          <Button variant="outline" onClick={turnOff}>Desligar</Button>
        </> : <Button disabled={busy || available === false} onClick={() => void turnOn()} className="bg-primary text-white hover:bg-[#b8000d]"><Fingerprint />{busy ? "Aguardando a digital…" : "Ligar bloqueio por digital"}</Button>}
      </div>
      <p className="text-xs text-neutral-500">Se a digital falhar, o próprio celular oferece o PIN ou o padrão de desbloqueio. Esqueceu tudo? Na tela de bloqueio dá para sair e entrar com e-mail e senha.</p>
    </div>
  </Panel>;
}
