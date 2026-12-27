import { format } from "date-fns";
import { escapeHtml } from "@/utils/htmlEscape";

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

export const generateReceipt = (data: ReceiptData) => {
  const formattedAmount = `${data.currencySymbol}${data.amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  const formattedDate = format(data.date, "MMMM d, yyyy • h:mm a");
  const accentColor = data.primaryColor && /^#[0-9A-Fa-f]{6}$/.test(data.primaryColor)
    ? data.primaryColor
    : "#2E75B6";

  const safeAddress = data.hospitalAddress
    ? escapeHtml(data.hospitalAddress).replace(/\n/g, "<br>")
    : "";

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <title>Receipt - ${escapeHtml(data.invoiceId)}</title>
      <style>
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }
        body {
          font-family: 'Courier New', monospace;
          padding: 20px;
          max-width: 320px;
          margin: 0 auto;
          background: #fff;
          color: #111;
        }
        .header {
          text-align: center;
          border-bottom: 2px dashed ${accentColor};
          padding-bottom: 15px;
          margin-bottom: 15px;
        }
        .logo {
          max-width: 72px;
          max-height: 72px;
          object-fit: contain;
          margin: 0 auto 10px;
          display: block;
        }
        .hospital-name {
          font-size: 18px;
          font-weight: bold;
          text-transform: uppercase;
          color: ${accentColor};
          margin-bottom: 5px;
        }
        .hospital-info {
          font-size: 11px;
          color: #555;
          line-height: 1.4;
        }
        .receipt-title {
          text-align: center;
          font-size: 13px;
          font-weight: bold;
          margin: 15px 0;
          padding: 6px;
          background: #f0f4f8;
          border-left: 3px solid ${accentColor};
          border-right: 3px solid ${accentColor};
        }
        .pending-sync {
          text-align: center;
          font-size: 10px;
          font-weight: bold;
          color: #92400e;
          background: #fef3c7;
          border: 1px dashed #d97706;
          padding: 5px;
          margin-bottom: 12px;
        }
        .row {
          display: flex;
          justify-content: space-between;
          margin-bottom: 8px;
          font-size: 12px;
          gap: 8px;
        }
        .label {
          color: #555;
        }
        .value {
          font-weight: bold;
          text-align: right;
        }
        .divider {
          border-top: 1px dashed #999;
          margin: 15px 0;
        }
        .total-row {
          display: flex;
          justify-content: space-between;
          font-size: 16px;
          font-weight: bold;
          padding: 10px 0;
          border-top: 2px solid ${accentColor};
          border-bottom: 2px solid ${accentColor};
          margin: 15px 0;
        }
        .status {
          text-align: center;
          padding: 8px;
          margin: 15px 0;
          font-weight: bold;
          font-size: 13px;
        }
        .status.paid {
          background: #d4edda;
          color: #155724;
          border: 1px solid #c3e6cb;
        }
        .status.unpaid {
          background: #fff3cd;
          color: #856404;
          border: 1px solid #ffeeba;
        }
        .footer {
          text-align: center;
          font-size: 10px;
          color: #666;
          margin-top: 20px;
          padding-top: 15px;
          border-top: 1px dashed #999;
          line-height: 1.5;
        }
        .thank-you {
          font-size: 11px;
          font-weight: bold;
          margin-bottom: 5px;
          color: #333;
        }
      </style>
    </head>
    <body>
      <div class="header">
        ${data.hospitalLogoUrl ? `<img class="logo" src="${escapeHtml(data.hospitalLogoUrl)}" alt="Hospital Logo" />` : ""}
        <div class="hospital-name">${escapeHtml(data.hospitalName)}</div>
        <div class="hospital-info">
          ${safeAddress}
          ${data.hospitalPhone ? `<br>Tel: ${escapeHtml(data.hospitalPhone)}` : ""}
          ${data.licenseNumber ? `<br>Lic/Reg: ${escapeHtml(data.licenseNumber)}` : ""}
          ${data.taxId ? `<br>TIN/Tax ID: ${escapeHtml(data.taxId)}` : ""}
        </div>
      </div>

      <div class="receipt-title">PAYMENT RECEIPT</div>
      ${data.pendingSync ? `<div class="pending-sync">OFFLINE COPY — PENDING SERVER SYNC</div>` : ""}

      <div class="row">
        <span class="label">Receipt No:</span>
        <span class="value">INV-${escapeHtml(data.invoiceId.slice(0, 8).toUpperCase())}</span>
      </div>
      <div class="row">
        <span class="label">Date:</span>
        <span class="value">${escapeHtml(formattedDate)}</span>
      </div>
      
      <div class="divider"></div>
      
      <div class="row">
        <span class="label">Patient:</span>
        <span class="value">${escapeHtml(data.patientName)}</span>
      </div>
      ${data.patientMRN ? `
      <div class="row">
        <span class="label">MRN:</span>
        <span class="value">${escapeHtml(data.patientMRN)}</span>
      </div>
      ` : ""}

      <div class="total-row">
        <span>TOTAL AMOUNT</span>
        <span>${escapeHtml(formattedAmount)}</span>
      </div>

      <div class="status ${data.status === "paid" ? "paid" : "unpaid"}">
        ${data.status === "paid" ? "✓ PAYMENT RECEIVED" : "⏳ PAYMENT PENDING"}
      </div>

      <div class="footer">
        <div class="thank-you">${escapeHtml(data.footerNote || "Thank you for choosing us!")}</div>
        <div>This is a computer-generated receipt.</div>
        ${data.showPoweredBy ? `<div>Powered by MedCore</div>` : ""}
      </div>
    </body>
    </html>
  `;

  const blob = new Blob([htmlContent], { type: "text/html" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = `Receipt-INV-${data.invoiceId.slice(0, 8).toUpperCase()}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
};
