'use strict';
// What the camera sees: where the book is in the picture, whether the light and the hand
// are good enough, and how to snip the book out and lay it flat.
//
// Everything here is arithmetic on pixels, done on this device. A picture is
// { data, width, height } with four numbers a pixel, as a canvas gives it; a shape is its
// four corners [top left, top right, bottom right, bottom left], each [x, y].
//
// The edges are looked for near a box the reader lines the book up with, which is what
// makes this dependable: for each side, every straight line close to that side of the box
// is tried, and the one the picture changes most sharply along is taken.

// The kinds of photo, and for each the shapes a thing of that kind comes in, as its width
// against its height. The first shape is the usual one.
const photoFrames = {
  Cover: {
    hint: 'Line the front cover up with the box.',
    shapes: [
      ['Tall', 2 / 3],
      ['Square', 1],
      ['Wide', 4 / 3],
    ],
  },
  Spine: {
    hint: 'Stand the spine upright in the box.',
    shapes: [
      ['Medium', 1 / 7],
      ['Thin', 1 / 12],
      ['Thick', 1 / 4],
    ],
  },
  'Sprayed edges': {
    hint: 'Stand the edge of the pages upright in the box.',
    shapes: [
      ['Medium', 1 / 6],
      ['Thin', 1 / 10],
      ['Thick', 1 / 4],
    ],
  },
  Box: {
    hint: 'Line the front of the box up with the frame.',
    shapes: [
      ['Wide', 4 / 3],
      ['Square', 1],
      ['Tall', 5 / 7],
    ],
  },
  Case: {
    hint: 'Line the front of the case up with the box.',
    shapes: [
      ['Tall', 5 / 7],
      ['Square', 1],
      ['Wide', 4 / 3],
    ],
  },
  Photo: {
    hint: 'Line it up with the box.',
    shapes: [
      ['Square', 1],
      ['Tall', 2 / 3],
      ['Wide', 4 / 3],
    ],
  },
};

// ---- The box ------------------------------------------------------------------------------
/** The box to line something up with: as large as leaves a margin, in the middle. */
function guideBox(width, height, aspect, fill = 0.84) {
  const h = Math.min(height * fill, (width * fill) / aspect),
    w = h * aspect,
    x = (width - w) / 2,
    y = (height - h) / 2;
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}
const scaleShape = (shape, by) => shape.map(([x, y]) => [x * by, y * by]);
/** A shape drawn in a little on every side, by a share of its size. */
function drawnIn(shape, by) {
  const x = shape.reduce((sum, p) => sum + p[0], 0) / 4,
    y = shape.reduce((sum, p) => sum + p[1], 0) / 4,
    { width, height } = shapeSize(shape),
    // The same distance on each side, so that a narrow spine is not pinched at its ends only.
    less = Math.min(width, height) * by;
  return shape.map(([px, py]) => [
    px + (x - px) * (less / (width / 2)),
    py + (y - py) * (less / (height / 2)),
  ]);
}
const distance = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by);
/** How wide and tall a shape is, and how far it is from square on (0 is perfectly so). */
function shapeSize(shape) {
  const [a, b, c, d] = shape,
    top = distance(a, b),
    right = distance(b, c),
    bottom = distance(d, c),
    left = distance(a, d),
    uneven = (p, q) => Math.abs(p - q) / Math.max(p, q, 1);
  return {
    width: (top + bottom) / 2,
    height: (left + right) / 2,
    slant: Math.max(uneven(top, bottom), uneven(left, right)),
  };
}
/** Whether four corners make a shape that can be laid flat: going round, always turning one way. */
function isSoundShape(shape) {
  return shape.every((p, i) => {
    const q = shape[(i + 1) % 4],
      r = shape[(i + 2) % 4];
    return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) > 1;
  });
}

// ---- Finding the edges -----------------------------------------------------------------------
/**
 * The line one side of something lies along, near the side from p to q: { from, to, sure },
 * where `sure` is how much of the line there is an edge under (0 to 1). `out` and `into`
 * are how many pixels away from the shape, and into it, to look. A cover often has a frame
 * printed inside its edge, so with `outermost` the line furthest out is taken of those
 * that are clear enough; without it, as for a spine with others beside it, the nearest.
 */
function findSide(image, p, q, out, into, outermost) {
  const { data, width, height } = image,
    length = distance(p, q),
    // Along the side, and straight out from the shape.
    ax = (q[0] - p[0]) / length,
    ay = (q[1] - p[1]) / length,
    nx = ay,
    ny = -ax,
    samples = 40,
    step = Math.max(1, (out + into) / 70),
    places = Math.max(3, Math.floor((out + into) / step) + 1),
    change = new Float32Array(samples * places);
  const at = (x, y, c) => {
    const px = Math.min(width - 1, Math.max(0, Math.round(x))),
      py = Math.min(height - 1, Math.max(0, Math.round(y)));
    return data[(py * width + px) * 4 + c];
  };
  // How sharply the picture changes across each place, in whichever colour changes most.
  // The corners are left out: they are often rounded, or under a thumb.
  for (let s = 0; s < samples; s++) {
    const t = 0.07 + (0.86 * s) / (samples - 1),
      bx = p[0] + (q[0] - p[0]) * t,
      by = p[1] + (q[1] - p[1]) * t;
    for (let k = 0; k < places; k++) {
      const d = k * step - into,
        x = bx + nx * d,
        y = by + ny * d;
      if (x < 2 || y < 2 || x > width - 3 || y > height - 3) continue;
      let most = 0;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let w = -1; w <= 1; w++)
          sum +=
            at(x + nx * 1 + ax * w, y + ny * 1 + ay * w, c) +
            at(x + nx * 2 + ax * w, y + ny * 2 + ay * w, c) -
            at(x - nx * 1 + ax * w, y - ny * 1 + ay * w, c) -
            at(x - nx * 2 + ax * w, y - ny * 2 + ay * w, c);
        most = Math.max(most, Math.abs(sum) / 6);
      }
      change[s * places + k] = most;
    }
  }
  // What counts as an edge depends on how busy the picture is round here.
  const sorted = Float32Array.from(change).sort(),
    usual = sorted[Math.floor(sorted.length / 2)],
    least = Math.max(13, usual * 2.2),
    cap = least * 3.5;
  // A line may lean: it can end up to about seven degrees from where it starts.
  const lean = Math.max(2, Math.ceil((length * 0.12) / step));
  // The best line through each distance from the box, counted in half places.
  const through = new Array(places * 2).fill(null);
  let best = null;
  for (let a = 0; a < places; a++)
    for (let b = Math.max(0, a - lean); b <= Math.min(places - 1, a + lean); b++) {
      let sum = 0,
        on = 0;
      for (let s = 0; s < samples; s++) {
        const k = Math.round(a + ((b - a) * s) / (samples - 1)),
          here = change[s * places + k];
        sum += Math.min(here, cap);
        if (here >= least) on++;
      }
      // Of two good lines the nearer to the box is meant: it was lined up by hand.
      const off = Math.abs(((a + b) / 2) * step - into) / Math.max(out, into),
        score = (sum / samples) * (on / samples) * (1 - 0.35 * off);
      if (score <= (best?.score ?? 0) && !(outermost && score > (through[a + b]?.score ?? 0)))
        continue;
      const line = { score, a, b, sure: on / samples, sharp: sum / samples };
      if (!best || score > best.score) best = line;
      if (outermost && (!through[a + b] || score > through[a + b].score)) through[a + b] = line;
    }
  // Nothing there but one plain colour.
  if (!best) return { from: p, to: q, sure: 0 };
  if (outermost) {
    const clear = (line) =>
      line && line.sure >= 0.8 && line.sharp >= least * 1.15 && line.score >= best.score * 0.28;
    for (let m = through.length - 1; m >= 0; m--)
      if (clear(through[m])) {
        // The top of the rise it belongs to, a few pixels further in.
        best = through[m];
        for (let k = m; k >= Math.max(0, m - 8); k--)
          if (clear(through[k]) && through[k].score > best.score) best = through[k];
        break;
      }
  }
  const place = (k, t) => {
    const d = k * step - into;
    return [p[0] + (q[0] - p[0]) * t + nx * d, p[1] + (q[1] - p[1]) * t + ny * d];
  };
  // From where the line was measured out to the ends of the side.
  const from = place(best.a, 0.07),
    to = place(best.b, 0.93);
  return { from, to, sure: best.sure };
}
/** Where two lines, each through two points, cross; null when they run side by side. */
function crossing([p, q], [r, s]) {
  const ax = q[0] - p[0],
    ay = q[1] - p[1],
    bx = s[0] - r[0],
    by = s[1] - r[1],
    turn = ax * by - ay * bx;
  if (Math.abs(turn) < 1e-6) return null;
  const t = ((r[0] - p[0]) * by - (r[1] - p[1]) * bx) / turn;
  return [p[0] + ax * t, p[1] + ay * t];
}
/**
 * The four corners of something lined up with a shape: { shape, sure, sides }, or null when
 * there is nothing there. `sides` is how many of the four have an edge under them; one that
 * has none (white paper on a white table) is taken to be where the box is. `reach` is how
 * far from the box to look, as a share of its width and height.
 */
function findShape(image, near, reach = 0.2) {
  const { width, height } = shapeSize(near),
    // Something narrow may be a good deal wider or thinner than its box. A second, closer
    // look starts from where it was found, and stays near there.
    close = reach < 0.1,
    across = close
      ? Math.max(width * reach, 5)
      : Math.max(width * reach, Math.min(height * 0.06, width * 0.42)),
    along = close ? Math.max(Math.min(width, height) * reach, 5) : height * reach * 0.8;
  const sides = near.map((p, i) => {
    const q = near[(i + 1) % 4],
      far = i % 2 ? across : along,
      size = i % 2 ? width : height;
    return findSide(image, p, q, far, Math.min(far, size * 0.42), width > height * 0.4);
  });
  const good = sides.map((s) => s.sure >= 0.62),
    lines = sides.map((s, i) => (good[i] ? [s.from, s.to] : [near[i], near[(i + 1) % 4]]));
  if (good.filter(Boolean).length < 3) return null;
  // Each corner is where a side meets the one before it.
  const shape = lines.map((line, i) => crossing(lines[(i + 3) % 4], line));
  if (shape.some((p) => !p) || !isSoundShape(shape)) return null;
  const inside = ([x, y]) =>
    x > -image.width * 0.03 &&
    y > -image.height * 0.03 &&
    x < image.width * 1.03 &&
    y < image.height * 1.03;
  if (!shape.every(inside)) return null;
  return {
    shape,
    sure: sides.reduce((sum, s) => sum + s.sure, 0) / 4,
    sides: good.filter(Boolean).length,
  };
}
/**
 * The same in a picture nobody lined up, such as one from the photo library: boxes of
 * several sizes are tried, and the best find is kept.
 */
function findShapeAnywhere(image, aspect) {
  let best = null;
  for (const fill of [0.96, 0.84, 0.72, 0.6, 0.48])
    for (const shape of [aspect, aspect * 1.25, aspect * 0.8]) {
      const found = findShape(image, guideBox(image.width, image.height, shape, fill), 0.16);
      if (!found || found.sides < 4) continue;
      const { width, height } = shapeSize(found.shape),
        // Larger is better: a picture printed on a cover has edges too.
        score =
          found.sure * (0.6 + 0.4 * Math.sqrt((width * height) / (image.width * image.height)));
      if (!best || score > best.score) best = { ...found, score };
    }
  return best;
}

// ---- Snipping it out -----------------------------------------------------------------------------
/** The numbers that take a point of a flat w by h picture to its place in a shape. */
function flattening(shape, w, h) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = shape,
    dx1 = x1 - x2,
    dx2 = x3 - x2,
    dy1 = y1 - y2,
    dy2 = y3 - y2,
    sx = x0 - x1 + x2 - x3,
    sy = y0 - y1 + y2 - y3,
    det = dx1 * dy2 - dx2 * dy1,
    g = (sx * dy2 - dx2 * sy) / det,
    k = (dx1 * sy - sx * dy1) / det;
  return [
    (x1 - x0 + g * x1) / w,
    (x3 - x0 + k * x3) / h,
    x0,
    (y1 - y0 + g * y1) / w,
    (y3 - y0 + k * y3) / h,
    y0,
    g / w,
    k / h,
  ];
}
/** A shape cut out of a picture and laid flat, `longest` pixels on its longer side at most. */
function snip(image, shape, longest = 1000) {
  const size = shapeSize(shape),
    by = Math.min(1, longest / Math.max(size.width, size.height)),
    width = Math.max(1, Math.round(size.width * by)),
    height = Math.max(1, Math.round(size.height * by)),
    out = new Uint8ClampedArray(width * height * 4),
    [a, b, c, d, e, f, g, h] = flattening(shape, width, height),
    from = image.data,
    W = image.width,
    H = image.height;
  for (let y = 0, o = 0; y < height; y++)
    for (let x = 0; x < width; x++, o += 4) {
      const u = x + 0.5,
        v = y + 0.5,
        z = g * u + h * v + 1,
        px = Math.min(W - 1.001, Math.max(0, (a * u + b * v + c) / z - 0.5)),
        py = Math.min(H - 1.001, Math.max(0, (d * u + e * v + f) / z - 0.5)),
        ix = Math.floor(px),
        iy = Math.floor(py),
        fx = px - ix,
        fy = py - iy,
        i = (iy * W + ix) * 4,
        j = i + W * 4;
      for (let n = 0; n < 3; n++)
        out[o + n] =
          (from[i + n] * (1 - fx) + from[i + 4 + n] * fx) * (1 - fy) +
          (from[j + n] * (1 - fx) + from[j + 4 + n] * fx) * fy;
      out[o + 3] = 255;
    }
  return { data: out, width, height };
}
/** A picture turned a quarter to the right. */
function turned({ data, width, height }) {
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4,
        o = (x * height + (height - 1 - y)) * 4;
      for (let n = 0; n < 4; n++) out[o + n] = data[i + n];
    }
  return { data: out, width: height, height: width };
}

// ---- Light, glare and a steady hand ------------------------------------------------------------------
const brightness = (data, i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
/** How many pixels have each brightness, 0 to 255. */
function tally256({ data }) {
  const counts = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) counts[Math.round(brightness(data, i))]++;
  return counts;
}
/** The brightness that a share of the pixels is below. */
function brightnessAt(counts, share) {
  const total = counts.reduce((a, b) => a + b, 0);
  let seen = 0;
  for (let v = 0; v < 256; v++) if ((seen += counts[v]) >= total * share) return v;
  return 255;
}
/**
 * The light on a picture: { top, washed, glare }. `top` is how bright its brightest tenth
 * begins (a black book in good light still has something bright near it), `washed` the
 * share of it that is plain white, and `glare` the share inside a shape that is lost in
 * white patches while the rest is not.
 */
function lightOf(image, shape) {
  const counts = tally256(image),
    total = image.width * image.height;
  let washed = 0;
  for (let v = 250; v < 256; v++) washed += counts[v];
  const xs = shape.map((p) => p[0]),
    ys = shape.map((p) => p[1]),
    x0 = Math.max(0, Math.floor(Math.min(...xs))),
    x1 = Math.min(image.width, Math.ceil(Math.max(...xs))),
    y0 = Math.max(0, Math.floor(Math.min(...ys))),
    y1 = Math.min(image.height, Math.ceil(Math.max(...ys))),
    block = 6;
  let blocks = 0,
    lost = 0,
    pale = 0;
  for (let y = y0; y + block <= y1; y += block)
    for (let x = x0; x + block <= x1; x += block) {
      let white = 0,
        sum = 0;
      for (let dy = 0; dy < block; dy++)
        for (let dx = 0; dx < block; dx++) {
          const v = brightness(image.data, ((y + dy) * image.width + x + dx) * 4);
          sum += v;
          if (v >= 248) white++;
        }
      blocks++;
      if (white >= block * block * 0.85) lost++;
      else if (sum / (block * block) > 200) pale++;
    }
  return {
    top: brightnessAt(counts, 0.9),
    washed: washed / total,
    // A pale cover is not glare: it shades off gently, and is pale all over.
    glare: blocks && (lost + pale) / blocks < 0.6 ? lost / blocks : 0,
  };
}
/** How crisp a picture is: how quickly its edges turn, against how strong they are. */
function crispness({ data, width, height }) {
  let turn = 0,
    strength = 0;
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = (y * width + x) * 4,
        here = brightness(data, i),
        left = brightness(data, i - 4),
        right = brightness(data, i + 4),
        up = brightness(data, i - width * 4),
        down = brightness(data, i + width * 4),
        slope = Math.abs(right - left) + Math.abs(down - up);
      // Flat parts say nothing, and the camera's own speckle would.
      if (slope < 24) continue;
      turn += Math.abs(left + right + up + down - 4 * here);
      strength += slope;
    }
  return strength > width * height * 0.4 ? turn / strength : 0;
}
/** How much changed between two small pictures of the same size, as a hand's shake does. */
function shake(a, b) {
  if (!a || !b || a.data.length !== b.data.length) return 0;
  let sum = 0,
    n = 0;
  for (let i = 0; i < a.data.length; i += 16, n++)
    sum += Math.abs(brightness(a.data, i) - brightness(b.data, i));
  return sum / n;
}
/**
 * What to tell the reader now: { ready, words }. The first thing wrong is what is said, the
 * one that spoils a photo most first. `crisp` and `crispest` compare this moment with the
 * best of the last few seconds.
 */
function framingAdvice({ light, found, moving, crisp = 0, crispest = 0, hint = '' }) {
  if (light.top < 80)
    return { ready: false, words: 'Too dark. Turn on a light or move nearer a window.' };
  if (light.washed > 0.4)
    return { ready: false, words: 'Too bright. Move out of the direct light.' };
  if (!found) return { ready: false, words: hint || 'Line its edges up with the box.' };
  if (light.glare > 0.015)
    return { ready: false, words: 'There is glare on it. Tilt it a little away from the light.' };
  if (found.slant > 0.22) return { ready: false, words: 'Hold the camera straighter over it.' };
  if (moving > 7) return { ready: false, words: 'Hold still…' };
  if (crisp && crisp < crispest * 0.6)
    return { ready: false, words: 'Not sharp yet. Hold still while it focuses.' };
  return {
    ready: true,
    words: light.top < 125 ? 'Ready. A little more light would help.' : 'Ready.',
  };
}
/**
 * A picture with its light evened out: its darkest and brightest parts are spread over the
 * whole range, gently, so a dim photo reads well without looking bleached. How far is
 * judged by `whole`, the picture it was snipped from, so that a black cover stays black.
 */
function evenLight(image, whole = image) {
  const counts = tally256(whole),
    low = Math.min(brightnessAt(counts, 0.01), 16),
    high = Math.max(brightnessAt(counts, 0.99), low + 60),
    middle = (brightnessAt(counts, 0.5) - low) / (high - low),
    gain = Math.min(2.6, 246 / (high - low)),
    // A picture that is still dark in the middle is lifted there.
    lift = middle > 0 && middle < 0.4 ? Math.max(0.65, Math.log(0.4) / Math.log(middle)) : 1,
    table = Uint8ClampedArray.from({ length: 256 }, (_, v) => {
      const spread = Math.min(1, Math.max(0, ((v - low) * gain) / 246));
      return 246 * Math.pow(spread, lift) + 4;
    }),
    data = new Uint8ClampedArray(image.data.length);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = table[image.data[i]];
    data[i + 1] = table[image.data[i + 1]];
    data[i + 2] = table[image.data[i + 2]];
    data[i + 3] = 255;
  }
  return { data, width: image.width, height: image.height };
}
