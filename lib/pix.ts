/* Gera o código Pix "copia e cola" (BR Code estático, padrão EMV do Banco Central) com valor e identificador.
   Sem dependências: pode ser usado no navegador e nos testes. */

export type PixKeyType = "cpf" | "cnpj" | "telefone" | "email" | "aleatoria";
export const pixKeyTypeLabels: Record<PixKeyType, string> = { cpf: "CPF", cnpj: "CNPJ", telefone: "Telefone", email: "E-mail", aleatoria: "Chave aleatória" };

const onlyDigits = (v: string) => v.replace(/\D/g, "");
/** Remove acentos e caracteres fora do básico, para o código funcionar em qualquer banco. */
export function pixText(value: string, max: number) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 .,\-/&]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

function validCpf(d: string) {
  if (!/^\d{11}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const calc = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}
function validCnpj(d: string) {
  if (!/^\d{14}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
  const calc = (n: number) => { const w = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const s = w.reduce((a, x, i) => a + x * Number(d[i]), 0); const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

/** Confere e padroniza a chave como o Pix exige. Lança erro com mensagem em português. */
export function normalizePixKey(type: PixKeyType, raw: string): string {
  const value = raw.trim();
  if (type === "cpf") { const d = onlyDigits(value); if (!validCpf(d)) throw new Error("CPF inválido para a chave Pix."); return d; }
  if (type === "cnpj") { const d = onlyDigits(value); if (!validCnpj(d)) throw new Error("CNPJ inválido para a chave Pix."); return d; }
  if (type === "telefone") {
    let d = onlyDigits(value);
    if (d.length === 10 || d.length === 11) d = `55${d}`;
    if (!/^55\d{10,11}$/.test(d)) throw new Error("Telefone inválido. Use DDD + número, ex.: (87) 9 9999-9999.");
    return `+${d}`;
  }
  if (type === "email") { const e = value.toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 77) throw new Error("E-mail inválido para a chave Pix."); return e; }
  const k = value.toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(k)) throw new Error("Chave aleatória inválida. Copie a chave completa do app do banco.");
  return k;
}

function field(id: string, value: string) {
  if (value.length > 99) throw new Error("Informação grande demais para o código Pix.");
  return id + String(value.length).padStart(2, "0") + value;
}

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), exigido no fim do código. */
export function crc16(payload: string) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export type PixInput = { key: string; name: string; city: string; amountCents?: number | null; txid?: string; description?: string };

/** Monta o código "copia e cola". A chave já deve estar padronizada (normalizePixKey). */
export function pixPayload({ key, name, city, amountCents, txid, description }: PixInput) {
  const merchantName = pixText(name, 25), merchantCity = pixText(city, 15);
  if (!key) throw new Error("Cadastre a chave Pix em Configurações.");
  if (!merchantName) throw new Error("Informe o nome do recebedor do Pix.");
  if (!merchantCity) throw new Error("Informe a cidade do recebedor do Pix.");
  if (amountCents != null && (!Number.isSafeInteger(amountCents) || amountCents < 0 || amountCents > 99_999_999_99)) throw new Error("Valor inválido para o Pix.");
  const info = description ? pixText(description, 40) : "";
  const account = field("00", "br.gov.bcb.pix") + field("01", key) + (info ? field("02", info) : "");
  const id = (txid ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const body = field("00", "01") + field("26", account) + field("52", "0000") + field("53", "986")
    + (amountCents ? field("54", (amountCents / 100).toFixed(2)) : "")
    + field("58", "BR") + field("59", merchantName) + field("60", merchantCity) + field("62", field("05", id)) + "6304";
  return body + crc16(body);
}
