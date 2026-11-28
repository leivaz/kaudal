const SAFE_RECEIPT_DATA_URL_RE =
  /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function sanitizeSafeImageDataUrl(
  value: unknown,
  maxLength = 140_000
): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) return undefined;
  return SAFE_RECEIPT_DATA_URL_RE.test(trimmed) ? trimmed : undefined;
}

/**
 * Compresses an uploaded receipt image in the browser using Canvas
 * so it stays compact (~40–100 KB JPEG Data URL) for fast sync and offline use.
 */
export async function compressReceiptImage(
  file: File,
  maxDimension = 820,
  maxDataUrlLength = 125_000
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona una imagen válida (JPG, PNG o WebP).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Imagen no soportada o dañada.'));
    el.src = rawDataUrl;
  });

  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;
  const initialScale = Math.min(1, maxDimension / Math.max(srcW, srcH));

  const tryEncode = (scale: number, quality: number): string => {
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Tu navegador no permite procesar imágenes.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  };

  const attempts: Array<[number, number]> = [
    [initialScale, 0.7],
    [initialScale, 0.54],
    [initialScale * 0.8, 0.48],
    [initialScale * 0.65, 0.4],
    [initialScale * 0.5, 0.35],
  ];

  let latest = '';
  for (const [scale, q] of attempts) {
    latest = tryEncode(scale, q);
    if (latest.length <= maxDataUrlLength) {
      return latest;
    }
  }

  if (latest.length > 138_000) {
    throw new Error(
      'La imagen sigue siendo demasiado pesada tras comprimir. Usa una captura más pequeña.'
    );
  }
  return latest;
}
