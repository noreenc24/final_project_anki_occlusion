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
