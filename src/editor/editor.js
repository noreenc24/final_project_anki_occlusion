// editor.js — the main logic for everything the user interacts with in the editor page tab, after the screenshot

// Its job is to:
// 1. (step 2) show the screenshot from chrome's storage session as a canvas for the user to interact with
// 2. (step 3) let user crop the screenshot by dragging a rectangle
// 3. (step 4) draw rectangles/boxes over cropped image to hide labels, click a box to delete, Ctrl/Cmd+Z to undo
// 4. (step 6) send the cropped image and boxes to Anki as an Image Occlusion note
// 5. (step 7) fill deck dropdown feature from user's Anki (preselecting the last deck used)
// 6. (step 7) undo the last note(s) added to Anki, if the user clicks Undo in the notice
// 7. (step 7) closes editor tab and returns user to source PDF tab
// 8. (step 8) auto-detect labels (uses lib/ocr.js) and add detected boxes, skipping any that overlap boxes the user already drew

// Esc or clicking cancel closes the editor tab at any point without sending anything.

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

// fixed, preset values for how the editor behaves
const MIN_DRAG = 10; // minimum image pixels the user needs to drag to make a box (otherwise it's a click)
const FIRST_USE_DECK = "Default"; // Anki's "Default" deck is preselected until user has sent a card to another deck
const CLOSE_DELAY_MS = 2000; // how long "cards added" message (and Undo button) remains before editor tab closes
const MASK_HINT =
  "Drag a box over label(s), and click a box to delete it! Ctrl/Cmd+Z to undo. Enter adds to Anki. Esc closes.";

// the editor tab's working memory
let stage = null; // null until screenshot is loaded (then "crop", "mask", "sending", or "done")
let screenshot; // the full screenshot (an <img>)
let cropped; // the cropped diagram, its own canvas. Later steps draw boxes on and upload this.
let dragStart = null; // where the current drag began, in image pixels
let selection = null; // the rectangle being dragged, { x, y, w, h } in image pixels
let boxes = []; // the occlusion boxes, [{ x, y, w, h }, ...] in the cropped image's pixels
let history = []; // copies of `boxes` from before each change, newest last (for undo)
let lastNoteId = null; // ID of the note we just added, for the Undo button
let closeTimer = null; // the pending auto-close, so Undo can cancel it
let deleteMode = false; // true when dragging erases overlapping boxes instead of adding
let shiftErasing = false; // true for a one-off Shift+drag erase
// STEP 2: Load the screenshot from background.js
const { capture } = await chrome.storage.session.get("capture");

if (!capture) {
  hint.textContent = "No screenshot found. Go to any Chrome page tab and press Alt+Shift+O, or click the extension icon.";
} else {
  // Turn the data URL into a loaded image. decode() waits until it's ready to draw.
  screenshot = new Image();
  screenshot.src = capture.screenshot;
  await screenshot.decode();

  canvas.width = screenshot.naturalWidth;
  canvas.height = screenshot.naturalHeight;
  drawCropStage();

  stage = "crop";
  hint.textContent = "Drag around the diagram to crop it, or press Enter to use the whole screenshot. Esc closes.";
  loadDecks(); // fills the dropdown with the user's Anki decks, preselecting the last deck used (or Default deck)
  preloadOcr(); // warm up WASM worker in the background while user crops
}

// ---------- Mouse and keyboard (crop: Step 3, mask: Step 4) ----------


// These listeners break down user's mouse drag ad click into 3 image pixel events (mousedown, mousemove, mouseup) relevant for the following steps of the user flow:
// STEP 3: user crops the screenshot taken in Step 1
// STEP 4: user draws boxes over cropped image to hide labels
// STEP 6: user clicks Add to Anki or Enter, which sends the cropped image and boxes to Anki as an Image Occlusion note
// STEP 7: user clicks Undo, which deletes the last note(s) added to Anki

// 1. mousedown listens to where the mouse has been pressed down
canvas.addEventListener("mousedown", (e) => {
  if ((stage !== "crop" && stage !== "mask") || e.button !== 0) return; // left button, editable stages only
  e.preventDefault(); // stop the browser from selecting text while dragging
  dragStart = toImagePixels(e);
  selection = null;
  shiftErasing = stage === "mask" && e.shiftKey;
});

// 2. mousemove listens to where the mouse is dragged
window.addEventListener("mousemove", (e) => {
  if (!dragStart) return;
  selection = rectBetween(dragStart, toImagePixels(e));
  draw();
});

// 3. mouseup listens to where the mouse is released. The dragStart point is in image pixels, and selection is the rectangle between dragStart and the current mouse position.
window.addEventListener("mouseup", (e) => {
  if (!dragStart) return;
  const start = dragStart;
  const rect = rectBetween(start, toImagePixels(e));
  dragStart = null;
  selection = null;

  const isClick = rect.w < MIN_DRAG && rect.h < MIN_DRAG; // threshold for a "drag" that's too small to be a box
  const isBox = rect.w >= MIN_DRAG && rect.h >= MIN_DRAG; // threshold to detect a large-enough drag into a box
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

// listens for keyboard shortcuts: 
// - Esc closes, 
// - Enter adds to Anki, 
// - Ctrl/Cmd+Z undoes the last box change
window.addEventListener("keydown", (e) => {x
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

// after user picks a deck, unfocus the dropdown so pressing Enter adds to Anki instead of opening the dropdown
deckSelect.addEventListener("change", () => deckSelect.blur());
detectButton.addEventListener("click", autoDetectLabels);
deleteModeButton.addEventListener("click", () => {
  setDeleteMode(!deleteMode);
  deleteModeButton.blur(); // keep Enter working for sending to Anki
});
window.addEventListener("pagehide", () => terminateOcr());


// ---------- Drawing boxes to hide labels (STEP 4) ----------
// Redraws the whole canvas for the current stage. Called after every change.
function draw() {
  if (stage === "crop") drawCropStage();
  else if (stage === "mask") drawMaskStage();
}

// Draws the screenshot, creates dim overlay over entire screen EXCEPT user's selection (outlined in blue)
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
  cropped.getContext("2d").drawImage(screenshot, x, y, w, h, 0, 0, w, h);

  canvas.width = w; // changing the size also clears the canvas
  canvas.height = h;

  stage = "mask";
  boxes = [];
  history = []; // a stack of snapshots of the boxes list before each change, so undo can restore it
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

// ---------- Additional box functions: add, delete, undo (STEP 4) ----------

function addBox(rect) {
  history.push(boxes.slice()); // save a copy of the list before changing it
  boxes.push(rect);
  draw();
  updateCount();
}

// Delete the box under where user clicks to remove it
function deleteBoxAt(p) {
  // If boxes overlap, the one drawn last (the one on top) is removed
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

// function setDeleteMode(active) {
//   deleteMode = active;
//   deleteModeButton.classList.toggle("active", active);
//   if (stage === "mask") {
//     hint.textContent = active ? DELETE_HINT : MASK_HINT;
//   }
// }

// Delete every box overlapping `rect` as a single undoable step.
// function deleteBoxesIn(rect) {
//   const remaining = boxes.filter((b) => !overlaps(b, rect));
//   if (remaining.length === boxes.length) {
//     draw(); // nothing overlapped; just clear the dashed selection outline
//     return;
//   }
//   history.push(boxes.slice());
//   boxes = remaining;
//   draw();
//   updateCount();
// }

// Restore the list from before the last add or delete
function undo() {
  if (history.length === 0) return;
  boxes = history.pop();
  draw();
  updateCount();
} 

// Update the count label for the user, enable/disable the Add button based on how many boxes exist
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

// Upload the crop, build the Occlusion text, and create the note. 
// Show any errors in the notice, and let the user fix them and retry by pressing Enter again.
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
    // 1. asks Anki to trust this extension and finds the built-in Image Occlusion note type
    await requestPermission();
    const model = await findImageOcclusionModel();

    // 2. extracts PNG data URL from "data:image/png;base64,iVBOR..." and saves it into Anki's media folder
    const base64 = cropped.toDataURL("image/png").split(",")[1];
    const imageFilename = await storeMediaFile(`pdf-occlusion-${Date.now()}.png`, base64);

    // 3. Boxes are in the cropped image's pixels; occlusion.js turns them into fractions.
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

// ---------- Deck dropdown and Undo sending cards to Anki (Step 7) ----------

// fills the deck dropdown from Anki, preselects the last deck selected by user ("Default" the first time)
async function loadDecks() {
  const { lastDeck } = await chrome.storage.local.get("lastDeck"); // undefined until the first send
  let names;
  try {
    await requestPermission();
    names = await deckNames();
  } catch (err) {
    // if Anki isn't reachable, show the last deck user sent cards to
    // pressing Enter will show this same error until Anki is open.
    names = [lastDeck ?? FIRST_USE_DECK];
    showNotice(err.message, { error: true });
  }

  // fill in each dropdown option with a deck
  deckSelect.replaceChildren(...names.map((name) => new Option(name, name)));
  // The remembered deck if it still exists, else "Default", else whatever comes first.
  deckSelect.value = [lastDeck, FIRST_USE_DECK].find((d) => names.includes(d)) ?? names[0];
  deckSelect.disabled = stage === "sending" || stage === "done";
}

// deletes the note user just added, goes back to editing the same boxes.
async function undoLastNote() {
  if (stage !== "done") return;
  clearTimeout(closeTimer); // stay open: you're probably about to fix something
  stage = "sending"; // block input while Anki deletes
  try {
    await deleteNotes([lastNoteId]);
    stage = "mask";
    showNotice("Note deleted from Anki. Edit the boxes or deck, then press Enter or click Add to send card(s) again.");
    hint.textContent = MASK_HINT;
    deckSelect.disabled = false;
    detectButton.disabled = false;
    deleteModeButton.disabled = false;
    updateCount(); // turns Add button back on
  } catch (err) {
    stage = "done"; // the note still exists; let user try Undo again
    showNotice(`Couldn't undo: ${err.message}`, { error: true, undo: true });
    hint.textContent = "The note is still in Anki. Try Undo again, or press Esc to leave it.";
  }
}

// The green notice (or red, for errors) above the bar, optionally with the Undo button
function showNotice(text, { error = false, undo = false } = {}) {
  noticeText.textContent = text;
  notice.classList.toggle("error", error); // add the class if error is true, remove it if false
  undoButton.hidden = !undo;
  notice.hidden = false;
}

// ---------- Helper functions (cropping, drawing boxes, and closing editor tab) ----------

// converts user's mouse CSS pixels to pixels on the image
function toImagePixels(e) {
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) * canvas.width) / rect.width;
  const y = ((e.clientY - rect.top) * canvas.height) / rect.height;
  return {
    x: Math.round(clamp(x, 0, canvas.width)),
    y: Math.round(clamp(y, 0, canvas.height)),
  };
}

// calculates how many image pixels correspond to 1 CSS pixel, so outlines of lines look the same at any window size or zoom
function imagePixelsPerCssPixel() {
  return canvas.width / canvas.getBoundingClientRect().width;
}

// turns two corner points of user's drag into a rectangle
function rectBetween(a, b) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
}

// keeps a value within a min/max range, used to keep mouse coordinates inside the image
function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

// closes editor tab in 2 scenarios:
// (1) used by Esc and Cancel at any stage so that nothing is sent to Anki,
// (2) and also used when editor tab auto-closes after sending cards to Anki
async function closeEditor() {

  if (capture) {
    // switch the user back to the page the screenshot came from first, so user returns to original workflow
    await chrome.tabs.update(capture.sourceTabId, { active: true }).catch(() => {});
  }
  
  const tab = await chrome.tabs.getCurrent(); // get the id of the current tab (which is the editor tab)
  chrome.tabs.remove(tab.id); // close the editor tab
}
