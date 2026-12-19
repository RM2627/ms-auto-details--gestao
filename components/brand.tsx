"use client";
/* eslint-disable @next/next/no-img-element -- logotipo opcional enviado pela empresa */
import { useState } from "react";
import { sitePath } from "@/lib/site-path";

/**
 * Marca da MS Auto Details. Se existir o arquivo public/marca/logo.png (fornecido pela empresa),
 * ele é usado; enquanto isso, aparece a assinatura tipográfica já utilizada no sistema.
 */
export function Brand({ tone = "dark", size = "md", name }: { tone?: "dark" | "light"; size?: "sm" | "md" | "lg"; name?: string }) {
  const [logo, setLogo] = useState(true);
  const height = { sm: "h-9", md: "h-16", lg: "h-24" }[size];
  if (logo) return <img src={sitePath("/marca/logo.png")} alt={name || "MS AUTO DETAILS"} className={`${height} w-auto shrink-0 object-contain`} onError={() => setLogo(false)} />;
  const text = (name || "MS AUTO DETAILS").toUpperCase();
  const [first, ...rest] = text.startsWith("MS ") ? ["MS", text.slice(3)] : [text];
  return <span className="inline-flex items-baseline gap-1.5 leading-none" aria-label={text}>
    <span className={`font-black italic tracking-tighter text-[#d9000f] ${size === "lg" ? "text-5xl" : size === "md" ? "text-4xl" : "text-2xl"}`}>{first}</span>
    {rest.length > 0 && <span className={`font-black italic tracking-tight ${tone === "dark" ? "text-white" : "text-neutral-950"} ${size === "lg" ? "text-2xl" : size === "md" ? "text-xl" : "text-sm"}`}>{rest.join(" ")}</span>}
  </span>;
}
