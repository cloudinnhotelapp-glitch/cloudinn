// Download and print helpers of the room service QR code (owner request 2026-12-24): PNG (the drawn QR image), a
// one-page A4 PDF made in the browser (no PDF library: the QR is embedded as a JPEG), and a print window.
'use client';

// Turns a PNG data URL into JPEG bytes (white background) with its size.
async function jpegBytes(pngUrl: string): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const image = new Image();
  image.src = pngUrl;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The QR code could not be drawn.'))), 'image/jpeg', 0.95));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}

// Text for a PDF string: plain ASCII with ( ) \ escaped.
function pdfText(value: string): string {
  return value
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/[\\()]/g, (c) => `\\${c}`);
}

/** Builds an A4 PDF with the title, the QR code, and the address under it. */
export async function qrPdf(pngUrl: string, title: string, subtitle: string, url: string): Promise<Blob> {
  const jpeg = await jpegBytes(pngUrl);
  const encoder = new TextEncoder();
  const side = 360;
  const x = (595 - side) / 2;
  const y = 842 - 200 - side;
  const centered = (text: string, size: number, top: number) => {
    // Helvetica is about 0.5 em per character on average; good enough to centre a short line.
    const width = text.length * size * 0.5;
    return `BT /F1 ${size} Tf ${Math.max(36, (595 - width) / 2).toFixed(1)} ${top} Td (${pdfText(text)}) Tj ET\n`;
  };
  const content = `${centered(title, 28, 760)}${centered(subtitle, 14, 730)}q ${side} 0 0 ${side} ${x} ${y} cm /Im1 Do Q\n${centered('Scan to order food to your room', 16, y - 36)}${centered(url, 10, y - 60)}${centered('No payment now: the amount is added to your room bill.', 11, y - 84)}`;
  const parts: (string | Uint8Array)[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: string | (string | Uint8Array)[]) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
    for (const piece of Array.isArray(body) ? body : [body]) push(piece);
    push('\nendobj\n');
  };
  push('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> /XObject << /Im1 5 0 R >> >> /Contents 6 0 R >>');
  object(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  object(5, [`<< /Type /XObject /Subtype /Image /Width ${jpeg.width} /Height ${jpeg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.bytes.length} >>\nstream\n`, jpeg.bytes, '\nendstream']);
  object(6, `<< /Length ${encoder.encode(content).length} >>\nstream\n${content}endstream`);
  const xref = length;
  push(`xref\n0 7\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

/** Saves a blob or data URL as a file. */
export function saveFile(data: Blob | string, fileName: string): void {
  const href = typeof data === 'string' ? data : URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  if (typeof data !== 'string') setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/** Opens a print window with the QR card. */
export function printQr(pngUrl: string, title: string, subtitle: string, url: string): void {
  const win = window.open('', '_blank', 'width=720,height=900');
  if (!win) return;
  const esc = (value: string) => value.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  win.document.write(`<!doctype html><html><head><title>${esc(title)}</title><style>body{font-family:system-ui,sans-serif;text-align:center;padding:40px;color:#111827}h1{margin:0 0 4px;font-size:32px}p{margin:6px 0}img{width:360px;height:360px;margin:24px auto;display:block}.u{font-size:12px;color:#475569;word-break:break-all}</style></head><body><h1>${esc(title)}</h1><p>${esc(subtitle)}</p><img src="${pngUrl}" alt="QR code"><p><strong>Scan to order food to your room</strong></p><p class="u">${esc(url)}</p><p>No payment now: the amount is added to your room bill.</p><script>window.onload=function(){window.print()}</script></body></html>`);
  win.document.close();
}
