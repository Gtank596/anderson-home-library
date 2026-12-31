'use strict';
// Shopping with the library in your hand.
//
// The verdict: in Bookstore mode, one card that answers "should I buy this?" for the
// book that was scanned or typed. You own it; you own the title in another edition; it
// is on the wish list; it fills a gap in a series you own; or it would be new.
//
// The wish list: a page of its own, with the wishes as cards grouped by what matters
// most, who wants each one, a button that turns a wish into a copy, and a gift list to
// save as a picture.

// ---- The verdict -----------------------------------------------------------------------
/** The wishes still looked for that a title or an ISBN answers. */
function matchingWishes(wishes, isbn, title) {
  const key = canonicalISBN(isbn);
  return (wishes || []).filter(
    (w) =>
      !w.found &&
      !w.collectionId &&
      ((key && canonicalISBN(w.isbn) === key) ||
        (bookstoreWords(title).length && (wordMatch(w.title, title) || wordMatch(title, w.title)))),
  );
}
/**
 * The series a title belongs to, when the library owns some of it: { series, owned,
 * asked }. `owned` are the numbers of the volumes owned, and `asked` the number the
 * title itself gives ("Vol. 3", "Book 3", "#3"), or '' when it gives none.
 */
function seriesOfTitle(records, title) {
  const names = [...new Set(records.map((r) => r.data.Series).filter(Boolean))]
    .filter((name) => bookstoreWords(name).length && wordMatch(name, title))
    .sort((a, b) => b.length - a.length);
  if (!names.length) return null;
  const series = names[0],
    guide = seriesGuide(records, series),
    number = /(?:\bvol(?:ume)?\.?|\bbook|\bpart|#)\s*(\d+)/i.exec(title);
  return {
    series,
    owned: guide.rows.filter(([, copies]) => copies.length).map(([n]) => n),
    asked: number ? String(Number(number[1])) : '',
  };
}
/**
 * What the library says about a book in your hand: { kind, headline, detail, copies,
 * wishes, series }. `kind` is 'ask' (nothing to go on yet), 'own' (this very edition),
 * 'title' (the title, perhaps another edition), 'wished', 'gap' (a volume missing from
 * a series you own), 'series' (in a series you own, volume unknown) or 'new'.
 */
function storeVerdict(records, wishes, isbn, title, author) {
  const found = searchBookstore(records, isbn, title, author),
    key = canonicalISBN(isbn),
    named = bookstoreWords(title).length > 0,
    plural = (n, one, many) => n + ' ' + (n === 1 ? one : many),
    places = (copies) =>
      [
        ...new Set(
          copies.map((r) => (r.loan ? 'out on loan' : r.data['Shelf Code'] || 'shelf unknown')),
        ),
      ]
        .slice(0, 4)
        .join(', ');
  const base = { copies: found.copies, wishes: [], series: null };
  if ((isbn.trim() && !key) || (!key && !named))
    return { ...base, kind: 'ask', headline: found.label, detail: '' };
  if (key && found.copies.some((r) => canonicalISBN(r.data.ISBN) === key))
    return {
      ...base,
      kind: 'own',
      headline: 'You own this edition.',
      detail: plural(found.copies.length, 'copy', 'copies') + ' · ' + places(found.copies),
    };
  if (found.copies.length)
    return {
      ...base,
      kind: 'title',
      headline: 'You own this title.',
      detail:
        plural(found.copies.length, 'copy', 'copies') +
        ' · ' +
        places(found.copies) +
        '. Compare the binding and edition before buying another.',
    };
  if (!named)
    return {
      ...base,
      kind: 'ask',
      headline: 'This ISBN is not in the library.',
      detail: 'Enter the title to check for other editions, the wish list and series.',
    };
  const wished = matchingWishes(wishes, isbn, title);
  if (wished.length)
    return {
      ...base,
      wishes: wished,
      kind: 'wished',
      headline: 'It is on the wish list.',
      detail: (
        (wished[0].wanter ? 'For ' + wished[0].wanter + '. ' : '') +
        (wished[0].edition ? 'Wanted edition: ' + wished[0].edition + '. ' : '') +
        (wished[0].reason || '')
      ).trim(),
    };
  const series = seriesOfTitle(records, title);
  if (series) {
    const have =
      'You have ' +
      (series.owned.length === 1 ? 'volume ' : 'volumes ') +
      listWords(series.owned) +
      ' of ' +
      series.series;
    if (series.asked && !series.owned.includes(series.asked))
      return {
        ...base,
        series,
        kind: 'gap',
        headline: 'It fills a gap: volume ' + series.asked + ' of ' + series.series + '.',
        detail: have + '.',
      };
    if (!series.asked)
      return {
        ...base,
        series,
        kind: 'series',
        headline: 'It is from a series you own.',
        detail: have + '. Check which volume this is.',
      };
  }
  return {
    ...base,
    kind: 'new',
    headline: 'You do not own this.',
    detail: 'Nothing in the library, on the wish list or in a series you own matches it.',
  };
}
const verdictNames = {
  own: 'On your shelves',
  title: 'On your shelves',
  wished: 'Wanted',
  gap: 'A good find',
  series: 'Part of a series',
  new: 'New to you',
  ask: 'Bookstore',
};
/** Draws the verdict for what the Bookstore form holds. Called whenever its results are. */
function drawVerdict() {
  const isbn = $('#store-isbn').value,
    title = $('#store-title').value,
    author = $('#store-author').value,
    box = $('#store-verdict');
  if (!isbn.trim() && !title.trim()) {
    box.hidden = true;
    return null;
  }
  const verdict = storeVerdict(active(), state.wishes, isbn, title, author),
    elsewhere = typeof elsewhereLine === 'function' ? elsewhereLine(isbn, title, author) : '';
  const button = (attribute, label) =>
    '<button type="button" class="row-action" ' + attribute + '>' + label + '</button>';
  // A book of ours in the hand can be lent, or taken back, from here (lending.js).
  const ours = ['own', 'title'].includes(verdict.kind) ? verdict.copies : [],
    key = canonicalISBN(isbn),
    exact = (list) => list.find((r) => key && canonicalISBN(r.data.ISBN) === key) || list[0],
    onShelf = exact(ours.filter((r) => !r.loan)),
    lent = exact(ours.filter((r) => r.loan));
  box.hidden = false;
  box.className = 'verdict verdict--' + verdict.kind;
  box.innerHTML =
    '<p class="verdict-kind">' +
    verdictNames[verdict.kind] +
    '</p><h2>' +
    esc(verdict.headline) +
    '</h2>' +
    (verdict.detail ? '<p>' + esc(verdict.detail) + '</p>' : '') +
    // A library in another house that has it (libraries.js).
    (elsewhere ? '<p class="verdict-elsewhere">' + esc(elsewhere) + '</p>' : '') +
    '<div class="verdict-actions">' +
    (verdict.kind === 'wished'
      ? button('data-found="' + esc(verdict.wishes[0].id) + '"', 'Found it')
      : '') +
    (['gap', 'series', 'new'].includes(verdict.kind)
      ? button('data-wish', 'Add to the wish list') + button('data-add', 'Add to the library')
      : '') +
    (onShelf ? button('data-lend="' + esc(onShelf.id) + '"', 'Lend it') : '') +
    (lent
      ? button('data-return="' + esc(lent.id) + '"', 'Back from ' + esc(lent.loan.borrower))
      : '') +
    '</div>';
  return verdict;
}
$('#store-verdict').onclick = (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  if (button.dataset.found) foundWish(button.dataset.found);
  else if (button.dataset.lend) openQuickLend([button.dataset.lend]);
  else if (button.dataset.return) {
    if (saveLoans([button.dataset.return], null)) render();
  } else if (button.hasAttribute('data-wish')) editWish();
  else if (button.hasAttribute('data-add'))
    edit(null, {
      Title: $('#store-title').value.trim(),
      Author: $('#store-author').value.trim(),
      ISBN: canonicalISBN($('#store-isbn').value),
      Format: (typeof filledEdition !== 'undefined' && filledEdition?.binding) || '',
    });
};

// ---- The wish list ----------------------------------------------------------------------
/** Whether a wish is for a volume that completes a series. */
const seriesWish = (w) => w.reason === 'Completes the series' || /, Vol\. \d+$/.test(w.title);
/**
 * The wishes to show, in groups: [{ title, wishes }]. The ones marked as most wanted
 * first, then the ones that complete a series, then the rest; found ones last, when
 * they are asked for. `wanter` narrows the list to one person's wishes.
 */
function wishGroups(wishes, wanter = '', withFound = false) {
  const key = norm(wanter).trim(),
    mine = (wishes || []).filter((w) => !key || norm(w.wanter || '').trim() === key),
    byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }),
    open = mine.filter((w) => !w.found);
  return [
    { title: 'Top of the list', wishes: open.filter((w) => w.top) },
    { title: 'To complete a series', wishes: open.filter((w) => !w.top && seriesWish(w)) },
    { title: 'Everything else', wishes: open.filter((w) => !w.top && !seriesWish(w)) },
    { title: 'Found', wishes: withFound ? mine.filter((w) => w.found) : [] },
  ]
    .map((group) => ({ ...group, wishes: group.wishes.sort(byTitle) }))
    .filter((group) => group.wishes.length);
}
/** Who has wishes still looked for, with how many each: [[name, count], ...]. */
function wishers(wishes) {
  const counts = new Map();
  for (const w of wishes || [])
    if (!w.found && w.wanter) counts.set(w.wanter, (counts.get(w.wanter) || 0) + 1);
  return [...counts].sort((a, b) => a[0].localeCompare(b[0]));
}
/** Changes one wish. Returns whether it was saved. */
function changeWish(id, changes, undoLabel, message) {
  const next = structuredClone(state),
    wish = (next.wishes || []).find((w) => w.id === id);
  if (!wish) return false;
  Object.assign(wish, changes);
  if (!wish.top) delete wish.top;
  return commit(next, undoLabel, message);
}
/** A wish that has been found: marked so, and offered as a new copy with its details filled in. */
function foundWish(id) {
  const wish = (state.wishes || []).find((w) => w.id === id);
  if (
    !wish ||
    !changeWish(id, { found: true }, 'finding of ' + wish.title, 'Found: ' + wish.title + '.')
  )
    return;
  render();
  const schema = wish.collectionId ? catalogSchema(wish.collectionId) : null;
  if (schema) openItemEditor(schema, null, { Title: wish.title });
  else if (!wish.collectionId)
    edit(null, {
      Title: wish.title,
      Author: wish.author,
      ISBN: wish.isbn || '',
      'Edition / Cover': wish.edition,
    });
}
// Whose wishes the page shows ('' for everyone's), and whether the found ones are listed.
let wishFor = '';
function drawWishPage() {
  const all = state.wishes || [],
    people = wishers(all),
    open = all.filter((w) => !w.found);
  if (wishFor && !people.some(([name]) => norm(name) === norm(wishFor))) wishFor = '';
  const chip = (name, label, count) =>
    '<button type="button" class="chip shelf-chip" data-for="' +
    esc(name) +
    '" aria-pressed="' +
    (norm(name) === norm(wishFor)) +
    '">' +
    esc(label) +
    ' <span class="chip-count">' +
    count +
    '</span></button>';
  $('#wish-chips').innerHTML =
    chip('', 'Everyone', open.length) + people.map(([name, n]) => chip(name, name, n)).join('');
  const groups = wishGroups(all, wishFor, $('#wish-found').checked);
  const shown = groups.reduce((n, g) => n + g.wishes.filter((w) => !w.found).length, 0);
  $('#wish-count').textContent = shown
    ? shown + (shown === 1 ? ' wish' : ' wishes') + (wishFor ? ' for ' + wishFor : '')
    : '';
  $('#wish-hand-open').hidden = !open.length;
  // Which linked libraries have what is wished for (libraries.js), once they are at hand.
  const linked =
    typeof librariesAtHand === 'function' &&
    librariesAtHand(() => view === 'wishes' && drawWishPage())
      ? librariesNow()
      : [];
  const card = (w) => {
    const set = w.collectionId ? catalogSchema(w.collectionId) : null,
      there = w.found || !linked.length ? [] : wishElsewhere(w, linked);
    return (
      '<article class="card wish-card' +
      (w.found ? ' wish-found' : '') +
      '"><span class="card-cover">' +
      coverTile({ id: w.id, data: { Title: w.title } }, w.title, set?.icon || '') +
      '</span><div class="card-text"><span class="location">' +
      esc(
        [w.wanter ? 'For ' + w.wanter : '', set?.name || '', w.found ? 'Found' : '']
          .filter(Boolean)
          .join(' · ') || 'A wish',
      ) +
      '</span><h3>' +
      esc(w.title) +
      '</h3><p>' +
      esc(
        [w.author, set ? w.edition : w.edition || 'Any edition', w.isbn]
          .filter(Boolean)
          .join(' · '),
      ) +
      '</p>' +
      (w.reason ? '<p class="card-loan">' + esc(w.reason) + '</p>' : '') +
      there
        .map(
          (l) =>
            '<p class="wish-elsewhere">' +
            esc(l.name + ' has this' + (l.out ? ' (out on loan there)' : '') + '.') +
            ' <button type="button" class="link-like" data-borrow="' +
            esc(w.id) +
            '" data-from="' +
            esc(l.id) +
            '">Ask to borrow</button></p>',
        )
        .join('') +
      '<div class="card-actions">' +
      (w.found
        ? '<button type="button" class="row-action" data-again="' +
          esc(w.id) +
          '">Look for again</button>'
        : '<button type="button" class="row-action" data-found="' +
          esc(w.id) +
          '">Found it</button>') +
      '<button type="button" class="row-action" data-edit="' +
      esc(w.id) +
      '">Edit</button></div></div><button type="button" class="bookmark wish-top" data-top="' +
      esc(w.id) +
      '" aria-pressed="' +
      !!w.top +
      '" aria-label="' +
      esc('Top of the list: ' + w.title) +
      '" title="' +
      (w.top ? 'No longer top of the list' : 'Put at the top of the list') +
      '"><svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-star"></use></svg></button></article>'
    );
  };
  $('#wish-groups').innerHTML =
    groups
      .map(
        (group) =>
          '<h2 class="wish-group">' +
          esc(group.title) +
          '</h2><div class="cards">' +
          group.wishes.map(card).join('') +
          '</div>',
      )
      .join('') ||
    '<div class="empty"><p>' +
      (all.length
        ? 'Nothing is being looked for' + (wishFor ? ' for ' + esc(wishFor) : '') + ' just now.'
        : 'No wishes yet. Add one here, from the Bookstore, or with “Wish for it” on the Series page.') +
      '</p></div>';
}
$('#wish-chips').onclick = (e) => {
  const button = e.target.closest('[data-for]');
  if (!button) return;
  wishFor = button.dataset.for;
  drawWishPage();
};
$('#wish-found').onchange = drawWishPage;
$('#wish-add').onclick = () => editWish();

$('#wish-groups').onclick = (e) => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if (d.edit) editWish(d.edit);
  else if (d.borrow) {
    const wish = (state.wishes || []).find((w) => w.id === d.borrow),
      there = wish && wishElsewhere(wish, librariesNow()).find((l) => l.id === d.from);
    if (there) openBorrowAsk(wish.title, wish.author || '', there.name, there.out);
  } else if (d.found) foundWish(d.found);
  else if (d.again) {
    if (changeWish(d.again, { found: false })) render();
  } else if (d.top) {
    const wish = (state.wishes || []).find((w) => w.id === d.top);
    if (wish && changeWish(d.top, { top: !wish.top })) render();
  }
};
/**
 * The wishes as a picture to send to whoever is asking what to give: one person's, or
 * everyone's when `wishFor` is ''. The picture is as tall as the list needs.
 */
function wishPicture(wishFor = '') {
  const wishes = wishGroups(state.wishes, wishFor).flatMap((g) => g.wishes),
    canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d'),
    style = getComputedStyle(document.documentElement),
    colour = (name) => style.getPropertyValue(name).trim(),
    pad = 90,
    shown = wishes.slice(0, 40);
  const w = (canvas.width = 1080),
    h = (canvas.height = Math.max(
      1350,
      pad * 2 + 186 + shown.length * 92 + (wishes.length > shown.length ? 40 : 0) + 30,
    ));
  ctx.fillStyle = colour('--bg');
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = colour('--panel');
  ctx.fillRect(pad / 2, pad / 2, w - pad, h - pad);
  ctx.textBaseline = 'top';
  let y = pad + 10;
  const text = (words, font, fill, gap) => {
    ctx.font = font;
    ctx.fillStyle = fill;
    ctx.fillText(fitText(ctx, words, w - pad * 2), pad, y);
    y += gap;
  };
  text('WISH LIST', '600 30px system-ui, sans-serif', colour('--accent'), 56);
  text(
    wishFor ? wishFor + '’s wishes' : 'The family’s wishes',
    '72px Georgia, serif',
    colour('--text'),
    120,
  );
  for (const wish of shown) {
    text((wish.top ? '★ ' : '') + wish.title, '38px Georgia, serif', colour('--text'), 48);
    text(
      [
        wish.collectionId ? catalogSchema(wish.collectionId)?.name : '',
        wish.author,
        wish.collectionId ? '' : wish.edition || 'Any edition',
        !wishFor && wish.wanter ? 'for ' + wish.wanter : '',
      ]
        .filter(Boolean)
        .join(' · '),
      '26px system-ui, sans-serif',
      colour('--muted'),
      44,
    );
  }
  if (wishes.length > shown.length)
    text(
      'and ' + (wishes.length - shown.length) + ' more',
      '28px system-ui, sans-serif',
      colour('--muted'),
      40,
    );
  canvas.toBlob((blob) => {
    if (!blob) return toast('The picture could not be made on this device.', { kind: 'problem' });
    const url = URL.createObjectURL(blob),
      link = document.createElement('a');
    link.href = url;
    link.download =
      'wish-list' + (wishFor ? '-' + norm(wishFor).trim().replace(/\s+/g, '-') : '') + '.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Gift list saved.');
  }, 'image/png');
}
