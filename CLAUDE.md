# Notes for Claude Code

This is a student group's CS final project. The goal is for the student to **understand** the code, not just have it.

## How to work in this repo
- Build **one step at a time** from the build plan in README.md. Don't implement later steps early.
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
