// Slip rendering + download (PNG / PDF, never HTML).
//
// The slip is drawn on a canvas so the downloaded file looks like the
// on-screen slip in all three languages. PDF is a minimal hand-built file
// embedding the canvas as a JPEG — no extra dependency needed.

import { encodeQr } from "./qr";

export interface SlipData {
  kind: "request" | "donation";
  title: string;
  referenceLabel: string;
  reference: string; // token (SS-####) or donation code (DON-####)
  rows: { label: string; value: string }[];
  footer: string;
  rtl: boolean;
}

const W = 900;
const H = 1180;

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [text];
}

async function renderSlipCanvas(slip: SlipData): Promise<HTMLCanvasElement> {
  try {
    await document.fonts.ready;
  } catch {
    // Fall back to system fonts.
  }
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");

  const nastaliq = '"Noto Naskh Arabic","Noto Nastaliq Urdu",serif';
  const bodyFont = slip.rtl ? nastaliq : '"Bricolage Grotesque","Plus Jakarta Sans",sans-serif';
  const sansFont = slip.rtl ? nastaliq : '"Plus Jakarta Sans",system-ui,sans-serif';

  // Paper
  ctx.fillStyle = "#FBF6E9";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#14532D";
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, W - 36, H - 36);

  // Header band
  ctx.fillStyle = "#0E3B24";
  ctx.fillRect(18, 18, W - 36, 170);
  ctx.fillStyle = "#F5EFE0";
  ctx.textAlign = "center";
  ctx.direction = "ltr";
  ctx.font = `bold 64px ${bodyFont}`;
  ctx.fillText("Safar Saathi", W / 2, 105);
  ctx.font = `34px ${sansFont}`;
  ctx.fillStyle = "#A8C3B2";
  ctx.fillText(
    slip.rtl ? "سفر ساتھی" : "Ration help for Karachi families",
    W / 2,
    158,
  );

  // Title
  ctx.direction = slip.rtl ? "rtl" : "ltr";
  ctx.fillStyle = "#14532D";
  ctx.font = `bold 52px ${bodyFont}`;
  ctx.fillText(slip.title, W / 2, 275);

  // Reference box (token / donation code — the only identifier on the slip)
  const boxY = 320;
  ctx.fillStyle = slip.kind === "donation" ? "#FDF0E2" : "#E4F2E8";
  ctx.strokeStyle = slip.kind === "donation" ? "#D97706" : "#1E7A46";
  ctx.lineWidth = 3;
  const boxX = 90;
  const boxW = W - 180;
  const boxH = 190;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 24);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#3F5A48";
  ctx.font = `34px ${sansFont}`;
  ctx.direction = slip.rtl ? "rtl" : "ltr";
  ctx.fillText(slip.referenceLabel, slip.rtl ? W / 2 + 95 : W / 2 - 95, boxY + 62);
  ctx.direction = "ltr";
  ctx.fillStyle = "#0E3B24";
  ctx.font = "bold 84px ui-monospace,Menlo,Consolas,monospace";
  const textCenterX = slip.rtl ? W / 2 + 95 : W / 2 - 95;
  ctx.fillText(slip.reference, textCenterX, boxY + 160);

  // QR code encoding only the token / donation code.
  try {
    const modules = encodeQr(slip.reference);
    const qrSize = 164;
    const quiet = 4;
    const cell = qrSize / (modules.length + quiet * 2);
    const qrX = slip.rtl ? boxX + 18 : boxX + boxW - qrSize - 18;
    const qrY = boxY + (boxH - qrSize) / 2;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(qrX, qrY, qrSize, qrSize);
    ctx.fillStyle = "#0E3B24";
    modules.forEach((row, y) => {
      row.forEach((dark, x) => {
        if (dark) {
          ctx.fillRect(
            qrX + (x + quiet) * cell,
            qrY + (y + quiet) * cell,
            Math.ceil(cell),
            Math.ceil(cell),
          );
        }
      });
    });
  } catch {
    // Reference text remains on the slip even if QR encoding fails.
  }

  // Detail rows
  let y = boxY + boxH + 85;
  const labelX = slip.rtl ? W - 90 : 90;
  const valueX = slip.rtl ? 90 : W - 90;
  for (const row of slip.rows) {
    ctx.direction = slip.rtl ? "rtl" : "ltr";
    ctx.textAlign = slip.rtl ? "right" : "left";
    ctx.fillStyle = "#5B7263";
    ctx.font = `34px ${sansFont}`;
    ctx.fillText(row.label, labelX, y);
    ctx.textAlign = slip.rtl ? "left" : "right";
    ctx.fillStyle = "#14261B";
    ctx.font = `bold 38px ${sansFont}`;
    // Keep phone numbers / codes left-to-right readable.
    if (/^[0-9+\- ]+$/.test(row.value)) ctx.direction = "ltr";
    ctx.fillText(row.value, valueX, y);
    y += 30;
    ctx.strokeStyle = "#D9E2D5";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(90, y);
    ctx.lineTo(W - 90, y);
    ctx.stroke();
    y += 58;
  }

  // Footer note
  ctx.direction = slip.rtl ? "rtl" : "ltr";
  ctx.textAlign = "center";
  ctx.fillStyle = "#3F5A48";
  ctx.font = `34px ${sansFont}`;
  const footerLines = wrapText(ctx, slip.footer, W - 200);
  let fy = Math.max(y + 30, H - 150);
  for (const line of footerLines.slice(0, 3)) {
    ctx.fillText(line, W / 2, fy);
    fy += 52;
  }
  return canvas;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function downloadSlipPng(slip: SlipData): Promise<void> {
  const canvas = await renderSlipCanvas(slip);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("png failed");
  downloadBlob(blob, `safar-saathi-${slip.reference}.png`);
}

/** Minimal PDF embedding the slip canvas as a JPEG image. */
export async function downloadSlipPdf(slip: SlipData): Promise<void> {
  const canvas = await renderSlipCanvas(slip);
  const jpegBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  if (!jpegBlob) throw new Error("jpeg failed");
  const jpeg = new Uint8Array(await jpegBlob.arrayBuffer());

  const pageW = 450;
  const pageH = Math.round((pageW * H) / W);
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    parts.push(bytes);
    length += bytes.length;
  };
  const obj = (id: number, body: string) => {
    offsets[id] = length;
    push(`${id} 0 obj\n${body}\nendobj\n`);
  };

  push("%PDF-1.4\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
      `/Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>`,
  );
  offsets[4] = length;
  push(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode ` +
      `/Length ${jpeg.length} >>\nstream\n`,
  );
  push(jpeg);
  push("\nendstream\nendobj\n");
  const content = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im1 Do\nQ\n`;
  obj(5, `<< /Length ${content.length} >>\nstream\n${content}endstream`);

  const xrefAt = length;
  let xref = "xref\n0 6\n0000000000 65535 f \n";
  for (let id = 1; id <= 5; id++) {
    xref += `${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  push(xref);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const pdf = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    pdf.set(part, at);
    at += part.length;
  }
  downloadBlob(
    new Blob([pdf.buffer as ArrayBuffer], { type: "application/pdf" }),
    `safar-saathi-${slip.reference}.pdf`,
  );
}
