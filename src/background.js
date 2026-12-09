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

// The shortcut is registered as "_execute_action" in manifest.json, so pressing Alt+Shift+O
// counts as clicking the toolbar icon. One listener handles both.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    // Screenshot of what's visible in the current window, as a "data:image/png;base64,..." string.
    // PNG (not JPEG) keeps small label text sharp. Allowed because of the "activeTab" permission.
    const screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });

    // Hand everything to the editor page. storage.session lives in memory and is cleared
    // when Chrome closes. sourceTabId lets the editor return to this tab when it's done.
    await chrome.storage.session.set({
      capture: { screenshot, sourceTabId: tab.id, sourceUrl: tab.url },
    });

    // Open the editor right after the source tab. openerTabId groups them so closing the
    // editor sends Chrome back to the source tab.
    await chrome.tabs.create({
      url: chrome.runtime.getURL("src/editor/editor.html"),
      index: tab.index + 1,
      openerTabId: tab.id,
    });
  } catch (err) {
    // Fails on pages Chrome protects (chrome://, the Web Store) and on file:// PDFs unless
    // "Allow access to file URLs" is turned on for this extension.
    console.error("Capture failed:", err);
  }
});
