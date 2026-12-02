'use strict';
// Short messages about what just happened: "Copy saved", "3 changes arrived from
// another device". Each leaves by itself after a few seconds, and may carry one
// button, such as Undo.
//
// A dialog that is open covers the rest of the page, so the messages move into the
// topmost open dialog and back out again when it closes.
const toastRegion = document.querySelector('#toasts');
let toastWatch = 0;
/** Keeps the messages on top of whatever is open. */
function placeToasts() {
  const host = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body;
  if (toastRegion.parentNode !== host) host.append(toastRegion);
  if (!toastRegion.children.length) {
    clearInterval(toastWatch);
    toastWatch = 0;
  }
}
/**
 * Shows a message. `action` names a button and `onAction` is what it does; `kind` is
 * 'info' or 'problem'; `timeout` is how long the message stays, in milliseconds.
 * A message with the same words as one already showing replaces it.
 */
function toast(message, { action, onAction, kind = 'info', timeout = 5000 } = {}) {
  for (const old of [...toastRegion.children]) if (old.dataset.message === message) old.remove();
  const item = document.createElement('div');
  item.className = 'toast';
  item.dataset.kind = kind;
  item.dataset.message = message;
  const text = document.createElement('span');
  text.textContent = message;
  item.append(text);
  let timer = 0;
  const leave = () => {
    clearTimeout(timer);
    item.classList.add('leaving');
    // Removed once the leaving animation has had time to run (or at once, without motion).
    setTimeout(() => {
      item.remove();
      placeToasts();
    }, 200);
  };
  const stay = () => clearTimeout(timer);
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(leave, timeout);
  };
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action;
    button.onclick = () => {
      leave();
      onAction?.();
    };
    item.append(button);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'toast-close';
  close.setAttribute('aria-label', 'Dismiss');
  close.textContent = '×';
  close.onclick = leave;
  item.append(close);
  // A message being read, or reached with the keyboard, waits.
  item.addEventListener('pointerenter', stay);
  item.addEventListener('pointerleave', wait);
  item.addEventListener('focusin', stay);
  item.addEventListener('focusout', wait);
  toastRegion.append(item);
  // Only the three newest stay on screen.
  while (toastRegion.children.length > 3) toastRegion.firstElementChild.remove();
  placeToasts();
  if (!toastWatch) toastWatch = setInterval(placeToasts, 300);
  wait();
  return item;
}
// The connection coming and going is worth a word: edits made meanwhile wait to be shared.
window.addEventListener('offline', () =>
  toast('No connection. Changes are kept on this device and shared when it is back.'),
);
window.addEventListener('online', () => toast('Back online.'));
