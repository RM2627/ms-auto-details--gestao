"use client";
/* Microfone do próprio celular (reconhecimento de voz do Chrome, grátis): fala → texto. */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { installNativeSpeech } from "@/lib/native";

type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  start: () => void; stop: () => void; abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
};
function recognitionClass(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  installNativeSpeech(); // dentro do app da MS (APK), usa o microfone do Android
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
const noop = () => () => {};

/** Escuta até tocar em "Pronto" (no Android a escuta para sozinha no silêncio; aqui ela continua). Ao terminar, chama onDone com o texto. */
export function useSpeech(onDone: (text: string) => void, initialText = "") {
  const supported = useSyncExternalStore(noop, () => Boolean(recognitionClass()), () => null);
  const [listening, setListening] = useState(false);
  const [text, setText] = useState(initialText), [interim, setInterim] = useState("");
  const rec = useRef<Recognition | null>(null), want = useRef(false), base = useRef(""), session = useRef("");
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => () => { want.current = false; rec.current?.abort(); }, []);

  function start() {
    const Klass = recognitionClass();
    if (!Klass) return;
    const r = new Klass();
    r.lang = "pt-BR"; r.continuous = true; r.interimResults = true;
    base.current = ""; session.current = ""; setText(""); setInterim("");
    r.onresult = (e) => {
      let finals = "", partial = "";
      for (let i = 0; i < e.results.length; i++) { const piece = e.results[i][0].transcript; if (e.results[i].isFinal) finals += ` ${piece}`; else partial += ` ${piece}`; }
      session.current = finals.trim();
      setText(`${base.current} ${session.current}`.trim()); setInterim(partial.trim());
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      want.current = false; setListening(false);
      toast.error(e.error === "not-allowed" || e.error === "service-not-allowed" ? "Permita o uso do microfone para o site da MS." : e.error === "network" ? "O reconhecimento de voz precisa de internet." : "Não consegui ouvir. Tente de novo ou digite.");
    };
    r.onend = () => {
      base.current = `${base.current} ${session.current}`.trim(); session.current = "";
      if (want.current) { try { r.start(); return; } catch { /* segue para encerrar */ } }
      setListening(false); setInterim("");
      if (base.current) done.current(base.current);
    };
    rec.current = r; want.current = true;
    try { r.start(); setListening(true); } catch { want.current = false; toast.error("Não consegui ligar o microfone."); }
  }
  function stop() { want.current = false; rec.current?.stop(); }
  return { supported, listening, text, interim, setText, start, stop, shown: interim ? `${text} ${interim}`.trim() : text };
}
