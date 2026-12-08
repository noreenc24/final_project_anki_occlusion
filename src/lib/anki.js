// anki.js — the connection to Anki
//
// ROLE
// The only file that talks to AnkiConnect (the Anki add-on, code 2055492159), which listens at
// http://127.0.0.1:8765 while Anki desktop is running. Other files call these functions
// instead of building requests themselves.
//
// WHAT GOES HERE (Step 5 in README)
// - invoke(action, params): send one request to AnkiConnect and return its result,
//   turning "can't connect" into a readable message ("Open Anki and try again").
// - requestPermission(): one-time approval prompt in Anki for this extension.
// - deckNames(): list of decks for the dropdown.
// - findImageOcclusionModel(): find Anki's built-in Image Occlusion note type by its fields
//   (Occlusion + Image), since its name can be translated or renamed.
// - storeMediaFile(filename, base64): save the cropped PNG into Anki's media folder.
// - addImageOcclusionNote(...): create the note; Anki makes one card per box.
// - deleteNotes(ids): used by the Undo button.
//
// IMPORTANT
// Always add notes to the user's existing built-in Image Occlusion note type.
// Never create a copy, or Anki won't treat the cards as image occlusion.
