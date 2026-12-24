"use client";
/* eslint-disable @next/next/no-img-element -- ícone estático do app */
import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { sitePath } from "@/lib/site-path";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

// O navegador avisa uma vez que dá para instalar; guardamos o aviso para o banner e para o botão do menu.
let deferred: PromptEvent | null = null;
const listeners = new Set<() => void>();
function capture(e: Event) { e.preventDefault(); deferred = e as PromptEvent; listeners.forEach((fn) => fn()); }
function installed() {
  return window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const CLOSED_KEY = "ms_install_closed_at", HIDE_DAYS = 7;

function useInstall() {
  const [, bump] = useState(0);
  const [state, setState] = useState({ ready: false, installed: false, ios: false });
  useEffect(() => {
    const update = () => bump((n) => n + 1);
    listeners.add(update);
    const t = setTimeout(() => setState({ ready: true, installed: installed(), ios: isIos() }), 0);
    return () => { clearTimeout(t); listeners.delete(update); };
  }, []);
  async function install() {
    if (!deferred) return false;
    const p = deferred; deferred = null;
    await p.prompt(); await p.userChoice;
    listeners.forEach((fn) => fn());
    return true;
  }
  return { ...state, canPrompt: Boolean(deferred), install };
}

function HowTo({ ios }: { ios: boolean }) {
  return ios
    ? <>Toque em <Share className="inline size-4" /> Compartilhar e depois em “Adicionar à Tela de Início”.</>
    : <>No Chrome, toque nos três pontinhos ⋮ e depois em “Instalar app” ou “Adicionar à tela inicial”.</>;
}

/** Banner de instalação. Fechar esconde por 7 dias (antes escondia para sempre). */
export function InstallApp() {
  const { ready, installed: done, ios, canPrompt, install } = useInstall();
  const [closed, setClosed] = useState(true);
  useEffect(() => {
    let at = 0; try { at = Number(localStorage.getItem(CLOSED_KEY) || 0); localStorage.removeItem("ms_install_dismissed"); } catch {}
    const t = setTimeout(() => setClosed(Date.now() - at < HIDE_DAYS * 864e5), 0);
    return () => clearTimeout(t);
  }, []);
  if (!ready || done || closed || (!canPrompt && !ios)) return null;
  const close = () => { setClosed(true); try { localStorage.setItem(CLOSED_KEY, String(Date.now())); } catch {} };
  return <div className="fixed inset-x-3 bottom-20 z-40 flex items-center gap-3 rounded-2xl bg-neutral-950 p-3 text-white shadow-2xl lg:bottom-4 lg:left-auto lg:right-4 lg:w-96">
    <img src={sitePath("/marca/app-192.png")} alt="" className="size-10 shrink-0" />
    <div className="min-w-0 flex-1 text-sm"><p className="font-semibold">Instalar o app da MS</p><p className="text-neutral-300">{canPrompt ? "Abre direto da tela inicial, em tela cheia." : <HowTo ios={ios} />}</p></div>
    {canPrompt && <button type="button" onClick={() => void install()} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#d9000f] px-3 text-sm font-semibold"><Download className="size-4" />Instalar</button>}
    <button type="button" aria-label="Fechar" onClick={close} className="grid size-8 place-items-center rounded-lg text-neutral-400 hover:text-white"><X className="size-4" /></button>
  </div>;
}

/** Botão fixo no menu "Mais": sempre à mão enquanto o app não estiver instalado. */
export function InstallMenuButton() {
  const { ready, installed: done, ios, canPrompt, install } = useInstall();
  const [help, setHelp] = useState(false);
  if (!ready || done) return null;
  return <div className="mt-5 rounded-xl border border-white/10 p-3">
    <button type="button" onClick={async () => { if (!(await install())) setHelp(true); }} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#d9000f] text-sm font-semibold text-white"><Download className="size-4" />Instalar o app</button>
    {(help || (!canPrompt && ios)) && <p className="mt-2 text-xs leading-5 text-neutral-300"><HowTo ios={ios} /></p>}
  </div>;
}

/** Registra o service worker e guarda o aviso de instalação, em todas as páginas do site. */
export function RegisterServiceWorker() {
  useEffect(() => {
    window.addEventListener("beforeinstallprompt", capture);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register(sitePath("/sw.js"), { scope: sitePath("/") }).catch(() => {});
    return () => window.removeEventListener("beforeinstallprompt", capture);
  }, []);
  return null;
}
