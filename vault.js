'use strict';
// The vault: what this device saves stays sealed until someone signs in.
//
// One random key seals everything the device stores: the saved copies, the
// catalog, the photos and the small settings. That key is itself stored sealed,
// under a second key made from the sign-in password (the GitHub token) with
// PBKDF2. Signing in makes the second key again and opens the first. A new
// password only re-seals the first key, so nothing else has to be rewritten.
//
// Sealing uses AES-256-GCM, which also detects a wrong password or changed
// data. Each sealed item is tied to its own name, so one cannot be passed off
// as another.
//
// What this does not do: once the library is open, anything running in the
// page can read it; and data this device stored before it was sealed may
// linger in the browser's files until the browser tidies them.
const vaultRounds = 600000;
const deviceDatabase = 'anderson-library-catalog';
const legacyStateKey = 'anderson-library-v1';

// ---- Sealing and opening (no storage involved) ------------------------------
async function passwordKey(password, salt, iterations) {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
const dataKey = (raw) =>
  crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
/** Seals a device key under a password. A fresh random key is made unless one is given. */
async function makeKeyslot(password, raw = crypto.getRandomValues(new Uint8Array(32))) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await passwordKey(password, salt, vaultRounds),
    raw,
  );
  return {
    slot: { version: 1, iterations: vaultRounds, salt, iv, sealed: new Uint8Array(sealed) },
    raw,
  };
}
/** The device key inside a keyslot. Rejects when the password is not the one that sealed it. */
async function openKeyslot(slot, password) {
  if (
    slot?.version !== 1 ||
    !Number.isInteger(slot.iterations) ||
    slot.iterations < 100000 ||
    slot.iterations > 10000000
  )
    throw Error('This device’s key is stored in a way this app does not know.');
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: slot.iv },
        await passwordKey(password, slot.salt, slot.iterations),
        slot.sealed,
      ),
    );
  } catch {
    throw Error('That password does not open this device.');
  }
}
/** Seals bytes under the device key, tied to a name. */
async function sealBytes(key, name, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(name) },
    key,
    bytes,
  );
  return { v: 1, iv, data: new Uint8Array(data) };
}
/** Opens bytes sealed under that name. Rejects if they were changed or sealed under another name. */
async function openBytes(key, name, sealed) {
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: sealed.iv, additionalData: new TextEncoder().encode(name) },
      key,
      sealed.data,
    ),
  );
}
// ---- A sign-in carried across one reload -----------------------------------------------------
// Taking a new release reloads the page, and a reload forgets the key. So that the reader
// is not asked for the password again, the page leaves it for the one that loads next:
// sealed under a key made for the occasion, which the browser holds and will not give out
// in readable form. The sealed note travels in the tab itself (its window name) and the
// key in the device's storage; neither is any use without the other, the note says when
// it stops being good, and the next page removes both as it starts, used or not.
const reloadNote = 'library-reload:';
const reloadGrace = 60000; // milliseconds
// Named apart from the same helpers in backup-crypto.js: every script shares one scope.
const noteText = (bytes) => btoa(String.fromCharCode(...bytes));
const noteBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
/** Seals a password for the page that loads next: { key, note }. */
async function sealForReload(password, now = Date.now()) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]),
    iv = crypto.getRandomValues(new Uint8Array(12)),
    until = now + reloadGrace,
    sealed = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(reloadNote + until) },
      key,
      new TextEncoder().encode(password),
    );
  return {
    key,
    note:
      reloadNote +
      JSON.stringify({ until, iv: noteText(iv), sealed: noteText(new Uint8Array(sealed)) }),
  };
}
/** The password in such a note, or null: when it is no such note, is too old, or the key is another. */
async function openFromReload(key, note, now = Date.now()) {
  try {
    if (!key || typeof note !== 'string' || !note.startsWith(reloadNote)) return null;
    const { until, iv, sealed } = JSON.parse(note.slice(reloadNote.length));
    if (!Number.isInteger(until) || now > until || now < until - reloadGrace) return null;
    return new TextDecoder().decode(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: noteBytes(iv),
          additionalData: new TextEncoder().encode(reloadNote + until),
        },
        key,
        noteBytes(sealed),
      ),
    );
  } catch {
    return null;
  }
}
const isSealed = (value) =>
  !!value && typeof value === 'object' && value.v === 1 && 'iv' in value && 'data' in value;

// ---- This device's own store (IndexedDB) -------------------------------------
function openDeviceStore() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(deviceDatabase, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('catalog');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}
async function deviceRequest(mode, act) {
  const db = await openDeviceStore();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('catalog', mode);
      const request = act(tx.objectStore('catalog'));
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
const deviceGet = async (name) => (await deviceRequest('readonly', (s) => s.get(name))) ?? null;
const devicePut = (name, value) => deviceRequest('readwrite', (s) => s.put(value, name));

// ---- The vault -----------------------------------------------------------------
const deviceVault = (() => {
  let key = null, // the device key, once open
    raw = null, // its bytes, kept so it can be re-sealed under a new password
    password = null, // the password it was opened with
    handover = null, // that password again, for the sync to pick up once
    saving = false,
    queued = null,
    hint = {};
  const sealText = async (name, text) => sealBytes(key, name, new TextEncoder().encode(text));
  const openText = async (name, sealed) =>
    new TextDecoder().decode(await openBytes(key, name, sealed));
  const legacy = (suffix = '') => {
    try {
      return localStorage.getItem(legacyStateKey + suffix);
    } catch {
      return null;
    }
  };
  async function becomeOpen(bytes, usedPassword) {
    raw = bytes;
    key = await dataKey(bytes);
    password = handover = usedPassword;
    vault.status = 'open';
  }
  const vault = {
    /**
     * 'new'      nothing saved here yet
     * 'legacy'   saved before sealing existed: readable, sealed at the next sign-in
     * 'locked'   sealed, waiting for the password
     * 'open'     sealed and opened
     */
    status: 'new',
    /** The saved library as text, once readable. */
    stateText: null,
    /** Small settings kept on this device only: last collection, last reader, ISBNs to look up. */
    prefs: {},
    /** The repository this device last signed in to, to fill in the sign-in form. */
    repo: '',
    /** How many changes had not been shared when last noted; shown before a reset. */
    pending: 0,

    /** Looks at what this device holds, without opening anything. */
    async start() {
      let slot = null,
        plainCatalog = null;
      try {
        slot = await deviceGet('keyslot');
        hint = (await deviceGet('hint')) || {};
        const catalog = await deviceGet('current');
        if (catalog && !isSealed(catalog)) plainCatalog = catalog;
      } catch {
        // No storage (a private window, for instance): behave as a new device.
      }
      vault.repo = hint.repo || '';
      vault.pending = hint.pending || 0;
      if (slot) vault.status = 'locked';
      else if (legacy() !== null || plainCatalog) {
        vault.status = 'legacy';
        vault.stateText = legacy();
        vault.prefs = legacyPrefs();
      }
    },
    /** Opens a locked device. Resolves to false when the password is not the right one. */
    async unlock(usedPassword) {
      let bytes;
      try {
        bytes = await openKeyslot(await deviceGet('keyslot'), usedPassword);
      } catch {
        return false;
      }
      await becomeOpen(bytes, usedPassword);
      const state = await deviceGet('state');
      // A conversion that was interrupted leaves the older, readable copy in place.
      vault.stateText = state ? await openText('state', state) : legacy();
      const prefs = await deviceGet('prefs');
      vault.prefs = prefs ? JSON.parse(await openText('prefs', prefs)) : legacyPrefs();
      return true;
    },
    /** Seals a new or legacy device under a password GitHub has just accepted. */
    async adopt(usedPassword, stateText, repo) {
      if (!globalThis.crypto?.subtle || typeof indexedDB === 'undefined')
        throw Error('This browser cannot keep the library safely on this device.');
      const made = await makeKeyslot(usedPassword);
      // The key is stored first: from here on, anything sealed can be opened again.
      await devicePut('keyslot', made.slot);
      await becomeOpen(made.raw, usedPassword);
      handover = null;
      if (stateText) await devicePut('state', await sealText('state', stateText));
      await vault.noteHint({ repo });
      await vault.finishSealing();
    },
    /** Whether the device was opened with this password. */
    opensWith: (candidate) => candidate === password,
    /** Re-seals the device key under a new password, once GitHub has accepted it. */
    async rewrap(newPassword) {
      const made = await makeKeyslot(newPassword, raw);
      await devicePut('keyslot', made.slot);
      password = newPassword;
    },
    /**
     * Leaves the password for the page that loads next, before a reload that takes a new
     * release. Resolves to whether it was left.
     */
    async leaveForReload() {
      if (!password) return false;
      try {
        const left = await sealForReload(password);
        await devicePut('reload-key', left.key);
        window.name = left.note;
        return true;
      } catch {
        return false;
      }
    },
    /**
     * What the page before left, taken once as this one starts: the password, or null.
     * Whatever was left is removed, used or not.
     */
    async takeFromReload() {
      let key = null,
        note = '';
      try {
        note = String(window.name || '');
        if (note.startsWith(reloadNote)) window.name = '';
        key = await deviceGet('reload-key');
        if (key) await deviceRequest('readwrite', (s) => s.delete('reload-key'));
      } catch {}
      return openFromReload(key, note);
    },
    /** The password the device was opened with, handed to the sync once. */
    takePassword() {
      const taken = handover;
      handover = null;
      return taken;
    },
    /** Reads something this device keeps under a name, sealed or (from before) plain. */
    async read(name) {
      const value = await deviceGet(name);
      if (!isSealed(value)) return value;
      if (!key) throw Error('This device is locked.');
      return JSON.parse(await openText(name, value));
    },
    /** Keeps something on this device under a name, sealed. */
    async write(name, value) {
      if (!key) throw Error('Sign in before saving on this device.');
      await devicePut(name, await sealText(name, JSON.stringify(value)));
    },
    /**
     * Saves the library. Saves are written one at a time and only the newest waits,
     * so a burst of edits costs one write. Resolves when this text, or a newer one, is stored.
     */
    saveState(text) {
      if (!key) return Promise.resolve(false);
      queued = text;
      if (saving) return saving;
      saving = (async () => {
        try {
          while (queued !== null) {
            const next = queued;
            queued = null;
            await devicePut('state', await sealText('state', next));
          }
          return true;
        } finally {
          saving = false;
        }
      })();
      return saving;
    },
    /** Keeps the library as it was before a catalog update, replacing any earlier such copy. */
    keepBefore(revision, text) {
      return key ? vault.write('before', { revision, text }) : Promise.resolve();
    },
    savePrefs() {
      return key ? vault.write('prefs', vault.prefs) : Promise.resolve();
    },
    /** Notes, unsealed, the little the sign-in screen may show before the device is open. */
    async noteHint(changes) {
      const next = { ...hint, ...changes };
      if (next.repo === hint.repo && next.pending === hint.pending) return;
      hint = next;
      vault.repo = hint.repo || '';
      vault.pending = hint.pending || 0;
      try {
        await devicePut('hint', hint);
      } catch {}
    },
    /** Seals anything still stored readable, then removes the readable copies. */
    async finishSealing() {
      if (!key) return;
      for (const name of ['current', 'photo-sync']) {
        const value = await deviceGet(name);
        if (value && !isSealed(value)) await vault.write(name, value);
      }
      const text = legacy();
      if (text === null) return;
      if (!(await deviceGet('state'))) await devicePut('state', await sealText('state', text));
      if (!(await deviceGet('prefs'))) {
        vault.prefs = { ...legacyPrefs(), ...vault.prefs };
        await vault.savePrefs();
      }
      const before = Object.keys(localStorage).filter((k) =>
        k.startsWith(legacyStateKey + '-before-'),
      );
      if (before.length && !(await deviceGet('before'))) {
        const name = before.sort().at(-1);
        await vault.keepBefore(
          name.slice((legacyStateKey + '-before-').length),
          legacy(name.slice(legacyStateKey.length)),
        );
      }
      // Only once the sealed copy opens are the readable ones removed.
      await openText('state', await deviceGet('state'));
      for (const name of Object.keys(localStorage))
        if (name.startsWith(legacyStateKey)) localStorage.removeItem(name);
    },
    /** Removes everything this device has saved, so it can start again from the repository. */
    async reset() {
      await deviceRequest('readwrite', (s) => s.clear()).catch(() => {});
      await new Promise((resolve) => {
        const gone = indexedDB.deleteDatabase('anderson-copy-photos');
        gone.onsuccess = gone.onerror = gone.onblocked = resolve;
      });
      try {
        for (const name of Object.keys(localStorage))
          if (name.startsWith(legacyStateKey)) localStorage.removeItem(name);
        sessionStorage.clear();
      } catch {}
    },
    /** Seals a photo for storage; `openPhoto` turns it back into a picture. */
    async sealPhoto(name, blob) {
      if (!key) return blob;
      const sealed = await sealBytes(
        key,
        'photo:' + name,
        new Uint8Array(await blob.arrayBuffer()),
      );
      return { ...sealed, type: blob.type || 'image/jpeg' };
    },
    async openPhoto(name, stored) {
      if (!isSealed(stored)) return stored;
      if (!key) throw Error('This device is locked.');
      return new Blob([await openBytes(key, 'photo:' + name, stored)], { type: stored.type });
    },
  };
  /** The small settings as they were kept before sealing existed. */
  function legacyPrefs() {
    const prefs = {};
    const collection = legacy('-collection'),
      reader = legacy('-selected-reader'),
      isbns = legacy('-pending-isbns');
    if (collection) prefs.collection = collection;
    if (reader) prefs.reader = reader;
    try {
      if (isbns) prefs.pendingIsbns = JSON.parse(isbns);
    } catch {}
    return prefs;
  }
  return vault;
})();
/** Something this device keeps for itself under a name, or null. */
const readDeviceNote = (name) => deviceVault.read(name);
const writeDeviceNote = (name, value) => deviceVault.write(name, value);
