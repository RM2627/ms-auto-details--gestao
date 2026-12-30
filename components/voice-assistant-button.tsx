"use client";
/* Botão do microfone (leve). O assistente inteiro só é baixado no primeiro toque. */
import { useState } from "react";
import dynamic from "next/dynamic";
import { Mic } from "lucide-react";

const VoiceAssistant = dynamic(() => import("@/components/voice-assistant"), { ssr: false, loading: () => null });

export function VoiceAssistantButton() {
  const [signal, setSignal] = useState(0);
  return <>
    <button type="button" aria-label="Assistente por voz" onClick={() => setSignal((n) => n + 1)}
      className="fixed bottom-24 right-4 z-30 grid size-14 place-items-center rounded-full bg-neutral-950 text-white shadow-lg shadow-black/25 transition active:scale-95 lg:bottom-6 lg:right-6">
      <Mic className="size-6" />
    </button>
    {signal > 0 && <VoiceAssistant openSignal={signal} />}
  </>;
}
