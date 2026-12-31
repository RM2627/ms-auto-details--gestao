"use client";
import { useState } from "react";
import { toast } from "sonner";
import { AreaField, Form, Loading, PageHeader, Panel, TextField } from "@/components/kit";
import { PixSettingsPanel } from "@/components/pix";
import { TaxSettingsPanel } from "@/components/balance";
import { SalesSettingsPanel } from "@/components/sales";
import { LoyaltySettingsPanel } from "@/components/loyalty";
import { TrackingSettingsPanel } from "@/components/tracking";
import { AssistantSettingsPanel } from "@/components/assistant";
import { ComboSettingsPanel } from "@/components/combos";
import { AppLockSettingsPanel } from "@/components/app-lock";
import { PhoneNotifyPanel } from "@/components/phone-notify";
import { useGestao } from "@/components/gestao-context";
import { hhmm, ops, type Settings } from "@/lib/gestao";

function SettingsForm({ settings }: { settings: Settings }) {
  const { reloadSettings } = useGestao();
  const [v, setV] = useState({ tradeName: settings.tradeName, legalName: settings.legalName, document: settings.document, phone: settings.phone, email: settings.email, address: settings.address, instagram: settings.instagram, quoteTerms: settings.quoteTerms, warrantyTerms: settings.warrantyTerms, defaultValidityDays: settings.defaultValidityDays ? String(settings.defaultValidityDays) : "", openingTime: hhmm(settings.openingTime), closingTime: hhmm(settings.closingTime) });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  return <Form submitLabel="Salvar configurações" onSubmit={async () => { await ops("settings_save", { data: v }); await reloadSettings(); toast.success("Configurações salvas."); }}>
    <Panel title="Identificação nos documentos" description="Aparece no cabeçalho e no rodapé de orçamentos, OS e vistorias. Deixe em branco o que não quiser exibir.">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Nome fantasia" required maxLength={120} value={v.tradeName} onChange={set("tradeName")} />
        <TextField label="Razão social" maxLength={200} value={v.legalName} onChange={set("legalName")} />
        <TextField label="CNPJ / CPF" maxLength={30} value={v.document} onChange={set("document")} />
        <TextField label="Telefone / WhatsApp" maxLength={40} value={v.phone} onChange={set("phone")} hint="Mostrado ao cliente no link do orçamento." />
        <TextField label="E-mail" type="email" maxLength={200} value={v.email} onChange={set("email")} />
        <TextField label="Instagram" maxLength={100} value={v.instagram} onChange={set("instagram")} placeholder="@msautodetails" />
        <div className="sm:col-span-2"><TextField label="Endereço" maxLength={300} value={v.address} onChange={set("address")} /></div>
      </div>
    </Panel>
    <Panel title="Orçamentos e garantia">
      <div className="space-y-4">
        <TextField label="Validade padrão do orçamento (dias)" type="number" min={1} max={365} value={v.defaultValidityDays} onChange={set("defaultValidityDays")} hint="Em branco: o orçamento sai sem validade, a menos que você informe." />
        <AreaField label="Condições padrão do orçamento" rows={4} maxLength={3000} value={v.quoteTerms} onChange={set("quoteTerms")} hint="Ex.: forma de pagamento, prazo, o que não está incluído. Usado quando o orçamento não tiver condições próprias." />
        <AreaField label="Termos de garantia (comprovante de conclusão)" rows={4} maxLength={3000} value={v.warrantyTerms} onChange={set("warrantyTerms")} hint="Só aparece no comprovante se você preencher." />
      </div>
    </Panel>
    <Panel title="Horário de funcionamento" description="Usado para sugerir horários livres na agenda. Em branco, a sugestão fica desligada.">
      <div className="grid grid-cols-2 gap-4"><TextField label="Abre às" type="time" value={v.openingTime} onChange={set("openingTime")} /><TextField label="Fecha às" type="time" value={v.closingTime} onChange={set("closingTime")} /></div>
    </Panel>
  </Form>;
}

export function SettingsView() {
  const { settings } = useGestao();
  return <div className="space-y-5">
    <PageHeader eyebrow="Empresa" title="Configurações" description="Dados da MS Auto Details usados nos documentos, no link do orçamento e na agenda." />
    <AppLockSettingsPanel userLabel={settings?.email || "MS Auto Details"} />
    <PhoneNotifyPanel />
    {settings ? <SettingsForm settings={settings} /> : <Loading />}
    {settings && <PixSettingsPanel />}
    {settings && <TaxSettingsPanel />}
    {settings && <SalesSettingsPanel />}
    {settings && <LoyaltySettingsPanel />}
    {settings && <TrackingSettingsPanel />}
    {settings && <AssistantSettingsPanel />}
    {settings && <ComboSettingsPanel />}
  </div>;
}
