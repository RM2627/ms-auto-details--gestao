// Gera o PDF do documento na tela (OS, orçamento...) para mandar junto com a mensagem pelo "Compartilhar" do celular.
// O link do WhatsApp (wa.me) só leva texto; o Compartilhar do Android/iPhone leva arquivo + texto.

/** Fotografa cada folha (.doc-sheet) e monta um PDF A4, cortando em páginas quando a folha é comprida. */
export async function sheetsToPdf(sheets: HTMLElement[], fileName: string): Promise<File> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const pageW = 210, pageH = 297;
  let first = true;
  document.documentElement.classList.add("doc-capturing"); // folha com largura de A4, mesmo no celular
  try {
    for (const sheet of sheets) {
      const canvas = await html2canvas(sheet, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false, windowWidth: 1000 });
      const pxPerMm = canvas.width / pageW, slice = Math.floor(pageH * pxPerMm);
      const totalMm = canvas.height / pxPerMm;
      if (totalMm <= pageH * 1.25) { // passou um pouco de uma página: diminui para caber numa só, sem sobrar a assinatura sozinha
        const scale = Math.min(1, pageH / totalMm), w = pageW * scale;
        if (!first) pdf.addPage();
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.86), "JPEG", (pageW - w) / 2, 0, w, totalMm * scale);
        first = false;
        continue;
      }
      for (let y = 0; y < canvas.height; y += slice) {
        const h = Math.min(slice, canvas.height - y);
        if (h < 40 && !first) break; // sobra de poucos pixels não vira página em branco
        const part = document.createElement("canvas");
        part.width = canvas.width; part.height = h;
        part.getContext("2d")!.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
        if (!first) pdf.addPage();
        pdf.addImage(part.toDataURL("image/jpeg", 0.86), "JPEG", 0, 0, pageW, h / pxPerMm);
        first = false;
      }
    }
  } finally { document.documentElement.classList.remove("doc-capturing"); }
  return new File([pdf.output("blob")], fileName, { type: "application/pdf" });
}

/** O aparelho consegue compartilhar arquivo? (celular sim; a maioria dos computadores não) */
export function canShareFiles() {
  if (typeof window !== "undefined" && (window as Window & { MSNativo?: unknown }).MSNativo) return true; // app da MS (APK): o app abre o Compartilhar do Android
  try { return typeof navigator !== "undefined" && !!navigator.canShare && navigator.canShare({ files: [new File([""], "x.pdf", { type: "application/pdf" })] }); }
  catch { return false; }
}

/** Baixa o arquivo (computador, onde o Compartilhar não leva arquivo). */
export function downloadFile(file: File) {
  const url = URL.createObjectURL(file), a = document.createElement("a");
  a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
