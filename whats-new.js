'use strict';
// What changed, release by release, in words for whoever uses the library. The app shows
// the ones a device has not seen yet, once, when it opens on a new release (updates.js).
// Add the newest at the top, with the day and time it was made (YYYY-MM-DDTHH:MM): two
// releases on one day are told apart by the time.
const releaseNotes = [
  {
    at: '2026-12-20T21:00',
    notes: [
      'Taking a new version no longer asks you to sign in again.',
      'This note: after an update, the library says what changed.',
      'Play tonight, on a games collection: say how many are playing and it deals three games.',
      'A strip across a collection shows how many are not started, being played and finished. Press a part to see just those.',
      'Your other collections are on the home page, each with something from it for today.',
    ],
  },
  {
    at: '2026-12-20T12:00',
    notes: [
      'Steam games: a collection with covers, genres, and links to each game on Steam.',
      'Loose ends, under More: doubles to merge, shelves to finish, and what no scan has found.',
      'A bar offers to reload when a new version is ready.',
      'Select several things in a collection, then Set… to change them all at once.',
      'Sort any collection, and fill in the day you got each game by pasting from Steam.',
    ],
  },
];
