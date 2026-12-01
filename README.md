# Anderson Home Library

A searchable catalog of the family's 572 physical books, with shelf locations, lending, reading lists, a bookstore mode for checking what you already own, and extra collections for puzzles and movies.

It is a plain web page with no build step, no installation and no paid service.

- **Use it:** https://gtank596.github.io/anderson-home-library/
- **Run it from this folder:** open `index.html` in a modern browser, or run `python -m http.server 8765` and visit http://localhost:8765.

## Contents

- [Finding your way around](#finding-your-way-around)
- [The collection](#the-collection)
- [Pretty Side](#pretty-side)
- [Bookstore mode](#bookstore-mode)
- [Reading room](#reading-room)
- [Out on loan](#out-on-loan)
- [Puzzles, movies and your own collections](#puzzles-movies-and-your-own-collections)
- [Corrections & archives](#corrections--archives)
- [Backups & sharing](#backups--sharing)
- [Using it without a connection](#using-it-without-a-connection)
- [What leaves your device](#what-leaves-your-device)
- [How the catalog is kept](#how-the-catalog-is-kept)
- [Working on the code](#working-on-the-code)

## Finding your way around

The home screen links to every page. Each page has a Home link at the top and its own address, so the browser's back button and bookmarks work.

| Page                   | Address      | What it is for                                                    |
| ---------------------- | ------------ | ----------------------------------------------------------------- |
| Home                   | `#/`         | Counts for the library and links to everything else               |
| The collection         | `#/catalog`  | Search, filter, add and edit copies; switch to other collections  |
| Bookstore mode         | `#/store`    | Scan or type an ISBN to see whether you own it; the wish list     |
| Pretty Side            | `#/pretty`   | The display shelves, cubby by cubby                               |
| Reading room           | `#/reading`  | Reader profiles, tonight's picks and series order                 |
| Out on loan            | `#/loans`    | Lend copies and see who has what                                  |
| Corrections & archives | `#/history`  | Catalog history, matches to review and the original files         |
| Backups & sharing      | `#/backup`   | Download or restore a backup, export a CSV, sync family devices   |

Addresses from before the home screen existed (`#store`) still open the same page. A printed shelf label opens that shelf's check (`#shelf=P01`).

## The collection

**Searching.** Search covers title, author, series, genre, ISBN, notes, edition, shelf and contained works. It ignores case and accents, and tolerates one inserted, deleted or substituted character in words of five letters or more. Omnibus contents and Reader's Digest stories are searchable but do not count as extra physical copies.

**Filtering and sorting.** Filter by binding, owner, read status, genre, series, shelf area, shelf code, shelf look, or metadata notes. Sort by original shelf order, title, author or shelf code.

**One card is one physical volume.** Open a card to see everything recorded about that copy, its unchanged imported record, its history, and any audits that explicitly reference it.

**Adding and editing.**

- **Add book** creates a separate physical copy with its own ID.
- To enter a pile of similar books, expand **Keep fields for the next copy** in the add form, tick the fields to reuse, then choose **Save & add another**. Each save creates a separate copy and clears titles and photos.
- **Edit this copy** changes a copy. Every change is recorded in that copy's history, and the original record stays unchanged.
- **Archive this copy locally** hides a copy without deleting it. It remains in backups. To bring it back, change its `deleted` flag to `false` in a JSON backup and restore that backup after reviewing the preview.

**On a copy's page** you can also find its Pretty Side cubby, add cover, spine or sprayed-edge photos, lend it, save a reader's status and note, and recommend it to a named reader.

**Scan ISBN** opens Bookstore mode with the camera on.

## Pretty Side

Pretty Side shows the 24 display cubbies, P01 to P24, with the 139 placements confirmed on November 21, 2026. Read cubbies left to right, top to bottom, and open a cubby for its books. **Find my copy** on a book's page jumps here and highlights its cubby.

The map describes the confirmed November 21 inventory. Personal edits made since may differ.

## Bookstore mode

Use this in a shop to check whether you already own a book.

1. Scan the ISBN barcode, type the ISBN, or search by title and author. Hold the main barcode horizontally with the bars upright.
2. If the ISBN matches a copy, the page says you own that edition. ISBN-10 and ISBN-13 forms of the same number match the same edition.
3. If there is no ISBN match and you gave only an ISBN, it is looked up on Open Library to fill in the title and author, and possible copies on your shelves are listed with their binding, edition and shelf.

After a scan, **That's my copy** attaches the ISBN to the physical edition you choose, and **Add as new copy** opens the add form with the catalog fields filled in for review.

Things to know:

- Most of the original records have no ISBN yet. Add a verified one with **Edit this copy**, or by scanning and choosing **That's my copy**.
- Title searches stay on the device and work offline.
- Camera scanning runs on the device. It needs camera permission and a secure (https or localhost) page.
- Without a connection, save an unfamiliar ISBN for later and use **Look up** after reconnecting. Saved ISBNs stay on that device.

**Family wish list.** **Add a wish** records the title, author, the edition you want and why. An optional wanted ISBN confirms an exact edition match when scanned. Mark a book found while shopping; **Show found books** lets you edit it or put it back on the list. A purchase is cataloged separately with **Add book**.

## Reading room

**Reader profiles.** Choose or enter a reader and select **Open profile**. On any book's page, set **Want to read**, **Reading** or **Finished** for a reader and save a note. A profile lists that reader's books, recommendations made to them, and the next volume after their latest finished numbered book in a series. Where a confirmed omnibus contains that volume, the link opens the physical omnibus.

**What should we do tonight?** Picks up to three titles for a reader and genre. Books nobody has touched have no recorded status; the picker labels them and lets you leave them out. It can also pick from any other collection: number fields give maximums (movie runtime is in minutes), and choice or checkbox fields narrow the suggestions. Record **Unwatched** explicitly to use the watch-status filter. Only items that are not on loan qualify.

**Series reading order.** Lists a series by number, showing which volumes you own. It uses catalog numbering and confirmed omnibus ranges. [series removed] and [series removed] include publisher-confirmed last volumes.

**Family activity timeline.** Shows logged activities, such as a movie watched or a puzzle finished. Log one from an item's page.

## Out on loan

- **Lend books** lends one or more copies to a borrower with a date. Books and items from other collections can be lent together.
- **Lend this copy** on a copy's page does the same for one copy.
- The page lists everything that is out. Marking a copy returned shows its home shelf for reshelving.
- Lending and returning are recorded in each copy's history.

## Puzzles, movies and your own collections

Open the picker at the top of the collection page to switch between Books, Puzzles and Movies, or to make your own.

- **Create collection** starts from a blank layout or a template. Fields can be text, number, date, photo, checkbox or choice. Choose which field is the card title, which photo is the cover, and up to three details to show on the card. The preview uses a saved item when there is one.
- **Edit collection** renames and hides fields. Values are kept under permanent field IDs, so nothing is lost.
- **Search scope → Everything** searches all collections at once, including copies on loan.
- **Import CSV** adds items from a spreadsheet, after you map its columns to fields.
- **Scan a stack** adds several items in a row by barcode. **Move a stack** gives several copies a new shelf, cabinet or box in one step.
- After a CSV import or a scanned stack is added, an **Undo** button appears at the top of the page.
- **Shelf inventory** checks a location: mark what is there, what is on loan and what is missing. It also prints QR labels for shelves and cabinets; scanning a label opens that location's check.
- **Shopping check / barcode lookup** (other collections) looks up a product barcode to see whether you already own it.
- Puzzles can record a missing piece and where the gap is.

Books keeps its own specialized catalog, ISBN and reading tools. Every item in every collection has its own copy ID. The two supplied puzzle CSV files contain headings only.

## Corrections & archives

This page keeps the catalog's paper trail.

- **Reference sections.** Search each original audit and correction list. Entries are shown as recorded at the time, not reinterpreted as current judgments. They do not create books or override finalized records.
- **Needs photo.** The only status filter is for Identification Queue entries marked "Needs photo". Older optional and resolved audits remain historical.
- **Handoff matches to review.** Open questions from the November 21 inventory.
- **Browser edits preserved.** Personal values that differed from the November 21 update, kept as you had them.
- **Downloads.** The unchanged November 21 handoff, the complete reconciliation, and every original file.

## Backups & sharing

Edits, additions and archived copies are stored in this browser only. Back up regularly.

**Backups**

- **Download family backup** saves one JSON file with all records, archived copies, change history, the original catalog and its audits, your collections, and the photos stored on this device. If photos cannot be read, it offers a catalog-only backup.
- **Restore family backup** shows a preview of collection totals, changed records and photo replacements before anything is merged. Records are matched by copy ID only, never by title, and records missing from the backup are not removed. Older catalog-only backups still restore.
- **Export current CSV** saves every record with its copy ID, archived flag and collection. The two historical [title removed] records are included and flagged.
- Photos live in the device's own storage. To move them, download a backup on the device that has them.
- If saved browser data cannot be read, the app shows the published catalog and refuses to save, so the damaged data is not overwritten.

**Shared updates (syncing family devices)**

1. Create a separate **private** GitHub repository, initialized with a README, and invite the family members who will contribute.
2. Each person creates a fine-grained token limited to that repository, with Contents read and write permission.
3. On each device, open Backups & sharing and connect with the same `owner/repository` and that person's own token.

How it behaves:

- The token is kept in the tab's memory only, until you disconnect or reload.
- Each connected, visible tab checks every 30 seconds. **Sync now** checks immediately.
- When two devices changed the same thing, **Sync now** shows both versions side by side and asks which to keep. **Decide later** changes nothing.
- Edits made offline stay in the browser and sync when you reconnect.
- The private file holds changed copies, reader notes, borrower names, wish lists, collections and change history. It does not hold photos.
- GitHub's file size limit bounds how much history can be shared. Keep downloading backups as usual.
- Use the same version of the app on every device before syncing.

The public site works without any of this. Visitors see the published catalog until they connect.

## Using it without a connection

Open the hosted app online once on each device. When Bookstore mode says **Ready for offline browsing**, the library, wish list and ISBN matching against your own shelves work without a connection.

While there is a connection, the app always loads its latest version and refreshes the saved copy. The saved copy is used when the connection fails or is too slow to answer. Only the app, its styles and the published catalog are saved this way.

## What leaves your device

- **Nothing**, for browsing, searching, editing, lending and backups. There are no trackers and no external images.
- **Open Library** receives an ISBN when the app needs a title for one you scanned or typed.
- **UPCitemdb** receives a product barcode when you scan or look one up in a non-book collection.
- **GitHub** receives your shared file, only if you connect Shared updates, and only in the private repository you chose.

The published site, including the catalog and the original source files, is public.

## How the catalog is kept

The rules the app follows:

- **Originals are never changed.** `source/` holds all 16 original files, including the workbook, JSON, CSV files and historical corrections. `source-sha256.json` records their SHA-256 hashes, and the tests check them.
- **A copy is identified by its ID, never its title.** Imported copies use their original worksheet row: `source-row-N`. Same titles with different IDs stay separate.
- **Nothing is inferred.** No missing authors, ISBNs, editions, owners or dates are filled in by guesswork. Blank fields stay unknown.
- **Unknown bindings show as Unknown.** The source value, including "Unverified" or blank, remains unchanged in the copy's details.
- **Audits are linked only by explicit reference.** A shelf or title that looks similar is not treated as proof that an audit belongs to a copy.

### The November 21, 2026 inventory

The original catalog has 564 copies and remains unchanged. Eight confirmed additions bring the physical inventory to 572.

- **Pretty Side.** 139 current placements, from direct owner confirmations that override the original 142-placement handoff. P18 has seven physical books.
- **Reader's Digest.** 1980 Vol. 2 is corrected to 1990 Vol. 2 without adding a copy. Its contained-work references stay linked by source identity.
- **[title removed].** Two current records stand for the confirmed paperback at P15 and hardcover at P16. The two old row identities are kept with `historicalOnly: true` and excluded from physical counts, because which old row matches which copy is unresolved. That is why there are 574 records but 572 physical copies.
- **[title removed].** The red sprayed-edge edition is at P24. The blue omnibus stays a separate copy.

When a browser that already holds personal edits meets this update, it first saves a pre-update backup, then applies each changed field only where your value still equals the original. Your differing values, manual copies, archived flags and history are kept, and the differences are listed in Corrections & archives.

### Files

| File                  | What it holds                                                                          |
| --------------------- | -------------------------------------------------------------------------------------- |
| `source/`             | The 16 original files, unchanged                                                       |
| `data.js`             | A generated copy of the original JSON, so the page loads without a server              |
| `handoff-source.zip`  | The complete November 21 handoff as supplied                                           |
| `handoff-sha256.json` | SHA-256 hashes of the files inside that zip                                            |
| `handoff.js`          | Only what November 21 changed; the app rebuilds the full records from it and `data.js` |
| `reconciliation.json` | The full result: every record, placement and field-by-field before and after value     |
| `reconcile.py`        | Rebuilds the three files above from the originals and the handoff                      |

## Working on the code

**Layout.** Every script is a plain file loaded by `index.html`; there are no modules and no bundler. `app.js` holds the catalog and storage, `navigation.js` the pages, and the other scripts one feature each. `qr-label-code.js` is third-party (see `QR-LICENSE.txt`).

**Tests.** With Node.js installed:

```
node tests.cjs
```

The tests run the real app logic against a minimal stand-in for the page. They cover preserved originals and hashes, distinct copy identities, unknown bindings, contained-work lookup, typo search, backup validation, saving and storage failure, the November 21 update, series guides, ISBN matching, loans, wishes and collections. They do not cover how the pages look or behave in a browser.

**Rebuilding the November 21 data.** With Python 3.12 or newer:

```
python reconcile.py
node tests.cjs
```

**Formatting.** JavaScript, CSS and HTML are formatted with Prettier, and `reconcile.py` with Black. `.prettierignore` protects the originals, the generated data and the third-party code.

```
npx prettier --write .
```

**Windows.** `.gitattributes` stops Git converting line endings in `source/`, which would break the hash checks.

**Publishing.** In the repository's Settings > Pages, publish from the `main` branch, `/ (root)` folder. All paths are relative, so the site works under a project address. A new release needs no version number changed: devices pick it up on their next visit with a connection.
