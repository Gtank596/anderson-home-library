'use strict';
// The kitchen: what the recipes are used for once they are kept.
//
//   The shopping list   the ingredients of a recipe, at the size it is being made, a line
//                       each. The same thing from several recipes is one row with the
//                       amounts added up. It is shared with the family's other devices,
//                       ticked off in the shop, and copied as plain text to send.
//   The week's meals    a recipe (or a few words) on each of the seven days from today.
//                       The week can be filled from what the family likes and has not made
//                       lately, and sent to the shopping list in one press.
//   What can I make?    what is in the house, ticked on this device, and the recipes that
//                       need the least besides.
//
// Nothing here looks anything up: it reads only the recipes kept in this library.

// ---- An ingredient's line, read ---------------------------------------------------------------
// What an amount is measured in: the name it is known by, how one and several are written,
// and the other ways it is spelled.
const groceryUnits = [
  ['cup', 'cup', 'cups'],
  ['tbsp', 'tbsp', 'tbsp', 'tablespoon', 'tablespoons', 'tbsps', 'tbs', 'tbl'],
  ['tsp', 'tsp', 'tsp', 'teaspoon', 'teaspoons', 'tsps'],
  ['g', 'g', 'g', 'gram', 'grams', 'gm'],
  ['kg', 'kg', 'kg', 'kilo', 'kilos', 'kilogram', 'kilograms'],
  ['oz', 'oz', 'oz', 'ounce', 'ounces'],
  ['lb', 'lb', 'lb', 'lbs', 'pound', 'pounds'],
  ['ml', 'ml', 'ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters'],
  ['l', 'l', 'l', 'litre', 'litres', 'liter', 'liters'],
  ['can', 'can', 'cans', 'tin', 'tins'],
  ['clove', 'clove', 'cloves'],
  ['stick', 'stick', 'sticks'],
  ['pinch', 'pinch', 'pinches'],
  ['slice', 'slice', 'slices'],
  ['sprig', 'sprig', 'sprigs'],
  ['bunch', 'bunch', 'bunches'],
  ['handful', 'handful', 'handfuls'],
  ['packet', 'packet', 'packets', 'package', 'packages', 'pkg', 'pack', 'packs'],
  ['jar', 'jar', 'jars'],
  ['bottle', 'bottle', 'bottles'],
  ['head', 'head', 'heads'],
  ['stalk', 'stalk', 'stalks'],
  ['piece', 'piece', 'pieces'],
  ['dash', 'dash', 'dashes'],
  ['quart', 'quart', 'quarts', 'qt'],
  ['pint', 'pint', 'pints', 'pt'],
  ['gallon', 'gallon', 'gallons'],
  ['sheet', 'sheet', 'sheets'],
  ['drop', 'drop', 'drops'],
];
const groceryUnitOf = new Map();
for (const [name, ...spelled] of groceryUnits)
  for (const word of spelled) groceryUnitOf.set(word, name);
// Measured by weight or volume in tens: written with a decimal point, not a fraction.
const groceryMetric = ['g', 'kg', 'ml', 'l'];
// Words that say how something is cut or how big it is. Two lines that differ only in
// these are the same thing to buy.
const groceryPlain = new Set(
  (
    'large medium small big whole fresh freshly ripe chopped diced minced sliced grated ' +
    'shredded crushed peeled finely roughly thinly coarsely cold warm hot softened melted ' +
    'beaten drained rinsed packed heaping level scant boneless skinless trimmed cubed ' +
    'halved quartered of a an the extra-large'
  ).split(' '),
);
/** One word for one of it: "onions" and "onion" are the same thing. */
function groceryOne(word) {
  if (word.length < 4) return word;
  // A cookie and a pie, not a cooky and a py.
  if (/^(?:cook|brown|vegg|smooth|chil|chill|p|t|cal|zomb|ol)ies$/.test(word))
    return word.slice(0, -1);
  if (/ies$/.test(word)) return word.slice(0, -3) + 'y';
  if (/(?:oes|ches|shes|xes|sses)$/.test(word)) return word.slice(0, -2);
  if (/(?:ss|us|is)$/.test(word)) return word;
  return word.replace(/s$/, '');
}
/** What a name is filed under: its words in small letters, without how it is cut. */
function groceryKey(name) {
  const words = norm(name)
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !groceryPlain.has(w));
  if (words.length) words.push(groceryOne(words.pop()));
  return words.join(' ');
}
/**
 * An ingredient's line taken apart: { amount, ranged, unit, size, name, key }. `amount` is
 * NaN when the line names none; `ranged` when it gives two ("2-3 tbsp"); `unit` is one of
 * the names above or ''; `size` is what is in brackets before the unit, as in the
 * "(14 oz)" of "1 (14 oz) can"; `name` is the thing as it is written, and `key` what it
 * is filed under.
 */
function groceryParse(text) {
  const line = String(text ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[:;,.\s]+$/, '')
    .trim();
  const lead = new RegExp(
    '^(?:(?:about|approx\\.?|around|roughly)\\s+|~\\s*)?(' +
      amountSource +
      ')(?:(\\s*(?:[-–—]|to|or)\\s*)(' +
      amountSource +
      '))?\\s*',
    'i',
  ).exec(line);
  let amount = NaN,
    ranged = false,
    unit = '',
    size = '',
    rest = line;
  if (lead) {
    let [all, first, between, second] = lead;
    // "1-1/2 cups" is one and a half, not from one to a half.
    if (second && between === '-' && /^\d+$/.test(first) && /^\d+\/\d+$/.test(second)) {
      first += ' ' + second;
      second = '';
    }
    amount = amountValue(first);
    ranged = !!second;
    rest = line.slice(all.length);
    const sized = /^(\([^)]*\))\s*/.exec(rest),
      after = sized ? rest.slice(sized[0].length) : rest,
      word = /^([a-z]+)\.?(?:\s+|$)(?:of\s+)?/i.exec(after),
      found = word && groceryUnitOf.get(word[1].toLowerCase());
    if (found) {
      unit = found;
      size = sized ? sized[1] : '';
      rest = after.slice(word[0].length);
    }
  }
  // The thing itself: what comes before how it is prepared ("onion, chopped").
  const pieces = rest
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(?:to taste|for serving|for garnish|optional|as needed|divided)\b.*$/i, '')
    .split(/[,;]| [-–—] /)
    .map((piece) => piece.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  let name = pieces.shift() || '';
  // "2 boneless, skinless chicken breasts": the comma is not the end of the name yet.
  while (pieces.length && !groceryKey(name)) name += ' ' + pieces.shift();
  // "2 garlic cloves" is two cloves of garlic.
  if (lead && !unit) {
    const words = name.split(' '),
      last = groceryUnitOf.get(norm(words[words.length - 1] || ''));
    if (words.length > 1 && last) {
      unit = last;
      name = words.slice(0, -1).join(' ');
    }
  }
  return { amount, ranged, unit, size, name, key: groceryKey(name) };
}

// ---- The shopping list ------------------------------------------------------------------------
const groceryMost = 400;
/** The recipes of this library, whichever collection they are kept in. */
function kitchenRecipes() {
  return lendable().filter((r) => {
    const schema = r.collectionId && catalogSchema(r.collectionId);
    return !!schema && isRecipeSet(schema);
  });
}
/** A recipe's ingredients as lines to buy, made `by` times as much. */
function groceryLinesOf(copy, by = 1) {
  return recipeParts(copy.data.ingredients)
    .filter((part) => part.kind === 'item')
    .map((part) =>
      scaleLine(part.text, by)
        .replace(/\s+/g, ' ')
        .replace(/[:\s]+$/, '')
        .trim()
        .slice(0, 200),
    )
    .filter(Boolean);
}
/**
 * The list as it is shown: the same thing from several recipes is one row, its amounts
 * added up. [{ words, ids, got, recipes }], what is still to get first. A line with no
 * amount, or with two, is not added to anything; two of the same are still one row.
 */
function groceryRows(items = state.shopping || []) {
  const groups = new Map();
  for (const item of items) {
    const parsed = groceryParse(item.text),
      sums = !isNaN(parsed.amount) && !parsed.ranged && !!parsed.key,
      key = sums
        ? 'sum:' + parsed.key + '|' + parsed.unit + '|' + norm(parsed.size)
        : 'as:' + (isNaN(parsed.amount) && parsed.key ? parsed.key : norm(item.text));
    if (!groups.has(key)) groups.set(key, { sums, items: [], parsed: [] });
    groups.get(key).items.push(item);
    groups.get(key).parsed.push(parsed);
  }
  const rows = [...groups.values()].map(({ sums, items, parsed }) => {
    let words = items[0].text;
    if (items.length > 1 && sums) {
      const total = parsed.reduce((sum, p) => sum + p.amount, 0),
        { unit, size } = parsed[0],
        spelled = groceryUnits.find(([name]) => name === unit),
        // The name as the largest of them wrote it: "onions" when there are several.
        most = parsed.reduce((a, b) => (b.amount > a.amount ? b : a));
      let name = most.name;
      if (!unit && total > 1 && most.amount <= 1)
        name = name.replace(/[a-z]+$/i, (w) => (/s$/i.test(w) ? w : severalOf(w)));
      words = [
        amountWords(
          total,
          groceryMetric.includes(unit) || items.some((i) => /^\D*\d+\.\d/.test(i.text)),
        ),
        spelled ? spelled[total > 1 ? 2 : 1] : '',
        size,
        name,
      ]
        .filter(Boolean)
        .join(' ');
    } else if (items.length > 1 && !isNaN(parsed[0].amount)) words += ' ×' + items.length;
    return {
      words,
      ids: items.map((i) => i.id),
      got: items.every((i) => i.got),
      recipes: [...new Set(items.map((i) => i.recipe).filter(Boolean))],
    };
  });
  return [...rows.filter((r) => !r.got), ...rows.filter((r) => r.got)];
}
/** How many rows are still to get. */
const groceryLeft = () => groceryRows().filter((row) => !row.got).length;
/** Saves the list as `change` makes it. With a label, the change can be undone. */
function saveGrocery(change, label, message) {
  if (typeof parentOnly === 'function' && parentOnly('Changing the shopping list')) return false;
  const next = structuredClone(state);
  next.shopping = change(next.shopping || []);
  return commit(next, label, message);
}
/** Puts lines on the list; `recipe` is the recipe they are for. Returns how many went on. */
function addToGrocery(lines, recipe = '') {
  const texts = lines.map((t) => String(t).replace(/\s+/g, ' ').trim().slice(0, 200));
  const fresh = texts.filter(Boolean);
  if (!fresh.length) return 0;
  if ((state.shopping || []).length + fresh.length > groceryMost) {
    toast('The shopping list is full. Clear what is ticked first.', { kind: 'problem' });
    return 0;
  }
  const title = recipe && copyTitle(state.records.find((r) => r.id === recipe) || { data: {} });
  return saveGrocery(
    (list) => [
      ...list,
      ...fresh.map((text) => ({
        id: 'shop-' + crypto.randomUUID(),
        text,
        ...(recipe ? { recipe } : {}),
      })),
    ],
    'shopping list',
    fresh.length === 1 && !recipe
      ? 'On the shopping list: ' + fresh[0] + '.'
      : fresh.length +
          (fresh.length === 1 ? ' thing' : ' things') +
          ' added to the shopping list' +
          (title ? ' for ' + title : '') +
          '.',
  )
    ? fresh.length
    : 0;
}
/** A recipe's ingredients on the list, at the size it is being made. */
function addRecipeToGrocery(copy, by = 1) {
  const lines = groceryLinesOf(copy, by);
  if (!lines.length) {
    toast('This recipe has no ingredients to add yet.');
    return 0;
  }
  if (
    (state.shopping || []).some((i) => i.recipe === copy.id && !i.got) &&
    !confirm(copyTitle(copy) + ' is already on the shopping list. Add it again?')
  )
    return 0;
  return addToGrocery(lines, copy.id);
}
/** Ticks a row, or unticks it: every line that was added up into it. */
function tickGrocery(ids, got) {
  const these = new Set(ids);
  return saveGrocery((list) =>
    list.map((item) => {
      if (!these.has(item.id)) return item;
      const { got: was, ...rest } = item;
      return got ? { ...rest, got: true } : rest;
    }),
  );
}
/** Takes lines off the list: those named, or with `ticked`, every one in the basket. */
function dropGrocery(ids, ticked = false) {
  const these = new Set(ids);
  return saveGrocery(
    (list) => list.filter((item) => (ticked ? !item.got : !these.has(item.id))),
    'shopping list',
    ticked ? 'What was ticked is off the shopping list.' : 'Taken off the shopping list.',
  );
}
/** The list as words to send: what is still to get, a line each. */
function groceryText(rows = groceryRows()) {
  return ['Shopping list', ...rows.filter((row) => !row.got).map((row) => '- ' + row.words)].join(
    '\n',
  );
}
function drawGrocery() {
  const rows = groceryRows(),
    left = rows.filter((row) => !row.got).length,
    titles = new Map(kitchenRecipes().map((r) => [r.id, copyTitle(r)]));
  $('#grocery-count').textContent = rows.length
    ? left
      ? left +
        ' to get' +
        (rows.length - left ? ', ' + (rows.length - left) + ' in the basket' : '') +
        '.'
      : 'Everything is in the basket.'
    : 'Nothing on the list. Open a recipe and press “Add to shopping list”, or add something below.';
  $('#grocery-rows').innerHTML = rows
    .map((row, i) => {
      const from = row.recipes
        .map((id) => titles.get(id))
        .filter(Boolean)
        .join(', ');
      return (
        '<li class="grocery-row' +
        (row.got ? ' is-got' : '') +
        '"><button type="button" class="grocery-tick" data-grocery-tick="' +
        i +
        '" aria-pressed="' +
        row.got +
        '"><span class="grocery-box" aria-hidden="true"></span><span class="grocery-words">' +
        esc(row.words) +
        (from ? '<span class="small">' + esc(from) + '</span>' : '') +
        '</span></button><button type="button" class="grocery-drop" data-grocery-drop="' +
        i +
        '" aria-label="' +
        esc('Take ' + row.words + ' off the list') +
        '" title="Take it off the list">×</button></li>'
      );
    })
    .join('');
  $('#grocery-copy').hidden = !left;
  $('#grocery-clear-got').hidden = left === rows.length;
  $('#grocery-clear').hidden = !rows.length;
}
function openGrocery() {
  $('#grocery-said').textContent = '';
  $('#grocery-text').hidden = true;
  drawGrocery();
  if (!$('#grocery').open) $('#grocery').showModal();
}
$('#grocery-rows').onclick = (e) => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  const row = groceryRows()[Number(d.groceryTick ?? d.groceryDrop)];
  if (!row) return;
  if (d.groceryTick !== undefined ? tickGrocery(row.ids, !row.got) : dropGrocery(row.ids)) render();
};
$('#grocery-form').onsubmit = (e) => {
  e.preventDefault();
  const box = e.target.elements.text;
  // Several things at once, with commas between them.
  if (
    addToGrocery(
      box.value
        .split(/[,\n]/)
        .map((t) => t.trim())
        .filter(Boolean),
    )
  ) {
    box.value = '';
    render();
  }
};
$('#grocery-copy').onclick = async () => {
  const words = groceryText();
  try {
    await navigator.clipboard.writeText(words);
    $('#grocery-said').textContent = 'Copied. Paste it into a message or a note.';
  } catch {
    $('#grocery-text').value = words;
    $('#grocery-text').hidden = false;
    $('#grocery-text').select();
    $('#grocery-said').textContent = 'Select the words and copy them.';
  }
};
$('#grocery-clear-got').onclick = () => {
  if (dropGrocery([], true)) render();
};
$('#grocery-clear').onclick = () => {
  if (!confirm('Clear the whole shopping list?')) return;
  if (saveGrocery(() => [], 'shopping list', 'The shopping list is cleared.')) render();
};

// ---- The week's meals -------------------------------------------------------------------------
const mealDayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  mealMonths = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
/** The day `n` days after `day`, as YYYY-MM-DD. */
function mealDayAfter(day, n) {
  const at = new Date(day + 'T12:00:00');
  at.setDate(at.getDate() + n);
  return localDay(at);
}
/** What a day is called from today: Today, Tomorrow, then the day of the week. */
function mealDayName(day, today = localDay()) {
  return day === today
    ? 'Today'
    : day === mealDayAfter(today, 1)
      ? 'Tomorrow'
      : mealDayNames[new Date(day + 'T12:00:00').getDay()];
}
const mealDayShort = (day) => Number(day.slice(8)) + ' ' + mealMonths[Number(day.slice(5, 7)) - 1];
/**
 * The seven days from today: [{ day, name, meals }]. A meal is { id, title, recipe } for a
 * recipe of this library, or { id, title } for a few words. A recipe since archived is
 * left out.
 */
function mealWeek(today = localDay()) {
  const recipes = new Map(kitchenRecipes().map((r) => [r.id, r]));
  return Array.from({ length: 7 }, (_, i) => {
    const day = mealDayAfter(today, i);
    return {
      day,
      name: mealDayName(day, today),
      meals: (state.meals || [])
        .filter((m) => m.day === day && (m.words || recipes.has(m.recipe)))
        .map((m) =>
          m.words
            ? { id: m.id, title: m.words }
            : { id: m.id, title: copyTitle(recipes.get(m.recipe)), recipe: m.recipe },
        ),
    };
  });
}
/** Saves the meals as `change` makes them. Days more than a month gone are let go. */
function saveMeals(change, message, today = localDay()) {
  if (typeof parentOnly === 'function' && parentOnly('Changing the week’s meals')) return false;
  const next = structuredClone(state),
    from = mealDayAfter(today, -31);
  next.meals = change(next.meals || []).filter((m) => m.day >= from);
  return commit(next, 'the week’s meals', message);
}
/** Puts a recipe on a day, or with `words`, a meal that has no recipe. */
function planMeal(day, recipe, words = '') {
  const said = String(words).replace(/\s+/g, ' ').trim().slice(0, 80),
    id = recipe ? day + '|' + recipe : day + '|w|' + crypto.randomUUID();
  if (!validLoanDate(day) || (!recipe && !said)) return false;
  if ((state.meals || []).some((m) => m.id === id)) return false;
  const title = recipe
    ? copyTitle(state.records.find((r) => r.id === recipe) || { data: {} })
    : said;
  return saveMeals(
    (meals) => [...meals, recipe ? { id, day, recipe } : { id, day, words: said }],
    mealDayName(day) + ': ' + title + '.',
  );
}
function unplanMeal(id) {
  return saveMeals((meals) => meals.filter((m) => m.id !== id), 'Taken off the week.');
}
/** The day a recipe was last cooked to its last step or marked as made, or ''. */
function lastMade(copy, history = state.history) {
  let last = '';
  for (const h of history)
    if (h?.action === 'cooked' && h.id === copy.id && typeof h.at === 'string') {
      const day = localDay(new Date(h.at));
      if (day > last) last = day;
    }
  for (const n of copy.readers || [])
    if (n.status === 'Finished' && validLoanDate(n.finished) && n.finished > last)
      last = n.finished;
  return last;
}
/** How many times a recipe has been cooked to its last step. */
const timesCooked = (id, history = state.history) =>
  history.filter((h) => h?.action === 'cooked' && h.id === id).length;
/**
 * Dinners to suggest, best first: favourites, what someone wants to make, and what has not
 * been made lately; nothing made in the last week, no desserts, drinks, sauces or baking,
 * and nothing in `skip`. `seed` deals them differently on another day or another press.
 */
function mealSuggestions(today = localDay(), skip = new Set(), seed = '') {
  const apart = (a, b) =>
    Math.round((Date.parse(a + 'T12:00:00') - Date.parse(b + 'T12:00:00')) / 864e5);
  return seededOrder(
    kitchenRecipes().filter(
      (r) =>
        !skip.has(r.id) &&
        !['dessert', 'drink', 'sauce', 'baking', 'snack', 'breakfast'].includes(
          norm(r.data.course),
        ),
    ),
    dayNumber(today + seed),
  )
    .map((record) => {
      const last = lastMade(record),
        since = last ? apart(today, last) : Infinity,
        wanted = (record.readers || []).some((n) => n.status === 'Want to read'),
        main = !record.data.course || norm(record.data.course) === 'main';
      return {
        record,
        score:
          (record.data.favourite === true ? 3 : 0) +
          (wanted ? 2 : 0) +
          (since < 7 ? -6 : since > 30 ? 2 : since > 14 ? 1 : 0) +
          (main ? 0 : -4),
        reason: wanted
          ? 'Someone wants to make it'
          : record.data.favourite === true
            ? 'A favourite'
            : last
              ? 'Not made since ' + mealDayShort(last)
              : 'Not made yet',
      };
    })
    .sort((a, b) => b.score - a.score);
}
// Each press of "Fill the week" deals from a little further on.
let mealDeal = 0;
/** Puts a suggested dinner on every day of the week that has none. Returns how many. */
function fillWeek(today = localDay()) {
  const week = mealWeek(today),
    empty = week.filter((d) => !d.meals.length),
    planned = new Set(week.flatMap((d) => d.meals.map((m) => m.recipe).filter(Boolean))),
    picks = mealSuggestions(today, planned, mealDeal ? String(mealDeal) : '').slice(
      0,
      empty.length,
    );
  mealDeal++;
  if (!empty.length) {
    toast('Every day of the week has something already.');
    return 0;
  }
  if (!picks.length) {
    toast('There are no recipes to suggest yet. Add a few first.');
    return 0;
  }
  return saveMeals(
    (meals) => [
      ...meals,
      ...picks.map(({ record }, i) => ({
        id: empty[i].day + '|' + record.id,
        day: empty[i].day,
        recipe: record.id,
      })),
    ],
    picks.length + (picks.length === 1 ? ' day' : ' days') + ' filled. Change any you like.',
  )
    ? picks.length
    : 0;
}
/** The ingredients of every recipe planned this week that is not on the list already. */
function weekToGrocery(today = localDay()) {
  const recipes = new Map(kitchenRecipes().map((r) => [r.id, r])),
    planned = [...new Set(mealWeek(today).flatMap((d) => d.meals.map((m) => m.recipe)))].filter(
      (id) => recipes.has(id),
    ),
    on = new Set((state.shopping || []).filter((i) => !i.got && i.recipe).map((i) => i.recipe)),
    fresh = planned.filter((id) => !on.has(id)),
    items = fresh.flatMap((id) =>
      groceryLinesOf(recipes.get(id)).map((text) => ({
        id: 'shop-' + crypto.randomUUID(),
        text,
        recipe: id,
      })),
    );
  if (!planned.length) {
    toast('No recipe is on the week yet.');
    return 0;
  }
  if (!items.length) {
    toast(
      fresh.length
        ? 'Those recipes have no ingredients written down.'
        : 'Everything for the week is on the shopping list already.',
    );
    return 0;
  }
  if ((state.shopping || []).length + items.length > groceryMost) {
    toast('The shopping list is full. Clear what is ticked first.', { kind: 'problem' });
    return 0;
  }
  return saveGrocery(
    (list) => [...list, ...items],
    'shopping list',
    items.length +
      ' things for ' +
      fresh.length +
      (fresh.length === 1 ? ' recipe' : ' recipes') +
      ' added to the shopping list' +
      (planned.length > fresh.length
        ? '. ' + (planned.length - fresh.length) + ' were on it already.'
        : '.'),
  )
    ? items.length
    : 0;
}

// ---- What can I make? -------------------------------------------------------------------------
// Words that tell one kind from another without making it a different thing to have in
// the house: with "onion" ticked, a recipe that asks for a red onion can be made.
const pantryPlain = new Set(
  (
    'red yellow white green brown black dried frozen unsalted salted plain all-purpose light ' +
    'dark sweet lean cooked raw canned tinned sharp mild low-sodium fat-free organic baby ' +
    'kosher sea granulated unsweetened virgin extra-virgin extra free-range ground flaky ' +
    'coarse fine smoked toasted roasted'
  ).split(' '),
);
// The part of a thing a recipe may name: with chicken in the house, so are its thighs.
const pantryForms = new Set(
  'breast thigh fillet drumstick wing leg clove leaf floret stalk zest juice'.split(' '),
);
/** What a thing in the house is known by: "red onions" and "onion" are both "onion". */
function pantryCore(name) {
  let words = groceryKey(name)
    .split(' ')
    .filter((w) => w && !pantryPlain.has(w));
  if (words.length && words[words.length - 1] === 'leave') words[words.length - 1] = 'leaf';
  while (words.length > 1 && pantryForms.has(groceryOne(words[words.length - 1]))) words.pop();
  if (words.length) words.push(groceryOne(words.pop()));
  return words.join(' ');
}
/** What a recipe needs: [{ core, text }], one for each thing, as its line is written. */
function recipeNeeds(copy) {
  const seen = new Set(),
    needs = [];
  for (const text of groceryLinesOf(copy)) {
    const core = pantryCore(groceryParse(text).name);
    // Water comes out of the tap.
    if (!core || core === 'water' || seen.has(core)) continue;
    seen.add(core);
    needs.push({ core, text });
  }
  return needs;
}
/** What is in the house, as this device has it ticked. */
const pantryHave = () =>
  new Set((devicePref('pantry') || []).filter((w) => typeof w === 'string' && w));
/**
 * The recipes ranked by how little is missing: [{ record, needs, missing }], the fewest
 * missing first, and among those the one that uses the most of what there is.
 */
function pantryMatches(recipes = kitchenRecipes(), have = pantryHave()) {
  return recipes
    .map((record) => {
      const needs = recipeNeeds(record);
      return { record, needs, missing: needs.filter((n) => !have.has(n.core)) };
    })
    .filter((m) => m.needs.length && m.missing.length < m.needs.length)
    .sort(
      (a, b) =>
        a.missing.length - b.missing.length ||
        b.needs.length - a.needs.length ||
        copyTitle(a.record).localeCompare(copyTitle(b.record)),
    );
}
/** Everything the recipes ask for, the most asked-for first: [[core, how many recipes]]. */
function pantryThings(recipes = kitchenRecipes()) {
  const counts = new Map();
  for (const r of recipes)
    for (const { core } of recipeNeeds(r)) counts.set(core, (counts.get(core) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
// Whether every thing the recipes ask for is listed, or only the most asked-for.
let pantryAll = false;
function pantryHtml(recipes) {
  const have = pantryHave(),
    things = pantryThings(recipes),
    known = new Set(things.map(([core]) => core)),
    // What is ticked first, then the rest by how many recipes ask for it.
    listed = [
      ...[...have].filter((w) => !known.has(w)).map((w) => [w, 0]),
      ...things.filter(([w]) => have.has(w)),
      ...things.filter(([w]) => !have.has(w)),
    ],
    shown = pantryAll ? listed : listed.slice(0, Math.max(24, have.size + 12)),
    matches = have.size ? pantryMatches(recipes, have).slice(0, 8) : [];
  return (
    '<details class="today-panel tonight-fold" data-fold="pantryOpen"' +
    (devicePref('pantryOpen') ? ' open' : '') +
    '><summary>What can I make?</summary><p class="small">Tick what is in the house. It is remembered on this device.</p><div class="shelf-chips pantry-chips">' +
    shown
      .map(
        ([word]) =>
          '<button type="button" class="chip" data-pantry="' +
          esc(word) +
          '" aria-pressed="' +
          have.has(word) +
          '">' +
          esc(word) +
          '</button>',
      )
      .join('') +
    (listed.length > shown.length
      ? '<button type="button" class="chip chip--plain" data-pantry-all>Show all ' +
        listed.length +
        '</button>'
      : '') +
    '</div><form class="pantry-form" data-pantry-form><label>Something else in the house<input name="thing" maxlength="60" autocomplete="off" placeholder="rice, eggs, spinach"></label><button>Add</button>' +
    (have.size
      ? '<button type="button" class="chip chip--plain" data-pantry-none>Untick everything</button>'
      : '') +
    '</form>' +
    (matches.length
      ? '<ul class="pantry-matches">' +
        matches
          .map(
            ({ record, needs, missing }) =>
              '<li><button type="button" class="copy-link" data-copy="' +
              esc(record.id) +
              '">' +
              esc(copyTitle(record)) +
              '</button><p class="small">' +
              (missing.length
                ? 'Has ' +
                  (needs.length - missing.length) +
                  ' of ' +
                  needs.length +
                  '. Still needs: ' +
                  esc(
                    missing
                      .slice(0, 6)
                      .map((n) => n.core)
                      .join(', '),
                  ) +
                  (missing.length > 6 ? ' and ' + (missing.length - 6) + ' more' : '') +
                  '.'
                : 'You have everything for it.') +
              '</p>' +
              (missing.length
                ? '<button type="button" class="chip" data-pantry-buy="' +
                  esc(record.id) +
                  '">Add what is missing to the shopping list</button>'
                : '') +
              '</li>',
          )
          .join('') +
        '</ul>'
      : '<p class="small">' +
        (have.size
          ? 'No recipe uses any of that yet.'
          : 'The recipes that need the least besides will be listed here.') +
        '</p>') +
    '</details>'
  );
}
/** Ticks a thing in the house, or unticks it. */
function setPantry(word, on) {
  const core = pantryCore(word),
    have = pantryHave();
  if (!core) return false;
  if (on) have.add(core);
  else have.delete(core);
  setDevicePref('pantry', [...have].slice(0, 300));
  return true;
}

// ---- On the Recipes page ----------------------------------------------------------------------
function weekHtml(today = localDay()) {
  const week = mealWeek(today),
    planned = week.reduce((sum, d) => sum + d.meals.length, 0);
  return (
    '<details class="today-panel tonight-fold" data-fold="mealsShut"' +
    (devicePref('mealsShut') ? '' : ' open') +
    '><summary>This week’s meals' +
    (planned ? ' · ' + planned + ' planned' : '') +
    '</summary><div class="meal-strip" tabindex="0" role="group" aria-label="The seven days from today. Scroll sideways for more.">' +
    week
      .map(
        ({ day, name, meals }) =>
          '<section class="meal-day' +
          (day === today ? ' is-today' : '') +
          '"><h3>' +
          name +
          ' <span class="small">' +
          mealDayShort(day) +
          '</span></h3>' +
          meals
            .map(
              (m) =>
                '<div class="meal">' +
                (m.recipe
                  ? '<button type="button" class="copy-link" data-copy="' +
                    esc(m.recipe) +
                    '">' +
                    esc(m.title) +
                    '</button>'
                  : '<span>' + esc(m.title) + '</span>') +
                '<button type="button" class="grocery-drop" data-meal-off="' +
                esc(m.id) +
                '" aria-label="' +
                esc('Take ' + m.title + ' off ' + name) +
                '" title="Take it off">×</button></div>',
            )
            .join('') +
          '<button type="button" class="chip chip--plain meal-add" data-meal-day="' +
          day +
          '" aria-label="' +
          esc('Add a meal on ' + name) +
          '">+ Add</button></section>',
      )
      .join('') +
    '</div><div class="shelf-chips"><button type="button" class="chip" data-meal-fill>Fill the week</button>' +
    (planned
      ? '<button type="button" class="chip" data-meal-shop>Add the week to the shopping list</button><button type="button" class="chip chip--plain" data-meal-clear>Clear the week</button>'
      : '') +
    '</div></details>'
  );
}
/** The kitchen's tools above the recipes of a collection. */
function drawKitchen(schema, rows) {
  const box = $('#custom-kitchen');
  box.hidden =
    !isRecipeSet(schema) ||
    (typeof selecting !== 'undefined' && selecting) ||
    !!$('#custom-search').value;
  if (box.hidden) {
    box.innerHTML = '';
    return;
  }
  const left = groceryLeft();
  box.innerHTML =
    '<div class="shelf-chips kitchen-bar"><button type="button" class="chip" data-grocery-open>Shopping list' +
    (left ? ' (' + left + ')' : '') +
    '</button></div>' +
    weekHtml() +
    (rows.length ? pantryHtml(rows) : '');
  if ($('#grocery').open) drawGrocery();
}
$('#custom-kitchen').onclick = (e) => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if (d.copy) return detail(d.copy);
  if (d.groceryOpen !== undefined) return openGrocery();
  if (d.mealDay) return openMealPick({ day: d.mealDay });
  if (d.mealOff) unplanMeal(d.mealOff);
  else if (d.mealFill !== undefined) fillWeek();
  else if (d.mealShop !== undefined) weekToGrocery();
  else if (d.mealClear !== undefined) {
    const days = new Set(mealWeek().map((x) => x.day));
    if (!confirm('Take everything off the week?')) return;
    saveMeals((meals) => meals.filter((m) => !days.has(m.day)), 'The week is cleared.');
  } else if (d.pantry) setPantry(d.pantry, !pantryHave().has(d.pantry));
  else if (d.pantryAll !== undefined) pantryAll = true;
  else if (d.pantryNone !== undefined) setDevicePref('pantry', []);
  else if (d.pantryBuy) {
    const record = state.records.find((r) => r.id === d.pantryBuy),
      have = pantryHave();
    if (record)
      addToGrocery(
        recipeNeeds(record)
          .filter((n) => !have.has(n.core))
          .map((n) => n.text),
        record.id,
      );
  } else return;
  render();
};
$('#custom-kitchen').addEventListener('submit', (e) => {
  if (e.target.dataset?.pantryForm === undefined) return;
  e.preventDefault();
  const box = e.target.elements.thing;
  let added = false;
  for (const word of box.value.split(',')) added = setPantry(word, true) || added;
  if (added) renderCollections();
});
// Opened or shut, each fold stays as this device left it.
$('#custom-kitchen').addEventListener(
  'toggle',
  (e) => {
    const name = e.target.dataset?.fold;
    if (!name) return;
    const on = name === 'mealsShut' ? !e.target.open : e.target.open;
    if (on !== !!devicePref(name)) setDevicePref(name, on);
  },
  true,
);

// ---- Choosing a recipe for a day, or a day for a recipe ---------------------------------------
let mealPicking = null;
function drawMealPick() {
  const { day, recipe } = mealPicking,
    today = localDay();
  if (recipe) {
    // A day for this recipe.
    const copy = state.records.find((r) => r.id === recipe),
      on = new Set((state.meals || []).filter((m) => m.recipe === recipe).map((m) => m.day));
    $('#meal-pick-heading').textContent = 'Which day?';
    $('#meal-pick-what').textContent = copyTitle(copy || { data: {} });
    $('#meal-pick-days').innerHTML = mealWeek(today)
      .map(
        (d) =>
          '<button type="button" class="chip" data-day="' +
          d.day +
          '" aria-pressed="' +
          on.has(d.day) +
          '">' +
          d.name +
          ' ' +
          mealDayShort(d.day) +
          (d.meals.length && !on.has(d.day) ? ' · ' + d.meals.length + ' on it' : '') +
          '</button>',
      )
      .join('');
    $('#meal-pick-list').innerHTML = '';
  } else {
    const words = norm($('#meal-pick-find').value).split(/\s+/).filter(Boolean),
      on = new Set((state.meals || []).filter((m) => m.day === day).map((m) => m.recipe)),
      found = mealSuggestions(today, on)
        .filter(({ record }) => words.every((w) => norm(copyTitle(record)).includes(w)))
        .slice(0, 40);
    $('#meal-pick-heading').textContent = 'Dinner on ' + mealDayName(day, today);
    $('#meal-pick-what').textContent = mealDayShort(day);
    $('#meal-pick-days').innerHTML = '';
    $('#meal-pick-list').innerHTML = found.length
      ? found
          .map(
            ({ record, reason }) =>
              '<button type="button" class="meal-choice" data-recipe="' +
              esc(record.id) +
              '"><strong>' +
              esc(copyTitle(record)) +
              '</strong><span class="small">' +
              esc([record.data.course, reason].filter(Boolean).join(' · ')) +
              '</span></button>',
          )
          .join('')
      : '<p class="small">No recipe by that name.</p>';
  }
  $('#meal-pick-days').hidden = !recipe;
  $('#meal-pick-find-label').hidden = !!recipe;
  $('#meal-pick-form').hidden = !!recipe;
}
/** Opens the chooser: for a day ({ day }), or for a recipe ({ recipe }). */
function openMealPick(what) {
  if (typeof parentOnly === 'function' && parentOnly('Changing the week’s meals')) return;
  mealPicking = what;
  $('#meal-pick-find').value = '';
  $('#meal-pick-form').reset?.();
  drawMealPick();
  if (!$('#meal-pick').open) $('#meal-pick').showModal();
}
$('#meal-pick-find').oninput = () => mealPicking && drawMealPick();
$('#meal-pick-list').onclick = (e) => {
  const id = e.target.closest('button')?.dataset.recipe;
  if (!id || !mealPicking) return;
  if (planMeal(mealPicking.day, id)) {
    $('#meal-pick').close();
    render();
  }
};
$('#meal-pick-days').onclick = (e) => {
  const day = e.target.closest('button')?.dataset.day;
  if (!day || !mealPicking) return;
  const id = day + '|' + mealPicking.recipe;
  // A day it is already on takes it off again.
  if (
    (state.meals || []).some((m) => m.id === id)
      ? unplanMeal(id)
      : planMeal(day, mealPicking.recipe)
  ) {
    $('#meal-pick').close();
    render();
  }
};
$('#meal-pick-form').onsubmit = (e) => {
  e.preventDefault();
  if (mealPicking && planMeal(mealPicking.day, '', e.target.elements.words.value)) {
    $('#meal-pick').close();
    render();
  }
};

// ---- Cooked -----------------------------------------------------------------------------------
/**
 * Writes down that a recipe was cooked to its last step (cooking.js). Once in an evening:
 * a second time within three hours is the same meal.
 */
function recordCooked(id, now = new Date()) {
  const copy = state.records.find((r) => r.id === id && !r.deleted);
  if (!copy) return false;
  const lately = state.history.some(
    (h) =>
      h?.action === 'cooked' &&
      h.id === id &&
      now.getTime() - Date.parse(h.at) < 3 * 3600 * 1000 &&
      now.getTime() >= Date.parse(h.at),
  );
  if (lately) return false;
  const next = structuredClone(state),
    by = devicePref('reader') || '';
  next.history.push({
    id,
    action: 'cooked',
    at: now.toISOString(),
    ...(by ? { by } : {}),
  });
  if (!commit(next)) return false;
  const times = timesCooked(id);
  toast(
    copyTitle(copy) +
      ' cooked' +
      (times > 1 ? '. That is ' + times + ' times now.' : ' for the first time.'),
  );
  return true;
}
/** "3 times, last on 12 Dec": what a recipe's page says of how often it is made. */
function madeWords(copy) {
  const times = timesCooked(copy.id),
    last = lastMade(copy);
  if (!times && !last) return '';
  return (
    (times ? (times === 1 ? 'Once' : times + ' times') : 'Marked as made') +
    (last
      ? ', last on ' +
        mealDayShort(last) +
        (last.slice(0, 4) === localDay().slice(0, 4) ? '' : ' ' + last.slice(0, 4))
      : '')
  );
}
/**
 * The home page's lines about the kitchen: dinner tonight with a button to start cooking,
 * the days after it that have something on them, and what is still to buy. '' when
 * nothing is planned and nothing is on the list.
 */
function dinnerBlock(today = localDay()) {
  const week = mealWeek(today).filter((d) => d.meals.length),
    left = groceryLeft(),
    button = (attr, value, label) =>
      '<button type="button" class="row-action" ' +
      attr +
      '="' +
      esc(value) +
      '">' +
      label +
      '</button>',
    rows = [];
  for (const { day, name, meals } of week.slice(0, 4))
    for (const m of meals)
      rows.push(
        '<li class="today-row"><div>' +
          (m.recipe
            ? '<button type="button" class="copy-link" data-copy="' +
              esc(m.recipe) +
              '">' +
              esc(m.title) +
              '</button>'
            : esc(m.title)) +
          '<small>' +
          (day === today ? 'Tonight' : name) +
          '</small></div>' +
          (day === today && m.recipe ? button('data-cook-now', m.recipe, 'Start cooking') : '') +
          '</li>',
      );
  if (left)
    rows.push(
      '<li class="today-row"><div>Shopping list<small>' +
        left +
        ' to get</small></div>' +
        button('data-grocery-open', '1', 'Open') +
        '</li>',
    );
  return rows.length ? '<ul>' + rows.join('') + '</ul>' : '';
}
/** Opens a recipe and starts cooking it: from the home page's dinner tonight. */
function cookNow(id) {
  const copy = state.records.find((r) => r.id === id && !r.deleted),
    schema = copy && catalogSchema(copy.collectionId);
  if (!schema) return;
  detail(id);
  if (!openCook(copy, schema, { photoOf: (key) => photoUrls.get(key) || '' }))
    toast('This recipe has no method to cook from yet.');
}
