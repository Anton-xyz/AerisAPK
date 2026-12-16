import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const MANUAL_BOOK_PDF_URL = '/docs/Manual-Book-AERIS.pdf';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function downloadManualBookPdf(pdfUrl = MANUAL_BOOK_PDF_URL): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const res = await fetch(pdfUrl);
    if (!res.ok) {
      throw new Error('File Manual Book PDF belum tersedia.');
    }
    const buffer = await res.arrayBuffer();
    const base64Data = arrayBufferToBase64(buffer);
    const written = await Filesystem.writeFile({
      path: 'Manual-Book-AERIS.pdf',
      data: base64Data,
      directory: Directory.Cache,
    });
    await Share.share({
      title: 'Manual Book AERIS',
      url: written.uri,
    });
    return;
  }

  const a = document.createElement('a');
  a.href = pdfUrl;
  a.download = 'Manual-Book-AERIS.pdf';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
