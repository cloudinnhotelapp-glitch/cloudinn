// The small picture WhatsApp shows as the offer link's preview (owner request 2026-12-07: "link preview, the closest thing
// to an attached picture"). WhatsApp skips previews of large pictures, so the browser draws the offer image again as a JPG
// about 1000 px wide (white behind transparent parts) and lowers the quality until it is small, then saves it with the
// offer. Without it the offer's page offers the full image instead.
import { OFFER_PREVIEW_MAX_BYTES } from '@hms/shared';
import { apiUpload } from '@/lib/api-client';

const MAX_SIDE = 1000;
// Aimed for: comfortably under the size WhatsApp's preview fetcher accepts.
const TARGET_BYTES = 250 * 1024;

// The JPG copy, or null when this browser cannot draw it.
export async function makeLinkPreview(image: Blob): Promise<Blob | null> {
  const bitmap = await createImageBitmap(image);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  let best: Blob | null = null;
  for (const quality of [0.85, 0.75, 0.65, 0.55, 0.45]) {
    best = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!best || best.size <= TARGET_BYTES) break;
  }
  return best && best.size <= OFFER_PREVIEW_MAX_BYTES ? best : null;
}

// Makes and saves the preview of a just-saved offer; false when it could not (the full image is used then).
export async function saveLinkPreview(offerId: string, image: Blob): Promise<boolean> {
  try {
    const preview = await makeLinkPreview(image);
    if (!preview) return false;
    const form = new FormData();
    form.set('image', new File([preview], 'preview.jpg', { type: 'image/jpeg' }));
    await apiUpload<void>(`/offers/${offerId}/preview`, form, undefined, 'PUT');
    return true;
  } catch {
    return false;
  }
}
