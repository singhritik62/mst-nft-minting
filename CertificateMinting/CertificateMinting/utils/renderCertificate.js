import qrcodeGenerator from "qrcode-generator";

const CANVAS_WIDTH = 1600;
const CANVAS_HEIGHT = 1131; // A4 landscape ratio

// Draws the QR matrix straight onto an offscreen canvas with fillRect.
// Fully synchronous — no mounted React component, no SVG/Image round-trip, no
// setTimeout guesswork — so there's no chance of capturing a blank/partial
// canvas the way the old React-canvas-mount approach could.
const renderQrToDataUrl = (value, size = 400, margin = 16) => {
  // "M" (not "H") — verificationUrl carries the full certificate payload
  // (~300-500 chars once base64-encoded), which at "H" produces a 110+
  // module grid too dense to reliably scan at the certificate's print size.
  const qr = qrcodeGenerator(0, "M");
  qr.addData(value);
  qr.make();

  const moduleCount = qr.getModuleCount();
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);

  const innerSize = size - margin * 2;
  const moduleSize = innerSize / moduleCount;
  ctx.fillStyle = "#0c0c0c";
  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      if (qr.isDark(row, col)) {
        ctx.fillRect(
          margin + col * moduleSize,
          margin + row * moduleSize,
          Math.ceil(moduleSize),
          Math.ceil(moduleSize)
        );
      }
    }
  }

  return canvas.toDataURL("image/png");
};

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

const drawGeneratedBackground = (ctx, theme) => {
  const gradient = ctx.createLinearGradient(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  gradient.addColorStop(0, theme.secondary);
  gradient.addColorStop(0.75, theme.background);
  gradient.addColorStop(1, theme.background);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // outer border
  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 6;
  ctx.strokeRect(40, 40, CANVAS_WIDTH - 80, CANVAS_HEIGHT - 80);
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 2;
  ctx.strokeRect(58, 58, CANVAS_WIDTH - 116, CANVAS_HEIGHT - 116);

  // corner accents
  ctx.fillStyle = theme.primary;
  [
    [40, 40],
    [CANVAS_WIDTH - 40, 40],
    [40, CANVAS_HEIGHT - 40],
    [CANVAS_WIDTH - 40, CANVAS_HEIGHT - 40]
  ].forEach(([x, y]) => {
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fill();
  });
};

const drawGeneratedTextLayout = (ctx, { participantName, event }) => {
  ctx.textAlign = "center";

  // Organizer
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.font = "600 32px Arial";
  ctx.fillText(event.organizer.toUpperCase(), CANVAS_WIDTH / 2, 160);

  // Title
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 64px Georgia";
  ctx.fillText("Certificate of Participation", CANVAS_WIDTH / 2, 260);

  ctx.strokeStyle = event.theme.primary;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(CANVAS_WIDTH / 2 - 160, 290);
  ctx.lineTo(CANVAS_WIDTH / 2 + 160, 290);
  ctx.stroke();

  // "This certifies that"
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = "28px Arial";
  ctx.fillText("This certifies that", CANVAS_WIDTH / 2, 400);

  // Participant name
  ctx.fillStyle = event.theme.primary;
  ctx.font = "700 72px Georgia";
  ctx.fillText(participantName, CANVAS_WIDTH / 2, 490);

  // Description
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.font = "26px Arial";
  ctx.fillText(`has successfully participated in`, CANVAS_WIDTH / 2, 560);
  ctx.font = "700 38px Arial";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(event.name, CANVAS_WIDTH / 2, 615);

  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = "24px Arial";
  ctx.fillText(`${event.dateLabel}  |  ${event.venue}`, CANVAS_WIDTH / 2, 665);
};

// Templates already print their own title, organizer branding, and
// event/college name — only the participant's name needs to be placed, on
// the blank underline every template reserves for it.
const drawTemplateNameOnly = (ctx, { participantName, canvasWidth, canvasHeight }) => {
  ctx.textAlign = "center";
  ctx.fillStyle = "#8a0000";
  ctx.font = "700 72px Georgia";
  ctx.fillText(participantName, canvasWidth * 0.5, canvasHeight * 0.49);
};

// Layout-driven drawing for templates that declare `templateLayout` in eventsConfig.js
// (positions as fractions of the template size). Only the name, a small QR and the
// certificate ID are drawn; everything else comes from the template as-is.
const fitFont = (ctx, text, fontTpl, maxPx, maxWidth) => {
  let size = Math.round(maxPx);
  do {
    ctx.font = fontTpl.replace("{size}", size);
    size -= 2;
  } while (ctx.measureText(text).width > maxWidth && size > 12);
};

const drawWithLayout = async (ctx, { participantName, certificateId, verificationUrl, layout, width: W, height: H }) => {
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = layout.nameColor || "#8a0a1a";
  fitFont(ctx, participantName, layout.nameFont || "700 {size}px Georgia", (layout.nameSize || 0.042) * W, (layout.nameMaxWidth || 0.54) * W);
  ctx.fillText(participantName, W / 2, layout.nameY * H);

  if (layout.qr && verificationUrl) {
    const size = Math.round(layout.qr.size * W);
    const x = Math.round(layout.qr.x * W);
    const y = Math.round(layout.qr.y * H);
    const pad = Math.round(size * 0.05);
    const qrImg = await loadImage(renderQrToDataUrl(verificationUrl, 600, 0));
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - pad, y - pad, size + pad * 2, size + pad * 2);
    ctx.drawImage(qrImg, x, y, size, size);
    const cx = x + size / 2;
    const s = W / 2000;
    ctx.fillStyle = layout.footerColor || "#333333";
    ctx.font = `${Math.round(12 * s)}px Arial`;
    ctx.fillText("Scan to verify", cx, y + size + 24 * s);
    ctx.font = `700 ${Math.round(13 * s)}px Arial`;
    ctx.fillText(certificateId, cx, y + size + 44 * s);
  }
};

/**
 * Draws the full certificate onto an offscreen canvas and returns it.
 * `templateImageSrc` is optional — when omitted (no admin-uploaded template
 * exists yet) a themed background is generated programmatically and the full
 * title/description text is drawn on top of it. When a template is supplied,
 * it is assumed to already contain the title, organizer branding, and
 * event/college name (per the MST certificate template design), so only the
 * participant's name, a verification QR code, and footer metadata are drawn
 * on top, positioned to avoid the template's printed content.
 */
export const drawCertificate = async ({
  participantName,
  event,
  certificateId,
  tokenId,
  issueDate,
  verificationUrl,
  templateImageSrc
}) => {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");

  let usingTemplate = false;
  if (templateImageSrc) {
    try {
      const img = await loadImage(templateImageSrc);
      // Render at the template's native resolution instead of stretching
      // down to CANVAS_WIDTH/HEIGHT, so text drawn on top stays crisp.
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      usingTemplate = true;
    } catch {
      canvas.width = CANVAS_WIDTH;
      canvas.height = CANVAS_HEIGHT;
      drawGeneratedBackground(ctx, event.theme);
    }
  } else {
    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT;
    drawGeneratedBackground(ctx, event.theme);
  }

  if (usingTemplate && event.templateLayout) {
    await drawWithLayout(ctx, {
      participantName, certificateId, verificationUrl,
      layout: event.templateLayout, width: canvas.width, height: canvas.height
    });
    return canvas;
  }

  if (usingTemplate) {
    drawTemplateNameOnly(ctx, { participantName, canvasWidth: canvas.width, canvasHeight: canvas.height });
  } else {
    drawGeneratedTextLayout(ctx, { participantName, event });
  }

  // QR code — with a white backing plate so it's legible over any background.
  // Placed bottom-left on both templated and generated certificates. Sized
  // generously (not the old ~150-200px) because verificationUrl carries the
  // full certificate payload — a QR that dense needs to print large to
  // actually be scannable by a phone camera; undersized, it decodes fine
  // on-screen but fails every real scan.
  const qrDataUrl = renderQrToDataUrl(verificationUrl, 600);
  const qrSize = usingTemplate ? Math.round(canvas.width * 0.145) : 300;
  const pad = usingTemplate ? Math.round(qrSize * 0.12) : 16;
  const qrX = usingTemplate ? Math.round(canvas.width * 0.06) : 130 + pad;
  const qrY = usingTemplate ? Math.round(canvas.height * 0.68) : canvas.height - 260;
  if (qrDataUrl) {
    const qrImg = await loadImage(qrDataUrl);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "rgba(0,0,0,0.15)";
    ctx.lineWidth = 2;
    ctx.fillRect(qrX - pad, qrY - pad, qrSize + pad * 2, qrSize + pad * 2);
    ctx.strokeRect(qrX - pad, qrY - pad, qrSize + pad * 2, qrSize + pad * 2);
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
    ctx.textAlign = "center";
    ctx.fillStyle = usingTemplate ? "#4a4a4a" : "rgba(255,255,255,0.8)";
    ctx.font = usingTemplate ? "14px Arial" : "18px Arial";
    ctx.fillText("Scan to verify", qrX + qrSize / 2, qrY + qrSize + pad + (usingTemplate ? 18 : 32));
  }

  // Footer meta block
  if (usingTemplate) {
    // Compact single line tucked under the "Scan to verify" caption, same open strip.
    ctx.textAlign = "center";
    ctx.fillStyle = "#4a4a4a";
    ctx.font = "13px Arial";
    const qrCenterX = qrX + qrSize / 2;
    const qrBottom = qrY + qrSize + pad;
    ctx.fillText(`Cert ID: ${certificateId}  |  Token #${tokenId}`, qrCenterX, qrBottom + 36);
  } else {
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.font = "20px Arial";
    const footerX = 130;
    let footerY = canvas.height - 380;
    const lineGap = 34;

    ctx.fillText(`Certificate ID: ${certificateId}`, footerX, footerY);
    footerY += lineGap;
    ctx.fillText(`NFT Token ID: ${tokenId}`, footerX, footerY);
    footerY += lineGap;
    ctx.fillText(`Issued On: ${issueDate}`, footerX, footerY);
    footerY += lineGap;
    ctx.fillText(`Issued By: ${event.organizer}`, footerX, footerY);
  }

  return canvas;
};

export const canvasToPngBlob = (canvas) =>
  new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png", 1));

export const downloadCanvasAsPng = async (canvas, fileName) => {
  const blob = await canvasToPngBlob(canvas);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const downloadCanvasAsPdf = async (canvas, fileName) => {
  const { jsPDF } = await import("jspdf");
  const imgData = canvas.toDataURL("image/png", 1);
  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "px",
    format: [canvas.width, canvas.height]
  });
  pdf.addImage(imgData, "PNG", 0, 0, canvas.width, canvas.height);
  pdf.save(fileName);
};
