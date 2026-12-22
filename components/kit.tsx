"use client";
/* Componentes reutilizáveis da gestão: cabeçalhos, estados, diálogos e campos. */
import { useCallback, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { AlertTriangle, Inbox, LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { errorMessage } from "@/lib/gestao";

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div className="min-w-0">{eyebrow && <p className="mb-1 text-xs font-semibold uppercase tracking-[.16em] text-red-700">{eyebrow}</p>}<h1 className="text-2xl font-bold tracking-tight text-neutral-950 sm:text-3xl">{title}</h1>{description && <p className="mt-1 max-w-2xl text-sm leading-6 text-neutral-500">{description}</p>}</div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </div>;
}

const tones = {
  neutral: "border-neutral-200 bg-neutral-50 text-neutral-700",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  green: "border-emerald-200 bg-emerald-50 text-emerald-800",
  red: "border-red-200 bg-red-50 text-red-700",
  blue: "border-sky-200 bg-sky-50 text-sky-800",
  violet: "border-violet-200 bg-violet-50 text-violet-800",
  dark: "border-neutral-900 bg-neutral-900 text-white",
};
export type Tone = keyof typeof tones;
export function Pill({ tone = "neutral", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tones[tone]} ${className}`}>{children}</span>;
}
export const quoteTone = (status: string): Tone => status === "aprovado" ? "green" : status === "recusado" ? "red" : "amber";
export const workOrderTone = (status?: string | null): Tone => ({ aguardando: "neutral", recebido: "blue", em_execucao: "violet", aguardando_finalizacao: "amber", concluido: "green", entregue: "dark", cancelado: "red" } as Record<string, Tone>)[status || ""] ?? "neutral";

export function Panel({ title, description, actions, children, className = "", bodyClassName = "" }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return <section className={`min-w-0 rounded-2xl border border-neutral-200 bg-white shadow-[0_1px_0_rgba(0,0,0,.02)] ${className}`}>
    {(title || actions) && <header className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 px-4 py-3 sm:px-5"><div className="min-w-0">{title && <h2 className="font-semibold text-neutral-950">{title}</h2>}{description && <p className="mt-0.5 text-sm text-neutral-500">{description}</p>}</div>{actions}</header>}
    <div className={`p-4 sm:p-5 ${bodyClassName}`}>{children}</div>
  </section>;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-white/60 px-6 py-10 text-center">
    <span className="mb-3 grid size-11 place-items-center rounded-2xl bg-neutral-100 text-neutral-500"><Inbox className="size-5" /></span>
    <p className="font-semibold text-neutral-900">{title}</p>{children && <p className="mt-1 max-w-md text-sm leading-6 text-neutral-500">{children}</p>}{action && <div className="mt-4">{action}</div>}
  </div>;
}
export function Loading({ label = "Carregando..." }: { label?: string }) {
  return <div role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-neutral-500"><LoaderCircle className="size-4 animate-spin text-red-700" />{label}</div>;
}
export function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><span className="flex items-center gap-2"><AlertTriangle className="size-4 shrink-0" />{error}</span>{onRetry && <Button size="sm" variant="outline" onClick={onRetry}><RefreshCw />Tentar de novo</Button>}</div>;
}

/** Carrega dados e recarrega quando as dependências mudam; respostas antigas são descartadas. */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: string; loading: boolean }>({ data: null, error: "", loading: true });
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  useEffect(() => { loaderRef.current = loader; });
  const key = JSON.stringify(deps);
  useEffect(() => {
    let active = true;
    loaderRef.current().then((data) => { if (active) setState({ data, error: "", loading: false }); }, (e) => { if (active) setState((s) => ({ ...s, error: errorMessage(e), loading: false })); });
    return () => { active = false; };
  }, [key, tick]);
  const reload = useCallback(() => { setState((s) => ({ ...s, loading: true })); setTick((t) => t + 1); }, []);
  const setData = useCallback((data: T | null) => setState((s) => ({ ...s, data })), []);
  return { ...state, reload, setData };
}

/** Reage a uma mudança de valor durante a renderização (padrão recomendado pelo React em vez de efeito). */
export function useOnChange<T>(value: T, onChange: (value: T) => void) {
  const [previous, setPrevious] = useState(value);
  if (previous !== value) { setPrevious(value); onChange(value); }
}

/** Diálogo que ocupa a tela no celular e vira janela no computador. */
export function Modal({ open, onOpenChange, title, description, children, wide = false }: { open: boolean; onOpenChange: (open: boolean) => void; title: ReactNode; description?: ReactNode; children: ReactNode; wide?: boolean }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className={`flex max-h-[100dvh] w-full max-w-full flex-col gap-0 overflow-hidden rounded-none p-0 max-sm:h-[100dvh] max-sm:translate-y-0 max-sm:top-0 sm:max-h-[92dvh] sm:rounded-2xl ${wide ? "sm:max-w-3xl" : "sm:max-w-xl"}`}>
      <DialogHeader className="border-b border-neutral-100 px-5 py-4 text-left"><DialogTitle className="pr-6 text-lg">{title}</DialogTitle>{description ? <DialogDescription>{description}</DialogDescription> : <DialogDescription className="sr-only">Formulário</DialogDescription>}</DialogHeader>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-4">{open && children}</div>
    </DialogContent>
  </Dialog>;
}

export function TextField({ label, hint, ...props }: ComponentProps<typeof Input> & { label: string; hint?: string }) {
  const id = useId();
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label><Input id={id} {...props} />{hint && <p className="text-xs text-neutral-500">{hint}</p>}</div>;
}
export function AreaField({ label, hint, ...props }: ComponentProps<typeof Textarea> & { label: string; hint?: string }) {
  const id = useId();
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label><Textarea id={id} {...props} />{hint && <p className="text-xs text-neutral-500">{hint}</p>}</div>;
}
export function ChoiceField({ label, hint, children, ...props }: ComponentProps<typeof NativeSelect> & { label: string; hint?: string; children: ReactNode }) {
  const id = useId();
  return <div className="space-y-1.5 [&_[data-slot=native-select-wrapper]]:w-full"><Label htmlFor={id}>{label}</Label><NativeSelect id={id} {...props}>{children}</NativeSelect>{hint && <p className="text-xs text-neutral-500">{hint}</p>}</div>;
}

/** Formulário com estado de envio e mensagem de erro do banco. */
export function Form({ onSubmit, children, submitLabel = "Salvar", secondary, className = "" }: { onSubmit: () => Promise<void>; children: ReactNode; submitLabel?: ReactNode; secondary?: ReactNode; className?: string }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  return <form className={`space-y-4 ${className}`} onSubmit={async (event) => { event.preventDefault(); if (busy) return; setBusy(true); setError(""); try { await onSubmit(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); } }}>
    <fieldset disabled={busy} className="min-w-0 space-y-4">{children}</fieldset>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{secondary}<Button type="submit" disabled={busy} className="min-h-11 bg-primary text-primary-foreground hover:bg-[#b8000d]">{busy && <LoaderCircle className="animate-spin" />}{busy ? "Salvando..." : submitLabel}</Button></div>
  </form>;
}

export function Stat({ label, value, detail, tone = "neutral", onClick }: { label: string; value: ReactNode; detail?: ReactNode; tone?: "neutral" | "green" | "red" | "amber"; onClick?: () => void }) {
  const accent = { neutral: "before:bg-neutral-300", green: "before:bg-emerald-500", red: "before:bg-red-600", amber: "before:bg-amber-500" }[tone];
  const Tag = onClick ? "button" : "div";
  return <Tag type={onClick ? "button" : undefined} onClick={onClick} className={`relative overflow-hidden rounded-2xl border border-neutral-200 bg-white p-4 text-left before:absolute before:inset-y-0 before:left-0 before:w-1 ${accent} ${onClick ? "transition hover:border-neutral-300 hover:shadow-sm" : ""}`}>
    <p className="text-xs font-medium text-neutral-500">{label}</p><p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-neutral-950 sm:text-2xl">{value}</p>{detail && <p className="mt-1 text-xs text-neutral-500">{detail}</p>}
  </Tag>;
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: { value: T; label: string }[]; label: string }) {
  return <div role="radiogroup" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-xl border border-neutral-200 bg-white p-1">{options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} className={`min-h-9 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition ${value === o.value ? "bg-neutral-950 text-white" : "text-neutral-600 hover:bg-neutral-100"}`}>{o.label}</button>)}</div>;
}
