"use client";
import type { KeyboardEvent } from "react";

/** Regiões do veículo. O código é gravado no banco (somente letras minúsculas e _). */
type Shape = { code: string; label: string; d: string; c: [number, number]; mirror?: boolean; kind?: "paint" | "glass" | "tire" };
const R = (x: number, y: number, w: number, h: number, r = 6) => `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${w - 2 * r}a${r},${r} 0 0 1 -${r},-${r}v-${h - 2 * r}a${r},${r} 0 0 1 ${r},-${r}z`;
const side = { fender: "M78,74 L78,166 L48,166 L48,112 C48,92 58,78 78,74 Z", doorFront: "M48,172 Q48,170 51,170 L78,170 L78,272 L48,272 Z", doorRear: "M48,276 L78,276 L78,378 L48,378 Z", rearFender: "M48,382 L78,382 L78,482 C58,478 48,466 48,446 Z", mirror: "M48,184 C38,179 27,180 23,187 C21,195 30,199 48,197 Z", wheelFront: R(16, 96, 30, 64, 9), wheelRear: R(16, 398, 30, 64, 9) };
const both = (code: string, label: string, d: string, c: [number, number], kind: Shape["kind"] = "paint", feminine = false): Shape[] => [
  { code: `${code}_esq`, label: `${label} ${feminine ? "esquerda" : "esquerdo"}`, d, c, kind },
  { code: `${code}_dir`, label: `${label} ${feminine ? "direita" : "direito"}`, d, c: [300 - c[0], c[1]], mirror: true, kind },
];

export const exteriorShapes: Shape[] = [
  { code: "para_choque_dianteiro", label: "Para-choque dianteiro", d: "M84,40 C110,26 190,26 216,40 C224,46 228,56 230,70 L70,70 C72,56 76,46 84,40 Z", c: [150, 54] },
  { code: "capo", label: "Capô", d: "M82,74 L218,74 L218,160 C200,166 100,166 82,160 Z", c: [150, 116] },
  { code: "para_brisa", label: "Para-brisa", d: "M86,168 C110,162 190,162 214,168 L204,214 C180,210 120,210 96,214 Z", c: [150, 190], kind: "glass" },
  { code: "teto", label: "Teto", d: "M98,218 C120,214 180,214 202,218 L202,330 C180,334 120,334 98,330 Z", c: [150, 274] },
  { code: "vidro_traseiro", label: "Vidro traseiro", d: "M96,334 C120,338 180,338 204,334 L214,376 C190,382 110,382 86,376 Z", c: [150, 358], kind: "glass" },
  { code: "porta_malas", label: "Tampa traseira / porta-malas", d: "M82,384 C100,380 200,380 218,384 L218,474 L82,474 Z", c: [150, 428] },
  { code: "para_choque_traseiro", label: "Para-choque traseiro", d: "M70,478 L230,478 C228,496 222,508 212,514 C190,524 110,524 88,514 C78,508 72,496 70,478 Z", c: [150, 500] },
  ...both("para_lama_dianteiro", "Para-lama dianteiro", side.fender, [64, 126]),
  ...both("porta_dianteira", "Porta dianteira", side.doorFront, [63, 221], "paint", true),
  ...both("porta_traseira", "Porta traseira", side.doorRear, [63, 327], "paint", true),
  ...both("para_lama_traseiro", "Para-lama traseiro", side.rearFender, [63, 430]),
  ...both("roda_dianteira", "Roda dianteira", side.wheelFront, [31, 128], "tire", true),
  ...both("roda_traseira", "Roda traseira", side.wheelRear, [31, 430], "tire", true),
  ...both("retrovisor", "Retrovisor", side.mirror, [34, 189]),
];
export const otherRegions: { code: string; label: string }[] = [
  { code: "farois", label: "Faróis" }, { code: "lanternas", label: "Lanternas" }, { code: "vidros_laterais", label: "Vidros laterais" },
  { code: "interior_bancos", label: "Bancos" }, { code: "interior_painel", label: "Painel e console" }, { code: "interior_teto", label: "Forro do teto" },
  { code: "interior_carpete", label: "Carpete e tapetes" }, { code: "interior_portas", label: "Forros das portas" }, { code: "porta_malas_interno", label: "Interior do porta-malas" },
  { code: "geral", label: "Geral / outro" },
];
export const regionLabel = (code: string) => exteriorShapes.find((s) => s.code === code)?.label ?? otherRegions.find((s) => s.code === code)?.label ?? code;
export const damageKinds: { code: string; label: string }[] = [
  { code: "risco", label: "Risco" }, { code: "arranhao", label: "Arranhão" }, { code: "amassado", label: "Amassado" }, { code: "mancha", label: "Mancha" },
  { code: "trinca", label: "Trinca / quebra" }, { code: "pintura", label: "Defeito de pintura" }, { code: "desgaste", label: "Desgaste" }, { code: "outro", label: "Outro" },
];
export const damageLabel = (code: string) => damageKinds.find((k) => k.code === code)?.label ?? code;

const fills = {
  paint: { base: "url(#ms-paint)", stroke: "#ffffff" },
  glass: { base: "url(#ms-glass)", stroke: "#ffffff" },
  tire: { base: "url(#ms-tire)", stroke: "#0a0a0a" },
};

/** Vista superior do veículo. Toque numa peça para ver o nome e marcar avarias. A frente fica no topo. */
export function VehicleDiagram({ counts = {}, selected, onSelect, compact = false }: { counts?: Record<string, number>; selected?: string; onSelect?: (code: string) => void; compact?: boolean }) {
  const interactive = Boolean(onSelect);
  const key = (code: string) => (event: KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect?.(code); } };
  const shape = selected ? exteriorShapes.find((item) => item.code === selected) : null;
  return <figure className={compact ? "w-full max-w-[200px]" : "w-full max-w-[320px]"}>
    <svg viewBox="0 0 300 560" role="group" aria-label="Desenho do veículo visto de cima" className="h-auto w-full select-none">
      <defs>
        <linearGradient id="ms-paint" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#e7e9ee" /><stop offset=".5" stopColor="#fbfbfc" /><stop offset="1" stopColor="#e7e9ee" /></linearGradient>
        <linearGradient id="ms-glass" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5b6472" /><stop offset="1" stopColor="#2f3640" /></linearGradient>
        <linearGradient id="ms-tire" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#1c1c1c" /><stop offset=".5" stopColor="#3a3a3a" /><stop offset="1" stopColor="#1c1c1c" /></linearGradient>
        <filter id="ms-shadow" x="-20%" y="-10%" width="140%" height="120%"><feGaussianBlur stdDeviation="7" /></filter>
      </defs>
      <text x="150" y="16" textAnchor="middle" className="fill-neutral-400 text-[10px] font-semibold tracking-[.25em]">FRENTE</text>
      <text x="150" y="552" textAnchor="middle" className="fill-neutral-400 text-[10px] font-semibold tracking-[.25em]">TRASEIRA</text>
      <text x="8" y="280" className="fill-neutral-300 text-[9px] tracking-[.2em]" transform="rotate(-90 8 280)" textAnchor="middle">ESQUERDA</text>
      <text x="292" y="280" className="fill-neutral-300 text-[9px] tracking-[.2em]" transform="rotate(90 292 280)" textAnchor="middle">DIREITA</text>
      {/* sombra e silhueta */}
      <path d="M84,36 C120,22 180,22 216,36 C246,48 252,90 252,120 L252,450 C252,490 240,520 214,524 C180,532 120,532 86,524 C60,520 48,490 48,450 L48,120 C48,90 54,48 84,36 Z" className="fill-neutral-400" opacity=".35" filter="url(#ms-shadow)" transform="translate(0,6)" />
      <path d="M84,36 C120,22 180,22 216,36 C246,48 252,90 252,120 L252,450 C252,490 240,520 214,524 C180,532 120,532 86,524 C60,520 48,490 48,450 L48,120 C48,90 54,48 84,36 Z" fill="#cfd3da" />
      {exteriorShapes.map((item) => {
        const count = counts[item.code] || 0, active = selected === item.code, kind = fills[item.kind ?? "paint"];
        const fill = active ? "#d9000f" : count ? (item.kind === "glass" || item.kind === "tire" ? "#b91c1c" : "#fecaca") : kind.base;
        const stroke = active ? "#7f1d1d" : count ? "#ef4444" : kind.stroke;
        return <path key={item.code} d={item.d} transform={item.mirror ? "matrix(-1 0 0 1 300 0)" : undefined}
          role={interactive ? "button" : undefined} tabIndex={interactive ? 0 : undefined} aria-pressed={interactive ? active : undefined}
          aria-label={`${item.label}${count ? `, ${count} avaria(s)` : ""}`}
          onClick={() => onSelect?.(item.code)} onKeyDown={interactive ? key(item.code) : undefined}
          className={`outline-none transition-[opacity,filter] ${interactive ? "cursor-pointer hover:brightness-95 focus-visible:brightness-90" : ""}`}
          style={{ fill, stroke }} strokeWidth={active ? 2.5 : 2} strokeLinejoin="round"><title>{item.label}</title></path>;
      })}
      {/* detalhes decorativos: faróis, lanternas e vinco do capô */}
      <g pointerEvents="none">
        <path d="M86,44 C96,38 108,36 118,36 L114,48 C104,48 94,50 86,54 Z M214,44 C204,38 192,36 182,36 L186,48 C196,48 206,50 214,54 Z" fill="#fde68a" opacity=".85" />
        <path d="M86,512 C96,516 108,518 118,518 L116,508 C106,508 96,506 88,502 Z M214,512 C204,516 192,518 182,518 L184,508 C194,508 204,506 212,502 Z" fill="#dc2626" opacity=".8" />
        <path d="M150,80 L150,154" stroke="#d7dbe2" strokeWidth="1.5" />
      </g>
      {exteriorShapes.filter((s) => counts[s.code]).map(({ code, c: [x, y] }) => <g key={`badge-${code}`} pointerEvents="none"><circle cx={x} cy={y} r="10" fill="#d9000f" stroke="#fff" strokeWidth="2" /><text x={x} y={y + 3.8} textAnchor="middle" className="fill-white text-[11px] font-bold">{counts[code]}</text></g>)}
      {shape && (() => {
        const width = Math.min(280, shape.label.length * 6.6 + 24), x = Math.min(296 - width, Math.max(4, shape.c[0] - width / 2)), y = shape.c[1] < 70 ? shape.c[1] + 18 : shape.c[1] - 38;
        return <g pointerEvents="none" aria-hidden="true"><rect x={x} y={y} width={width} height={24} rx={12} fill="#0a0a0a" opacity={0.92} /><text x={x + width / 2} y={y + 16} textAnchor="middle" className="fill-white text-[11.5px] font-semibold">{shape.label}</text></g>;
      })()}
    </svg>
    {interactive && <figcaption aria-live="polite" className={`mt-2 rounded-xl px-3 py-2 text-center text-sm font-semibold ${selected ? "bg-red-50 text-red-800" : "bg-neutral-50 text-neutral-500"}`}>{selected ? `Peça selecionada: ${regionLabel(selected)}` : "Toque numa peça para ver o nome e marcar avarias"}</figcaption>}
  </figure>;
}
