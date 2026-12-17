# Crop to Card: Anki Image Occlusion Chrome Extension

This is a Chrome extension that makes Anki image occlusion cards from anything on your screen (in Chrome), like a diagram in a lecture PDF or a figure on a web page, all without leaving Chrome or using the Anki app's editor directly.

Press **Alt+Shift+O (⌥⇧O on Mac)** or click the extension toolbar icon, drag around the diagram/visual on your screen, cover each label with a box (or click Auto-detect labels), and press Enter. The extension adds a note to Anki's built-in Image Occlusion note type, and Anki makes one card per box.

## System requirements

- Google Chrome
- Anki desktop 23.10 or later (because this version added the built-in Image Occlusion note type)
- The AnkiConnect add-on for Anki (code `2055492159`)
- Node.js 22 or later (only to run the tests)

There's no build step, since Chrome loads this folder directly.

## Setup instructions

1. In Anki, install AnkiConnect: Tools → Add-ons → Get Add-ons, enter `2055492159`, then restart Anki.
2. In Anki, open Tools → Manage Note Types and check that "Image Occlusion" is listed. If it isn't, click Add and choose "Add: Image Occlusion".
3. In Chrome, go to `chrome://extensions`, turn on Developer mode, click **Load unpacked**, and select this folder.
4. Go to `chrome://extensions/shortcuts` and check that the extension has Alt+Shift+O. Chrome leaves it blank if another extension already uses that shortcut; set it by hand in that case.
5. Optional: to clip from PDFs saved on your computer (`file://` URLs), open the extension's Details on `chrome://extensions` and turn on "Allow access to file URLs".

## Usage / Sample user workflow 

1. Open Anki and leave it running.
2. On any page, press Alt+Shift+O (⌥⇧O on Mac) or click the extension's toolbar icon. A new tab opens with a screenshot of the page. The first time, Anki asks whether to allow the extension. Click Yes.
3. Drag around the diagram to crop it, or press Enter to keep the whole screenshot.
4. Drag a box over each label you want hidden, or click Auto-detect labels. Click a box to delete it; Ctrl/Cmd+Z undoes.
5. Pick a deck and press Enter (or click Add).
6. A notice shows how many cards were added, with an Undo button. After 4 seconds the tab closes and you're back on the original page.

Press Esc at any point to close the editor without sending anything.

## Running the tests

```
npm test
```

This runs the unit tests for `src/lib/occlusion.js` with Node's built-in test runner (nothing needs to be installed first).

## Project structure

```
CLAUDE.md                Step-by-step plan for Claude to build the extension
manifest.json            Extension settings: permissions, keyboard shortcut, toolbar button
package.json             Defines `npm test` (no dependencies)
src/background.js        Takes the screenshot and opens the editor tab
src/editor/editor.html   Editor page layout
src/editor/editor.css    Editor styling
src/editor/editor.js     Crop, draw/delete/undo boxes, deck dropdown, send to Anki, Undo
src/lib/anki.js          All communication with AnkiConnect
src/lib/occlusion.js     Converts boxes to Anki's Occlusion field format
src/lib/ocr.js           Auto-detect labels
test/occlusion.test.js   Unit tests for occlusion.js
vendor/tesseract/        Tesseract.js OCR engine, bundled locally (extensions can't load code from the web)
```

## How different files are connected

```
User's page in Chrome ──(Alt+Shift+O)──▶ background.js ──(screenshot in chrome.storage.session)──▶ separate editor tab

editor.js ──▶ occlusion.js   boxes in pixels → Occlusion field text
editor.js ──▶ ocr.js         finds labels for Auto-detect
editor.js ──▶ anki.js ──▶ AnkiConnect (http://127.0.0.1:8765) ──▶ Anki
```

`background.js` screenshots the visible tab and hands it to the editor through `chrome.storage.session`. The editor does all the interactive work. When users send to Anki, the editor uploads the cropped image to Anki's media folder and creates one note whose Occlusion field lists each box as a fraction of the image size. Only `anki.js` sends requests to AnkiConnect.

## Known limitations

- The Anki desktop app has to be running for the extension to work because AnkiConnect is a local server inside Anki.
- Only the visible part of the page is captured in the screenshot, so users have to scroll so the whole diagram/visual is on their screen first.
- Chrome doesn't let extensions capture its own pages (`chrome://...`) or the Chrome Web Store.
- The first time, the deck dropdown preselects "Default". Afterwards, it remembers the last deck the user selected.
- Auto-detect can miss labels or box text that isn't a label, so users need to check the boxes before sending to Anki.

## Authors
Noreen Chen, John Loncke
