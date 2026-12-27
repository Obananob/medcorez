import { format } from "date-fns";
import { jsPDF } from "jspdf";
import { addLogoToPdf, hexToRgbTuple, loadLogoDataUrl } from "@/utils/pdfBranding";

interface Vital {
  temperature: number | null;
  blood_pressure_systolic: number | null;
  blood_pressure_diastolic: number | null;
  heart_rate: number | null;
  weight_kg: number | null;
  height_cm: number | null;
}

interface Visit {
  id: string;
  appointment_date: string;
  reason_for_visit: string | null;
  diagnosis: string | null;
  status: string | null;
  consultation_fee: number | null;
  doctor_notes: string | null;
  vitals: Vital[];
}

interface Patient {
  first_name: string;
  last_name: string;
  medical_record_number: string | null;
  dob: string | null;
  gender: string | null;
  phone: string | null;
  emergency_contact: string | null;
  allergies: string | null;
  created_at: string;
}

export interface HospitalPDFBranding {
  name?: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  logoUrl?: string | null;
  primaryColor?: string | null;
  licenseNumber?: string | null;
  footerNote?: string | null;
  showPoweredBy?: boolean;
}

const calculateBMI = (weight: number | null, height: number | null): string | null => {
  if (!weight || !height) return null;
  const heightM = height / 100;
  return (weight / (heightM * heightM)).toFixed(1);
};

const getStatusLabel = (status: string | null): string => {
  switch (status) {
    case "completed": return "Completed";
    case "in_progress": return "In Progress";
    case "triaged": return "Triaged";
    case "waiting": return "Waiting";
    case "cancelled": return "Cancelled";
    default: return "Scheduled";
  }
};

export const generatePatientPDF = async (
  patient: Patient,
  medicalHistory: Visit[],
  organizationOrName?: string | HospitalPDFBranding
) => {
  const branding: HospitalPDFBranding =
    typeof organizationOrName === "string"
      ? { name: organizationOrName }
      : organizationOrName || {};

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const [r, g, b] = hexToRgbTuple(branding.primaryColor);
  const pageWidth = 210;
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  const ensureSpace = (needed: number) => {
    if (y + needed > 275) {
      doc.addPage();
      y = 18;
    }
  };

  // Header
  const logoData = await loadLogoDataUrl(branding.logoUrl);
  let textStartX = margin;
  if (logoData && addLogoToPdf(doc, logoData, margin, y, 16)) {
    textStartX = margin + 20;
  }

  if (branding.name) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(30, 30, 30);
    doc.text(branding.name, textStartX, y + 4);
  }

  const contactLine = [
    branding.address ? branding.address.replace(/\n/g, ", ") : "",
    branding.phone ? `Tel: ${branding.phone}` : "",
    branding.email || "",
    branding.licenseNumber ? `Lic: ${branding.licenseNumber}` : "",
  ]
    .filter(Boolean)
    .join(" | ");

  if (contactLine) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    const contactLines = doc.splitTextToSize(contactLine, pageWidth - margin - textStartX);
    doc.text(contactLines, textStartX, y + 8.5);
  }

  y += 18;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(r, g, b);
  doc.text("Patient Medical History", margin, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(110, 110, 110);
  doc.text(
    `Generated on ${format(new Date(), "MMMM d, yyyy 'at' h:mm a")}`,
    pageWidth - margin,
    y,
    { align: "right" }
  );

  y += 4;
  doc.setDrawColor(r, g, b);
  doc.setLineWidth(0.8);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  const age = patient.dob
    ? Math.floor((new Date().getTime() - new Date(patient.dob).getTime()) / (365.25 * 24 * 60 * 60 * 1000))
    : null;

  // Two-column patient summary card
  doc.setFillColor(248, 249, 250);
  doc.setDrawColor(225, 228, 232);
  doc.roundedRect(margin, y, contentWidth, 42, 2, 2, "FD");

  const col1X = margin + 4;
  const col2X = margin + contentWidth / 2 + 4;
  let c1Y = y + 7;
  let c2Y = y + 7;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(r, g, b);
  doc.text("PERSONAL INFORMATION", col1X, c1Y);
  doc.text("CONTACT & CLINICAL", col2X, c2Y);
  c1Y += 6;
  c2Y += 6;

  const drawKv = (x: number, curY: number, label: string, value: string) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(105, 105, 105);
    doc.text(`${label}:`, x, curY);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 30, 30);
    doc.text(value, x + 28, curY);
  };

  drawKv(col1X, c1Y, "Full Name", `${patient.first_name} ${patient.last_name}`);
  c1Y += 5.5;
  drawKv(col1X, c1Y, "MRN", patient.medical_record_number || "-");
  c1Y += 5.5;
  drawKv(col1X, c1Y, "DOB / Age", `${patient.dob ? format(new Date(patient.dob), "MMM d, yyyy") : "-"} (${age !== null ? `${age} yrs` : "-"})`);
  c1Y += 5.5;
  drawKv(col1X, c1Y, "Gender", patient.gender ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1) : "-");

  drawKv(col2X, c2Y, "Phone", patient.phone || "-");
  c2Y += 5.5;
  drawKv(col2X, c2Y, "Emergency", patient.emergency_contact || "-");
  c2Y += 5.5;
  drawKv(col2X, c2Y, "Allergies", (patient.allergies || "None recorded").slice(0, 34));
  c2Y += 5.5;
  drawKv(col2X, c2Y, "Total Visits", `${medicalHistory.length}`);

  y += 50;

  // Visit History
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(r, g, b);
  doc.text("Visit History", margin, y);
  y += 3;
  doc.setDrawColor(230, 230, 230);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  if (medicalHistory.length === 0) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(10);
    doc.setTextColor(120, 120, 120);
    doc.text("No medical history recorded yet.", pageWidth / 2, y + 10, { align: "center" });
    y += 20;
  } else {
    for (const visit of medicalHistory) {
      const vitals = visit.vitals?.[0];
      const bmi = vitals ? calculateBMI(vitals.weight_kg, vitals.height_cm) : null;
      const reasonLines = visit.reason_for_visit ? doc.splitTextToSize(`Reason: ${visit.reason_for_visit}`, contentWidth - 8) : [];
      const diagLines = visit.diagnosis ? doc.splitTextToSize(`Diagnosis: ${visit.diagnosis}`, contentWidth - 10) : [];
      const noteLines = visit.doctor_notes ? doc.splitTextToSize(`Notes: ${visit.doctor_notes}`, contentWidth - 8) : [];
      const boxHeight =
        12 +
        reasonLines.length * 4.5 +
        (diagLines.length ? diagLines.length * 4.5 + 4 : 0) +
        noteLines.length * 4.5 +
        (vitals ? 12 : 0);

      ensureSpace(boxHeight + 6);

      doc.setDrawColor(220, 224, 230);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin, y, contentWidth, boxHeight, 2, 2, "FD");

      let vy = y + 6;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(35, 35, 35);
      doc.text(format(new Date(visit.appointment_date), "MMMM d, yyyy 'at' h:mm a"), margin + 4, vy);

      doc.setFontSize(8);
      doc.setTextColor(r, g, b);
      doc.text(getStatusLabel(visit.status).toUpperCase(), pageWidth - margin - 4, vy, { align: "right" });
      vy += 5;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(60, 60, 60);
      if (reasonLines.length) {
        doc.text(reasonLines, margin + 4, vy);
        vy += reasonLines.length * 4.5;
      }
      if (diagLines.length) {
        doc.setFillColor(238, 244, 251);
        doc.rect(margin + 4, vy - 3, contentWidth - 8, diagLines.length * 4.5 + 2, "F");
        doc.setFont("helvetica", "bold");
        doc.setTextColor(25, 25, 25);
        doc.text(diagLines, margin + 6, vy + 0.5);
        vy += diagLines.length * 4.5 + 4;
      }
      if (noteLines.length) {
        doc.setFont("helvetica", "normal");
        doc.setTextColor(60, 60, 60);
        doc.text(noteLines, margin + 4, vy);
        vy += noteLines.length * 4.5;
      }
      if (vitals) {
        const vitalParts = [
          vitals.temperature ? `Temp: ${vitals.temperature}C` : "",
          vitals.blood_pressure_systolic || vitals.blood_pressure_diastolic
            ? `BP: ${vitals.blood_pressure_systolic || "-"}/${vitals.blood_pressure_diastolic || "-"} mmHg`
            : "",
          vitals.heart_rate ? `PR: ${vitals.heart_rate} bpm` : "",
          vitals.weight_kg ? `Wt: ${vitals.weight_kg} kg` : "",
          vitals.height_cm ? `Ht: ${vitals.height_cm} cm` : "",
          bmi ? `BMI: ${bmi}` : "",
        ].filter(Boolean);

        if (vitalParts.length > 0) {
          doc.setFont("helvetica", "bold");
          doc.setFontSize(8);
          doc.setTextColor(80, 80, 80);
          doc.text(vitalParts.join("  |  "), margin + 4, vy + 2);
        }
      }

      y += boxHeight + 5;
    }
  }

  // Footer
  ensureSpace(16);
  doc.setDrawColor(220, 220, 220);
  doc.line(margin, y + 2, pageWidth - margin, y + 2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(120, 120, 120);
  const footerLines = doc.splitTextToSize(
    branding.footerNote || "This document is confidential and intended for authorized medical personnel only.",
    contentWidth
  );
  doc.text(footerLines, pageWidth / 2, y + 7, { align: "center" });
  if (branding.showPoweredBy) {
    doc.text("Powered by MedCore", pageWidth / 2, y + 7 + footerLines.length * 3.5, { align: "center" });
  }

  const safeName = `${patient.first_name}-${patient.last_name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  doc.save(`Medical-History-${safeName || "patient"}.pdf`);
};
