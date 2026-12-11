# Notes for Claude Code

This is a student group's CS final project. The goal is for the student to **understand** the code, not just have it.

## How to work in this repo
- Build **one step at a time** from the build plan below. Don't implement later steps early.
- Before writing code for a step, explain in a few sentences what it does, which Chrome or AnkiConnect APIs it uses, and why.
- Keep each change small enough to read in one sitting. After writing it, walk through the key lines.
- End each step by telling the student exactly how to test it in Chrome (reload the extension, what to press, what should happen).
- Ask before adding dependencies, build tools, or new files not listed in README.md.

## Technical constraints
- Plain JavaScript (ES modules), no build step, no frameworks. Chrome Manifest V3.
- Each file's header comment describes its role — keep code consistent with it and update the comment if the role changes.
- `src/lib/anki.js` is the only file that talks to AnkiConnect (http://127.0.0.1:8765, version 6).
- Always add notes to the user's existing built-in **Image Occlusion** note type — never create a copy.
- Store boxes as `{ x, y, w, h }` in the cropped image's pixels; convert to fractions only in `occlusion.js`.

## Build plan

Each step ends with something you can try in Chrome. Reload the extension on `chrome://extensions` after each change.

| Step | Build | Files | Done when | Status |
|---|---|---|---|---|
| 0 | Load the empty extension | `manifest.json` | It shows up in `chrome://extensions` with no errors | done |
| 1 | Shortcut + screenshot | `manifest.json`, `background.js` | Alt+Shift+O opens a new tab; screenshot works on PDFs | done |
| 2 | Show the screenshot | `editor.html`, `editor.css`, `editor.js` | The new tab shows the screenshot, scaled to fit | done |
| 3 | Crop | `editor.js` | Dragging selects the diagram; Enter uses the whole image | done |
| 4 | Draw / delete / undo boxes | `editor.js` | Drag draws, click deletes, Ctrl+Z undoes, count updates | done |
| 4b | Occlusion format + tests | `occlusion.js`, `test/occlusion.test.js`, `package.json` | `npm test` passes | done |
| 5 | Talk to Anki | `anki.js` | Approval prompt appears in Anki; deck list loads | done |
| 6 | Send the card | `editor.js` | Enter creates a real Image Occlusion note; Anki shows its edit button | done |
| 7 | Deck dropdown, notice, Undo, close tab | `editor.js` | Last deck remembered; Undo deletes the note; tab returns to the source tab | done |
| 8 | Auto-detect labels *(stretch)* | `ocr.js`, `editor.js` | Button adds boxes over most labels | |

Nice-to-haves after step 7: hide-all/hide-one toggle · source URL in Back Extra · save cards when Anki is closed.
