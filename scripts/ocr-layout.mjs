export function termCount(width, height) {
  const narrow = width < 700;
  const count = Math.floor(height / (narrow ? 520 : 360));
  return narrow
    ? Math.max(5, Math.min(9, count))
    : Math.max(8, Math.min(16, count));
}

// Each band gets one term. Search gaps beside and between lines, starting
// near the preferred column so the largest empty region cannot win every time.
function findOcrSlot(boxes, band, width, height, targetX, targetY) {
  const nearby = boxes.filter(
    box => box.top < band.bottom && box.bottom > band.top,
  );
  const rows = new Set([targetY, band.top, band.bottom - height]);
  for (const box of nearby) rows.add(box.bottom).add(box.top - height);
  let best = null;
  let distance = Infinity;
  for (const y of rows) {
    if (y < band.top || y + height > band.bottom) continue;
    let left = band.left;
    const checkGap = (right) => {
      right = Math.min(right, band.right);
      if (right - left < width) return;
      const x = Math.max(left, Math.min(targetX, right - width));
      const score = (x - targetX) ** 2 + ((y - targetY) / 2) ** 2;
      if (score < distance) {
        distance = score;
        best = { left: x, top: y, right: x + width, bottom: y + height };
      }
    };
    for (const box of nearby) {
      if (box.bottom <= y || box.top >= y + height) continue;
      checkGap(box.left);
      left = Math.max(left, box.right);
    }
    checkGap(band.right);
    if (distance === 0) break;
  }
  return best && { box: best, distance };
}

export function placeTerms(items, boxes, pageWidth, pageHeight, top) {
  const margin = pageWidth < 700 ? 12 : 20;
  const bandHeight = (pageHeight - top) / items.length;
  const contentBoxes = [...boxes].sort((a, b) => a.left - b.left);
  const remaining = items.map((_, index) => index);
  const positions = [];
  const columns = [0.83, 0.5, 0.17];
  for (let i = 0; i < items.length; i++) {
    const last = i === items.length - 1;
    const band = {
      left: margin,
      right: pageWidth - margin,
      top: top + i * bandHeight + 16,
      bottom: last ? pageHeight - 8 : top + (i + 1) * bandHeight - 16,
    };
    const lane = last ? 0.17 : columns[i % columns.length];
    const center = pageWidth * (lane + items[i].jitter * 0.16);
    // Try a narrower label if the preferred area is crowded.
    let choice = -1;
    let best = null;
    for (const [index, item] of remaining.entries()) {
      const { width, height } = items[item];
      const x = center - width / 2;
      const y = band.top + (band.bottom - band.top - height) *
        (0.3 + items[i].offset * 0.4);
      const slot = findOcrSlot(contentBoxes, band, width, height, x, y);
      if (!slot || (best && slot.distance >= best.distance)) continue;
      best = slot;
      choice = index;
      if (slot.distance < 64 ** 2) break;
    }
    if (!best) continue;
    const [index] = remaining.splice(choice, 1);
    positions.push({ index, box: best.box });
  }
  return positions;
}
