'use strict';
// Recipes: a collection whose things are written here, not kept on a shelf. A recipe's page
// reads as a recipe does: what goes in it, with each ingredient to tick off while cooking,
// then how it is made, a step at a time, with the family's own photos among the steps.
//
// A photo is part of the method's text: a line of its own, `[photo:<key>] caption`, where
// it stands. So it stays with its step when the steps are edited, moves with the text when
// the library syncs, and a recipe with no photos has nothing in it about photos at all.
// The page adds, moves and removes them; the form shows such a line as `[Photo 1]`.

const photoLine = /^\[photo:(item-photo\/[0-9a-f-]{36})\][ \t]*(.*)$/;
/** Every photo a text names among its lines, in order. */
function photoKeysIn(text) {
  return String(text ?? '')
    .split('\n')
    .map((line) => photoLine.exec(line.trim())?.[1])
    .filter(Boolean);
}
/**
 * A text as its form shows it: each photo's line as `[Photo N] caption`, and the photos
 * those numbers stand for: { text, keys }.
 */
function photoLinesShown(text) {
  const keys = [];
  return {
    text: String(text ?? '')
      .split('\n')
      .map((line) => {
        const found = photoLine.exec(line.trim());
        if (!found) return line;
        keys.push(found[1]);
        return '[Photo ' + keys.length + ']' + (found[2] ? ' ' + found[2] : '');
      })
      .join('\n'),
    keys,
  };
}
/**
 * What the form's text is kept as: its line ends made the same, and each `[Photo N]` put
 * back as the photo it stood for. A number that stands for none is left out, and a photo
 * named twice is kept once.
 */
function photoLinesKept(typed, keys = []) {
  const used = new Set();
  return String(typed ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      const found = /^\s*\[photo (\d+)\][ \t]*(.*)$/i.exec(line);
      if (!found) return line.replace(/\s+$/, '');
      const key = keys[Number(found[1]) - 1];
      if (!key || used.has(key)) return null;
      used.add(key);
      return '[photo:' + key + ']' + (found[2].trim() ? ' ' + found[2].trim() : '');
    })
    .filter((line) => line !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
/**
 * A recipe's text in parts, a line each: [{ kind, text }] with kind `item` (an ingredient
 * or a step, any number or dash it began with taken off), `head` (a line that ends with a
 * colon and has an ingredient or a step under it) or `photo` (with its `key`, and the
 * caption as `text`). Empty lines are left out.
 *
 * A heading stands over something. A line that ends with a colon and has nothing under it
 * before the next heading or the end, as when every line was typed with one, is an
 * ingredient or a step itself: an `item` with `colon` set, so that it is written back as
 * it was typed.
 */
function recipeParts(text) {
  const numbering = /^(?:\d{1,2}[.)]|step \d{1,2}[.:)]?|[-*•])\s+/i;
  const parts = String(text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const photo = photoLine.exec(line);
      if (photo) return { kind: 'photo', key: photo[1], text: photo[2].trim() };
      if (/[:：]$/.test(line) && line.length > 1)
        return { kind: 'head', text: line.replace(/[:：]$/, '').trim() };
      return { kind: 'item', text: line.replace(numbering, '') };
    });
  return parts.map((part, at) => {
    if (part.kind !== 'head') return part;
    for (let next = at + 1; next < parts.length && parts[next].kind !== 'head'; next++)
      if (parts[next].kind === 'item') return part;
    return { kind: 'item', text: part.text.replace(numbering, ''), colon: true };
  });
}
/** Parts written back as a text. */
const recipeText = (parts) =>
  parts
    .map((part) =>
      part.kind === 'photo'
        ? '[photo:' + part.key + ']' + (part.text ? ' ' + part.text : '')
        : part.kind === 'head' || part.colon
          ? part.text + ':'
          : part.text,
    )
    .join('\n');
/**
 * A method with photos put in before its part number `at` (the end, when there is none):
 * the text to keep.
 */
function methodWithPhotos(text, at, keys) {
  const parts = recipeParts(text),
    place = Math.max(0, Math.min(Number.isInteger(at) ? at : parts.length, parts.length));
  parts.splice(place, 0, ...keys.map((key) => ({ kind: 'photo', key, text: '' })));
  return recipeText(parts);
}
/**
 * A method after something is done to the photo that is its part number `at`: `up` and
 * `down` move it past the part beside it, `remove` takes it out, and `caption` gives it
 * the words in `value`. Returns the text unchanged when that part is not a photo.
 */
function methodPhotoChanged(text, at, how, value = '') {
  const parts = recipeParts(text),
    part = parts[at];
  if (part?.kind !== 'photo') return String(text ?? '');
  if (how === 'remove') parts.splice(at, 1);
  else if (how === 'caption') part.text = String(value).replace(/\s+/g, ' ').trim().slice(0, 200);
  else {
    const to = at + (how === 'up' ? -1 : 1);
    if (to < 0 || to >= parts.length) return recipeText(parts);
    [parts[at], parts[to]] = [parts[to], parts[at]];
  }
  return recipeText(parts);
}

// ---- The page ----------------------------------------------------------------------------
// The recipe whose photos are being arranged, the ingredients ticked off on the one that
// is open, and how many times over it is being made (cooking.js). None is saved: a tick, and
// a recipe doubled, are for this time at the stove.
let recipeArranging = '',
  recipeTicked = { id: '', done: new Set() },
  recipeMaking = { id: '', by: 1 };
/**
 * A recipe's page. `photoOf` gives a photo's address on this device, or nothing when the
 * photo has not arrived; `arranging` adds the places a photo can go and what can be done
 * to each; `ticked` is the ingredients ticked off, by their number; `by` is how many times
 * over it is being made, which changes the amounts shown and nothing that is kept.
 */
function recipeHtml(
  copy,
  schema,
  // `title` and `marks` are for a recipe of another library (libraries.js): its name as
  // that library gives it, and none of the buttons that mark a copy of this one.
  {
    photoOf = () => '',
    arranging = false,
    ticked = new Set(),
    title = '',
    marks = true,
    by = 1,
    // On a recipe of this library: the buttons for the shopping list and the week, and how
    // often it has been made (kitchen.js).
    kitchen = false,
    made = '',
  } = {},
) {
  const d = copy.data,
    shown = (id) => schema.fields.some((f) => f.id === id && !f.hidden),
    said = (id) => (shown(id) ? String(d[id] ?? '').trim() : ''),
    hero = schema.cover && shown(schema.cover) ? photoOf(d[schema.cover]) : '',
    ingredients = recipeParts(said('ingredients')).filter((part) => part.kind !== 'photo'),
    method = recipeParts(said('method')),
    // Amounts can be made for more or fewer when an ingredient names one.
    scalable =
      !arranging &&
      typeof scaleLine === 'function' &&
      ingredients.some((part) => part.kind === 'item' && scaleLine(part.text, 2) !== part.text),
    making = scalable ? by : 1,
    facts = [
      ['Serves', making === 1 ? said('serves') : scaleServes(said('serves'), making)],
      ['Time', said('time')],
      ['From', said('source')],
      // After its label it reads as one phrase: "Made once, last on 1 Jan".
      ['Made', made && made[0].toLowerCase() + made.slice(1)],
    ].filter(([, value]) => value),
    // Fields the family added to the collection themselves, and any the page has no place for.
    known = new Set([
      schema.title,
      schema.cover,
      'course',
      'serves',
      'time',
      'source',
      'ingredients',
      'method',
      'notes',
      'favourite',
    ]),
    others = schema.fields
      .filter((f) => !f.hidden && !known.has(f.id) && f.type !== 'photo')
      .map((f) => [f.label, fieldDisplay(f, d[f.id])])
      .filter(([, value]) => value);
  let item = 0;
  const slot = (at) =>
    arranging
      ? '<li class="step-slot"><button type="button" class="chip" data-slot="' +
        at +
        '">+ Photo here</button></li>'
      : '';
  const steps = method
    .map((part, at) => {
      if (part.kind === 'head')
        return slot(at) + '<li class="step-head">' + esc(part.text) + '</li>';
      if (part.kind === 'item') return slot(at) + '<li class="step">' + esc(part.text) + '</li>';
      const src = photoOf(part.key);
      // A photo that has not reached this device takes no room until it does.
      if (!src && !arranging) return '';
      return (
        slot(at) +
        '<li class="step-photo"><figure class="recipe-photo">' +
        (src
          ? '<img src="' +
            src +
            '" alt="' +
            esc(part.text || 'A photo of this step') +
            '" loading="lazy">'
          : '<p class="small">This photo has not reached this device yet.</p>') +
        (part.text && !arranging ? '<figcaption>' + esc(part.text) + '</figcaption>' : '') +
        (arranging
          ? '<div class="photo-tools"><input type="text" maxlength="200" placeholder="A caption, if you like" aria-label="Caption" value="' +
            esc(part.text) +
            '" data-caption="' +
            at +
            '"><button type="button" class="chip" data-photo-up="' +
            at +
            '"' +
            (at === 0 ? ' disabled' : '') +
            '>Up</button><button type="button" class="chip" data-photo-down="' +
            at +
            '"' +
            (at === method.length - 1 ? ' disabled' : '') +
            '>Down</button><button type="button" class="chip" data-photo-remove="' +
            at +
            '">Remove</button></div>'
          : '') +
        '</figure></li>'
      );
    })
    .join('');
  return (
    '<article class="recipe' +
    (arranging ? ' is-arranging' : '') +
    '" data-recipe="' +
    esc(copy.id) +
    '">' +
    (hero
      ? '<figure class="recipe-hero copy-hero-cover"><span class="tile"><img class="copy-thumbnail" src="' +
        hero +
        '" alt=""></span></figure>'
      : arranging
        ? '<p class="recipe-hero-slot"><button type="button" class="chip" data-slot="cover">+ Photo of the dish</button></p>'
        : '') +
    '<div class="recipe-head"><p class="eyebrow">' +
    esc([schema.name, said('course')].filter(Boolean).join(' · ')) +
    '</p><h2>' +
    esc(title || copyTitle(copy)) +
    '</h2>' +
    (facts.length
      ? '<ul class="recipe-facts">' +
        facts.map(([k, v]) => '<li><span>' + k + '</span> ' + esc(v) + '</li>').join('') +
        '</ul>'
      : '') +
    (scalable || ((method.some((part) => part.kind === 'item') || kitchen) && !arranging)
      ? '<div class="recipe-tools">' +
        (scalable ? scaleChips(making) : '') +
        (method.some((part) => part.kind === 'item') && !arranging && typeof openCook === 'function'
          ? '<button type="button" class="chip bookcase-done" data-cook>Start cooking</button>'
          : '') +
        (kitchen && !arranging
          ? (ingredients.some((part) => part.kind === 'item')
              ? '<button type="button" class="chip" data-grocery>Add to shopping list</button>'
              : '') + '<button type="button" class="chip" data-plan>Plan it</button>'
          : '') +
        '</div>'
      : '') +
    (!marks || copy.deleted || typeof detailMarks !== 'function' ? '' : detailMarks(copy)) +
    '</div>' +
    (ingredients.length || method.length
      ? '<div class="recipe-body' +
        (ingredients.length && method.length ? ' has-both' : '') +
        '">' +
        (ingredients.length
          ? '<section class="recipe-ingredients"><h3>Ingredients</h3>' +
            (making === 1
              ? ''
              : '<p class="small recipe-made">Amounts for ' +
                scaleName(making) +
                ' the recipe. The method reads as it was written.</p>') +
            '<ul>' +
            ingredients
              .map((part) =>
                part.kind === 'head'
                  ? '<li class="step-head">' + esc(part.text) + '</li>'
                  : '<li><button type="button" class="ingredient" data-tick="' +
                    item +
                    '" aria-pressed="' +
                    ticked.has(item++) +
                    '">' +
                    esc(making === 1 ? part.text : scaleLine(part.text, making)) +
                    '</button></li>',
              )
              .join('') +
            '</ul></section>'
          : '') +
        (method.length || arranging
          ? '<section class="recipe-method"><h3>Method</h3><ol class="recipe-steps">' +
            steps +
            slot(method.length) +
            '</ol></section>'
          : '') +
        '</div>'
      : '<p class="recipe-empty">Nothing is written for this one yet. <strong>Edit recipe</strong> has room for what goes in it and how it is made.</p>') +
    (said('notes')
      ? '<section class="copy-part"><h3>Notes</h3><p class="long-text">' +
        esc(said('notes')) +
        '</p></section>'
      : '') +
    (others.length
      ? '<section class="copy-part"><h3>About</h3><dl class="copy-facts">' +
        others.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') +
        '</dl></section>'
      : '') +
    '</article>'
  );
}
/** Draws a recipe's page into the dialog (copy-page.js draws what every page ends with). */
function drawRecipePage(copy, schema) {
  if (recipeArranging !== copy.id) recipeArranging = '';
  if (recipeTicked.id !== copy.id) recipeTicked = { id: copy.id, done: new Set() };
  if (recipeMaking.id !== copy.id) recipeMaking = { id: copy.id, by: 1 };
  const arranging = recipeArranging === copy.id,
    readers = readerLines(copy);
  $('#detail-body').innerHTML =
    recipeHtml(copy, schema, {
      photoOf: (key) => photoUrls.get(key) || '',
      arranging,
      ticked: recipeTicked.done,
      by: recipeMaking.by,
      kitchen: typeof addRecipeToGrocery === 'function' && !copy.deleted,
      made: typeof madeWords === 'function' ? madeWords(copy) : '',
    }) +
    '<section class="copy-part"><h3>' +
    esc(doneWords(copy).done) +
    '</h3>' +
    (readers
      ? '<ul class="reader-lines">' + readers + '</ul>'
      : '<p>Nobody has said anything about this one yet.</p>') +
    reviewsHolder(copy) +
    '</section>' +
    historyFold(copy) +
    '<div class="copy-actions">' +
    (copy.deleted
      ? '<p class="small">This is in the Archive.</p><button id="restore-copy">Bring it back</button>'
      : '<button id="recipe-photos" class="' +
        (arranging ? 'bookcase-done' : '') +
        '">' +
        (arranging ? 'Done with photos' : collectionGlyph('photo') + ' Add or arrange photos') +
        '</button><button id="edit-item">' +
        collectionGlyph('edit') +
        ' Edit recipe</button><button id="remove-item">Archive this recipe</button>') +
    '<input type="file" id="recipe-file" accept="image/*" multiple hidden><span id="recipe-said" class="small" role="status"></span></div>';
  if (copy.deleted) {
    $('#restore-copy').onclick = () => {
      if (restoreCopy(copy.id)) detail(copy.id);
    };
    return;
  }
  const redraw = () => drawCopyPage(state.records.find((r) => r.id === copy.id));
  $('#edit-item').onclick = () => {
    $('#detail').close();
    openItemEditor(schema, copy);
  };
  $('#remove-item').onclick = () => {
    if (archiveItem(copy.id)) $('#detail').close();
  };
  $('#recipe-photos').onclick = () => {
    if (!arranging && typeof parentOnly === 'function' && parentOnly('Changing a photo')) return;
    recipeArranging = arranging ? '' : copy.id;
    const top = $('#detail').scrollTop;
    redraw();
    $('#detail').scrollTop = top;
  };
  const page = $('#detail-body').querySelector('.recipe');
  if (!page) return;
  // Where the photos being chosen will go: a part of the method, or the dish's own photo.
  let goingTo = null;
  page.addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    const d = button.dataset;
    if (d.tick !== undefined) {
      const n = Number(d.tick),
        on = !recipeTicked.done.has(n);
      if (on) recipeTicked.done.add(n);
      else recipeTicked.done.delete(n);
      button.setAttribute('aria-pressed', on);
    } else if (d.scale) {
      recipeMaking = { id: copy.id, by: Number(d.scale) || 1 };
      const top = $('#detail').scrollTop;
      redraw();
      $('#detail').scrollTop = top;
    } else if (d.cook !== undefined)
      openCook(copy, schema, { photoOf: (key) => photoUrls.get(key) || '', by: recipeMaking.by });
    else if (d.grocery !== undefined) {
      if (addRecipeToGrocery(copy, recipeMaking.by)) render();
    } else if (d.plan !== undefined) openMealPick({ recipe: copy.id });
    else if (d.slot !== undefined) {
      goingTo = d.slot === 'cover' ? 'cover' : Number(d.slot);
      $('#recipe-file').value = '';
      $('#recipe-file').click();
    } else if (d.photoUp !== undefined) changeRecipePhoto(copy.id, Number(d.photoUp), 'up');
    else if (d.photoDown !== undefined) changeRecipePhoto(copy.id, Number(d.photoDown), 'down');
    else if (d.photoRemove !== undefined) {
      if (confirm('Remove this photo from the recipe?'))
        changeRecipePhoto(copy.id, Number(d.photoRemove), 'remove');
    }
  });
  page.addEventListener('change', (e) => {
    const at = e.target.dataset?.caption;
    if (at !== undefined) changeRecipePhoto(copy.id, Number(at), 'caption', e.target.value);
  });
  $('#recipe-file').onchange = async () => {
    const files = [...$('#recipe-file').files];
    if (!files.length || goingTo === null) return;
    $('#recipe-said').textContent = files.length === 1 ? 'Saving the photo…' : 'Saving the photos…';
    try {
      await addRecipePhotos(copy.id, goingTo, files);
    } catch (error) {
      $('#recipe-said').textContent = 'The photo could not be saved. ' + error.message;
    }
  };
}
/**
 * Saves a change to a recipe's fields, says `message` when there is one, and draws its
 * page again where it stood. A photo put in or taken out offers no undo: the picture
 * itself is saved, or gone, apart from the words.
 */
function saveRecipeFields(id, fields, message = '') {
  const next = structuredClone(state),
    copy = next.records.find((r) => r.id === id);
  if (!copy) return false;
  if (Object.entries(fields).every(([k, v]) => copy.data[k] === v)) return false;
  Object.assign(copy.data, fields);
  next.history.push({ id, action: 'edit item', at: new Date().toISOString() });
  if (!commit(next)) return false;
  if (message && typeof toast === 'function') toast(message);
  if ($('#detail').open && $('#detail-body').querySelector?.('[data-recipe="' + id + '"]')) {
    const top = $('#detail').scrollTop;
    drawCopyPage(copy);
    $('#detail').scrollTop = top;
  }
  return true;
}
/**
 * Puts photos into a recipe: before part number `at` of its method, or as the photo of the
 * dish when `at` is 'cover'. Each is made small and saved as every photo is (collections.js).
 */
async function addRecipePhotos(id, at, files) {
  const record = state.records.find((r) => r.id === id),
    schema = record && catalogSchema(record.collectionId);
  if (!record || !schema) return false;
  const keys = [];
  for (const file of at === 'cover' ? files.slice(0, 1) : files)
    keys.push(await saveItemPhoto(file));
  if (!keys.length) return false;
  const title = copyTitle(record);
  if (at === 'cover') {
    const old = record.data[schema.cover];
    if (!saveRecipeFields(id, { [schema.cover]: keys[0] }, 'Photo added to ' + title + '.'))
      return false;
    await dropReplaced([old]);
  } else if (
    !saveRecipeFields(
      id,
      { method: methodWithPhotos(record.data.method, at, keys) },
      (keys.length === 1 ? 'Photo' : keys.length + ' photos') + ' added to ' + title + '.',
    )
  )
    return false;
  render();
  return true;
}
/** Moves, captions or removes one photo of a recipe's method. */
function changeRecipePhoto(id, at, how, value = '') {
  const record = state.records.find((r) => r.id === id);
  if (!record) return false;
  const before = String(record.data.method ?? ''),
    after = methodPhotoChanged(before, at, how, value);
  if (after === before) return false;
  const key = recipeParts(before)[at]?.key;
  if (!saveRecipeFields(id, { method: after }, how === 'remove' ? 'Photo removed.' : ''))
    return false;
  // A photo taken out goes from this device too, and from the repository at the next sync.
  if (how === 'remove' && key) dropReplaced([key]);
  return true;
}
