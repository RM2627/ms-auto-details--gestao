/* Ponte com o app da MS para Android (APK). No navegador nada disto existe e tudo segue como antes.
   O app expõe window.MSNativo e responde chamando window.__msNativo(id, json). */

type Bridge = {
  version(): string;
  setNotify(json: string): void; clearNotify(): void; notifyStatus(): string;
  askNotifyPermission(): void; askBattery(): void; testNotify(): void; checkNow(): void;
  biometryAvailable(): boolean; biometry(id: string, title: string): void;
  listen(id: string): void; stopListening(): void;
};
type W = Window & { MSNativo?: Bridge; __msNativo?: (id: string, json: string) => void; webkitSpeechRecognition?: unknown; SpeechRecognition?: unknown };

const waiting = new Map<string, (data: Record<string, unknown>) => void>();
let seq = 0;
function hub() {
  const w = window as W;
  if (!w.__msNativo) w.__msNativo = (id, json) => { let data: Record<string, unknown> = {}; try { data = JSON.parse(json); } catch { /* resposta vazia */ } waiting.get(id)?.(data); };
}
const nextId = () => `n${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Está dentro do app da MS (APK)? */
export function nativeApp(): Bridge | null {
  if (typeof window === "undefined") return null;
  const b = (window as W).MSNativo;
  return b && typeof b.version === "function" ? b : null;
}

export type NotifyGroups = { agenda: boolean; orcamentos: boolean; dinheiro: boolean; protegido: boolean; estoque: boolean };
export const notifyGroupLabels: Record<keyof NotifyGroups, string> = {
  agenda: "Agenda e pátio (resumo da manhã e da noite, lembrete antes de cada horário, cliente atrasado, carro pronto esperando retirada)",
  orcamentos: "Orçamentos (aprovado ou recusado pelo cliente, parado sem resposta, vencendo)",
  dinheiro: "Dinheiro (contas vencendo e valores atrasados)",
  protegido: "Carro Protegido (lavagem do dia, renovação e mês a cobrar)",
  estoque: "Estoque no mínimo",
};
export type NotifyStatus = { enabled: boolean; deviceId?: number; permission: boolean; battery: boolean; lastCheck: number; lastError: string; groups: NotifyGroups; reminderMinutes: number };

export function nativeNotifyStatus(): NotifyStatus | null {
  const b = nativeApp(); if (!b) return null;
  try { return JSON.parse(b.notifyStatus()) as NotifyStatus; } catch { return null; }
}

/** Biometria do próprio Android (digital, rosto ou PIN do aparelho). */
export function nativeBiometry(title = "Desbloquear a MS"): Promise<boolean> {
  const b = nativeApp(); if (!b) return Promise.resolve(false);
  hub();
  const id = nextId();
  return new Promise((resolve, reject) => {
    waiting.set(id, (d) => { waiting.delete(id); if (d.ok) resolve(true); else if (d.error === "cancelado") reject(new Error("Cancelado. Toque para tentar de novo.")); else reject(new Error(String(d.error || "A digital não foi confirmada."))); });
    b.biometry(id, title);
  });
}

/** Faz o microfone do assistente funcionar dentro do app: imita o reconhecimento de voz do Chrome usando o do Android. */
export function installNativeSpeech() {
  const b = nativeApp(); const w = window as W & { __msVozNativa?: boolean };
  // No WebView do Android o reconhecimento do Chrome até existe, mas não funciona: usa sempre o do app.
  if (!b || w.__msVozNativa) return;
  w.__msVozNativa = true; w.SpeechRecognition = undefined;
  hub();
  type Result = { isFinal: boolean; 0: { transcript: string } };
  class NativeRecognition {
    lang = "pt-BR"; continuous = false; interimResults = true;
    onresult: ((e: { resultIndex: number; results: ArrayLike<Result> }) => void) | null = null;
    onend: (() => void) | null = null; onerror: ((e: { error: string }) => void) | null = null;
    private id = ""; private heard = false;
    start() {
      // Como no Chrome do Android: depois de ouvir a frase e ficar em silêncio, encerra (o assistente entende o pedido).
      if (this.id || this.heard) throw new Error("já ouvindo");
      const id = this.id = nextId();
      waiting.set(id, (d) => {
        if (d.type === "final" && String(d.text ?? "").trim()) this.heard = true;
        if (d.type === "partial" || d.type === "final") this.onresult?.({ resultIndex: 0, results: [{ isFinal: d.type === "final", 0: { transcript: String(d.text ?? "") } }] });
        else if (d.type === "error") this.onerror?.({ error: String(d.error ?? "aborted") });
        else if (d.type === "end") { waiting.delete(id); this.id = ""; this.onend?.(); }
      });
      b!.listen(id);
    }
    stop() { b!.stopListening(); }
    abort() { b!.stopListening(); }
  }
  w.webkitSpeechRecognition = NativeRecognition;
}
