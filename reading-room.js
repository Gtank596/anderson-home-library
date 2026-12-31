'use strict';
// The Reading room as one reader's page: their goal, what to read next, and what they
// are reading, mean to read and have finished, each as a strip of pictures with one
// button for the next step. Also here: the picks that "What next?" makes from a
// reader's ratings, saying when a book was finished (now or long ago), and the request
// for a rating that follows marking a book finished.

// ---- What next? -----------------------------------------------------------------------
/** The first number a copy's place in its series gives, or 0 when it gives none. */
function seriesNumber(book) {
  const n = parseFloat(volumePositions(book)[0]);
  return Number.isFinite(n) ? n : 0;
}
/**
 * What a reader might read next, the likeliest first: [{ record, reason, score }].
 * In order of weight: the next volume of a series they are in; a book someone else in
 * the family gave four stars or more; a book by an author, then in a genre, that the
 * reader's own ratings average four stars or more for. A book they have finished or
 * are reading is left out, in every copy of it, and so is one that is out on loan.
 */
function nextReads(records, reader, limit = 6, mix = '') {
  const key = readerKey(reader);
  if (!key) return [];
  const books = records.filter((r) => !r.collectionId && !r.deleted);
  const mine = (r) => (r.readers || []).find((n) => readerKey(n.name) === key);
  const stars = { author: new Map(), genre: new Map() };
  const note = (map, name, rating) => {
    if (!name) return;
    const k = norm(name).trim();
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(rating);
  };
  const reached = new Map(),
    done = new Set();
  for (const r of books) {
    const entry = mine(r);
    if (!entry) continue;
    if (entry.rating) {
      note(stars.author, r.data.Author, entry.rating);
      for (const genre of genresOf(r.data)) note(stars.genre, genre, entry.rating);
    }
    if (['Finished', 'Reading'].includes(entry.status)) {
      done.add(workKey(r.data));
      if (r.data.Series)
        reached.set(r.data.Series, Math.max(reached.get(r.data.Series) || 0, seriesNumber(r.data)));
    }
  }
  const liked = (map, name) => {
    const given = map.get(norm(name).trim());
    const average = given ? given.reduce((sum, n) => sum + n, 0) / given.length : 0;
    return average >= 4 ? average : 0;
  };
  const best = new Map();
  for (const r of books) {
    if (r.loan || done.has(workKey(r.data))) continue;
    let score = 0,
      reason = '';
    const offer = (points, why) => {
      if (points > score) [score, reason] = [points, why];
    };
    const series = r.data.Series,
      place = seriesNumber(r.data);
    if (series && reached.has(series) && place > reached.get(series))
      // The very next volume first; ones further on, further down.
      offer(100 - Math.min(40, place - reached.get(series)), 'Next in ' + series);
    const fan = (r.readers || [])
      .filter((n) => readerKey(n.name) !== key && n.rating >= 4)
      .sort((a, b) => b.rating - a.rating)[0];
    if (fan) offer(55 + fan.rating, fan.name + ' gave it ' + fan.rating + ' stars');
    if (r.data.Author && liked(stars.author, r.data.Author))
      offer(50 + liked(stars.author, r.data.Author), 'You rate ' + r.data.Author + ' highly');
    for (const genre of genresOf(r.data))
      if (liked(stars.genre, genre))
        offer(30 + liked(stars.genre, genre), 'You rate ' + genre + ' highly');
    if (!score) continue;
    // Something already on their list is a little likelier still.
    if (mine(r)?.status === 'Want to read') score += 3;
    const work = workKey(r.data),
      old = best.get(work);
    if (!old || old.score < score) best.set(work, { record: r, reason, score });
  }
  // One suggestion from each series: its nearest volume.
  const seen = new Set();
  return [...best.values()]
    .sort(
      (a, b) =>
        b.score - a.score ||
        // Equally likely books come in a different order each day, so the list is not
        // always the start of the alphabet. With no day given, by title.
        (mix ? dayNumber(mix + a.record.id) - dayNumber(mix + b.record.id) : 0) ||
        String(a.record.data.Title).localeCompare(String(b.record.data.Title)),
    )
    .filter(({ record, reason }) => {
      if (!reason.startsWith('Next in ')) return true;
      if (seen.has(record.data.Series)) return false;
      seen.add(record.data.Series);
      return true;
    })
    .slice(0, limit);
}

// ---- When a book was finished -----------------------------------------------------------
/** Whether `when` says when: a year ("2019") or a day ("2019-07-04"), not in the future. */
function validFinished(when, today = localDay()) {
  if (/^\d{4}$/.test(when)) return when >= '1900' && when <= today.slice(0, 4);
  return validLoanDate(when) && when >= '1900-01-01' && when <= today;
}
/**
 * Marks copies as finished by one reader. `when` is the year or the day they finished
 * them, for books read before the library kept track; '' means now. Their notes and
 * ratings are kept. One change, with one Undo. Returns how many copies changed.
 */
function markFinished(ids, reader, when = '') {
  const name = String(reader || '').trim();
  if (!name || (when && !validFinished(when))) return 0;
  const next = structuredClone(state),
    chosen = new Set(ids),
    at = new Date().toISOString();
  let changed = 0,
    who = name;
  for (const copy of next.records) {
    if (!chosen.has(copy.id) || copy.deleted || copy.historicalOnly) continue;
    const before = copy.readers || [],
      old = before.find((n) => readerKey(n.name) === readerKey(name)),
      entry = readerEntry(old, name, { status: 'Finished', finished: when || undefined });
    if (JSON.stringify(old) === JSON.stringify(entry)) continue;
    who = entry.name;
    copy.readers = [...before.filter((n) => n !== old), entry];
    next.history.push({ id: copy.id, action: 'reader note', at, before, after: copy.readers });
    changed++;
  }
  if (!changed) return 0;
  const words = changed + (changed === 1 ? ' book' : ' books');
  return commit(
    next,
    words + ' marked as finished',
    who + ' · ' + words + ' marked as finished' + (when ? ' in ' + when.slice(0, 4) : '') + '.',
  )
    ? changed
    : 0;
}
/** When a reader finished a copy, as the library has it: { day, exact } or null. */
function finishedWhen(id, reader) {
  const key = readerKey(reader);
  const found = finishes(state.history, state.records).find(
    (f) => f.record.id === id && f.key === key,
  );
  return found ? { day: found.day, exact: found.exact } : null;
}
/** "2019", or "4 July 2019" when the day is known. */
function finishedWords({ day, exact }) {
  return exact
    ? new Date(day + 'T12:00:00').toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : day.slice(0, 4);
}
/** On a copy's own page: when this reader finished it, and a way to change that. */
function finishedLine(r, reader) {
  const entry = (r.readers || []).find((n) => readerKey(n.name) === readerKey(reader));
  if (entry?.status !== 'Finished') return '';
  const when = finishedWhen(r.id, reader);
  return (
    '<button type="button" class="mark-button mark-quiet" data-when>' +
    esc(when ? doneWords(r).done + ' ' + finishedWords(when) : 'Say when you finished it') +
    '</button>'
  );
}
/** Asks when these copies were finished, and by whom when no reader is given. */
function openFinished(ids, reader = '') {
  const dialog = $('#finished-dialog'),
    form = $('#finished-form'),
    today = localDay(),
    one = ids.length === 1 ? state.records.find((r) => r.id === ids[0]) : null;
  if (!ids.length) return;
  updateReadingMenus();
  const known = one && reader ? finishedWhen(one.id, reader) : null;
  $('#finished-what').textContent = one
    ? copyTitle(one)
    : ids.length + ' books. Each is marked Finished for this reader, in this year.';
  form.elements.reader.value = reader;
  form.elements.year.max = today.slice(0, 4);
  form.elements.year.value = known ? known.day.slice(0, 4) : today.slice(0, 4);
  form.elements.date.max = today;
  form.elements.date.value = known?.exact ? known.day : '';
  $('#finished-note').textContent = '';
  form.onsubmit = (e) => {
    e.preventDefault();
    const who = form.elements.reader.value.trim(),
      when = form.elements.date.value || String(form.elements.year.value).trim();
    if (!who) return form.elements.reader.focus();
    if (!validFinished(when)) {
      $('#finished-note').textContent = 'Give a year, or a day, that is not in the future.';
      return;
    }
    if (!markFinished(ids, who, when)) {
      $('#finished-note').textContent = 'Nothing changed: these already say so.';
      return;
    }
    dialog.close();
    if (selecting) setSelecting(false);
    else render();
    refreshDetailMarks();
  };
  dialog.showModal();
  (reader ? form.elements.year : form.elements.reader).focus();
}

// ---- Asking for a rating, and why ---------------------------------------------------------
/** Saves a reader's one line about a copy, keeping their status and rating. */
function setReaderNote(id, name, note) {
  const next = structuredClone(state),
    copy = next.records.find((r) => r.id === id);
  if (!copy || !String(name || '').trim()) return false;
  const before = copy.readers || [],
    old = before.find((n) => readerKey(n.name) === readerKey(name)),
    entry = readerEntry(old, name, {
      note: String(note || '')
        .trim()
        .slice(0, 280),
    });
  if (old?.note === entry.note) return false;
  copy.readers = [...before.filter((n) => n !== old), ...(readerSays(entry) ? [entry] : [])];
  next.history.push({
    id,
    action: 'reader note',
    at: new Date().toISOString(),
    before,
    after: copy.readers,
  });
  return commit(next);
}
/**
 * Right after a book is marked finished: a message with five stars to press and, once
 * one is pressed, room for a line about why. Both can be ignored.
 */
function rateToast(id, reader) {
  const record = state.records.find((r) => r.id === id);
  if (!record || typeof toast !== 'function' || typeof document.createElement !== 'function')
    return;
  const title = copyTitle(record);
  const item = toast('How was ' + title + '?', { timeout: 15000 });
  const close = item.querySelector('.toast-close');
  item.classList.add('toast--rate');
  const stars = document.createElement('span');
  stars.className = 'stars';
  stars.setAttribute('role', 'group');
  stars.setAttribute('aria-label', 'Rate ' + title);
  for (const n of [1, 2, 3, 4, 5]) {
    const star = document.createElement('button');
    star.type = 'button';
    star.className = 'star';
    star.textContent = '★';
    star.setAttribute('aria-label', n + (n === 1 ? ' star' : ' stars'));
    star.onclick = () => {
      // Said quietly: the stars themselves show it, and can be pressed again.
      if (!setReaderRating(id, reader, n, true)) return;
      [...stars.children].forEach((s, i) => s.setAttribute('aria-pressed', String(i < n)));
      render();
      refreshDetailMarks();
      if (item.querySelector('form')) return;
      item.querySelector('span').textContent = 'Why, in a line? (optional)';
      const form = document.createElement('form'),
        input = document.createElement('input'),
        save = document.createElement('button');
      form.className = 'toast-why';
      input.maxLength = 280;
      input.setAttribute('aria-label', 'Why, in a line');
      input.value =
        (record.readers || []).find((x) => readerKey(x.name) === readerKey(reader))?.note || '';
      save.textContent = 'Save';
      form.append(input, save);
      form.onsubmit = (e) => {
        e.preventDefault();
        if (setReaderNote(id, reader, input.value)) {
          render();
          refreshDetailMarks();
        }
        close.click();
        toast('Saved. Thank you.');
      };
      item.insertBefore(form, close);
      input.focus();
    };
    stars.append(star);
  }
  item.insertBefore(stars, close);
}

// ---- The page -------------------------------------------------------------------------------
/** A picture with a caption and, under it, one button: a book in one of the strips. */
function actionTile(r, note, action = '') {
  return (
    '<div class="book-tile has-action"><button type="button" class="tile-button" data-copy="' +
    esc(r.id) +
    '" aria-label="' +
    esc('Open ' + copyTitle(r)) +
    '">' +
    coverTile(r) +
    '</button><strong>' +
    esc(copyTitle(r)) +
    '</strong><small>' +
    esc(note) +
    '</small>' +
    action +
    '</div>'
  );
}
function drawReadingRoom() {
  const name = $('#reader-name').value.trim(),
    box = $('#profile-lists');
  // What anyone in the family wrote lately (reviews.js), whoever's page is open.
  if (typeof drawRoomReviews === 'function') drawRoomReviews();
  if (!name) {
    box.innerHTML =
      '<p>Choose a reader above to see what they are reading, what is on their list, and what to read next.</p>';
    return;
  }
  const records = active(),
    today = localDay(),
    { lists, notes } = profileLists(records, name),
    // Everything they wrote a review of, books or not (reviews.js).
    reviewed = lendable()
      .filter((r) =>
        (r.readers || []).some((n) => n.review && readerKey(n.name) === readerKey(name)),
      )
      .sort((a, b) => copyTitle(a).localeCompare(copyTitle(b))),
    reviewOf = (record) => record.readers.find((n) => readerKey(n.name) === readerKey(name)),
    mine = readerKey(name) === bookmarkReader();
  const when = new Map(
    finishes(state.history, records)
      .filter((f) => f.key === readerKey(name))
      .map((f) => [f.record.id, f]),
  );
  const button = (attribute, id, label) =>
    '<button type="button" class="row-action" ' +
    attribute +
    '="' +
    esc(id) +
    '">' +
    label +
    '</button>';
  const place = (r) => (r.loan ? 'Out on loan' : r.data['Shelf Code'] || 'Shelf unknown');
  const strip = (title, tiles, empty, more = '') =>
    '<section class="today-panel"><h2>' +
    esc(title) +
    '</h2>' +
    (tiles.length
      ? '<div class="book-strip" tabindex="0" role="group" aria-label="' +
        esc(title + '. Scroll sideways for more.') +
        '">' +
        tiles.slice(0, 40).join('') +
        '</div>'
      : '<p class="small">' + empty + '</p>') +
    more +
    '</section>';
  const goal = goalBlock(name, today);
  const next = nextReads(records, name, 8, today);
  // The latest finished first; the ones with no day recorded after them, by title.
  const finished = [...lists.get('Finished')].sort(
    (a, b) =>
      (when.get(b.id)?.day || '').localeCompare(when.get(a.id)?.day || '') ||
      String(a.data.Title).localeCompare(String(b.data.Title)),
  );
  const rated = (r) => {
    const stars = (r.readers || []).find((n) => readerKey(n.name) === readerKey(name))?.rating;
    return stars ? '★'.repeat(stars) : '';
  };
  box.innerHTML =
    '<div class="reading-hero"><h3>' +
    (typeof faceHtml === 'function' ? faceHtml(name) + ' ' : '') +
    esc(name) +
    '</h3>' +
    (goal ||
      (mine
        ? '<p class="small"><a href="#/profile">Set a goal</a> for ' +
          today.slice(0, 4) +
          ' to see it here.</p>'
        : '')) +
    '</div><div class="reading-strips">' +
    strip(
      'What next?',
      next.map(({ record, reason }) =>
        actionTile(record, reason, button('data-begin', record.id, 'Start')),
      ),
      'Rate a few books you have finished, and suggestions appear here: the next volume of a ' +
        'series, authors and genres you rate highly, and what the family loved.',
    ) +
    // What this reader gave a heart (personal.js).
    ((loved) =>
      loved.length
        ? strip(
            'Favourites · ' + loved.length,
            loved.map((r) => actionTile(r, place(r))),
            '',
          )
        : '')(typeof favouritesOf === 'function' ? favouritesOf(readerKey(name), lendable()) : []) +
    strip(
      'Reading · ' + lists.get('Reading').length,
      lists
        .get('Reading')
        .map((r) => actionTile(r, place(r), button('data-finish', r.id, 'Finished'))),
      'Nothing on the go. Press Start on a book, here or on its card.',
    ) +
    strip(
      'Want to read · ' + lists.get('Want to read').length,
      lists
        .get('Want to read')
        .map((r) => actionTile(r, place(r), button('data-begin', r.id, 'Start'))),
      'Nothing on the list yet. Open a book and set its reading status to Want to read.',
    ) +
    strip(
      'Finished · ' + finished.length,
      finished.map((r) =>
        actionTile(
          r,
          [rated(r), when.has(r.id) ? finishedWords(when.get(r.id)) : '']
            .filter(Boolean)
            .join(' · ') || 'No date recorded',
        ),
      ),
      'Nothing finished yet.',
      finished.length ? '<a class="today-more" href="#/review">The year in review</a>' : '',
    ) +
    '</div>' +
    profileDiscoveries(records, name, lists.get('Finished')) +
    (notes.length
      ? '<h4>In ' +
        esc(name) +
        '’s words</h4><ul>' +
        notes
          .map(({ record, note }) => '<li>' + copyLink(record) + ' ' + esc(note) + '</li>')
          .join('') +
        '</ul>'
      : '') +
    (reviewed.length
      ? '<h4>' +
        esc(name) +
        '’s reviews</h4><ul class="room-reviews">' +
        reviewed
          .map(
            (record) =>
              '<li>' +
              copyLink(record) +
              ' ' +
              esc(
                [
                  '★'.repeat(reviewOf(record).rating || 0),
                  reviewDayWords(reviewOf(record).reviewed || ''),
                ]
                  .filter(Boolean)
                  .join(' · '),
              ) +
              '</li>',
          )
          .join('') +
        '</ul>'
      : '');
}
// One press starts or finishes a book for the reader whose page this is.
$('#profile-lists').onclick = (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const name = $('#reader-name').value.trim(),
    d = button.dataset;
  if (d.begin && setReaderStatus(d.begin, name, 'Reading')) render();
  else if (d.finish && setReaderStatus(d.finish, name, 'Finished')) render();
};
