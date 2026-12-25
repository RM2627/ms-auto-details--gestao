"use client";
import { camelize, request, rpc } from "./api-client";
import type { QuoteCalculation } from "./quote-calculator";

/* ------------------------------------------------------------------ */
/* Tipos da nova gestão (espelham ms_read / ms_ops em supabase/schema) */
/* ------------------------------------------------------------------ */
export type Vehicle = { id: number; clientId: number; brand: string; model: string; version: string; year: number | null; plate: string; color: string; notes: string; active: boolean };
export type ClientRow = { id: number; name: string; phone: string; address: string; notes: string; email: string; document: string; createdAt: string; vehicles: Vehicle[]; completedCount: number; lastServiceDate: string | null; receivedCents: number };
export type Settings = { tradeName: string; legalName: string; document: string; phone: string; email: string; address: string; instagram: string; quoteTerms: string; defaultValidityDays: number | null; warrantyTerms: string; openingTime: string | null; closingTime: string | null; catalogPublic?: boolean; catalogShowPrices?: boolean };
export type QuoteStatus = "pendente" | "aprovado" | "recusado";
export type DecisionSource = "cliente_link" | "interno" | null;
export type WorkOrderStatus = "aguardando" | "recebido" | "em_execucao" | "aguardando_finalizacao" | "concluido" | "entregue" | "cancelado";
export type EventRow = { id: number; at: string; actor: string | null; entity: string; entityId: string; action: string; details: Record<string, unknown> };
export type AppointmentRow = { id: number; quoteId: number | null; clientId: number | null; vehicleId: number | null; date: string; time: string; durationMinutes: number; client: string; phone: string; location: string; service: string; amountCents: number; status: "agendado" | "concluido" | "cancelado"; notes: string; completedDate: string | null; confirmedAt: string | null; incomeId?: number | null; incomeStatus?: string | null; quoteStatus?: QuoteStatus | null; quoteDecisionSource?: DecisionSource; vehicleLabel?: string | null; vehiclePlate?: string | null; workOrderNumber?: number | null; workOrderStatus?: WorkOrderStatus | null };
export type QuoteFull = { id: number; clientId: number | null; vehicleId: number | null; date: string; validUntil: string | null; calculation: QuoteCalculation | null; client: string; phone: string; service: string; amountCents: number; status: QuoteStatus; notes: string; terms: string; publicToken: string; publicRespondedAt: string | null; decisionSource: DecisionSource; decidedAt: string | null; decisionNote: string; createdAt: string; appointment: AppointmentRow | null; income: { id: number; status: string; amountCents: number; paymentMethod: string; date: string } | null; workOrderNumber: number | null };
export type QuoteDetail = { quote: QuoteFull; client: ClientRow | null; vehicle: Vehicle | null; settings: Settings; events: EventRow[] };
export type InspectionMark = { id: string; inspectionId: number; region: string; kind: string; notes: string; createdAt: string };
export type PhotoRef = { id: string; region?: string; caption?: string; stage?: string; createdAt?: string };
export type Inspection = { id: number; clientId: number; vehicleId: number; appointmentId: number | null; inspectedAt: string; odometerKm: number | null; fuelLevel: string; generalNotes: string; belongings: string };
export type InspectionDetail = { inspection: Inspection; client: ClientRow; vehicle: Vehicle; appointment: AppointmentRow | null; marks: InspectionMark[]; photos: PhotoRef[]; settings: Settings };
export type InspectionRow = { id: number; inspectedAt: string; client: string; clientId: number; vehicleId: number; vehicleLabel: string; vehiclePlate: string; appointmentId: number | null; marks: number; photos: number };
export type WorkOrderRow = { number: number; appointmentId: number; status: WorkOrderStatus; responsible: string; date: string; time: string; client: string; clientId: number | null; service: string; amountCents: number; vehicleLabel: string | null; vehiclePlate: string | null; quoteId: number | null; inspectionId: number | null; appointmentStatus: string };
export type WorkOrderDetail = {
  workOrder: { publicToken?: string; appointmentId: number; number: number; status: WorkOrderStatus; responsible: string; itemDescription: string; conditionNotes: string; checklist: { label: string; done: boolean }[]; inspectionId: number | null; receivedAt: string | null; startedAt: string | null; finishedAt: string | null; deliveredAt: string | null; createdAt: string };
  appointment: AppointmentRow; quote: QuoteFull | null; client: ClientRow | null; vehicle: Vehicle | null;
  income: { id: number; status: string; amountCents: number; paymentMethod: string; date: string } | null;
  inspection: (Inspection & { marks: InspectionMark[]; photos: PhotoRef[] }) | null;
  photos: PhotoRef[]; events: EventRow[]; settings: Settings;
};
export type Overview = {
  today: { id: number; time: string; durationMinutes: number; client: string; service: string; status: string; location: string; confirmedAt: string | null; vehicleLabel: string | null; workOrderStatus: WorkOrderStatus | null; workOrderNumber: number | null }[];
  upcoming: { id: number; date: string; time: string; client: string; service: string; location: string; confirmedAt: string | null; vehicleLabel: string | null }[];
  pendingQuotes: { id: number; client: string; amountCents: number; date: string; validUntil: string | null }[];
  approvedUnscheduled: { id: number; client: string; amountCents: number; decidedAt: string | null; decisionSource: DecisionSource }[];
  workOrders: Partial<Record<WorkOrderStatus, number>>;
  receivableCents: number; receivableCount: number; payableCents: number; payableCount: number;
  monthReceivedCents: number; monthReceivedCount: number; monthExpensesCents: number; monthCompletedCount: number;
  topServices: { name: string; quantity: number; totalCents: number }[];
  lowStock: { id: number; name: string; unit: string; stockMilli: number; minimumMilli: number }[];
};
export type Report = {
  receivedCents: number; receivedCount: number; expensesCents: number; completedCount: number; quotesTotal: number; quotesApproved: number; quotesRefused: number;
  byMonth: { month: string; receivedCents: number; expensesCents: number }[]; byMethod: { method: string; totalCents: number; count: number }[];
  byCategory: { category: string; totalCents: number }[]; topServices: { name: string; quantity: number; totalCents: number }[];
  newClients: number; returningClients: number; payables: { id: number; date: string; description: string; category: string; amountCents: number; supplier: string }[];
};

/* ------------------------------ acesso ------------------------------ */
export async function read<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_read", { p_action: action, p_data: data })) as T;
}
export async function ops<T = Record<string, unknown>>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_ops", { p_action: action, p_data: data })) as T;
}

/* --------------------------- formatação --------------------------- */
export const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format((cents || 0) / 100);
export const hhmm = (time?: string | null) => (time || "").slice(0, 5);
export function localToday() { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); }
export function addDays(date: string, days: number) { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
export function dateBR(value?: string | null, opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "2-digit", year: "numeric" }) {
  if (!value) return "—";
  const date = value.length <= 10 ? new Date(`${value}T12:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("pt-BR", opts);
}
export function dateTimeBR(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : `${date.toLocaleDateString("pt-BR")} às ${date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}
export function vehicleName(v?: Partial<Vehicle> | null) {
  if (!v) return "";
  return [v.brand, v.model, v.version, v.year ? String(v.year) : ""].filter(Boolean).join(" ");
}
export function plateLabel(plate?: string | null) {
  if (!plate) return "";
  return plate.length === 7 ? `${plate.slice(0, 3)}-${plate.slice(3)}` : plate;
}
export function errorMessage(error: unknown) { return error instanceof Error ? error.message : "Não foi possível concluir. Tente novamente."; }
export function onlyDigits(value: string) { return value.replace(/\D/g, ""); }
/** Link do WhatsApp com o número do cliente quando ele existir; caso contrário, o próprio WhatsApp pede o contato. */
export function whatsappLink(message: string, phone?: string | null) {
  const digits = onlyDigits(phone || "");
  const number = digits.length >= 10 && digits.length <= 11 ? `55${digits}` : digits.length >= 12 ? digits : "";
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

export const quoteStatusLabel: Record<QuoteStatus, string> = { pendente: "Aguardando aprovação", aprovado: "Aprovado", recusado: "Recusado" };
export function decisionLabel(source: DecisionSource, at?: string | null) {
  if (!source) return "";
  const when = at ? ` em ${dateTimeBR(at)}` : "";
  return source === "cliente_link" ? `Decisão do cliente pelo link${when}` : `Registrado no painel pela MS${when}`;
}
export const workOrderSteps: { id: WorkOrderStatus; label: string; short: string }[] = [
  { id: "aguardando", label: "Aguardando atendimento", short: "Aguardando" },
  { id: "recebido", label: "Veículo recebido", short: "Recebido" },
  { id: "em_execucao", label: "Em execução", short: "Execução" },
  { id: "concluido", label: "Pronto", short: "Pronto" },
  { id: "entregue", label: "Entregue", short: "Entregue" },
];
export const workOrderLabel = (status?: string | null) => status === "cancelado" ? "Cancelado" : status === "aguardando_finalizacao" ? "Em execução" : workOrderSteps.find((s) => s.id === status)?.label ?? "—";
/** Posição da OS nas etapas. "Aguardando finalização" saiu do caminho: OS antigas nela contam como "Em execução". */
export const workOrderStepIndex = (status?: string | null) => workOrderSteps.findIndex((s) => s.id === (status === "aguardando_finalizacao" ? "em_execucao" : status));
export const paymentLabels: Record<string, string> = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão", transferencia: "Transferência", "a definir": "A definir" };

/* ------------------------------ fotos ------------------------------ */
/** Reduz a foto no próprio celular antes do envio (até 1600 px, JPEG): menos dados móveis e armazenamento. */
export async function compressImage(file: File, maxSide = 1600, quality = 0.82): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Envie uma imagem.");
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size < file.size) return blob;
  } catch { /* navegador sem suporte: envia o original, se couber no limite */ }
  return file;
}

export async function uploadInspectionPhoto(inspectionId: number, file: File, region: string, caption: string) {
  const blob = await compressImage(file);
  if (blob.size > 5 * 1024 * 1024) throw new Error("A foto ficou maior que 5 MB. Tente outra foto.");
  const contentType = blob.type === "image/png" || blob.type === "image/webp" ? blob.type : "image/jpeg";
  const id = crypto.randomUUID(), objectKey = `v${inspectionId}/${id}`;
  await request(`storage/v1/object/job-photos/${objectKey}`, { method: "POST", headers: { "Content-Type": contentType, "x-upsert": "false" }, body: blob });
  try { await ops("inspection_photo_add", { data: { id, inspectionId, region, caption, objectKey, contentType, size: blob.size } }); }
  catch (error) { await request(`storage/v1/object/job-photos/${objectKey}`, { method: "DELETE" }).catch(() => {}); throw error; }
  return id;
}

const photoCache = new Map<string, Promise<string>>();
/** Fotos ficam em bucket privado: baixa com a sessão do administrador e cria um endereço temporário. */
export function privatePhotoUrl(id: string) {
  if (!photoCache.has(id)) {
    photoCache.set(id, (async () => {
      const meta = await rpc<{ object_key: string } | null>("ms_query", { p_action: "photo", p_data: { id } });
      if (!meta) throw new Error("Foto não encontrada.");
      const response = await request(`storage/v1/object/authenticated/job-photos/${meta.object_key}`);
      return URL.createObjectURL(await response.blob());
    })().catch((error) => { photoCache.delete(id); throw error; }));
  }
  return photoCache.get(id)!;
}

/* --------------------------- catálogo --------------------------- */
export type CatalogSegment = "automotiva" | "estofados";
export const segmentLabels: Record<CatalogSegment, string> = { automotiva: "Estética automotiva", estofados: "Higienização de estofados" };
export const asSegment = (v: unknown): CatalogSegment | null => v === "automotiva" || v === "estofados" ? v : null;
export type ServiceCategory = { id: number; name: string; position: number; services: number; segment: CatalogSegment };
export type CatalogService = { name: string; description: string; imagePath: string; priceCents: number | null; priceSuvCents?: number | null; pricePickupCents?: number | null };
export type CatalogPackage = { id: number; name: string; description: string; priceCents: number | null; priceSuvCents: number | null; pricePickupCents: number | null; separateCents: number | null; automotive: boolean; items: { name: string; quantity: number }[] };
export type CatalogData = {
  company: { tradeName: string; contact: string; instagram: string; address: string; email: string } | null;
  showPrices: boolean; segment?: CatalogSegment | null; categories: { name: string; segment: CatalogSegment; services: CatalogService[] }[];
  packages?: CatalogPackage[];
  catalogPublic?: boolean; catalogShowPrices?: boolean;
};
export async function catalogCall<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_catalog", { p_action: action, p_data: data })) as T;
}
/** Agrupa as categorias do catálogo por área, mantendo a ordem (automotiva primeiro). */
export function groupBySegment(categories: CatalogData["categories"]) {
  const out: { segment: CatalogSegment; categories: CatalogData["categories"] }[] = [];
  for (const c of categories) { const seg = asSegment(c.segment) ?? "automotiva"; const last = out[out.length - 1]; if (last && last.segment === seg) last.categories.push(c); else out.push({ segment: seg, categories: [c] }); }
  return out;
}
export const durationLabel = (minutes?: number | null) => !minutes ? "" : minutes >= 60 ? `${Math.floor(minutes / 60)}h${minutes % 60 ? String(minutes % 60).padStart(2, "0") : ""}` : `${minutes} min`;

/* ------------------------ fotos dos serviços ------------------------ */
/** Endereço público da foto do serviço (bucket só de leitura pública). */
export function serviceImageUrl(path?: string | null) {
  if (!path) return "";
  return `${(process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "")}/storage/v1/object/public/service-images/${path}`;
}
/** Envia a foto (reduzida para até 1200 px), liga ao serviço e apaga a anterior. */
export async function uploadServiceImage(serviceId: number, file: File) {
  const blob = await compressImage(file, 1200, 0.8);
  if (blob.size > 2 * 1024 * 1024) throw new Error("A foto ficou maior que 2 MB. Tente outra.");
  const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
  const path = `s${serviceId}/${crypto.randomUUID()}.${ext}`;
  await request(`storage/v1/object/service-images/${path}`, { method: "POST", headers: { "Content-Type": blob.type || "image/jpeg", "x-upsert": "false" }, body: blob });
  try {
    const { old } = await catalogCall<{ old: string }>("service_image", { id: serviceId, path });
    if (old) await request(`storage/v1/object/service-images/${old}`, { method: "DELETE" }).catch(() => {});
  } catch (error) { await request(`storage/v1/object/service-images/${path}`, { method: "DELETE" }).catch(() => {}); throw error; }
  return path;
}
export async function removeServiceImage(serviceId: number) {
  const { old } = await catalogCall<{ old: string }>("service_image", { id: serviceId, path: "" });
  if (old) await request(`storage/v1/object/service-images/${old}`, { method: "DELETE" }).catch(() => {});
}

/* ------------------- fotos de antes e depois no link do cliente ------------------- */
/** Endereço público da cópia que o cliente vê no "Acompanhe seu serviço". */
export function clientPhotoUrl(key: string) {
  return `${(process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "")}/storage/v1/object/public/os-cliente/${key}`;
}

/** Copia a foto privada da OS para a pasta pública, no caminho do código secreto da OS. */
export async function shareClientPhoto(photo: { id: string; objectKey: string; contentType: string }, token: string) {
  const ext = photo.contentType === "image/png" ? "png" : photo.contentType === "image/webp" ? "webp" : "jpg";
  const key = `${token}/${photo.id}.${ext}`;
  const blob = await (await request(`storage/v1/object/authenticated/job-photos/${photo.objectKey}`)).blob();
  await request(`storage/v1/object/os-cliente/${key}`, { method: "POST", headers: { "Content-Type": photo.contentType, "x-upsert": "true" }, body: blob });
  try { await rpc("ms_client_photos", { p_action: "share", p_data: { id: photo.id, key } }); }
  catch (error) { await request(`storage/v1/object/os-cliente/${key}`, { method: "DELETE" }).catch(() => {}); throw error; }
}

/** Tira a foto do link do cliente (apaga a cópia pública; a foto da OS continua). */
export async function unshareClientPhoto(id: string) {
  const { key } = await rpc<{ key: string | null }>("ms_client_photos", { p_action: "unshare", p_data: { id } });
  if (key) await request(`storage/v1/object/os-cliente/${key}`, { method: "DELETE" }).catch(() => {});
}
