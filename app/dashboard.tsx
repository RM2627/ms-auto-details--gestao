"use client";
/* eslint-disable @next/next/no-img-element -- logotipo estático em site exportado */

import { FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import {
  CalendarDays, CalendarPlus, Check,
  Calculator, CircleDollarSign, ClipboardList, FileCheck2, FileText,
  LayoutDashboard, LoaderCircle, LogOut, MapPin, Menu, MoreHorizontal, Plus, ReceiptText, RefreshCw,
  ScanSearch, Search, Settings2, Tags, Trash2, TrendingUp, Users, Package, WalletCards, Wrench, X, type LucideIcon,
 Scale, Gauge, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { GestaoProvider } from "@/components/gestao-context";
import { OverviewView } from "@/components/overview";
import { VoiceAssistantButton } from "@/components/voice-assistant-button";
import { AppLock } from "@/components/app-lock";
import { InstallApp, InstallMenuButton } from "@/components/install-app";
import { WorkOrderButton } from "@/components/work-orders";
import { AppointmentCalendar } from "@/components/appointment-calendar";
import { OperationsContext, opsGet, useOperations } from "@/components/operations-shared";
import { receivedAmount, remainingAmount, type Client, type Product } from "@/lib/operations";
import { QuoteBreakdown, QuoteCalculator } from "@/components/quote-calculator";
import { QuoteShareButton } from "@/components/quote-share";
import { loadServiceCatalog, ServiceCatalog } from "@/components/service-catalog";
import type { Service } from "@/lib/service-catalog";
import { AppointmentWorkflowActions, IncomeWorkflowActions, QuoteWorkflowActions } from "@/components/service-workflow";
import { calculateQuoteDraft, emptyQuoteDraft } from "@/lib/quote-calculator";
import type { Appointment, DashboardData, Expense, Income, Quote, ResourceName } from "@/lib/types";
import { apiFetch } from "@/lib/api-client";
import { signOut } from "@/lib/api-client";
import { sitePath } from "@/lib/site-path";

import dynamic from "next/dynamic";
const ClientsView = dynamic(() => import("@/components/clients").then((x) => x.ClientsView), { ssr: false, loading: ViewLoading });
const QuotesView = dynamic(() => import("@/components/quotes").then((x) => x.QuotesView), { ssr: false, loading: ViewLoading });
const AgendaView = dynamic(() => import("@/components/agenda").then((x) => x.AgendaView), { ssr: false, loading: ViewLoading });
const WorkOrdersView = dynamic(() => import("@/components/work-orders-view").then((x) => x.WorkOrdersView), { ssr: false, loading: ViewLoading });
const InspectionsView = dynamic(() => import("@/components/inspections").then((x) => x.InspectionsView), { ssr: false, loading: ViewLoading });
const FinanceView = dynamic(() => import("@/components/finance").then((x) => x.FinanceView), { ssr: false, loading: ViewLoading });
const SettingsView = dynamic(() => import("@/components/settings").then((x) => x.SettingsView), { ssr: false, loading: ViewLoading });
const InvoicesView = dynamic(() => import("@/components/invoices").then((x) => x.InvoicesView), { ssr: false, loading: ViewLoading });
const CalculatorView = dynamic(() => import("@/components/quick-calculator").then((x) => x.CalculatorView), { ssr: false, loading: ViewLoading });
const BalanceView = dynamic(() => import("@/components/balance").then((x) => x.BalanceView), { ssr: false, loading: ViewLoading });
const ProductsView = dynamic(() => import("@/components/products").then((x) => x.ProductsView), { ssr: false, loading: ViewLoading });
const ProfitsView = dynamic(() => import("@/components/profits").then((x) => x.ProfitsView), { ssr: false, loading: ViewLoading });
const PricingView = dynamic(() => import("@/components/pricing").then((x) => x.PricingView), { ssr: false, loading: ViewLoading });
const ProgramView = dynamic(() => import("@/components/program").then((x) => x.ProgramView), { ssr: false, loading: ViewLoading });
/** Enquanto a tela é baixada pela primeira vez. */
function ViewLoading() { return <div className="grid min-h-[40vh] place-items-center"><LoaderCircle className="size-7 animate-spin text-red-600" /></div>; }

type View = "overview" | "agenda" | "calculator" | "balance" | "workorders" | "inspections" | "finance" | "invoices" | "settings" | "services" | "clients" | "products" | "profits" | "pricing" | "program" | ResourceName;

const emptyData: DashboardData = { incomes: [], expenses: [], appointments: [], quotes: [] };

const navItems: { id: View; label: string; shortLabel: string; icon: LucideIcon; mobileShortcut?: boolean; group: string }[] = [
  { id: "overview", label: "Painel", shortLabel: "Início", icon: LayoutDashboard, mobileShortcut: true, group: "" },
  { id: "agenda", label: "Agenda", shortLabel: "Agenda", icon: CalendarDays, mobileShortcut: true, group: "Operação" },
  { id: "quotes", label: "Orçamentos", shortLabel: "Orçam.", icon: FileText, mobileShortcut: true, group: "Operação" },
  { id: "calculator", label: "Calculadora", shortLabel: "Calcular", icon: Calculator, mobileShortcut: true, group: "Operação" },
  { id: "workorders", label: "Ordens de serviço", shortLabel: "OS", icon: Wrench, group: "Operação" },
  { id: "program", label: "Carro Protegido", shortLabel: "Protegido", icon: ShieldCheck, group: "Operação" },
  { id: "inspections", label: "Vistorias", shortLabel: "Vistorias", icon: ScanSearch, group: "Operação" },
  { id: "clients", label: "Clientes e veículos", shortLabel: "Clientes", icon: Users, group: "Cadastros" },
  { id: "services", label: "Catálogo de serviços", shortLabel: "Serviços", icon: Tags, group: "Cadastros" },
  { id: "products", label: "Produtos e estoque", shortLabel: "Estoque", icon: Package, group: "Cadastros" },
  { id: "finance", label: "Relatórios e contas", shortLabel: "Financeiro", icon: TrendingUp, group: "Financeiro" },
  { id: "pricing", label: "Precificação", shortLabel: "Preços", icon: Gauge, group: "Financeiro" },
  { id: "balance", label: "Balanço mensal", shortLabel: "Balanço", icon: Scale, group: "Financeiro" },
  { id: "incomes", label: "Ganhos", shortLabel: "Ganhos", icon: CircleDollarSign, group: "Financeiro" },
  { id: "expenses", label: "Despesas", shortLabel: "Despesas", icon: ReceiptText, group: "Financeiro" },
  { id: "invoices", label: "Notas fiscais", shortLabel: "Notas", icon: FileCheck2, group: "Financeiro" },
  { id: "settings", label: "Configurações", shortLabel: "Config.", icon: Settings2, group: "Empresa" },
];

/** Barra inferior do celular: só o essencial, com a calculadora em destaque no centro. */
const mobileOrder: View[] = ["overview", "agenda", "calculator", "quotes"];
function MobileNav({ view, onNavigate, onMore }: { view: View; onNavigate: (id: View) => void; onMore: () => void }) {
  const items = mobileOrder.map((id) => navItems.find((item) => item.id === id)!).filter(Boolean);
  const isActive = (id: View) => view === id || (id === "agenda" && view === "appointments");
  const moreActive = !items.some((item) => isActive(item.id));
  const tab = (active: boolean) => `relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 ${active ? "text-red-700" : "text-neutral-500 active:text-neutral-800"}`;
  // Aba ativa: fundo suave atrás do ícone, no lugar do tracinho em cima.
  const pill = (active: boolean, icon: ReactNode) => <span aria-hidden="true" className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${active ? "bg-red-50" : ""}`}>{icon}</span>;
  return <nav aria-label="Navegação móvel" className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200/80 bg-white/95 px-2 pb-[max(.35rem,env(safe-area-inset-bottom))] pt-1 backdrop-blur lg:hidden">
    <div className="mx-auto grid max-w-md grid-cols-5 items-end">
      {items.map((item) => {
        const Icon = item.icon, active = isActive(item.id);
        if (item.id === "calculator") return <button key={item.id} type="button" aria-label={item.label} aria-current={active ? "page" : undefined} onClick={() => onNavigate(item.id)} className="flex flex-col items-center gap-0.5 pb-0.5 text-[11px] font-semibold text-neutral-800 focus-visible:outline-none">
          <span className={`-mt-5 grid size-14 place-items-center rounded-full border-4 border-white text-white shadow-lg shadow-red-900/20 transition active:scale-95 ${active ? "bg-[#b8000d]" : "bg-primary"}`}><Icon aria-hidden="true" className="size-6" /></span>{item.shortLabel}
        </button>;
        return <button key={item.id} type="button" aria-label={item.label} aria-current={active ? "page" : undefined} onClick={() => onNavigate(item.id)} className={tab(active)}>{pill(active, <Icon className={`size-[22px] ${active ? "stroke-[2.4]" : "stroke-[1.8]"}`} />)}{item.shortLabel}</button>;
      })}
      <button type="button" aria-label="Mais opções" onClick={onMore} className={tab(moreActive)}>{pill(moreActive, <MoreHorizontal className={`size-[22px] ${moreActive ? "stroke-[2.4]" : "stroke-[1.8]"}`} />)}Mais</button>
    </div>
  </nav>;
}

const labels: Record<ResourceName, { singular: string; plural: string; action: string }> = {
  incomes: { singular: "ganho", plural: "Ganhos", action: "Novo ganho" },
  expenses: { singular: "despesa", plural: "Despesas", action: "Nova despesa" },
  appointments: { singular: "agendamento", plural: "Agenda", action: "Novo agendamento" },
  quotes: { singular: "orçamento", plural: "Orçamentos", action: "Novo orçamento" },
};


function localDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function brl(cents: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
}

function dateLabel(value: string) {
  if (!value) return "—";
  return new Date(`${value}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
}

function moneyToCents(value: string) {
  const parsed = Number(value.replace(/\s/g, "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : -1;
}

function initialForm(resource: ResourceName) {
  const common = { date: localDate(), amount: "", notes: "" };
  if (resource === "incomes") return { ...common, client: "", service: "", paymentMethod: "pix", status: "recebido" };
  if (resource === "expenses") return { ...common, description: "", category: "Produtos", paymentMethod: "pix", status: "pago", supplier: "" };
  if (resource === "appointments") return { ...common, time: "08:00", durationMinutes: "60", client: "", phone: "", location: "", service: "" };
  return { ...common, validUntil: "", client: "", phone: "", service: "" };
}

const selectClass = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none transition focus:border-ring focus:ring-2 focus:ring-ring/30";

function StatusBadge({ status }: { status: string }) {
  const style = status === "recebido" || status === "concluido" || status === "aprovado"
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : status === "cancelado" || status === "recusado"
      ? "border-red-200 bg-red-50 text-red-700"
      : "border-amber-200 bg-amber-50 text-amber-700";
  const text = status === "concluido" ? "Concluído" : status.charAt(0).toUpperCase() + status.slice(1);
  return <Badge variant="outline" className={style}>{text}</Badge>;
}

function EmptyState({ resource, onAdd }: { resource: ResourceName; onAdd: () => void }) {
  const Icon = resource === "appointments" ? CalendarPlus : resource === "quotes" ? ClipboardList : WalletCards;
  return <div className="flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-white/60 px-6 text-center">
    <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-neutral-100 text-neutral-500"><Icon className="size-5" /></span>
    <h3 className="font-semibold text-neutral-900">Nenhum {labels[resource].singular} por aqui</h3>
    <p className="mt-1 max-w-sm text-sm leading-6 text-neutral-500">Comece registrando o primeiro item. Os totais serão atualizados automaticamente.</p>
    <Button className="mt-5 bg-primary text-primary-foreground hover:bg-[#b8000d]" onClick={onAdd}><Plus />{labels[resource].action}</Button>
  </div>;
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}

function RecordDialog({ resource, open, onOpenChange, onCreated, services, catalogLoading, catalogError, presetDate }: { resource: ResourceName; open: boolean; onOpenChange: (open: boolean) => void; onCreated: () => Promise<void>; services: Service[]; catalogLoading: boolean; catalogError: string; presetDate?: string }) {
  const { clients } = useOperations();
  const [form, setForm] = useState<Record<string, string>>(() => ({ ...initialForm(resource), clientId: "", ...(presetDate ? { date: presetDate } : {}) }));
  const [quoteDraft, setQuoteDraft] = useState(emptyQuoteDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const set = (key: string, value: string) => setForm((current) => ({ ...current, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const calculation = resource === "quotes" ? calculateQuoteDraft(quoteDraft) : null;
      const amountCents = calculation ? calculation.totalCents : moneyToCents(form.amount);
      if (amountCents < 0) throw new Error("Informe um valor válido.");
      const response = await apiFetch("/api/data", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ resource, data: { ...form, amountCents, ...(calculation ? { calculation } : {}) } }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Não foi possível salvar.");
      await onCreated();
      onOpenChange(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível salvar.");
    } finally { setSaving(false); }
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className={`max-h-[92vh] overflow-y-auto rounded-2xl border-neutral-200 ${resource === "quotes" ? "sm:max-w-2xl" : "sm:max-w-xl"}`}>
      <DialogHeader><DialogTitle className="text-xl">{labels[resource].action}</DialogTitle><DialogDescription>{resource === "quotes" ? "Selecione o que será feito. Ao salvar, o total também entra em Ganhos como A receber." : resource === "appointments" ? "Ao agendar, o valor também entra em Ganhos como A receber. Se já existe um orçamento, use Aprovar e agendar nele." : resource === "incomes" ? "Use para ganhos avulsos. Orçamentos e agendamentos já geram seus próprios ganhos; não é preciso lançá-los novamente aqui." : "Preencha os dados para atualizar o controle da MS."}</DialogDescription></DialogHeader>
<form onSubmit={submit} className="space-y-5 [&_[data-slot=native-select-wrapper]]:w-full">
        {resource === "expenses" ? <>
          <Field id="description" label="Descrição"><Input id="description" required value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Ex.: Trio de produtos Lotus" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="category" label="Categoria"><select id="category" className={selectClass} value={form.category} onChange={(e) => set("category", e.target.value)}><option>Produtos</option><option>Equipamentos</option><option>Combustível</option><option>Marketing</option><option>Manutenção</option><option>Ajuda de custo</option><option>Outros</option></select></Field>
            <Field id="expense-payment" label="Forma de pagamento"><select id="expense-payment" className={selectClass} value={form.paymentMethod} onChange={(e) => set("paymentMethod", e.target.value)}><option value="pix">Pix</option><option value="dinheiro">Dinheiro</option><option value="cartao">Cartão</option><option value="transferencia">Transferência</option></select></Field>
            <Field id="expense-status" label="Situação"><select id="expense-status" className={selectClass} value={form.status} onChange={(e) => set("status", e.target.value)}><option value="pago">Já paga</option><option value="pendente">A pagar (conta futura)</option></select></Field>
            <Field id="expense-supplier" label="Fornecedor (opcional)"><Input id="expense-supplier" maxLength={200} value={form.supplier} onChange={(e) => set("supplier", e.target.value)} /></Field>
          </div>
        </> : <>
          <Field id="saved-client" label="Cliente cadastrado (opcional)"><NativeSelect id="saved-client" value={form.clientId} onChange={(e) => { const selected = clients.find((c) => c.id === Number(e.target.value)); setForm((previous) => ({ ...previous, clientId: e.target.value, ...(selected ? { client: selected.name, phone: selected.phone, location: selected.address } : {}) })); }}><NativeSelectOption value="">Preencher manualmente</NativeSelectOption>{clients.map((client) => <NativeSelectOption key={client.id} value={client.id}>{client.name} · {client.phone}</NativeSelectOption>)}</NativeSelect></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="client" label="Cliente"><Input id="client" required readOnly={Boolean(form.clientId)} value={form.client} onChange={(e) => set("client", e.target.value)} placeholder="Nome do cliente" /></Field>
            {(resource === "appointments" || resource === "quotes") && <Field id="phone" label="Telefone"><Input id="phone" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="(87) 9 9999-9999" /></Field>}
          </div>
          {resource !== "quotes" && <Field id="service" label="Serviço"><Input id="service" required value={form.service} onChange={(e) => set("service", e.target.value)} placeholder="Ex.: Higienização de sofá" /></Field>}
        </>}

        <div className={`grid gap-4 ${resource === "quotes" ? "" : "sm:grid-cols-2"}`}>
          {resource !== "quotes" && <Field id="amount" label="Valor (R$)"><Input id="amount" required inputMode="decimal" value={form.amount} onChange={(e) => set("amount", e.target.value)} placeholder="0,00" /></Field>}
          <Field id="date" label={resource === "appointments" ? "Data do serviço" : resource === "expenses" && form.status === "pendente" ? "Vencimento" : "Data"}><Input id="date" required type="date" value={form.date} onChange={(e) => set("date", e.target.value)} /></Field>
        </div>

        {resource === "incomes" && <div className="grid gap-4 sm:grid-cols-2">
          <Field id="income-payment" label="Forma de pagamento"><select id="income-payment" className={selectClass} value={form.paymentMethod} onChange={(e) => set("paymentMethod", e.target.value)}><option value="pix">Pix</option><option value="dinheiro">Dinheiro</option><option value="cartao">Cartão</option><option value="transferencia">Transferência</option></select></Field>
          <Field id="income-status" label="Situação"><select id="income-status" className={selectClass} value={form.status} onChange={(e) => set("status", e.target.value)}><option value="recebido">Recebido</option><option value="pendente">A receber</option></select></Field>
        </div>}

        {resource === "appointments" && <div className="grid gap-4 sm:grid-cols-2">
          <Field id="time" label="Horário"><Input id="time" required type="time" value={form.time} onChange={(e) => set("time", e.target.value)} /></Field>
          <Field id="duration" label="Duração prevista (minutos)"><Input id="duration" required type="number" min={15} max={1440} step={1} value={form.durationMinutes} onChange={(e) => set("durationMinutes", e.target.value)} /></Field>
          <Field id="location" label="Localidade"><Input id="location" value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Ex.: Assentamento Vitória 2" /></Field>
        </div>}

        {resource === "quotes" && <Field id="validUntil" label="Válido até (opcional)"><Input id="validUntil" type="date" value={form.validUntil} onChange={(e) => set("validUntil", e.target.value)} /></Field>}
        {resource === "quotes" && <QuoteCalculator draft={quoteDraft} onChange={setQuoteDraft} services={services} catalogLoading={catalogLoading} catalogError={catalogError} disabled={saving} />}
        <Field id="notes" label="Observações (opcional)"><Textarea id="notes" value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Detalhes importantes do serviço" /></Field>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button><Button type="submit" disabled={saving} className="bg-primary text-primary-foreground hover:bg-[#b8000d]">{saving ? <LoaderCircle className="animate-spin" /> : <Check />}{saving ? "Salvando..." : "Salvar"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function Actions({ resource, record, onChanged, onDelete }: { resource: ResourceName; record: Income | Expense | Appointment | Quote; onChanged: () => Promise<void>; onDelete: (resource: ResourceName, id: number) => void }) {
  const linked = ("quoteId" in record && record.quoteId) || ("appointmentId" in record && record.appointmentId) || ("incomeId" in record && record.incomeId);
  return <div className="flex flex-wrap items-center justify-end gap-2">
    {resource === "incomes" && <IncomeWorkflowActions income={record as Income} onChanged={onChanged} />}
    {resource === "appointments" && <AppointmentWorkflowActions appointment={record as Appointment} onChanged={onChanged} />}
    {resource === "appointments" && <WorkOrderButton appointment={record as Appointment} />}
    {resource === "quotes" && <QuoteWorkflowActions quote={record as Quote} onChanged={onChanged} />}
    {!linked && !(resource === "quotes" && (record as Quote).canDeleteCancelled) && <Button aria-label="Excluir registro" title="Excluir registro" variant="ghost" size="icon-sm" className="text-neutral-400 hover:bg-red-50 hover:text-red-600" onClick={() => onDelete(resource, record.id)}><Trash2 /></Button>}
  </div>;
}

function RecordsView({ resource, data, onOpen, onChanged, onDelete }: { resource: ResourceName; data: DashboardData; onOpen: (date?: string) => void; onChanged: () => Promise<void>; onDelete: (resource: ResourceName, id: number) => void }) {
  const [query, setQuery] = useState("");
  const [calendar, setCalendar] = useState(true);
  const records = data[resource].filter((item) => JSON.stringify(item).toLowerCase().includes(query.toLowerCase()));
  const description = resource === "incomes" ? "Orçamentos e agendamentos geram valores a receber. Confirme o pagamento para registrar a entrada." : resource === "expenses" ? "Saiba exatamente para onde o dinheiro está indo." : resource === "appointments" ? "Ao concluir o serviço, atualize o ganho e confirme se o cliente já pagou." : "Salvar gera A receber. Aprovar cria o agendamento. Concluir atualiza o ganho.";
  return <div className="space-y-6">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="mb-1 text-sm font-medium text-red-700">Controle da MS</p><h1 className="text-2xl font-bold tracking-tight text-neutral-950 sm:text-3xl">{labels[resource].plural}</h1><p className="mt-1 text-sm text-neutral-500">{description}</p></div><Button onClick={() => onOpen()} className="bg-primary text-primary-foreground hover:bg-[#b8000d]"><Plus />{labels[resource].action}</Button></div>
    {resource === "appointments" && <div className="flex gap-2"><Button variant={calendar ? "default" : "outline"} onClick={() => setCalendar(true)}>Calendário</Button><Button variant={!calendar ? "default" : "outline"} onClick={() => setCalendar(false)}>Lista</Button></div>}
    {resource === "appointments" && calendar ? <AppointmentCalendar revision={data} onAdd={onOpen} renderRecord={(appointment) => <RecordCard key={appointment.id} resource="appointments" record={appointment} onChanged={onChanged} onDelete={onDelete} />} /> : data[resource].length === 0 ? <EmptyState resource={resource} onAdd={() => onOpen()} /> : <>
      <div className="relative max-w-md"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" /><Input value={query} onChange={(e) => setQuery(e.target.value)} className="bg-white pl-9" placeholder="Buscar cliente, serviço ou local..." /></div>
      <div className="grid gap-3">{records.map((record) => <RecordCard key={record.id} resource={resource} record={record} onChanged={onChanged} onDelete={onDelete} />)}{records.length === 0 && <p className="rounded-xl border border-dashed border-neutral-300 py-12 text-center text-sm text-neutral-500">Nenhum resultado para “{query}”.</p>}</div>
    </>}
  </div>;
}

function RecordCard({ resource, record, onChanged, onDelete }: { resource: ResourceName; record: Income | Expense | Appointment | Quote; onChanged: () => Promise<void>; onDelete: (resource: ResourceName, id: number) => void }) {
  const actions = <Actions resource={resource} record={record} onChanged={onChanged} onDelete={onDelete} />;
  if (resource === "incomes") {
    const item = record as Income;
    return <Card className="gap-3 border-neutral-200 bg-white py-4 shadow-none"><CardContent className="grid gap-4 px-4 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="flex min-w-0 gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><TrendingUp className="size-4" /></span><div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-neutral-900">{item.client}</p><StatusBadge status={item.status} /></div>
        <p className="mt-1 truncate text-sm text-neutral-500">{item.service} · {dateLabel(item.date)}</p><p className="mt-1 text-xs capitalize text-neutral-400">{item.paymentMethod}</p>
        {(item.quoteId || item.appointmentId) && <p className="mt-2 text-xs text-neutral-500">{[item.quoteId ? `Orçamento #${item.quoteId}` : "", item.appointmentId ? `Agendamento #${item.appointmentId}` : ""].filter(Boolean).join(" · ")}</p>}
        {item.status !== "cancelado" && <p className="mt-2 text-sm text-neutral-600">Recebido: {brl(receivedAmount(item))} · A receber: {brl(remainingAmount(item))}</p>}
      </div></div>
      <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end"><p className={`text-lg font-bold ${item.status === "recebido" ? "text-emerald-700" : item.status === "cancelado" ? "text-neutral-400 line-through" : "text-neutral-900"}`}>{item.status === "recebido" ? "+ " : ""}{brl(item.amountCents)}</p>{actions}</div>
    </CardContent></Card>;
  }
  if (resource === "expenses") {
    const item = record as Expense;
    return <Card className="gap-3 border-neutral-200 bg-white py-4 shadow-none"><CardContent className="grid gap-4 px-4 sm:grid-cols-[1fr_auto] sm:items-center"><div className="flex min-w-0 gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-red-50 text-red-700"><ReceiptText className="size-4" /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-neutral-900">{item.description}</p><Badge variant="secondary" className="bg-neutral-100 text-neutral-600">{item.category}</Badge>{item.status === "pendente" && <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">A pagar · vence {dateLabel(item.date)}</Badge>}</div><p className="mt-1 text-sm text-neutral-500">{dateLabel(item.date)} · <span className="capitalize">{item.paymentMethod}</span></p></div></div><div className="flex items-center justify-between gap-4 sm:justify-end"><p className="text-lg font-bold text-red-700">− {brl(item.amountCents)}</p>{actions}</div></CardContent></Card>;
  }
  if (resource === "appointments") {
    const item = record as Appointment;
    return <Card className="gap-3 border-neutral-200 bg-white py-4 shadow-none"><CardContent className="grid gap-4 px-4 lg:grid-cols-[1fr_auto] lg:items-center"><div className="flex min-w-0 gap-3"><div className="w-14 shrink-0 rounded-xl bg-red-50 py-2 text-center"><p className="text-lg font-bold text-neutral-900">{item.date.slice(-2)}</p><p className="text-xs font-bold uppercase text-red-700">{new Date(`${item.date}T12:00:00`).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}</p></div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-neutral-900">{item.client}</p><StatusBadge status={item.status} /></div><p className="mt-1 truncate text-sm text-neutral-500">{item.service} · {item.time} · {brl(item.amountCents)}</p>{item.location && <p className="mt-1 flex items-center gap-1 truncate text-xs text-neutral-400"><MapPin className="size-3" />{item.location}</p>}
      {(item.quoteId || item.incomeId) && <p className="mt-2 text-xs text-neutral-500">{[item.quoteId ? `Orçamento #${item.quoteId}` : "", item.incomeId ? `Ganho #${item.incomeId}` : ""].filter(Boolean).join(" · ")}</p>}
      <p className="mt-1 text-sm text-neutral-500">Duração prevista: {item.durationMinutes ?? 60} min{item.durationMinutes == null ? " (estimada)" : ""}</p>
      {item.completedDate && <p className="mt-1 text-xs text-neutral-500">Realizado em {dateLabel(item.completedDate)}</p>}
      </div></div>{actions}</CardContent></Card>;
  }
  const item = record as Quote;
  return <Card className="gap-3 border-neutral-200 bg-white py-4 shadow-none"><CardContent className="grid gap-4 px-4 lg:grid-cols-[1fr_auto] lg:items-center"><div className="flex min-w-0 gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-red-50 text-red-700"><FileText className="size-4" /></span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-neutral-900">{item.client}</p><StatusBadge status={item.status} /></div><p className="mt-1 truncate text-sm text-neutral-500">{item.service} · {dateLabel(item.date)}</p>{item.validUntil && <p className="mt-1 text-xs text-neutral-400">Válido até {dateLabel(item.validUntil)}</p>}
    {(item.incomeId || item.appointmentId) && <p className="mt-2 text-xs text-neutral-500">{[item.incomeId ? `Ganho #${item.incomeId}` : "", item.appointmentId ? `Agendamento #${item.appointmentId}` : ""].filter(Boolean).join(" · ")}</p>}
    </div></div><div className="flex flex-wrap items-center justify-between gap-3 lg:justify-end"><p className="text-lg font-bold text-neutral-900">{brl(item.amountCents)}</p><QuoteShareButton quote={item} />{actions}</div></CardContent><QuoteBreakdown quote={item} /></Card>;
}

export function Dashboard() {
  const [view, setView] = useState<View>("overview");
  const [data, setData] = useState<DashboardData>(emptyData);
  const [services, setServices] = useState<Service[]>([]);
  const [operations, setOperations] = useState<{ clients: Client[]; products: Product[] }>({ clients: [], products: [] });
  const [operationsLoading, setOperationsLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialogResource, setDialogResource] = useState<ResourceName>("incomes");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [presetDate, setPresetDate] = useState<string>();
  const [mobileMenu, setMobileMenu] = useState(false);
  const [params, setParams] = useState<Record<string, string | number>>({});
  useEffect(() => {
    // Atalhos do app instalado (ex.: ?tela=quotes&novo=1)
    const q = new URLSearchParams(window.location.search), tela = q.get("tela");
    if (tela && navItems.some((item) => item.id === tela)) { const t = setTimeout(() => { setView(tela as View); setParams(q.get("novo") ? { new: 1 } : {}); }, 0); window.history.replaceState(null, "", window.location.pathname); return () => clearTimeout(t); }
  }, []);
  const [revision, setRevision] = useState(0);
  function navigate(next: string, nextParams: Record<string, string | number> = {}) {
    setView(next as View); setParams(nextParams); setMobileMenu(false);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }
  function bump() { setRevision((r) => r + 1); void loadData(); }

  /* Botão voltar do celular: primeiro fecha a janela aberta, depois volta ao Início; só no Início sai do app.
     Para isso, enquanto houver para onde voltar, fica uma entrada extra no histórico do navegador. */
  const backState = useRef({ view, mobileMenu });
  useEffect(() => { backState.current = { view, mobileMenu }; }, [view, mobileMenu]);
  useEffect(() => {
    const openDialog = () => document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]');
    const needsGuard = () => backState.current.view !== "overview" || backState.current.mobileMenu || Boolean(openDialog());
    const ensureGuard = () => { if (needsGuard() && !window.history.state?.msBack) window.history.pushState({ msBack: true }, "", window.location.href); };
    const onBack = () => {
      if (openDialog()) { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); setTimeout(ensureGuard, 50); return; }
      if (backState.current.mobileMenu) { setMobileMenu(false); setTimeout(ensureGuard, 50); return; }
      if (backState.current.view !== "overview") { setView("overview"); setParams({}); window.scrollTo({ top: 0 }); }
    };
    window.addEventListener("popstate", onBack);
    const observer = new MutationObserver(ensureGuard);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state"] });
    return () => { window.removeEventListener("popstate", onBack); observer.disconnect(); };
  }, []);
  useEffect(() => { if ((view !== "overview" || mobileMenu) && !window.history.state?.msBack) window.history.pushState({ msBack: true }, "", window.location.href); }, [view, mobileMenu]);

  async function reloadServices() {
    setCatalogLoading(true); setCatalogError("");
    try { setServices(await loadServiceCatalog()); }
    catch (caught) { setCatalogError(caught instanceof Error ? caught.message : "Não foi possível carregar os serviços."); }
    finally { setCatalogLoading(false); }
  }

  useEffect(() => {
    let active = true;
    loadServiceCatalog().then((items) => { if (active) setServices(items); })
      .catch((caught: unknown) => { if (active) setCatalogError(caught instanceof Error ? caught.message : "Não foi possível carregar os serviços."); })
      .finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, []);

  async function loadData() {
    void reloadServices();
    try {
      setError("");
      const [response, auxiliary] = await Promise.all([apiFetch("/api/data", { cache: "no-store" }), opsGet<{clients:Client[];products:Product[]}>("action=catalog")]);
      const result = await response.json() as DashboardData & { error?: string };
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar os dados.");
      setData(result);
      setOperations(auxiliary);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível carregar os dados.");
    } finally { setLoading(false); }
  }

  useEffect(() => {
    let active = true;
    opsGet<{clients:Client[];products:Product[]}>("action=catalog").then((value) => { if (active) setOperations(value); }).catch((caught:unknown) => { if (active) setError(caught instanceof Error ? caught.message : "Não foi possível carregar clientes e estoque."); }).finally(() => { if (active) setOperationsLoading(false); });
    apiFetch("/api/data", { cache: "no-store" })
      .then(async (response) => ({ ok: response.ok, result: await response.json() as DashboardData & { error?: string } }))
      .then(({ ok, result }) => {
        if (!ok) throw new Error(result.error || "Não foi possível carregar os dados.");
        if (active) setData(result);
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : "Não foi possível carregar os dados.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function openDialog(resource: ResourceName, date?: string) { if (resource === "quotes") void reloadServices(); setPresetDate(date); setDialogResource(resource); setDialogOpen(true); }

  async function deleteRecord(resource: ResourceName, id: number) {
    if (!window.confirm("Excluir este registro? Essa ação não pode ser desfeita.")) return;
    try {
      const response = await apiFetch("/api/data", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ resource, id }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Não foi possível excluir o registro.");
      await loadData();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Não foi possível excluir o registro."); }
  }

  const currentLabel = navItems.find((item) => item.id === view)?.label;

  return <OperationsContext.Provider value={{ ...operations, data, onChanged: async () => bump() }}><GestaoProvider services={services} navigate={navigate} params={params} revision={revision} bump={bump}><div className="min-h-screen bg-[#f5f5f5] text-neutral-900">
    {process.env.NEXT_PUBLIC_AMBIENTE === "homologacao" && <div className="sticky top-0 z-40 bg-amber-400 px-4 py-1 text-center text-xs font-bold tracking-wide text-amber-950 lg:pl-64">HOMOLOGAÇÃO · dados fictícios · nada aqui vai para a versão oficial</div>}
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col overflow-y-auto bg-neutral-950 px-4 py-5 text-white lg:flex">
      <div className="flex items-center gap-3 px-2"><img src={sitePath("/marca/logo.png")} alt="" className="size-11 shrink-0" /><div><p className="text-sm font-bold tracking-wide">MS AUTO DETAILS</p><p className="text-xs text-neutral-500">Central de gestão</p></div></div>
      <Nav view={view} onChange={(next) => navigate(next)} />
      
    </aside>

    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-neutral-200/80 bg-[#f5f5f5]/90 px-4 backdrop-blur lg:ml-64 lg:px-8"><div className="flex items-center gap-3"><Button aria-label="Abrir menu" variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileMenu(true)}><Menu /></Button><div><p className="text-xs text-neutral-500">MS AUTO DETAILS</p><p className="text-sm font-semibold text-neutral-900">{currentLabel}</p></div></div><div className="flex items-center gap-3"><button onClick={() => void loadData()} aria-label="Atualizar dados" title="Atualizar dados" className="grid size-9 place-items-center rounded-full border border-neutral-200 bg-white text-neutral-500 transition hover:text-neutral-900"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></button><div className="hidden items-center gap-2 sm:flex"><img src={sitePath("/marca/logo.png")} alt="" className="size-9" /><div><p className="text-xs font-semibold">Marcelo</p><p className="text-xs text-neutral-500">Administrador</p></div></div><Button variant="ghost" size="icon" aria-label="Sair da gestão" title="Sair" onClick={()=>{void signOut();location.href=sitePath("/login/");}}><LogOut/></Button></div></header>

{mobileMenu && <div className="fixed inset-0 z-50 lg:hidden"><button aria-label="Fechar menu" className="absolute inset-0 bg-neutral-950/50" onClick={() => setMobileMenu(false)} /><div className="relative h-full w-[82%] max-w-xs overflow-y-auto bg-neutral-950 p-5 text-white shadow-2xl"><div className="flex items-center justify-between"><div className="flex items-center gap-3"><img src={sitePath("/marca/logo.png")} alt="" className="size-9 shrink-0" /><p className="text-sm font-bold">MS AUTO DETAILS</p></div><Button aria-label="Fechar" variant="ghost" size="icon" className="text-neutral-400" onClick={() => setMobileMenu(false)}><X /></Button></div><Nav view={view} onChange={(next) => navigate(next)} /><InstallMenuButton /></div></div>}

    <main className="pb-24 lg:ml-64 lg:pb-10"><div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {error && <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><span>{error}</span><Button size="sm" variant="outline" onClick={() => void loadData()}>Tentar novamente</Button></div>}
      {!operationsLoading && operations.products.some((p) => p.stockMilli <= p.minimumMilli) && view === "overview" && <button type="button" onClick={() => setView("products")} className="mb-5 w-full rounded-xl border border-amber-200 bg-amber-50 p-4 text-left text-sm text-amber-900">Estoque para repor: {operations.products.filter((p) => p.stockMilli <= p.minimumMilli).map((p) => p.name).join(" · ")} → Ver estoque</button>}
      {view === "services" ? <ServiceCatalog services={services} loading={catalogLoading} error={catalogError} onReload={reloadServices} /> : view === "clients" ? (operationsLoading ? <p>Carregando clientes...</p> : <ClientsView />) : view === "products" ? (operationsLoading ? <p>Carregando estoque...</p> : <ProductsView />) : view === "profits" ? <ProfitsView /> : view === "pricing" ? <PricingView /> : view === "program" ? <ProgramView /> : view === "overview" ? <OverviewView /> : view === "agenda" ? <AgendaView onLegacyAdd={(date) => openDialog("appointments", date)} /> : view === "workorders" ? <WorkOrdersView /> : view === "inspections" ? <InspectionsView /> : view === "finance" ? <FinanceView onNewExpense={() => openDialog("expenses")} /> : view === "invoices" ? <InvoicesView /> : view === "calculator" ? <CalculatorView /> : view === "balance" ? <BalanceView /> : view === "settings" ? <SettingsView /> : loading && Object.values(data).every((items) => items.length === 0) ? <div className="grid min-h-[60vh] place-items-center"><div className="text-center"><LoaderCircle className="mx-auto size-7 animate-spin text-red-600" /><p className="mt-3 text-sm text-neutral-500">Carregando sua gestão...</p></div></div> : view === "quotes" ? <QuotesView /> : <RecordsView resource={view} data={data} onOpen={(date) => openDialog(view, date)} onChanged={loadData} onDelete={deleteRecord} />}
    </div></main>

    <VoiceAssistantButton />
    <AppLock />
    <MobileNav view={view} onNavigate={(id) => navigate(id)} onMore={() => setMobileMenu(true)} />
    <RecordDialog key={`${dialogResource}-${dialogOpen ? "open" : "closed"}`} resource={dialogResource} open={dialogOpen} onOpenChange={setDialogOpen} onCreated={loadData} services={services} catalogLoading={catalogLoading} catalogError={catalogError} presetDate={presetDate} />
    <InstallApp />
  </div></GestaoProvider></OperationsContext.Provider>;
}

function Nav({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  const groups = [...new Set(navItems.map((item) => item.group))];
  return <nav className="mt-8 space-y-5" aria-label="Navegação principal">{groups.map((group) => <div key={group} className="space-y-0.5">{group && <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[.14em] text-neutral-600">{group}</p>}{navItems.filter((item) => item.group === group).map((item) => { const Icon = item.icon; const active = view === item.id || (item.id === "agenda" && view === "appointments") || (item.id === "finance" && view === "profits"); return <button key={item.id} onClick={() => onChange(item.id)} aria-current={active ? "page" : undefined} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${active ? "bg-primary text-primary-foreground" : "text-neutral-400 hover:bg-white/7 hover:text-white"}`}><Icon className="size-[18px]" />{item.label}</button>; })}</div>)}</nav>;
}
