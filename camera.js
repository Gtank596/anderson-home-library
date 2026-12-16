'use strict';
// The library's own camera. It shows a box to line something up with, shaped for what is
// being photographed: a cover, a spine, sprayed edges, a box or a case. While it looks it
// says what would spoil the photo (too dark, glare, a shaky hand) and outlines the edges it
// has found. A photo is then snipped along those edges and laid flat; the corners can be
// moved by hand, and a picture from the photo library goes through the same steps.
//
// What it makes of a picture is worked out in framing.js, on this device: nothing the
// camera sees is sent anywhere, and only the finished photo is kept.

// What the camera is open for, or null: the shot asked for ({ title, where, kinds, kind,
// save, skip, also }) and where things stand.
let cameraShot = null;
const cameraView = {
  // 'live', 'review' (the finished photo), 'adjust' (moving its corners) or 'off' (no camera).
  mode: 'off',
  stream: null,
  timer: 0,
  // Goes up whenever the camera is stopped, so that work still under way knows to give up.
  turn: 0,
  // The shape chosen for each kind of photo, as its place in photoFrames.
  shapes: {},
  found: null,
  advice: null,
  last: null,
  crispest: [],
  readySince: 0,
  lostSince: 0,
  // Whether it may snap by itself: not again until something has moved since the last one.
  armed: true,
  torch: false,
};
// The photo being looked over: the whole picture, the corners, and how it is finished.
let cameraTaken = null;
const cameraWatchSize = 480,
  cameraWatchEvery = 120;

// ---- Opening and closing --------------------------------------------------------------------
/**
 * Opens the camera. `save(blob, kind, also)` keeps a finished photo and resolves to the next
 * shot ({ title, where, kinds, kind }) or null when there is none; `skip()` passes on to the
 * next without one. `also(kind)` names a second kind worth taking of the same thing, or ''.
 */
function openCamera(shot) {
  cameraShot = shot;
  cameraShot.kind = shot.kind || shot.kinds[0];
  cameraView.armed = true;
  if (!$('#camera').open) $('#camera').showModal();
  startCamera();
}
function stopCamera() {
  cameraView.turn++;
  clearTimeout(cameraView.timer);
  cameraView.stream?.getTracks().forEach((track) => track.stop());
  cameraView.stream = null;
  cameraView.torch = false;
  $('#camera-video').srcObject = null;
}
async function startCamera() {
  stopCamera();
  cameraTaken = null;
  const turn = cameraView.turn;
  setCameraMode('off', 'Starting the camera…');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    });
    if (turn !== cameraView.turn) return stream.getTracks().forEach((track) => track.stop());
    cameraView.stream = stream;
    const track = stream.getVideoTracks()[0];
    // Keep focusing, where the camera can be told to.
    if (track.getCapabilities?.().focusMode?.includes('continuous'))
      track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    const video = $('#camera-video');
    video.srcObject = stream;
    await video.play();
    if (turn !== cameraView.turn) return;
    lookAgain();
  } catch (error) {
    if (turn !== cameraView.turn) return;
    stopCamera();
    setCameraMode(
      'off',
      error?.name === 'NotAllowedError'
        ? 'The library may not use the camera. Allow it in your browser’s settings for this site, or use one of these.'
        : 'No camera could be opened here. Use one of these instead.',
    );
  }
}
/** Back to looking, for the same thing again or for the next. */
function lookAgain() {
  Object.assign(cameraView, {
    found: null,
    advice: null,
    last: null,
    crispest: [],
    readySince: 0,
    lostSince: Date.now(),
  });
  cameraTaken = null;
  setCameraMode('live');
  // So that the space bar takes the photo.
  $('#camera-snap').focus({ preventScroll: true });
  clearTimeout(cameraView.timer);
  watch();
}

// ---- Looking ----------------------------------------------------------------------------------
const cameraCanvas = document.createElement('canvas');
/** A part of the camera's picture, or of any picture, as pixels of a given size. */
function pixelsOf(source, x, y, w, h, width, height) {
  cameraCanvas.width = width;
  cameraCanvas.height = height;
  const ctx = cameraCanvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, x, y, w, h, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
}
/** The shape the box has now, as width against height. */
function cameraAspect() {
  const { kind } = cameraShot,
    { shapes } = photoFrames[kind];
  return (shapes[cameraView.shapes[kind] || 0] || shapes[0])[1];
}
/** How crisp the middle of what is in the box is, from the camera's full picture. */
function middleCrispness(source, width, height, box) {
  const { width: w, height: h } = shapeSize(box),
    size = Math.round(Math.min(260, Math.max(60, w * 0.8))),
    tall = Math.round(Math.min(260, h * 0.5)),
    x = width / 2 - size / 2,
    y = height / 2 - tall / 2;
  return crispness(pixelsOf(source, x, y, size, tall, size, tall));
}
/** One look at the camera's picture: where the thing is, and whether now is the moment. */
function watch() {
  const video = $('#camera-video'),
    { videoWidth: W, videoHeight: H } = video,
    turn = cameraView.turn;
  if (cameraView.mode !== 'live') return;
  if (video.readyState >= 2 && W) {
    const by = Math.min(1, cameraWatchSize / Math.max(W, H)),
      small = pixelsOf(video, 0, 0, W, H, Math.round(W * by), Math.round(H * by)),
      box = guideBox(small.width, small.height, cameraAspect()),
      found = findShape(small, box),
      now = Date.now();
    const moving = shake(cameraView.last, small),
      crisp = middleCrispness(video, W, H, scaleShape(box, 1 / by));
    cameraView.last = small;
    cameraView.crispest = [...cameraView.crispest, [now, crisp]].filter(([t]) => now - t < 4000);
    if (found) cameraView.lostSince = now;
    if (!found || moving > 12) cameraView.armed = true;
    const advice = framingAdvice({
      light: lightOf(small, found?.shape || box),
      found: found && shapeSize(found.shape),
      moving,
      crisp,
      crispest: Math.max(...cameraView.crispest.map(([, c]) => c)),
      hint:
        now - cameraView.lostSince > 5000
          ? 'Its edges are hard to see here. A plain surface of another colour helps, or snap it anyway.'
          : photoFrames[cameraShot.kind].hint,
    });
    cameraView.found = found && { ...found, shape: scaleShape(found.shape, 1 / by) };
    cameraView.advice = advice;
    cameraView.readySince = advice.ready ? cameraView.readySince || now : 0;
    drawCameraLines();
    const auto = !!devicePref('cameraAuto') && cameraView.armed && found?.sides === 4;
    say(advice.ready && auto ? 'Hold it there…' : advice.words);
    if (advice.ready && auto && now - cameraView.readySince > 900) return snap();
  }
  if (turn === cameraView.turn) cameraView.timer = setTimeout(watch, cameraWatchEvery);
}
/** The line under the picture. It is only changed when it says something new. */
function say(words) {
  const line = $('#camera-words');
  if (line.textContent !== words) line.textContent = words;
}

// ---- Snapping ------------------------------------------------------------------------------------
/** Takes three pictures in quick succession and keeps the sharpest. */
async function snap() {
  const video = $('#camera-video'),
    { videoWidth: W, videoHeight: H } = video,
    turn = cameraView.turn;
  if (cameraView.mode !== 'live' || !W) return;
  clearTimeout(cameraView.timer);
  setCameraMode('snapping');
  const box = guideBox(W, H, cameraAspect()),
    near = cameraView.found?.shape;
  let best = null;
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, 80));
    if (turn !== cameraView.turn) return;
    const crisp = middleCrispness(video, W, H, box);
    if (best && crisp <= best.crisp) continue;
    const canvas = best?.canvas || document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0);
    best = { crisp, canvas };
  }
  navigator.vibrate?.(30);
  cameraView.armed = false;
  lookOver(best.canvas, near, box);
}
/** Finds the corners in a picture already taken, as exactly as it allows, and shows the result. */
function lookOver(canvas, near, box) {
  const { width: W, height: H } = canvas,
    by = Math.min(1, 1100 / Math.max(W, H)),
    image = pixelsOf(canvas, 0, 0, W, H, Math.round(W * by), Math.round(H * by));
  // From where it was a moment ago, or the box, or in a picture nobody lined up, anywhere.
  const found =
    (near && findShape(image, scaleShape(near, by), 0.05)) ||
    (box ? findShape(image, scaleShape(box, by)) : findAnywhere(canvas));
  // An edge found is the far side of it: a hair further in leaves none of the table.
  const shape = found
      ? drawnIn(scaleShape(found.shape, found.by || 1 / by), 0.005)
      : near || box || edgesOf(W, H),
    light = lightOf(image, scaleShape(shape, by));
  cameraTaken = {
    canvas,
    shape,
    found: !!found,
    turns: 0,
    // Judged by the whole picture, so that a black book in good light is left black.
    bright: light.top < 130,
    light,
  };
  finishPhoto();
}
/** The edges in a picture from the photo library. */
function findAnywhere(canvas) {
  const { width: W, height: H } = canvas,
    by = Math.min(1, cameraWatchSize / Math.max(W, H)),
    small = pixelsOf(canvas, 0, 0, W, H, Math.round(W * by), Math.round(H * by)),
    found = findShapeAnywhere(small, cameraAspect());
  return found && { ...found, by: 1 / by };
}
const edgesOf = (w, h) => [
  [0, 0],
  [w, 0],
  [w, h],
  [0, h],
];
/** Snips the photo along its corners as they are now, and shows it. */
function finishPhoto() {
  const { canvas, shape, turns, bright } = cameraTaken,
    whole = canvas
      .getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, canvas.width, canvas.height);
  let picture = snip(whole, shape);
  for (let i = 0; i < turns; i++) picture = turned(picture);
  if (bright) picture = evenLight(picture, whole);
  cameraTaken.picture = picture;
  setCameraMode('review');
  say(
    !cameraTaken.found
      ? 'Its edges could not be found, so this is what was in the box. Move the corners if it needs it.'
      : cameraTaken.light.top < 80
        ? 'This is quite dark. It has been brightened, but more light would be better.'
        : cameraTaken.light.glare > 0.015
          ? 'There is some glare on it. Take it again, or use it as it is.'
          : 'Snipped and straightened.',
  );
}
/** The finished photo as a file. It is made smaller still when it is saved (resizePhoto). */
function finishedBlob() {
  const { picture } = cameraTaken,
    canvas = document.createElement('canvas');
  canvas.width = picture.width;
  canvas.height = picture.height;
  canvas
    .getContext('2d')
    .putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error())), 'image/jpeg', 0.94),
  );
}
/** Keeps the photo, and goes on to the next shot. `also` is another kind to take of the same thing. */
async function usePhoto(also = '') {
  if (cameraView.mode !== 'review') return;
  const shot = cameraShot;
  setCameraMode('saving');
  say('Saving…');
  try {
    const next = await shot.save(await finishedBlob(), shot.kind, also);
    if (cameraShot === shot) goToShot(next);
  } catch {
    if (cameraShot !== shot) return;
    setCameraMode('review');
    say('This photo could not be saved. Try again, and check the storage on this device.');
  }
}
function goToShot(next) {
  if (!next) return $('#camera').close();
  Object.assign(cameraShot, next);
  if (!cameraShot.kinds.includes(cameraShot.kind)) cameraShot.kind = cameraShot.kinds[0];
  if (cameraView.stream) lookAgain();
  else startCamera();
}
/** A picture that was not taken here: shrunk to a sensible size, then treated the same. */
async function lookOverFile(file) {
  const image = new Image(),
    url = URL.createObjectURL(file);
  setCameraMode('snapping');
  say('Looking at it…');
  try {
    image.src = url;
    await image.decode();
    const by = Math.min(1, 2000 / Math.max(image.naturalWidth, image.naturalHeight)),
      canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * by));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * by));
    canvas
      .getContext('2d', { willReadFrequently: true })
      .drawImage(image, 0, 0, canvas.width, canvas.height);
    if (!$('#camera').open) return;
    lookOver(canvas, null, null);
  } catch {
    setCameraMode('off', 'That picture could not be opened. Try a JPEG or PNG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---- Drawing ----------------------------------------------------------------------------------------
const points = (shape) => shape.map(([x, y]) => x.toFixed(1) + ',' + y.toFixed(1)).join(' ');
/** The box over the live picture, and the edges found in it. */
function drawCameraLines() {
  const lines = $('#camera-lines');
  if (cameraView.mode === 'adjust') {
    const { canvas, shape } = cameraTaken,
      size = Math.max(canvas.width, canvas.height) / 28;
    lines.setAttribute('viewBox', '0 0 ' + canvas.width + ' ' + canvas.height);
    lines.innerHTML =
      '<polygon class="camera-found is-ready" points="' +
      points(shape) +
      '"></polygon>' +
      shape
        .map(
          ([x, y], i) =>
            '<circle class="camera-corner" data-corner="' +
            i +
            '" cx="' +
            x +
            '" cy="' +
            y +
            '" r="' +
            size +
            '" tabindex="0" role="button" aria-label="' +
            ['Top left', 'Top right', 'Bottom right', 'Bottom left'][i] +
            ' corner. Drag it, or use the arrow keys."></circle>',
        )
        .join('');
    return;
  }
  const { videoWidth: W, videoHeight: H } = $('#camera-video');
  if (!W || !['live', 'snapping'].includes(cameraView.mode)) {
    lines.innerHTML = '';
    return;
  }
  const box = guideBox(W, H, cameraAspect()),
    [[x0, y0], , [x1, y1]] = box,
    ready = cameraView.advice?.ready;
  lines.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  lines.innerHTML =
    '<path class="camera-shade" fill-rule="evenodd" d="M0 0H' +
    W +
    'V' +
    H +
    'H0ZM' +
    [x0, y0].join(' ') +
    'V' +
    y1 +
    'H' +
    x1 +
    'V' +
    y0 +
    'Z"></path><polygon class="camera-box' +
    (ready ? ' is-ready' : '') +
    '" points="' +
    points(box) +
    '"></polygon>' +
    (cameraView.found
      ? '<polygon class="camera-found' +
        (ready ? ' is-ready' : '') +
        '" points="' +
        points(cameraView.found.shape) +
        '"></polygon>'
      : '');
}
/** Changes what the screen is for, and shows the buttons that go with it. */
function setCameraMode(mode, words) {
  cameraView.mode = mode;
  const { title, where, kinds, kind, skip, also } = cameraShot,
    frame = photoFrames[kind],
    live = mode === 'live' || mode === 'snapping',
    looking = mode === 'review' || mode === 'saving';
  $('#camera').dataset.mode = mode;
  $('#camera-title').textContent = title;
  $('#camera-where').textContent = where || '';
  $('#camera-where').hidden = !where;
  const chip = (name, value, label, on) =>
    '<button type="button" class="chip" data-' +
    name +
    '="' +
    esc(value) +
    '" aria-pressed="' +
    on +
    '">' +
    esc(label) +
    '</button>';
  $('#camera-kinds').hidden = kinds.length < 2 || !(live || mode === 'off');
  $('#camera-kinds').innerHTML = kinds.map((k) => chip('kind', k, k, k === kind)).join('');
  $('#camera-shapes').hidden = !live;
  $('#camera-shapes').innerHTML = frame.shapes
    .map(([label], i) => chip('shape', i, label, i === (cameraView.shapes[kind] || 0)))
    .join('');
  $('#camera-live').hidden = !live;
  $('#camera-snap').disabled = mode !== 'live';
  $('#camera-off').hidden = mode !== 'off' || !!cameraView.stream;
  $('#camera-review').hidden = !looking;
  $('#camera-adjusting').hidden = mode !== 'adjust';
  for (const button of $('#camera-review').querySelectorAll('button'))
    button.disabled = mode === 'saving';
  const second = also?.(kind) || '';
  $('#camera-use-also').hidden = !second;
  $('#camera-use-also').dataset.kind = second;
  $('#camera-use-also').textContent = 'Use it, then the ' + second.toLowerCase();
  $('#camera-bright').setAttribute('aria-pressed', String(!!cameraTaken?.bright));
  $('#camera-retake').textContent = cameraView.stream ? 'Retake' : 'Choose another';
  for (const button of $('#camera').querySelectorAll('[data-skip]')) button.hidden = !skip;
  $('#camera-auto').setAttribute('aria-pressed', String(!!devicePref('cameraAuto')));
  const track = cameraView.stream?.getVideoTracks()[0];
  $('#camera-torch').hidden = !track?.getCapabilities?.().torch;
  $('#camera-torch').setAttribute('aria-pressed', String(cameraView.torch));
  // The live picture, the finished photo, or the whole picture with its corners.
  $('#camera-video').hidden = !live;
  const still = $('#camera-still');
  still.hidden = !(looking || mode === 'adjust');
  if (!still.hidden) {
    const { canvas, picture } = cameraTaken,
      ctx = still.getContext('2d');
    if (mode === 'adjust') {
      still.width = canvas.width;
      still.height = canvas.height;
      ctx.drawImage(canvas, 0, 0);
    } else {
      still.width = picture.width;
      still.height = picture.height;
      ctx.putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0);
    }
  }
  drawCameraLines();
  if (words !== undefined) say(words);
}

// ---- The buttons ----------------------------------------------------------------------------------------
$('#camera').onclose = () => {
  stopCamera();
  const shot = cameraShot;
  cameraShot = cameraTaken = null;
  shot?.closed?.();
};
$('#camera-kinds').onclick = (e) => {
  const kind = e.target.closest('[data-kind]')?.dataset.kind;
  if (!kind || kind === cameraShot.kind) return;
  cameraShot.kind = kind;
  if (cameraView.stream) lookAgain();
  else setCameraMode('off');
};
$('#camera-shapes').onclick = (e) => {
  const shape = e.target.closest('[data-shape]')?.dataset.shape;
  if (shape === undefined) return;
  cameraView.shapes[cameraShot.kind] = Number(shape);
  lookAgain();
};
$('#camera-snap').onclick = () => snap();
$('#camera-auto').onclick = () => {
  setDevicePref('cameraAuto', !devicePref('cameraAuto'));
  cameraView.readySince = 0;
  $('#camera-auto').setAttribute('aria-pressed', String(!!devicePref('cameraAuto')));
};
$('#camera-torch').onclick = async () => {
  const track = cameraView.stream?.getVideoTracks()[0];
  if (!track) return;
  try {
    await track.applyConstraints({ advanced: [{ torch: !cameraView.torch }] });
    cameraView.torch = !cameraView.torch;
  } catch {
    toast('The light could not be turned on.');
  }
  $('#camera-torch').setAttribute('aria-pressed', String(cameraView.torch));
};
$('#camera').addEventListener('change', (e) => {
  const file = e.target.matches('input[type=file]') && e.target.files[0];
  if (!file) return;
  e.target.value = '';
  clearTimeout(cameraView.timer);
  lookOverFile(file);
});
$('#camera').addEventListener('click', (e) => {
  if (!e.target.closest('[data-skip]')) return;
  goToShot(cameraShot.skip());
});
$('#camera-use').onclick = () => usePhoto();
$('#camera-use-also').onclick = (e) => usePhoto(e.currentTarget.dataset.kind);
$('#camera-retake').onclick = () => (cameraView.stream ? lookAgain() : startCamera());
$('#camera-turn').onclick = () => {
  cameraTaken.turns = (cameraTaken.turns + 1) % 4;
  finishPhoto();
};
$('#camera-bright').onclick = () => {
  cameraTaken.bright = !cameraTaken.bright;
  finishPhoto();
};
$('#camera-adjust').onclick = () =>
  setCameraMode('adjust', 'Drag each corner to the corner of what you are photographing.');
$('#camera-adjusted').onclick = () => {
  cameraTaken.found = true;
  finishPhoto();
};
// Moving a corner, by dragging it or with the arrow keys. A place that would fold the shape
// over on itself is not taken.
function moveCorner(i, [x, y]) {
  const { canvas, shape } = cameraTaken,
    next = shape.map((p) => [...p]);
  next[i] = [Math.min(canvas.width, Math.max(0, x)), Math.min(canvas.height, Math.max(0, y))];
  if (!isSoundShape(next)) return;
  cameraTaken.shape = next;
  // The corner itself stays in the page, so that it keeps the pointer and the focus.
  const lines = $('#camera-lines'),
    corner = lines.querySelector('[data-corner="' + i + '"]');
  corner.setAttribute('cx', next[i][0]);
  corner.setAttribute('cy', next[i][1]);
  lines.querySelector('.camera-found').setAttribute('points', points(next));
}
$('#camera-lines').onpointerdown = (e) => {
  const corner = e.target.closest('[data-corner]');
  if (!corner) return;
  e.preventDefault();
  corner.setPointerCapture(e.pointerId);
  corner.onpointermove = (move) => {
    const p = new DOMPoint(move.clientX, move.clientY).matrixTransform(
      $('#camera-lines').getScreenCTM().inverse(),
    );
    moveCorner(Number(corner.dataset.corner), [p.x, p.y]);
  };
  corner.onpointerup = corner.onpointercancel = () => (corner.onpointermove = null);
};
$('#camera-lines').onkeydown = (e) => {
  const corner = e.target.closest('[data-corner]'),
    by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!corner || !by) return;
  e.preventDefault();
  const i = Number(corner.dataset.corner),
    step = cameraTaken.canvas.width / (e.shiftKey ? 40 : 250);
  moveCorner(i, [cameraTaken.shape[i][0] + by[0] * step, cameraTaken.shape[i][1] + by[1] * step]);
};
// The camera is let go while the library is out of sight, and taken up again after.
document.addEventListener('visibilitychange', () => {
  if (!cameraShot) return;
  if (document.hidden) {
    if (cameraView.stream && cameraView.mode === 'live') stopCamera();
  } else if (!cameraView.stream && cameraView.mode === 'live') startCamera();
});
window.addEventListener('pagehide', stopCamera);

// ---- For a form with a picture to choose ------------------------------------------------------------
/** The kind of photo a collection's things call for. */
const cardPhotoKind = (schema) =>
  ({ puzzle: 'Box', game: 'Box', film: 'Case', music: 'Case' })[schema?.icon] || 'Photo';
/** Opens the camera for a file control in a form, and puts the photo there. */
function cameraInto(input, shot, then) {
  openCamera({
    ...shot,
    save: async (blob, kind) => {
      const files = new DataTransfer();
      files.items.add(new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
      input.files = files.files;
      then?.(kind);
      return null;
    },
  });
}
