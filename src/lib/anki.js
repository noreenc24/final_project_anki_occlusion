// anki.js — the connection to Anki
//
// ROLE
// The only file that talks to AnkiConnect (the Anki add-on, code 2055492159), which listens at
// http://127.0.0.1:8765 while Anki desktop is running. Other files call these functions
// instead of building requests themselves.
//
// WHAT GOES HERE
// Step 5:
// - invoke(action, params): send one request to AnkiConnect and return its result,
//   turning "can't connect" into a readable message ("Open Anki and try again").
// - requestPermission(): one-time approval prompt in Anki for this extension.
// - deckNames(): list of decks for the dropdown.
// - findImageOcclusionModel(): find Anki's built-in Image Occlusion note type by what it is
//   (its stock kind, or its Occlusion + Image fields), since its name can be translated or renamed.
// Step 6:
// - storeMediaFile(filename, base64): save the cropped PNG into Anki's media folder.
// - addImageOcclusionNote(...): create the note; Anki makes one card per box.
// Step 7:
// - deleteNotes(ids): used by the Undo button.
//
// IMPORTANT
// Always add notes to the user's existing built-in Image Occlusion note type.
// Never create a copy, or Anki won't treat the cards as image occlusion.

const ANKI_URL = "http://127.0.0.1:8765";
const ANKI_VERSION = 6;

// Anki marks note types made from its built-in templates with this number for Image Occlusion.
const IMAGE_OCCLUSION_KIND = 6;

// Send one action to AnkiConnect and return its result. Throws an Error with a readable message.
export async function invoke(action, params = {}) {
  let response;
  try {
    // The body is a plain string, so the browser sends it as text/plain. That keeps it a
    // "simple" request with no extra CORS preflight; AnkiConnect parses the JSON either way.
    response = await fetch(ANKI_URL, {
      method: "POST",
      body: JSON.stringify({ action, version: ANKI_VERSION, params }),
    });
  } catch {
    // fetch only throws when it gets no usable reply: Anki is closed, AnkiConnect isn't
    // installed, or Anki hasn't approved this extension yet (the reply is blocked by CORS).
    throw new Error(
      "Can't reach Anki. Open Anki (with AnkiConnect installed), approve this extension if asked, and try again."
    );
  }
  // AnkiConnect always replies { result, error }; error is null when it worked.
  const { result, error } = await response.json();
  if (error) throw new Error(`Anki: ${error}`);
  return result;
}

// Ask Anki to trust this extension. The first time, Anki shows an approval dialog;
// after you accept, it remembers and answers "granted" right away.
export async function requestPermission() {
  const { permission } = await invoke("requestPermission");
  if (permission !== "granted") {
    throw new Error("Anki didn't allow this extension. Try again and click Yes in Anki's dialog.");
  }
}

// All deck names, alphabetical (e.g. ["Default", "Neuro", "Neuro::Spinal cord"]).
export async function deckNames() {
  const names = await invoke("deckNames");
  return names.sort((a, b) => a.localeCompare(b));
}

// Find the user's built-in Image Occlusion note type. Returns { name, fields }, where
// fields are its field names in order (English: Occlusion, Image, Header, Back Extra, Comments).
export async function findImageOcclusionModel() {
  const namesAndIds = await invoke("modelNamesAndIds"); // { "Basic": 1700000000000, ... }
  const models = await invoke("findModelsById", { modelIds: Object.values(namesAndIds) });

  const hasIoFields = (m) => {
    const names = m.flds.map((f) => f.name);
    return names.includes("Occlusion") && names.includes("Image");
  };
  // Prefer Anki's own marker; fall back to the field names (English Anki).
  const io =
    models.find((m) => m.originalStockKind === IMAGE_OCCLUSION_KIND) ?? models.find(hasIoFields);

  if (!io) {
    throw new Error(
      "No Image Occlusion note type found. In Anki: Tools → Manage Note Types → Add → “Add: Image Occlusion”."
    );
  }
  return { name: io.name, fields: io.flds.map((f) => f.name) };
}

// Save a file into Anki's media folder. `base64` is the file's bytes as base64 text
// (without the "data:image/png;base64," prefix). Returns the filename Anki stored it under.
export async function storeMediaFile(filename, base64) {
  return invoke("storeMediaFile", { filename, data: base64 });
}

// Create one Image Occlusion note; Anki makes one card per {{cN::...}} in `occlusion`.
// `model` is what findImageOcclusionModel() returned. Returns the new note's ID.
export async function addImageOcclusionNote({ deck, model, imageFilename, occlusion }) {
  // Fill fields by position, not by name: in the built-in note type, field 0 is Occlusion
  // and field 1 is Image, whatever language Anki is in.
  const [occlusionField, imageField] = model.fields;
  return invoke("addNote", {
    note: {
      deckName: deck,
      modelName: model.name,
      fields: {
        [occlusionField]: occlusion,
        [imageField]: `<img src="${imageFilename}">`,
      },
      // AnkiConnect normally refuses a note whose first field matches an existing note's.
      // Two different diagrams can have identical box layouts, so allow it.
      options: { allowDuplicate: true },
    },
  });
}

// Delete notes (and all their cards) by ID. Used by the Undo button.
export async function deleteNotes(ids) {
  return invoke("deleteNotes", { notes: ids });
}
