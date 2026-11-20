import type { AuditImageInput } from '../types/audit.ts';

const MAX_IMAGE_WIDTH = 1280;
const JPEG_QUALITY = 0.8;

function estimateBase64Bytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function optimizeImageViaCanvas(
  file: Blob,
  fileName: string,
): Promise<AuditImageInput> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const srcWidth = img.naturalWidth || img.width;
        const srcHeight = img.naturalHeight || img.height;

        if (!srcWidth || !srcHeight) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Image has invalid dimensions.'));
          return;
        }

        const scale = srcWidth > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / srcWidth : 1;
        const targetWidth = Math.max(1, Math.round(srcWidth * scale));
        const targetHeight = Math.max(1, Math.round(srcHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Could not initialize canvas 2D context.'));
          return;
        }

        // Fill white background before drawing so transparent PNGs convert cleanly to JPEG
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        URL.revokeObjectURL(objectUrl);

        const commaIndex = dataUrl.indexOf(',');
        if (commaIndex === -1) {
          reject(new Error('Failed to encode optimized JPEG image.'));
          return;
        }

        const base64Data = dataUrl.slice(commaIndex + 1);
        const normalizedName = fileName.replace(/\.(png|webp|jpeg|jpg)$/i, '') + '.jpg';

        resolve({
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: normalizedName,
          mimeType: 'image/jpeg',
          data: base64Data,
          previewUrl: dataUrl,
          sizeBytes: estimateBase64Bytes(base64Data),
        });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode uploaded image.'));
    };

    img.src = objectUrl;
  });
}

export function normalizeAuditUrl(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const hostname = parsed.hostname;
    if (!hostname || !hostname.includes('.') || hostname.startsWith('.') || hostname.endsWith('.')) {
      return null;
    }
    const tld = hostname.split('.').pop() ?? '';
    if (tld.length < 2) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
