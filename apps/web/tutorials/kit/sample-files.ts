// Sample files for the tutorials that upload something (an ID document, a photo). Drawn on a canvas in the recorded page,
// so no real document is ever shown: every sample says "SAMPLE" and uses the demo guest's fictional details.
import type { Page } from '@playwright/test';

export interface SampleFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** A drawn sample photo (JPEG, 1200 × 800) for the website builder: hills, sky, and a building, with a caption. */
export async function samplePhoto(page: Page, caption: string, fileName: string, hue = 150): Promise<SampleFile> {
  const dataUrl = await page.evaluate(
    ([text, h]) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 800;
      const ctx = canvas.getContext('2d')!;
      const sky = ctx.createLinearGradient(0, 0, 0, 500);
      sky.addColorStop(0, `hsl(${Number(h) + 50}, 70%, 75%)`);
      sky.addColorStop(1, '#fdf6e3');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 1200, 800);
      ctx.fillStyle = `hsl(${h}, 45%, 35%)`;
      ctx.beginPath();
      ctx.moveTo(0, 520);
      for (let x = 0; x <= 1200; x += 100) ctx.lineTo(x, 430 + Math.sin(x / 140) * 70);
      ctx.lineTo(1200, 800);
      ctx.lineTo(0, 800);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(420, 380, 360, 220);
      ctx.fillStyle = '#7c2d12';
      ctx.beginPath();
      ctx.moveTo(400, 390);
      ctx.lineTo(600, 290);
      ctx.lineTo(800, 390);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      for (let i = 0; i < 4; i += 1) ctx.fillRect(450 + i * 80, 430, 50, 60);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
      ctx.fillRect(0, 700, 1200, 100);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 44px sans-serif';
      ctx.fillText(String(text), 40, 765);
      return canvas.toDataURL('image/jpeg', 0.88);
    },
    [caption, hue] as const,
  );
  return { name: fileName, mimeType: 'image/jpeg', buffer: Buffer.from(dataUrl.split(',')[1]!, 'base64') };
}

/** A fictional ID card image (JPEG) for a demo guest, clearly marked SAMPLE. */
export async function sampleIdCard(page: Page, guestName: string, fileName = 'id-card-front.jpg'): Promise<SampleFile> {
  const dataUrl = await page.evaluate((name) => {
    const canvas = document.createElement('canvas');
    canvas.width = 856;
    canvas.height = 540;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#eef6f1';
    ctx.fillRect(0, 0, 856, 540);
    ctx.fillStyle = '#047857';
    ctx.fillRect(0, 0, 856, 90);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText('SAMPLE ID CARD', 32, 60);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(40, 130, 200, 250);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillText(name, 280, 180);
    ctx.font = '28px sans-serif';
    ctx.fillText('ID number: 9999 0000 0000', 280, 240);
    ctx.fillText('For demonstration only', 280, 300);
    ctx.save();
    ctx.translate(428, 300);
    ctx.rotate(-0.35);
    ctx.fillStyle = 'rgba(220, 38, 38, 0.35)';
    ctx.font = 'bold 110px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SAMPLE', 0, 0);
    ctx.restore();
    return canvas.toDataURL('image/jpeg', 0.9);
  }, guestName);
  return { name: fileName, mimeType: 'image/jpeg', buffer: Buffer.from(dataUrl.split(',')[1]!, 'base64') };
}
