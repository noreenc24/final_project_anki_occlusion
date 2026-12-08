// background.js — starts each capture
//
// ROLE
// Chrome's background script (a "service worker") for the extension. It has no page of its own
// and runs only when an event happens. Its one job is to take a screenshot and open the editor.
//
// WHAT GOES HERE (Step 1 in README)
// - Listen for the keyboard shortcut (Alt+Shift+O) and for clicks on the toolbar icon.
// - Take a screenshot of the visible tab (chrome.tabs.captureVisibleTab).
// - Save the screenshot, the PDF tab's ID, and its URL to chrome.storage.session
//   so the editor page can read them.
// - Open src/editor/editor.html in a new tab next to the PDF.
//
// WHAT DOES NOT GO HERE
// Drawing, cropping, or talking to Anki. Those belong to the editor and lib/ files.
//
// RELATED FILES
// manifest.json (declares the shortcut, permissions, and points to this file)
// src/editor/editor.js (reads what this file saves)
