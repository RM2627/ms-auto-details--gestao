"use client";
import type { KeyboardEvent } from "react";

/** Regiões do veículo. O código é gravado no banco (somente letras minúsculas e _). */
type Shape = { code: string; label: string; d: string; c: [number, number] };
const R = (x: number, y: number, w: number, h: number, r = 6) => `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${w - 2 * r}a${r},${r} 0 0 1 -${r},-${r}v-${h - 2 * r}a${r},${r} 0 0 1 ${r},-${r}z`;

export const exteriorShapes: Shape[] = [
  { code: "para_choque_dianteiro", label: "Para-choque dianteiro", d: "M80,34 Q150,14 220,34 L226,62 L74,62 Z", c: [150, 46] },
  { code: "capo", label: "Capô", d: R(80, 66, 140, 92, 10), c: [150, 112] },
  { code: "para_brisa", label: "Para-brisa", d: "M84,162 L216,162 L204,208 L96,208 Z", c: [150, 185] },
  { code: "teto", label: "Teto", d: R(96, 212, 108, 122, 8), c: [150, 273] },
  { code: "vidro_traseiro", label: "Vidro traseiro", d: "M96,338 L204,338 L214,378 L86,378 Z", c: [150, 358] },
  { code: "porta_malas", label: "Tampa traseira / porta-malas", d: R(80, 382, 140, 100, 10), c: [150, 432] },
  { code: "para_choque_traseiro", label: "Para-choque traseiro", d: "M74,486 L226,486 L220,512 Q150,530 80,512 Z", c: [150, 500] },
  { code: "para_lama_dianteiro_esq", label: "Para-lama dianteiro esquerdo", d: R(46, 66, 30, 92, 8), c: [61, 112] },
  { code: "porta_dianteira_esq", label: "Porta dianteira esquerda", d: R(46, 162, 30, 104, 6), c: [61, 214] },
  { code: "porta_traseira_esq", label: "Porta traseira esquerda", d: R(46, 270, 30, 104, 6), c: [61, 322] },
  { code: "para_lama_traseiro_esq", label: "Para-lama traseiro esquerdo", d: R(46, 378, 30, 104, 8), c: [61, 430] },
  { code: "para_lama_dianteiro_dir", label: "Para-lama dianteiro direito", d: R(224, 66, 30, 92, 8), c: [239, 112] },
  { code: "porta_dianteira_dir", label: "Porta dianteira direita", d: R(224, 162, 30, 104, 6), c: [239, 214] },
  { code: "porta_traseira_dir", label: "Porta traseira direita", d: R(224, 270, 30, 104, 6), c: [239, 322] },
  { code: "para_lama_traseiro_dir", label: "Para-lama traseiro direito", d: R(224, 378, 30, 104, 8), c: [239, 430] },
  { code: "roda_dianteira_esq", label: "Roda dianteira esquerda", d: R(20, 84, 22, 58, 8), c: [31, 113] },
  { code: "roda_traseira_esq", label: "Roda traseira esquerda", d: R(20, 398, 22, 58, 8), c: [31, 427] },
  { code: "roda_dianteira_dir", label: "Roda dianteira direita", d: R(258, 84, 22, 58, 8), c: [269, 113] },
  { code: "roda_traseira_dir", label: "Roda traseira direita", d: R(258, 398, 22, 58, 8), c: [269, 427] },
  { code: "retrovisor_esq", label: "Retrovisor esquerdo", d: R(22, 170, 22, 16, 5), c: [33, 178] },
  { code: "retrovisor_dir", label: "Retrovisor direito", d: R(256, 170, 22, 16, 5), c: [267, 178] },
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

/** Vista superior simplificada. Toque numa região para marcar avarias. A frente fica no topo. */
export function VehicleDiagram({ counts = {}, selected, onSelect, compact = false }: { counts?: Record<string, number>; selected?: string; onSelect?: (code: string) => void; compact?: boolean }) {
  const interactive = Boolean(onSelect);
  const key = (code: string) => (event: KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect?.(code); } };
  return <figure className={compact ? "w-full max-w-[220px]" : "w-full max-w-[300px]"}>
    <svg viewBox="0 0 300 540" role="group" aria-label="Diagrama do veículo visto de cima" className="h-auto w-full select-none">
      <text x="150" y="10" textAnchor="middle" className="fill-neutral-400 text-[10px] font-semibold tracking-[.2em]">FRENTE</text>
      <text x="150" y="538" textAnchor="middle" className="fill-neutral-400 text-[10px] font-semibold tracking-[.2em]">TRASEIRA</text>
      <text x="8" y="280" className="fill-neutral-300 text-[9px]" transform="rotate(-90 8 280)" textAnchor="middle">ESQUERDA</text>
      <text x="294" y="280" className="fill-neutral-300 text-[9px]" transform="rotate(90 294 280)" textAnchor="middle">DIREITA</text>
      {exteriorShapes.map((shape) => {
        const count = counts[shape.code] || 0, active = selected === shape.code;
        return <path key={shape.code} d={shape.d}
          role={interactive ? "button" : undefined} tabIndex={interactive ? 0 : undefined} aria-pressed={interactive ? active : undefined}
          aria-label={`${shape.label}${count ? `, ${count} avaria(s)` : ""}`}
          onClick={() => onSelect?.(shape.code)} onKeyDown={interactive ? key(shape.code) : undefined}
          className={`outline-none ${interactive ? "cursor-pointer hover:opacity-80" : ""}`}
          style={{ fill: active ? "#d9000f" : count ? "#fecaca" : "#f5f5f5", stroke: active ? "#7f1d1d" : count ? "#ef4444" : "#a3a3a3" }}
          strokeWidth={active ? 2.5 : 1.4}><title>{shape.label}</title></path>;
      })}
      {exteriorShapes.filter((s) => counts[s.code]).map(({ code, c: [x, y] }) => <g key={`badge-${code}`} pointerEvents="none"><circle cx={x} cy={y} r="9" className="fill-red-700" /><text x={x} y={y + 3.5} textAnchor="middle" className="fill-white text-[10px] font-bold">{counts[code]}</text></g>)}
      {(() => {
        const shape = selected ? exteriorShapes.find((item) => item.code === selected) : null;
        if (!shape) return null;
        const width = Math.min(280, shape.label.length * 6.4 + 20), x = Math.min(296 - width, Math.max(4, shape.c[0] - width / 2)), y = shape.c[1] < 60 ? shape.c[1] + 16 : shape.c[1] - 34;
        return <g pointerEvents="none" aria-hidden="true"><rect x={x} y={y} width={width} height={22} rx={11} className="fill-neutral-950" opacity={0.92} /><text x={x + width / 2} y={y + 15} textAnchor="middle" className="fill-white text-[11px] font-semibold">{shape.label}</text></g>;
      })()}
    </svg>
    {interactive && <figcaption aria-live="polite" className={`mt-2 rounded-xl px-3 py-2 text-center text-sm font-semibold ${selected ? "bg-red-50 text-red-800" : "bg-neutral-50 text-neutral-500"}`}>{selected ? `Peça selecionada: ${regionLabel(selected)}` : "Toque numa peça para ver o nome e marcar avarias"}</figcaption>}
  </figure>;
}
