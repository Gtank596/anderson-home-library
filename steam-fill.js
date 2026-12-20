'use strict';
// Filling in a collection of games from Steam, by pasting.
//
// Steam's website has a page that lists everything an account owns with the day it was
// got: Account details, then "View licenses and product key activations". Its text, copied
// and pasted here, gives each game the day it was got, and shows what the account owns that
// is not in the collection yet. Nothing is sent anywhere, and no password or key is asked
// for: the text is read on this device.

const steamMonths = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
/** A cell of the page that is a day, as YYYY-MM-DD: "17 Dec, 2023", "Dec 17, 2023", "Dec 17". */
function steamDay(cell, year) {
  const found =
    /^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?(?:\s+(\d{4}))?$/.exec(cell) ||
    /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?$/.exec(cell);
  if (!found) return '';
  const [day, word] = /^\d/.test(found[1]) ? [found[1], found[2]] : [found[2], found[1]],
    month = steamMonths.indexOf(word.slice(0, 3).toLowerCase()) + 1;
  if (!month || Number(day) < 1 || Number(day) > 31) return '';
  return (
    String(found[3] || year) +
    '-' +
    String(month).padStart(2, '0') +
    '-' +
    String(day).padStart(2, '0')
  );
}
// What stands in the page's other columns, and is not the name of anything owned.
const notAName =
  /^(remove|date|item|acquisition method|steam store|complimentary|retail|gift\/guest pass|gift|guest pass|steam community|in-game store|steam family|family sharing|free)$/i;
/**
 * The licences in the pasted text of Steam's licences page: [{ date, name }]. Each begins
 * at a cell that is a day; the first cell after it that is neither a column's own word nor
 * "Remove" is its name. `year` is this year, for the days the page writes without one.
 */
function parseSteamLicences(text, year = new Date().getFullYear()) {
  const licences = [];
  let row = null;
  for (const cell of String(text || '')
    .split(/[\t\r\n]+/)
    .map((c) => c.replace(/\s+/g, ' ').trim())
    .filter(Boolean)) {
    const date = steamDay(cell, year);
    if (date) {
      row = { date, name: '' };
      licences.push(row);
    } else if (row && !row.name && !notAName.test(cell))
      row.name = cell.replace(/[®™©]/g, '').trim();
  }
  return licences.filter((l) => l.name);
}
// Words a licence adds to a game's name without making it another game.
const steamEditionWords = new Set(
  'retail edition standard digital pack package bundle free gift key steam limited promotional promo row ww pc base game launch preorder purchase'.split(
    ' ',
  ),
);
/** How well a licence names a game: 2 its very name, 1 its name with a shop's words after it, 0 not. */
function licenceNames(licence, title) {
  const a = titleWords(licence),
    b = titleWords(title);
  if (!a.length || !b.length || !b.every((word, i) => a[i] === word)) return 0;
  if (a.length === b.length) return 2;
  return a.slice(b.length).every((word) => steamEditionWords.has(word)) ? 1 : 0;
}
/**
 * Which games the licences are for. { fills, others }: `fills` gives each game matched its
 * earliest day, [{ id, title, date, has }], where `has` is the day it already carries;
 * `others` are the licences that name no game here, the newest first.
 */
function matchLicences(licences, games) {
  const days = new Map(),
    others = [];
  for (const licence of licences) {
    const scored = games
        .map((game) => [licenceNames(licence.name, game.data.Title), game])
        .filter(([score]) => score),
      best = Math.max(0, ...scored.map(([score]) => score)),
      // Of several it could be, the one with the longest name is the one it names most fully.
      game = scored
        .filter(([score]) => score === best)
        .map(([, g]) => g)
        .sort((x, y) => String(y.data.Title).length - String(x.data.Title).length)[0];
    if (!game) others.push(licence);
    else if (!days.has(game.id) || licence.date < days.get(game.id))
      days.set(game.id, licence.date);
  }
  return {
    fills: games
      .filter((game) => days.has(game.id))
      .map((game) => ({
        id: game.id,
        title: game.data.Title,
        date: days.get(game.id),
        has: game.data.acquired || '',
      })),
    others: others.sort((x, y) => y.date.localeCompare(x.date)),
  };
}
/** Saves the days onto the games: those with none, or all of them when `replace`. Returns how many. */
function fillSteamDays(fills, replace = false) {
  const next = structuredClone(state),
    at = new Date().toISOString(),
    byId = new Map(next.records.map((r) => [r.id, r]));
  let filled = 0;
  for (const { id, date } of fills) {
    const game = byId.get(id);
    if (!game || game.deleted || game.data.acquired === date) continue;
    if (game.data.acquired && !replace) continue;
    game.data.acquired = date;
    next.history.push({ id, action: 'edit item', at });
    filled++;
  }
  if (!filled) return 0;
  const words = filled + (filled === 1 ? ' game' : ' games');
  return commit(next, 'days got for ' + words, words + ' given the day they were got.')
    ? filled
    : 0;
}
/** Adds licences as games of a collection: their name, the day, and Steam as where they are. */
function addSteamGames(schema, licences) {
  if (!licences.length) return 0;
  const next = structuredClone(state),
    at = new Date().toISOString(),
    has = (id) => schema.fields.some((f) => f.id === id);
  for (const { name, date } of licences) {
    const data = { Title: name };
    if (has('acquired')) data.acquired = date;
    if (schema.fields.find((f) => f.id === 'platform')?.choices.includes('Steam'))
      data.platform = 'Steam';
    const game = {
      id: 'item-' + crypto.randomUUID(),
      collectionId: schema.id,
      deleted: false,
      data,
    };
    next.records.push(game);
    next.history.push({ id: game.id, action: 'add item', at });
  }
  const words = licences.length + (licences.length === 1 ? ' game' : ' games');
  return commit(next, 'addition of ' + words, words + ' added.') ? licences.length : 0;
}
/** Whether a collection can be filled in this way: games, with a field for the day got. */
const takesSteamDays = (schema) =>
  !!schema &&
  schema.icon === 'game' &&
  schema.fields.some((f) => f.id === 'acquired' && f.type === 'date' && !f.hidden);

// ---- The page ---------------------------------------------------------------------------------------
function openSteamFill(schema) {
  openWorkbench(
    'Fill in from Steam',
    '<p>On a computer, open Steam&rsquo;s website and sign in. Go to <strong>Account details</strong>, then <strong>View licenses and product key activations</strong>. Select the whole page, copy it, and paste it below.</p>' +
      '<p class="small">Nothing is sent anywhere, and no password is asked for: the text is read on this device.</p>' +
      '<label>The copied page<textarea id="steam-paste" rows="6" spellcheck="false" placeholder="Dec 17, 2026&#9;Subnautica&#9;Steam Store"></textarea></label>' +
      '<div id="steam-found" aria-live="polite"></div>',
  );
  let found = null;
  const games = () => lendable().filter((r) => r.collectionId === schema.id),
    draw = () => {
      const licences = parseSteamLicences($('#steam-paste').value),
        box = $('#steam-found');
      if (!licences.length) {
        found = null;
        box.innerHTML = $('#steam-paste').value.trim()
          ? '<p>No licences were found in that text. Copy the whole licences page and paste it again.</p>'
          : '';
        return;
      }
      found = matchLicences(licences, games());
      const empty = found.fills.filter((f) => !f.has),
        differ = found.fills.filter((f) => f.has && f.has !== f.date);
      box.innerHTML =
        '<p><strong>' +
        licences.length +
        ' licences read.</strong> ' +
        found.fills.length +
        ' are for games here.</p>' +
        (empty.length
          ? '<button type="button" class="chip bookcase-done" data-fill>Give ' +
            empty.length +
            (empty.length === 1 ? ' game its day' : ' games their day') +
            '</button>'
          : '<p class="small">Every game matched already has its day.</p>') +
        (differ.length
          ? ' <button type="button" class="chip" data-fill="all">Also replace ' +
            differ.length +
            ' that differ</button>'
          : '') +
        (empty.length
          ? '<ul class="tidy-list">' +
            empty
              .slice(0, 8)
              .map(
                (f) =>
                  '<li class="tidy-row"><div>' +
                  esc(f.title) +
                  '<small>' +
                  esc(f.date) +
                  '</small></div></li>',
              )
              .join('') +
            '</ul>' +
            (empty.length > 8 ? '<p class="small">And ' + (empty.length - 8) + ' more.</p>' : '')
          : '') +
        (found.others.length
          ? '<details class="steam-others"><summary>' +
            found.others.length +
            ' licences are for nothing in ' +
            esc(schema.name) +
            '</summary><p class="small">Many are add-ons, bundles and tools. Tick the ones that are games to add them.</p>' +
            found.others
              .map(
                (l, i) =>
                  '<label class="steam-other"><input type="checkbox" data-other="' +
                  i +
                  '"> ' +
                  esc(l.name) +
                  ' <small>' +
                  esc(l.date) +
                  '</small></label>',
              )
              .join('') +
            '<button type="button" class="chip" data-add>Add the ticked as games</button></details>'
          : '');
    };
  $('#steam-paste').oninput = draw;
  $('#steam-found').onclick = (e) => {
    const d = e.target.closest('button')?.dataset;
    if (!d || !found) return;
    if (d.fill !== undefined) fillSteamDays(found.fills, d.fill === 'all');
    else if (d.add !== undefined) {
      const ticked = [...$('#steam-found').querySelectorAll('[data-other]:checked')].map(
        (box) => found.others[Number(box.dataset.other)],
      );
      if (!ticked.length) return toast('Tick the ones to add first.');
      addSteamGames(schema, ticked);
    } else return;
    render();
    draw();
  };
}
