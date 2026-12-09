// editor.js — the main logic for the editor page
//
// ROLE
// Everything the user interacts with after the screenshot. It's the only file that touches
// the page. It uses the src/lib/ modules for Anki, the occlusion format, and OCR.
//
// WHAT GOES HERE, built up over several steps (see README):
//
// Step 2 — Show the screenshot
//   - Read the screenshot from chrome.storage.session and draw it on the canvas, scaled to fit.
//
// Step 3 — Crop stage
//   - Drag to select the diagram (dim everything outside the selection). Enter = whole screenshot.
//   - Convert mouse positions to image pixels (account for scaling and high-DPI screens).
//   - Cut the selection into its own image and move to the mask stage.
//
// Step 4 — Mask stage
//   - Drag on an empty area = draw a box. Click a box = delete it. Ctrl/Cmd+Z = undo.
//   - Keep boxes as a list of { x, y, w, h } in image pixels; redraw the canvas from that list.
//
// Step 6 — Send to Anki (uses lib/anki.js and lib/occlusion.js)
//   - On Enter / Add: upload the cropped image, build the Occlusion text, create the note.
//   - Show "X cards added to Deck" with Undo, then close the tab and return to the PDF.
//   - If Anki is closed or the note type is missing: show an error and keep the boxes.
//
// Step 7 — Deck dropdown
//   - Fill it from Anki, preselect the last deck used (chrome.storage.local).
//
// Step 8 — Auto-detect labels (uses lib/ocr.js)
//   - Add detected boxes, skipping any that overlap boxes the user already drew.
//
// Esc closes the tab at any point without sending anything.

const hint = document.getElementById("hint");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const countLabel = document.getElementById("count");

const MIN_DRAG = 10; // image pixels. Smaller than this in both directions = a click, not a drag.

let stage = null;     // "crop", then "mask". Stays null if there's no screenshot.
let screenshot;       // the full screenshot (an <img>)
let cropped;          // the cropped diagram, its own canvas. Later steps draw boxes on and upload this.
let dragStart = null; // where the current drag began, in image pixels
let selection = null; // the rectangle being dragged, { x, y, w, h } in image pixels
let boxes = [];       // the occlusion boxes, [{ x, y, w, h }, ...] in the cropped image's pixels
let history = [];     // copies of `boxes` from before each change, newest last (for undo)

// STEP 2: Load the screenshot

// Read what background.js saved. Module scripts allow await at the top level.
const { capture } = await chrome.storage.session.get("capture");

if (!capture) {
  hint.textContent = "No screenshot found. Go to a PDF and press Alt+Shift+O.";
} else {
  // Turn the data URL into a loaded image. decode() waits until it's ready to draw.
  screenshot = new Image();
  screenshot.src = capture.screenshot;
  await screenshot.decode();

  // Canvas resolution = the image's real pixel size (e.g. 2460x1520 on a Retina screen).
  // CSS scales the displayed size down to fit; drawing still happens in image pixels.
  canvas.width = screenshot.naturalWidth;
  canvas.height = screenshot.naturalHeight;
  drawCropStage();

  stage = "crop";
  hint.textContent = "Drag around the diagram to crop it, or press Enter to use the whole screenshot. Esc closes.";
}

// ---------- Mouse and keyboard (crop: Step 3, mask: Step 4) ----------

canvas.addEventListener("mousedown", (e) => {
  if (!stage || e.button !== 0) return; // left button only, and only once an image is loaded
  e.preventDefault(); // stop the browser from selecting text while dragging
  dragStart = toImagePixels(e);
  selection = null;
});

// Listen on window, not the canvas, so the drag keeps working past the image's edge.
window.addEventListener("mousemove", (e) => {
  if (!dragStart) return;
  selection = rectBetween(dragStart, toImagePixels(e));
  draw();
});

window.addEventListener("mouseup", (e) => {
  if (!dragStart) return;
  const start = dragStart;
  const rect = rectBetween(start, toImagePixels(e));
  dragStart = null;
  selection = null;

  const isClick = rect.w < MIN_DRAG && rect.h < MIN_DRAG; // barely moved
  const isBox = rect.w >= MIN_DRAG && rect.h >= MIN_DRAG; // big enough both ways

  if (stage === "crop" && isBox) {
    cropTo(rect); // you chose "crop on release": no confirm step
  } else if (stage === "mask" && isBox) {
    addBox(rect);
  } else if (stage === "mask" && isClick) {
    deleteBoxAt(start);
  } else {
    draw(); // anything else (stray click while cropping, thin drag): just clear the selection
  }
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeEditor();
  } else if (e.key === "Enter" && stage === "crop" && !dragStart) {
    cropTo({ x: 0, y: 0, w: screenshot.naturalWidth, h: screenshot.naturalHeight });
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && stage === "mask") {
    e.preventDefault();
    undo();
  }
});

document.getElementById("cancel").addEventListener("click", closeEditor);

// ---------- Drawing ----------

// Redraw the whole canvas for the current stage. Called after every change.
function draw() {
  if (stage === "crop") drawCropStage();
  else if (stage === "mask") drawMaskStage();
}

// draws the screenshot + creates dim overlay over entire screen EXCEPT user's selection (left bright)
function drawCropStage() {
  ctx.drawImage(screenshot, 0, 0);
  if (!selection || selection.w === 0 || selection.h === 0) return;

  const { x, y, w, h } = selection;
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fillRect(0, 0, canvas.width, canvas.height); // dim everything...
  ctx.drawImage(screenshot, x, y, w, h, x, y, w, h); // ...then repaint the selection undimmed

  ctx.strokeStyle = "#4da3ff";
  ctx.lineWidth = 2 * imagePixelsPerCssPixel(); // looks 2px thick however the canvas is scaled
  ctx.strokeRect(x, y, w, h);
}

// Copy the selected rectangle into its own canvas and show only that from now on.
function cropTo({ x, y, w, h }) {
  cropped = document.createElement("canvas");
  cropped.width = w;
  cropped.height = h;
  // drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh): copy the source rectangle to (0, 0).
  cropped.getContext("2d").drawImage(screenshot, x, y, w, h, 0, 0, w, h);

  canvas.width = w; // changing the size also clears the canvas
  canvas.height = h;

  stage = "mask";
  boxes = [];
  history = [];
  draw();
  updateCount();
  hint.textContent = "Drag a box over each label. Click a box to delete it. Ctrl/Cmd+Z undoes. Esc closes.";
}

// The cropped image, every box, and (while dragging) a dashed outline of the new box.
function drawMaskStage() {
  ctx.drawImage(cropped, 0, 0);
  const px = imagePixelsPerCssPixel(); // so line widths look the same at any zoom

  for (const { x, y, w, h } of boxes) {
    ctx.fillStyle = "rgba(255, 183, 77, 0.75)"; // see-through orange, so you can check placement
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#e65100";
    ctx.lineWidth = 1.5 * px;
    ctx.strokeRect(x, y, w, h);
  }

  if (selection && selection.w > 0 && selection.h > 0) {
    ctx.setLineDash([6 * px, 4 * px]);
    ctx.strokeStyle = "#4da3ff";
    ctx.lineWidth = 2 * px;
    ctx.strokeRect(selection.x, selection.y, selection.w, selection.h);
    ctx.setLineDash([]); // back to solid lines for next time
  }
}

// ---------- Boxes: add, delete, undo (Step 4) ----------

function addBox(rect) {
  history.push(boxes.slice()); // save a copy of the list before changing it
  boxes.push(rect);
  draw();
  updateCount();
}

// Delete the box under point p, if any. Search from the end so the box drawn last
// (the one on top) wins when boxes overlap.
function deleteBoxAt(p) {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      history.push(boxes.slice());
      boxes.splice(i, 1); // remove 1 item at index i
      break;
    }
  }
  draw();
  updateCount();
}

// Restore the list from before the last add or delete.
function undo() {
  if (history.length === 0) return;
  boxes = history.pop();
  draw();
  updateCount();
}

function updateCount() {
  countLabel.textContent = boxes.length === 1 ? "1 box" : `${boxes.length} boxes`;
}

// ---------- Helpers ----------

// Mouse position (CSS pixels on screen) -> image pixels, clamped to the image's edges.
// The canvas is shown smaller than its real size, so scale by real size / displayed size.
// That ratio also covers Retina screens, where the screenshot has 2 pixels per CSS pixel.
function toImagePixels(e) {
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) * canvas.width) / rect.width;
  const y = ((e.clientY - rect.top) * canvas.height) / rect.height;
  return {
    x: Math.round(clamp(x, 0, canvas.width)),
    y: Math.round(clamp(y, 0, canvas.height)),
  };
}

function imagePixelsPerCssPixel() {
  return canvas.width / canvas.getBoundingClientRect().width;
}

// The rectangle between two corner points, whichever direction you dragged.
function rectBetween(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

// Close this editor tab. Used by Esc and Cancel at any stage; nothing is sent to Anki.
async function closeEditor() {
  const tab = await chrome.tabs.getCurrent();
  chrome.tabs.remove(tab.id);
}
