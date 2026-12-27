import { format } from "date-fns";
import { jsPDF } from "jspdf";
import { addLogoToPdf, hexToRgbTuple, loadLogoDataUrl } from "@/utils/pdfBranding";

interface LabReportData {
  hospitalName: string;
  hospitalAddress?: string | null;
  hospitalPhone?: string | null;
  hospitalLogoUrl?: string | null;
  primaryColor?: string | null;
  licenseNumber?: string | null;
  footerNote?: string | null;
  patientName: string;
  patientMRN?: string | null;
  testName: string;
  category: string;
  findings: string;
  referenceRange?: string | null;
  requestedDate: string;
  completedDate?: string | null;
}

export async function generateLabReportPDF(data: LabReportData): Promise<void> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const [r, g, b] = hexToRgbTuple(data.primaryColor);
  const pageWidth = 210;
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;

  const logoData = await loadLogoDataUrl(data.hospitalLogoUrl);
  let textStartX = margin;
  if (logoData && addLogoToPdf(doc, logoData, margin, y, 16)) {
    textStartX = margin + 20;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(30, 30, 30);
  doc.text(data.hospitalName, textStartX, y + 5);

  const sub = [
    data.hospitalAddress ? data.hospitalAddress.replace(/\n/g, ", ") : "",
    data.hospitalPhone ? `Tel: ${data.hospitalPhone}` : "",
    data.licenseNumber ? `Lic: ${data.licenseNumber}` : "",
  ]
    .filter(Boolean)
    .join(" | ");
  if (sub) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    doc.text(doc.splitTextToSize(sub, pageWidth - margin - textStartX), textStartX, y + 10);
  }

  y += 20;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(r, g, b);
  doc.text("LABORATORY TEST REPORT", margin, y);
  y += 3;
  doc.setDrawColor(r, g, b);
  doc.setLineWidth(0.8);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  // Patient & Test metadata
  doc.setFillColor(248, 249, 250);
  doc.setDrawColor(225, 228, 232);
  doc.roundedRect(margin, y, contentWidth, 30, 2, 2, "FD");

  const writePair = (x: number, py: number, label: string, val: string) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(105, 105, 105);
    doc.text(`${label}:`, x, py);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(25, 25, 25);
    doc.text(val, x + 28, py);
  };

  writePair(margin + 4, y + 8, "Patient", data.patientName);
  writePair(margin + 4, y + 15, "MRN", data.patientMRN || "N/A");
  writePair(margin + 4, y + 22, "Category", data.category);

  const rightX = margin + contentWidth / 2 + 4;
  writePair(rightX, y + 8, "Test Name", data.testName);
  writePair(rightX, y + 15, "Requested", format(new Date(data.requestedDate), "MMM d, yyyy"));
  writePair(
    rightX,
    y + 22,
    "Completed",
    data.completedDate ? format(new Date(data.completedDate), "MMM d, yyyy h:mm a") : format(new Date(), "MMM d, yyyy")
  );

  y += 38;

  // Findings section
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(r, g, b);
  doc.text("Results / Findings", margin, y);
  y += 4;

  const findingsLines = doc.splitTextToSize(data.findings || "No findings recorded.", contentWidth - 8);
  const findingsHeight = Math.max(28, findingsLines.length * 5.2 + 10);
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(215, 220, 226);
  doc.roundedRect(margin, y, contentWidth, findingsHeight, 2, 2, "FD");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(25, 25, 25);
  doc.text(findingsLines, margin + 4, y + 7);
  y += findingsHeight + 8;

  if (data.referenceRange) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(r, g, b);
    doc.text("Reference Range", margin, y);
    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(55, 55, 55);
    doc.text(doc.splitTextToSize(data.referenceRange, contentWidth), margin, y);
    y += 12;
  }

  doc.setDrawColor(220, 220, 220);
  doc.line(margin, 272, pageWidth - margin, 272);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(120, 120, 120);
  doc.text(
    data.footerNote || "Verified laboratory report — valid with authorized facility stamp.",
    pageWidth / 2,
    278,
    { align: "center" }
  );

  const safeTest = data.testName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  doc.save(`Lab-Report-${safeTest || "result"}.pdf`);
}
