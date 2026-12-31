/* Bloqueio por digital: usa a biometria do próprio celular (WebAuthn, a mesma das "chaves de acesso").
   A digital nunca sai do aparelho; o navegador só confirma que a pessoa dona do celular se identificou.
   Fica guardado só neste aparelho (cada celular liga o seu). Dentro do app da MS (APK) usa a biometria do Android. */
import { nativeApp, nativeBiometry } from "./native.ts";
export const NATIVE_ID = "app-android";

export type LockConfig = { enabled: boolean; credentialId: string; delayMinutes: number };
const KEY = "ms-bloqueio-digital", ACTIVE = "ms-bloqueio-ultimo-uso";
export const lockDelays = [{ v: 0, label: "Toda vez que abrir ou voltar" }, { v: 1, label: "Depois de 1 minuto fora" }, { v: 5, label: "Depois de 5 minutos fora" }, { v: 15, label: "Depois de 15 minutos fora" }, { v: 60, label: "Depois de 1 hora fora" }];

export function readLock(): LockConfig {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<LockConfig> | null; if (v && v.enabled && v.credentialId) return { enabled: true, credentialId: v.credentialId, delayMinutes: Number.isFinite(Number(v.delayMinutes)) ? Number(v.delayMinutes) : 5 }; } catch { /* sem armazenamento */ }
  return { enabled: false, credentialId: "", delayMinutes: 5 };
}
export function saveLock(v: LockConfig | null) { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch { /* sem armazenamento */ } }
export function markActive(now = Date.now()) { try { localStorage.setItem(ACTIVE, String(now)); } catch { /* sem armazenamento */ } }
export function lastActive(): number { try { return Number(localStorage.getItem(ACTIVE)) || 0; } catch { return 0; } }
/** Precisa pedir a digital? (abriu o app agora, ou ficou fora mais que o tempo escolhido) */
export function shouldLock(cfg: LockConfig, last: number, now = Date.now(), justOpened = false) {
  if (!cfg.enabled) return false;
  if (justOpened && cfg.delayMinutes === 0) return true;
  return !last || now - last >= cfg.delayMinutes * 60_000;
}

const b64u = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** O celular tem digital (ou outro desbloqueio do aparelho) disponível para o site? */
export async function biometryAvailable() {
  const app = nativeApp(); if (app) { try { return app.biometryAvailable(); } catch { return false; } }
  try { return typeof PublicKeyCredential !== "undefined" && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}

/** Liga: o celular pede a digital uma vez e guarda uma chave só para a MS neste aparelho. */
export async function registerBiometry(label: string): Promise<string> {
  if (nativeApp()) return NATIVE_ID;
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: random(32), rp: { name: "MS Auto Details", id: location.hostname },
    user: { id: random(16), name: label || "MS Auto Details", displayName: "MS Auto Details — gestão" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
    timeout: 60_000, attestation: "none",
  } }) as PublicKeyCredential | null;
  if (!cred) throw new Error("A digital não foi cadastrada.");
  return b64u(cred.rawId);
}

/** Desbloqueia: o celular pede a digital (ou o PIN do aparelho) e confirma que foi a pessoa. */
export async function verifyBiometry(credentialId: string): Promise<boolean> {
  if (credentialId === NATIVE_ID) return nativeApp() ? nativeBiometry() : false;
  const cred = await navigator.credentials.get({ publicKey: {
    challenge: random(32), rpId: location.hostname, timeout: 60_000, userVerification: "required",
    allowCredentials: [{ type: "public-key", id: fromB64u(credentialId), transports: ["internal"] }],
  } }) as PublicKeyCredential | null;
  if (!cred) return false;
  const data = new Uint8Array((cred.response as AuthenticatorAssertionResponse).authenticatorData);
  // byte 32 = flags: 0x01 pessoa presente, 0x04 pessoa verificada (digital/PIN)
  return b64u(cred.rawId) === credentialId && (data[32] & 0x05) === 0x05;
}

export function biometryError(e: unknown) {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError") return "Cancelado ou tempo esgotado. Toque para tentar de novo.";
  if (name === "InvalidStateError") return "Este celular já tem a digital ligada para a MS.";
  if (name === "SecurityError") return "O navegador não permitiu usar a digital neste endereço.";
  return e instanceof Error ? e.message : "Não foi possível usar a digital.";
}
