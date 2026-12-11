// background.js is Chrome's background script (a "service worker") for the extension. 
// It has no page of its own, runs only when an event happens. 

// Its job is to:
// 1. take a screenshot by listening for keyboard shortcut OR clicks on the extentsion toolbar icon, and 
// 2. open the editor tab next to the source PDF tab

// this listener handles both the keyboard shortcut and the toolbar icon click
chrome.action.onClicked.addListener(async (tab) => {
  try {
    // 1. take a screenshot of what's visible in the current window, as a png
    const screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });

    // 2. hand screenshot to the editor page tab and saves current active tab to chrome.storage.session so the editor tab can read them.
    // storage.session lives in memory, is cleared when Chrome closes. sourceTabId lets the editor return to this tab when user is done
    await chrome.storage.session.set({
      capture: { screenshot, sourceTabId: tab.id, sourceUrl: tab.url },
    });

    // 3. open editor tab right after the source tab
    await chrome.tabs.create({
      url: chrome.runtime.getURL("src/editor/editor.html"),
      index: tab.index + 1,
      openerTabId: tab.id, // groups editor and source tabs so closing editor tab sends Chrome back to source tab
    });
  } catch (err) {
    // Fails on pages Chrome protects (chrome://, the Web Store) and on file:// PDFs unless
    // "Allow access to file URLs" is turned on for this extension.
    console.error("Capture failed:", err);
  }
});
