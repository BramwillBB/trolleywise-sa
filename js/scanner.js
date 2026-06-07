// Barcode scanning via the native BarcodeDetector API (built into Android Chrome
// and others). No external library, no cost. Falls back gracefully when missing.

export function barcodeSupported() {
  return "BarcodeDetector" in window;
}

// Opens the camera, scans for a barcode, resolves with the raw value (string).
// Caller supplies a <video> element and a stop signal. Returns { stop, result }.
export function startScan(videoEl, { onResult, onError } = {}) {
  let stream = null;
  let raf = null;
  let stopped = false;
  let detector = null;

  async function run() {
    try {
      if (!barcodeSupported()) {
        throw new Error("unsupported");
      }
      detector = new BarcodeDetector({
        formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf"],
      });
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      videoEl.srcObject = stream;
      await videoEl.play();
      tick();
    } catch (err) {
      if (onError) onError(err);
    }
  }

  async function tick() {
    if (stopped) return;
    try {
      const codes = await detector.detect(videoEl);
      if (codes && codes.length) {
        const value = codes[0].rawValue;
        if (value) {
          stop();
          if (onResult) onResult(value);
          return;
        }
      }
    } catch (_) { /* transient detect errors are fine, keep trying */ }
    raf = requestAnimationFrame(tick);
  }

  function stop() {
    stopped = true;
    if (raf) cancelAnimationFrame(raf);
    if (stream) stream.getTracks().forEach((t) => t.stop());
    if (videoEl) videoEl.srcObject = null;
  }

  run();
  return { stop };
}
