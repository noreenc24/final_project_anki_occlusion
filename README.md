# PDF Occlusion Clipper

A Chrome extension that turns a diagram in a lecture PDF into Anki **image occlusion** cards, without opening Anki's editor.

**User flow:** press **Alt+Shift+O** on a PDF → drag around the diagram → drag a box over each label (or click **Auto-detect labels**) → **Enter**. Anki makes one card per box using its built-in Image Occlusion note type. A notice shows "X cards added to [Deck]" with Undo, then the tab closes and you're back on the PDF.

> **Status:** architecture only. Every file describes its role and what goes in it; the code gets written step by step (below).

## Project structure

```
manifest.json            Extension settings: permissions, shortcut, toolbar button
src/background.js        Takes the tab screenshot and opens the editor
src/editor/editor.html   Editor page layout
src/editor/editor.css    Editor styling
src/editor/editor.js     Crop, draw/delete boxes, undo, send to Anki, notice
src/lib/anki.js          All AnkiConnect calls
src/lib/occlusion.js     Converts boxes to Anki's Occlusion field format
src/lib/ocr.js           Auto-detect labels (stretch goal)
test/occlusion.test.js   Unit tests for occlusion.js
```

## How the pieces connect

```
PDF tab ──(Alt+Shift+O / toolbar)──▶ background.js ──(screenshot via storage.session)──▶ editor page
editor.js ──▶ occlusion.js (format)   editor.js ──▶ ocr.js (detect)   editor.js ──▶ anki.js ──▶ AnkiConnect ──▶ Anki
```

## Build plan (one step at a time)

Each step ends with something you can try in Chrome. Reload the extension on `chrome://extensions` after each change.

| Step | Build | Files | Done when |
|---|---|---|---|
| 0 | Load the empty extension | `manifest.json` | It shows up in `chrome://extensions` with no errors |
| 1 | Shortcut + screenshot | `manifest.json`, `background.js` | Alt+Shift+O on a **PDF** opens a new tab *(day-one check: screenshot works on PDFs)* |
| 2 | Show the screenshot | `editor.html`, `editor.css`, `editor.js` | The new tab shows the screenshot, scaled to fit |
| 3 | Crop | `editor.js` | Dragging selects the diagram; Enter uses the whole image |
| 4 | Draw / delete / undo boxes | `editor.js` | Drag draws, click deletes, Ctrl+Z undoes, count updates |
| 4b | Occlusion format + tests | `occlusion.js`, `test/occlusion.test.js`, `package.json` | `npm test` passes |
| 5 | Talk to Anki | `anki.js` | Approval prompt appears in Anki; deck list loads *(day-one check)* |
| 6 | Send the card | `editor.js` | Enter creates a real Image Occlusion note; Anki shows its edit button *(day-one check)* |
| 7 | Deck dropdown, notice, Undo, close tab | `editor.js` | Last deck remembered; Undo deletes the note; tab returns to the PDF |
| 8 | Auto-detect labels *(stretch)* | `ocr.js`, `editor.js` | Button adds boxes over most labels |

**Nice-to-haves after step 7:** hide-all/hide-one toggle · PDF URL in Back Extra · save cards when Anki is closed.

## Setup (each user)

1. **AnkiConnect:** in Anki desktop, Tools → Add-ons → Get Add-ons → code `2055492159` → restart Anki.
2. **Image Occlusion note type** (Anki 23.10+): Tools → Manage Note Types → check *Image Occlusion* exists; if not, Add → *Add: Image Occlusion*.
3. **Load the extension:** `chrome://extensions` → Developer mode on → **Load unpacked** → pick this folder.
4. **First use:** keep Anki open and approve the extension when Anki asks.
