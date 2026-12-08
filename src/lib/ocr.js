// ocr.js — "Auto-detect labels" (stretch goal)
//
// ROLE
// Find text labels in the cropped diagram and return boxes for them.
// The editor only needs detectLabels(canvas) -> [{ x, y, w, h }] in image pixels,
// so everything about OCR stays inside this file.
//
// WHAT GOES HERE (Step 8 in README — build after the main flow works end to end)
// 1. Bundle Tesseract.js inside the extension (extensions can't load code from the web).
// 2. Enlarge the image 2x before recognizing text.
// 3. Use sparse-text mode (page segmentation mode 11) — built for scattered labels.
// 4. Drop low-confidence words and single characters.
// 5. Merge nearby words on the same line into one box ("Lateral" + "cord").
// 6. Pad each box by a few pixels so the label is fully hidden.
// 7. Return boxes in the original image's pixels.
