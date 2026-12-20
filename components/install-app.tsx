"use client";
/* eslint-disable @next/next/no-img-element -- ícone estático do app */
import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { sitePath } from "@/lib/site-path";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Registra o app instalável e oferece a instalação (Android) ou mostra como instalar (iPhone). */
export function InstallApp() {
  const [prompt, setPrompt] = useState<PromptEvent | null>(null), [ios, setIos] = useState(false), [hidden, setHidden] = useState(true);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone;
    let dismissed = false; try { dismissed = localStorage.getItem("ms_install_dismissed") === "1"; } catch {}
    if (standalone || dismissed) return;
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as PromptEvent); setHidden(false); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) && /safari/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
    if (isIos) { const t = setTimeout(() => { setIos(true); setHidden(false); }, 0); return () => { clearTimeout(t); window.removeEventListener("beforeinstallprompt", onPrompt); }; }
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  if (hidden) return null;
  const close = () => { setHidden(true); try { localStorage.setItem("ms_install_dismissed", "1"); } catch {} };
  return <div className="fixed inset-x-3 bottom-20 z-40 flex items-center gap-3 rounded-2xl bg-neutral-950 p-3 text-white shadow-2xl lg:bottom-4 lg:left-auto lg:right-4 lg:w-96">
    <img src={sitePath("/marca/app-192.png")} alt="" className="size-10 shrink-0" />
    <div className="min-w-0 flex-1 text-sm">{ios ? <><p className="font-semibold">Instale o app da MS</p><p className="text-neutral-300">Toque em <Share className="inline size-4" /> Compartilhar e depois em “Adicionar à Tela de Início”.</p></> : <><p className="font-semibold">Instalar o app da MS</p><p className="text-neutral-300">Abre direto da tela inicial, em tela cheia.</p></>}</div>
    {prompt && <button type="button" onClick={async () => { await prompt.prompt(); await prompt.userChoice; setPrompt(null); setHidden(true); }} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#d9000f] px-3 text-sm font-semibold"><Download className="size-4" />Instalar</button>}
    <button type="button" aria-label="Fechar" onClick={close} className="grid size-8 place-items-center rounded-lg text-neutral-400 hover:text-white"><X className="size-4" /></button>
  </div>;
}

/** Registra o service worker em todas as páginas do site (necessário para instalar o app). */
export function RegisterServiceWorker() {
  useEffect(() => { if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register(sitePath("/sw.js"), { scope: sitePath("/") }).catch(() => {}); }, []);
  return null;
}
