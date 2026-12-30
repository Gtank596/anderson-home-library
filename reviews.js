'use strict';
// A review: what a reader wrote about a book, a film or anything else in the library, at
// more length than the one line that goes with a rating. It is kept on the reader's own
// entry for that copy, beside their status and their stars, and shown on the copy's page
// under what everyone has said about it. A reader writes and changes their own; the form
// for any reader's note (copy-page.js) has room for one too.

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
 * The reviews of a copy: [{ name, rating, review, mine }], the one by `reader` first and
 * the others by name.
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
    }))
    .sort((a, b) => b.mine - a.mine || a.name.localeCompare(b.name));
}
/** Whether a review is long enough to be folded, with a button to read all of it. */
const reviewIsLong = (text) => text.length > 480 || text.split('\n').length > 8;
/**
 * Saves what one reader wrote about one copy; nothing written takes the review away. Their
 * status, stars and note are kept. Returns whether anything changed.
 */
function setReaderReview(id, name, text) {
  const next = structuredClone(state),
    copy = next.records.find((r) => r.id === id),
    review = reviewText(text);
  if (!copy || !String(name || '').trim()) return false;
  const before = copy.readers || [],
    old = before.find((n) => readerKey(n.name) === readerKey(name));
  if ((old?.review || '') === review) return false;
  const who = old?.name || String(name).trim(),
    entry = readerEntry(old, name, { review: review || undefined });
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
/** One review: who wrote it, their stars, and the words. `own` adds the way to change it. */
function reviewHtml(entry, own = false) {
  const long = reviewIsLong(entry.review);
  return (
    '<article class="review' +
    (long ? ' is-long' : '') +
    '"><div class="review-head">' +
    (typeof faceHtml === 'function' ? faceHtml(entry.name) : '') +
    '<strong>' +
    esc(entry.name) +
    '</strong>' +
    (entry.rating
      ? '<span class="review-stars" aria-label="' +
        entry.rating +
        (entry.rating === 1 ? ' star' : ' stars') +
        '">' +
        '★'.repeat(entry.rating) +
        '</span>'
      : '') +
    '</div><p class="review-text">' +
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
 */
function reviewsHtml(record, reader = '', writing = false) {
  const reviews = copyReviews(record, reader),
    mine = reviews.find((entry) => entry.mine),
    may = !!String(reader).trim() && !record.deleted && !record.historicalOnly;
  if (!reviews.length && !may) return '';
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
        '</textarea></label><div class="review-foot"><button class="chip bookcase-done">Save review</button><button type="button" class="chip" data-review-cancel>Cancel</button>' +
        (mine ? '<button type="button" class="chip" data-review-remove>Remove it</button>' : '') +
        '<small class="review-count"></small></div></form>'
      : may && !mine
        ? '<button type="button" class="chip" data-review-write>Write a review</button>'
        : '')
  );
}
// The copy whose review is being written, so that the form survives a redraw of its page.
let reviewWriting = '';
function reviewsHolder(record) {
  if (reviewWriting !== record.id) reviewWriting = '';
  return (
    '<div class="reviews" id="reviews" data-for="' +
    esc(record.id) +
    '">' +
    reviewsHtml(record, devicePref('reader') || '', reviewWriting === record.id) +
    '</div>'
  );
}
/** Draws the reviews of the copy whose page is open again, and nothing else on the page. */
function drawReviews() {
  const box = $('#reviews'),
    record = state.records.find((r) => r.id === box.dataset?.for);
  if (!record) return;
  box.innerHTML = reviewsHtml(record, devicePref('reader') || '', reviewWriting === record.id);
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
    if (button.hasAttribute('data-review-more')) {
      const open = button.closest('.review').classList.toggle('is-open');
      button.setAttribute('aria-expanded', open);
      button.textContent = open ? 'Show less' : 'Read all of it';
    } else if (button.hasAttribute('data-review-write')) {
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
    setReaderReview(id, reader(), text);
    reviewWriting = '';
    drawReviews();
  };
  countReview();
}
