"use client";
/* eslint-disable @next/next/no-img-element -- fotos exibidas por endereço temporário ou público */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, LoaderCircle, Printer, Share2 } from "lucide-react";
import { canShareFiles, downloadFile, sheetsToPdf } from "@/lib/pdf-share";
import { whatsappLink } from "@/lib/gestao";
import { Brand } from "@/components/brand";
import { PrivateImage } from "@/components/inspections";
import { VehicleDiagram, damageLabel, regionLabel } from "@/components/vehicle-diagram";
import { serviceImageSrc } from "@/lib/service-art";
import { EstimateNotice, MonthSummaryContent, ServiceStatementContent, taxCall, type MonthData, type ServiceStatementData } from "@/components/balance";
import { asSegment, groupBySegment, segmentLabels, brl, catalogCall, dateBR, dateTimeBR, decisionLabel, errorMessage, hhmm, paymentLabels, plateLabel, read, vehicleName, workOrderLabel, type CatalogData, type ClientRow, type InspectionDetail, type QuoteDetail, type Settings, type Vehicle, type WorkOrderDetail } from "@/lib/gestao";
import { quoteLink, sitePath } from "@/lib/site-path";
import { pixCall, useQrCode, type PixSettings } from "@/components/pix";
import { pixPayload } from "@/lib/pix";

export type DocType = "orcamento" | "os" | "vistoria" | "comprovante" | "catalogo" | "extrato" | "balanco";
const titles: Record<DocType, string> = { orcamento: "Orçamento", os: "Ordem de serviço", vistoria: "Relatório de vistoria", comprovante: "Comprovante de conclusão", catalogo: "Catálogo de serviços", extrato: "Extrato do serviço", balanco: "Balanço mensal" };
const pad = (n: number | string) => String(n).padStart(4, "0");

/* ------------------------- estrutura da folha ------------------------- */
function Sheet({ settings, type, number, meta, children, tail }: { settings: Settings; type: DocType; number: string; meta: ReactNode; children: ReactNode; tail?: ReactNode }) {
  const contacts = [settings.phone, settings.email, settings.instagram].filter(Boolean).join("  ·  ");
  return <article className="doc-sheet mx-auto bg-white text-[13px] leading-relaxed text-neutral-900 shadow-xl print:shadow-none">
    <header className="doc-header relative overflow-hidden bg-neutral-950 px-8 pb-6 pt-7 text-white">
      <div className="absolute inset-y-0 right-0 w-40 -skew-x-[18deg] translate-x-16 bg-[#d9000f]" aria-hidden />
      <div className="absolute inset-y-0 right-0 w-2 bg-[#d9000f]" aria-hidden />
      <div className="relative flex items-start justify-between gap-6">
        <div><Brand name={settings.tradeName} size="md" /><p className="mt-2 max-w-sm text-[11px] text-neutral-400">{[settings.legalName, settings.document && `CNPJ/CPF ${settings.document}`].filter(Boolean).join(" · ")}</p></div>
        <div className="relative pr-10 text-right"><p className="text-[11px] font-semibold uppercase tracking-[.25em] text-neutral-400">{titles[type]}</p>{number ? <p className="mt-1 font-mono text-3xl font-bold tracking-tight">Nº {number}</p> : null}<div className="mt-1 text-[11px] text-neutral-300">{meta}</div></div>
      </div>
    </header>
    <div className="h-1 bg-gradient-to-r from-[#d9000f] via-[#d9000f] to-neutral-950" />
    <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-7 print:px-8 print:py-7">{children}</div>
    {/* A última linha vai junto com o rodapé, para o rodapé nunca ficar sozinho numa página. */}
    <div className="doc-avoid mt-auto">{tail && <div className="px-4 pb-6 sm:px-8 print:px-8">{tail}</div>}
    <footer className="doc-footer border-t-2 border-neutral-950 px-8 py-4 text-[11px] text-neutral-500"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold text-neutral-800">{settings.tradeName}</span><span>{contacts}</span></div>{settings.address && <p className="mt-0.5">{settings.address}</p>}</footer></div>
  </article>;
}
function H({ children }: { children: ReactNode }) { return <h2 className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.2em] text-neutral-500"><span className="h-3 w-1 bg-[#d9000f]" />{children}</h2>; }
function Box({ label, children }: { label: string; children: ReactNode }) { return <div className="rounded-lg border border-neutral-200 p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">{label}</p><div className="mt-0.5">{children}</div></div>; }
function Parties({ client, vehicle, name, phone }: { client: ClientRow | null; vehicle: Vehicle | null; name: string; phone: string }) {
  return <div className="grid grid-cols-2 gap-3">
    <Box label="Cliente"><p className="text-base font-semibold">{client?.name || name}</p><p className="text-neutral-600">{[client?.phone || phone, client?.email].filter(Boolean).join(" · ") || "—"}</p>{client?.document && <p className="text-neutral-600">CPF/CNPJ {client.document}</p>}</Box>
    <Box label="Veículo">{vehicle ? <><p className="text-base font-semibold">{vehicleName(vehicle)}</p><p className="text-neutral-600">{[vehicle.plate && `Placa ${plateLabel(vehicle.plate)}`, vehicle.color].filter(Boolean).join(" · ") || "—"}</p></> : <p className="text-neutral-500">Serviço sem veículo vinculado</p>}</Box>
  </div>;
}
function Signatures({ left, right }: { left: string; right: string }) {
  return <div className="doc-avoid grid grid-cols-2 gap-10 pt-10">{[left, right].map((l) => <div key={l} className="text-center"><div className="border-t border-neutral-400 pt-1.5 text-[11px] text-neutral-500">{l}</div></div>)}</div>;
}
type Item = { description: string; details?: string; quantity: number; unitPriceCents: number };
function ItemsTable({ items }: { items: Item[] }) {
  return <table className="w-full border-collapse"><thead><tr className="border-b-2 border-neutral-950 text-left text-[10px] uppercase tracking-wider text-neutral-500"><th className="py-2 pr-3 font-semibold">Serviço</th><th className="w-14 py-2 text-center font-semibold">Qtd.</th><th className="w-28 py-2 text-right font-semibold">Unitário</th><th className="w-28 py-2 text-right font-semibold">Total</th></tr></thead>
    {items.map((item, i) => <tbody key={i} className="doc-avoid border-b border-neutral-200">
      <tr className="align-top"><td className="py-2.5 pr-3"><p className="font-semibold">{item.description}</p>{item.details && <p className="mt-0.5 hidden text-[12px] text-neutral-500 sm:block print:block">{item.details}</p>}</td><td className="py-2.5 text-center tabular-nums">{item.quantity}</td><td className="py-2.5 text-right tabular-nums">{brl(item.unitPriceCents)}</td><td className="py-2.5 text-right font-semibold tabular-nums">{brl(item.quantity * item.unitPriceCents)}</td></tr>
      {/* No celular a descrição ocupa a largura toda, em vez de ficar espremida na primeira coluna. */}
      {item.details && <tr className="sm:hidden print:hidden"><td colSpan={4} className="pb-2.5 text-[12px] text-neutral-500">{item.details}</td></tr>}
    </tbody>)}</table>;
}

/* ------------------------------ orçamento ------------------------------ */
/** Pix do orçamento no PDF: QR Code e "copia e cola" com o valor total. Só aparece com o Pix configurado e ativado para o cliente. */
function QuotePix({ quoteId, amountCents }: { quoteId: number; amountCents: number }) {
  const [pix, setPix] = useState<PixSettings | null>(null);
  useEffect(() => { pixCall<PixSettings>("get").then(setPix, () => setPix(null)); }, []);
  let code = "";
  if (pix?.showOnLink && pix.pixKey && pix.receiverName && pix.city && amountCents > 0) {
    try { code = pixPayload({ key: pix.pixKey, name: pix.receiverName, city: pix.city, amountCents, txid: `ORC${quoteId}` }); } catch { code = ""; }
  }
  const qr = useQrCode(code);
  if (!code) return null;
  return <section className="doc-avoid flex items-center gap-5 rounded-xl border border-neutral-300 p-4">
    {qr ? <img src={qr} alt="QR Code do Pix" className="size-36 shrink-0" /> : <div className="size-36 shrink-0" />}
    <div className="min-w-0 space-y-1.5"><p className="text-[11px] font-semibold uppercase tracking-[.2em] text-neutral-500">Pagar com Pix</p>
      <p className="text-2xl font-black tabular-nums">{brl(amountCents)}</p>
      <p className="text-[12px] text-neutral-600">Recebedor: {pix!.receiverName}. Abra o app do banco, escolha Pix → Ler QR Code, ou use o código abaixo.</p>
      <p className="break-all font-mono text-[9px] leading-snug text-neutral-500">{code}</p></div>
  </section>;
}

function QuoteDoc({ d }: { d: QuoteDetail }) {
  const q = d.quote, c = q.calculation, terms = q.terms || d.settings.quoteTerms;
  const items: Item[] = c?.items ?? [{ description: q.service, quantity: 1, unitPriceCents: q.amountCents }];
  const link = typeof window !== "undefined" ? quoteLink(q.publicToken, window.location.origin) : "";
  return <Sheet settings={d.settings} type="orcamento" number={pad(q.id)} meta={<><p>Emitido em {dateBR(q.date)}</p>{q.validUntil && <p className="font-semibold text-white">Válido até {dateBR(q.validUntil)}</p>}</>}>
    <Parties client={d.client} vehicle={d.vehicle} name={q.client} phone={q.phone} />
    <section><H>Serviços propostos{c?.vehicleSize ? ` · valores para ${sizeName(c.vehicleSize)}` : ""}</H><ItemsTable items={items} /></section>
    <section className="doc-avoid flex justify-end"><dl className="w-72 space-y-1.5">
      {c && <><div className="flex justify-between"><dt className="text-neutral-500">Subtotal dos serviços</dt><dd className="tabular-nums">{brl(c.subtotalCents)}</dd></div>
        {c.travelCents > 0 && <div className="flex justify-between"><dt className="text-neutral-500">Deslocamento</dt><dd className="tabular-nums">{brl(c.travelCents)}</dd></div>}
        {c.extraCents > 0 && <div className="flex justify-between"><dt className="text-neutral-500">Adicionais</dt><dd className="tabular-nums">{brl(c.extraCents)}</dd></div>}
        {c.discountCents > 0 && <div className="flex justify-between text-emerald-700"><dt>Desconto{c.discount.type === "percent" ? ` (${(c.discount.value / 100).toLocaleString("pt-BR")}%)` : ""}</dt><dd className="tabular-nums">− {brl(c.discountCents)}</dd></div>}</>}
      <div className="mt-2 flex items-center justify-between rounded-lg bg-neutral-950 px-4 py-3 text-white"><dt className="text-[11px] font-semibold uppercase tracking-wider">Total</dt><dd className="text-2xl font-bold tabular-nums">{brl(q.amountCents)}</dd></div>
    </dl></section>
    {q.status !== "recusado" && !(q.status === "pendente" && q.validUntil && q.validUntil < new Date().toISOString().slice(0, 10)) && <QuotePix quoteId={q.id} amountCents={q.amountCents} />}
    {terms && <section className="doc-avoid"><H>Condições</H><p className="whitespace-pre-wrap text-neutral-700">{terms}</p></section>}
    <section className="doc-avoid rounded-lg border-2 border-dashed border-neutral-300 p-4">
      {q.status === "pendente" ? <><p className="font-semibold">Para aprovar ou recusar</p><p className="text-neutral-600">Responda pelo link enviado pela {d.settings.tradeName} ou diretamente com nossa equipe.</p>{link && <p className="mt-1 break-all font-mono text-[11px] text-neutral-500">{link}</p>}</>
        : <><p className="font-semibold">{q.status === "aprovado" ? "Orçamento aprovado" : "Orçamento recusado"}</p><p className="text-neutral-600">{decisionLabel(q.decisionSource, q.decidedAt)}.</p></>}
    </section>
  </Sheet>;
}

/* --------------------------- ordem de serviço --------------------------- */
function InspectionSummary({ inspection }: { inspection: NonNullable<WorkOrderDetail["inspection"]> | (InspectionDetail["inspection"] & { marks: InspectionDetail["marks"] }) }) {
  const counts = inspection.marks.reduce<Record<string, number>>((a, m) => ({ ...a, [m.region]: (a[m.region] || 0) + 1 }), {});
  return <div className="doc-avoid grid grid-cols-[180px_1fr] gap-5">
    <VehicleDiagram counts={counts} compact />
    <div>{inspection.marks.length ? <table className="w-full"><tbody>{inspection.marks.map((m, i) => <tr key={m.id} className="border-b border-neutral-200 align-top"><td className="w-6 py-1.5 font-mono text-[11px] text-neutral-400">{i + 1}</td><td className="py-1.5 pr-2 font-semibold">{regionLabel(m.region)}</td><td className="py-1.5 pr-2">{damageLabel(m.kind)}</td><td className="py-1.5 text-neutral-600">{m.notes}</td></tr>)}</tbody></table> : <p className="text-neutral-500">Nenhuma avaria registrada na vistoria.</p>}
      <p className="mt-3 text-[12px] text-neutral-600">{[inspection.odometerKm != null && `Quilometragem: ${inspection.odometerKm.toLocaleString("pt-BR")} km`, inspection.fuelLevel && `Combustível: ${inspection.fuelLevel}`].filter(Boolean).join(" · ")}</p>
      {inspection.generalNotes && <p className="mt-1 text-[12px]"><strong>Observações:</strong> {inspection.generalNotes}</p>}
      {inspection.belongings && <p className="mt-1 text-[12px]"><strong>Pertences no veículo:</strong> {inspection.belongings}</p>}
    </div>
  </div>;
}

function WorkOrderDoc({ d, receipt }: { d: WorkOrderDetail; receipt: boolean }) {
  const w = d.workOrder, a = d.appointment;
  const items: Item[] = d.quote?.calculation?.items ?? [{ description: a.service, quantity: 1, unitPriceCents: a.amountCents }];
  const notes = d.events.filter((e) => ["observacao", "ocorrencia", "reclamacao", "garantia"].includes(e.action)).reverse();
  const steps: [string, string | null][] = [["Agendado", `${dateBR(a.date)} ${hhmm(a.time)}`], ["Recebido", w.receivedAt], ["Início", w.startedAt], ["Conclusão", w.finishedAt], ["Entrega", w.deliveredAt]];
  if (receipt) return <Sheet settings={d.settings} type="comprovante" number={pad(w.number)} meta={<p>Referente à OS nº {pad(w.number)}</p>}>
    <Parties client={d.client} vehicle={d.vehicle} name={a.client} phone={a.phone} />
    <section><H>Serviços realizados</H><ItemsTable items={items} /><p className="mt-3 text-right text-base">Valor total: <strong className="tabular-nums">{brl(a.amountCents)}</strong></p></section>
    <div className="grid grid-cols-3 gap-3"><Box label="Concluído em"><p className="font-semibold">{w.finishedAt ? dateTimeBR(w.finishedAt) : dateBR(a.completedDate)}</p></Box><Box label="Entregue em"><p className="font-semibold">{w.deliveredAt ? dateTimeBR(w.deliveredAt) : "—"}</p></Box><Box label="Pagamento"><p className="font-semibold">{d.income?.status === "recebido" ? `Recebido · ${paymentLabels[d.income.paymentMethod] ?? d.income.paymentMethod}` : d.income?.status === "pendente" ? "Em aberto" : "—"}</p></Box></div>
    {d.settings.warrantyTerms && <section className="doc-avoid"><H>Garantia</H><p className="whitespace-pre-wrap text-neutral-700">{d.settings.warrantyTerms}</p></section>}
    <p className="text-neutral-600">Declaro que recebi o veículo com os serviços acima concluídos.</p>
    <Signatures left="Cliente" right={d.settings.tradeName} />
  </Sheet>;
  return <Sheet settings={d.settings} type="os" number={pad(w.number)} meta={<><p>{workOrderLabel(w.status)}</p>{a.quoteId && <p>Orçamento nº {pad(a.quoteId)}</p>}</>}>
    <Parties client={d.client} vehicle={d.vehicle} name={a.client} phone={a.phone} />
    <div className="grid grid-cols-5 gap-2">{steps.map(([label, value]) => <Box key={label} label={label}><p className="font-semibold">{value ? (value.includes("T") ? dateTimeBR(value) : value) : "—"}</p></Box>)}</div>
    <div className="grid grid-cols-2 gap-3"><Box label="Responsável"><p className="font-semibold">{w.responsible || "—"}</p></Box><Box label="Local">{a.location || "—"}</Box></div>
    <section><H>Serviços contratados{d.quote?.calculation?.vehicleSize ? ` · ${sizeName(d.quote.calculation.vehicleSize)}` : ""}</H><ItemsTable items={items} /><p className="mt-2 text-right">Total: <strong className="tabular-nums">{brl(a.amountCents)}</strong>{d.income && <span className="text-neutral-500"> · {d.income.status === "recebido" ? "pago" : d.income.status === "pendente" ? "a receber" : "cancelado"}</span>}</p></section>
    <section className="doc-avoid"><H>Checklist de execução</H><ul className="grid grid-cols-2 gap-x-6 gap-y-1">{w.checklist.map((c, i) => <li key={i} className="flex items-start gap-2"><span className={`mt-0.5 inline-grid size-3.5 shrink-0 place-items-center border border-neutral-500 text-[10px] leading-none ${c.done ? "bg-neutral-950 text-white" : ""}`}>{c.done ? "✓" : ""}</span>{c.label}</li>)}</ul></section>
    {d.inspection && <section><H>Vistoria de entrada · {dateTimeBR(d.inspection.inspectedAt)}</H><InspectionSummary inspection={d.inspection} /></section>}
    {(w.conditionNotes || notes.length > 0) && <section className="doc-avoid"><H>Observações e ocorrências</H>{w.conditionNotes && <p className="whitespace-pre-wrap">{w.conditionNotes}</p>}<ul className="mt-1 space-y-1">{notes.map((e) => <li key={e.id}><span className="text-neutral-500">{dateTimeBR(e.at)}</span> — {String((e.details as { texto?: string }).texto ?? "")}</li>)}</ul></section>}
    <Signatures left="Cliente — entrega do veículo" right="Responsável — MS" />
  </Sheet>;
}

/* ------------------------------- vistoria ------------------------------- */
function InspectionDoc({ d }: { d: InspectionDetail }) {
  return <Sheet settings={d.settings} type="vistoria" number={pad(d.inspection.id)} meta={<p>{dateTimeBR(d.inspection.inspectedAt)}</p>}>
    <Parties client={d.client} vehicle={d.vehicle} name={d.client.name} phone={d.client.phone} />
    <section><H>Estado do veículo na entrada</H><InspectionSummary inspection={{ ...d.inspection, marks: d.marks }} /></section>
    {d.photos.length > 0 && <section><H>Registro fotográfico · {d.photos.length} foto(s)</H><div className="grid grid-cols-3 gap-3">{d.photos.map((p, i) => <figure key={p.id} className="doc-avoid"><PrivateImage id={p.id} alt={regionLabel(p.region || "geral")} className="aspect-[4/3] w-full rounded border border-neutral-200" /><figcaption className="mt-1 text-[11px] text-neutral-600"><span className="font-mono text-neutral-400">{i + 1}.</span> {regionLabel(p.region || "geral")}{p.caption ? ` — ${p.caption}` : ""}</figcaption></figure>)}</div></section>}
    <p className="text-[12px] text-neutral-600">As condições acima foram registradas antes do início do serviço e conferidas com o cliente.</p>
    <Signatures left="Cliente" right="Vistoriador — MS" />
  </Sheet>;
}

const sizeName = (size: string) => size === "suv" ? "SUV" : size === "caminhonete" ? "caminhonete" : "hatch / sedã";

/** Preços de SUV e caminhonete, quando diferentes do normal. */
function SizePrices({ s, className = "", stacked = false }: { s: { priceCents: number | null; priceSuvCents?: number | null; pricePickupCents?: number | null }; className?: string; stacked?: boolean }) {
  if (s.priceSuvCents == null || s.pricePickupCents == null || (s.priceSuvCents === s.priceCents && s.pricePickupCents === s.priceCents)) return null;
  return <p className={`text-[11px] font-normal text-neutral-500 tabular-nums ${className}`}>SUV {brl(s.priceSuvCents)}{stacked ? <br /> : " · "}Caminhonete {brl(s.pricePickupCents)}</p>;
}

function CatalogPackages({ packages, showPrices }: { packages: NonNullable<CatalogData["packages"]>; showPrices: boolean }) {
  if (!packages.length) return null;
  return <section><H>Pacotes</H><div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">{packages.map((p) => <div key={p.id} className="doc-avoid rounded-xl border-2 border-neutral-900 p-3">
    <p className="font-bold">{p.name}</p>
    <p className="mt-0.5 text-[12px] text-neutral-700">Inclui: {p.items.map((i) => i.quantity > 1 ? `${i.quantity}× ${i.name}` : i.name).join(" + ")}</p>
    {p.description && <p className="mt-0.5 text-[12px] text-neutral-500">{p.description}</p>}
    {showPrices && p.priceCents != null && <div className="mt-2 flex flex-wrap items-end justify-between gap-x-3">
      <p className="text-lg font-black tabular-nums">{brl(p.priceCents)}</p>
      {p.separateCents != null && p.separateCents > p.priceCents && <p className="text-[11px] text-neutral-500">separado <s className="tabular-nums">{brl(p.separateCents)}</s> · economia de <strong className="text-neutral-900">{brl(p.separateCents - p.priceCents)}</strong></p>}
    </div>}
    {showPrices && p.automotive && <SizePrices s={p} />}
  </div>)}</div></section>;
}

/* ------------------------------- catálogo ------------------------------- */
function CatalogDoc({ d, settings }: { d: CatalogData; settings: Settings }) {
  const area = asSegment(d.segment), photos = true;
  return <Sheet settings={settings} type="catalogo" number="" tail={<p className="text-[12px] text-neutral-600">{d.showPrices ? "Valores por unidade de serviço." : "Solicite um orçamento para receber os valores."}</p>} meta={<>{area && <p className="font-semibold">{segmentLabels[area]}</p>}<p>Atualizado em {dateBR(new Date().toISOString().slice(0, 10))}</p></>}>
    {d.categories.length === 0 && <p className="text-neutral-500">Nenhum serviço disponível com preço definido.</p>}
    <CatalogPackages packages={d.packages ?? []} showPrices={d.showPrices} />
    {groupBySegment(d.categories).map((g) => <div key={g.segment}>{!area && <h2 className="doc-avoid mb-1 mt-6 border-b-2 border-neutral-900 pb-1 text-[15px] font-black uppercase tracking-wide first:mt-0">{segmentLabels[g.segment]}</h2>}
    {g.categories.map((c) => <section key={c.name}><H>{c.name}</H><table className="w-full border-collapse"><tbody>{c.services.map((s) => <tr key={s.name} className="doc-avoid border-b border-neutral-200 align-top">{photos && <td className="w-20 py-2.5 pr-3 sm:w-28 print:w-28"><img src={serviceImageSrc(s, c.name, g.segment)} alt="" className="h-14 w-16 rounded-lg object-cover sm:h-[4.5rem] sm:w-24 print:h-[4.5rem] print:w-24" /></td>}<td className="py-2.5 sm:pr-4 print:pr-4"><p className="font-semibold">{s.name}</p>{d.showPrices && s.priceCents != null && <div className="sm:hidden print:hidden"><p className="font-bold tabular-nums">{brl(s.priceCents)}</p><SizePrices s={s} /></div>}{s.description && <p className="mt-0.5 text-[12px] text-neutral-600">{s.description}</p>}</td>{d.showPrices && <td className="hidden w-36 py-2.5 text-right text-base font-bold tabular-nums sm:table-cell print:table-cell">{s.priceCents != null ? brl(s.priceCents) : ""}<SizePrices s={s} stacked className="mt-0.5 leading-4" /></td>}</tr>)}</tbody></table></section>)}</div>)}
  </Sheet>;
}

/* -------------------- documentos internos (não vão ao cliente) -------------------- */
function InternalDoc({ type, data, settings, month }: { type: "extrato" | "balanco"; data: ServiceStatementData & MonthData; settings: Settings; month: string }) {
  const [y, m] = month.split("-").map(Number);
  const raw = type === "balanco" && y ? new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }) : "";
  const monthName = raw.charAt(0).toUpperCase() + raw.slice(1);
  return <Sheet settings={settings} type={type} number={type === "extrato" ? pad(data.workOrder?.number ?? data.appointment.id) : ""} meta={<><p className="font-semibold">{monthName}</p><p>Uso interno · não é nota fiscal</p><p>Gerado em {dateBR(new Date().toISOString().slice(0, 10))}</p></>}>
    {type === "extrato" ? <ServiceStatementContent d={data} /> : <MonthSummaryContent d={data} />}
    <EstimateNotice />
  </Sheet>;
}

/* ------------------- enviar o PDF com a mensagem ------------------- */
/** Prepara o PDF assim que o documento aparece e manda pelo Compartilhar do celular, já com a mensagem. */
function SharePdf({ ready, type }: { ready: boolean; type?: DocType }) {
  const [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const [info, setInfo] = useState({ message: "", phone: "" });
  const { message, phone } = info;
  const started = useRef(false);
  const [share] = useState(() => canShareFiles());
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    const t = setTimeout(() => { // espera logo, fotos e QR Code aparecerem
      const params = new URLSearchParams(window.location.search);
      setInfo({ message: params.get("msg") ?? "", phone: params.get("fone") ?? "" });
      const fileName = `${type ? titles[type] : "Documento"} MS AUTO DETAILS.pdf`;
      const sheets = Array.from(document.querySelectorAll<HTMLElement>(".doc-sheet"));
      sheetsToPdf(sheets, fileName).then(setFile).catch(() => setFailed(true));
    }, 1200);
    return () => clearTimeout(t);
  }, [ready, type]);
  async function send() {
    if (!file) return;
    setBusy(true);
    try {
      if (share) await navigator.share({ files: [file], text: message || undefined, title: file.name.replace(/\.pdf$/, "") });
      else { downloadFile(file); if (message) window.open(whatsappLink(message, phone), "_blank", "noopener"); }
    } catch (e) { if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(true); }
    finally { setBusy(false); }
  }
  if (failed) return null; // sem PDF automático: continua o "Salvar PDF / Imprimir"
  return <button type="button" onClick={() => void send()} disabled={!file || busy} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-60">
    {!file || busy ? <LoaderCircle className="size-4 animate-spin" /> : <Share2 className="size-4" />}
    {!file ? "Preparando PDF…" : share ? message ? "Enviar PDF + mensagem" : "Enviar PDF" : message ? "Baixar PDF e abrir WhatsApp" : "Baixar PDF"}
  </button>;
}

/* --------------------------------- página --------------------------------- */
export function DocumentPage() {
  const [state, setState] = useState<{ type: DocType; data: unknown } | null>(null), [error, setError] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search), type = params.get("tipo") as DocType, id = Number(params.get("id"));
    if (type === "catalogo") {
      Promise.all([catalogCall<CatalogData>("catalog", { prices: params.get("precos") !== "0", ...(asSegment(params.get("area")) ? { segment: params.get("area") } : {}) }), read<Settings>("settings")]).then(([data, settings]) => { setState({ type, data: { data, settings } }); document.title = `Catálogo de serviços${asSegment(params.get("area")) ? ` — ${segmentLabels[asSegment(params.get("area"))!]}` : ""} — ${settings.tradeName}`; }).catch((e) => setError(errorMessage(e)));
      return;
    }
    if (type === "extrato" || type === "balanco") {
      const month = params.get("mes") ?? "";
      const load = type === "extrato" ? taxCall<ServiceStatementData>("service", { id }) : taxCall<MonthData>("month", { month });
      Promise.all([load, read<Settings>("settings")]).then(([data, settings]) => { setState({ type, data: { data, settings, month } }); document.title = `${titles[type]} ${type === "extrato" ? pad(id) : month} — ${settings.tradeName}`; }).catch((e) => setError(errorMessage(e)));
      return;
    }
    if (!titles[type] || !Number.isInteger(id) || id <= 0) { setTimeout(() => setError("Documento inválido."), 0); return; }
    const action = type === "orcamento" ? "quote" : type === "vistoria" ? "inspection" : "work_order";
    read(action, { id }).then((data) => { if (!data) throw new Error("Este atendimento ainda não tem ordem de serviço."); setState({ type, data }); document.title = `${titles[type]} ${pad(id)} — MS AUTO DETAILS`; }).catch((e) => setError(errorMessage(e)));
  }, []);
  return <main className="min-h-screen bg-neutral-200 py-6 print:bg-white print:py-0">
    <div className="doc-toolbar mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2 px-3 print:hidden">
      <a href={sitePath("/")} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-sm font-medium shadow-sm"><ArrowLeft className="size-4" />Voltar à gestão</a>
      <div className="flex flex-wrap items-center gap-2"><SharePdf ready={Boolean(state)} type={state?.type} /><button type="button" onClick={() => window.print()} disabled={!state} className="inline-flex items-center gap-1.5 rounded-lg bg-[#d9000f] px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-50"><Printer className="size-4" />Salvar PDF / Imprimir</button></div>
    </div>
    {error ? <p role="alert" className="mx-auto max-w-lg rounded-xl bg-white p-6 text-center text-red-700">{error}</p> : !state ? <p role="status" className="text-center text-neutral-600">Preparando documento…</p> :
      state.type === "extrato" || state.type === "balanco" ? <InternalDoc type={state.type} {...(state.data as { data: ServiceStatementData & MonthData; settings: Settings; month: string })} /> : state.type === "catalogo" ? <CatalogDoc d={(state.data as { data: CatalogData }).data} settings={(state.data as { settings: Settings }).settings} /> : state.type === "orcamento" ? <QuoteDoc d={state.data as QuoteDetail} /> : state.type === "vistoria" ? <InspectionDoc d={state.data as InspectionDetail} /> : <WorkOrderDoc d={state.data as WorkOrderDetail} receipt={state.type === "comprovante"} />}
  </main>;
}
