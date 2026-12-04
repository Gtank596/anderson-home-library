'use strict';
// "Add a device": setting up a phone or tablet for someone in the family, step by step.
//
// The page shows a code that opens the library on the new device, the name of the
// family's repository to type there, and how to make that device its own password on
// GitHub. Making the password is done by a person, on GitHub: this app never makes,
// shows or stores one.

/** The library's own address, without the page or the search it happens to be on. */
function libraryAddress() {
  if (location.protocol === 'file:') return 'https://gtank596.github.io/anderson-home-library/';
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  return url.href;
}
/** Some text as a QR code, drawn as a picture that scales. */
function qrSvg(text, label) {
  const qr = new ShelfQRCode(0, 0);
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount(),
    path = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (qr.isDark(y, x)) path.push('M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z');
  return (
    '<svg class="join-code" role="img" aria-label="' +
    esc(label) +
    '" viewBox="0 0 ' +
    (size + 8) +
    ' ' +
    (size + 8) +
    '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path fill="black" d="' +
    path.join('') +
    '"/></svg>'
  );
}
function drawJoin() {
  const address = libraryAddress(),
    repo = state.syncRepo || deviceVault.repo || '';
  $('#join-qr').innerHTML = qrSvg(address, 'A code that opens the library');
  $('#join-address').textContent = address;
  for (const id of ['#join-repo', '#join-repo-again'])
    $(id).textContent =
      repo || 'the family’s repository (shown here once this device is signed in)';
  $('#join-copy').hidden = !repo || !navigator.clipboard;
}
$('#join-copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(state.syncRepo || deviceVault.repo || '');
    toast('Repository name copied.');
  } catch {
    toast('Could not copy it. Type it as shown.');
  }
};
