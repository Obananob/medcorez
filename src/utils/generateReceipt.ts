import { format } from "date-fns";
import { jsPDF } from "jspdf";
import { addLogoToPdf, hexToRgbTuple, loadLogoDataUrl, pdfCurrency } from "@/utils/pdfBranding";

interface ReceiptData {
  invoiceId: string;
  hospitalName: string;
  hospitalAddress?: string;
  hospitalPhone?: string;
  hospitalLogoUrl?: string | null;
  primaryColor?: string;
  licenseNumber?: string;
  taxId?: string;
  footerNote?: string;
  showPoweredBy?: boolean;
  pendingSync?: boolean;
  patientName: string;
  patientMRN?: string;
  date: Date;
  amount: number;
  currencySymbol: string;
  status: string;
}

export const generateReceipt = async (data: ReceiptData) => {
  // 80mm thermal-friendly receipt PDF (width 80mm, auto height)
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: [80, 155],
  });

  const [r, g, b] = hexToRgbTuple(data.primaryColor);
  const pageWidth = 80;
  let y = 8;

  const logoData = await loadLogoDataUrl(data.hospitalLogoUrl);
  if (logoData && addLogoToPdf(doc, logoData, (pageWidth - 14) / 2, y, 14)) {
    y += 16;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(r, g, b);
  const nameLines = doc.splitTextToSize(data.hospitalName.toUpperCase(), 70);
  doc.text(nameLines, pageWidth / 2, y, { align: "center" });
  y += nameLines.length * 4.5 + 1;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(90, 90, 90);
  const infoParts: string[] = [];
  if (data.hospitalAddress) infoParts.push(data.hospitalAddress.replace(/\n/g, ", "));
  if (data.hospitalPhone) infoParts.push(`Tel: ${data.hospitalPhone}`);
  if (data.licenseNumber) infoParts.push(`Lic: ${data.licenseNumber}`);
  if (data.taxId) infoParts.push(`TIN: ${data.taxId}`);

  if (infoParts.length > 0) {
    const infoLines = doc.splitTextToSize(infoParts.join(" | "), 70);
    doc.text(infoLines, pageWidth / 2, y, { align: "center" });
    y += infoLines.length * 3.5 + 2;
  }

  doc.setDrawColor(r, g, b);
  doc.setLineWidth(0.4);
  doc.line(6, y, pageWidth - 6, y);
  y += 5;

  // Title banner
  doc.setFillColor(240, 244, 248);
  doc.rect(6, y - 3.5, pageWidth - 12, 6.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(25, 25, 25);
  doc.text("PAYMENT RECEIPT", pageWidth / 2, y + 1, { align: "center" });
  y += 6;

  if (data.pendingSync) {
    doc.setFillColor(254, 243, 199);
    doc.rect(6, y - 3, pageWidth - 12, 5.5, "F");
    doc.setFontSize(7);
    doc.setTextColor(146, 64, 14);
    doc.text("OFFLINE COPY - PENDING SERVER SYNC", pageWidth / 2, y + 0.5, { align: "center" });
    y += 6;
  }

  const drawRow = (label: string, value: string) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    doc.text(label, 6, y);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(20, 20, 20);
    const valLines = doc.splitTextToSize(value, 42);
    doc.text(valLines, pageWidth - 6, y, { align: "right" });
    y += Math.max(1, valLines.length) * 4.2;
  };

  drawRow("Receipt No:", `INV-${data.invoiceId.slice(0, 8).toUpperCase()}`);
  drawRow("Date:", format(data.date, "MMM d, yyyy h:mm a"));
  y += 1;
  doc.setDrawColor(200, 200, 200);
  doc.line(6, y, pageWidth - 6, y);
  y += 4;

  drawRow("Patient:", data.patientName || "Walk-in Patient");
  if (data.patientMRN) {
    drawRow("MRN:", data.patientMRN);
  }

  y += 2;
  doc.setDrawColor(r, g, b);
  doc.setLineWidth(0.5);
  doc.line(6, y, pageWidth - 6, y);
  y += 5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(20, 20, 20);
  doc.text("TOTAL", 6, y);
  doc.setTextColor(r, g, b);
  doc.text(pdfCurrency(data.currencySymbol, data.amount), pageWidth - 6, y, { align: "right" });
  y += 3;

  doc.line(6, y, pageWidth - 6, y);
  y += 6;

  // Status badge
  const isPaid = data.status === "paid";
  doc.setFillColor(isPaid ? 212 : 255, isPaid ? 237 : 243, isPaid ? 218 : 205);
  doc.rect(6, y - 3.5, pageWidth - 12, 7, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(isPaid ? 21 : 133, isPaid ? 87 : 100, isPaid ? 36 : 4);
  doc.text(isPaid ? "PAYMENT RECEIVED" : "PAYMENT PENDING", pageWidth / 2, y + 1, { align: "center" });
  y += 9;

  // Footer
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(95, 95, 95);
  const footerLines = doc.splitTextToSize(data.footerNote || "Thank you for choosing us!", 68);
  doc.text(footerLines, pageWidth / 2, y, { align: "center" });
  y += footerLines.length * 3.5 + 1;
  doc.setFontSize(6.8);
  doc.text("Computer-generated official receipt", pageWidth / 2, y, { align: "center" });
  if (data.showPoweredBy) {
    y += 3.5;
    doc.text("Powered by MedCore", pageWidth / 2, y, { align: "center" });
  }

  doc.save(`Receipt-INV-${data.invoiceId.slice(0, 8).toUpperCase()}.pdf`);
};
