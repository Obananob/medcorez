import { jsPDF } from "jspdf";
import { addLogoToPdf, hexToRgbTuple, loadLogoDataUrl } from "@/utils/pdfBranding";

interface LoginSlipData {
  hospitalName: string;
  hospitalLogoUrl?: string | null;
  primaryColor?: string;
  portalUrl?: string;
  staffName: string;
  role: string;
  email: string;
  temporaryPassword: string;
}

export async function generateLoginSlip(data: LoginSlipData): Promise<void> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const [r, g, b] = hexToRgbTuple(data.primaryColor);
  const pageWidth = 210;
  let y = 20;

  const logoData = await loadLogoDataUrl(data.hospitalLogoUrl);
  if (logoData && addLogoToPdf(doc, logoData, (pageWidth - 20) / 2, y, 20)) {
    y += 24;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(r, g, b);
  doc.text(data.hospitalName, pageWidth / 2, y, { align: "center" });
  y += 7;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(100, 100, 100);
  doc.text("Staff Login Credentials", pageWidth / 2, y, { align: "center" });
  y += 6;

  doc.setDrawColor(r, g, b);
  doc.setLineWidth(0.7);
  doc.line(25, y, pageWidth - 25, y);
  y += 12;

  // Credentials card
  doc.setFillColor(248, 249, 250);
  doc.setDrawColor(225, 228, 232);
  doc.roundedRect(25, y, pageWidth - 50, data.portalUrl ? 72 : 56, 3, 3, "FD");
  y += 10;

  const writeField = (label: string, value: string) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(110, 110, 110);
    doc.text(label.toUpperCase(), 33, y);
    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11.5);
    doc.setTextColor(25, 25, 25);
    const lines = doc.splitTextToSize(value, 144);
    doc.text(lines, 33, y);
    y += lines.length * 5.5 + 4;
  };

  writeField("Staff Name", data.staffName);
  writeField("Role", data.role);
  if (data.portalUrl) {
    writeField("Hospital Portal URL", data.portalUrl);
  }
  writeField("Login Email", data.email);

  y += 6;

  // Temporary password highlight box
  doc.setFillColor(255, 243, 205);
  doc.setDrawColor(255, 193, 7);
  doc.roundedRect(25, y, pageWidth - 50, 24, 3, 3, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(133, 100, 4);
  doc.text("TEMPORARY PASSWORD", 33, y + 8);
  doc.setFont("courier", "bold");
  doc.setFontSize(14);
  doc.setTextColor(25, 25, 25);
  doc.text(data.temporaryPassword, 33, y + 17);
  y += 32;

  // Warning box
  doc.setDrawColor(220, 53, 69);
  doc.roundedRect(25, y, pageWidth - 50, 12, 2, 2, "D");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(220, 53, 69);
  doc.text("Please change your password immediately after your first login.", pageWidth / 2, y + 7.5, {
    align: "center",
  });
  y += 22;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(140, 140, 140);
  doc.text(
    `Generated on ${new Date().toLocaleDateString()} at ${new Date().toLocaleTimeString()}`,
    pageWidth / 2,
    y,
    { align: "center" }
  );

  const safeSlug = data.staffName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  doc.save(`Login-Slip-${safeSlug || "staff"}.pdf`);
}
