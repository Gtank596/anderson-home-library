'use strict';
// What changed, release by release, in words for whoever uses the library. The app shows
// the ones a device has not seen yet, once, when it opens on a new release (updates.js).
// Add the newest at the top, with the day and time it was made (YYYY-MM-DDTHH:MM): two
// releases on one day are told apart by the time.
const releaseNotes = [
  {
    at: '2027-01-01T21:05',
    notes: [
      'Shopping list, at the top of the Recipes page: Add to shopping list, on a recipe, puts its ingredients on one list for the whole family, at the size you are making (at 2× the amounts are doubled). The same thing from several recipes is added up, so 2 onions and 1 onion are 3 onions. Press a line to tick it off in the shop. Copy as text gives you the list to send yourself.',
      'This week’s meals, on the Recipes page: put a recipe on a day with + Add, or with Plan it on the recipe. Fill the week suggests something for every empty day, favourites and Want to make first, and Add the week to the shopping list does the shopping for all of it in one press.',
      'Dinner and shopping, on the home page, says what is planned for tonight, with Start cooking beside it, and how much is left to buy.',
      'What can I make?, on the Recipes page: tick what is in the house and the recipes are listed by how little they still need, each naming what is missing.',
      'A recipe cooked to the last step of Start cooking is counted: its page says how often it has been made and when last.',
      'Puzzles: Start this puzzle, on a puzzle’s page, notes the day and who is doing it, and Completed today records how many days it took. Puzzle next, on the Puzzles page, shows what is on the table and deals three to do next by size and by who has not done them. Lending a puzzle with pieces missing asks first.',
      'What stands out, above the charts on All time, says what the numbers show in a sentence each, with a button that opens the books, recipes or puzzles behind it. Recipes and puzzles have charts of what was cooked and completed.',
      'The shopping list and the week’s meals are kept in the shared library, so every device needs this version to keep syncing. A device that is behind says so and updates by itself when it is next opened with a connection.',
    ],
  },
  {
    at: '2027-01-01T14:45',
    notes: [
      'Paste a recipe now copes with a recipe copied from a website, whichever website it is. The page’s own lines are left out: its menu, buttons such as Save, Print and Rate, star ratings, a label that came without its value, the words that stand in for a picture, nutrition, comments and other recipes.',
      'A pasted recipe also loses the price beside each ingredient, says a time once where the page said it twice (“5 minutes mins”), and drops a first step that only says to gather the ingredients, because Start cooking begins with them. From a shop’s page, the product listed under each ingredient goes too.',
      'Where a paste has no line for the recipe’s name, the name is worked out from what the page calls it, and the form asks you to check it.',
      'Left out, under the paste box, lists every line that was not put in a box, so nothing goes missing unseen. What the page says about the dish is shown there with Put this in Notes.',
      'Recipes from anywhere else are read better too: a message or a letter (its hello and goodbye are left out, and whoever signed it goes under From), an e-mail or a chat copied whole (only whoever wrote the recipe out is read, and no e-mail address is kept), a comment or a forum post, a chat assistant’s answer, a caption from a social post, a page of a cookbook or a magazine, a filled-in recipe card, and a recipe typed with no headings at all.',
      'However it was written: a method in one paragraph becomes a step for each sentence, a list written on one line (“2 cups flour, 1 tsp salt and 3 eggs”) becomes a line for each thing, and a recipe dictated in one breath is parted into what you need and what you do.',
      'Fixed: Start cooking and the ½×, 2× and 3× buttons were missing from a recipe whose lines were typed with a colon at the end. A line that ends with a colon is a heading only when it has ingredients or steps under it.',
    ],
  },
  {
    at: '2026-12-30T18:43',
    notes: [
      'Start cooking, on a recipe, shows it one step at a time in large type with that step’s photo. The screen stays awake, a swipe goes to the next step, and a step that names a time, such as “simmer for 20 minutes”, has a timer you start with one press.',
      '½×, 2× and 3×, on a recipe, change every amount in the ingredients and how many it serves. The recipe that is saved stays as it was written.',
      'Paste a recipe, at the top of Add item in Recipes: paste the text of a recipe from anywhere and it is sorted into its name, ingredients and steps for you to check before saving. Only what you paste is read.',
      'Reviews show the day they were written, and the newest are on the home page (Family reviews) and in the Reading room. Tick “It gives the story away” on yours and it stays folded until someone asks to read it.',
      'With a linked library: a copy’s page shows what they said about the same title; the search finds what is on their shelves, marked as in another house; and a wish they already own says so, with Ask to borrow, which writes a message for you to copy and send yourself.',
      'A linked library is looked at again by itself once a day, so Look again is only for when you cannot wait.',
      'Recipes is a collection every library has now, beside Puzzles and Movies: choose it from the collection menu and add your first recipe. A library that already made its own keeps that one.',
      'Fixed: a page opened from its cover no longer blinks out and in again once it has opened.',
    ],
  },
  {
    at: '2026-12-30T10:30',
    notes: [
      'Recipes: a new kind of collection, with a page laid out to cook from. Write one line for each ingredient and each step, and press an ingredient to tick it off.',
      'Add or arrange photos, on a recipe, sets your own photos between the steps, each with a caption. A recipe with no photos stays tidy: no empty frames.',
      'Reviews: Write a review on anything you have read, watched, played or made. It is shown with your stars on its page and listed on your reader page.',
      'Other libraries, under Explore: link a library kept in another house and look through its collections, ratings, reviews and wish lists. It always says the things are in another house, and nothing there can be changed from here.',
      'Bookstore mode says when a linked library has the book you are holding.',
    ],
  },
  {
    at: '2026-12-25T16:40',
    notes: [
      'Out on loan is cards now: each loan with its cover, who has it, and a pill that says how it stands, from “3 days late” to “Due tomorrow”.',
      'Two more weeks, on a loan’s card, moves its due date in one press; Pick a date is there for any other day.',
      'Remind, beside each person who has something out, opens their reminder already written for you to copy. The app still sends nothing itself.',
      'Loose ends has a ring that empties as you put things right, a chip for each kind, and One at a time: a single card with its answers as large buttons, and Skip.',
      'Touch & motion, on Profile: what swiping, pressing and holding and pulling down do, with a switch for each and one for celebrations. A row now shows its swipe once, the first time you open its page.',
    ],
  },
  {
    at: '2026-12-25T11:30',
    notes: [
      'A copy’s page opens out of the cover you pressed and closes back into it. Pull it down to close; swipe sideways or use the arrows at its top for the next one in the list.',
      'The collection is one long list now: it keeps going as you scroll, a rail down the side jumps by letter or shelf, and it is where you left it when you come back.',
      'Swipe a row to act on it: Returned on Out on loan, Found it on the Wish list, Finished on the home page, and the first button on Loose ends. The buttons are still there.',
      'Press and hold a cover (or right-click it) for a peek, with Favourite, Bookmark, Add to a list, Lend and more.',
      'A small celebration when you finish a book, a series or a shelf check, and goal rings that fill. The header stays at the top, and pulling a page down syncs.',
    ],
  },
  {
    at: '2026-12-23T14:20',
    notes: [
      'The Archive, at the top of Corrections & archives: every copy that was archived, when it left and why, and Bring back in one press.',
      'Put it back, under a line in Latest activity or in a copy’s history: undo that one move, edit, loan or archiving. It shows what will change first, and says so when the copy has changed again since.',
      'Each device says when it last made a backup and what has changed since, and a parent’s home page says when it is time for another.',
      'Tell a device the day its password runs out, on Backups & sharing, and it reminds you two weeks before, with the steps to replace it.',
      'Check-up, under Settings: synced, backed up, password, space, version and loose ends in one list, each with the button that puts it right.',
    ],
  },
  {
    at: '2026-12-23T10:05',
    notes: [
      'Lend in two presses: Lend this copy, the person, then In two weeks, In a month or No date. The same after a scan in Bookstore mode, which also offers Back from whoever has it.',
      'A page for each borrower, under People on Out on loan: what they have, what they brought back, and a reminder written for you to copy and send.',
      'Wish for a game, a film or a puzzle as well as a book. A wish ticks itself off when the thing is added to the library.',
      'Hand the list over, on the Wish list: everyone’s wishes or one person’s, to copy, print or save as a picture.',
      'Space, at the top of Backups & sharing: how big the family’s repository is, what is in it, and the largest photos.',
    ],
  },
  {
    at: '2026-12-22T17:03',
    notes: [
      'New themes on Profile, under Look: Paper, Sepia, Forest and Midnight, and one that is light by day and dark by night.',
      'Choose the headline type (serif, sans or typewriter) and comfortable or compact spacing.',
      'Your face can be any emoji you type, or a photo.',
      'A heart on any book, game or film. Your favourites are a wall of covers at the top of your home page, with a line of your own under the greeting.',
      'Pin a series, a collection, a bookcase or a shelf to your home page.',
    ],
  },
  {
    at: '2026-12-22T16:50',
    notes: [
      'The last syncs, on Backups & sharing: what each read and wrote, and any trouble, with a button to copy the report.',
      'After the library is written in a new layout, the device reads it back and checks it is what it sent.',
      'A kid’s device has a home page and a bottom bar of its own, without loans, loose ends and the like.',
      'A parent’s home page shows each kid at a glance: what they are reading, their goal, and any note waiting.',
    ],
  },
  {
    at: '2026-12-22T16:33',
    notes: [
      'Entering the parent code unlocks a device for ten minutes, then it is a kid’s device again by itself. “Until I lock it again” is still there.',
      'A lock on the face in the header shows a kid’s device; press it to enter the code.',
      'Hand it to a kid, on Profile under This device: a name, a face, one press.',
      'A kid who is refused can leave a note for a parent. It shows on the parents’ home page with Done and Not now.',
      'When a device needs a new version to sync, it now takes it by itself instead of showing a problem.',
    ],
  },
  {
    at: '2026-12-22T15:58',
    notes: [
      'A parent code: six digits that make a device a parent’s. Set it on Profile, under This device.',
      'Until the code is entered on it, a device is a kid’s: it reads everything and keeps its own reader’s reading, ratings, bookmarks and wishes, and cannot change the library.',
      'What takes a parent says so, and offers to enter the code.',
      'Pressing Played on a game no longer also sets the game’s own status to Finished.',
      'Every device needs this version to sync.',
    ],
  },
  {
    at: '2026-12-22T15:32',
    notes: [
      'The history of changes now has files of its own, one for each month, so the shared library no longer fills up as changes are made.',
      'Checking for changes from other devices uses far less data: the library is downloaded again only when another device has changed it.',
      'Every device needs this version to sync. One that has not taken it yet says Sync problem until it has.',
    ],
  },
  {
    at: '2026-12-22T14:55',
    notes: [
      'Quick pass, in the Reading room: one book at a time, one press each, to say what you have read. Books read this year count towards your goal.',
      'Quick pass for a collection with a status: sort your games into playing, finished and the rest, and star your favourites.',
      'Loose ends can place a whole series at once: press its cubby on the bookcase, and split a long run across two.',
      'The Year in review tells how the library itself was built: what was shelved, checked and added, and on which day most.',
      'All time has charts for every collection, not only books.',
    ],
  },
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
