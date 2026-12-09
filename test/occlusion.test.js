// occlusion.test.js — unit tests for src/lib/occlusion.js
//
// ROLE
// Check the box-to-Anki-format conversion without needing Chrome or Anki.
// Run with Node's built-in test runner: node --test test/*.test.js
//
// WHAT GOES HERE (Step 4b in README)
// - Two boxes on a 1000x1000 image produce the expected c1/c2 entries with oi=1.
// - hideAll: false leaves out oi=1.
// - Values are rounded to 4 decimals.

import { test } from "node:test";
import assert from "node:assert/strict";
import { boxesToOcclusionField } from "../src/lib/occlusion.js";

const twoBoxes = [
  { x: 210, y: 340, w: 120, h: 50 },
  { x: 500, y: 0, w: 500, h: 1000 }, // touches the right and bottom edges
];

test("two boxes on a 1000x1000 image produce c1 and c2 with oi=1", () => {
  assert.equal(
    boxesToOcclusionField(twoBoxes, 1000, 1000),
    "{{c1::image-occlusion:rect:left=.21:top=.34:width=.12:height=.05:oi=1}}" +
      "<br>" +
      "{{c2::image-occlusion:rect:left=.5:top=0:width=.5:height=1:oi=1}}"
  );
});

test("hideAll: false leaves out oi=1", () => {
  assert.equal(
    boxesToOcclusionField(twoBoxes.slice(0, 1), 1000, 1000, { hideAll: false }),
    "{{c1::image-occlusion:rect:left=.21:top=.34:width=.12:height=.05}}"
  );
});

test("values are rounded to 4 decimals", () => {
  // 1/3 = 0.333333... and 2/3 = 0.666666...
  assert.equal(
    boxesToOcclusionField([{ x: 1, y: 2, w: 1, h: 1 }], 3, 3),
    "{{c1::image-occlusion:rect:left=.3333:top=.6667:width=.3333:height=.3333:oi=1}}"
  );
});

test("x and w use the width, y and h use the height (non-square image)", () => {
  // 200 wide, 100 tall: the same 50px is .25 horizontally but .5 vertically.
  assert.equal(
    boxesToOcclusionField([{ x: 50, y: 50, w: 50, h: 50 }], 200, 100),
    "{{c1::image-occlusion:rect:left=.25:top=.5:width=.25:height=.5:oi=1}}"
  );
});
