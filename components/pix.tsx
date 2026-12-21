"use client";
/* eslint-disable @next/next/no-img-element -- QR Code gerado no navegador (data URL) */
/* Cobrança por Pix (fase 1): QR Code e "copia e cola" com a chave da empresa. A confirmação do pagamento é manual. */
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Copy, MessageCircle, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelectOption } from "@/components/ui/native-select";
import { ChoiceField, ErrorBox, Form, Loading, Modal, Panel, TextField, useLoad } from "@/components/kit";
import { useGestao } from "@/components/gestao-context";
import { camelize, rpc } from "@/lib/api-client";
import { brl, whatsappLink } from "@/lib/gestao";
import { parseMoneyInput } from "@/lib/quote-calculator";
import { normalizePixKey, pixKeyTypeLabels, pixPayload, pixText, type PixKeyType } from "@/lib/pix";

export type PixSettings = { keyType: PixKeyType; pixKey: string; receiverName: string; city: string; showOnLink: boolean };
export async function pixCall<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  return camelize(await rpc("ms_pix", { p_action: action, p_data: data })) as T;
}

/** Imagem do QR Code de um texto (data URL). */
export function useQrCode(text: string) {
  const [qr, setQr] = useState<{ text: string; url: string } | null>(null);
  useEffect(() => {
    if (!text) return;
    let alive = true;
    QRCode.toDataURL(text, { margin: 1, width: 560, errorCorrectionLevel: "M" }).then((url) => { if (alive) setQr({ text, url }); }, () => {});
    return () => { alive = false; };
  }, [text]);
  return qr && qr.text === text ? qr.url : "";
}

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); toast.success("Código Pix copiado."); } catch { toast.error("Não foi possível copiar. Selecione o código e copie manualmente."); }
}

/** QR Code + copia e cola. Usado no painel e no link público do orçamento. */
export function PixCode({ code, amountCents, receiver }: { code: string; amountCents?: number | null; receiver: string }) {
  const qr = useQrCode(code);
  return <div className="space-y-3">
    <div className="mx-auto w-fit rounded-2xl border border-neutral-200 bg-white p-3">{qr ? <img src={qr} alt="QR Code do Pix" className="size-56 sm:size-64" /> : <div className="grid size-56 place-items-center text-sm text-neutral-400 sm:size-64">Gerando QR Code...</div>}</div>
    <p className="text-center text-sm text-neutral-600">{amountCents ? <><strong className="text-lg text-neutral-950">{brl(amountCents)}</strong> · </> : null}para <strong>{receiver}</strong></p>
    <div className="rounded-xl bg-neutral-50 p-3"><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">Pix copia e cola</p><p className="break-all font-mono text-xs leading-5 text-neutral-700">{code}</p></div>
    <Button type="button" variant="outline" className="min-h-11 w-full" onClick={() => void copyText(code)}><Copy />Copiar código Pix</Button>
  </div>;
}

let cached: PixSettings | null = null;
function ChargeContent({ amountCents, reference, phone, clientName, onDone }: { amountCents: number; reference: string; phone?: string; clientName?: string; onDone?: () => void }) {
  const { navigate } = useGestao();
  const { data, error } = useLoad(() => cached ? Promise.resolve(cached) : pixCall<PixSettings>("get").then((s) => (cached = s)), []);
  const [value, setValue] = useState((amountCents / 100).toFixed(2).replace(".", ","));
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  if (!data.pixKey || !data.receiverName || !data.city) return <div className="space-y-3 text-sm"><p>Cadastre a chave Pix da empresa para gerar cobranças.</p><Button onClick={() => { onDone?.(); navigate("settings"); }}>Ir para Configurações</Button></div>;
  let cents = 0, code = "", problem = "";
  try { cents = parseMoneyInput(value); if (cents <= 0) throw new Error("Informe um valor maior que zero."); code = pixPayload({ key: data.pixKey, name: data.receiverName, city: data.city, amountCents: cents, txid: reference }); }
  catch (e) { problem = e instanceof Error ? e.message : "Valor inválido."; }
  const message = `Olá${clientName ? `, ${clientName.split(" ")[0]}` : ""}! Segue o Pix de ${brl(cents)} referente ao ${reference.replace(/^ORC/, "orçamento nº ").replace(/^GAN/, "serviço nº ")} da ${data.receiverName}.\n\nPix copia e cola:\n${code}`;
  return <div className="space-y-4">
    <TextField label="Valor a cobrar (R$)" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} hint={cents && cents !== amountCents ? `Valor em aberto: ${brl(amountCents)}. Útil para sinal ou parcela.` : "Pode mudar para cobrar um sinal ou parte do valor."} />
    {problem ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{problem}</p> : <>
      <PixCode code={code} amountCents={cents} receiver={data.receiverName} />
      <Button asChild className="min-h-11 w-full bg-emerald-600 text-white hover:bg-emerald-700"><a href={whatsappLink(message, phone)} target="_blank" rel="noopener noreferrer"><MessageCircle />Enviar pelo WhatsApp</a></Button>
    </>}
    <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">O sistema não confirma o pagamento sozinho. Confira no app do banco e depois use <strong>Receber</strong> para registrar o pagamento. Alguns bancos deixam o cliente alterar o valor: confira o valor que caiu.</p>
  </div>;
}

/** Botão "Cobrar com Pix" com a janela do QR Code. */
export function PixChargeButton({ amountCents, reference, phone, clientName, size = "sm", className = "" }: { amountCents: number; reference: string; phone?: string; clientName?: string; size?: "sm" | "default"; className?: string }) {
  const [open, setOpen] = useState(false);
  if (amountCents <= 0) return null;
  return <>
    <Button type="button" size={size} variant="outline" className={`border-emerald-300 text-emerald-800 hover:bg-emerald-50 ${className}`} onClick={() => setOpen(true)}><QrCode />Cobrar com Pix</Button>
    <Modal open={open} onOpenChange={setOpen} title="Cobrar com Pix" description="Mostre o QR Code ao cliente ou envie o código pelo WhatsApp.">
      <ChargeContent amountCents={amountCents} reference={reference} phone={phone} clientName={clientName} onDone={() => setOpen(false)} />
    </Modal>
  </>;
}

/** Configuração da chave Pix (tela Configurações). */
export function PixSettingsPanel() {
  const { settings } = useGestao();
  const { data, error, reload } = useLoad(() => pixCall<PixSettings>("get"), []);
  const [v, setV] = useState<PixSettings | null>(null);
  const [test, setTest] = useState("");
  if (error) return <Panel title="Pix para cobranças"><ErrorBox error={error} onRetry={reload} /></Panel>;
  if (!data) return <Panel title="Pix para cobranças"><Loading /></Panel>;
  const form = v ?? { ...data, receiverName: data.receiverName || pixText(settings?.tradeName || settings?.legalName || "", 25) };
  const set = (patch: Partial<PixSettings>) => { setV({ ...form, ...patch }); setTest(""); };
  return <Panel title="Pix para cobranças" description="Chave usada para gerar o QR Code e o Pix copia e cola nos orçamentos, OS e ganhos. Pode ser de CPF ou CNPJ.">
    <Form submitLabel="Salvar Pix" onSubmit={async () => {
      const key = form.pixKey.trim() ? normalizePixKey(form.keyType, form.pixKey) : "";
      await pixCall("save", { keyType: form.keyType, pixKey: key, receiverName: pixText(form.receiverName, 25), city: pixText(form.city, 15), showOnLink: form.showOnLink });
      cached = null; setV(null); toast.success("Pix salvo."); reload();
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <ChoiceField label="Tipo de chave" value={form.keyType} onChange={(e) => set({ keyType: e.target.value as PixKeyType })}>{(Object.keys(pixKeyTypeLabels) as PixKeyType[]).map((k) => <NativeSelectOption key={k} value={k}>{pixKeyTypeLabels[k]}</NativeSelectOption>)}</ChoiceField>
        <TextField label="Chave Pix" maxLength={77} value={form.pixKey} onChange={(e) => set({ pixKey: e.target.value })} placeholder={form.keyType === "telefone" ? "(87) 9 9999-9999" : form.keyType === "email" ? "contato@..." : ""} />
        <TextField label="Nome do recebedor" maxLength={25} value={form.receiverName} onChange={(e) => set({ receiverName: e.target.value })} hint="Até 25 letras, sem acentos. Como aparece no banco." />
        <TextField label="Cidade" maxLength={15} value={form.city} onChange={(e) => set({ city: e.target.value })} hint="Até 15 letras." />
      </div>
      <label className="flex items-start gap-3 rounded-xl border border-neutral-200 p-3 text-sm"><input type="checkbox" className="mt-1 size-4 accent-red-700" checked={form.showOnLink} onChange={(e) => set({ showOnLink: e.target.checked })} /><span><span className="block font-medium">Mostrar o Pix no link do orçamento</span><span className="block text-xs text-neutral-500">Depois que o cliente aprovar, o link mostra o QR Code e o copia e cola com o valor em aberto.</span></span></label>
      <div className="rounded-xl bg-neutral-50 p-3 text-sm">
        <p className="text-neutral-600">Antes de usar com clientes, gere um Pix de teste de <strong>R$ 0,01</strong> e pague para você mesmo no app do banco.</p>
        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => { try { setTest(pixPayload({ key: normalizePixKey(form.keyType, form.pixKey), name: form.receiverName, city: form.city, amountCents: 1, txid: "TESTE" })); } catch (e) { toast.error(e instanceof Error ? e.message : "Confira os dados."); } }}><QrCode />Gerar Pix de teste</Button>
        {test && <div className="mt-3"><PixCode code={test} amountCents={1} receiver={pixText(form.receiverName, 25)} /></div>}
      </div>
    </Form>
  </Panel>;
}
