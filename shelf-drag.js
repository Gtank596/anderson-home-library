'use strict';
// Drag-and-drop shelving on the Pretty Side page: drag a book, from the list or from an
// open cubby, onto a cubby of the shelf map to record that it now lives there.
//
// With a mouse the drag starts once the pointer has moved a little. With a finger it
// starts after a short press-and-hold, so that an ordinary swipe still scrolls the
// page. Editing a copy's shelf code does the same job without dragging.

/** Records that a book now lives in a Pretty Side cubby. Resolves to whether anything changed. */
function moveToCubby(id, code) {
  const next = structuredClone(state),
    copy = next.records.find((r) => r.id === id);
  if (!copy || copy.collectionId || copy.deleted || copy.historicalOnly) return false;
  if (copy.data['Shelf Code'] === code && copy.data['Shelf Area'] === 'Pretty Side') return false;
  const before = homeShelf(copy);
  copy.data['Shelf Area'] = 'Pretty Side';
  copy.data['Shelf Code'] = code;
  next.history.push({
    id,
    action: 'move shelf',
    at: new Date().toISOString(),
    before,
    after: homeShelf(copy),
  });
  const title = copy.data.Title || 'this copy';
  return commit(next, 'move of ' + title + ' to ' + code, 'Moved ' + title + ' to ' + code + '.');
}

(() => {
  // The drag in progress: { id, title, pointerId, x, y, touch, active, ghost, target, timer }.
  let drag = null,
    scrolling = 0;
  const hint = $('#shelf-map-move'),
    hintWords = hint.textContent;
  const sourceOf = (target) =>
    target instanceof Element ? target.closest('.card[data-id], .placement-link[data-copy]') : null;
  const blockTouch = (e) => {
    // Once a book is being carried, the finger moves the book, not the page.
    if (drag?.active) e.preventDefault();
  };
  const blockMenu = (e) => {
    if (drag) e.preventDefault();
  };
  function end() {
    if (!drag) return;
    clearTimeout(drag.timer);
    cancelAnimationFrame(scrolling);
    drag.ghost?.remove();
    drag.target?.classList.remove('drop-target');
    document.body.classList.remove('carrying-copy');
    document.removeEventListener('touchmove', blockTouch);
    document.removeEventListener('contextmenu', blockMenu);
    hint.textContent = hintWords;
    drag = null;
  }
  function begin() {
    drag.active = true;
    drag.ghost = document.createElement('div');
    drag.ghost.className = 'drag-ghost';
    drag.ghost.textContent = drag.title;
    document.body.append(drag.ghost);
    document.body.classList.add('carrying-copy');
    hint.textContent = 'Drop “' + drag.title + '” on a cubby to move it there.';
    if (drag.touch) navigator.vibrate?.(10);
    carry(drag.x, drag.y);
    edgeScroll();
  }
  function carry(x, y) {
    drag.x = x;
    drag.y = y;
    drag.ghost.style.transform = 'translate(' + (x + 12) + 'px, ' + (y + 12) + 'px)';
    const cubby = document.elementFromPoint(x, y)?.closest('.cubby') || null;
    if (cubby !== drag.target) {
      drag.target?.classList.remove('drop-target');
      cubby?.classList.add('drop-target');
      drag.target = cubby;
    }
  }
  // Near the top or bottom edge the page scrolls, so a book far down the list can
  // reach the shelf map above it.
  function edgeScroll() {
    if (!drag?.active) return;
    // The bottom bar covers the foot of the page, so the lower edge starts above it.
    const edge = 70,
      foot = innerHeight - edge - $('#tabbar').offsetHeight,
      speed = drag.y < edge ? -(edge - drag.y) / 4 : drag.y > foot ? (drag.y - foot) / 4 : 0;
    if (speed) {
      window.scrollBy(0, speed);
      carry(drag.x, drag.y);
    }
    scrolling = requestAnimationFrame(edgeScroll);
  }
  document.addEventListener('pointerdown', (e) => {
    if (drag || view !== 'pretty' || e.button !== 0 || !e.isPrimary) return;
    const source = sourceOf(e.target);
    if (!source || document.querySelector('dialog[open]')) return;
    const id = source.dataset.id || source.dataset.copy;
    const copy = state.records.find((r) => r.id === id);
    if (!copy) return;
    drag = {
      id,
      title: copy.data.Title || 'this copy',
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      touch: e.pointerType !== 'mouse',
      active: false,
    };
    document.addEventListener('touchmove', blockTouch, { passive: false });
    document.addEventListener('contextmenu', blockMenu);
    if (drag.touch) drag.timer = setTimeout(begin, 350);
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      const far = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8;
      // A finger that moves before the hold is over is scrolling, not carrying.
      if (drag.touch) {
        if (far) end();
        return;
      }
      if (!far) return;
      begin();
    }
    carry(e.clientX, e.clientY);
  });
  document.addEventListener('pointerup', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const { active, id, target } = drag;
    end();
    if (!active) return;
    // The click that follows a drag must not also open the book.
    const swallow = (click) => {
      click.stopPropagation();
      click.preventDefault();
    };
    document.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => document.removeEventListener('click', swallow, { capture: true }), 0);
    const code = target?.dataset.shelf;
    if (!code || !moveToCubby(id, code)) return;
    // The book is shown in its new cubby, and pointed out there.
    noteChanged([id]);
    options();
    render();
    const cubby = document.querySelector('.cubby[data-shelf="' + code + '"]');
    if (cubby) cubby.open = true;
    flashChanged();
  });
  document.addEventListener('pointercancel', (e) => {
    if (drag && e.pointerId === drag.pointerId) end();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drag) end();
  });
})();
