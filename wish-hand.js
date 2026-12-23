'use strict';
// Wishes that tick themselves off, and a wish list to hand to someone.
//
// A wish can be for a book or for something from any other collection: a game, a film, a
// puzzle. When the thing wished for is added to the library, its wish is marked found by
// itself. And the list can be handed to whoever is asking what to give: as words to copy
// or send, on paper, or as a picture. It holds the wishes and nothing else from the
// library.

/** A title as two wishes or copies share it: letters and digits only. */
const wishKey = (title) =>
  norm(title)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
/** Whether a copy is the thing a wish asks for. */
function wishAnswered(wish, record) {
  if (wish.found || !record?.data || (wish.collectionId || '') !== (record.collectionId || ''))
    return false;
  const title = wishKey(wish.title);
  if (title && title === wishKey(record.data.Title)) return true;
  if (wish.collectionId)
    return !!wish.barcode && !!record.barcode && String(wish.barcode) === String(record.barcode);
  const isbn = canonicalISBN(wish.isbn);
  return !!isbn && isbn === canonicalISBN(record.data.ISBN);
}
/**
 * Marks as found the wishes that copies new in `next` answer. Changes `next`, and
 * returns the titles of the wishes ticked off.
 */
function tickWishes(before, next) {
  const open = (next.wishes || []).filter((w) => !w.found);
  if (!open.length) return [];
  const had = new Set(before.records.map((r) => r.id)),
    arrived = next.records.filter((r) => !had.has(r.id) && !r.deleted && !r.historicalOnly);
  if (!arrived.length) return [];
  const ticked = [];
  next.wishes = next.wishes.map((w) => {
    if (w.found || !arrived.some((r) => wishAnswered(w, r))) return w;
    ticked.push(w.title);
    return { ...w, found: true };
  });
  return ticked;
}
/**
 * The wishes still looked for, as words to hand to someone. `wanter` narrows them to one
 * person's; `kindOf` gives a collection's name for its id; `withReasons` adds why each
 * is wanted. Empty when there is nothing to list.
 */
function wishListText(wishes, wanter = '', kindOf = () => '', withReasons = false) {
  const key = norm(wanter).trim(),
    open = (wishes || []).filter((w) => !w.found && (!key || norm(w.wanter || '').trim() === key));
  if (!open.length) return '';
  const kinds = new Map();
  for (const w of open) {
    const kind = w.collectionId ? kindOf(w.collectionId) || 'Other things' : 'Books';
    if (!kinds.has(kind)) kinds.set(kind, []);
    kinds.get(kind).push(w);
  }
  const line = (w) =>
    (w.top ? '★ ' : '• ') +
    w.title +
    (w.author ? ', by ' + w.author : '') +
    ([w.edition, w.isbn ? 'ISBN ' + w.isbn : ''].filter(Boolean).length
      ? ' (' + [w.edition, w.isbn ? 'ISBN ' + w.isbn : ''].filter(Boolean).join(', ') + ')'
      : '') +
    (!key && w.wanter ? ' · for ' + w.wanter : '') +
    (withReasons && w.reason ? '\n   ' + w.reason : '');
  const order = (a, b) =>
    !!b.top - !!a.top || a.title.localeCompare(b.title, undefined, { numeric: true });
  const names = [...kinds.keys()].sort(
    (a, b) => (b === 'Books') - (a === 'Books') || a.localeCompare(b),
  );
  return (
    (wanter ? wanter + '’s wish list' : 'Our family’s wish list') +
    '\n\n' +
    names
      .map(
        (kind) =>
          (names.length > 1 || kind !== 'Books' ? kind + '\n' : '') +
          kinds.get(kind).sort(order).map(line).join('\n'),
      )
      .join('\n\n') +
    (open.some((w) => w.top) ? '\n\n★ wanted most' : '')
  );
}

// ---- Handing the list over ------------------------------------------------------------------
const wishKindName = (id) => catalogSchema(id)?.name || '';
const handText = () =>
  wishListText(state.wishes, $('#wish-hand-who').value, wishKindName, $('#wish-hand-why').checked);
function drawWishHand() {
  const text = handText();
  $('#wish-hand-text').value = text;
  $('#wish-hand-said').textContent = text ? '' : 'Nothing is being looked for just now.';
  for (const id of ['wish-hand-copy', 'wish-hand-print', 'wish-gift']) $('#' + id).disabled = !text;
  $('#wish-hand-share').hidden = !navigator.share;
  $('#wish-hand-share').disabled = !text;
}
function openWishHand() {
  const people = wishers(state.wishes);
  $('#wish-hand-who').innerHTML =
    '<option value="">Everyone’s wishes</option>' +
    people
      .map(([name]) => '<option value="' + esc(name) + '">' + esc(name) + '’s wishes</option>')
      .join('');
  $('#wish-hand-who').value = people.some(([name]) => name === wishFor) ? wishFor : '';
  $('#wish-hand-why').checked = false;
  drawWishHand();
  $('#wish-hand').showModal();
}
$('#wish-hand-open').onclick = openWishHand;
$('#wish-hand-who').onchange = drawWishHand;
$('#wish-hand-why').onchange = drawWishHand;
$('#wish-hand-copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('#wish-hand-text').value);
    $('#wish-hand-said').textContent = 'Copied. Paste it into a message.';
  } catch {
    $('#wish-hand-text').select();
    $('#wish-hand-said').textContent = 'Select the words and copy them.';
  }
};
$('#wish-hand-share').onclick = () =>
  navigator.share({ text: $('#wish-hand-text').value }).catch(() => {});
/** The list on paper: only the sheet is printed (see printList in lists.js). */
$('#wish-hand-print').onclick = () => {
  const [title, ...rest] = $('#wish-hand-text').value.split('\n\n');
  $('#print-sheet').innerHTML =
    '<h1>' +
    esc(title) +
    '</h1>' +
    rest
      .map((block) => {
        if (block === '★ wanted most') return '<p>' + esc(block) + '</p>';
        const lines = block.split('\n'),
          heading = /^[★•]/.test(lines[0]) ? '' : lines.shift();
        return (
          (heading ? '<h2>' + esc(heading) + '</h2>' : '') +
          (lines.length
            ? '<ul class="print-wishes">' +
              lines
                .map((l) =>
                  /^ {3}/.test(l)
                    ? '<li class="print-why">' + esc(l.trim()) + '</li>'
                    : '<li>' + esc(l) + '</li>',
                )
                .join('') +
              '</ul>'
            : '')
        );
      })
      .join('');
  $('#wish-hand').close();
  document.body.classList.add('printing-sheet');
  window.print();
};
$('#wish-gift').onclick = () => wishPicture($('#wish-hand-who').value);
