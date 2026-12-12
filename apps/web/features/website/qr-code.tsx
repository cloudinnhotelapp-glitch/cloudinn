'use client';
// A QR code drawn in the browser (owner request 2026-12-10, All-in-One QR): the All-in-One page's address for the hotel
// to print, and the UPI payment link for guests to scan. Drawn as a PNG (dark modules on white with a quiet border) so it
// can also be downloaded as it is.
/* eslint-disable @next/next/no-img-element -- a generated data: image, nothing for next/image to optimise */
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

// The PNG of a QR code for this text (null while it is being drawn, or when the text cannot be encoded).
export function useQrCode(text: string, size = 512): string | null {
  const [drawn, setDrawn] = useState<{ text: string; url: string | null } | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(text, { errorCorrectionLevel: 'M', margin: 2, width: size, color: { dark: '#111827', light: '#ffffff' } })
      .then((url) => live && setDrawn({ text, url }))
      .catch(() => live && setDrawn({ text, url: null }));
    return () => {
      live = false;
    };
  }, [text, size]);
  return drawn?.text === text ? drawn.url : null;
}

// The QR code as an image, with a "Download" link when asked.
export function QrCode({ text, label, size = 220, className, downloadName, downloadLabel = 'Download QR', testId }: { text: string; label: string; size?: number; className?: string; downloadName?: string; downloadLabel?: string; testId?: string }) {
  const url = useQrCode(text);
  return (
    <figure className={className} style={{ margin: 0 }} data-testid={testId}>
      {url ? <img src={url} alt={label} width={size} height={size} style={{ display: 'block', width: size, height: size, maxWidth: '100%' }} /> : <span role="img" aria-label={label} style={{ display: 'block', width: size, height: size, maxWidth: '100%', background: '#f1f5f9', borderRadius: 12 }} />}
      {downloadName && url && (
        <a href={url} download={downloadName} className="qr-download">
          {downloadLabel}
        </a>
      )}
    </figure>
  );
}
