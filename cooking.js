'use strict';
// Cooking from a recipe (recipes.js draws its page): the amounts made for more people or
// fewer, the method a step at a time with the screen kept awake and a timer for a step that
// names a time, and a recipe pasted as plain text sorted into the boxes of its form.
//
// None of it changes the recipe that is kept. A recipe doubled is doubled on this device
// until its page is closed; a timer runs only while the cooking screen is open; and a pasted
// recipe is only what was pasted: nothing is fetched from anywhere.

// ---- Amounts --------------------------------------------------------------------------------
const fractionMarks = {
  '½': 1 / 2,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '¼': 1 / 4,
  '¾': 3 / 4,
  '⅕': 1 / 5,
  '⅖': 2 / 5,
  '⅗': 3 / 5,
  '⅘': 4 / 5,
  '⅙': 1 / 6,
  '⅚': 5 / 6,
  '⅛': 1 / 8,
  '⅜': 3 / 8,
  '⅝': 5 / 8,
  '⅞': 7 / 8,
};
const fractionMarkOf = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾' };
for (const [mark, n] of [
  ['⅙', '1/6'],
  ['⅚', '5/6'],
  ['⅛', '1/8'],
  ['⅜', '3/8'],
  ['⅝', '5/8'],
  ['⅞', '7/8'],
])
  fractionMarkOf[n] = mark;
// An amount as it is written: 2, 1.5, 1/2, 1 1/2, ½ or 1½.
const amountSource =
  '(?:\\d+\\s*[' +
  Object.keys(fractionMarks).join('') +
  ']|[' +
  Object.keys(fractionMarks).join('') +
  ']|\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?)';
/** What a written amount comes to, or NaN. */
function amountValue(written) {
  const text = String(written).trim();
  const mark = [...text].find((c) => c in fractionMarks);
  if (mark) return (parseInt(text, 10) || 0) + fractionMarks[mark];
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(text);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const part = /^(\d+)\/(\d+)$/.exec(text);
  if (part) return Number(part[1]) / Number(part[2]);
  // 1,5 is one and a half; 1,000 is a thousand.
  return Number(/^\d+,\d{3}$/.test(text) ? text.replace(',', '') : text.replace(',', '.'));
}
/**
 * An amount as a cook would write it: halves, thirds, quarters and eighths as fractions,
 * and anything written with a decimal point kept that way.
 */
function amountWords(value, decimal = false) {
  const round = (n) => String(Math.round(n * 100) / 100);
  if (!(value > 0) || decimal) return round(value);
  const whole = Math.floor(value + 1e-9),
    rest = value - whole;
  if (rest < 0.015) return String(whole);
  if (rest > 0.985) return String(whole + 1);
  for (const d of [2, 3, 4, 8, 6, 16]) {
    const n = Math.round(rest * d);
    if (n > 0 && n < d && Math.abs(rest - n / d) < 0.011) {
      const mark = fractionMarkOf[n + '/' + d];
      return mark ? (whole || '') + mark : (whole ? whole + ' ' : '') + n + '/' + d;
    }
  }
  return round(value);
}
// What an amount counts, where one and several are written differently.
const countedWords = (
  'cup tablespoon teaspoon clove egg can slice ounce pound stick sprig piece handful lemon ' +
  'lime onion carrot pepper apple banana sheet packet jar tin bottle drop quart pint gallon ' +
  'litre liter head stalk rib fillet breast thigh pinch bunch dash potato tomato'
).split(' ');
const severalOf = (word) => word + (/(?:ch|sh|s|x|o)$/.test(word) ? 'es' : 's');
/** A counted word for an amount that was `was` and is `now`: "cup" for one, "cups" for more. */
function countedAs(word, was, now) {
  const lower = word.toLowerCase(),
    many = countedWords.find((w) => severalOf(w) === lower);
  return countedWords.includes(lower) && was <= 1 && now > 1
    ? severalOf(word)
    : many && was > 1 && now <= 1
      ? word.slice(0, many.length)
      : word;
}
/**
 * An ingredient's line with its amounts made `by` times as much: the amount it begins with
 * (or the range, as in "2-3 tbsp"), one that follows "of", "plus" or "+", and one in
 * brackets that says the same amount another way, as in "200 g (7 oz)". A size is left as
 * it is: the "(14 oz)" of "1 (14 oz) can".
 */
function scaleLine(text, by) {
  const line = String(text ?? '');
  if (by === 1 || !(by > 0)) return line;
  const made = (written) => {
    const value = amountValue(written);
    return isNaN(value) ? written : amountWords(value * by, /\d[.,]\d/.test(written));
  };
  const lead = new RegExp(
    '^(\\s*(?:(?:about|approx\\.?|around|roughly|scant|heaping|generous)\\s+|~\\s*)?|\\D*?\\b(?:of|about|around)\\s+)(' +
      amountSource +
      ')(?:(\\s*(?:[-–—]|to|or)\\s*)(' +
      amountSource +
      '))?',
    'i',
  ).exec(line);
  if (!lead) return line;
  let [all, before, first, between, second] = lead,
    start;
  // "1-1/2 cups" is one and a half, not from one to a half.
  if (second && between === '-' && /^\d+$/.test(first) && /^\d+\/\d+$/.test(second)) {
    first = first + ' ' + second;
    second = '';
  }
  const was = amountValue(first),
    now = was * by;
  start = before + made(first) + (second ? between + made(second) : '');
  let rest = line.slice(all.length);
  // One cup and two cups: the word after the amount follows it, past any size in brackets.
  if (!second)
    rest = rest.replace(
      /^(\s*(?:\([^)]*\)\s*)?)([a-z]+)\b/i,
      (found, gap, word) => gap + countedAs(word, was, now),
    );
  const sized = /^\s*\(/.test(rest);
  rest = rest.replace(
    new RegExp(
      '(\\(\\s*|\\bplus\\s+|\\+\\s*)(' +
        amountSource +
        ')(?:(\\s*[-–—]\\s*)(' +
        amountSource +
        '))?(?![\\d/]|[\\s-]*(?:inch|in\\b|cm\\b|mm\\b|%|°|"))(\\s+[a-z]+\\b)?',
      'gi',
    ),
    (found, open, a, dash, b, word, at) =>
      open.startsWith('(') && sized && !rest.slice(0, at).trim()
        ? found
        : open +
          made(a) +
          (b ? dash + made(b) : '') +
          (word
            ? b
              ? word
              : word.replace(/[a-z]+/i, (w) => countedAs(w, amountValue(a), amountValue(a) * by))
            : ''),
  );
  return start + rest;
}
/** How many a recipe serves, made `by` times as many: every number in it. */
function scaleServes(text, by) {
  if (by === 1) return String(text ?? '');
  return String(text ?? '').replace(new RegExp(amountSource, 'g'), (written) => {
    const value = amountValue(written);
    return isNaN(value) ? written : amountWords(value * by, /\d[.,]\d/.test(written));
  });
}
const recipeScales = [0.5, 1, 2, 3];
const scaleName = (by) => (by === 0.5 ? '½×' : by + '×');
/** The buttons that make a recipe for more or fewer. */
function scaleChips(by) {
  return (
    '<div class="recipe-scale" role="group" aria-label="How much to make">' +
    recipeScales
      .map(
        (n) =>
          '<button type="button" class="chip" data-scale="' +
          n +
          '" aria-pressed="' +
          (n === by) +
          '">' +
          scaleName(n) +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}

// ---- A step at a time -----------------------------------------------------------------------
/**
 * The times a step names, as timers to offer: [{ seconds, words }]. "10-15 minutes" is
 * timed to the ten; "1 hour 30 minutes" is one timer.
 */
function stepTimes(text) {
  const found = [],
    seen = new Set(),
    length = (word) => (/^h/i.test(word) ? 3600 : /^m/i.test(word) ? 60 : 1);
  // The time itself, then what may follow it: the "30 minutes" of "1 hour 30 minutes".
  const pattern = new RegExp(
    '((' +
      amountSource +
      ')(?:\\s*(?:[-–—]|to)\\s*' +
      amountSource +
      ')?[\\s-]*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\\b)((?:,?\\s*(?:and\\s+)?)(' +
      amountSource +
      ')[\\s-]*(minutes?|mins?|seconds?|secs?)\\b)?',
    'gi',
  );
  for (const m of String(text ?? '').matchAll(pattern)) {
    // "1 hour 30 minutes" is one time; "2 minutes, 30 minutes" is two, and the second is
    // left for another look.
    const more = m[4] && length(m[6]) < length(m[3]);
    const seconds = Math.round(
      amountValue(m[2]) * length(m[3]) + (more ? amountValue(m[5]) * length(m[6]) : 0),
    );
    if (!(seconds >= 5) || seconds > 24 * 3600) continue;
    const words = (more ? m[0] : m[1]).replace(/\s+/g, ' ');
    if (seen.has(seconds + words)) continue;
    seen.add(seconds + words);
    found.push({ seconds, words });
  }
  return found.slice(0, 4);
}
/**
 * A method as the steps to cook by: [{ text, head, photos: [{ key, text }], times }]. A
 * photo belongs to the step it comes after, or to the first step when it comes before any.
 */
function cookSteps(method) {
  const steps = [];
  let head = '',
    early = [];
  for (const part of recipeParts(method)) {
    if (part.kind === 'head') head = part.text;
    else if (part.kind === 'item') {
      steps.push({ text: part.text, head, photos: early, times: stepTimes(part.text) });
      early = [];
    } else (steps.length ? steps.at(-1).photos : early).push({ key: part.key, text: part.text });
  }
  return steps;
}
/** What is left of a timer, as 12:05 or 1:02:05. */
function timerWords(ms) {
  const all = Math.max(0, Math.ceil(ms / 1000)),
    h = Math.floor(all / 3600),
    m = Math.floor((all % 3600) / 60),
    two = (n) => String(n).padStart(2, '0');
  return (h ? h + ':' + two(m) : m) + ':' + two(all % 60);
}
// What is being cooked: { title, by, need: [parts], steps, at, photoOf, timers }. `at` is
// -1 on the page that lists what is needed. A timer is { id, step, words, ends, over }.
let cooking = null,
  cookClock = 0,
  cookLock = null,
  cookSound = null;
/** The cooking screen for where `cook` stands. `now` is the time, for what the timers have left. */
function cookHtml(cook, now = Date.now(), awake = true) {
  const step = cook.steps[cook.at],
    last = cook.at === cook.steps.length - 1,
    first = cook.at <= (cook.need.length ? -1 : 0);
  let item = 0;
  return (
    '<p class="eyebrow">' +
    esc(cook.title + (cook.by === 1 ? '' : ' · ' + scaleName(cook.by))) +
    '</p><div class="cook-progress" role="progressbar" aria-valuemin="0" aria-valuemax="' +
    cook.steps.length +
    '" aria-valuenow="' +
    (cook.at + 1) +
    '"><span data-share="' +
    Math.round(((cook.at + 1) / cook.steps.length) * 100) +
    '"></span></div>' +
    (step
      ? '<p class="cook-count">Step ' +
        (cook.at + 1) +
        ' of ' +
        cook.steps.length +
        (step.head ? ' · ' + esc(step.head) : '') +
        '</p><p class="cook-step">' +
        esc(step.text) +
        '</p>' +
        step.photos
          .map((photo) => {
            const src = cook.photoOf(photo.key);
            return src
              ? '<figure class="recipe-photo"><img src="' +
                  src +
                  '" alt="' +
                  esc(photo.text || 'A photo of this step') +
                  '">' +
                  (photo.text ? '<figcaption>' + esc(photo.text) + '</figcaption>' : '') +
                  '</figure>'
              : '';
          })
          .join('') +
        (step.times.length
          ? '<p class="cook-times">' +
            step.times
              .map(
                (time, n) =>
                  '<button type="button" class="chip" data-timer="' +
                  n +
                  '">Start a timer: ' +
                  esc(time.words) +
                  '</button>',
              )
              .join('') +
            '</p>'
          : '')
      : '<p class="cook-count">Before you start</p><h3 class="cook-need">What you need</h3><ul class="cook-list">' +
        cook.need
          .map((part) =>
            part.kind === 'head'
              ? '<li class="step-head">' + esc(part.text) + '</li>'
              : '<li><button type="button" class="ingredient" data-tick="' +
                item +
                '" aria-pressed="' +
                cook.ticked.has(item++) +
                '">' +
                esc(scaleLine(part.text, cook.by)) +
                '</button></li>',
          )
          .join('') +
        '</ul>') +
    (cook.timers.length
      ? '<ul class="cook-timers" aria-live="polite">' +
        cook.timers
          .map(
            (t) =>
              '<li class="' +
              (t.over ? 'is-over' : '') +
              '"><span><strong data-left="' +
              t.id +
              '">' +
              (t.over ? 'Time is up' : timerWords(t.ends - now)) +
              '</strong> ' +
              esc('Step ' + (t.step + 1) + ' · ' + t.words) +
              '</span><button type="button" class="chip" data-timer-stop="' +
              t.id +
              '">' +
              (t.over ? 'Got it' : 'Stop') +
              '</button></li>',
          )
          .join('') +
        '</ul>'
      : '') +
    '<div class="cook-nav"><button type="button" data-cook-go="-1"' +
    (first ? ' disabled' : '') +
    '>Back</button><button type="button" class="bookcase-done" data-cook-go="1">' +
    (last ? 'Done' : cook.at < 0 ? 'Start' : 'Next step') +
    '</button></div><p class="small cook-note">' +
    (awake
      ? 'The screen stays awake while this is open.'
      : 'This device may let the screen sleep.') +
    ' Swipe sideways for the next step.</p>'
  );
}
function drawCook() {
  if (!cooking) return;
  $('#cook-body').innerHTML = cookHtml(
    cooking,
    Date.now(),
    // Said only while it is true: a device may refuse, as one saving its battery does.
    cookLock !== null,
  );
  // The page allows no styles written into its markup, so the bar is given its width here.
  const bar = $('#cook-body').querySelector('.cook-progress span');
  if (bar) bar.style.width = bar.dataset.share + '%';
}
async function keepCookAwake() {
  const before = cookLock;
  try {
    cookLock = (await navigator.wakeLock?.request('screen')) || null;
  } catch {
    cookLock = null;
  }
  if ((before === null) !== (cookLock === null)) drawCook();
}
function cookChime() {
  navigator.vibrate?.([300, 150, 300, 150, 300]);
  try {
    const at = cookSound.currentTime;
    for (const n of [0, 1, 2]) {
      const tone = cookSound.createOscillator(),
        gain = cookSound.createGain();
      tone.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, at + n * 0.45);
      gain.gain.exponentialRampToValueAtTime(0.3, at + n * 0.45 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + n * 0.45 + 0.3);
      tone.connect(gain).connect(cookSound.destination);
      tone.start(at + n * 0.45);
      tone.stop(at + n * 0.45 + 0.32);
    }
  } catch {}
}
/** Once a second: what each timer has left, and the chime for one that has run out. */
function cookTick() {
  if (!cooking) return;
  const now = Date.now();
  let rang = false;
  for (const timer of cooking.timers) {
    if (timer.over) continue;
    if (timer.ends <= now) {
      timer.over = rang = true;
      continue;
    }
    const left = $('#cook-body').querySelector?.('[data-left="' + timer.id + '"]');
    if (left) left.textContent = timerWords(timer.ends - now);
  }
  if (rang) {
    cookChime();
    drawCook();
  }
}
/**
 * Opens the cooking screen for a recipe. `photoOf` gives a photo's address on this device;
 * `by` is how many times the recipe is being made; `title` names a recipe of another library.
 */
function openCook(copy, schema, { photoOf = () => '', by = 1, title = '' } = {}) {
  const shown = (id) => schema.fields.some((f) => f.id === id && !f.hidden),
    steps = cookSteps(shown('method') ? copy.data.method : '');
  if (!steps.length) return false;
  const need = recipeParts(shown('ingredients') ? copy.data.ingredients : '').filter(
    (part) => part.kind !== 'photo',
  );
  cooking = {
    title: title || copyTitle(copy),
    by,
    need,
    steps,
    at: need.length ? -1 : 0,
    photoOf,
    timers: [],
    ticked: new Set(),
  };
  // Made while the press that opened the screen still counts, or it may make no sound.
  try {
    cookSound ||= new AudioContext();
    cookSound.resume();
  } catch {}
  drawCook();
  if (!$('#cook').open) $('#cook').showModal();
  keepCookAwake();
  clearInterval(cookClock);
  cookClock = setInterval(cookTick, 500);
  return true;
}
/** Shuts the cooking screen, unless a timer is running and the cook would rather keep it. */
function closeCook() {
  if (
    cooking?.timers.some((t) => !t.over) &&
    !confirm('A timer is still running. Stop cooking and stop the timer?')
  )
    return false;
  cooking = null;
  clearInterval(cookClock);
  cookLock?.release?.().catch(() => {});
  cookLock = null;
  if ($('#cook').open) $('#cook').close();
  return true;
}
function cookGo(by) {
  if (!cooking) return;
  const to = cooking.at + by;
  if (to >= cooking.steps.length) return void closeCook();
  if (to < (cooking.need.length ? -1 : 0)) return;
  cooking.at = to;
  drawCook();
  $('#cook').scrollTop = 0;
}
if ($('#cook') && typeof $('#cook').addEventListener === 'function') {
  const dialog = $('#cook');
  const shut = dialog.querySelector('.close');
  if (shut) shut.onclick = closeCook;
  // Escape asks the same question the button does.
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeCook();
  });
  dialog.addEventListener('click', (e) => {
    const d = e.target.closest('button')?.dataset;
    if (!d || !cooking) return;
    if (d.cookGo) cookGo(Number(d.cookGo));
    else if (d.timer !== undefined) {
      const time = cooking.steps[cooking.at]?.times[Number(d.timer)];
      if (!time) return;
      cooking.timers.push({
        id: crypto.randomUUID().slice(0, 8),
        step: cooking.at,
        words: time.words,
        ends: Date.now() + time.seconds * 1000,
        over: false,
      });
      drawCook();
    } else if (d.timerStop) {
      cooking.timers = cooking.timers.filter((t) => t.id !== d.timerStop);
      drawCook();
    } else if (d.tick !== undefined) {
      const n = Number(d.tick);
      if (!cooking.ticked.delete(n)) cooking.ticked.add(n);
      drawCook();
    }
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') cookGo(1);
    else if (e.key === 'ArrowLeft') cookGo(-1);
  });
  // A finger across the screen: the next step, or the one before.
  let from = null;
  dialog.addEventListener(
    'touchstart',
    (e) => {
      const touch = e.touches[0];
      from = e.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    },
    { passive: true },
  );
  dialog.addEventListener(
    'touchend',
    (e) => {
      const touch = e.changedTouches[0];
      if (!from || !touch) return;
      const dx = touch.clientX - from.x,
        dy = touch.clientY - from.y;
      from = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) cookGo(dx < 0 ? 1 : -1);
    },
    { passive: true },
  );
  // The screen's promise to stay awake ends when the app is put away: it is asked for again.
  document.addEventListener('visibilitychange', () => {
    if (cooking && !document.hidden) keepCookAwake();
  });
}

// ---- A recipe, pasted -----------------------------------------------------------------------
/**
 * A recipe pasted as plain text, sorted: { title, serves, time, source, ingredients, method,
 * notes }, each a text ('' when the paste has none). Headings such as "Ingredients" and
 * "Method" are followed where there are any; where there are none, a line that begins with
 * an amount is taken for an ingredient and a numbered or long line for a step.
 */
function recipeFromText(pasted) {
  const lines = String(pasted ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const bullet = /^(?:[-*•·▢☐□◦‣▪–—✓✔]+|\[\s?\])\s*/,
    numbered = /^(?:step\s*\d{1,2}\s*[.:)-]?|\d{1,2}\s*[.)])\s+/i,
    amount = new RegExp('^(?:' + amountSource + ')(?![.)]\\s)'),
    plain = (line) => line.replace(/^#+\s*/, '').replace(/[*_]{2,}/g, ''),
    part = (line) => {
      const name = norm(plain(line))
        .replace(/[:：]\s*$/, '')
        .replace(/[’']/g, '')
        .trim();
      if (
        /^(ingredients?|what you(ll| will)? need|you will need|youll need|shopping list)$/.test(
          name,
        )
      )
        return 'ingredients';
      if (
        /^(method|directions?|instructions?|steps?|preparation|how to make( it)?|to make|procedure)$/.test(
          name,
        )
      )
        return 'method';
      if (/^((recipe |cooks )?notes?|tips?|tips (and|&) tricks)$/.test(name)) return 'notes';
      if (/^(nutrition( facts| information| info)?|equipment|video|reviews?|comments?)$/.test(name))
        return 'skip';
      return '';
    };
  const headed = new Set(lines.map(part).filter(Boolean)),
    found = { title: '', serves: '', source: '', ingredients: [], method: [], notes: [] },
    times = [];
  const looksLikeStep = (line) =>
      numbered.test(line) || (line.length > 70 && /[.!]$/.test(line) && !amount.test(line)),
    looksLikeIngredient = (line) =>
      amount.test(line.replace(bullet, '')) ||
      (bullet.test(line) && line.length < 80 && !/[.!]$/.test(line));
  let section = 'top';
  for (const raw of lines) {
    const into = part(raw);
    if (into) {
      section = into;
      continue;
    }
    const line = plain(raw);
    // What it serves, how long it takes and where it is from, wherever they are said.
    if (section !== 'method' || line.length < 40) {
      const serves = /^(serves|servings?|portions?|yields?|makes)\s*[:–-]?\s*(\S.*)$/i.exec(line);
      if (serves && /\d/.test(serves[2]) && serves[2].length < 40) {
        found.serves ||= serves[2];
        continue;
      }
      const time =
        /^(total time|total|ready in|prep(?:aration)? time|prep|cook(?:ing)? time|cook|bake time|time)\s*[:–-]\s*(\S.*)$/i.exec(
          line,
        );
      if (time && /\d/.test(time[2]) && time[2].length < 40) {
        times.push([time[1].toLowerCase(), time[2]]);
        continue;
      }
      const from = /^(source|from|recipe by|by|author|adapted from|credit)\s*[:–-]\s*(\S.*)$/i.exec(
        line,
      );
      if (from && from[2].length < 200) {
        found.source ||= from[2];
        continue;
      }
      if (/^https?:\/\/\S+$/i.test(line)) {
        found.source ||= line;
        continue;
      }
    }
    if (section === 'skip') continue;
    if (section === 'top') {
      if (!found.title) found.title = line.replace(/^recipe\s*[:–-]\s*/i, '').slice(0, 200);
      else if (!headed.has('ingredients') && looksLikeIngredient(line))
        found.ingredients.push(line.replace(bullet, ''));
      else if (
        !headed.has('method') &&
        (looksLikeStep(line) || (!headed.has('ingredients') && found.ingredients.length))
      )
        found.method.push(line.replace(bullet, '').replace(numbered, ''));
      else found.notes.push(line);
      continue;
    }
    // A paste with no heading over its method: the steps begin where a line reads like one.
    if (
      section === 'ingredients' &&
      !headed.has('method') &&
      found.ingredients.length &&
      looksLikeStep(line.replace(bullet, ''))
    )
      section = 'method';
    if (section === 'ingredients') {
      const text = line.replace(bullet, '');
      // "For the sauce" stands over what follows it.
      found.ingredients.push(
        /^for (the )?\S/i.test(text) && text.split(' ').length <= 5 && !/[:：]$/.test(text)
          ? text + ':'
          : text,
      );
    } else if (section === 'method') {
      const text = line.replace(bullet, '').replace(numbered, '');
      // "Step 2" on a line of its own only counts the steps.
      if (text && !/^step\s*\d{1,2}\s*[.:]?$/i.test(text)) found.method.push(text);
    } else found.notes.push(line.replace(bullet, ''));
  }
  const total = times.find(([kind]) => /^(total|ready|time)/.test(kind));
  return {
    title: found.title,
    serves: found.serves,
    time: total
      ? total[1]
      : times.map(([kind, value]) => (/^prep/.test(kind) ? 'Prep ' : 'Cook ') + value).join(' · '),
    source: found.source,
    ingredients: found.ingredients.join('\n'),
    method: found.method.join('\n'),
    notes: found.notes.join('\n'),
  };
}
/** In a few words, what a paste was sorted into. */
function sortedWords(found) {
  const count = (text) => text.split('\n').filter((line) => line && !/[:：]$/.test(line)).length,
    n = count(found.ingredients),
    m = count(found.method);
  if (!n && !m)
    return 'No ingredients or steps could be told apart in that. Paste the whole recipe, a line for each ingredient and each step.';
  return (
    'Sorted into ' +
    [
      found.title ? 'a name' : '',
      n ? n + (n === 1 ? ' ingredient' : ' ingredients') : '',
      m ? m + (m === 1 ? ' step' : ' steps') : '',
    ]
      .filter(Boolean)
      .join(', ')
      .replace(/, ([^,]*)$/, ' and $1') +
    '. Check the boxes below, then save.'
  );
}
/**
 * Puts the place to paste a recipe at the top of the form for a new one (collections.js
 * draws the form). What is pasted fills the form's own boxes; saving is still the form's.
 */
function pasteRecipeInto(schema, record, form) {
  if (record || !isRecipeSet(schema)) return;
  $('#item-fields').insertAdjacentHTML(
    'afterbegin',
    '<details class="paste-recipe"><summary>Paste a recipe</summary><label>The whole recipe, as text<textarea id="recipe-paste" rows="7" placeholder="Its name, what goes in it and how it is made, copied from anywhere."></textarea></label><p><button type="button" id="recipe-sort" class="chip bookcase-done">Sort it into the boxes below</button></p><p class="small" id="recipe-sorted" role="status">Only what you paste is read. Nothing is fetched from a website.</p></details>',
  );
  $('#recipe-sort').onclick = () => {
    const found = recipeFromText($('#recipe-paste').value);
    $('#recipe-sorted').textContent = sortedWords(found);
    if (!found.ingredients && !found.method) return;
    for (const [id, value] of Object.entries({ ...found, Title: found.title })) {
      const input = form.elements.namedItem(id);
      if (input && value && 'value' in input) input.value = value;
    }
    $('#item-fields').querySelector('.paste-recipe').open = false;
    $('#item-message').textContent = sortedWords(found);
    form.elements.namedItem('Title')?.focus();
  };
}
