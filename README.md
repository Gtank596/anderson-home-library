# Anderson Home Library

A searchable catalog of a family's physical books, with shelf locations, lending, reading lists, a bookstore mode for checking what you already own, and extra collections for puzzles, movies and recipes.

It is a plain web page with no build step, no installation and no paid service.

**This repository holds the app only.** The family's catalog is private. It lives in a separate private repository and is loaded onto each device when that device signs in (see [Signing in](#signing-in)). A visitor who is not signed in sees only the sign-in screen.

- **Use it:** https://gtank596.github.io/anderson-home-library/
- **Run it from this folder:** open `index.html` in a modern browser, or run `python -m http.server 8765` and visit http://localhost:8765. It opens on the sign-in screen.

## Contents

- [Signing in](#signing-in)
- [Installing it as an app](#installing-it-as-an-app)
- [Finding your way around](#finding-your-way-around)
- [The collection](#the-collection)
- [Pretty Side](#pretty-side)
- [Loose ends](#loose-ends)
- [Bookstore mode](#bookstore-mode)
- [Reading room](#reading-room)
- [Out on loan](#out-on-loan)
- [Latest activity](#latest-activity)
- [Insights](#insights)
- [Puzzles, movies and your own collections](#puzzles-movies-and-your-own-collections)
- [Recipes](#recipes)
- [Other libraries](#other-libraries)
- [Check-up](#check-up)
- [Corrections & archives](#corrections--archives)
- [Backups & sharing](#backups--sharing)
- [The parent code](#the-parent-code)
- [Using it without a connection](#using-it-without-a-connection)
- [New versions](#new-versions)
- [What leaves your device](#what-leaves-your-device)
- [Security](#security)
- [Setting up the private repository](#setting-up-the-private-repository)
- [How the catalog is kept](#how-the-catalog-is-kept)
- [Working on the code](#working-on-the-code)

## Signing in

The library opens on a sign-in screen with three things on it: **Repository**, **Password** and **Sign In**. Nothing else is shown until you sign in.

1. **Repository:** the family's private repository, as `owner/repository`.
2. **Password:** your own token (see [Backups & sharing](#backups--sharing) for how to make one).
3. Choose **Sign In**.

The first sign-in on a device loads the catalog and reloads the page, so it asks you to sign in once more. Let your browser or password manager save the two fields, and each later sign-in is one tap.

**Signing in is also what unlocks the device.** Everything a device saves (the catalog, your edits, the change history and the photos) is stored encrypted, and your token is the password that opens it. See [Security](#security) for how.

Things to know:

- **You sign in again each time the page reloads**, because the app never stores the token, and without it nothing saved on the device can be read.
- **Sign out** on Backups & sharing (under Settings) returns to the sign-in screen.
- **Without a connection**, a device that has signed in before shows **Use offline** in place of Sign In. It still needs your password, which opens the device without asking GitHub. Edits made offline stay on the device and sync by themselves once the connection is back.
- **When you replace your token**, sign in with the old one as usual, then enter the new one in the form on Backups & sharing. The device is re-locked under the new token and nothing is lost. Do this before you overwrite the old token in your password manager.
- **If the password no longer opens a device** (the old token is gone, say), the sign-in screen offers **Reset this device**. That removes what the device has saved and loads the library again from the family's repository at the next sign-in. Edits that had not been shared yet are lost, and the screen says how many there are before you confirm.
- **A device stays with the repository it first signed in to.**
- **What this does not protect.** While the library is open, anyone using that device can read it, so sign out or close the tab on a shared device. A password manager that fills the token for whoever holds the device opens the library for them too.

## Installing it as an app

The library can be added to a phone's home screen or a computer's apps, where it opens full-screen with its own icon.

- **iPhone or iPad (Safari):** Share, then **Add to Home Screen**.
- **Android (Chrome):** the menu, then **Install app** or **Add to Home screen**.
- **Computer (Chrome or Edge):** the install icon in the address bar.

It is the same library either way, with the same saved copies and the same sign-in.

## Finding your way around

**The bar at the bottom of the screen** stays in place on every page and holds the main ones: **Home**, **Collection**, **Bookstore**, **Loans** and **More**. The three in the middle are yours to choose, on Profile under **Bottom bar**: any of Collection, Bookstore, Loans, Reading room, Bookcases, Bookmarks, Wish list, Series and Year in review. A page you take out of the bar gets a tile on the Explore page, and the count of overdue loans moves to More when Loans is not in the bar. **More** opens the Explore page: a tile for each of the other pages (the Reading room, Bookmarks & lists, the Wish list, Series, Pretty Side, Loose ends, the Year in review and All time), each with a line about what is there right now. The page you are on is highlighted, and the Loans tab carries a count while anything is overdue.

**The settings button**, at the top right beside the sync status, opens Settings: **Check-up**, **Profile**, **Latest activity**, **Backups & sharing** and **Corrections & archives**. Each of those has a link back to Settings at the top. The button carries a dot while changes from another device are waiting to be looked at, or while the check-up has something that needs you.

**The face in the header** shows who the device is set to. Press it to see the readers the library knows, and press one to make the device theirs, or **The whole family** to give it back; **Someone new** adds a reader. It is the same choice as on Profile, one press from any page.

**The sync status** says whether this device’s changes have reached the family’s library. Press it to see what is waiting, copy by copy, when the device last synced, and **Sync now**. Offline, it says so, and that nothing is lost. When two devices have changed the same thing, the same button opens the two versions to choose from.

**The header stays at the top** of every page and makes itself small once you scroll, so the search, the sync status and Settings are always in reach.

**With a finger**, on a phone or tablet, there is more than pressing. None of it is the only way to anything: every swipe presses a button that is also on the page.

- **Pull a page down from its top** to sync, the same as **Sync now**.
- **Swipe a row sideways** to act on it. On Out on loan, right is **Returned** and left opens the borrower's page. On the Wish list, right is **Found it** and left is **Edit**. On a list, right opens the note and left takes the copy off. On Loose ends, right is the row's first button and left its second. On the home page and in the Reading room, right is **Finished** or **I'm reading this**. The row shows what the swipe will do before you let go, and a short swipe does nothing. Undo follows as it does for the button.
- **Press and hold a cover** for a peek: the cover, where the copy lives, and **Open its page**, **Favourite**, **Bookmark**, **Add to a list**, **Lend it** or **Returned**, **Show on its bookcase** and **Move it**. With a mouse, right-click the cover. On Pretty Side a press and hold still picks the book up to carry it, and a kid's device has only the actions a kid's device may take.
- **A copy's page opens out of its cover** and closes back into it. Pull the page down from its top to close it. The page knows the list it was opened from: swipe sideways, press the arrows at its top or use the left and right arrow keys for the one before and the next ("3 of 24").

**Switching these off.** Profile has a part called **Touch & motion** that says what each of these does and has a switch for swiping a row, for pressing and holding a cover (which also gives the right-click back to the browser), for pulling down to sync and for celebrations. The choices are kept on that device only. The first time a page with rows that swipe is opened on a touch screen, one row moves a little way and back to show what a swipe would do; **Show the swipe hints again** brings that back.

**Small celebrations.** Finishing a book, reading the last volume the family owns of a series, reaching a reading goal and saving a shelf check each get a card for a moment, with the goal's ring filling to its new mark. Goal rings fill as their page opens and the big numbers of Insights count up. A device set to reduce motion gets all of this standing still: no growing covers, no sliding cards, no confetti.

**The search button**, beside the sync status, opens the search from any page; so does the `/` key. It finds everything the library knows by name, in groups as you type:

- **Copies** from every collection, **series**, the family's **lists**, **saved shelves**, **bookcases** and their cubbies, **wishes**, **readers**, and the app's own **pages**.
- Each row goes straight to its place: "P08" opens that cubby in its bookcase, a list opens on the Bookmarks page, a reader opens their Reading room, "backup" opens Backups & sharing.
- Enter opens whatever is named exactly what you typed, or the only kind of thing found; otherwise it opens the Collection with the search applied.
- A slip of the finger is forgiven in a word of five letters or more: one letter wrong, missing or extra, or two the wrong way round ("Tolkein").
- Opened with nothing typed, it shows this device's **recent searches** and the copies **lately opened**. Those are kept on this device only, and **Forget them** clears them.

Every page has its own address, so the browser's back button and bookmarks work.

**The home screen is about today**, and about whoever the device belongs to. It shows what applies right now and leaves out what does not. From the top:

- **A search box.** The same search as the button in the header: copies from every collection, series, lists, saved shelves, cubbies, wishes, readers and pages, in groups as you type. When Enter opens the Collection, it is across all collections if the search finds something outside the books.
- **Since you were last here.** One line saying how many changes arrived from other devices and of what kind. It leads to Latest activity, and goes away once you have looked.
- **Today's pick.** One book that is on its shelf, with its cover photo or a coloured tile. **Another** moves on to a different one. **I'm reading this** marks it as being read.
- **Due back.** Loans that are overdue or due within three days, each with a **Returned** button.
- **Reading now.** What each reader is in the middle of, each with a **Finished** button.
- **Nearly complete.** Series with at least two volumes on the shelves and one to three missing, the closest to complete first. **Wish for vol. N** puts the first missing volume on the wish list.
- **This week in the library.** What changed in the last seven days, on any device: how many moves, reading updates, loans and additions, and the latest three lines of the story told in [Latest activity](#latest-activity).
- **Family reviews.** The newest reviews anyone in the family wrote in the last three weeks: who, about what, their stars and the first line or two. One marked as giving the story away shows only that it is.
- **Your shelves.** The shelves you saved, with their running totals (see [The collection](#the-collection)). The built-in shelves are left to the Collection page, since other panels here already cover them.
- **New on the shelves.** A strip of everything added in the last thirty days, to swipe sideways, in a fresh order on each visit. When nothing is new it becomes **Back on the shelf**: copies returned or moved in the last two weeks.

Every one-tap button can be undone from the message that follows. On **Profile** you can leave any of these panels off the home screen and change their order.

**A home screen of your own.** On **Profile**, under Settings, say who usually uses the device. The home screen then greets that reader and adds:

- **You're reading** and **Your reading list**, from the statuses saved for that reader, with **Finished** and **Start** buttons.
- **Picked for you**: books other readers recommended to them, until they have finished them.
- **Tonight**: choose who is here and how long there is. It suggests a book for each reader, never the same one twice, and one film, puzzle or game from the other collections that fits the time and that none of you has done. Whoever the device belongs to is taken to be here until you say otherwise.
- **What next?**: the top three suggestions for them, from their ratings and the family's, each with **Start**.
- **Your goals** for the year, each as a ring that fills, once they have set some on Profile (see [Reading room](#reading-room)).
- A **Today's pick** chosen for them: it leaves out what they have started or finished, and **I'm reading this** marks it in one tap. Without a reader, that button opens the book's page, where you say who is reading.

Everyone else's reading moves to **The family is reading**. The reader is the same one the Reading room opens on, and the choice is kept on that device only. Leave it empty for a home screen about the whole family; the day's pick is then the same on every such device.

| Page                   | Address      | What it is for                                                    |
| ---------------------- | ------------ | ----------------------------------------------------------------- |
| Home                   | `#/`         | What is going on in the library today                             |
| The collection         | `#/catalog`  | Search, filter, add and edit copies; switch to other collections  |
| Bookstore mode         | `#/store`    | Scan or type an ISBN to see whether you own it; the wish list     |
| Bookcases              | `#/pretty`   | Every shelf area drawn as a bookcase, cubby by cubby              |
| Reading room           | `#/reading`  | A reader's goal, what to read next, and their reading             |
| Out on loan            | `#/loans`    | Lend copies and see who has what                                  |
| Explore                | `#/explore`  | The way to the pages below, each with a line about now            |
| Wish list              | `#/wishes`   | What the family is looking for, and gift lists                    |
| Bookmarks              | `#/bookmarks` | Your bookmarks, and the family's lists in order with notes       |
| Series                 | `#/series`   | Every series in reading order, with what is missing               |
| Year in review         | `#/review`   | A reader's or the family's year; and the library of all time      |
| Loose ends             | `#/tidy`     | What is left to put right after scanning: doubles, strays, gaps   |
| Other libraries        | `#/libraries` | A library kept in another house, to look through and not change  |
| Settings               | `#/settings` | The way to the pages below                                        |
| Check-up               | `#/checkup`  | How everything stands on this device, and what needs you          |
| Profile                | `#/profile`  | Whose device it is, a reading goal, the look, the home panels     |
| Latest activity        | `#/activity` | Who added, moved, lent or finished what, newest first             |
| Corrections & archives | `#/history`  | The Archive, catalog history, matches to review, original files   |
| Backups & sharing      | `#/backup`   | Download or restore a backup, export a CSV, sync family devices   |
| Add a device           | `#/join`     | Setting up another phone or tablet, step by step                  |

At the top right, every page shows whether this device's edits have been shared: **Synced**, **3 changes waiting**, **Sync problem** or **Offline**. Edits are shared a few seconds after you make them; selecting the status opens Backups & sharing.

**Messages and Undo.** A short message just above the bottom bar says what just happened: a copy saved, a book lent, changes arriving from another device. It leaves by itself after a few seconds. Lending, returning, moving, archiving, importing and removing a shelf also offer **Undo** in that message. Undo still works after the change has been shared, as long as nothing else has changed the library since; it puts the copies back and notes the undo in the history.

**Motion.** Pages slide in and dialogs fade in. Anyone who has asked their device for reduced motion gets none of it.

Addresses from before the home screen existed (`#store`) still open the same page. A printed shelf label opens that cubby in its bookcase with its check begun, or the shelf inventory for any other place (`#shelf=Pretty%20Side%20·%20P01`).

## The collection

**Searching.** Search covers title, author, series, genre, ISBN, notes, edition, shelf and contained works. It ignores case and accents, and tolerates one inserted, deleted or substituted character in words of five letters or more. Omnibus contents and the stories inside anthology volumes are searchable but do not count as extra physical copies.

**Three ways to see it.** **Cards**, **Covers** and **List**, beside the count of results: the cards described below, a wall of covers with each title under its picture, or a compact list of one line a copy. The same choice applies to every collection, and it is kept for the reader the device is set to.

**Filtering and sorting.** The filters stand in a row across the top. **Choose filters** picks which of them are there and in what order; one you leave out still appears while a saved shelf is using it. Filter by binding, owner, read status, genre, series, shelf area, shelf code or shelf look. **Show only** narrows to copies that are bookmarked, rated four stars or more, out on loan, overdue, lent out over a month, added in the last thirty days, without an ISBN or a photo, or flagged in their notes. Copies are sorted by shelf code, or by title, author or rating; a copy with nothing recorded there comes last.

**One long shelf.** The collection is one list that scrolls: more copies are drawn as the end comes near, and a line under them says how many are showing, with **Show more** for a keyboard. A rail down the right edge jumps along the list: by letter when it is sorted by title or author, by shelf when it is sorted by shelf. Press a mark, or run a finger down the rail, and it shows where you are as you scroll. When a search or a filter changes what is shown, the cards that stay slide to their new places. Leave the collection and come back, and it is where you left it; press **Collection** in the bottom bar again to go to its top.

**Titles.** In the Cards view every title has the same room. One too long for a single line is set a little smaller so that it fits in two, and the card stays the same size; the very longest end in an ellipsis, with the whole title on the copy's page.

**Photograph these.** Beside **Select** on any collection: the camera opens for each copy shown, in turn, the ones with no picture first. Narrow the collection first to do a part of it. A film, game or puzzle has one photo, the one on its card; a book has its spine and its cover.

**The camera.** Wherever the library takes a photo it opens its own camera, which helps with the shot:

- **A box to line up with**, shaped for what it is: a cover, a spine, sprayed edges, a box or a case. Each has three shapes to choose from, such as Thin, Medium and Thick for a spine.
- **The edges it has found** are outlined as you move, green when the shot is good. A line under the picture says what would spoil it: too dark, too bright, glare, held at a slant, moving, or not in focus.
- **Snipped and straightened.** The photo is cut along those edges and laid flat, whatever angle it was taken from. **Move the corners** puts right anything it got wrong, **Turn** turns it a quarter, and **Brighten** evens out the light; it is already on when the shot was dim.
- **Snap by itself** takes the photo once it has been good for a second, and waits for the next book before it does so again. **Light** turns on the phone’s lamp, where the browser allows it.
- In a run the camera stays open from one book to the next, and **Use it, then the cover** takes both sides of a book.
- **Choose a picture** puts one from the photo library through the same steps. If the browser may not use the camera, the phone’s own camera can be used instead.

All of this is worked out on the device. Nothing the camera sees is sent anywhere; only the finished photo is kept.

- **Every choice says how many copies it would show**, given the search and the other filters already in use. A choice that would show nothing cannot be picked.
- **The filters in use are listed above the results**, each with a way to drop it.

**Saved shelves.** Once the list is narrowed, **Save this view as a shelf** keeps that search and those filters under a name, such as "Unread fantasy hardcovers". A shelf is not a list of books: it is recounted whenever the library changes, so a book that starts to match joins it by itself. Shelves appear above the collection and on the home screen with their totals, and are shared with the family. **Bookmarked**, **Out on loan**, **Overdue** and **Added this month** are built in and shown while they hold something. Removing a shelf does not touch its books.

**The collection in figures.** Four figures sit above each collection. For the books: physical copies, distinct title labels, shelf codes and unknown bindings. For any other collection: physical copies, distinct titles, storage places and how many are out on loan.

**The collection's name is the page's heading.** Select it to switch to another collection, or to reach the tools that work on a whole collection.

**One card is one physical volume.** Every collection, the Pretty Side and a search across everything show a copy as the same card:

- **Its picture** on the left: the cover photo, or a coloured tile carrying the title. A copy keeps its colour wherever it is shown, and something that is not a book carries its collection's icon.
- **Where it lives**, or that it is out on loan, then its title, and what is recorded about it.
- **What is going on with it.** A copy on loan says who has it and when it is due. Labels mark a copy added in the last thirty days, one that somebody is reading, and, on a device set to a reader, what that reader is reading, has on their list or has finished.
- **One button for the obvious next step**: **Returned** for a copy on loan, **Finished** for the book this device's reader is reading, **Start** for one on their list. Each can be undone from the message that follows.
- **A bookmark** in the corner.

Select a card anywhere else to open it and see everything recorded about that copy, its unchanged imported record, its history, and any audits that explicitly reference it.

**A copy's own page** opens on what matters: its picture, where it lives, its title and author, and the one-press buttons below. Under them:

- **About**: what is recorded about it, the filled-in fields only, with its photos and a way to recommend it.
- **Reading**: what each reader has said (status, stars, when they finished, their line about it), a place to add or change a reader's note, and lending.
- **Related**: the rest of its series in order, the author's other books, and the lists it is on. Press any of them to go there.
- **History** and **Records** are folded away at the bottom, for whoever wants them. History is the copy's changes in plain words, the latest first, with the entries as recorded underneath. Records holds every field, the unchanged imported record, corrections and audits.

**The buttons** at the top of the page:

- **Bookmark** and **Lists** (see below).
- **Show on its bookcase**, for any book with a shelf: opens the bookcase it lives in, with its cubby open and the book outlined.
- **The series**, for a book in one: opens the Series page on it.
- **Your rating**: one to five stars, on a device set to a reader. Press your rating again to take it away. A device with no reader rates through the reader note below, which has a Rating of its own.

**Ratings.** Each reader rates for themselves, and is asked to when they mark a book Finished. A card shows the average and how many rated it. Ratings feed **Show only**, the sort order, **What next?** and the Year in review, and are listed in Latest activity.

**Selecting several at once.** **Select**, beside the count of results, turns pressing a card into picking it. A bar above the bottom bar then offers:

- **Select all** of what the search and filters show, on every page of results.
- **Lend** the ones that are in, to one borrower with one date, and **Returned** for the ones that are out.
- **Move**, which opens Move a stack with them already chosen.
- **Bookmark**, and **Lists** to put them on a list.
- **Finished…**, to mark the books as read by one reader, now or in a year gone by (see [Reading room](#reading-room)).

Picks are kept while you change the search, the filters or the page, so copies can be gathered from several places. Each action is one change with one Undo. It works in every collection and on the Pretty Side.

**Bookmarks.** The bookmark on a card, or on the copy's own page, marks a book, a puzzle, a film or anything else you want to find again. It marks the thing itself, not a place inside it.

- **Finding them again.** **Bookmarks**, under More in the bottom bar, lists everything you bookmarked in every collection, the latest first, each as its full card. Among the books they are also under the **Bookmarked** shelf and under **Show only**. In any other collection, **Bookmarked** appears above the cards while that collection has one, next to **Out on loan**.
- **Whose they are.** A bookmark belongs to the reader the device is set to on **Profile**. A device with no reader keeps the family's own list, which every such device shares.
- **They follow you.** Bookmarks are shared like everything else, so a reader finds theirs on every device set to their name. They are not listed in Latest activity.
- **Naming a device later.** When a device that had no reader is given one, that reader starts with the family's bookmarks, unless they already have some of their own. The family's list stays as it was.
- Removing a bookmark can be undone from the message that follows.

**Named lists.** A list holds whatever you put on it, from any collection: "Summer reads", "To donate". Unlike a saved shelf it does not fill itself.

- **Making one.** **New list** on the Bookmarks page, or the **Lists** button on any copy's page, which also makes a list as it adds to it.
- **Adding and removing.** **Lists** on a copy's page shows every list; press one to put the copy on it, and again to take it off. With **Select**, the same button does it for many copies. On the Bookmarks page each row of a list has **Take off**, which can be undone.
- **In order.** A list is shown as numbered rows. Drag a row by its handle to move it, or put the focus on the handle and use the up and down arrow keys. Until someone does, the latest addition is first; afterwards, what is added goes to the end.
- **A note on any row.** **Add a note** keeps a few words with a copy on that list: "For Grandma", "before the film comes out".
- **How far along.** The top of a list says how much of it is done ("4 of 9 done by Ann") for the reader the device is set to, or by anyone when it is the family's, and marks which one is **Next**. Done is Finished for a book, and the same thing in every other collection.
- **To hand over.** **Save as a picture** makes a picture of the list to send, with its first seven copies, their covers and notes. **Print** puts the whole list on paper, with a box to tick beside each.
- **Whose they are.** Lists belong to the whole family and are shared between devices. Bookmarks stay each reader's own.
- Removing a list does not touch its books, and can be undone from the message that follows.

**Adding and editing.**

- **Add book** creates a separate physical copy with its own ID. The form opens on six fields: title, author, series and its number, shelf code and ISBN. Everything else is under **More details**.
- **The form says what the library knows** as you type: that you already own the book (and where), that it fills a gap in a series, or that it is on the wish list.
- **It suggests the shelf**: where the rest of the series is, whether the series is written in the form or only named in the title, or failing that where the author's other books are. One press fills in the shelf, its area, and the series and volume the title named. A shelf code the library knows brings its area with it.
- From Bookstore mode, **Add to the library** on the verdict opens the form with the title, author, ISBN and binding filled in, so a new book is a scan and three presses.
- To enter a pile of books, choose **Save & add another**: the shelf is kept for the next copy. Expand **Keep fields for the next copy** to keep more, or to untick the shelf. Each save creates a separate copy and clears titles and photos.
- **Edit this copy** changes a copy. Every change is recorded in that copy's history, and the original record stays unchanged.
- **Archive this copy** hides a copy without deleting it. It remains in backups and in the Archive, under Corrections & archives, where **Bring back** returns it in one press. A puzzle, film, game or anything else in a collection has **Archive this item** on its page. A copy that is out on loan is not archived until it is back.

**On a copy's page** you can also add cover, spine or sprayed-edge photos with the camera or from a file, lend it, save a reader's status and note, and recommend it to a named reader.

**Scan ISBN** opens Bookstore mode with the camera on.

## Pretty Side

**Bookcases**, under More, has a bookcase for every shelf area the books name: the Pretty Side first, then the others, the fullest first. A bookcase whose shelves have been set out is there too while it is still empty, ready to have its books scanned onto it. Choose one at the top. Everything below applies to each of them.

Pretty Side draws the display shelves as the bookcase they are: a grid of cubbies, each with its books standing in it as spines, in the order the shelves were last confirmed. A spine is the copy's spine or cover photo when it has one, and a coloured spine otherwise; a book out on loan is faint. Press a spine to open the book, and a cubby's name to open the cubby as a list underneath. **Show on its bookcase** on a book's page jumps here with its cubby open and the book outlined. A search dims the spines that do not match.

**Arrange the bookcase** lays it out as yours is built:

- **Fewer across** and **More across** set how many cubbies wide it is, from one to twelve.
- Press a cubby, then the place it should go: the two change places.
- **Add an empty space** stands for a gap the furniture has; move it where the gap is.
- **New cubby** adds one with a code of your choosing, such as P25. A cubby with nothing in it, or an empty space, can be removed again.
- **The usual layout** goes back to P01 to P24, four across, for the Pretty Side; for any other area, to the shelf codes its books use, six across. **Done** saves, and the arrangement can be undone from the message that follows.

- **It holds other things** marks a cubby that has puzzles or games in it and no books. It is drawn as such, and is not among the shelves to check.

Each bookcase's layout is part of the library, so every device draws the same ones. A cubby that holds books but was never placed is added at the end.

**Add a bookcase** makes a new one: give it a name and how many cubbies it has across and down. Its cubbies are named from the top left with a letter or two and a number (A01, A02, …), using letters no other bookcase's cubbies begin with. It is there at once, empty, ready for **Shelve by scanning**. A bookcase with nothing on it can be removed again while it is being arranged.

**Shelve by scanning.** The quickest way to record where every book is. Open a cubby and press **Shelve by scanning**, or choose it over the bookcase or in the collection menu. Then take a book, show its barcode to the camera, put it back, and take the next:

- Each scan finds the copy you already have, records that it lives on this shelf, and keeps its ISBN, so it is known at once from then on. A sound says it worked, and **Not that one** takes the last one back.
- A book whose ISBN is not recorded yet is looked up at Open Library and matched by title and author. When you have more than one copy, it asks which this is. It never adds a book without asking.
- When nothing matches, the nearest of your own books are shown first: one under a longer or shorter name, one a slip away, one by the same author. Only **None of these: it is a new book** goes on to add it, and then its title, author and binding are shown to be put right before it is kept.
- A book with no barcode is under **Still to find**: press it there, or type its title. A hand-held barcode scanner can type into the same box.
- **Shelf done** lists what should have been there and was not scanned. Those can be left: each moves by itself when it turns up on a later shelf. Or put them in **Misplaced**. Saving records the shelf check and goes on to the next shelf.
- The list of shelves shows which have been checked, which were **started and not finished**, and what has **not been found on any shelf yet**.
- A shelf that grows far past what the others hold is asked about: **Still G10**, or the next shelf began, and then you press its first book. Closing a shelf with books scanned on it asks whether it is done.
- **Two shelves scanned as one?**, under the list of shelves, puts a slip right afterwards: choose the shelf, press the first book of the second, and those books move to the next shelf while every shelf scanned after it moves down one.
- Once a bookcase has been arranged, its shelves are the ones you set out, empty ones included. Books still listed on a shelf that is not among them are shown apart, under the bookcase, until they are scanned or moved.
- A shelf left half done carries on where it was, for a day. Changes are shared with the family once for each shelf, when it is done.

**Check a cubby.** Open a cubby and choose **Check this cubby**. Press each book you can see on the shelf, on its spine or in the list; **All here** ticks the lot. **Save the check** records what was there, what is out on loan, and what was not seen, as a shelf check in the history, and the cubby says when it was last checked. Shelf inventory, under the collection's name, still does the same from a list.

A book found there that belongs elsewhere can be moved in without leaving the check: type a few words of its title under **Found one that belongs elsewhere?** and press it.

**Print labels.** **Print its label** on an open cubby, or **Print every label** over the bookcase, makes QR labels with dashed lines to cut along. Scanning one with a phone opens that cubby with its check ready.

**Give a cubby its pictures.** With a cubby open:

- **Photograph it** opens the camera for each of its books in turn, the ones with no picture first. **Take its spine** or **Take its cover**, or **Skip**; the next book comes up by itself, and the picture shows in the bookcase at once. The button says how many books are still without one.
- **Find covers** asks Open Library for a cover for each book in the cubby that has none, by title and author, up to twelve at a time. Each one found is shown beside the book for you to **Use it** or turn down. It only runs when you press **Look them up**, because it sends those titles and authors to Open Library.

**Empty a cubby into another.** With a cubby open, **Move everything here to** moves all its books to the cubby you choose, as one change with one Undo.

**The bookcase follows the books.** A cubby holds the copies whose shelf code puts them there now: first the ones the catalog's latest inventory confirmed, in the order they were seen, then any that have been placed there since. A cubby also says how many confirmed copies have since moved away. Where the inventory saw two copies of one title without telling them apart, the copies that are there stand in those places. Any other observation that was never matched to a copy stays listed as it was.

**Drag a book to move it.** Drag a spine, a book in an open cubby, or a card from the list below, onto a cubby. With a mouse, just drag. On a touch screen, press and hold the book until it lifts, then drag; a quick swipe still scrolls the page. Near the top or bottom edge the page scrolls, so a book far down the list can reach the map. The move is saved at once, recorded in the copy's history, and can be undone from the message that follows. Editing a copy's shelf code does the same without dragging.

## Loose ends

**Loose ends**, under More, is one list of what is left to put right once shelves have been scanned. Each row has its own way out.

- **How far along.** A ring at the top shows how many are left and empties as they are put right, counting from the most there have been since the page was last clear. The device remembers that number; a clear page shows a tick and the count begins again.
- **The kinds as chips.** Under the ring is a chip for each kind with how many it has left, or a tick. Press one to open that section alone and go to it.
- **One at a time** shows a single loose end as a card, with its cover, what is the matter and its answers as large buttons. Answer it and the next slides in; **Skip** leaves it for later, and at the end the skipped ones can be gone through again. On a touch screen a swipe to the right gives the first answer and a swipe to the left skips; placing a book is never a swipe, since its shelf has to be chosen. A kid's device has the list only.

- **Possible doubles**: two entries that look like one book, one of them added in the app. **Merge** keeps the fuller entry, the shelf it was scanned on and its ISBN, and archives the other, which can be brought back from Corrections & archives. **They are two books** takes the pair off the list on this device. Two copies the catalog itself lists are never offered, nor are entries with different ISBNs or bindings.
- **Shelves to finish**: shelves with books put on them since their last check. **Mark it done** records every book placed there as found.
- **Never scanned**: listed on a checked shelf and not found there. **It is here** records it; **Misplaced** sends it to wait.
- **Not on a shelf**: Misplaced, or with no place. **Place it** puts one on a shelf by hand. A series with two or more books waiting has a row of its own: **Place the series** shows a bookcase, and a press on a cubby puts the books there. It offers the bookcase that already holds some of the series, or else the emptiest one. To split a long run, choose where the press stops ("volume 23"); the rest wait for the next press. **Undo** takes the latest press back.
- **Thin details**: a book added in the app without an author or binding, or with an untidy title. **Look it up** asks Open Library by its ISBN and shows what it would add; nothing is saved until you press **Save**.
- **Without an ISBN**: books that have a place and no ISBN, with the way into **Add ISBNs shelf by shelf**. These are not counted as loose ends, since older books never have one.

## Bookstore mode

Use this in a shop to check whether you already own a book.

1. Scan the ISBN barcode, type the ISBN, or search by title and author. Hold the main barcode horizontally with the bars upright.
2. If there is no ISBN match and you gave only an ISBN, it is looked up on Open Library to fill in the title and author.
3. **The verdict** appears above the form, as one card:
   - **You own this edition**, when the ISBN matches a copy. ISBN-10 and ISBN-13 forms of the same number match the same edition.
   - **You own this title**, when the title matches: it says how many copies and where, and they are listed below as cards to compare binding and edition.
   - **It is on the wish list**, with who wants it and which edition. **Found it** marks the wish found and opens the add form with its details filled in.
   - **It fills a gap**, when the title names a volume missing from a series you own, and which volumes you have.
   - **It is from a series you own**, when the title does not say which volume.
   - **You do not own this.**

   The last three offer **Add to the wish list** and **Add to the library**. When you own it, the verdict also offers **Lend it**, or **Back from** the borrower when that copy is out, so scanning a book at the door is enough to lend it or take it back.

After a scan, **That's my copy** attaches the ISBN to the physical edition you choose, and **Add as new copy** opens the add form with the catalog fields filled in for review.

Things to know:

- Most of the original records have no ISBN yet. The quickest way to add them is **Add ISBNs shelf by shelf** (below).
- Title searches stay on the device and work offline.
- Camera scanning runs on the device. It needs camera permission and a secure (https or localhost) page.
- Without a connection, save an unfamiliar ISBN for later and use **Look up** after reconnecting. Saved ISBNs stay on that device.

**Add ISBNs shelf by shelf.** Pick a shelf and stand in front of it. The app shows that shelf's books one at a time, in shelf order where it is recorded. Scan a book's barcode or type its ISBN; the app names the book that ISBN belongs to, so a wrong scan is easy to spot, and warns if the ISBN is already on another copy. Then **Attach to this copy**, **Skip this copy**, or **Stop** and carry on another day. Each ISBN attached is recorded in that copy's history.

**Covers.** When an ISBN is attached, the app fetches that book's cover from Open Library once and saves it as the copy's own Cover photo. **Get missing covers** does the same for books that already have an ISBN, forty at a time. A saved cover shows on the book's card, works without a connection, and travels with backups and photo sharing. A copy's page also offers **Get cover from Open Library**.

**The wish list** has a page of its own, under More. **Add a wish** records the title, author, the edition you want, why, and optionally who wants it and whether it is at the **top of the list**. An optional wanted ISBN confirms an exact edition match when scanned. **What it is** makes it a wish for a book or for something in any other collection: a game, a film, a puzzle. A collection's menu has **Wish for one** too.

- Wishes are cards in three groups: the top of the list, the ones that complete a series, and everything else. The star in a card's corner moves it to the top and back.
- Press a name above the cards to see one person's wishes.
- **Hand the list over** is for whoever is asking what to give: choose everyone's wishes or one person's, with or without why each is wanted, and **Copy the words**, **Print** it, or **Save as a picture**. It holds the wishes (title, who makes it, the wanted edition and ISBN, who it is for) and nothing else from the library. The app sends nothing; you do.
- **A wish ticks itself off** when the thing is added to the library: the same title in the same collection, or the wanted ISBN or barcode. The message that follows says so, and its Undo takes back both.
- **Found it** marks a wish found and opens the add form with its details filled in. **Show found** lists the found ones, each with **Look for again**.

## Reading room

**A reader's page.** Choose or enter a reader and select **Open profile**; a device set to a reader opens on theirs. From the top:

- **Their goals** for the year, as rings, when they have set any.
- **What next?** Suggestions for that reader, each with its reason and a **Start** button (see below).
- **Reading**, **Want to read** and **Finished**, each a strip of covers to swipe through. A book being read has **Finished** under it, and one on the list has **Start**. Finished books say their stars and when they were finished, the latest first.
- Books others picked for them, the next volume after their latest finished book in each series, and the notes they have left.

On any book's page you can also set **Want to read**, **Reading** or **Finished** for any reader and save a note.

**Reviews.** A rating can have words with it. On a device set to a reader, anything in any collection has **Write a review** on its page: a few lines or a few paragraphs, saved with that reader's stars and shown under the readers on that page, a long one folded until it is opened. **Change it** opens it again, and **Remove it** takes it away. The form for any reader's reading has a **Review** box as well. A review shows the day it was written or last changed. One that **gives the story away** can be marked so, with a tick under the box: it is then folded for everyone but its writer, behind **Read it anyway**. The home page has a **Family reviews** panel with the newest of the last three weeks (the words of a folded one are not shown there), and the Reading room lists **the family's latest reviews**, each with what it is about. A reader's page lists **their reviews**, and Latest activity says who reviewed what. When another household's library is linked (see [Other libraries](#other-libraries)), a copy's page also shows, under the family's own reviews, how that household rated the same title and what its readers wrote. A kid's device writes its own reader's reviews and nobody else's.

**Quick pass**, at the top of the Reading room, asks a reader what they have read, one book at a time and one press each: **Read this year**, **Read before**, **Reading now** or **Want to read**. It goes shelf by shelf in the order the books stand, one copy standing for every copy of the same book. A tick under a book of a series gives the same answer to the rest of the series still in the pile. **Skip** leaves a book for later, on this device only, and **Back** takes the latest answer back. Whatever has an answer has left the pile, so a pass can be stopped anywhere and picked up again. A book read this year counts towards the year's goal; one read before counts in no year, until its page is told when. At a keyboard the answers are also the keys 1 to 4.

**What next?** works from ratings. In order, it suggests:

1. the next volume of a series the reader is in;
2. a book someone else in the family gave four stars or more;
3. a book by an author the reader's own ratings average four stars or more for;
4. a book in a genre they rate that highly.

It leaves out anything they have finished or are reading, in every copy of it, and anything out on loan. Books that are equally likely change order from day to day. The top three are on the home screen too.

**How was it?** Marking a book **Finished**, anywhere, is followed by a message with five stars. Press one to rate it, and the message makes room for a line about why. Both can be ignored. The line is saved as that reader's note on the book.

**Books read before the app.** A book counts in the year it was finished. For ones read before the library kept track:

- **Many at once:** on the Collection, **Select** the books and choose **Finished…**. Say who read them and in which year, or on which day if you know it.
- **One:** on a finished book's own page, on a device set to a reader, the line beside the rating says when it was finished; press it to change the year or the day.

A year with no day counts for goals and the Year in review, but cannot be placed in a month.

**What should we do tonight?** Picks up to three titles for a reader and genre. Books nobody has touched have no recorded status; the picker labels them and lets you leave them out. It can also pick from any other collection: number fields give maximums (movie runtime is in minutes), and choice or checkbox fields narrow the suggestions. Record **Unwatched** explicitly to use the watch-status filter. Only items that are not on loan qualify.

**The Series page**, under More, shows every series as a row of pictures in reading order. A volume you own is its cover or tile, and opens the copy. A volume you do not own is an empty place with **Wish for it**, which adds it to the wish list. Find a series by name, or show only the ones with a gap or the complete ones. Unnumbered copies come at the end of their row.

**Goals.** On **Profile**, a device set to a reader can say how many books that reader means to finish this year, and how many of anything else: films to watch, puzzles to complete, or a number for any collection you made. Each has its own ring, on the home screen and on their page here, which fills as they go and says whether they are on an even pace. Something counts in the year its reader marked it done. The Year in review says how each goal came out.

**The Year in review**, under More, tells a year for one reader or for the family as a short run of cards to swipe through:

- the number of books finished, over the covers of what was read;
- the year beside the one before it;
- month by month;
- the genres and authors read most;
- the year's awards: the top-rated book, the series most read, the most-lent book and the longest loan, and for the family the reader who read most;
- what was done to the library itself, from its history: how many copies were put on a shelf, how many shelves were checked, what was added to each collection and lent, how many days it was worked on and which was the biggest, and the work month by month. In a year with fewer than five books read this comes straight after the title; in a year with none, the title card itself is **The year the library was built**.

Under the cards is everything finished that year. **Save as a picture** downloads a summary with up to four covers, in the colours you are using. In December a line on the home screen leads to the year so far, and in January to the year just ended.

**Series order** is on the Series page. It uses catalog numbering and confirmed omnibus ranges, and a catalog can record a series' publisher-confirmed last volume, which the page then says and links.

**Family activity timeline.** Shows logged activities, such as a movie watched or a puzzle finished. Log one from an item's page.

## Out on loan

- **Lend books** lends one or more copies to a borrower with a date, and optionally a date they are due back. Books and items from other collections can be lent together.
- **Lend this copy** on a copy's page takes two presses: the person, from the people the library has lent to before, then **In two weeks**, **In a month** or **No date**. A new name is typed once; **Another day** is there for a loan that started earlier or is due on a day of your choosing. Lending several selected cards, and **Lend it** after a scan in Bookstore mode, work the same way.
- **A name is one person however it is typed.** "sam k" and "Sam K." are the same borrower, kept in the spelling used first, and the borrower box suggests the names the library knows.
- **People**, under the list, has a page for each borrower: what they have now (tick and **Return selected**), what they have brought back and how long they kept it, and how long they usually keep something. **A reminder to send** is written for you, asking for what is overdue and easy about what is not; copy it and send it yourself, since the app sends nothing. **Change the name** corrects a spelling everywhere, or joins two names that are one person.
- The page lists everything that is out as cards: overdue copies first, then by due date, then the ones out longest. Each card has the cover, who has it and since when, how long it has been out, and a pill that says how it stands: so many days late, due today or within three days, due on a later day, or no due date. The card's edge takes the same colour.
- **Two more weeks** on a card moves the due date a fortnight on: from the date it had while that is still ahead, and from today once it has passed or there was none. **Pick a date** opens a date box in the card, with **No due date** to take the date away.
- **Remind**, beside each person under People who has something out, opens their reminder already written, with **Copy the reminder** and, where the device can, **Send it with…**. The app still sends nothing itself. People who are late come first.
- The Loans tab in the bottom bar shows how many copies are overdue, and the home screen lists the ones due back.
- Marking a copy returned shows its home shelf for reshelving.
- Lending and returning are recorded in each copy's history, and both can be undone from the message that follows.

## Latest activity

The change history every device already keeps and shares, in plain words and newest first: "Lent Tidewater to Sam, due 2026-12-14", "Moved Dune from G04 to P12", "Ann marked Jane Eyre as finished". Select a line to open that copy.

- **Show** narrows the list to shelving, loans, reading, additions and edits, or checks.
- **Told as a story.** Changes of one kind made in one sitting are one line that opens to list the copies: "Moved 14 copies to Pretty Side · P08", "Ann marked 3 copies as finished". A sitting is one device, one day, with no more than half an hour between one change and the next. A move to another place, a change on another device, or one copy changed twice, keeps a line of its own.
- **Whose changes.** The faces at the top narrow the page to one reader: their reading, their ratings and notes, what was picked for them and what was lent to them.
- **Your face**, on Profile under You, is a mark and a colour of your choosing: your initial until you pick one of the pictures. It stands beside your name on Tonight, on a copy's page, in the Reading room, in Latest activity and in the Year in review, on every device.
- **Profile** is in six parts, chosen at the top: **You**, **Look**, **Home page**, **Bottom bar**, **Touch & motion** and **This device**.
- **Themes of their own.** Besides light and dark there are Paper, Sepia, Forest and Midnight, each with its own ground and panels, and **Day and night**, which is light while the device is in its light mode and dark while it is in its dark one. **Headlines** can be the serif, a sans or a typewriter face, and **Spacing** comfortable or compact. A device on an older version shows the light or dark theme the chosen one stands on.
- **A face of any kind.** Besides the marks offered, any emoji can be typed, or a photo used: it is cut square, made small, and shared like the other photos. Using a photo takes a parent where there is a parent code.
- **Favourites.** A heart on any book, game or film is the reader's own. Their favourites stand as a wall of covers across the top of their home page, the latest eight, and as a strip in their Reading room.
- **A line of your own**, on Profile under You, stands under the greeting on your home page.
- **Pins.** A series, a collection, a bookcase or a shelf can be pinned to your home page, from its own page: **Pin to your home page**. Each is a panel with its covers and **Open it**, **Move up** and **Take it off**. Where the pins come among the other panels is set on Profile under Home page.
- **How it looks** on Profile sets a light or dark theme, an accent colour and the text size, and **The home page** chooses its panels and their order. These belong to the reader the device is set to, and follow that reader to every device set to their name; devices with no reader share one set. **Back to the usual look** undoes them.
- **Profile**, under Settings, gives the device a name, for example "Kitchen tablet" (separately from saying whose device it is). A named device signs the changes made on it, and the name is shown under each of them on every device. The app has no accounts, so this says where a change was made, not who made it. Changes made before a device had a name stay unsigned.
- Changes that arrived from another device are marked **New** until you have looked at the page. Meanwhile the settings button carries a dot, and Settings says how many there are.
- A catalog update, which touches hundreds of copies at once, is listed under Corrections & archives instead.
- **Put it back.** On a parent's device, a line here and in a copy's own history has **Put it back** where the change can be undone: a move, an edit, a loan or a return, a due day, an archiving, an addition, or what a reader said. It first shows what will change. It does not erase anything: it records the opposite change, signed and dated like any other, so the history stays whole. It refuses when the copy has changed again since (it has moved once more, the field was edited again, it has been lent to someone else), and says why. A line that stands for several changes offers to put back the ones that still can be. Shelf checks, collections, wishes and catalog updates are not put back this way.

**Changes appear while you watch.** When another device's changes arrive, the page you are on is redrawn where it stands: the changed copies are outlined for a few seconds, and a message offers to show what changed. Nothing reloads, and the scroll position is kept. A sync is skipped while a dialog is open, and runs at the next check after it closes.

## Insights

**All time**, the last choice under Year on the Year in review, shows charts drawn from the library as it is now, and redrawn when it changes. The old address `#/insights` opens it.

- **Books by genre, format, shelf area and owner.** Selecting a bar opens the collection narrowed to it. The genre chart shows the ten largest and says how many more there are.
- **Added, month by month** and **Lent, month by month**, over the last twelve months, each with a table of the same numbers. A loan that was undone is still counted in the month it was made.
- **Finished, by reader**, from the reading statuses saved on each book.

**What stands out**, above the charts, says up to four things the numbers show, each as a sentence with a button that opens what is behind it: the month the most books were finished, the author and the genre read the most, the fullest shelf nobody has read from, a loan that has been out a fortnight or longer. A finding is only made when there is enough to go on, so a new library has none. For recipes it says which is cooked the most, how many have never been made and which favourites have not been made for a month; for puzzles, what is on the table, the quickest and the slowest, and how many have never been completed.

**Charts of** chooses another collection. Recipes also have **Cooked the most**, **Cooked, month by month** and, where the device had a reader, who cooked; puzzles have **Completed, month by month**. Its page has a ranked list for every field with choices that has two or more in use (a genre, how many play, a status), one for each date by year, what was added month by month, and what each reader has watched, played or completed. A bar opens that collection narrowed to it.

The catalog's original copies carry no date of their own, so "added" counts copies added through the app and acquisitions the catalog dates.

## Puzzles, movies and your own collections

**Watched, played, completed.** Every collection has its own word for done: a film is watched, a puzzle completed, a game played. On a device set to a reader, anything in any collection can be:

- put on that reader's list, or marked done, with the two buttons under its title on its own page (books have **Reading** as well). Pressing the one that is set takes it away again;
- marked done in one press from its card, once it is on the list;
- rated: the same message with five stars follows marking it done;
- suggested: a **What next?** strip heads each collection, with what is on your list first, then what the family rated four stars or more, then what you have not done yet;
- counted: the Year in review has a **Beyond books** card with how many were watched, played or completed. A reader can set a goal for any of them; the year's own number counts books only.

Open the picker at the top of the collection page to switch between Books, Puzzles, Movies and Recipes, or to make your own.

- **Create collection** starts from a blank layout or a template: Puzzles, Movies, Games or Recipes (see [Recipes](#recipes)). Fields can be text, long text, number, date, photo, checkbox or choice. Choose which field is the card title, which photo is the cover, and up to three details to show on the card. The preview uses a saved item when there is one.
- The Games template is for games bought to download: genre, how many play, a status, the platform, the day you got it, and ticks for all achievements and a favourite. It has no storage place, so its page counts games and how many are played instead of shelves and loans, and a game cannot be lent. A game that carries its **Steam app ID** (the number in its address in the Steam shop) has three links on its page. **Open in Steam** opens it in the Steam program, and is there on a computer only. **Steam store page** and **Steam news** open its page and its news in the Steam shop on the web, on any device; a phone set to open Steam's links in the Steam app shows them there.
- **Fill in from Steam**, in a games collection's menu, reads the text of Steam's licences page: on Steam's website, **Account details**, then **View licenses and product key activations**, copied whole and pasted in. It gives each game it can name the day it was got, and lists what the account owns that is not in the collection, to be ticked and added. Nothing is sent anywhere and no password is asked for.
- **Quick pass**, for a collection whose things have a **Status**: one thing at a time, with a button for each status and a tick for a favourite. It is in the collection's menu and beside the strip of stages, which says how many are left to sort.
- **Sort by** puts a collection's page in order: by title, by any field with choices, by a date with the newest first, by a number, or by the family's rating. The order is kept on this device for each collection.
- **Select**, then **Set…**, gives several things of one collection the same value at once: a status, a genre, a tick. A thing with a **Status** has its choices as buttons at the top of its own page, set in one press.
- While covers are still arriving from the family's other devices, the page says how many are on this device so far.
- A collection whose things have a **Status** shows a strip of how many are at each stage, with a button for each: press one to see only those, and again to see all.
- **Play tonight**, on a games collection, asks how many are playing and, if you like, a genre, and deals three games: favourites first, then what is being played, then what nobody has played. **Not these** deals three more. It stays opened or shut as you left it.
- The home page has a **Your collections** panel: each collection with its count and something from it for today. Like every panel, it can be moved or turned off on Profile.
- Every collection's page has a **menu for each field with choices** (a genre, a format, a status) listing the values in use and how many each would show, and a chip for each tick. They narrow the page together with the search.
- **Edit collection** renames and hides fields. Values are kept under permanent field IDs, so nothing is lost.
- **Search scope → Everything** searches all collections at once, including copies on loan.
- **Import CSV** adds items from a spreadsheet, after you map its columns to fields.
- **Add new items by barcode** adds several new items in a row. For books you already have, use **Shelve by scanning** instead. **Move a stack** gives several copies a new shelf, cabinet or box in one step.
- After a CSV import, a scanned stack or a moved stack, the message that follows offers **Undo**.
- **Shelf inventory** checks a location: mark what is there, what is on loan and what is missing. It is for cabinets, boxes and any shelf that is not in a bookcase; those are checked in their bookcase. It also prints QR labels for any of them.
- **Shopping check / barcode lookup** (other collections) looks up a product barcode to see whether you already own it.
- Puzzles can record a missing piece and where the gap is, and keep a history of each time one was finished, with who did it and a photo.
- **On the table**, on a puzzle's page: **Start this puzzle** notes the day and who is doing it. **Completed today** then writes the completion into its history with how many days it took, the first and the last both counted; **Put it away unfinished** takes it off the table and counts nothing. The page says how often it has been completed, the fastest time and the last day, and **Add a photo of it finished** keeps one picture of it done.
- **Puzzle next**, on the Puzzles page, shows what is on the table and which day it is on, then deals three to do next: choose a size and who is sitting down, and puzzles new to them come first, then what was done longest ago, with any that has pieces missing last. **Not these** deals three more.
- Lending a puzzle with pieces missing asks first, naming it.

Books keeps its own specialized catalog, ISBN and reading tools. Every item in every collection has its own copy ID.

## Recipes

Every library has a **Recipes** collection, in the picker beside Puzzles and Movies: a photo of the dish, a course, how many it serves, how long it takes, who it is from, and three long texts: **Ingredients**, **Method** and **Notes**. **Create collection → Recipes** makes another of the same kind under a name of its own, such as Baking. A library that made its own recipe collection before Recipes was standard keeps that one, and is not given a second.

- **Write one line for each ingredient and each step.** A line that ends with a colon (`Dough:`) becomes a heading over the lines after it. A heading stands over something: a line with a colon and nothing under it, as when every line was typed with one, is an ingredient or a step like any other. Steps are numbered for you, so a number typed in front of one is dropped.
- **A recipe's page is laid out to cook from.** The dish's photo across the top when there is one, the facts under the title, the ingredients beside the method on a wide screen and above it on a phone. Press an ingredient to tick it off while you cook; the ticks are not saved.
- **Add or arrange photos**, at the foot of the page, shows a **Photo here** button between every two steps, and one for the dish itself. Choose one photo or several: they are made smaller, as every photo is, and set into the method at that place. Each photo then has a caption to write, **Up** and **Down** to move it, and **Remove**. **Done with photos** puts the page back.
- **A recipe with no photos has no empty frames.** The page is the title, the ingredients and the method, and nothing stands in for a picture that is not there.
- In **Edit recipe**, a photo in the method shows as a line reading `[Photo 1]`, with its caption after it. Move that line to move the photo, and delete it to take the photo out.
- **½×, 2× and 3×**, under the title, make the recipe for fewer or more: every amount in the ingredients changes, fractions included (`1 1/2 cups` doubled is `3 cups`, `3 eggs` halved is `1½ eggs`), and so does how many it serves. An amount said twice, as in `200 g (7 oz)`, changes in both places; a size, as in `1 (14 oz) can`, does not. The method reads as it was written, and nothing saved is changed: the page goes back to 1× when it is opened again.
- **Start cooking** shows the recipe a step at a time, in type large enough to read from across the kitchen: what you need first, with each ingredient to tick off, then each step with the photos that follow it. **Next step**, a swipe sideways or the arrow keys move on. The screen is kept awake while it is open, on a device that allows it.
- **A step that names a time** (`simmer for 20 minutes`, `bake 1 hour 30 minutes`, `rest 10-15 min`) has a **Start a timer** button. Timers keep counting while you read other steps, and one that runs out chimes, buzzes and says which step it was for. They run only while the cooking screen is open, which asks before it closes with one still going.
- **Paste a recipe**, at the top of **Add item** in a recipe collection, takes a recipe as plain text, copied from anywhere (a website, a message, a note, a chat assistant, a caption, a page of a book), and sorts it into the form: its name, how many it serves, the time, who it is from, the ingredients, the steps and any notes. Headings such as *Ingredients* and *Method* are followed where the text has them. Where it has none, the lines are told apart by what they say and where they stand: a line with an amount is an ingredient, and so is `salt` or `fresh basil` among them; a line that begins as an instruction does is a step; what follows the last step and tells no one to do anything is a note. Check the boxes and save as usual. Only what is pasted is read: the app does not fetch a recipe from a website, and a web address in the paste is kept as words under **From**.
- **A recipe copied from a website brings the page with it**, and the page is left out. Each line is judged by the kind of line it is, not by one website's wording: buttons (*Save*, *Print*, *Rate*, *Jump to recipe*), ratings and counts, a label that came without its value, the words that stand in for a picture and the credit under it, the nutrition panel, comments, other recipes, and what the page says about itself. A price beside an ingredient is taken off, and on a shop's page so is what it sells under each one; a time said twice (`5 minutes mins`) is said once; an amount on a line of its own is joined to its ingredient; and a first step that only says to gather the ingredients is dropped, because **Start cooking** begins with them. A line that stands over the ingredients after it becomes a heading (`CHILI SEASONING` is `Chili seasoning:`). A whole page pasted from top to bottom is read for its recipe card: the story above it is passed over.
- **However it was written down.** Ingredients ticked with boxes or bullets, and steps counted with numbers, `Step 1`, emoji or a number on a line of its own, lose their marks. Lines that a book or a card broke in two are joined, and an amount run into its word (`3garlic cloves`) is parted from it. A card's details on one line (`Prep 15 min | Cook 20 min | Serves 4`) or in brackets (`(serves 12, takes 2 hours)`) fill **Serves** and **Time**. A method written as one paragraph becomes a step for each sentence. A list written on one line (`2 cups flour, 1 tsp salt, 3 eggs and 1 cup milk`) becomes a line for each thing, and a recipe told in one breath, as it is dictated into a phone, is parted into what is needed and what is done. A card with blanks nobody filled in (`Prep time: ______`) loses them, and a label says which line is the name (`Recipe: Cheese Scones`). How many it is for is read wherever it is said: `(for 6)` under the name, `Makes 3 dozen.` after the last step. Headings in a few other languages are followed as well (`Ingredientes`, `Zutaten`, `Zubereitung`, `Preparazione`). A letter's hello and goodbye are left out, and whoever signed it goes under **From**, as does a name in the title (`Gran's Shortbread`).
- **From a chat, an e-mail, a forum, a book.** Of a conversation copied whole, only what the person who wrote the recipe out said is read, and what was asked for can give it its name (`can you send me the recipe for those cheese straws`). An e-mail's headers, its signature and what the mail program added are left out; one that was sent on is from whoever wrote it first, and no e-mail address is ever kept. On a page of comments or a forum thread, the post with the recipe is read, and it is from whoever posted it. A page out of a book loses its page number and running head, whoever gave the recipe to the book goes under **From**, and a second recipe that begins lower on the page is left out by name. A name set in capitals across two or three lines (`SMOKY BEAN`, `HOTPOT`) is put together again, and cells copied out of a spreadsheet are read as the lines they were.
- **Nothing is left out unseen.** Under the paste box, **Left out** lists every line that was not put in a box, to copy back if one was the recipe's after all. What the page says of the dish is shown there too, with **Put this in Notes**. Where the paste has no line for the name, it is worked out from what the page or the writer calls the recipe, and the form says so, so that you check it. A recipe typed by hand, with no sign of a website in it, keeps every line of the recipe itself: only a hello, a goodbye and the like are left out. A paste far longer than a recipe (more than 2,500 lines or 150,000 characters: a whole site, a whole book) is read only that far, and the form says so.
- A recipe can be put on a reader's list (**Want to make**), marked **Made it**, rated and reviewed like anything else.
- **A recipe cooked to its last step is counted.** Pressing **Done** on the last step of **Start cooking** notes the day, once for a meal however often it is opened, and the page says how often it has been made and when last (**Made** 3 times, last on 12 Jan).
- **Add to shopping list**, under a recipe's title, puts its ingredients on the family's shopping list at the size the page is showing: at 2× the amounts are doubled. Headings are left out.
- **Shopping list**, at the top of the Recipes page, is one list for the whole family, synced like everything else. The same thing from several recipes is one line with the amounts added up (`2 onions` and `1 onion` are `3 onions`), and says which recipes it is for; amounts in different measures (a cup and a gram) stay on lines of their own. Press a line to tick it off in the shop, and it moves to the bottom. **Add something** is for what no recipe asked for. **Copy as text** copies the list as plain lines to send however you like: the app sends nothing itself.
- **This week's meals**, on the Recipes page, is seven days from today. **+ Add** puts a recipe on a day, or a few words for a day with no recipe (*Leftovers*); **Plan it**, on a recipe, asks which day. **Fill the week** suggests something for each empty day: favourites and what is on a **Want to make** list first, what has not been cooked for a while before what was cooked this week, and no desserts, drinks or breakfasts. **Add the week to the shopping list** adds every planned recipe's ingredients in one press.
- **Dinner and shopping**, on the home page, says what is planned for tonight with **Start cooking** beside it, the next days, and how much is left on the shopping list. It is there only when there is something to say.
- **What can I make?**, on the Recipes page: tick what is in the house, or type it, and the recipes are listed by how little they still need, each naming what is missing, with a button that adds only that to the shopping list. What is ticked is remembered on this device. Water is taken as being in every house.
- The search on the Recipes page reads the ingredients too, so `leek` finds every recipe with leeks in it.
- On a kid's device a recipe can be read, ticked off, cooked, rated and reviewed; its text and its photos, the shopping list and the week's meals are a parent's to change.

Any collection of your own can have **Long text** fields, for writing that runs to several lines.

## Other libraries

A second household can keep its own library with this same app, in its own private repository. Each household then **links** the other's and can look through it, knowing it is in another house.

**What a linked library shows.** Its collections kept apart, as they are at home: Books, Puzzles, Recipes and whatever else that household made, each with its count and its own search. A book or a thing opens on a page of its own that says **At** that library, **in another house, not on your shelves**. The page has its details and photos, who there is reading it or has finished it, their stars and reviews, and whether it is **out on loan** there, without the borrower's name. The household's wish lists have a part of their own, and a wish for something you own says **You have this**. Something both houses own says **You have this too**, with a way to open yours. In Bookstore mode, a verdict adds which linked library has the book.

**Woven into your own library.** The search, on the home page and behind the button in the header, also finds what is on a linked library's shelves: under a heading of its own, **At** that library, each row marked **In another house**, with a row that opens the whole of what was found there. On the **Wish list**, a wish a linked library already owns says so (and whether it is out on loan there), with **Ask to borrow**. That button, which a linked copy's own page has too, writes a short message for you to copy or share: the app sends nothing itself. A recipe of theirs can be made for more or fewer and cooked from a step at a time, like one of your own.

**Kept up to date by itself.** A linked library that has not been looked at today is looked at again, quietly, a few seconds after the app opens or is come back to, when the device is online. **Look again** is there for when you cannot wait. A library that cannot be read (a key that ran out, no connection) keeps what was here, says why on the Libraries page, and is not asked for again for an hour.

**What it does not show, and cannot do.** Shelf codes and where things are kept, notes, borrowers' names, the reasons on wishes, the history and the parent code are left out. Nothing of a linked library is added to yours, counted in your numbers or sent to your repository. The app only ever reads a linked library: there is no button that changes one, and with a read-only key GitHub would refuse a change in any case.

**Linking one** (More → Explore → Other libraries → **Link a library**) asks for three things: a name to show it under, its private repository as `owner/name`, and a **read-only key** its owner made for you.

**Making a read-only key** is done by the library's owner, on GitHub, signed in to the account that holds the library:

1. Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
2. Repository access: **Only select repositories**, and that library's private repository alone.
3. Repository permissions: **Contents → Read-only**. Nothing else.
4. Give it an expiry date, generate it, and pass it on privately together with the repository's name.

Things to know:

- **A read-only key reads the whole repository**, not only what this app shows. Give one only to people you would hand the whole library to, and revoke it on GitHub to end the link from your side.
- **Links are kept on the device**, sealed with everything else it saves, and are not shared with the household's other devices. Link it again on each phone that should see it.
- **It is looked at when you open the page**, if a quarter of an hour has passed since the last look, and whenever you press **Look again**. What was seen last stays on the device, so it can be browsed without a connection; the page says when it was last looked at.
- **When a key runs out**, the page says so and goes on showing what it had. **New key** takes the replacement.
- **Unlink** removes the library and its key from the device.
- On a kid's device a linked library can be looked through; linking, unlinking and changing a key take a parent.

**Setting up a second household.** Whoever owns the GitHub account can do all of it, so the other household needs no account of its own:

1. Create a second **private** repository, initialized with a README. It needs no catalog file: a library started without one is filled by adding copies by hand.
2. Make a key with **Contents → Read and write** for that repository alone (see [Backups & sharing](#backups--sharing)). The other household signs in with that repository's name and this key, on this same site.
3. Make a read-only key for each direction: one for their repository, which you link at home, and one for yours, which they link there.

The two libraries never write to each other. Each household changes only its own, by signing in to its own repository, and that rests on the keys: a household holds a read-and-write key for its own library and a read-only one for the other.

## Check-up

One page under Settings says how everything stands on this device, what needs someone first:

- whether everything on the device has been shared, or what is waiting and why;
- whether the device has the newest version it has seen (a device takes a new version by itself; the app does not record which version each of the family's other devices runs, so each device answers for itself);
- when the device last made a backup and what has changed since;
- when its password runs out, if it has been told;
- how much of the repository's space is used;
- whether the browser has promised to keep the library on the device, with a button to ask it to;
- on a parent's device: whether a parent code is set, notes to a parent that are waiting, copies that are overdue, and the loose ends.

Each line has a tick, an exclamation mark when it needs you, or an "i" when it is only worth knowing, and the button that puts it right. Settings says how many things need you, and the settings button carries a dot while any does. The check-up reads what the device already knows and sends nothing anywhere.

## Corrections & archives

This page has the Archive and, below it, the catalog's paper trail.

**The Archive** lists every copy that was archived, the latest first: what it is, where it stood, when it left and on which device, and, for a double that was merged, the copy it was merged into. Type a few letters to find one. **Bring back** returns a copy to the library as it was, and the history records that it was brought back; pressing a line opens the copy's page, which has the same button. Only a parent's device can bring a copy back. Nothing is ever deleted from the Archive.

- **Reference sections.** Search each original audit and correction list. Entries are shown as recorded at the time, not reinterpreted as current judgments. They do not create books or override finalized records.
- **Needs photo.** The only status filter is for Identification Queue entries marked "Needs photo". Older optional and resolved audits remain historical.
- **Handoff matches to review.** Open questions from the latest inventory.
- **Browser edits preserved.** Personal values that differed from a catalog update, kept as you had them.
- **Original files.** Links to the unchanged originals in the private repository. They open only for people invited to it.

## Backups & sharing

The page is in cards: **Space**, **Back up**, **Restore**, **Another device** and, below them, the sharing with the family's repository.

**Space** says how big the family's repository is against the 1 GB GitHub recommends staying under, with a meter, and what is in it now: the photos, the catalog, the changes to the library, the history and anything else. **The largest photos** lists the biggest ones by what they are of; each opens its copy, where a photo can be retaken or removed. The repository's size is GitHub's own estimate, and includes the earlier versions of files that GitHub keeps, so it is bigger than what is in it now. The folders are measured when this page is open and something in them has changed, never during an ordinary sync; **Measure again** does it on request. It also says how much room the library takes on this device.

**Add a device**, under Settings, sets up a phone or tablet for someone in the family in four steps: a code to scan that opens the library on the new device, how to make that device its own password on GitHub, what to type to sign in, and making the device theirs. The password is made by you, on GitHub; the app never makes, shows or keeps one readable.

Edits, additions and archived copies are stored in this browser only, encrypted (see [Security](#security)). Back up regularly. The catalog itself is also kept on the device once it has been loaded.

**Backups**

- **The device keeps count.** Under the button, each device says when it last downloaded a backup and how many changes the library's history has gained since. After a month with twenty-five changes or more, or three hundred whenever, a parent's home page says it is time, with **Back up now** and **Not on this device** (for a device that is never the one to keep backups). The count is this device's own: it does not know about a backup another device made, or one made before the device started keeping count.
- **Download family backup** saves one JSON file with all records, archived copies, change history, the whole catalog, your collections, and the photos stored on this device. If photos cannot be read, it offers a catalog-only backup.
- **Protect a backup with a password.** Downloading asks for an optional password. With one, the file is encrypted and can only be opened with that password; restoring it asks for the password. A forgotten password cannot be recovered. Without a password the backup is readable by anyone who has the file, so keep it somewhere private.
- **Restore family backup** shows a preview of collection totals, changed records and photo replacements before anything is merged. On a device with no catalog, restoring also loads the catalog from the backup. Records are matched by copy ID only, never by title, and records missing from the backup are not removed. Older catalog-only backups still restore.
- **Export current CSV** saves every record with its copy ID, archived flag and collection. Historical-only records are included and flagged.
- Photos are kept on each device and shared between signed-in devices (see below). A backup also carries the photos of the device that made it.
- If saved browser data cannot be read, the app shows the catalog without your edits and refuses to save, so the damaged data is not overwritten.

**Shared updates (syncing family devices)**

1. Set up the family's private repository once (see [Setting up the private repository](#setting-up-the-private-repository)) and invite the family members who will contribute.
2. Each person creates their own fine-grained token (it starts with `github_pat_`), limited to that one repository, with Contents read and write permission and an expiry date. Other kinds of token are refused.
3. On each device, sign in with the same `owner/repository` and that person's own token.
4. The first sign-in locks the device under that token, loads the catalog onto it and reloads the page. Enter the token once more to open the library and start syncing.

How it behaves:

- The token is kept in the tab's memory only, until you sign out or reload. Let your browser or password manager save it, and filling it back in is one tap.
- A token that expired still opens the device, but GitHub refuses it and the status shows **Sync problem**. Make a new token and enter it in the form on this page.
- **When this device's password runs out.** GitHub does not let a web page read a token's expiry day, so you tell the device once: the day is beside the token's name on GitHub. From two weeks before, the device says so on its home page and in the check-up, with the steps to replace it. The day is kept on the device only, and is forgotten when the device takes a new token, so that you set the new one's.
- Each connected, visible tab checks every 30 seconds, and at once when you come back to it or the connection returns. **Sync now** checks immediately.
- A problem with syncing is said once in a message, and stays on the status at the top of the page until it is solved.
- When two devices changed the same thing, **Sync now** shows both versions side by side and asks which to keep. **Decide later** changes nothing.
- Edits made offline stay on the device and sync when the connection is back.
- The private file holds changed copies, reader notes, borrower names, wish lists, saved shelves, bookmarks, named lists, ratings, reading goals, the bookcase's layout, each reader's look and collections.
- **The history is kept beside it**, in the repository's `history` folder: a file for each month (`2026-12.json`), and a second for a month that outgrows one. So the shared file does not grow with every change, and no file grows for ever. A device writes only the month it has added to.
- **A check that finds nothing new downloads nothing.** GitHub's list of files says whether the shared file or the history has changed since this device last read them; only what has changed is fetched.
- **Photos are shared too.** Each photo is a file in the private repository's `photos` folder. A photo added on one device, including a fetched cover, appears on the others after their next sync. When two devices replace the same picture, the shared one is kept on both. Up to sixty photos are sent or fetched per sync; the rest follow.
- **Photos are kept small.** Every picture, taken or fetched, is reduced to at most 1,000 pixels on its longer side and saved as a JPEG.
- **A photo taken again replaces the old one**, in the `photos` folder and on every device. GitHub still keeps the old picture in the repository's history, as it does with every file. So a new photo waits two minutes before it is sent, and one you take again in that time never reaches GitHub at all. **Sync now** sends it at once.
- **The last syncs** are listed under the sync status: when each was, how long it took, what it read and wrote, and any trouble, with **Copy this report**. A sync that found nothing to do is not listed, and the same trouble again is counted on the line it has. The report names neither the repository nor anyone.
- **A change of layout is checked.** After a device has written the shared library in a new layout, it reads back what GitHub now holds, by the fingerprints GitHub gave, and compares it with what it sent. If they differ it says how, and writes nothing more until **Sync now** is pressed.
- Keep downloading backups as usual.
- Use the same version of the app on every device. A device on a version older than the one that last wrote the shared library says **Sync problem** and changes nothing there until it has taken the update (see [New versions](#new-versions)); what was done on it meanwhile is shared then.

Signing in is what connects a device, so every open library is syncing unless it has no connection.

## The parent code

Six digits that make a device a parent's, set on **Profile** under **This device**. Once the library has a code, every device is a kid's device until the code is entered on it, and a new device starts as one. With no code, every device can change the library, as before.

- **A kid's device reads and searches everything**, and keeps what is its reader's own: their reading, ratings and notes, their bookmarks, goals and look, and the wishes they asked for. It can add a wish, log an activity and pick a book for someone.
- **It cannot change the library itself.** It cannot add, edit, move, lend or archive anything; check or scan a shelf; change a collection, a bookcase, a list or a saved shelf; take or fetch a photo; restore a backup; name the device; or sign out. A thing's own Status, such as a game's, is the library's too.
- **Whose device it is stays put.** A kid's device that is nobody's can be made someone's once, by choosing a reader the library knows. Changing it afterwards, or adding a reader, takes a parent. It can still open another reader's Reading room to look.
- **What takes a parent says so**, with **Ask or unlock**; the main buttons a kid's device cannot use are left off the page. The rule itself is applied where everything is saved, so it holds whichever button was pressed. What arrives from other devices was allowed where it was made.
- **Unlocking is for ten minutes**, unless **Until I lock it again** is chosen: then the device is a kid's again by itself. The face in the header carries a lock on a kid's device, and the minutes left on one that is open for a while; pressing it leads to the code, or to **Lock it now**.
- **A note for a parent.** Instead of the code, a kid can leave a line about what they wanted, and about which book when one was open. It shows at the top of the home page on every parent's device with **Done** and **Not now**, and the answer shows where it was asked until **OK** puts it away. A note only asks: a parent still makes the change.
- **A kid's device has pages of its own.** Its home page is about its reader: the day's pick, their reading and list, what was picked for them, their goal and what is new. Loans due, the week's changes, series to complete and saved shelves are left to the parents. The Reading room stands where Loans was in the bottom bar, and Loose ends, Corrections & archives and Add a device are left out of More and Settings.
- **The kids at a glance.** A parent's home page has a line for each reader a device was handed to: what they are reading, how their year stands against their goal, and whether a note is waiting, with the way to their Reading room.
- **Hand it to a kid**, on a parent's device: a name and a face, and one press makes the device theirs and a kid's. A new name becomes a new reader.
- **Make it a kid's device** hands a parent's device back. **Change the code** makes every other device a kid's until the new code is entered there, and **Remove the code** lets every device change the library again.
- **The code is kept nowhere.** The library holds it scrambled (PBKDF2 with SHA-256, 600,000 rounds, a random salt), and a device holds only which code it was opened with. After five wrong tries, each further one has to wait.
- **It is a guard rail in the app, not a lock on the repository.** Every signed-in device holds the same GitHub password, and a device learns of the code at its next sync. Whoever owns the repository can take a forgotten code away by removing `locks` from `anderson-library-sync.json`.

## Using it without a connection

Sign in online once on each device. When Bookstore mode says **Ready for offline browsing**, that device can open the library without a connection: **Use offline** takes the place of Sign In and opens the device with your password alone. The library, wish list and ISBN matching against your own shelves all work.

While there is a connection, the app always loads its latest version and refreshes the saved copy. The saved copy is used when the connection fails or is too slow to answer. The app and its styles are saved this way. The catalog is kept separately in the device's storage, encrypted.

## New versions

The app keeps a copy of itself on each device, so a new release arrives a little after it is published. When the app notices one, a bar above the bottom bar says **A new version of the library is ready** with **Reload now** and **Later**. Reloading fetches the new release and opens the library again without asking for the password; nothing you have recorded is lost. The first time a new release opens, **What's new** lists what changed in plain words. **Settings** shows which version this device is running, with **Check for a new version** and **What's new**.

**A version the device cannot do without is taken by itself.** When the shared library was saved by a newer version, this one cannot read it. Instead of a sync problem, the device fetches the new version and reloads once nothing is open and nothing is being typed, staying signed in. If the new version is not published yet, or was taken and still cannot read the library, it says so as an ordinary problem.

So that the reload does not ask for the password, the page leaves it for the one that loads next: sealed under a key made for that one reload, which the browser holds and does not give out in readable form. The sealed note travels in the tab and the key in the device's storage, neither is any use without the other, the note is good for one minute, and the next page removes both as it starts, whether it used them or not. Any other reload, and closing the app, still ask for the password.

For whoever changes the code: `node stamp.cjs` writes the release's fingerprint to `version.js`, and the tests fail until it has been run. What changed goes at the top of `whats-new.js`.

## What leaves your device

- **Nothing**, for browsing, searching, editing, lending and backups. There are no trackers, and pages never load pictures from other sites.
- **Open Library** receives an ISBN when the app needs a title for one you scanned or typed, shelving by scanning included, and once more when it fetches that book's cover. When you choose **Find covers** and press **Look them up**, it receives the title and author of each book being looked up, and nothing else about them. Covers are served by the Internet Archive, which Open Library belongs to.
- **UPCitemdb** receives a product barcode when you scan or look one up in a non-book collection.
- **Steam** learns which game you opened only when you press **Open in Steam**, **Steam store page** or **Steam news** on a game: the link carries that game's number and nothing else, and the app asks Steam for nothing by itself.
- **GitHub** receives your shared file and your photos when you sign in, and only in the private repository you chose. The catalog is read from that same repository.
- **A linked library** (see [Other libraries](#other-libraries)) is read from GitHub with the read-only key kept on the device. Nothing is sent to it.

The published site holds the app only. The catalog, the original files and everything the family records stay on the family's devices and in the private repository.

## Security

What the app does:

- **The catalog is not published.** It is loaded from the private repository, or from a backup, and kept on the device.
- **What a device saves is encrypted.** The catalog, your edits, the change history, small settings and every photo are stored sealed with AES-256-GCM under a key made on that device. The key itself is stored locked under your token (PBKDF2, 600,000 rounds), so the saved library cannot be read, by another site at the same address or by someone copying the browser's files, without the token. Each sealed item is tied to its own name and fails to open if it was altered or swapped.
- **The library opens only after a sign-in.** The first time, GitHub has to accept the token for the device's own private repository, and the device is locked under it. After that the token opens the device, with or without a connection. See [Signing in](#signing-in) for what this does and does not protect.
- **Three things are stored readable:** the locked key, the repository's name (to fill in the sign-in form) and a count of edits not yet shared (to warn before a reset).
- **Only this site's own scripts and styles can run.** A Content-Security-Policy in `index.html` also limits the page to contacting GitHub, Open Library (and the Internet Archive, for covers) and UPCitemdb.
- **Everything recorded is shown as text.** Titles, names and notes are never treated as page code, whether they come from a backup, a shared file or a lookup.
- **The token is kept in memory only.** The app never writes it to storage, and forgets it when the page reloads. Only fine-grained tokens are accepted.
- **A password manager can remember the token.** The sync form is marked up as a sign-in form, with the repository as the username and the token as the password, so a browser or password manager can save and fill it. That keeps it out of the page's own storage, which every site at the same address can read.
- **CSV exports are safe to open in a spreadsheet.** Cells that would run as formulas are written as plain text.

What only the owner can do:

- **Protect the GitHub account** with two-factor sign-in or a passkey. Whoever can push to this repository controls the code every family device runs.
- **Invite family members to the private repository only**, never to this one.
- **Give each token an expiry date**, and revoke a token when a device is lost.
- **Know that every site published from one GitHub account shares one address.** Browsers treat `account.github.io/one` and `account.github.io/two` as the same site, so each can read what the other saves on a device. A custom domain for this app, or publishing it from its own GitHub organization, separates it.

Still public: the name of this repository and its address, and its earlier history unless that is rewritten.

## Setting up the private repository

The private repository holds what the app uses:

| File                            | What it is                                                              |
| ------------------------------- | ----------------------------------------------------------------------- |
| `anderson-library-catalog.json` | The catalog. You put it there; the app only reads it.                    |
| `anderson-library-sync.json`    | The family's shared changes. The app creates and updates it by itself.   |
| `history/`                      | What happened to the library, a file for each month. The app creates and fills it. |
| `photos/`                       | The family's photos, one file each. The app creates and fills it.        |

1. Create a **private** GitHub repository, initialized with a README.
2. Add `anderson-library-catalog.json` at the top level. The original files and the tools that build the catalog can live there too.
3. Invite the family members who will contribute.

A library can also be started without a catalog file: sign in to a private repository that has none, and add copies by hand.

The catalog file has this shape:

- `version`: `1`.
- `library.books`: the original records, one per physical copy, each with a whole-number `_source_row`.
- `library.audits`: named lists of historical corrections, shown in Corrections & archives.
- `library.files`: names of the original files, kept in a `source/` folder of the private repository.
- `library.seriesEnds` and `library.collectedVolumes` (optional): how many volumes a series runs to, and which volumes a collected edition holds.
- `handoff`: the latest dated inventory. It holds only what differs from the original records (`rows`), copies added since (`added`), shelf placements, and questions still open. The app rebuilds the full records and the field-by-field list of changes from it.

**Updating the catalog.** Replace `anderson-library-catalog.json` in the private repository. Each device loads the new file the next time it signs in, then:

- Every value the older catalog supplied follows the newer catalog.
- Every edit the family made is kept. Where an edit and the new catalog disagree about the same field, the edit stays and the difference is listed in Corrections & archives.
- Copies that are new in the catalog are added.
- The shared file carries on as it is. Devices that are still to update, and the shared file itself, are brought up to the new catalog in the same way.

This works whether the catalog's date changes or only its contents do.

## How the catalog is kept

The rules the app follows:

- **Originals are never changed.** The original records are kept as they were supplied. Every correction is recorded beside them.
- **A copy is identified by its ID, never its title.** Imported copies use their original worksheet row: `source-row-N`. Same titles with different IDs stay separate.
- **Nothing is inferred.** No missing authors, ISBNs, editions, owners or dates are filled in by guesswork. Blank fields stay unknown.
- **Unknown bindings show as Unknown.** The source value, including "Unverified" or blank, remains unchanged in the copy's details.
- **Audits are linked only by explicit reference.** A shelf or title that looks similar is not treated as proof that an audit belongs to a copy.
- **A copy can be kept for the record without being counted.** When it is unresolved which old record matches which physical copy, the old records are kept as historical only and left out of the counts.

When a device that already holds personal edits receives a newer catalog, it first saves a pre-update backup, then applies each changed field only where your value still equals the original. Your differing values, manual copies, archived flags and history are kept, and the differences are listed in Corrections & archives.

## Working on the code

**Layout.** Every script is a plain file; there are no modules and no bundler. `index.html` lists the scripts. `vault.js` encrypts what the device saves; `boot.js` asks for the password when the device is locked, loads the catalog saved on it and then runs the other scripts in order. `app.js` holds the catalog, storage and filtering, `navigation.js` the pages, `family-sync.js` shared updates, and the other scripts one feature each. The last four are about movement and touch: `endless.js` (the collection as one list, and its rail), `opening.js` (a copy's page out of its cover), `gestures.js` (swipes, the peek, pull to sync, the header, and the switches for them) and `moments.js` (celebrations, rings and counts); their styles are in `motion.css`. `loan-cards.js` draws a loan as a card and writes the reminders. `qr-label-code.js` is third-party (see `QR-LICENSE.txt`).

**The shared library.** `history-store.js` says how the library lies in the private repository: the shared file in layout 5, without the history, and the history in its monthly files. (Layout 4 was the same before the shopping list and the week's meals; layout 3 before reviews, long text fields and photos set inside a text; layout 2 had no parent code, and layout 1 kept the history inside the file. All four are still read.) A device's history meets the shared one by a three-way merge, so an entry removed from the repository is removed on every device at its next sync, and is not put back by one that still held it. An app refuses a layout later than it knows and never writes over it, so one that would drop the parent code, or remove photos it does not know are in use, cannot sync until it has taken the update. `freshStart`, in the same file, clears a history down to what the app still goes by: the latest check of each place, readers, loans and each copy's day of arrival. It writes finish days onto the readers' own entries first, and leaves one entry for each year with the numbers the Year in review shows. It has no button in the app; it is meant to be run over the repository's files.

**No inline code.** The Content-Security-Policy blocks inline scripts, inline event handlers and inline styles. Put behaviour in a script file and appearance in a stylesheet.

**Tests.** With Node.js installed:

```
node tests.cjs
```

The tests run the real app logic against a minimal stand-in for the page, using a small invented catalog. They cover starting with no catalog, rebuilding records from a catalog, a newer or corrected catalog arriving, distinct copy identities, unknown bindings, contained-work lookup, typo search (two letters swapped included), backup validation, saving and storage failure, catalog updates, CSV export, series guides, ISBN matching, the guided ISBN pass, loans and due dates, wishes, protected backups, the device's encryption, photo sharing, collections, filter counts, saved shelves, undo, the activity list, the home screen for the family and for one reader (the day's pick, series nudges, one-tap statuses, the search box, what arrived from other devices), the charts' numbers, the shelf map, bookmarks, what each copy's card says, ratings, named lists, selecting several cards, the Series page's rows, reading goals, a reader's look and home panels, the year in review with its comparison and awards, books finished in years gone by, what to read next, the Bookstore's verdict, the wish list's groups, each collection's word for done, the Tonight suggestions, a copy's history in words and what goes with it, where a new book belongs, the bookcase's layout, a bookcase for each shelf area, checking and emptying a cubby, and the views, filters and bottom bar a reader chooses, a reader's face, the order of a photo run, what is asked of Open Library when finding a cover, the code for another device, the search that finds everything, recent searches, lists in order with their notes and progress, the activity told as a story, the order copies are sorted in, the Collection's page numbers, goals for any collection, which cubby a label stands for, what is waiting to be shared, how the camera finds, snips and judges a photo, on drawn scenes, and which copy a scanned barcode is, the people the library lends to, a borrower's story and reminder, wishes that tick themselves off, the wish list in words, the space the repository takes, the Archive and a copy brought back, a past change put back and when it no longer can be, backups and the password's last day, the check-up, the rail's marks, the list a copy's page was opened from, what a swipe and a peek may do, what earns a celebration, how a loan stands against its due date, whose turn it is in Loose ends one at a time, what a finger may do once a kind of touch is switched off, amounts made for more or fewer, the times a step names and the cooking screen, a pasted recipe sorted into its parts, a review's day and its fold, the newest reviews, and what a linked library adds to the search and the wish list. They do not cover how the pages look or behave in a browser. Checks on the family's real catalog are kept with it, in the private repository.

GitHub runs the same tests on every push (`.github/workflows/tests.yml`) and marks the commit with the result. This flags a broken change; it does not stop it being published.

**Formatting.** JavaScript, CSS and HTML are formatted with Prettier. `.prettierignore` protects the third-party code.

```
npx prettier --write .
```

**Publishing.** In the repository's Settings > Pages, publish from the `main` branch, `/ (root)` folder. All paths are relative, so the site works under a project address. A new release needs no version number changed: devices pick it up on their next visit with a connection. If a slow connection leaves a device with the new page and an old script, or the other way round, the app notices the script failing as it starts and loads itself once more, by which time both are new.
