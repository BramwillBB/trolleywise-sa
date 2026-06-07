// Price-ticket OCR using Tesseract.js (free, runs entirely in the browser).
// The library is lazy-loaded from a CDN the first time it's needed, then cached
// by the service worker so it works offline afterwards. No API, no cost.

const TESSERACT_CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
let _loading = null;

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve();
  if (_loading) return _loading;
  _loading = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = TESSERACT_CDN;
    s.onload = () => resolve();
    s.onerror = () => { _loading = null; reject(new Error("Couldn't load the OCR library — check your connection the first time.")); };
    document.head.appendChild(s);
  });
  return _loading;
}

// Pull the most likely shelf price out of raw OCR text.
// Handles "R34.99", "R 34,99", "34.99", and bare numbers. Exported for testing.
export function parsePrice(text) {
  if (!text) return null;
  const cleaned = text.replace(/[Rr]/g, " ");
  // Prefer values written with two decimal places (real prices almost always are).
  const decimals = [...cleaned.matchAll(/(\d{1,4})[.,](\d{2})(?!\d)/g)]
    .map((m) => parseFloat(m[1] + "." + m[2]))
    .filter((n) => n > 0 && n < 100000);
  if (decimals.length) return Math.max(...decimals); // main price is usually the largest
  // Fallback: a bare integer (e.g. a round "R 25").
  const ints = [...cleaned.matchAll(/\b(\d{1,4})\b/g)]
    .map((m) => parseInt(m[1], 10))
    .filter((n) => n > 0 && n < 100000);
  return ints.length ? Math.max(...ints) : null;
}

// Run OCR on a canvas/image/video frame. onProgress(0..1) is optional.
export async function recognizePrice(source, onProgress) {
  await loadTesseract();
  const worker = await Tesseract.createWorker("eng", 1, {
    logger: (m) => {
      if (onProgress && m.status === "recognizing text") onProgress(m.progress);
    },
  });
  try {
    await worker.setParameters({ tessedit_char_whitelist: "0123456789.,Rr " });
    const { data } = await worker.recognize(source);
    return { raw: data.text, price: parsePrice(data.text) };
  } finally {
    await worker.terminate();
  }
}
