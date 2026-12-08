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
