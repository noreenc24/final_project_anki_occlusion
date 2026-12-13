// anki.js is how the chrome extension connects to Anki

// Its job is to:
// 1. (step 5) connect w/ AnkiConnect to find user's built-in Image Occlusion note type,
// 2. (step 6) save the cropped PNG into Anki's media folder, and
// 3. (step 7) create one note with one card per box, and allow the user to delete cards via Undo

const ANKI_URL = "http://127.0.0.1:8765";
const ANKI_VERSION = 6;

// Anki marks note types made from its built-in templates with the number 6 for Image Occlusion
const IMAGE_OCCLUSION_KIND = 6;

// sends 1 action to AnkiConnect (AnkiConect has ~100 predefined action names)
// and return its result or throws an error
export async function invoke(action, params = {}) {
  let response;
  try {
    response = await fetch(ANKI_URL, {
      method: "POST",
      body: JSON.stringify({ action, version: ANKI_VERSION, params }),
    });
  } catch {
    // if Anki doesn't answer or no usable reply, throw readable error to user
    throw new Error(
      "Can't reach Anki. Open Anki (with AnkiConnect installed), approve this extension if asked, and try again."
    );
  }

  // AnkiConnect always replies { result, error }; error is null when it worked.
  const { result, error } = await response.json();
  if (error) throw new Error(`Anki: ${error}`);
  return result;
}

// asks Anki to trust this extension, only shows up on the first time
export async function requestPermission() {
  const { permission } = await invoke("requestPermission");
  if (permission !== "granted") {
    throw new Error("Anki didn't allow this extension. Try again and click Yes in Anki's dialog.");
  }
}

// gets user's list of deck names alphabetically, including "Default" deck
export async function deckNames() {
  const names = await invoke("deckNames");
  return names.sort((a, b) => a.localeCompare(b));
}

// Finds user's built-in Image Occlusion note type and returns { name, fields }
// ex: English: Occlusion, Image, Header, Back Extra, Comments)
export async function findImageOcclusionModel() {
  const namesAndIds = await invoke("modelNamesAndIds"); // { "Basic": 1700000000000, ... }
  const models = await invoke("findModelsById", { modelIds: Object.values(namesAndIds) });

  const hasIoFields = (m) => {
    const names = m.flds.map((f) => f.name);
    return names.includes("Occlusion") && names.includes("Image");
  };
  const io =
    models.find((m) => m.originalStockKind === IMAGE_OCCLUSION_KIND) ?? models.find(hasIoFields);

  if (!io) {
    throw new Error(
      "No Image Occlusion note type found. In Anki: Tools → Manage Note Types → Add → “Add: Image Occlusion”."
    );
  }
  return { name: io.name, fields: io.flds.map((f) => f.name) };
}

// saves a file (the cropped image) into Anki's media folder, returns the filename Anki stored it under
export async function storeMediaFile(filename, base64) {
  return invoke("storeMediaFile", { filename, data: base64 });
}

// creates an Image Occlusion note (Anki makes one card per box) and returns the new note's ID
export async function addImageOcclusionNote({ deck, model, imageFilename, occlusion }) {
  const [occlusionField, imageField] = model.fields; // model is what findImageOcclusionModel() returned
  return invoke("addNote", {
    note: {
      deckName: deck,
      modelName: model.name,
      fields: {
        [occlusionField]: occlusion,
        [imageField]: `<img src="${imageFilename}">`,
      },
      // AnkiConnect normally refuses a note whose first field matches an existing note's, but
      // 2 different diagrams can have identical box layouts, so allow this scenario
      options: { allowDuplicate: true },
    },
  });
}

// delete a note and all their cards by ID, used by the Undo button
export async function deleteNotes(ids) {
  return invoke("deleteNotes", { notes: ids });
}
