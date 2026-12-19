import test from "node:test";
import assert from "node:assert/strict";
import { placeTerms, termCount } from "../scripts/ocr-layout.mjs";

const term = (width) => ({ width, height: 16, jitter: 0, offset: 0.5 });
const overlaps = (a, b) =>
  a.left < b.right && a.right > b.left &&
  a.top < b.bottom && a.bottom > b.top;

test("terms use gaps throughout both columns instead of collecting on the left", () => {
  const items = Array.from({ length: termCount(1280, 3000) }, () => term(150));
  const boxes = [{ left: 60, right: 440, top: 80, bottom: 720 }];
  for (let top = 100; top < 3000; top += 135) {
    boxes.push({ left: 520, right: 1210, top, bottom: top + 90 });
  }
  const positions = placeTerms(items, boxes, 1280, 3000, 72);
  const centers = positions.map(({ box }) => (box.left + box.right) / 2);
  assert.ok(centers.some(x => x < 400));
  assert.ok(centers.some(x => x > 500 && x < 800));
  assert.ok(centers.some(x => x > 900));
  assert.ok(positions[0].box.top < 500);
  assert.ok(positions.at(-1).box.top > 2550);
  assert.equal(positions.length, items.length);
  assert.equal(new Set(positions.map(p => p.index)).size, items.length);
  for (const [i, { box }] of positions.entries()) {
    assert.ok(!boxes.some(rect => overlaps(rect, box)));
    if (i) assert.ok(box.top >= positions[i - 1].box.bottom + 32);
  }
});

test("a narrow gap can use a shorter term without duplicating it", () => {
  const boxes = [
    { left: 288, right: 320, top: 0, bottom: 300 },
    { left: 0, right: 180, top: 0, bottom: 300 },
  ];
  const result = placeTerms([term(200), term(90)], boxes, 320, 540, 60);
  assert.deepEqual(result.map(p => p.index), [1, 0]);
  assert.ok(result[0].box.left >= 180 && result[0].box.right <= 288);
  assert.ok(result[1].box.left >= 12 && result[1].box.right <= 308);
});

test("an expanded figure is left clear even when it occupies a whole band", () => {
  const items = [term(140), term(160), term(180)];
  const figure = { left: 0, right: 390, top: 260, bottom: 460 };
  const before = placeTerms(items, [], 390, 660, 60);
  const expanded = placeTerms(items, [figure], 390, 660, 60);
  assert.equal(expanded.length, 2);
  assert.ok(expanded.every(({ box }) => !overlaps(box, figure)));
  assert.deepEqual(placeTerms(items, [], 390, 660, 60), before);
});

test("long documents retain the desktop and phone term limits", () => {
  assert.equal(termCount(390, 100000), 9);
  assert.equal(termCount(1440, 100000), 16);
});

test("the final term can sit between the sticky profile and the footer", () => {
  const items = Array.from({ length: 8 }, () => term(150));
  const profile = { left: 48, right: 480, top: 72, bottom: 2918 };
  const result = placeTerms(items, [profile], 1351, 2946, 72);
  const last = result.at(-1).box;
  assert.ok(last.top >= profile.bottom && last.bottom <= 2946 - 8);
  assert.ok(last.right < profile.right);
});
