// Two small jobs on cover pictures, done with Electron's own image tools (no
// extra package), once per cover:
//   - trimEdges: cuts off a plain light border, like the white margin of a
//     screenshot taken around a cover.
//   - spineColor: the colour down a cover's left edge, which is usually the
//     colour of the real spine. The Library's Spines look paints books with it.
const { nativeImage } = require('electron');

const TOLERANCE = 30; // how far (0-255 per channel) a pixel may be from the border colour
const MOSTLY = 0.97; // share of a line that must match (JPEG noise, a stray dot)
const MAX_CUT = 0.25; // never cut more than a quarter from one side

// The bitmap is BGRA, 4 bytes a pixel.
function pixel(bytes, width, x, y) {
  const i = (y * width + x) * 4;
  return [bytes[i + 2], bytes[i + 1], bytes[i]];
}

const near = (a, b) => Math.abs(a[0] - b[0]) <= TOLERANCE && Math.abs(a[1] - b[1]) <= TOLERANCE && Math.abs(a[2] - b[2]) <= TOLERANCE;

// Light and grey (white, off-white, light grey): a page around a cover, not
// part of the cover itself. Dark borders are left alone, since many covers
// really are black at the edge.
const isMargin = ([r, g, b]) => Math.min(r, g, b) >= 215 && Math.max(r, g, b) - Math.min(r, g, b) <= 24;

// The area left after cutting the plain border, or null if there's none.
function trimRect(image) {
  const { width, height } = image.getSize();
  if (width < 40 || height < 40) return null;
  const bytes = image.toBitmap();
  const line = (side, n) => {
    const points = [];
    const long = side === 'top' || side === 'bottom' ? width : height;
    for (let k = 0; k < long; k++) {
      if (side === 'top') points.push(pixel(bytes, width, k, n));
      if (side === 'bottom') points.push(pixel(bytes, width, k, height - 1 - n));
      if (side === 'left') points.push(pixel(bytes, width, n, k));
      if (side === 'right') points.push(pixel(bytes, width, width - 1 - n, k));
    }
    return points;
  };
  const cut = {};
  for (const side of ['top', 'bottom', 'left', 'right']) {
    const outer = line(side, 0);
    const ref = [0, 1, 2].map((c) => Math.round(outer.reduce((sum, p) => sum + p[c], 0) / outer.length));
    cut[side] = 0;
    if (!isMargin(ref)) continue;
    const limit = Math.floor((side === 'top' || side === 'bottom' ? height : width) * MAX_CUT);
    while (cut[side] < limit) {
      const points = line(side, cut[side]);
      if (points.filter((p) => near(p, ref)).length < points.length * MOSTLY) break;
      cut[side] += 1;
    }
  }
  if (cut.top + cut.bottom + cut.left + cut.right < 3) return null;
  return { x: cut.left, y: cut.top, width: width - cut.left - cut.right, height: height - cut.top - cut.bottom };
}

// JPEG bytes of the trimmed picture, or null when there was nothing to trim.
function trimEdges(bytes) {
  const image = nativeImage.createFromBuffer(bytes);
  if (image.isEmpty()) return null;
  const rect = trimRect(image);
  return rect ? image.crop(rect).toJPEG(90) : null;
}

// '#rrggbb': the cover's main colour, the one covering the most of it, with
// strong colours counting more than greys (so The Housemaid is blue, not a
// muddy average). Near-white and near-black only win when there's nothing
// else. '' if the picture can't be read.
function spineColor(bytes) {
  const image = nativeImage.createFromBuffer(bytes);
  if (image.isEmpty()) return '';
  const small = image.resize({ width: 24, height: 36, quality: 'good' });
  const { width, height } = small.getSize();
  const px = small.toBitmap();
  const groups = new Map(); // similar colours (16 steps a channel) -> { weight, sum }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(px, width, x, y);
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const saturation = max ? (max - min) / max : 0;
      const plain = max > 235 && saturation < 0.12 ? 0.15 : max < 28 ? 0.25 : 1;
      const key = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4);
      const group = groups.get(key) || { weight: 0, n: 0, sum: [0, 0, 0] };
      group.weight += plain * (0.35 + saturation);
      group.n += 1;
      group.sum[0] += r; group.sum[1] += g; group.sum[2] += b;
      groups.set(key, group);
    }
  }
  const best = [...groups.values()].sort((x, y) => y.weight - x.weight)[0];
  const rgb = best.sum.map((v) => Math.round(v / best.n));
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

// Hue, saturation and lightness (0-1) of an [r, g, b] in 0-255.
function hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

// A real colour, not black, white or grey.
function colourful(hex) {
  if (!/^#[0-9a-f]{6}$/.test(hex)) return false;
  const n = parseInt(hex.slice(1), 16);
  const [, s, l] = hsl([n >> 16, (n >> 8) & 255, n & 255]);
  return s >= 0.25 && l > 0.1 && l < 0.92;
}

// '#rrggbb' for the glow on a book's page. The main colour (spineColor) when
// it is a real colour; when the cover is mostly black, white or grey, the real
// colour that covers most of it (Harry Potter 1's black cover glows purple,
// a white cover with a green title glows green). Counted by area, so a small
// bright sticker can't win. '' when the cover has no colour at all.
function glowColor(bytes, main = spineColor(bytes)) {
  if (colourful(main)) return main;
  const image = nativeImage.createFromBuffer(bytes);
  if (image.isEmpty()) return '';
  const small = image.resize({ width: 48, quality: 'good' });
  const { width, height } = small.getSize();
  const px = small.toBitmap();
  const bins = Array.from({ length: 18 }, () => ({ n: 0, sum: [0, 0, 0] })); // 20 degrees of hue each
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const rgb = pixel(px, width, x, y);
      const [h, s, l] = hsl(rgb);
      if (l < 0.08 || l > 0.86 || s < 0.12) continue; // black, white and grey don't count
      const bin = bins[Math.min(17, Math.floor(h * 18))];
      bin.n += 1;
      bin.sum[0] += rgb[0]; bin.sum[1] += rgb[1]; bin.sum[2] += rgb[2];
    }
  }
  const best = bins.reduce((a, b) => (b.n > a.n ? b : a));
  if (best.n < width * height * 0.003) return '';
  const rgb = best.sum.map((v) => Math.round(v / best.n));
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

module.exports = { trimEdges, spineColor, glowColor, colourful, trimRect };
