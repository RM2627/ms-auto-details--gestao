import type { MetadataRoute } from "next";
import { sitePath } from "@/lib/site-path";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: sitePath("/"),
    name: "MS AUTO DETAILS — Gestão",
    short_name: "MS Gestão",
    description: "Clientes, orçamentos, agenda, ordens de serviço, vistorias e financeiro da MS AUTO DETAILS.",
    start_url: sitePath("/"),
    scope: sitePath("/"),
    display: "standalone",
    orientation: "portrait",
    background_color: "#0a0a0a",
    theme_color: "#0a0a0a",
    lang: "pt-BR",
    icons: [
      { src: sitePath("/marca/app-192.png"), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: sitePath("/marca/app-512.png"), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: sitePath("/marca/app-maskable-512.png"), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Agenda", url: sitePath("/?tela=agenda") },
      { name: "Novo orçamento", url: sitePath("/?tela=quotes&novo=1") },
      { name: "Nova vistoria", url: sitePath("/?tela=inspections&novo=1") },
    ],
  };
}
