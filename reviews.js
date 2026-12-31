'use strict';
// A review: what a reader wrote about a book, a film or anything else in the library, at
// more length than the one line that goes with a rating. It is kept on the reader's own
// entry for that copy, beside their status and their stars, and shown on the copy's page
// under what everyone has said about it. A reader writes and changes their own; the form
// for any reader's note (copy-page.js) has room for one too.
//
// A review keeps the day it was written, so the newest can be shown on the home page and
// in the Reading room, and it can be marked as giving the story away: such a one stays
// folded until whoever is reading asks for it. Under the family's own reviews a copy's page
// shows what a linked library's readers said of the same thing (libraries.js).

const reviewLimit = 2000;
/** A review as it is kept: its line ends made the same, no run of empty lines, trimmed. */
function reviewText(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, reviewLimit)
    .trim();
}
/**
 * The reviews of a copy: [{ name, rating, review, mine, spoiler, reviewed }], the one by
 * `reader` first and the others by name.
 */
function copyReviews(record, reader = '') {
  const own = readerKey(reader);
  return (record?.readers || [])
    .filter((n) => n.review)
    .map((n) => ({
      name: n.name,
      rating: n.rating || 0,
      review: n.review,
      mine: !!own && readerKey(n.name) === own,
      spoiler: !!n.spoiler,
      reviewed: n.reviewed || '',
    }))
    .sort((a, b) => b.mine - a.mine || a.name.localeCompare(b.name));
}
/** Whether a review is long enough to be folded, with a button to read all of it. */
const reviewIsLong = (text) => text.length > 480 || text.split('\n').length > 8;
/** The day a review was written, in words: "3 December", with the year when it is another. */
function reviewDayWords(day, today = localDay()) {
  const at = new Date(day + 'T12:00:00');
  return !day || isNaN(at)
    ? ''
    : at.toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'long',
        ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
      });
}
/**
 * Every review in the library, the newest first: [{ record, name, rating, review, spoiler,
 * day }]. A review written before the day was kept takes its day from the history, when
 * the history still has it; one with no day at all comes last.
 */
function latestReviews(records, history = []) {
  const said = new Map();
  for (const h of history)
    if (h.action === 'reader note' && Array.isArray(h.after))
      for (const entry of h.after) {
        if (!entry?.review) continue;
        const old = (h.before || []).find((n) => readerKey(n.name) === readerKey(entry.name));
        if (old?.review !== entry.review)
          said.set(h.id + '|' + readerKey(entry.name), localDay(new Date(h.at)));
      }
  const found = [];
  for (const record of records)
    for (const n of record.readers || [])
      if (n.review)
        found.push({
          record,
          name: n.name,
          rating: n.rating || 0,
          review: n.review,
          spoiler: !!n.spoiler,
          day: n.reviewed || said.get(record.id + '|' + readerKey(n.name)) || '',
        });
  return found.sort(
    (a, b) =>
      b.day.localeCompare(a.day) ||
      copyTitle(a.record).localeCompare(copyTitle(b.record)) ||
      a.name.localeCompare(b.name),
  );
}
/**
 * What the readers of linked libraries said of the same thing as `record`: [{ name, stars,
 * reviews }] for each library that has it rated or reviewed, `stars` as { average, count }.
 */
function elsewhereReviews(record, libraries = []) {
  return libraries
    .filter((l) => l.library)
    .map(({ name, library }) => {
      const readers = library.records
          .filter((r) => mineLike(library, r, [record]).length)
          .flatMap((r) => r.readers || []),
        stars = readers.map((n) => n.rating).filter(Boolean);
      return {
        name,
        stars: stars.length
          ? { average: stars.reduce((a, b) => a + b, 0) / stars.length, count: stars.length }
          : null,
        reviews: readers
          .filter((n) => n.review)
          .map((n) => ({
            name: n.name,
            rating: n.rating || 0,
            review: n.review,
            spoiler: !!n.spoiler,
            reviewed: n.reviewed || '',
          })),
      };
    })
    .filter((l) => l.stars || l.reviews.length);
}
/**
 * Saves what one reader wrote about one copy; nothing written takes the review away. Their
 * status, stars and note are kept. `spoiler` marks it as giving the story away. Returns
 * whether anything changed.
 */
function setReaderReview(id, name, text, spoiler = false) {
  const next = structuredClone(state),
    copy = next.records.find((r) => r.id === id),
    review = reviewText(text);
  if (!copy || !String(name || '').trim()) return false;
  const before = copy.readers || [],
    old = before.find((n) => readerKey(n.name) === readerKey(name));
  if ((old?.review || '') === review && (!review || !!old?.spoiler === !!spoiler)) return false;
  const who = old?.name || String(name).trim(),
    entry = readerEntry(old, name, {
      review: review || undefined,
      spoiler: (review && spoiler) || undefined,
    });
  copy.readers = [...before.filter((n) => n !== old), ...(readerSays(entry) ? [entry] : [])];
  next.history.push({
    id,
    action: 'reader note',
    at: new Date().toISOString(),
    before,
    after: copy.readers,
  });
  const title = (typeof copyTitle === 'function' && copyTitle(copy)) || copy.data.Title;
  return commit(
    next,
    'review of ' + title,
    who + ' \u00b7 review of ' + title + (review ? ' saved.' : ' removed.'),
  );
}

// ---- On a copy's page ------------------------------------------------------------------
/**
 * One review: who wrote it, their stars, the day, and the words. `own` adds the way to
 * change it. One that gives the story away is folded until it is asked for, except to
 * whoever wrote it. `about` is markup naming what it is a review of, where that is not
 * plain from the page; `face` is left out for a reader of another household.
 */
function reviewHtml(entry, own = false, { about = '', face = true } = {}) {
  const long = reviewIsLong(entry.review),
    folded = entry.spoiler && !own,
    day = reviewDayWords(entry.reviewed || entry.day || '');
  return (
    '<article class="review' +
    (long ? ' is-long' : '') +
    (folded ? ' is-spoiler' : '') +
    '"><div class="review-head">' +
    (face && typeof faceHtml === 'function' ? faceHtml(entry.name) : '') +
    '<span class="review-who"><strong>' +
    esc(entry.name) +
    '</strong>' +
    (about ? ' on ' + about : '') +
    (day ? ' <small>' + esc(day) + '</small>' : '') +
    '</span>' +
    (entry.rating
      ? '<span class="review-stars" aria-label="' +
        entry.rating +
        (entry.rating === 1 ? ' star' : ' stars') +
        '">' +
        '★'.repeat(entry.rating) +
        '</span>'
      : '') +
    '</div>' +
    (folded
      ? '<p class="review-warning">This review gives the story away. <button type="button" class="link-like" data-review-spoiler>Read it anyway</button></p>'
      : entry.spoiler
        ? '<p class="review-warning">Marked as giving the story away: folded for everyone else.</p>'
        : '') +
    '<p class="review-text">' +
    esc(entry.review) +
    '</p>' +
    (long || own
      ? '<div class="review-foot">' +
        (long
          ? '<button type="button" class="link-like" data-review-more aria-expanded="false">Read all of it</button>'
          : '') +
        (own ? '<button type="button" class="chip" data-review-write>Change it</button>' : '') +
        '</div>'
      : '') +
    '</article>'
  );
}
/**
 * What goes under the readers' lines on a copy's page: every review, and for this
 * device's reader the way to write one. `writing` shows the form in place of the button.
 * A copy nobody reviewed, on a device that is nobody's, has nothing here at all.
 * `elsewhere` is what linked libraries' readers said of it (see elsewhereReviews).
 */
function reviewsHtml(record, reader = '', writing = false, elsewhere = []) {
  const reviews = copyReviews(record, reader),
    mine = reviews.find((entry) => entry.mine),
    may = !!String(reader).trim() && !record.deleted && !record.historicalOnly;
  if (!reviews.length && !may && !elsewhere.length) return '';
  return (
    (reviews.length ? '<h4>Reviews</h4>' : '') +
    reviews
      .filter((entry) => !(writing && entry.mine))
      .map((entry) => reviewHtml(entry, may && entry.mine))
      .join('') +
    (writing && may
      ? '<form class="review-form"><label>' +
        esc(reader.trim() + '’s review') +
        '<textarea name="review" rows="6" maxlength="' +
        reviewLimit +
        '" placeholder="What did you think of it?">' +
        esc(mine?.review || '') +
        '</textarea></label><label class="check-line"><input type="checkbox" name="spoiler"' +
        (mine?.spoiler ? ' checked' : '') +
        '> It gives the story away (folded until someone asks to read it)</label><div class="review-foot"><button class="chip bookcase-done">Save review</button><button type="button" class="chip" data-review-cancel>Cancel</button>' +
        (mine ? '<button type="button" class="chip" data-review-remove>Remove it</button>' : '') +
        '<small class="review-count"></small></div></form>'
      : may && !mine
        ? '<button type="button" class="chip" data-review-write>Write a review</button>'
        : '') +
    elsewhere
      .map(
        (there) =>
          '<h4 class="reviews-there">At ' +
          esc(there.name) +
          '</h4>' +
          (there.stars
            ? '<p class="small">Rated ★ ' +
              Math.round(there.stars.average * 10) / 10 +
              ' there' +
              (there.stars.count > 1 ? ' by ' + there.stars.count + ' readers' : '') +
              '. In another house, not on your shelves.</p>'
            : '') +
          there.reviews.map((entry) => reviewHtml(entry, false, { face: false })).join(''),
      )
      .join('')
  );
}
/** What linked libraries said of a copy, once what is kept of them has been read. */
function reviewsElsewhere(record) {
  if (typeof librariesAtHand !== 'function' || record.deleted) return [];
  const here = librariesAtHand(() => {
    if ($('#reviews')?.dataset?.for === record.id && $('#detail').open) drawReviews();
  });
  return here ? elsewhereReviews(record, librariesNow()) : [];
}
// The copy whose review is being written, so that the form survives a redraw of its page.
let reviewWriting = '';
function reviewsHolder(record) {
  if (reviewWriting !== record.id) reviewWriting = '';
  return (
    '<div class="reviews" id="reviews" data-for="' +
    esc(record.id) +
    '">' +
    reviewsHtml(
      record,
      devicePref('reader') || '',
      reviewWriting === record.id,
      reviewsElsewhere(record),
    ) +
    '</div>'
  );
}
/** Draws the reviews of the copy whose page is open again, and nothing else on the page. */
function drawReviews() {
  const box = $('#reviews'),
    record = state.records.find((r) => r.id === box.dataset?.for);
  if (!record) return;
  box.innerHTML = reviewsHtml(
    record,
    devicePref('reader') || '',
    reviewWriting === record.id,
    reviewsElsewhere(record),
  );
  countReview();
}
function countReview() {
  const area = $('#reviews').querySelector?.('textarea'),
    count = $('#reviews').querySelector?.('.review-count');
  if (area && count)
    count.textContent =
      area.value.length > reviewLimit * 0.8
        ? area.value.length.toLocaleString() + ' of ' + reviewLimit.toLocaleString()
        : '';
}
/** Makes the buttons of a copy's reviews work. Called once its page is drawn (copy-page.js). */
function wireReviews() {
  const box = $('#reviews');
  if (!box?.dataset?.for) return;
  const id = box.dataset.for,
    reader = () => devicePref('reader') || '';
  box.onclick = (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-review-write')) {
      reviewWriting = id;
      drawReviews();
      box.querySelector('textarea')?.focus();
    } else if (button.hasAttribute('data-review-cancel')) {
      reviewWriting = '';
      drawReviews();
    } else if (button.hasAttribute('data-review-remove')) {
      if (!confirm('Remove your review of this?')) return;
      if (setReaderReview(id, reader(), '')) {
        reviewWriting = '';
        drawReviews();
      }
    }
  };
  box.oninput = countReview;
  box.onsubmit = (e) => {
    e.preventDefault();
    const text = e.target.elements.review.value;
    // Nothing new to save puts the form away all the same.
    setReaderReview(id, reader(), text, e.target.elements.spoiler.checked);
    reviewWriting = '';
    drawReviews();
  };
  countReview();
}
// A long review opened out, and one that gives the story away unfolded, wherever it is shown.
if (typeof document.addEventListener === 'function')
  document.addEventListener('click', (e) => {
    const button = e.target.closest?.('[data-review-more], [data-review-spoiler]');
    if (!button) return;
    const review = button.closest('.review');
    if (button.hasAttribute('data-review-spoiler')) review.classList.remove('is-spoiler');
    else {
      const open = review.classList.toggle('is-open');
      button.setAttribute('aria-expanded', open);
      button.textContent = open ? 'Show less' : 'Read all of it';
    }
  });

// ---- On the home page and in the Reading room ----------------------------------------------
/** A review cut to a line or two, for a list. */
const reviewSnippet = (text, most = 170) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > most ? line.slice(0, most).replace(/\s+\S*$/, '') + '…' : line;
};
/**
 * The home page's panel of what the family wrote lately: the rows of its list, the newest
 * three of the last three weeks, or '' when nobody wrote anything in them.
 */
function reviewsBlock(records, history, today = localDay()) {
  const since = new Date(today + 'T12:00:00');
  since.setDate(since.getDate() - 21);
  const from = localDay(since),
    lately = latestReviews(records, history)
      .filter((r) => r.day && r.day >= from && r.day <= today)
      .slice(0, 3);
  return lately
    .map(
      (r) =>
        '<li class="today-row"><div>' +
        (typeof faceHtml === 'function' ? faceHtml(r.name) + ' ' : '') +
        '<strong>' +
        esc(r.name) +
        '</strong> on <button type="button" class="copy-link" data-copy="' +
        esc(r.record.id) +
        '">' +
        esc(copyTitle(r.record)) +
        '</button>' +
        (r.rating ? ' <span class="review-stars">' + '★'.repeat(r.rating) + '</span>' : '') +
        '<p class="review-snippet">' +
        (r.spoiler
          ? '<em>Gives the story away. Open it to read.</em>'
          : esc(reviewSnippet(r.review))) +
        '</p></div></li>',
    )
    .join('');
}
/** The Reading room's newest reviews by anyone in the family, each with what it is about. */
function roomReviewsHtml(records, history, reader = '') {
  const latest = latestReviews(records, history).slice(0, 6);
  if (!latest.length) return '';
  return (
    '<h3>The family’s latest reviews</h3>' +
    latest
      .map((r) =>
        reviewHtml({ ...r, spoiler: r.spoiler && readerKey(r.name) !== readerKey(reader) }, false, {
          about:
            '<button type="button" class="copy-link" data-copy="' +
            esc(r.record.id) +
            '">' +
            esc(copyTitle(r.record)) +
            '</button>',
        }),
      )
      .join('')
  );
}
function drawRoomReviews() {
  const box = $('#room-reviews');
  if (box) box.innerHTML = roomReviewsHtml(lendable(), state.history, devicePref('reader') || '');
}
