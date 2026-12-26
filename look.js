'use strict';
// How the library looks to each reader, and what their home page shows.
//
// A reader chooses a light or dark theme, an accent colour, a text size, and which
// panels of the home page appear and in what order. The choices belong to the reader a
// device is set to (see the Profile page), or to the family when it has none, and are
// shared, so a reader's look follows them to every device set to their name.
//
// The look is put on the page as three attributes of the <html> element, which the
// stylesheets read: data-theme, data-accent and data-size.

const lookDefaults = {
  theme: 'dark',
  accent: 'violet',
  size: 'normal',
  palette: 'none',
  heads: 'serif',
  density: 'comfortable',
};
// The themes offered, each over the light or the dark one: [palette, theme, name]. An app
// from before the palettes shows the theme a palette stands on.
const themeChoices = [
  ['none', 'dark', 'Dark'],
  ['none', 'light', 'Light'],
  ['paper', 'light', 'Paper'],
  ['sepia', 'dark', 'Sepia'],
  ['forest', 'dark', 'Forest'],
  ['midnight', 'dark', 'Midnight'],
  ['auto', 'dark', 'Day and night'],
];
// The colour the browser's own bars take with each.
const themeBarColours = {
  dark: '#14151b',
  light: '#f6f4fa',
  paper: '#f5efe2',
  sepia: '#1c1814',
  forest: '#111a16',
  midnight: '#0d1220',
};
const lookNames = {
  heads: { serif: 'Serif', sans: 'Sans', typed: 'Typewriter' },
  density: { comfortable: 'Comfortable', compact: 'Compact' },
  theme: { dark: 'Dark', light: 'Light' },
  accent: {
    violet: 'Violet',
    blue: 'Blue',
    teal: 'Teal',
    green: 'Green',
    amber: 'Amber',
    rose: 'Rose',
  },
  size: { small: 'Small', normal: 'Normal', large: 'Large', larger: 'Larger' },
};
/** What a reader has chosen, if anything: their entry in the library's profiles. */
function profileOf(reader = bookmarkReader()) {
  return (state.profiles || []).find((p) => p.reader === reader) || null;
}
/** A reader's theme, accent and text size, with the usual ones where they chose nothing. */
function lookFor(reader = bookmarkReader()) {
  const profile = profileOf(reader) || {};
  return Object.fromEntries(
    Object.keys(lookDefaults).map((key) => [
      key,
      lookChoices[key].includes(profile[key]) ? profile[key] : lookDefaults[key],
    ]),
  );
}
/**
 * The home page's panels for a reader, in their order: [{ name, shown }]. A panel the
 * reader never placed keeps its usual position after the ones they did.
 */
function homeLayout(reader = bookmarkReader()) {
  const profile = profileOf(reader) || {},
    names = Object.keys(homePanelNames),
    placed = (profile.order || []).filter((n, i, all) => names.includes(n) && all.indexOf(n) === i),
    hidden = new Set(profile.hide || []);
  return [...placed, ...names.filter((n) => !placed.includes(n))].map((name) => ({
    name,
    shown: !hidden.has(name),
  }));
}
/** Saves changes to a reader's choices. A profile with nothing chosen is not kept. */
function saveProfile(changes, reader = bookmarkReader()) {
  const next = structuredClone(state),
    old = profileOf(reader) || {},
    profile = { ...old, ...changes, id: 'reader:' + reader, reader };
  for (const key of Object.keys(lookDefaults))
    if (profile[key] === lookDefaults[key]) delete profile[key];
  for (const key of ['hide', 'order', 'filterOrder', 'filterHide', 'bar'])
    if (!profile[key]?.length) delete profile[key];
  if (profile.view === 'cards') delete profile.view;
  if (!profile.face) delete profile.face;
  // What a reader loves, pinned and wrote (personal.js): nothing is kept of an empty one.
  for (const key of ['favourites', 'pins']) if (!profile[key]?.length) delete profile[key];
  for (const key of ['line', 'facePhoto']) if (!profile[key]) delete profile[key];
  if (!Number.isInteger(profile.faceColour)) delete profile.faceColour;
  next.profiles = (next.profiles || []).filter((p) => p.reader !== reader);
  if (Object.keys(profile).length > 2) next.profiles.push(profile);
  if (!next.profiles.length) delete next.profiles;
  if (JSON.stringify(next.profiles) === JSON.stringify(state.profiles)) return false;
  return commit(next);
}
/** Puts this device's reader's look on the page. */
function applyLook() {
  const root = document.documentElement;
  if (!root) return;
  // The sign-in screen keeps the usual look: nobody's choices are known there yet.
  const look = shownLook(appLocked ? lookDefaults : lookFor());
  for (const [key, value] of Object.entries(look)) root.dataset[key] = value;
  const colour = document.querySelector('meta[name="theme-color"]');
  if (colour)
    colour.setAttribute(
      'content',
      themeBarColours[look.palette] || themeBarColours[look.theme] || themeBarColours.dark,
    );
}
/**
 * A look as the page shows it. "Day and night" is light or dark as the device is; a theme
 * of its own always stands on the light or dark one it was made for.
 */
function shownLook(look, dark = devicePrefersDark()) {
  if (look.palette === 'auto') return { ...look, theme: dark ? 'dark' : 'light', palette: 'none' };
  const made = themeChoices.find(([palette]) => palette === look.palette && palette !== 'none');
  return made ? { ...look, theme: made[1] } : look;
}
/** Whether the device itself is set to dark just now. */
function devicePrefersDark() {
  return typeof matchMedia === 'function'
    ? matchMedia('(prefers-color-scheme: dark)').matches
    : true;
}
// When the device goes from day to night, a look that follows it goes too.
if (typeof matchMedia === 'function')
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyLook());

// ---- Choosing (the Profile page) ----------------------------------------------------
// The page is in parts, shown one at a time.
const profileParts = [
  ['you', 'You'],
  ['look', 'Look'],
  ['home', 'Home page'],
  ['bar', 'Bottom bar'],
  ['touch', 'Touch & motion'],
  ['device', 'This device'],
];
let profilePart = 'you';
function drawProfileParts() {
  $('#profile-tabs').innerHTML = profileParts
    .map(
      ([key, label]) =>
        '<button type="button" class="chip shelf-chip" data-part="' +
        key +
        '" aria-pressed="' +
        (key === profilePart) +
        '">' +
        esc(label) +
        '</button>',
    )
    .join('');
  for (const [key] of profileParts) $('#profile-' + key).hidden = key !== profilePart;
  // What a finger can do, and the switches for it (gestures.js).
  if (profilePart === 'touch' && typeof drawTouchChoices === 'function') drawTouchChoices();
}
$('#profile-tabs').onclick = (e) => {
  const key = e.target.closest('[data-part]')?.dataset.part;
  if (!key) return;
  profilePart = key;
  drawLook();
};
function drawLook() {
  drawProfileParts();
  const reader = devicePref('reader') || '',
    look = lookFor();
  $('#look-whose').textContent = reader
    ? 'These are ' +
      reader +
      '’s choices. They follow ' +
      reader +
      ' to every device set to that name.'
    : 'These are the choices for every device that belongs to nobody in particular.';
  $('#look-choices').innerHTML =
    // The themes: light and dark, the ones with a character of their own, and day and night.
    '<fieldset class="look-group"><legend>Theme</legend><div class="look-options">' +
    themeChoices
      .map(
        ([palette, theme, name]) =>
          '<button type="button" class="look-option look-theme" data-palette="' +
          palette +
          '" data-theme-of="' +
          theme +
          '" aria-pressed="' +
          (look.palette === palette && (palette !== 'none' || look.theme === theme)) +
          '"><span class="swatch swatch-theme swatch-' +
          (palette === 'none' ? theme : palette) +
          '"></span>' +
          name +
          '</button>',
      )
      .join('') +
    '</div>' +
    (look.palette === 'auto'
      ? '<p class="small">Light while the device is in its light mode, dark while it is in its dark one.</p>'
      : '') +
    '</fieldset>' +
    ['accent', 'size', 'heads', 'density']
      .map(
        (key) =>
          '<fieldset class="look-group"><legend>' +
          { accent: 'Accent colour', size: 'Text size', heads: 'Headlines', density: 'Spacing' }[
            key
          ] +
          '</legend><div class="look-options">' +
          lookChoices[key]
            .map(
              (value) =>
                '<button type="button" class="look-option look-' +
                key +
                '" data-look="' +
                key +
                '" data-value="' +
                value +
                '" aria-pressed="' +
                (look[key] === value) +
                '">' +
                (key === 'accent' ? '<span class="swatch swatch-' + value + '"></span>' : '') +
                lookNames[key][value] +
                '</button>',
            )
            .join('') +
          '</div></fieldset>',
      )
      .join('');
  const layout = homeLayout();
  $('#home-layout').innerHTML = layout
    .map(
      ({ name, shown }, i) =>
        '<li><label><input type="checkbox" data-panel="' +
        name +
        '"' +
        (shown ? ' checked' : '') +
        '> ' +
        esc(homePanelNames[name]) +
        '</label><span class="layout-moves"><button type="button" data-move="-1" data-panel="' +
        name +
        '" aria-label="' +
        esc('Move ' + homePanelNames[name] + ' up') +
        '" title="Move up"' +
        (i ? '' : ' disabled') +
        '>↑</button><button type="button" data-move="1" data-panel="' +
        name +
        '" aria-label="' +
        esc('Move ' + homePanelNames[name] + ' down') +
        '" title="Move down"' +
        (i === layout.length - 1 ? ' disabled' : '') +
        '>↓</button></span></li>',
    )
    .join('');
  // Offered on the two parts it undoes.
  $('#look-reset').hidden = !profileOf() || !['look', 'home', 'bar'].includes(profilePart);
}
$('#look-choices').onclick = (e) => {
  // The page's own <html> carries data-palette too, so only a button counts.
  const themed = e.target.closest('button[data-palette]');
  if (themed) {
    // A theme of its own is saved with the light or dark one it stands on.
    if (saveProfile({ palette: themed.dataset.palette, theme: themed.dataset.themeOf })) {
      applyLook();
      drawLook();
    }
    return;
  }
  const button = e.target.closest('[data-look]');
  if (!button) return;
  if (saveProfile({ [button.dataset.look]: button.dataset.value })) {
    applyLook();
    drawLook();
  }
};
$('#home-layout').onchange = (e) => {
  const name = e.target.dataset.panel;
  if (!name) return;
  const hide = homeLayout()
    .filter((p) => (p.name === name ? !e.target.checked : !p.shown))
    .map((p) => p.name);
  saveProfile({ hide });
  drawLook();
};
$('#home-layout').onclick = (e) => {
  const button = e.target.closest('button[data-move]');
  if (!button) return;
  const order = homeLayout().map((p) => p.name),
    from = order.indexOf(button.dataset.panel),
    to = from + Number(button.dataset.move);
  if (from < 0 || to < 0 || to >= order.length) return;
  [order[from], order[to]] = [order[to], order[from]];
  saveProfile({ order });
  drawLook();
  // The button that was pressed has been redrawn; keep the keyboard on the same panel.
  $('#home-layout')
    .querySelector(
      '[data-move="' + button.dataset.move + '"][data-panel="' + button.dataset.panel + '"]',
    )
    ?.focus();
};
$('#look-reset').onclick = () => {
  const reader = bookmarkReader(),
    next = structuredClone(state);
  next.profiles = (next.profiles || []).filter((p) => p.reader !== reader);
  if (!next.profiles.length) delete next.profiles;
  if (commit(next)) {
    applyLook();
    drawLook();
    toast('Back to the usual look and the usual home page.');
  }
};
applyLook();
