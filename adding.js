'use strict';
// Adding a book without filling in a form.
//
// The form opens on the few fields that matter (title, author, series, shelf, ISBN) and
// keeps the rest behind "More details". While it is being filled in, it says what the
// library already knows: that the book is owned already, that it fills a gap in a
// series, and where the rest of its series or its author's other books are shelved, with
// one button to put it there.

// The fields shown first when a copy is added; every other field is under "More details".
const essentialFields = ['Title', 'Author', 'Series', 'Series #', 'Shelf Code', 'ISBN'];
/** The value that occurs most; of several that tie, the first in order. */
function commonest(values) {
  const counts = new Map();
  for (const v of values) if (v) counts.set(v, (counts.get(v) || 0) + 1);
  return (
    [...counts].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0]?.[0] ||
    ''
  );
}
/** The shelf area each shelf code is in, as the copies there say. */
function areaOfCode(records, code) {
  return commonest(
    records.filter((r) => r.data['Shelf Code'] === code).map((r) => r.data['Shelf Area']),
  );
}
/**
 * Where a book being added would sit with its own kind: { code, area, why, series,
 * number } or null. With the rest of its series first, whether the series is written in
 * the form or only named in the title; failing that, with its author's other books.
 */
function suggestShelf(records, book) {
  const books = records.filter((r) => !r.collectionId && !r.deleted && r.data['Shelf Code']);
  const named = String(book.Series || '').trim(),
    found = named ? null : seriesOfTitle(books, String(book.Title || '')),
    series = named || found?.series || '';
  if (series) {
    const code = commonest(
      books.filter((r) => r.data.Series === series).map((r) => r.data['Shelf Code']),
    );
    if (code)
      return {
        code,
        area: areaOfCode(books, code),
        why: 'with the rest of ' + series,
        series: named ? '' : series,
        number: named ? '' : found?.asked || '',
      };
  }
  const author = norm(book.Author || '').trim();
  if (author) {
    const code = commonest(
      books
        .filter((r) => norm(r.data.Author || '').trim() === author)
        .map((r) => r.data['Shelf Code']),
    );
    if (code)
      return {
        code,
        area: areaOfCode(books, code),
        why: 'with ' + String(book.Author).trim() + '’s other books',
        series: '',
        number: '',
      };
  }
  return null;
}
/** What the add form says about the book being added: the verdict in a line, or ''. */
function addingVerdict(records, wishes, book) {
  const title = String(book.Title || ''),
    isbn = String(book.ISBN || '');
  if (!title.trim() && !isbn.trim()) return '';
  const verdict = storeVerdict(records, wishes, isbn, title, String(book.Author || ''));
  if (verdict.kind === 'own' || verdict.kind === 'title')
    return 'You already own this: ' + verdict.detail.split('. ')[0] + '. Saving adds another copy.';
  if (verdict.kind === 'wished') return 'This is on the wish list.';
  if (verdict.kind === 'gap') return verdict.headline;
  return '';
}

// ---- The form -----------------------------------------------------------------------------
/** One field of the form, as the editor writes every field. */
function editField(field, value) {
  const name = esc(field);
  return (
    '<label>' +
    name +
    (['Notes', 'Edition / Cover'].includes(field)
      ? '<textarea name="' + name + '">' + esc(value) + '</textarea>'
      : '<input name="' +
        name +
        '" value="' +
        esc(value) +
        '"' +
        (field === 'Title' ? ' required' : '') +
        (field === 'Shelf Code' ? ' list="shelf-codes" autocapitalize="characters"' : '') +
        '>') +
    '</label>'
  );
}
/** The form's fields: the essentials, then everything else behind "More details". */
function editFieldsMarkup(data, adding) {
  const first = essentialFields.filter((f) => fields.includes(f)),
    rest = fields.filter((f) => !first.includes(f)),
    codes = [
      ...new Set(
        active()
          .map((r) => r.data['Shelf Code'])
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return (
    '<p id="edit-verdict" class="edit-hint" role="status" hidden></p>' +
    first.map((f) => editField(f, data[f])).join('') +
    '<div id="edit-suggest" class="edit-suggest" hidden></div>' +
    '<datalist id="shelf-codes">' +
    codes.map((c) => '<option value="' + esc(c) + '"></option>').join('') +
    '</datalist><details id="edit-more" class="edit-more"' +
    // Editing shows everything at once; adding starts with the essentials.
    (adding ? '' : ' open') +
    '><summary>More details</summary><div class="edit-more-fields">' +
    rest.map((f) => editField(f, data[f])).join('') +
    '</div></details>'
  );
}
/** Redraws what the form says about the book in it. Only a copy being added gets advice. */
function drawAddHints() {
  const form = $('#edit-form'),
    value = (name) => form.elements.namedItem(name)?.value || '';
  const verdictBox = $('#edit-verdict'),
    suggestBox = $('#edit-suggest');
  if (!verdictBox || !suggestBox) return;
  if (editing) {
    verdictBox.hidden = suggestBox.hidden = true;
    return;
  }
  const book = Object.fromEntries(essentialFields.map((f) => [f, value(f)])),
    verdict = addingVerdict(active(), state.wishes, book);
  verdictBox.hidden = !verdict;
  verdictBox.textContent = verdict;
  const where = suggestShelf(active(), book);
  // No need to suggest the shelf that is already written there.
  suggestBox.hidden = !where || book['Shelf Code'].trim() === where.code;
  suggestBox.innerHTML = suggestBox.hidden
    ? ''
    : '<button type="button" class="row-action" data-shelve>Shelve it ' +
      esc(where.why) +
      ': ' +
      esc(where.code) +
      '</button>';
}
$('#edit-fields').oninput = (e) => {
  const form = $('#edit-form');
  // A shelf code the library knows brings its area with it.
  if (e.target.name === 'Shelf Code') {
    const area = areaOfCode(active(), e.target.value.trim());
    if (area && form.elements.namedItem('Shelf Area'))
      form.elements.namedItem('Shelf Area').value = area;
  }
  drawAddHints();
};
$('#edit-fields').onclick = (e) => {
  if (!e.target.closest('[data-shelve]')) return;
  const form = $('#edit-form'),
    set = (name, value) => {
      const input = form.elements.namedItem(name);
      if (input && value) input.value = value;
    },
    book = Object.fromEntries(
      essentialFields.map((f) => [f, form.elements.namedItem(f)?.value || '']),
    ),
    where = suggestShelf(active(), book);
  if (!where) return;
  set('Shelf Code', where.code);
  set('Shelf Area', where.area);
  // A series the title named is written down too, with its number when the title gave one.
  set('Series', where.series);
  if (!book['Series #']) set('Series #', where.number);
  drawAddHints();
};
