'use strict';
// Password protection for backup files.
//
// A protected backup is one line of plain JSON saying how it was locked,
// followed by the backup itself, encrypted. The key is made from the password
// with PBKDF2 (SHA-256, many rounds, a random salt), and the backup is sealed
// with AES-256-GCM, which also detects a wrong password or a damaged file.
// Nothing here can recover a forgotten password.
const backupFormat = 'anderson-library-encrypted-backup';
const backupRounds = 600000;
const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function backupKey(password, salt, iterations) {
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
/** Whether a file's bytes are a protected backup, going by its first line. */
function isEncryptedBackup(bytes) {
  const start = new TextDecoder().decode(bytes.subarray(0, 64));
  return start.startsWith('{"format":"' + backupFormat + '"');
}
/** Locks a backup's text with a password. Resolves to the bytes of the file to save. */
async function encryptBackup(text, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const header = new TextEncoder().encode(
    JSON.stringify({
      format: backupFormat,
      version: 1,
      kdf: 'PBKDF2-SHA-256',
      iterations: backupRounds,
      salt: toBase64(salt),
      cipher: 'AES-256-GCM',
      iv: toBase64(iv),
    }) + '\n',
  );
  const key = await backupKey(password, salt, backupRounds);
  // The header is authenticated too, so it cannot be altered without detection.
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: header },
      key,
      new TextEncoder().encode(text),
    ),
  );
  const file = new Uint8Array(header.length + sealed.length);
  file.set(header);
  file.set(sealed, header.length);
  return file;
}
/** Opens a protected backup. Rejects when the password is wrong or the file is damaged. */
async function decryptBackup(bytes, password) {
  const end = bytes.indexOf(10);
  let header;
  try {
    header = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end)));
  } catch {
    throw Error('This is not a protected backup.');
  }
  if (
    end < 0 ||
    header.format !== backupFormat ||
    header.version !== 1 ||
    header.kdf !== 'PBKDF2-SHA-256' ||
    header.cipher !== 'AES-256-GCM' ||
    !Number.isInteger(header.iterations) ||
    header.iterations < 100000 ||
    header.iterations > 10000000
  )
    throw Error('This protected backup was made in a way this app does not know.');
  const key = await backupKey(password, fromBase64(header.salt), header.iterations);
  try {
    const opened = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(header.iv), additionalData: bytes.subarray(0, end + 1) },
      key,
      bytes.subarray(end + 1),
    );
    return new TextDecoder().decode(opened);
  } catch {
    throw Error('Wrong password, or the file is damaged.');
  }
}
