// ocr.js — "Auto-detect labels" (stretch goal)
//
// ROLE
// Find text labels in the cropped diagram and return boxes for them.
// The editor only needs detectLabels(canvas) -> [{ x, y, w, h }] in image pixels,
// so everything about OCR stays inside this file.
//
// WHAT GOES HERE (Step 8 in README — build after the main flow works end to end)
// 1. Bundle Tesseract.js inside the extension (extensions can't load code from the web).
// 2. Enlarge the image 2x before recognizing text.
// 3. Use sparse-text mode (page segmentation mode 11) — built for scattered labels.
// 4. Drop low-confidence words and single characters.
// 5. Merge nearby words on the same line into one box ("Lateral" + "cord").
// 6. Pad each box by a few pixels so the label is fully hidden.
// 7. Return boxes in the original image's pixels.
// ocr.js — "Auto-detect labels"
//
// ROLE
// Find text labels in the cropped diagram and return boxes for them.
// The editor only needs detectLabels(canvas) -> [{ x, y, w, h }] in image pixels.
// ocr.js — "Auto-detect labels"
//
// ROLE
// Find text labels in the cropped diagram and return boxes for them.
// The editor only needs detectLabels(canvas) -> [{ x, y, w, h }] in image pixels,
// so everything about OCR stays inside this file.

const TARGET_LONG_EDGE = 2400; // Adaptive scaling target for crisp small text without Retina memory spikes
const MIN_CONFIDENCE = 55;     // Tune down to 50 if faint labels are missed
const SINGLE_CHAR_CONF = 80;   // Higher bar for 1-char labels ("A", "1") to reject stray lines
const PAD_PX = 3;

let workerPromise = null;

function getTesseract() {
  if (!globalThis.Tesseract) {
    throw new Error("Tesseract global not found. Ensure tesseract.min.js is loaded before editor.js.");
  }
  return globalThis.Tesseract;
}

function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const Tesseract = getTesseract();
      const worker = await Tesseract.createWorker("eng", 1, {
        workerPath: chrome.runtime.getURL("vendor/tesseract/worker.min.js"),
        corePath: chrome.runtime.getURL("vendor/tesseract/"),
        langPath: chrome.runtime.getURL("vendor/tesseract/"),
        workerBlobURL: false,
        cacheMethod: "none", // Files are already local in the extension package
        // gzip: false,      // Uncomment if you vendored uncompressed eng.traineddata
      });

      // Sparse-text mode (PSM 11) — built for scattered diagram labels
      await worker.setParameters({
        tessedit_pageseg_mode: Tesseract.PSM.SPARSE_TEXT,
      });

      return worker;
    })().catch((err) => {
      workerPromise = null; // Prevent permanently caching a rejected load
      throw err;
    });
  }
  return workerPromise;
}

// Optional: Call when editor.html opens to warm up WASM in the background
export function preloadOcr() {
  getWorker().catch(() => {});
}

// Optional: Call on pagehide to free WASM memory when the editor tab closes
export async function terminateOcr() {
  if (!workerPromise) return;
  const p = workerPromise;
  workerPromise = null;
  try {
    const worker = await p;
    await worker.terminate();
  } catch {
    // Ignore cleanup errors if worker never finished initializing
  }
}

// Detect text labels on `canvas` and return [{ x, y, w, h }] in `canvas` pixels.
export async function detectLabels(canvas) {
  const worker = await getWorker();

  // Adaptive scale: enlarge small crops up to 2x, avoid blowing up already-huge Retina crops
  const longEdge = Math.max(canvas.width, canvas.height);
  const scale = Math.min(2, Math.max(1, TARGET_LONG_EDGE / longEdge));

  const scaledCanvas = document.createElement("canvas");
  scaledCanvas.width = Math.round(canvas.width * scale);
  scaledCanvas.height = Math.round(canvas.height * scale);
  const ctx = scaledCanvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, 0, scaledCanvas.width, scaledCanvas.height);

  const { data } = await worker.recognize(scaledCanvas);
  const rawWords = extractWords(data);

  // Filter noise while keeping single-character alphanumeric labels ("A", "1")
  const words = rawWords
    .filter((w) => {
      const clean = w.text.trim();
      if (!/[A-Za-z0-9]/.test(clean)) return false;
      const minConf = clean.length === 1 ? SINGLE_CHAR_CONF : MIN_CONFIDENCE;
      return w.confidence >= minConf;
    })
    .map((w) => ({
      x: w.bbox.x0 / scale,
      y: w.bbox.y0 / scale,
      w: (w.bbox.x1 - w.bbox.x0) / scale,
      h: (w.bbox.y1 - w.bbox.y0) / scale,
    }));

  const merged = mergeHorizontalWords(words);

  // Pad each box and clamp to original canvas boundaries
  return merged.map((b) => {
    const x = Math.max(0, Math.round(b.x - PAD_PX));
    const y = Math.max(0, Math.round(b.y - PAD_PX));
    const right = Math.min(canvas.width, Math.round(b.x + b.w + PAD_PX));
    const bottom = Math.min(canvas.height, Math.round(b.y + b.h + PAD_PX));
    return { x, y, w: right - x, h: bottom - y };
  });
}

// Supports both Tesseract.js v5 (data.words) and v6 (nested blocks -> paragraphs -> lines -> words)
function extractWords(data) {
  if (Array.isArray(data.words)) return data.words;
  const words = [];
  for (const block of data.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        for (const word of line.words || []) {
          words.push(word);
        }
      }
    }
  }
  return words;
}

// Order-independent horizontal merge for multi-word labels on the same baseline
function mergeHorizontalWords(words) {
  const boxes = words.map((w) => ({ ...w }));
  let changed = true;

  while (changed) {
    changed = false;
    outer: for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const avgH = (a.h + b.h) / 2;
        const sameLine = Math.abs((a.y + a.h / 2) - (b.y + b.h / 2)) <= avgH * 0.5;
        const gap = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));

        if (sameLine && gap <= avgH * 1.2) {
          const x = Math.min(a.x, b.x);
          const y = Math.min(a.y, b.y);
          const r = Math.max(a.x + a.w, b.x + b.w);
          const btm = Math.max(a.y + a.h, b.y + b.h);
          boxes[i] = { x, y, w: r - x, h: btm - y };
          boxes.splice(j, 1);
          changed = true;
          break outer;
        }
      }
    }
  }

  // Sort top-to-bottom, left-to-right so c1, c2, ... follow natural reading order
  return boxes.sort((a, b) => a.y - b.y || a.x - b.x);
}