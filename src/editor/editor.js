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

import { boxesToOcclusionField } from "../lib/occlusion.js";
import { detectLabels, preloadOcr, terminateOcr } from "../lib/ocr.js";
import {
  requestPermission,
  deckNames,
  findImageOcclusionModel,
  storeMediaFile,
  addImageOcclusionNote,
  deleteNotes,
} from "../lib/anki.js";

const hint = document.getElementById("hint");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const countLabel = document.getElementById("count");
const addButton = document.getElementById("add");
const notice = document.getElementById("notice");
const noticeText = document.getElementById("notice-text");
const undoButton = document.getElementById("undo");
const deckSelect = document.getElementById("deck");
const detectButton = document.getElementById("detect");
const deleteModeButton = document.getElementById("delete-mode");

const MIN_DRAG = 10; // image pixels. Smaller than this in both directions = a click, not a drag.
const FIRST_USE_DECK = "Default"; // preselected until you've sent a card once (every Anki profile has it)
const CLOSE_DELAY_MS = 4000; // how long the "cards added" notice (and its Undo) stays before the tab closes
const MASK_HINT =
  "Drag a box over each label. Click a box to delete it. Ctrl/Cmd+Z undoes. Enter adds to Anki. Esc closes.";
const DELETE_HINT =
  "DELETE MODE: Drag over boxes to erase them, or click a box. Press D or Esc to return to draw mode.";
// "crop" -> "mask" -> "sending" -> "done" (or back to "mask" if sending fails).
// Stays null if there's no screenshot.
let stage = null;
let screenshot;       // the full screenshot (an <img>)
let cropped;          // the cropped diagram, its own canvas. Later steps draw boxes on and upload this.
let dragStart = null; // where the current drag began, in image pixels
let selection = null; // the rectangle being dragged, { x, y, w, h } in image pixels
let boxes = [];       // the occlusion boxes, [{ x, y, w, h }, ...] in the cropped image's pixels
let history = [];     // copies of `boxes` from before each change, newest last (for undo)
let lastNoteId = null; // ID of the note we just added, for the Undo button
let closeTimer = null; // the pending auto-close, so Undo can cancel it
let deleteMode = false; // true when dragging erases overlapping boxes instead of adding
let shiftErasing = false; // true for a one-off Shift+drag erase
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
  loadDecks(); // no await: the screenshot is usable while Anki answers
  preloadOcr(); // warm up WASM worker in the background while user crops
}

// ---------- Mouse and keyboard (crop: Step 3, mask: Step 4) ----------

canvas.addEventListener("mousedown", (e) => {
  if ((stage !== "crop" && stage !== "mask") || e.button !== 0) return; // left button, editable stages only
  e.preventDefault(); // stop the browser from selecting text while dragging
  dragStart = toImagePixels(e);
  selection = null;
  shiftErasing = stage === "mask" && e.shiftKey;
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
  const erasing = deleteMode || shiftErasing;
  shiftErasing = false;

  if (stage === "crop" && isBox) {
    cropTo(rect); // you chose "crop on release": no confirm step
  } else if (stage === "mask" && isBox && erasing) {
    deleteBoxesIn(rect);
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
    if (stage === "mask" && deleteMode) {
      setDeleteMode(false);
    } else {
      closeEditor();
    }
  } else if (e.key === "Enter" && stage === "crop" && !dragStart) {
    cropTo({ x: 0, y: 0, w: screenshot.naturalWidth, h: screenshot.naturalHeight });
  } else if (e.key === "Enter" && stage === "mask" && !dragStart) {
    sendToAnki();
  } else if (
    stage === "mask" &&
    !dragStart &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    e.key.toLowerCase() === "d"
  ) {
    e.preventDefault();
    setDeleteMode(!deleteMode);
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    if (stage === "mask") undo(); // undo the last box change
    else if (stage === "done") undoLastNote(); // same as clicking Undo in the notice
  }
});

document.getElementById("cancel").addEventListener("click", closeEditor);
addButton.addEventListener("click", sendToAnki);
undoButton.addEventListener("click", undoLastNote);
// After picking a deck, give the keyboard back to the page so Enter sends instead of
// reopening the dropdown.
deckSelect.addEventListener("change", () => deckSelect.blur());
detectButton.addEventListener("click", autoDetectLabels);
deleteModeButton.addEventListener("click", () => {
  setDeleteMode(!deleteMode);
  deleteModeButton.blur(); // keep Enter working for sending to Anki
});
window.addEventListener("pagehide", () => terminateOcr());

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
  detectButton.disabled = false;
  deleteModeButton.disabled = false;
  setDeleteMode(false);
  draw();
  updateCount();
  hint.textContent = MASK_HINT;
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
    const erasing = deleteMode || shiftErasing;
    ctx.setLineDash([6 * px, 4 * px]);
    if (erasing) {
      ctx.fillStyle = "rgba(255, 82, 82, 0.2)";
      ctx.fillRect(selection.x, selection.y, selection.w, selection.h);
    }
    ctx.strokeStyle = erasing ? "#ff5252" : "#4da3ff";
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

function setDeleteMode(active) {
  deleteMode = active;
  deleteModeButton.classList.toggle("active", active);
  if (stage === "mask") {
    hint.textContent = active ? DELETE_HINT : MASK_HINT;
  }
}

// Delete every box overlapping `rect` as a single undoable step.
function deleteBoxesIn(rect) {
  const remaining = boxes.filter((b) => !overlaps(b, rect));
  if (remaining.length === boxes.length) {
    draw(); // nothing overlapped; just clear the dashed selection outline
    return;
  }
  history.push(boxes.slice());
  boxes = remaining;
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
  addButton.disabled = boxes.length === 0; // nothing to send without boxes
}

async function autoDetectLabels() {
  if (stage !== "mask") return;
  setDeleteMode(false);

  detectButton.disabled = true;
  const prevText = detectButton.textContent;
  detectButton.textContent = "Detecting…";
  notice.hidden = true;

  try {
    // Pass `cropped` (the clean image canvas), NOT `canvas` (which has orange box overlays)
    const detected = await detectLabels(cropped);

    // Skip any detected box that overlaps an existing box (user-drawn or previously detected)
    const fresh = detected.filter((d) => !boxes.some((existing) => overlaps(d, existing)));

    if (fresh.length === 0) {
      showNotice(
        detected.length === 0
          ? "No text labels found. Drag boxes manually over labels."
          : "All detected labels are already covered."
      );
      return;
    }

    history.push(boxes.slice()); // Single undo snapshot for Ctrl/Cmd+Z
    boxes.push(...fresh);
    draw();
    updateCount();
  } catch (err) {
    showNotice(`Auto-detect failed: ${err.message}`, { error: true });
  } finally {
    detectButton.textContent = prevText;
    detectButton.disabled = stage !== "mask";
  }
}

function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
// ---------- Send to Anki (Step 6) ----------

// Upload the crop, build the Occlusion text, and create the note. On any error, show it
// and go back to the mask stage with the boxes untouched, so Enter can retry.
async function sendToAnki() {
  if (stage !== "mask" || boxes.length === 0) return;
  stage = "sending"; // blocks drawing, undo, and a second Enter while we wait
  addButton.disabled = true;
  deckSelect.disabled = true;
  detectButton.disabled = true;
  deleteModeButton.disabled = true;
  setDeleteMode(false);
  notice.hidden = true;
  hint.textContent = "Sending to Anki…";
  const deck = deckSelect.value;

  try {
    await requestPermission();
    const model = await findImageOcclusionModel();

    // toDataURL gives "data:image/png;base64,iVBOR..."; Anki wants only the part after the comma.
    const base64 = cropped.toDataURL("image/png").split(",")[1];
    const imageFilename = await storeMediaFile(`pdf-occlusion-${Date.now()}.png`, base64);

    // Boxes are in the cropped image's pixels; occlusion.js turns them into fractions.
    const occlusion = boxesToOcclusionField(boxes, cropped.width, cropped.height);
    lastNoteId = await addImageOcclusionNote({ deck, model, imageFilename, occlusion });

    // Remember this deck for next time. storage.local survives Chrome restarts.
    await chrome.storage.local.set({ lastDeck: deck });

    stage = "done";
    const cards = boxes.length === 1 ? "1 card" : `${boxes.length} cards`;
    showNotice(`${cards} added to ${deck}`, { undo: true });
    hint.textContent = `Added. Returning to your page in ${CLOSE_DELAY_MS / 1000} s. Undo to keep editing.`;
    closeTimer = setTimeout(closeEditor, CLOSE_DELAY_MS);
  } catch (err) {
    stage = "mask";
    showNotice(err.message, { error: true });
    hint.textContent = "Couldn't add the note. Fix the problem, then press Enter to try again. Esc closes.";
    deckSelect.disabled = false;
    detectButton.disabled = false;
    deleteModeButton.disabled = false;
    updateCount(); // turns Add back on
  }
}

// ---------- Deck dropdown and Undo (Step 7) ----------

// Fill the deck dropdown from Anki and preselect the last deck used ("Default" the first time).
async function loadDecks() {
  const { lastDeck } = await chrome.storage.local.get("lastDeck"); // undefined until the first send
  let names;
  try {
    await requestPermission();
    names = await deckNames();
  } catch (err) {
    // Anki isn't reachable. Offer the remembered deck so you can keep working;
    // pressing Enter will show this same error until Anki is open.
    names = [lastDeck ?? FIRST_USE_DECK];
    showNotice(err.message, { error: true });
  }

  // new Option(text, value) makes an <option>; replaceChildren swaps them all in at once.
  deckSelect.replaceChildren(...names.map((name) => new Option(name, name)));
  // The remembered deck if it still exists, else "Default", else whatever comes first.
  deckSelect.value = [lastDeck, FIRST_USE_DECK].find((d) => names.includes(d)) ?? names[0];
  deckSelect.disabled = stage === "sending" || stage === "done";
}

// Delete the note we just added and go back to editing the same boxes.
async function undoLastNote() {
  if (stage !== "done") return;
  clearTimeout(closeTimer); // stay open: you're probably about to fix something
  stage = "sending"; // block input while Anki deletes
  try {
    await deleteNotes([lastNoteId]);
    stage = "mask";
    showNotice("Note deleted from Anki. Edit the boxes or deck, then press Enter to add again.");
    hint.textContent = MASK_HINT;
    deckSelect.disabled = false;
    detectButton.disabled = false;
    deleteModeButton.disabled = false;
    updateCount(); // turns Add back on
  } catch (err) {
    stage = "done"; // the note still exists; let them try Undo again
    showNotice(`Couldn't undo: ${err.message}`, { error: true, undo: true });
    hint.textContent = "The note is still in Anki. Try Undo again, or press Esc to leave it.";
  }
}

// The green notice (or red, for errors) above the bar, optionally with the Undo button.
function showNotice(text, { error = false, undo = false } = {}) {
  noticeText.textContent = text;
  notice.classList.toggle("error", error); // add the class if error is true, remove it if false
  undoButton.hidden = !undo;
  notice.hidden = false;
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
// Switches to the page the screenshot came from first, so you always land back on it.
async function closeEditor() {
  if (capture) {
    // .catch: if you closed the PDF tab meanwhile, just close the editor.
    await chrome.tabs.update(capture.sourceTabId, { active: true }).catch(() => {});
  }
  const tab = await chrome.tabs.getCurrent();
  chrome.tabs.remove(tab.id);
}
