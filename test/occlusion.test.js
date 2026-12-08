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
