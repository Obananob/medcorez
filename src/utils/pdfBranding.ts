import { jsPDF } from "jspdf";

export function hexToRgbTuple(hex?: string | null): [number, number, number] {
  if (!hex || !/^#[0-9A-Fa-f]{6}$/.test(hex)) {
    return [46, 117, 182]; // Default MedCore blue #2E75B6
  }
  const clean = hex.slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * Safely loads a logo URL (or base64 data URL) into an HTMLImageElement for jsPDF.
 * Returns null if offline/CORS-blocked so PDF generation never fails.
 */
export async function loadLogoDataUrl(url?: string | null): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("data:image/")) return url;

  try {
    const response = await fetch(url, { mode: "cors" });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function addLogoToPdf(
  doc: jsPDF,
  dataUrl: string | null,
  x: number,
  y: number,
  size: number
): boolean {
  if (!dataUrl) return false;
  try {
    const format = dataUrl.includes("image/png") ? "PNG" : "JPEG";
    doc.addImage(dataUrl, format, x, y, size, size, undefined, "FAST");
    return true;
  } catch {
    return false;
  }
}

/**
 * Format currency safely for built-in jsPDF Helvetica font (which doesn't include ₦ glyph).
 */
export function pdfCurrency(symbol: string, amount: number): string {
  const safeSymbol = symbol === "₦" ? "NGN " : symbol === "₵" ? "GHS " : symbol === "₹" ? "INR " : symbol;
  return `${safeSymbol}${Number(amount || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
