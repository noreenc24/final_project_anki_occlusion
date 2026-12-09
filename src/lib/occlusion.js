// occlusion.js — converts boxes to Anki's Image Occlusion format
//
// ROLE
// Pure logic: no page, no Anki, no Chrome APIs. That makes it easy to unit-test.
//
// WHAT GOES HERE (Step 4b in README)
// - boxesToOcclusionField(boxes, imageWidth, imageHeight, { hideAll }):
//   turn boxes in pixels into the text Anki stores in the note's Occlusion field.
//   One entry per box, positions as fractions of the image size, numbered c1, c2, ...:
//     {{c1::image-occlusion:rect:left=.21:top=.34:width=.12:height=.05:oi=1}}
//   Each cN becomes its own card.
// - hideAll: true adds oi=1 ("hide all, guess one"); false leaves it out ("hide one, guess one").
//   Confirm this behavior in Anki during the day-one checks.
//
// RELATED FILES
// test/occlusion.test.js

// Boxes in pixels -> the text for the note's Occlusion field.
//   boxes:       [{ x, y, w, h }, ...] in the cropped image's pixels
//   imageWidth,  imageHeight: the cropped image's size in pixels
//   hideAll:     true = "hide all, guess one" (default); false = "hide one, guess one"
export function boxesToOcclusionField(boxes, imageWidth, imageHeight, { hideAll = true } = {}) {
  return boxes
    .map((box, i) => {
      const parts = [
        "rect",
        `left=${fraction(box.x, imageWidth)}`,
        `top=${fraction(box.y, imageHeight)}`,
        `width=${fraction(box.w, imageWidth)}`,
        `height=${fraction(box.h, imageHeight)}`,
      ]; 
      if (hideAll) parts.push("oi=1"); // "hide all, guess one" (default). Otherwise "hide one, guess one".
      // i starts at 0, cloze numbers start at 1: c1, c2, ...
      return `{{c${i + 1}::image-occlusion:${parts.join(":")}}}`;
    })
    .join("<br>");
}

// value / total, rounded to 4 decimals, written like Anki does: .2100 -> ".21", 1 -> "1".
function fraction(value, total) {
  const rounded = Number((value / total).toFixed(4)); // Number() drops trailing zeros
  return String(rounded).replace(/^0\./, "."); // "0.21" -> ".21"
}
