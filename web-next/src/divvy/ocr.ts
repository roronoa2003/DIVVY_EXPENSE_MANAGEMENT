// Browser-side OCR for bills (Tesseract.js, self-hosted under /tesseract). Images never leave the device.

export type OcrProgress = { status: string; progress: number };

/** Orientation-correct, resize to an OCR-friendly resolution, grayscale and stretch contrast. */
export async function preprocess(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const long = Math.max(bitmap.width, bitmap.height);
  // Tesseract likes ~300 dpi text: upscale small photos, downscale huge ones.
  const scale = long > 2400 ? 2400 / long : long < 1400 ? 1400 / long : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) {
    const g = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
    px[i] = px[i + 1] = px[i + 2] = g;
    hist[g | 0] += 1;
  }
  // contrast stretch between the 2nd and 98th percentiles
  const total = px.length / 4;
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < total * 0.02; lo += 1);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < total * 0.02; hi -= 1);
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < px.length; i += 4) {
    const v = Math.min(255, Math.max(0, ((px[i] - lo) * 255) / range));
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

const STATUS: Record<string, string> = {
  'loading tesseract core': 'Loading OCR engine',
  'initializing tesseract': 'Starting OCR engine',
  'loading language traineddata': 'Loading English model',
  'initializing api': 'Preparing',
  'recognizing text': 'Reading the bill',
};

/** Money-looking tokens, e.g. 12.80 or 1,234.50 — used to judge OCR quality on bills. */
export const countPrices = (text: string) => (text.match(/\d{1,3}(?:,\d{3})*[.,]\d{2}\b/g) ?? []).length;

export async function recognizeBill(file: Blob, onProgress?: (p: OcrProgress) => void) {
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: '/tesseract/worker.min.js',
    corePath: '/tesseract/core',
    langPath: '/tesseract/lang',
    logger: (m: { status: string; progress: number }) =>
      onProgress?.({ status: STATUS[m.status] ?? m.status, progress: m.progress ?? 0 }),
  });
  try {
    const canvas = await preprocess(file);
    // PSM 6 (uniform block) keeps right-aligned price columns on the same line as the item;
    // in testing it read 8/10 prices on a sample bill vs 0-4 for auto / single-column / sparse modes.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: '1' });
    let { data } = await worker.recognize(canvas);
    if (countPrices(data.text) < 3) {
      // unusual layouts: retry as a single column and keep whichever read more prices
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN });
      const second = (await worker.recognize(canvas)).data;
      if (countPrices(second.text) > countPrices(data.text)) data = second;
    }
    return { text: data.text.trim(), confidence: Math.round(data.confidence) };
  } finally {
    await worker.terminate();
  }
}

// ---------------------------------------------------------------------- exact-cent splitting
// Mirrors receipts.split_cents on the API so client edits always pass server validation.

export function splitCents(total: number, userIds: number[], weights?: Map<number, number>) {
  const ids = [...userIds].sort((a, b) => a - b);
  const units = Math.round(total * 100);
  const wsum = weights ? ids.reduce((s, i) => s + (weights.get(i) ?? 0), 0) : 0;
  const raw = ids.map((i) => (weights && wsum > 0 ? (units * (weights.get(i) ?? 0)) / wsum : units / ids.length));
  const base = raw.map((r) => Math.floor(r + 1e-9));
  const order = ids.map((_, k) => k).sort((a, b) => raw[b] - base[b] - (raw[a] - base[a]) || a - b);
  for (const k of order.slice(0, units - base.reduce((s, b) => s + b, 0))) base[k] += 1;
  const out = new Map<number, number>();
  ids.forEach((id, k) => base[k] > 0 && out.set(id, base[k] / 100));
  return out;
}
