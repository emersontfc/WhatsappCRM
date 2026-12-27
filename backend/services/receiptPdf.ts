import PDFDocument from "pdfkit";
import fs from "node:fs";
import path from "node:path";

export type ReceiptFormat = "a4" | "thermal" | "thermal58";

export interface ReceiptCompanyInfo {
  name: string;
  nuit?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  logoUrl?: string | null;
  footer?: string | null;
}

export interface ReceiptOrderItem {
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface ReceiptData {
  receiptNumber: string;
  orderNumber: string;
  issuedAt: string;
  channel: string;
  paymentMethod: string;
  paymentStatus: string;
  customerName?: string | null;
  customerPhone?: string | null;
  customerNuit?: string | null;
  currency: string;
  totalAmount: number;
  note?: string | null;
  items: ReceiptOrderItem[];
  company: ReceiptCompanyInfo;
}

const METHOD_LABEL: Record<string, string> = {
  cash: "Dinheiro",
  mpesa: "M-Pesa",
  emola: "e-Mola",
  card: "Cartão",
  transfer: "Transferência Bancária",
  reference: "Referência",
  other: "Outro",
};

const CHANNEL_LABEL: Record<string, string> = {
  pos: "Balcão / PDV",
  whatsapp: "WhatsApp",
  web: "Online",
  manual: "Manual",
};

function fmtMT(value: number, currency = "MT"): string {
  return `${Number(value || 0).toLocaleString("pt-MZ", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

function fmtDateMZ(iso: string): string {
  try {
    return new Intl.DateTimeFormat("pt-MZ", {
      timeZone: "Africa/Maputo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

async function loadLogoBuffer(logoUrl?: string | null): Promise<Buffer | null> {
  if (!logoUrl || typeof logoUrl !== "string") return null;
  const trimmed = logoUrl.trim();
  if (!trimmed) return null;

  try {
    // Check local /uploads/... file first (fast, no HTTP roundtrip, avoids SSRF)
    const uploadMatch = /\/uploads\/([A-Za-z0-9._-]+)$/.exec(trimmed);
    if (uploadMatch) {
      const safeName = path.basename(uploadMatch[1]);
      const localPath = path.join(process.cwd(), "uploads", safeName);
      if (fs.existsSync(localPath)) {
        const buf = await fs.promises.readFile(localPath);
        if (buf.length > 0 && buf.length < 5 * 1024 * 1024) return buf;
      }
    }

    if (/^https?:\/\//i.test(trimmed)) {
      const res = await fetch(trimmed, { signal: AbortSignal.timeout(5_000) });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      if (arr.byteLength > 0 && arr.byteLength < 5 * 1024 * 1024) {
        return Buffer.from(arr);
      }
    }
  } catch {
    return null;
  }
  return null;
}

function buildA4Receipt(doc: PDFKit.PDFDocument, data: ReceiptData, logoBuf: Buffer | null) {
  const W = doc.page.width;
  const M = 46;
  const contentW = W - M * 2;
  const emerald = "#059669";
  const slate900 = "#0f172a";
  const slate600 = "#475569";
  const slate400 = "#94a3b8";
  const border = "#e2e8f0";

  // Top emerald accent bar
  doc.rect(0, 0, W, 8).fill(emerald);

  // Header: Logo + Company info (left) | Receipt badge (right)
  let headerLeftX = M;
  const topY = 38;

  if (logoBuf) {
    try {
      doc.image(logoBuf, M, topY, { fit: [64, 64] });
      headerLeftX = M + 78;
    } catch {
      headerLeftX = M;
    }
  }

  doc
    .font("Helvetica-Bold")
    .fontSize(19)
    .fillColor(slate900)
    .text(data.company.name || "Empresa", headerLeftX, topY, { width: 265 });

  let metaY = doc.y + 4;
  doc.font("Helvetica").fontSize(9.5).fillColor(slate600);
  if (data.company.nuit) {
    doc.text(`NUIT: ${data.company.nuit}`, headerLeftX, metaY, { width: 265 });
    metaY = doc.y + 2;
  }
  if (data.company.address) {
    doc.text(data.company.address, headerLeftX, metaY, { width: 265 });
    metaY = doc.y + 2;
  }
  const contactParts = [data.company.phone, data.company.email].filter(Boolean).join("  ·  ");
  if (contactParts) {
    doc.text(contactParts, headerLeftX, metaY, { width: 265 });
    metaY = doc.y + 2;
  }

  // Right receipt pill & meta
  const rightX = W - M - 180;
  doc
    .roundedRect(rightX, topY, 180, 64, 10)
    .fillAndStroke("#f8fafc", border);
  doc
    .font("Helvetica-Bold")
    .fontSize(9)
    .fillColor(emerald)
    .text("RECIBO DE PAGAMENTO", rightX + 12, topY + 11, { width: 156, align: "right" });
  doc
    .font("Helvetica-Bold")
    .fontSize(13)
    .fillColor(slate900)
    .text(data.receiptNumber, rightX + 12, topY + 26, { width: 156, align: "right" });
  doc
    .font("Helvetica")
    .fontSize(8.5)
    .fillColor(slate600)
    .text(fmtDateMZ(data.issuedAt), rightX + 12, topY + 45, { width: 156, align: "right" });

  // Divider
  let y = Math.max(metaY, topY + 76) + 14;
  doc.moveTo(M, y).lineTo(W - M, y).strokeColor(border).lineWidth(1).stroke();
  y += 18;

  // Two info boxes: Cliente | Detalhes do Pagamento
  const boxW = (contentW - 14) / 2;
  doc.roundedRect(M, y, boxW, 66, 8).fillAndStroke("#f8fafc", border);
  doc.roundedRect(M + boxW + 14, y, boxW, 66, 8).fillAndStroke("#f8fafc", border);

  doc.font("Helvetica-Bold").fontSize(8).fillColor(slate400).text("CLIENTE", M + 14, y + 11);
  doc.font("Helvetica-Bold").fontSize(11).fillColor(slate900).text(data.customerName || "Cliente final", M + 14, y + 25, { width: boxW - 28 });
  const clientExtra = [
    data.customerPhone ? `Tel: ${data.customerPhone}` : "",
    data.customerNuit ? `NUIT: ${data.customerNuit}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (clientExtra) {
    doc.font("Helvetica").fontSize(8.5).fillColor(slate600).text(clientExtra, M + 14, y + 42, { width: boxW - 28 });
  }

  const rx = M + boxW + 14;
  doc.font("Helvetica-Bold").fontSize(8).fillColor(slate400).text("DETALHES DO PAGAMENTO", rx + 14, y + 11);
  doc
    .font("Helvetica-Bold")
    .fontSize(10.5)
    .fillColor(slate900)
    .text(METHOD_LABEL[data.paymentMethod] || data.paymentMethod, rx + 14, y + 25, { width: boxW - 28 });
  doc
    .font("Helvetica")
    .fontSize(8.5)
    .fillColor(slate600)
    .text(
      `Canal: ${CHANNEL_LABEL[data.channel] || data.channel} · Ref: ${data.orderNumber}`,
      rx + 14,
      y + 42,
      { width: boxW - 28 }
    );

  y += 90;

  // Items table header
  doc.roundedRect(M, y, contentW, 28, 6).fill(slate900);
  doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#ffffff");
  doc.text("DESCRIÇÃO", M + 12, y + 10, { width: contentW - 220 });
  doc.text("QTD", W - M - 205, y + 10, { width: 45, align: "center" });
  doc.text("PREÇO UNIT.", W - M - 155, y + 10, { width: 70, align: "right" });
  doc.text("SUBTOTAL", W - M - 80, y + 10, { width: 70, align: "right" });
  y += 34;

  // Items rows
  for (let i = 0; i < data.items.length; i++) {
    const it = data.items[i];
    if (i % 2 === 1) {
      doc.rect(M, y - 4, contentW, 24).fill("#f8fafc");
    }
    doc.font("Helvetica").fontSize(10).fillColor(slate900);
    doc.text(it.name || "Produto / Serviço", M + 12, y + 2, { width: contentW - 220 });
    doc.text(String(it.quantity), W - M - 205, y + 2, { width: 45, align: "center" });
    doc.text(fmtMT(it.unitPrice, data.currency), W - M - 155, y + 2, { width: 70, align: "right" });
    doc.font("Helvetica-Bold").text(fmtMT(it.totalPrice, data.currency), W - M - 80, y + 2, { width: 70, align: "right" });
    y += 26;
    doc.moveTo(M, y - 2).lineTo(W - M, y - 2).strokeColor("#f1f5f9").lineWidth(0.7).stroke();
  }

  y += 14;

  // Total box + Paid stamp
  const isPaid = data.paymentStatus === "paid";
  if (isPaid) {
    doc
      .roundedRect(M, y + 6, 98, 30, 8)
      .fillAndStroke("#ecfdf5", "#a7f3d0");
    doc
      .font("Helvetica-Bold")
      .fontSize(11)
      .fillColor(emerald)
      .text("✓  PAGO", M, y + 15, { width: 98, align: "center" });
  } else {
    doc
      .roundedRect(M, y + 6, 128, 30, 8)
      .fillAndStroke("#fef3c7", "#fde68a");
    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#b45309")
      .text("PENDENTE", M, y + 16, { width: 128, align: "center" });
  }

  const totBoxW = 220;
  doc.roundedRect(W - M - totBoxW, y, totBoxW, 56, 10).fill(emerald);
  doc
    .font("Helvetica-Bold")
    .fontSize(8.5)
    .fillColor("#d1fae5")
    .text("TOTAL PAGO", W - M - totBoxW + 16, y + 11, { width: totBoxW - 32, align: "right" });
  doc
    .font("Helvetica-Bold")
    .fontSize(18)
    .fillColor("#ffffff")
    .text(fmtMT(data.totalAmount, data.currency), W - M - totBoxW + 16, y + 25, {
      width: totBoxW - 32,
      align: "right",
    });

  y += 78;

  if (data.note) {
    doc.roundedRect(M, y, contentW, 40, 8).fillAndStroke("#f8fafc", border);
    doc.font("Helvetica-Bold").fontSize(8).fillColor(slate400).text("OBSERVAÇÕES", M + 12, y + 9);
    doc.font("Helvetica").fontSize(9.5).fillColor(slate600).text(data.note, M + 12, y + 21, { width: contentW - 24 });
  }

  // Footer
  const footerY = doc.page.height - 64;
  doc.moveTo(M, footerY - 12).lineTo(W - M, footerY - 12).strokeColor(border).lineWidth(0.8).stroke();
  doc
    .font("Helvetica-Bold")
    .fontSize(9)
    .fillColor(slate600)
    .text(
      data.company.footer || "Obrigado pela sua preferência! Este recibo foi emitido digitalmente.",
      M,
      footerY,
      { width: contentW, align: "center" }
    );
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor(slate400)
    .text("Documento gerado via AgentX 2.0 by Kazix · agentx.kazix.site", M, footerY + 15, {
      width: contentW,
      align: "center",
    });
}

function buildThermalReceipt(
  doc: PDFKit.PDFDocument,
  data: ReceiptData,
  logoBuf: Buffer | null,
  narrow = false
) {
  const W = doc.page.width; // 226.77pt = 80mm | 164.41pt = 58mm
  const M = narrow ? 10 : 14;
  const cw = W - M * 2;
  const titleSize = narrow ? 10 : 12;
  const bodySize = narrow ? 6.8 : 7.5;
  const itemSize = narrow ? 7.2 : 8;
  const logoSize = narrow ? 32 : 42;
  let y = narrow ? 12 : 16;

  if (logoBuf) {
    try {
      doc.image(logoBuf, (W - logoSize) / 2, y, { fit: [logoSize, logoSize] });
      y += logoSize + 6;
    } catch {}
  }

  doc.font("Helvetica-Bold").fontSize(titleSize).fillColor("#0f172a").text(data.company.name || "Empresa", M, y, { width: cw, align: "center" });
  y = doc.y + 2;
  doc.font("Helvetica").fontSize(bodySize).fillColor("#475569");
  if (data.company.nuit) {
    doc.text(`NUIT: ${data.company.nuit}`, M, y, { width: cw, align: "center" });
    y = doc.y + 1;
  }
  if (data.company.address) {
    doc.text(data.company.address, M, y, { width: cw, align: "center" });
    y = doc.y + 1;
  }
  if (data.company.phone) {
    doc.text(`Tel: ${data.company.phone}`, M, y, { width: cw, align: "center" });
    y = doc.y + 1;
  }

  y += 5;
  doc.moveTo(M, y).lineTo(W - M, y).dash(2, { space: 2 }).strokeColor("#cbd5e1").stroke().undash();
  y += 6;

  doc.font("Helvetica-Bold").fontSize(itemSize).fillColor("#0f172a").text(`RECIBO ${data.receiptNumber}`, M, y, { width: cw, align: "center" });
  y = doc.y + 1;
  doc.font("Helvetica").fontSize(narrow ? 6.3 : 7).fillColor("#475569").text(`${fmtDateMZ(data.issuedAt)} · ${data.orderNumber}`, M, y, { width: cw, align: "center" });
  y = doc.y + 5;
  if (data.customerName) {
    doc.text(`Cliente: ${data.customerName}`, M, y, { width: cw });
    y = doc.y + 2;
  }

  doc.moveTo(M, y).lineTo(W - M, y).dash(2, { space: 2 }).strokeColor("#cbd5e1").stroke().undash();
  y += 6;

  for (const it of data.items) {
    doc.font("Helvetica-Bold").fontSize(itemSize).fillColor("#0f172a").text(`${it.quantity}× ${it.name}`, M, y, { width: cw });
    y = doc.y + 1;
    doc.font("Helvetica").fontSize(bodySize).fillColor("#475569").text(fmtMT(it.totalPrice, data.currency), M, y, { width: cw, align: "right" });
    y = doc.y + 3;
  }

  doc.moveTo(M, y).lineTo(W - M, y).dash(2, { space: 2 }).strokeColor("#cbd5e1").stroke().undash();
  y += 6;

  doc.font("Helvetica-Bold").fontSize(narrow ? 9.5 : 11).fillColor("#0f172a").text("TOTAL", M, y, { continued: false });
  doc.text(fmtMT(data.totalAmount, data.currency), M, y, { width: cw, align: "right" });
  y = doc.y + 4;
  doc.font("Helvetica").fontSize(bodySize).fillColor("#059669").text(
    `${METHOD_LABEL[data.paymentMethod] || data.paymentMethod} (${data.paymentStatus === "paid" ? "PAGO" : "PENDENTE"})`,
    M,
    y,
    { width: cw, align: "center" }
  );
  y = doc.y + 9;

  doc.font("Helvetica").fontSize(narrow ? 6.3 : 7).fillColor("#64748b").text(
    data.company.footer || "Obrigado pela preferência!",
    M,
    y,
    { width: cw, align: "center" }
  );
  y = doc.y + 2;
  doc.fontSize(narrow ? 5.8 : 6.5).fillColor("#94a3b8").text("AgentX 2.0 by Kazix", M, y, { width: cw, align: "center" });
}

export async function generateReceiptPdfBuffer(
  data: ReceiptData,
  format: ReceiptFormat = "a4"
): Promise<Buffer> {
  const logoBuf = await loadLogoBuffer(data.company.logoUrl);

  return new Promise<Buffer>((resolve, reject) => {
    const isThermal = format === "thermal" || format === "thermal58";
    const isNarrow = format === "thermal58";
    const pageWidth = isNarrow ? 164.41 : 226.77;
    const thermalHeight = Math.max(320, 240 + data.items.length * (isNarrow ? 32 : 36));
    const doc = new PDFDocument({
      size: isThermal ? [pageWidth, thermalHeight] : "A4",
      margin: 0,
      info: {
        Title: `Recibo ${data.receiptNumber}`,
        Author: data.company.name || "AgentX",
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    if (isThermal) {
      buildThermalReceipt(doc, data, logoBuf, isNarrow);
    } else {
      buildA4Receipt(doc, data, logoBuf);
    }
    doc.end();
  });
}
