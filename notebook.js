'use strict';
function todayForLoan() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}
function homeShelf(r) {
  if (r.collectionId) {
    if (r.data.location) return r.data.location;
    const location = catalogSchema(r.collectionId)?.fields.find(
      (f) =>
        !f.hidden &&
        /^(?:storage location|stored at|shelf(?: code)?|cabinet|location)$/i.test(f.label) &&
        r.data[f.id],
    );
    return location ? String(r.data[location.id]) : 'Location unrecorded';
  }
  return (
    [r.data['Shelf Area'], r.data['Shelf Code']].filter(Boolean).join(' · ') || 'Shelf unrecorded'
  );
}
function saveLoans(ids, loan) {
  const next = structuredClone(state),
    selected = new Set(ids);
  const copies = next.records.filter((r) => selected.has(r.id));
  if (!copies.length || copies.length !== selected.size) return false;
  if (copies.some((r) => r.historicalOnly || (loan ? r.loan || r.deleted : !r.loan))) return false;
  if (loan && (!loan.borrower.trim() || !validLoanDate(loan.date) || loan.date > todayForLoan()))
    return false;
  if (loan?.due !== undefined && (!validLoanDate(loan.due) || loan.due < loan.date)) return false;
  // A puzzle with pieces missing is lent only once that has been said (puzzle-log.js).
  if (loan && typeof puzzleLendWarning === 'function') {
    const warning = puzzleLendWarning(copies);
    if (warning && !confirm(warning)) return false;
  }
  // A name the library already knows keeps the spelling it has (lending.js).
  if (loan && typeof borrowerSpelling === 'function')
    loan = {
      ...loan,
      borrower: borrowerSpelling(loan.borrower, borrowersKnown(state.records, state.history)),
    };
  const at = new Date().toISOString();
  for (const copy of copies) {
    next.history.push({
      id: copy.id,
      action: loan ? 'lend' : 'return',
      at,
      before: copy.loan || null,
      after: loan,
    });
    copy.loan = loan;
  }
  const count = copies.length + ' ' + (copies.length === 1 ? 'copy' : 'copies');
  // Both a loan and a return can be undone; the message says where a returned book goes.
  return commit(
    next,
    loan ? 'loan of ' + count + ' to ' + loan.borrower : 'return of ' + count,
    loan
      ? count + ' lent to ' + loan.borrower + '.'
      : copies.length === 1
        ? 'Returned. Reshelve at ' + homeShelf(copies[0]) + '.'
        : count + ' returned.',
  );
}
function setupLoan(copy) {
  const region = $('#loan-controls');
  if (copy.historicalOnly || (copy.deleted && !copy.loan)) return;
  const location = homeShelf(copy);
  if (!['Location unrecorded', 'Shelf unrecorded'].includes(location)) {
    const check = document.createElement('button');
    check.type = 'button';
    check.textContent = 'Check this shelf · ' + location;
    check.onclick = () => {
      $('#detail').close();
      shelfInventory(location);
    };
    region.after(check);
  }
  if (copy.loan) {
    region.innerHTML =
      '<h3>Out on loan</h3><p>' +
      esc(copy.loan.borrower) +
      ' · lent ' +
      esc(copy.loan.date) +
      ' · ' +
      esc(loanTiming(copy.loan, todayForLoan())) +
      '</p><button id="detail-return">Mark returned</button>';
    if ($('#remove-copy')) $('#remove-copy').disabled = true;
    $('#detail-return').onclick = () => returnCopy(copy.id, true);
    return;
  }
  // Who, then when it is due back: two presses (lending.js).
  region.innerHTML =
    '<button type="button" id="detail-lend" class="chip lend-button"><svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-loans"></use></svg> Lend this copy</button>';
  $('#detail-lend').onclick = () => openQuickLend([copy.id], () => detail(copy.id));
}
/** A loan record; the due date is kept only when one was given. */
function newLoan(borrower, date, due) {
  return { borrower, date, ...(due ? { due } : {}) };
}
/** Sets, changes or clears the due date of a copy that is out on loan. */
function saveDue(id, due) {
  const next = structuredClone(state);
  const copy = next.records.find((r) => r.id === id);
  if (!copy?.loan || (due && (!validLoanDate(due) || due < copy.loan.date))) return false;
  const before = copy.loan;
  copy.loan = newLoan(before.borrower, before.date, due);
  next.history.push({
    id,
    action: 'loan due date',
    at: new Date().toISOString(),
    before,
    after: copy.loan,
  });
  return commit(next);
}
/** The mark on the Loans tab in the bottom bar: how many loans are overdue. */
function drawLoanHint() {
  const today = todayForLoan();
  const late = state.records.filter(
    (r) => r.loan && !r.historicalOnly && daysOverdue(r.loan, today),
  ).length;
  const badge = $('#loans-badge');
  if (!badge) return;
  badge.hidden = !late;
  badge.innerHTML = late ? late + '<span class="visually-hidden"> overdue</span>' : '';
}
function returnCopy(id, inDetail) {
  if (!saveLoans([id], null)) return;
  const copy = state.records.find((r) => r.id === id);
  const msg =
    copy.data.location || copy.data['Shelf Code'] || copy.data['Shelf Area']
      ? 'Returned. Reshelve at ' + homeShelf(copy) + '.'
      : 'Returned. This copy has no recorded shelf.';
  render();
  $('#loan-notice').textContent = msg;
  if (inDetail) {
    detail(id);
    const p = document.createElement('p');
    p.setAttribute('role', 'status');
    p.textContent = msg;
    $('#loan-controls').prepend(p);
  }
}
function drawLoans() {
  const mixed = state.records.some((r) => r.collectionId && !r.deleted);
  const caption = mixed ? 'Lend items' : 'Lend books';
  const start = $('#loan-start');
  start.querySelector('span').textContent = caption;
  start.setAttribute('aria-label', caption);
  start.title = caption;
  $('#checkout-heading').textContent = caption;
  const today = todayForLoan();
  const loans = state.records.filter((r) => r.loan && !r.historicalOnly).sort(loanOrder(today));
  const late = loans.filter((r) => daysOverdue(r.loan, today)).length;
  $('#loan-summary').textContent = loans.length
    ? loans.length +
      (loans.length === 1 ? ' copy' : ' copies') +
      ' out' +
      (late ? ' · ' + late + ' overdue' : '') +
      '. Overdue first, then by due date, then longest out.'
    : '';
  if (!loans.some((r) => r.id === loanPicking)) loanPicking = '';
  $('#loan-list').innerHTML =
    loans.map((r) => loanCard(r, today, r.id === loanPicking)).join('') ||
    '<li class="loan-none">' +
      (mixed ? 'All items are checked in.' : 'All books are checked in.') +
      '</li>';
  if (typeof drawLoanPeople === 'function') drawLoanPeople();
}
$('#loan-list').onchange = (e) => {
  const input = e.target.closest('input[data-due]');
  if (!input) return;
  if (saveDue(input.dataset.due, input.value)) {
    loanPicking = '';
    render();
    $('#loan-notice').textContent = input.value
      ? 'Due back ' + loanDayWords(input.value) + '.'
      : 'Due date removed.';
  } else {
    $('#loan-notice').textContent = 'Choose a due date on or after the day it was lent.';
    drawLoans();
  }
};
$('#loan-list').onclick = (e) => {
  const button = e.target.closest('button'),
    d = button?.dataset;
  if (!d) return;
  if (d.borrower) borrowerView(d.borrower);
  else if (d.return) returnCopy(d.return, false);
  else if (d.copy) detail(d.copy);
  else if (d.later) {
    const due = giveMoreTime(d.later);
    if (!due) return;
    render();
    $('#loan-notice').textContent = 'Two more weeks: due back ' + loanDayWords(due) + '.';
  } else if (d.noDue) {
    if (!saveDue(d.noDue, '')) return;
    loanPicking = '';
    render();
    $('#loan-notice').textContent = 'Due date removed.';
  } else if (d.pick) {
    // The same button opens the date box and, as Cancel, puts it away.
    loanPicking = loanPicking === d.pick ? '' : d.pick;
    drawLoans();
    $('#loan-list').querySelector('input[data-due]')?.focus();
  }
};
/** Opens the wish form: for a wish there is, or a new one. `preset` may name a collection. */
function editWish(id, preset = {}) {
  const item = (state.wishes || []).find((w) => w.id === id),
    form = $('#wish-form');
  $('#wish-heading').textContent = item ? 'Edit wish' : 'Add a wish';
  form.reset();
  // What it is: a book, or something from one of the other collections.
  const sets = catalogSchemas(state.collections),
    kind = form.elements.kind;
  kind.innerHTML =
    '<option value="">A book</option>' +
    sets.map((s) => '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>').join('');
  kind.value = item ? item.collectionId || '' : preset.collectionId || '';
  if (kind.selectedIndex < 0) kind.value = '';
  kind.closest('label').hidden = !sets.length;
  kind.onchange = () => {
    const other = !!kind.value;
    form.elements.edition.closest('label').hidden = other;
    form.elements.isbn.closest('label').hidden = other;
    $('#wish-maker').textContent = other ? 'Who makes it (optional)' : 'Author (optional)';
  };
  kind.onchange();
  form.elements.isbn.setCustomValidity('');
  form.elements.isbn.oninput = () => form.elements.isbn.setCustomValidity('');
  for (const key of ['title', 'author', 'edition', 'reason', 'isbn'])
    form.elements[key].value = item?.[key] || '';
  // Who wants it, and whether it is at the top of the list (see the wish list in shop.js).
  form.elements.wanter.value = item?.wanter || (typeof wishFor === 'string' ? wishFor : '');
  form.elements.top.checked = !!item?.top;
  if (!item && !preset.collectionId && view === 'store') {
    form.elements.title.value = $('#store-title').value.trim();
    form.elements.author.value = $('#store-author').value.trim();
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    const fields = Object.fromEntries(
      ['title', 'author', 'edition', 'reason', 'isbn'].map((k) => [
        k,
        form.elements[k].value.trim(),
      ]),
    );
    if (kind.value) fields.edition = fields.isbn = '';
    if (fields.isbn && !canonicalISBN(fields.isbn)) {
      form.elements.isbn.setCustomValidity('Enter a valid ISBN or leave this blank.');
      form.elements.isbn.reportValidity();
      return;
    }
    fields.isbn = canonicalISBN(fields.isbn);
    if (!fields.title) {
      form.elements.title.focus();
      return;
    }
    const next = structuredClone(state);
    const wish = {
      ...item,
      ...fields,
      id: item?.id || crypto.randomUUID(),
      found: item?.found || false,
    };
    const wanter = form.elements.wanter.value.trim();
    if (wanter) wish.wanter = wanter;
    else delete wish.wanter;
    if (form.elements.top.checked) wish.top = true;
    else delete wish.top;
    if (kind.value) wish.collectionId = kind.value;
    else {
      delete wish.collectionId;
      delete wish.barcode;
    }
    next.wishes = mergeImportedWishes(next.wishes, [wish]);
    if (commit(next)) {
      $('#wish-dialog').close();
      render();
      if (typeof toast === 'function') toast(item ? 'Wish saved.' : 'Added to the wish list.');
    }
  };
  $('#wish-dialog').showModal();
}
const checkoutIds = new Set();
function checkoutLabel(copy) {
  if (copy.collectionId)
    return [
      catalogSchema(copy.collectionId).name,
      copy.data.Title,
      homeShelf(copy),
      copy.id,
      ...Object.values(copy.data),
    ].join(' · ');
  return [
    copy.data.Title,
    copy.data.Author,
    binding(copy.data),
    homeShelf(copy),
    copy.data['Edition / Cover'],
  ]
    .filter(Boolean)
    .join(' · ');
}
function checkoutChoices() {
  const words = bookstoreWords($('#checkout-query').value);
  const available = lendable().filter((r) => !r.loan);
  const matches = available
    .filter((r) => {
      const text = norm(
        checkoutLabel(r) + ' ' + (r.data.ISBN || '') + ' ' + canonicalISBN(r.data.ISBN),
      );
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) =>
      String(a.data.Title).localeCompare(String(b.data.Title), undefined, { numeric: true }),
    );
  $('#checkout-choices').innerHTML =
    matches
      .map(
        (r) =>
          '<label class="checkout-choice"><input type="checkbox" value="' +
          esc(r.id) +
          '"' +
          (checkoutIds.has(r.id) ? ' checked' : '') +
          '><span><strong>' +
          esc(r.data.Title) +
          '</strong><small>' +
          esc(
            [
              r.data.Author,
              r.collectionId
                ? catalogSchema(r.collectionId).name + ' / ' + r.id.slice(-8)
                : binding(r.data),
              homeShelf(r),
              r.data['Edition / Cover'],
            ]
              .filter(Boolean)
              .join(' · '),
          ) +
          '</small></span></label>',
      )
      .join('') || '<p>No available copies match this search.</p>';
}
function checkoutSummary() {
  const selected = state.records.filter((r) => checkoutIds.has(r.id));
  $('#checkout-selection').textContent =
    selected.length + ' ' + (selected.length === 1 ? 'copy' : 'copies') + ' selected';
  $('#checkout-selected').innerHTML = selected
    .map(
      (r) =>
        '<button type="button" data-remove="' +
        esc(r.id) +
        '" aria-label="' +
        esc('Remove ' + checkoutLabel(r)) +
        '">' +
        esc(
          [
            r.data.Title,
            r.collectionId
              ? catalogSchema(r.collectionId).name + ' / ' + r.id.slice(-8)
              : binding(r.data),
            r.collectionId ? r.data.location : r.data['Shelf Code'],
          ]
            .filter(Boolean)
            .join(' · '),
        ) +
        ' ×</button>',
    )
    .join(' ');
  $('#checkout-save').disabled = !selected.length;
  $('#checkout-save').textContent =
    selected.length > 1 ? 'Save ' + selected.length + ' loans' : 'Save loan';
}
$('#loan-start').onclick = () => {
  checkoutIds.clear();
  const form = $('#checkout-form');
  form.reset();
  form.elements.date.max = form.elements.date.value = todayForLoan();
  $('#checkout-message').textContent = '';
  checkoutChoices();
  checkoutSummary();
  $('#checkout-dialog').showModal();
  $('#checkout-query').focus();
};
$('#checkout-query').oninput = checkoutChoices;
$('#checkout-choices').onchange = (e) => {
  const box = e.target.closest('input[type=checkbox]');
  if (!box) return;
  if (box.checked) checkoutIds.add(box.value);
  else checkoutIds.delete(box.value);
  checkoutSummary();
};
$('#checkout-selected').onclick = (e) => {
  const button = e.target.closest('[data-remove]');
  if (!button) return;
  checkoutIds.delete(button.dataset.remove);
  checkoutChoices();
  checkoutSummary();
};
$('#checkout-form').onsubmit = (e) => {
  e.preventDefault();
  const form = e.currentTarget,
    borrower = form.elements.borrower.value.trim(),
    date = form.elements.date.value,
    due = form.elements.due.value;
  if (!borrower) {
    form.elements.borrower.focus();
    return;
  }
  const count = checkoutIds.size;
  if (!saveLoans(checkoutIds, newLoan(borrower, date, due))) {
    $('#checkout-message').textContent =
      'Could not save this checkout. Review the available copies and try again.';
    const available = new Set(
      lendable()
        .filter((r) => !r.loan)
        .map((r) => r.id),
    );
    for (const id of checkoutIds) if (!available.has(id)) checkoutIds.delete(id);
    checkoutChoices();
    checkoutSummary();
    return;
  }
  $('#checkout-dialog').close();
  checkoutIds.clear();
  render();
  $('#loan-notice').textContent =
    count + ' ' + (count === 1 ? 'copy' : 'copies') + ' lent to ' + borrower + '.';
};
