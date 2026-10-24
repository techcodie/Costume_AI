/**
 * DOMINANT COLOURS FROM AN IMAGE — pixel arithmetic, no model call, no cost.
 *
 * Moved here, unchanged, from `components/PalettePanel.tsx` when the Students
 * workspace's study boards needed the same extraction: one implementation, two
 * callers. Two copies would drift in the direction that matters most — the same
 * image giving a designer one set of swatches and a student another.
 *
 * Median-cut rather than k-means: it is deterministic without a seed, which
 * means the same image gives the same swatches every time. k-means with random
 * initialisation would give a designer different colours on a second upload of
 * the same board, and they would be right to distrust it.
 *
 * The image is decoded in the browser and never sent anywhere. That is not only
 * a cost decision: a reference board is other people's photographs, and the
 * fewer places it goes the better.
 */
export function extractSwatches(data: Uint8ClampedArray, want: number): string[] {
  const pixels: [number, number, number][] = [];
  // Every 40th pixel. A 1024x1024 board is a million pixels and the histogram
  // does not need them; sampling keeps this inside a frame.
  for (let i = 0; i < data.length; i += 4 * 40) {
    const a = data[i + 3] ?? 0;
    if (a < 200) continue;
    pixels.push([data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0]);
  }
  if (pixels.length === 0) return [];

  let boxes: [number, number, number][][] = [pixels];
  while (boxes.length < want) {
    // Split the box with the widest channel — the standard median cut. Ties go
    // to the first, which is deterministic because the array order is.
    let widest = -1;
    let bestBox = -1;
    let bestChannel = 0;
    for (const [bi, box] of boxes.entries()) {
      if (box.length < 2) continue;
      for (const ch of [0, 1, 2]) {
        let lo = 255;
        let hi = 0;
        for (const p of box) {
          const v = p[ch] ?? 0;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        if (hi - lo > widest) { widest = hi - lo; bestBox = bi; bestChannel = ch; }
      }
    }
    if (bestBox < 0) break;
    const box = boxes[bestBox] ?? [];
    const sorted = [...box].sort((p, q) => (p[bestChannel] ?? 0) - (q[bestChannel] ?? 0));
    const mid = Math.floor(sorted.length / 2);
    boxes = [
      ...boxes.slice(0, bestBox),
      sorted.slice(0, mid),
      sorted.slice(mid),
      ...boxes.slice(bestBox + 1),
    ];
  }

  return boxes.filter((b) => b.length > 0).map((box) => {
    const n = box.length;
    const sum = box.reduce<[number, number, number]>(
      (acc, p) => [acc[0] + (p[0] ?? 0), acc[1] + (p[1] ?? 0), acc[2] + (p[2] ?? 0)],
      [0, 0, 0],
    );
    const hex = sum
      .map((c) => Math.round(c / n).toString(16).padStart(2, '0'))
      .join('');
    return `#${hex}`;
  });
}
