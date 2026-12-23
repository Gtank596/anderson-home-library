'use strict';
// Lending in two presses, and the people the library lends to.
//
// The library remembers everyone it has lent to, from the loans that are out and from its
// history. Lending is then a choice between people it knows and a choice of when the
// thing is due back: a person, then "in two weeks", and it is done. A name typed again
// takes the spelling the library already has, so one person stays one person.
//
// Each borrower has a page: what they have now, what they have brought back and how long
// they usually keep things, and a reminder in words, to copy and send yourself. The app
// sends nothing.

/** What makes two spellings the same person: letters and digits, without case or accents. */
const borrowerKey = (name) =>
  norm(name)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Everyone the library has lent to, whoever borrowed last first:
 * [{ name, out, times, last }]. `out` is how many things they have now, `times` how
 * many loans the library knows of, `last` the day of the latest.
 */
function borrowersKnown(records, history = []) {
  const people = new Map();
  const person = (name, day) => {
    const key = borrowerKey(name);
    if (!key) return null;
    if (!people.has(key)) people.set(key, { name: name.trim(), out: 0, times: 0, last: '' });
    const p = people.get(key);
    // The latest spelling is the one shown.
    if (String(day) >= p.last) {
      p.last = String(day);
      p.name = name.trim();
    }
    return p;
  };
  const lentIds = new Set();
  for (const h of history)
    if (h?.action === 'lend' && typeof h.after?.borrower === 'string') {
      const p = person(
        h.after.borrower,
        validLoanDate(h.after.date) ? h.after.date : String(h.at || '').slice(0, 10),
      );
      if (p) {
        p.times++;
        lentIds.add(h.id + '|' + borrowerKey(h.after.borrower) + '|' + h.after.date);
      }
    }
  for (const r of records)
    if (r.loan && !r.historicalOnly && typeof r.loan.borrower === 'string') {
      const p = person(r.loan.borrower, r.loan.date);
      if (!p) continue;
      p.out++;
      // A loan the history does not tell of (one that came with a backup, say) still counts.
      if (!lentIds.has(r.id + '|' + borrowerKey(r.loan.borrower) + '|' + r.loan.date)) p.times++;
    }
  return [...people.values()].sort(
    (a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name),
  );
}
/** A typed name, in the spelling the library already has for that person. */
function borrowerSpelling(name, known) {
  const key = borrowerKey(name);
  return (known.find((p) => borrowerKey(p.name) === key) || { name: String(name).trim() }).name;
}
/** The day `days` days after a YYYY-MM-DD day. */
function dayAfter(day, days) {
  return new Date(Date.parse(day + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
}
/** "2 December", for a YYYY-MM-DD day. */
function loanDayWords(day) {
  return new Date(day + 'T12:00:00').toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
  });
}
/**
 * One borrower's story: { name, out, late, back, times, usual }. `out` are the copies
 * they have now, the most pressing first; `back` what they returned, as { record, from,
 * to, days }, the latest first; `usual` the number of days they usually keep something
 * (the middle one of what they have returned), or null when nothing has come back yet.
 */
function borrowerStory(name, records, history, today) {
  const key = borrowerKey(name),
    byId = new Map(records.map((r) => [r.id, r]));
  const out = records
    .filter((r) => r.loan && !r.historicalOnly && borrowerKey(r.loan.borrower) === key)
    .sort(loanOrder(today));
  const back = loanSpans(history, today)
    .filter((s) => s.to && borrowerKey(s.borrower) === key && byId.has(s.id))
    .map((s) => ({ record: byId.get(s.id), from: s.from, to: s.to, days: s.days }))
    .sort((a, b) => b.to.localeCompare(a.to) || b.from.localeCompare(a.from));
  const kept = back.map((s) => s.days).sort((a, b) => a - b);
  return {
    name: borrowerSpelling(name, borrowersKnown(records, history)),
    out,
    late: out.filter((r) => daysOverdue(r.loan, today)).length,
    back,
    times: out.length + back.length,
    usual: kept.length ? kept[Math.floor((kept.length - 1) / 2)] : null,
  };
}
/** "2 out now · 1 overdue · 7 borrowed in all · usually back in about 12 days". */
function borrowerLine(story) {
  const days = (n) => n + (n === 1 ? ' day' : ' days');
  return [
    story.out.length ? story.out.length + ' out now' : 'Nothing out now',
    story.late ? story.late + ' overdue' : '',
    story.times + ' borrowed in all',
    story.usual === null
      ? ''
      : story.usual < 1
        ? 'usually back the same day'
        : 'usually back in about ' + days(story.usual),
  ]
    .filter(Boolean)
    .join(' · ');
}
/**
 * A reminder for someone who has things out, in words to send them. `words` turns a
 * day into "2 December". Empty when they have nothing.
 */
function reminderText(name, out, today, words = loanDayWords) {
  if (!out.length) return '';
  const things = out.map(
    (r) =>
      '“' +
      String(r.data.Title || 'something of ours') +
      '” (lent ' +
      words(r.loan.date) +
      (r.loan.due ? ', due back ' + words(r.loan.due) : '') +
      ')',
  );
  const list =
    things.length < 3
      ? things.join(' and ')
      : things.slice(0, -1).join(', ') + ' and ' + things[things.length - 1];
  const one = out.length === 1,
    late = out.some((r) => daysOverdue(r.loan, today));
  return (
    'Hi ' +
    name +
    '! A note from our home library: you still have ' +
    list +
    '. ' +
    (late
      ? 'Could you bring ' + (one ? 'it' : 'them') + ' back when you get the chance?'
      : 'No rush. Just let us know when ' + (one ? 'it is' : 'they are') + ' on the way home.') +
    ' Thank you!'
  );
}
/**
 * The library with one borrower's name changed, on the loans that are out and in the
 * history. Given a name the library already has for someone else, the two become one.
 * Null when there is nothing to change.
 */
function withBorrowerRenamed(library, from, to) {
  const key = borrowerKey(from),
    name = String(to).trim();
  if (!key || !name) return null;
  const next = structuredClone(library);
  let changed = 0;
  const fix = (loan) => {
    if (loan && typeof loan.borrower === 'string' && borrowerKey(loan.borrower) === key) {
      if (loan.borrower !== name) changed++;
      loan.borrower = name;
    }
  };
  for (const r of next.records) fix(r.loan);
  for (const h of next.history || [])
    if (['lend', 'return', 'loan due date'].includes(h?.action)) {
      fix(h.before);
      fix(h.after);
    }
  return changed ? next : null;
}

// ---- Lending in two presses ----------------------------------------------------------------
// What is being lent: { ids, who, then }.
let quickLend = null;
const quickPeople = 8;
/** Opens the quick way to lend these copies. `then` runs once they are lent. */
function openQuickLend(ids, then, note = '') {
  if (typeof parentOnly === 'function' && parentOnly('Lending')) return;
  const copies = state.records.filter(
    (r) => ids.includes(r.id) && !r.loan && !r.deleted && !r.historicalOnly,
  );
  if (!copies.length) return;
  quickLend = { ids: copies.map((r) => r.id), who: '', then };
  $('#lend-quick-heading').textContent =
    copies.length === 1
      ? 'Lend “' + copies[0].data.Title + '”'
      : 'Lend ' + copies.length + ' copies';
  $('#lend-quick-what').textContent = note;
  $('#lend-quick-what').hidden = !note;
  $('#lend-quick-name').value = '';
  $('#lend-quick-note').textContent = '';
  const form = $('#lend-quick-form');
  form.elements.date.max = form.elements.date.value = todayForLoan();
  form.elements.due.value = '';
  form.closest('details').open = false;
  drawQuickPeople();
  $('#lend-quick').showModal();
  if (!$('#lend-quick-people').children.length) $('#lend-quick-name').focus();
}
function drawQuickPeople() {
  const people = borrowersKnown(state.records, state.history).slice(0, quickPeople);
  $('#lend-quick-people').innerHTML = people
    .map(
      (p) =>
        '<button type="button" class="chip shelf-chip" data-who="' +
        esc(p.name) +
        '" aria-pressed="' +
        (borrowerKey(p.name) === borrowerKey(quickLend?.who || '')) +
        '">' +
        esc(p.name) +
        (p.out ? ' <span class="chip-count">' + p.out + ' out</span>' : '') +
        '</button>',
    )
    .join('');
  $('#lend-quick-people').hidden = !people.length;
  $('#lend-quick-new').textContent = people.length ? 'Or someone new' : 'Who is taking it?';
}
/** Saves the loan being made, due on `due` ('' for no date), lent on `date`. */
function saveQuickLend(due, date = todayForLoan()) {
  const typed = $('#lend-quick-name').value.trim(),
    who = typed || quickLend.who;
  if (!who) {
    $('#lend-quick-note').textContent = 'Say who is taking it first.';
    $('#lend-quick-name').focus();
    return;
  }
  const done = quickLend.then;
  if (!saveLoans(quickLend.ids, newLoan(who, date, due))) {
    $('#lend-quick-note').textContent =
      'That could not be saved. Check the dates: a loan cannot start in the future or be due before it starts.';
    return;
  }
  $('#lend-quick').close();
  quickLend = null;
  render();
  if (done) done();
}
$('#lend-quick-people').onclick = (e) => {
  const button = e.target.closest('[data-who]');
  if (!button || !quickLend) return;
  quickLend.who = button.dataset.who;
  $('#lend-quick-name').value = '';
  $('#lend-quick-note').textContent = '';
  drawQuickPeople();
};
$('#lend-quick-name').oninput = () => {
  // A name being typed is the one meant, not the person pressed before.
  if (quickLend && $('#lend-quick-name').value.trim() && quickLend.who) {
    quickLend.who = '';
    drawQuickPeople();
  }
};
$('#lend-quick-due').onclick = (e) => {
  const button = e.target.closest('[data-days]');
  if (!button || !quickLend) return;
  const days = Number(button.dataset.days);
  saveQuickLend(days ? dayAfter(todayForLoan(), days) : '');
};
$('#lend-quick-form').onsubmit = (e) => {
  e.preventDefault();
  if (!quickLend) return;
  const form = e.currentTarget;
  saveQuickLend(form.elements.due.value, form.elements.date.value);
};
// The names the library knows are offered wherever a borrower is typed.
document.addEventListener('focusin', (e) => {
  if (e.target?.getAttribute?.('list') !== 'borrower-names') return;
  $('#borrower-names').innerHTML = borrowersKnown(state.records, state.history)
    .map((p) => '<option value="' + esc(p.name) + '"></option>')
    .join('');
});

// ---- The people the library lends to ---------------------------------------------------------
/** The people on the Loans page: who has something now first, then who borrowed before. */
function drawLoanPeople() {
  const box = $('#loan-people');
  if (!box) return;
  const people = borrowersKnown(state.records, state.history).sort(
    (a, b) => (b.out > 0) - (a.out > 0),
  );
  box.hidden = !people.length;
  box.innerHTML = people.length
    ? '<h2>People</h2><div class="shelf-chips">' +
      people
        .slice(0, 24)
        .map(
          (p) =>
            '<button type="button" class="chip shelf-chip" data-borrower="' +
            esc(p.name) +
            '">' +
            esc(p.name) +
            ' <span class="chip-count">' +
            (p.out ? p.out + ' out' : 'nothing out') +
            '</span></button>',
        )
        .join('') +
      '</div>'
    : '';
}
$('#loan-people').onclick = (e) => {
  const button = e.target.closest('[data-borrower]');
  if (button) borrowerView(button.dataset.borrower);
};
/** One borrower's page: what they have, what they brought back, and a reminder to send. */
function borrowerView(name) {
  const today = todayForLoan(),
    story = borrowerStory(name, state.records, state.history, today),
    parent = typeof deviceIsParent !== 'function' || deviceIsParent();
  const row = (r) =>
    '<label><input type="checkbox" value="' +
    esc(r.id) +
    '"> ' +
    esc(copyCaption(r)) +
    ' · Lent ' +
    esc(r.loan.date) +
    ' · ' +
    (daysOverdue(r.loan, today) ? '<span class="tag overdue">Overdue</span> ' : '') +
    esc(loanTiming(r.loan, today)) +
    '</label>';
  openWorkbench(
    story.name,
    '<div class="borrower-page"><p class="borrower-line">' +
      esc(borrowerLine(story)) +
      '</p>' +
      (story.out.length
        ? '<h3>Has now</h3><form id="borrow-returns">' +
          story.out.map(row).join('') +
          '<button disabled>Return selected</button></form>' +
          '<h3>A reminder to send</h3><p class="small">The app sends nothing: copy the words and send them yourself.</p>' +
          '<textarea id="borrow-reminder" rows="5" aria-label="Reminder">' +
          esc(reminderText(story.name, story.out, today)) +
          '</textarea><p><button type="button" id="borrow-copy" class="chip">Copy the reminder</button> ' +
          '<button type="button" id="borrow-share" class="chip" hidden>Send it with…</button></p>' +
          '<p id="borrow-said" class="small" role="status"></p>'
        : '') +
      '<p class="borrower-lend"><button type="button" id="borrow-lend" class="chip">Lend ' +
      esc(story.name) +
      ' something</button></p>' +
      (story.back.length
        ? '<h3>Brought back</h3><ul class="borrower-back">' +
          story.back
            .slice(0, 30)
            .map(
              (s) =>
                '<li>' +
                copyLink(s.record) +
                '<small>' +
                esc(
                  s.from +
                    ' to ' +
                    s.to +
                    ' · ' +
                    (s.days < 1 ? 'the same day' : s.days + (s.days === 1 ? ' day' : ' days')),
                ) +
                '</small></li>',
            )
            .join('') +
          '</ul>' +
          (story.back.length > 30
            ? '<p class="small">and ' + (story.back.length - 30) + ' more before that.</p>'
            : '')
        : '') +
      '<details class="borrower-rename"><summary>Change the name</summary><form id="borrow-rename">' +
      '<label>Their name<input name="name" maxlength="120" list="borrower-names" autocomplete="off" value="' +
      esc(story.name) +
      '"></label><p class="small">Give the name of someone the library already knows and the two become one person.</p>' +
      '<button>Save the name</button></form></details></div>',
  );
  const returns = $('#borrow-returns');
  if (returns) {
    // Taking a copy back is a parent's: a kid's device shows the list and no more.
    for (const control of returns.querySelectorAll('input, button')) control.hidden = !parent;
    returns.onchange = () =>
      (returns.querySelector('button').disabled = !returns.querySelector(':checked'));
    returns.onsubmit = (e) => {
      e.preventDefault();
      const ids = [...returns.querySelectorAll(':checked')].map((c) => c.value);
      if (ids.length && saveLoans(ids, null)) {
        render();
        $('#loan-notice').textContent = ids.length + ' returned by ' + story.name + '.';
        borrowerView(story.name);
      }
    };
    const words = () => $('#borrow-reminder').value;
    $('#borrow-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(words());
        $('#borrow-said').textContent = 'Copied. Paste it into a message to ' + story.name + '.';
      } catch {
        $('#borrow-reminder').select();
        $('#borrow-said').textContent = 'Select the words and copy them.';
      }
    };
    if (navigator.share) {
      $('#borrow-share').hidden = false;
      $('#borrow-share').onclick = () => navigator.share({ text: words() }).catch(() => {});
    }
  }
  $('#borrow-lend').hidden = !parent;
  $('#borrow-lend').onclick = () => {
    workDialog.close();
    $('#loan-start').click();
    $('#checkout-form').elements.borrower.value = story.name;
  };
  $('.borrower-rename').hidden = !parent;
  $('#borrow-rename').onsubmit = (e) => {
    e.preventDefault();
    const to = e.currentTarget.elements.name.value.trim();
    if (!to) return e.currentTarget.elements.name.focus();
    // A name the library has for someone else is taken in the spelling it has.
    const others = borrowersKnown(state.records, state.history).filter(
        (p) => borrowerKey(p.name) !== borrowerKey(story.name),
      ),
      name = borrowerSpelling(to, others),
      next = withBorrowerRenamed(state, story.name, name);
    if (!next) return workDialog.close();
    if (commit(next)) {
      render();
      toast(story.name + ' is now ' + name + '.');
      borrowerView(name);
    }
  };
  const backList = $('#work-body .borrower-back');
  if (backList)
    backList.onclick = (e) => {
      const id = e.target.closest('[data-copy]')?.dataset.copy;
      if (id) {
        workDialog.close();
        detail(id);
      }
    };
}
