// occlusion.js converts boxes to Anki's Image Occlusion format

// Its job is to:
// 1. (step 4b) turn user-drawn boxes (in pixels) into the Occlusion field's contents
// AKA a string describing each box's position as fractions of the cropped image
// Ex:{{c1::image-occlusion:rect:left=.21:top=.34:width=.12:height=.05:oi=1}}

// converts the position and size of user's boxes (in pixels) into fractions of the image,
// numbers each box (since each number becomes its own card) 
// text Anki stores in the note's Occlusion field, one entry per box, positions as fractions of the image size, numbered c1, c2, ...:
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

      // hideAll is always true = "hide all, guess one" (default)
      // but if it were to be false = "hide one, guess one"
      if (hideAll) parts.push("oi=1"); 
      // i starts at 0, cloze numbers start at 1: c1, c2, ...
      return `{{c${i + 1}::image-occlusion:${parts.join(":")}}}`;
    })
    .join("<br>");
}

// helper func to make sure the (value / total) result is rounded to 4 decimals (written like Anki does, like .2100 -> ".21")
function fraction(value, total) {
  const rounded = Number((value / total).toFixed(4)); // Number() drops trailing zeros
  return String(rounded).replace(/^0\./, "."); // "0.21" -> ".21"
}
