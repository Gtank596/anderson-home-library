'use strict';
// Out on loan, as cards: each loan with its cover, who has it, and a pill that says how it
// stands against its due date. The due date moves with one press ("Two more weeks"), and
// each person who has something out has a reminder ready to copy.
//
// drawLoans() (notebook.js) draws the page with loanCard(); lending.js lists the people.

/**
 * How a loan stands against its due date: { tone, words }. The tone is 'late', 'soon'
 * (due within three days), 'fine' or 'open' (no due date). `words` turns a day into
 * "2 December".
 */
function dueStanding(loan, today, words = loanDayWords) {
  if (!loan?.due) return { tone: 'open', words: 'No due date' };
  const left = daysBetween(today, loan.due);
  if (left < 0) return { tone: 'late', words: (left === -1 ? '1 day' : -left + ' days') + ' late' };
  if (left === 0) return { tone: 'soon', words: 'Due today' };
  if (left === 1) return { tone: 'soon', words: 'Due tomorrow' };
  if (left <= 3) return { tone: 'soon', words: 'Due in ' + left + ' days' };
  return { tone: 'fine', words: 'Due ' + words(loan.due) };
}
/**
 * The due date that giving a loan more time comes to: so many days after its due date
 * when that is still ahead, and after today when it has passed or there was none.
 */
function dueLater(loan, today, days = 14) {
  return dayAfter(loan.due && loan.due > today ? loan.due : today, days);
}
/** "Lent today", "Out 1 day", "Out 12 days". */
function loanOutWords(loan, today) {
  const out = daysBetween(loan.date, today);
  return out <= 0 ? 'Lent today' : 'Out ' + out + (out === 1 ? ' day' : ' days');
}
// The loan whose due date is being picked by hand, if any.
let loanPicking = '';
/** One loan as a card. `picking` shows the date box in place of the buttons. */
function loanCard(r, today, picking = false, words = loanDayWords) {
  const id = esc(r.id),
    title = copyTitle(r),
    standing = dueStanding(r.loan, today, words),
    button = (name, label, main = false) =>
      '<button type="button" class="chip' +
      (main ? ' bookcase-done' : '') +
      '" data-' +
      name +
      '="' +
      id +
      '">' +
      label +
      '</button>';
  return (
    '<li class="loan-card" data-tone="' +
    standing.tone +
    '"><button type="button" class="loan-cover" data-copy="' +
    id +
    '" aria-label="' +
    esc('Open ' + title) +
    '">' +
    coverTile(r) +
    '</button><div class="loan-text"><h3><button type="button" class="copy-link" data-copy="' +
    id +
    '">' +
    esc(title) +
    '</button></h3><p class="loan-who">With <button type="button" class="copy-link" data-borrower="' +
    esc(r.loan.borrower) +
    '">' +
    esc(r.loan.borrower) +
    '</button> since ' +
    esc(validLoanDate(r.loan.date) ? words(r.loan.date) : r.loan.date) +
    '</p><p class="loan-timing"><span class="due-pill" data-tone="' +
    standing.tone +
    '">' +
    esc(standing.words) +
    '</span> <span>' +
    esc(loanOutWords(r.loan, today)) +
    '</span></p></div>' +
    (picking
      ? '<div class="loan-actions loan-pick"><label class="due-edit">Due back<input type="date" data-due="' +
        id +
        '" min="' +
        esc(r.loan.date) +
        '" value="' +
        esc(r.loan.due || '') +
        '"></label>' +
        (r.loan.due ? button('no-due', 'No due date') : '') +
        button('pick', 'Cancel') +
        '</div>'
      : '<div class="loan-actions">' +
        button('return', 'Returned', true) +
        button('later', 'Two more weeks') +
        button('pick', 'Pick a date') +
        '</div>') +
    '</li>'
  );
}
/** Gives a loan two more weeks. Says the new day, or '' when it could not be saved. */
function giveMoreTime(id, days = 14) {
  const copy = state.records.find((r) => r.id === id);
  if (!copy?.loan) return '';
  const due = dueLater(copy.loan, todayForLoan(), days);
  return saveDue(id, due) ? due : '';
}

// ---- The people, each with a reminder ---------------------------------------------------------
/** "2 out · 1 overdue", or "Nothing out · 5 borrowed in all". */
function personLine(person, late) {
  return person.out
    ? person.out + ' out' + (late ? ' · ' + late + ' overdue' : '')
    : 'Nothing out · ' + person.times + ' borrowed in all';
}
/** Everyone the library has lent to, as rows: those with something out first, the late leading. */
function peopleRows(records, history, today) {
  const late = new Map();
  for (const r of records)
    if (r.loan && !r.historicalOnly && daysOverdue(r.loan, today)) {
      const key = borrowerKey(r.loan.borrower);
      late.set(key, (late.get(key) || 0) + 1);
    }
  return borrowersKnown(records, history)
    .map((p) => ({ ...p, late: late.get(borrowerKey(p.name)) || 0 }))
    .sort((a, b) => b.late - a.late || (b.out > 0) - (a.out > 0));
}
/** Wires the reminder of a dialog: its words, the button that copies them, the one that shares. */
function wireReminder(name) {
  const words = () => $('#borrow-reminder').value;
  $('#borrow-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(words());
      $('#borrow-said').textContent = 'Copied. Paste it into a message to ' + name + '.';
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
const reminderBox = (name, out, today) =>
  '<p class="small">The app sends nothing: copy the words and send them yourself.</p>' +
  '<textarea id="borrow-reminder" rows="5" aria-label="Reminder">' +
  esc(reminderText(name, out, today)) +
  '</textarea><p><button type="button" id="borrow-copy" class="chip bookcase-done">Copy the reminder</button> ' +
  '<button type="button" id="borrow-share" class="chip" hidden>Send it with…</button></p>' +
  '<p id="borrow-said" class="small" role="status"></p>';
/** The reminder for one person, written and ready to copy. */
function openReminder(name) {
  const today = todayForLoan(),
    story = borrowerStory(name, state.records, state.history, today);
  if (!story.out.length) return borrowerView(name);
  openWorkbench(
    'A reminder for ' + story.name,
    '<div class="borrower-page"><p class="borrower-line">' +
      esc(borrowerLine(story)) +
      '</p>' +
      reminderBox(story.name, story.out, today) +
      '<p><button type="button" id="borrow-all" class="chip">Everything about ' +
      esc(story.name) +
      '</button></p></div>',
  );
  wireReminder(story.name);
  $('#borrow-all').onclick = () => borrowerView(story.name);
}
