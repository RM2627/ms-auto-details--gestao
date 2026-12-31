"use client";
/* Avisos no celular: só funcionam no app da MS para Android (APK, baixado na Quitanda).
   O app confere a cada ~15 minutos e marca lembretes antes de cada horário da agenda. */
import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { configuration, rpc } from "@/lib/api-client";
import { errorMessage } from "@/lib/gestao";
import { nativeApp, nativeNotifyStatus, notifyGroupLabels, type NotifyGroups, type NotifyStatus } from "@/lib/native";

type Device = { id: number; label: string; created_at: string; last_seen: string | null };
const allOn: NotifyGroups = { agenda: true, orcamentos: true, dinheiro: true, protegido: true, estoque: true };
const when = (v: string | number | null) => v ? new Date(v).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "nunca";

export function PhoneNotifyPanel() {
  const [app, setApp] = useState(false), [status, setStatus] = useState<NotifyStatus | null>(null);
  const [devices, setDevices] = useState<Device[] | null>(null), [busy, setBusy] = useState(false);
  const refresh = useCallback(() => { setStatus(nativeNotifyStatus()); }, []);
  const loadDevices = useCallback(() => { rpc<Device[]>("ms_notify_device", { p_action: "list", p_data: {} }).then(setDevices).catch(() => setDevices([])); }, []);
  useEffect(() => {
    const t = setTimeout(() => { setApp(Boolean(nativeApp())); refresh(); loadDevices(); }, 0);
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", onVisible); };
  }, [refresh, loadDevices]);

  function send(patch: Record<string, unknown>) { nativeApp()?.setNotify(JSON.stringify(patch)); refresh(); }
  function askPermissionThenRefresh() { nativeApp()?.askNotifyPermission(); [1500, 4000, 8000].forEach((ms) => setTimeout(refresh, ms)); }

  async function turnOn() {
    setBusy(true);
    try {
      const { url, key } = configuration();
      const r = await rpc<{ id: number; token: string }>("ms_notify_device", { p_action: "create", p_data: { label: "Celular (app da MS)" } });
      send({ url, key, token: r.token, deviceId: r.id, groups: status?.groups ?? allOn, reminderMinutes: status?.reminderMinutes ?? 30, enabled: true });
      askPermissionThenRefresh(); loadDevices();
      toast.success("Avisos ligados neste celular.");
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  }
  async function revoke(id: number) {
    try { await rpc("ms_notify_device", { p_action: "revoke", p_data: { id } }); } catch (e) { toast.error(errorMessage(e)); return; }
    loadDevices();
    toast.success("Celular desligado dos avisos.");
  }
  async function turnOff() {
    const id = status?.deviceId;
    nativeApp()?.clearNotify(); refresh();
    if (id) await revoke(id); else toast.success("Avisos desligados neste celular.");
  }

  const groups = status?.groups ?? allOn;
  return <Panel title={<span className="flex items-center gap-2"><Bell className="size-5" />Avisos no celular</span>} description="Notificações de agenda, orçamento respondido, dinheiro, Carro Protegido e estoque. Funcionam no app da MS para Android.">
    <div className="space-y-4 text-sm">
      {!app && <p className="flex gap-2 rounded-lg bg-neutral-50 p-3 text-neutral-700"><Smartphone className="mt-0.5 size-4 shrink-0" />Para receber avisos, instale o app <b>MS Gestão</b> pela Quitanda e ligue os avisos por lá, nesta mesma tela.</p>}
      {app && status && <>
        <p className={`flex items-center gap-2 font-medium ${status.enabled ? "text-emerald-700" : "text-neutral-600"}`}>{status.enabled ? <Bell className="size-4" /> : <BellOff className="size-4" />}{status.enabled ? "Ligados neste celular" : "Desligados neste celular"}</p>
        {status.enabled && !status.permission && <div className="rounded-lg bg-amber-50 p-3 text-amber-900">O Android está bloqueando as notificações da MS. <button type="button" className="font-semibold underline" onClick={askPermissionThenRefresh}>Permitir notificações</button></div>}
        {status.enabled && status.permission && !status.battery && <div className="rounded-lg bg-neutral-50 p-3 text-neutral-700">Para os avisos chegarem na hora, deixe o Android não pausar a MS. <button type="button" className="font-semibold underline" onClick={() => { nativeApp()?.askBattery(); [3000, 8000].forEach((ms) => setTimeout(refresh, ms)); }}>Liberar</button><span className="mt-1 block text-xs text-neutral-500">No Samsung, confira também em Configurações → Bateria → Limites de uso em segundo plano que a MS não está em “Apps em suspensão”.</span></div>}
        {status.enabled && <p className="text-xs text-neutral-500">Última conferência: {when(status.lastCheck)}{status.lastError ? ` — ${status.lastError}` : ""}</p>}
        <fieldset className="space-y-2">
          <legend className="mb-1 text-neutral-600">Avisar sobre</legend>
          {(Object.keys(notifyGroupLabels) as (keyof NotifyGroups)[]).map((k) => <label key={k} className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5 size-4 accent-[#d4000f]" checked={groups[k]} onChange={(e) => send({ groups: { ...groups, [k]: e.target.checked } })} />{notifyGroupLabels[k]}
          </label>)}
        </fieldset>
        <label className="block max-w-sm text-neutral-600">Lembrar antes de cada horário
          <select className="mt-1 block h-10 w-full rounded-md border border-neutral-200 bg-white px-2 text-neutral-900" value={status.reminderMinutes} onChange={(e) => send({ reminderMinutes: Number(e.target.value) })}>
            {[15, 30, 60, 120].map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutos antes` : `${m / 60} hora${m > 60 ? "s" : ""} antes`}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          {status.enabled ? <>
            <Button variant="outline" onClick={() => { nativeApp()?.testNotify(); }}>Testar aviso</Button>
            <Button variant="outline" onClick={() => { nativeApp()?.checkNow(); setTimeout(refresh, 4000); toast("Conferindo…"); }}>Conferir agora</Button>
            <Button variant="outline" onClick={() => void turnOff()}>Desligar</Button>
          </> : <Button disabled={busy} onClick={() => void turnOn()} className="bg-primary text-white hover:bg-[#b8000d]"><Bell />{busy ? "Ligando…" : "Ligar avisos neste celular"}</Button>}
        </div>
      </>}
      {devices && devices.length > 0 && <div className="space-y-1">
        <p className="text-neutral-600">Celulares com avisos ligados</p>
        <ul className="divide-y rounded-lg border">{devices.map((d) => <li key={d.id} className="flex items-center justify-between gap-2 p-2">
          <span>{d.label}<span className="block text-xs text-neutral-500">Ligado em {when(d.created_at)} · última conferência {when(d.last_seen)}</span></span>
          <Button size="sm" variant="ghost" onClick={() => void revoke(d.id)}>Desligar</Button>
        </li>)}</ul>
        <p className="text-xs text-neutral-500">Perdeu o celular? Desligue aqui que ele para de receber avisos na hora.</p>
      </div>}
    </div>
  </Panel>;
}
