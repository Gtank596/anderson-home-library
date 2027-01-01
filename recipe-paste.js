'use strict';
// A recipe pasted as plain text, sorted into the boxes of its form (collections.js draws the
// form, recipes.js the recipe's page, and cooking.js cooks from it).
//
// A recipe is pasted from anywhere: a website, a message, a letter, a note, an assistant's
// answer, a caption, a page of a book. One copied from a website brings the page along: its
// buttons, the labels of its card with their values on the lines after them, the words that
// stand in for its pictures, a price beside each ingredient, a first step that only says to
// get the ingredients out. So a line is not kept for the box it happens to fall in. It is
// judged by the kind of line it is and by the lines around it, wherever it came from:
//
//   - where a heading says what the lines under it are ("Ingredients", "Method", "Notes"),
//     it is followed. Where none does, the lines are told apart by what they say and where
//     they stand: the name first, then the list (a line with an amount, and a few open words
//     among such lines), then the steps (a line that begins as an instruction does, or runs
//     as long as one), then the notes. The whole of it is weighed at once, so that one odd
//     line does not send the lines after it astray;
//   - a short line that only offers to do something with the page (save it, print it, rate
//     it, share it, put it on a list, shop for it) is the page's;
//   - a label alone on its line ("Prep") has its value on the next ("5 minutes"), a label
//     that came without one says nothing, and several on one line ("Prep 15 min | Serves 4")
//     are read each for itself;
//   - in a list where the ingredients are marked, or in a recipe written in small letters, a
//     line that is not marked, or is written as a title, stands over the ingredients after
//     it as a heading, or else it is the page's. What is as often bought as made ("Rice",
//     "Soy sauce") is an ingredient unless it plainly stands over a part of the list;
//   - an ingredient carries no price, an amount that stood in a column of its own goes back
//     with its ingredient, and what a shop sells under each ingredient is the shop's;
//   - among steps that are sentences, loose words are a heading, a picture's caption or the
//     page going on after the recipe, unless they came with a number or say what only a step
//     says: how long, how hot, what next. A method written as one paragraph is a step for
//     each sentence; where the lines are the steps already, they stay as they are;
//   - what is said to the reader and not of the dish (a letter's hello and goodbye, what an
//     assistant says around a recipe it has written out) is no part of the recipe, though
//     whoever signed it is who it is from;
//   - above the ingredients, a page's whole sentences are what it says of the dish, and its
//     scraps are furniture;
//   - a name is a short line. Where the paste begins with a sentence instead, the name is
//     worked out from what the sentence calls the recipe, and said to be a guess;
//   - a whole page pasted has a story above its recipe: the recipe is where the list with
//     the amounts is, and it ends where the readers, or the other recipes, begin;
//   - lines broken by the page of a book are joined again, and what a book prints at the
//     head and foot of its page, whoever gave the recipe to it, and the recipe that begins
//     under this one are told from the recipe;
//   - a list written on one line ("2 cups flour, 1 tsp salt and 3 eggs"), and a recipe told
//     in one breath as it is spoken into a telephone, are parted first into their things
//     and their sentences;
//   - of a conversation, only what the one who wrote the recipe out said is read, and what
//     was asked for may name it; of a letter or an e-mail, what stands between its headers
//     and its goodbye, and no address is kept; of a page of posts, the post with the list,
//     which is its writer's;
//   - a card's blanks nobody filled in say nothing, and a label says which line is the
//     name ("Recipe: Cheese Scones").
//
// Nothing goes unseen: every line left out is handed back in `left`, and the form lists
// them. A paste with no sign of a website in it keeps every line of the recipe itself. A
// paste far longer than a recipe is read only as far as pasteMost allows, and the form says
// that it was. Only what is pasted is read: nothing is fetched from anywhere.

// ---- A line, and what kind of line it is ----------------------------------------------------
// What a line of a list is marked with: a bullet, a tick box, or a bullet and then a box
// ("- [ ] 2 eggs", as a notes app writes a checklist).
const pasteMark =
    /^(?:(?:[-*•·▢☐□◦‣▪▫◻◽●○■–—✓✔☑◯⬜⬛☒✅❏❑❒⚪⚫◉◎▸▹►▻▶➤➢➔➜→⇒◆◇‧∙⁃❖⭕]+\s*)?\[\s?[xX✓✔]?\]|-{1,2}>|=>|[-*•·▢☐□◦‣▪▫◻◽●○■–—✓✔☑◯⬜⬛☒✅❏❑❒⚪⚫◉◎▸▹►▻▶➤➢➔➜→⇒◆◇‧∙⁃❖⭕]+)\s*/,
  // The box a recipe card draws beside each ingredient. Nobody types one.
  pasteTick = /^▢/,
  // The number of a step: "1.", "2)", "(3)", "Step 4:", and a number run into the first word
  // of its step, as a page's own numbering is copied ("Step 4In a large pan", "2.Add").
  pasteNumber =
    /^(?:[Ss][Tt][Ee][Pp]\s*\d{1,2}(?:\s*[.:)-]\s*(?=\S)|\s+|(?=\p{Lu}\p{Ll}))|\d{1,2}\s*[.)]\s+|\(\d{1,2}\)\s+|\d{1,2}[.)](?=\p{Lu}\p{Ll}))/u,
  // An amount at the start of a line, but not the number of a step ("1.", "12)" or "2.Add").
  pasteAmount = new RegExp('^(?:' + amountSource + ')(?![.)](?:\\s|\\p{Lu}\\p{Ll})|\\d)', 'u'),
  pasteStop = /[.!?…]["'”’)]*$/,
  // A length of time said twice over, as a card's words for a screen reader come out when
  // they are copied: "5 minutes mins".
  pasteTwice =
    /\d\s*(?:seconds?|minutes?|hours?|days?)\s+(?:secs?|mins?|hrs?|[smhd]|seconds?|minutes?|hours?|days?)\b/i,
  // How hot, and how long: what a step begins with and an ingredient does not ("400F 1 hour").
  pasteHeat =
    /^(?:\d{2,3}\s*(?:°\s*[CF]?|degrees?\b|deg\b)|[1-9]\d{2}\s?(?:[CF]|fan)\b|(?:oven|fan)\s+(?:at\s+|to\s+)?[1-9]\d{2}\b|gas (?:mark )?\d)/i,
  pasteTimeLed =
    /^\d+(?:[.,]\d+)?(?:\s*(?:[-–]|to)\s*\d+)?\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/i;
/** Whether a line begins with an amount of something, and not with how hot or how long. */
const pasteGoesIn = (text) =>
  pasteAmount.test(text) && !pasteHeat.test(text) && !pasteTimeLed.test(text);
// The little pictures a heading or a line is dressed with: "🧂 Ingredients", "Tips ✨",
// "METHOD ⬇". (Not the marks of a list, the stars of a rating or a number in a ring.)
const pasteDressing =
    '[\\u{1F000}-\\u{1FAFF}\\u{FE0F}\\u{20E3}\\u2190-\\u21FF\\u231A\\u231B\\u23E9-\\u23F3\\u2600-\\u2604\\u2607-\\u260F\\u2614-\\u26FF\\u2700-\\u2712\\u2715-\\u2728\\u2731-\\u2775\\u2794-\\u27BF\\u2B00-\\u2B4F\\u2B51-\\u2BFF]',
  pasteDressed = new RegExp(
    '^(?:' + pasteDressing + '\\s*)+|(?:\\s*' + pasteDressing + ')+$',
    'gu',
  ),
  pasteInside = new RegExp('(?:\\s*' + pasteDressing + ')+\\s*', 'u');
// A measure, as it stands after an amount.
const pasteMeasure =
    '(?:cups?|tablespoons?|tbsps?\\.?|tbs\\.?|teaspoons?|tsps?\\.?|ounces?|oz\\.?|pounds?|lbs?\\.?|grams?|g|kg|ml|l|lit(?:er|re)s?|pints?|quarts?|gallons?|cloves?|cans?|tins?|jars?|sticks?|slices?|pieces?|pinch(?:es)?|dash(?:es)?|bunch(?:es)?|sprigs?|heads?|stalks?|handfuls?|packages?|pkgs?\\.?|packets?|packs?|bags?|boxes|box|bottles?|cartons?|tubs?|sheets?|blocks?|punnets?|knobs?|scoops?|drops?|splash(?:es)?|envelopes?|containers?|large|medium|small)',
  // An amount with nothing after it, or nothing but its measure: the rest is on the next line.
  pasteOnlyAmount = new RegExp(
    '^(?:' +
      amountSource +
      ')(?:\\s*(?:[-–]|to)\\s*(?:' +
      amountSource +
      '))?(?:\\s*' +
      pasteMeasure +
      ')?$',
    'i',
  );
const pasteCount = (text) => String(text).split(' ').filter(Boolean).length;
/** A line as it is compared: small letters, no accents or quotes, nothing closing it. */
const pasteLowered = new Map(),
  pasteLow = (text) => {
    // The same lines are compared over and over: each is worked out once.
    let low = pasteLowered.get(text);
    if (low === undefined) {
      if (pasteLowered.size > 6000) pasteLowered.clear();
      low = norm(text)
        .replace(/[’'`"“”]/g, '')
        .replace(/[\s.!?:：]+$/, '')
        .replace(/\s+/g, ' ')
        .trim();
      pasteLowered.set(text, low);
    }
    return low;
  };
// The label a card puts before the name of its recipe: "Recipe name:", "Dish:", "Title:".
const pasteNameLabel =
    /^(?:recipe(?: name| title)?|name(?: of (?:the )?(?:recipe|dish))?|title|dish(?: name)?)\s*[:：]\s*(?=\S)/i,
  // How many it is for, said shortly: "(for 6)", "for four people".
  pasteForMany =
    /^(?:enough )?for (\d{1,3}(?:\s*[-–]\s*\d{1,3})?|two|three|four|five|six|seven|eight|nine|ten|twelve)( (?:people|persons|servings|portions))?$/i;
/** Whether a line is written all in capitals. */
const pasteLoud = (text) => /\p{Lu}[^\p{L}]*\p{Lu}/u.test(text) && !/\p{Ll}/u.test(text);
/**
 * Whether a line runs on as writing does, and so is not a name: more than one sentence, or
 * one long one.
 */
const pasteRuns = (text) =>
  /[.!?]["'”’)]*\s+["'“‘(]?\p{Lu}/u.test(text) ||
  text.length > 110 ||
  pasteCount(text) > 14 ||
  (/[.?…]["'”’)]*$/.test(text) && pasteCount(text) >= 6) ||
  (/!["'”’)]*$/.test(text) && pasteCount(text) >= 9);
// Words said by someone to someone: "thought you'd want this", "I made it last week".
const pasteSpoken =
  /(?:^|[^\p{L}'’])(?:you|you['’]?(?:d|ll|re|ve)|i|i['’](?:m|ve|ll|d)|we|we['’](?:ve|re|ll|d))(?![\p{L}'’])/iu;
const pasteSmall = new Set('a an and as at but by for from in of on or the to with'.split(' '));
/** Words with the capitals of a name: "HOMEMADE CHILI" and "homemade chili" are Homemade Chili. */
function pasteNamed(text) {
  return String(text)
    .split(' ')
    .filter(Boolean)
    .map((word, at) => {
      // Letters that are not said as a word stay as they are: BBQ, BLT.
      if (word === word.toUpperCase() && !/[aeiouy\d]/i.test(word) && word.length < 5) return word;
      const low = word.toLowerCase();
      return at && pasteSmall.has(low)
        ? low
        : low.replace(/(^|[-/(“"‘])(\p{L})/gu, (all, lead, c) => lead + c.toUpperCase());
    })
    .join(' ');
}
/** Whether a few words are written as a title is: "Honey Glaze", "Make the Sauce". */
function pasteTitled(text) {
  const words = String(text).split(' ').filter(Boolean),
    big = (word) => /^["“(]?\p{Lu}/u.test(word);
  return (
    words.length >= 2 &&
    words.length <= 6 &&
    words.filter(big).length >= 2 &&
    !/[,.;!?\d]/.test(text) &&
    words.every(
      (word, at) =>
        big(word) || (at > 0 && pasteSmall.has(word.toLowerCase())) || /^[&+]$/.test(word),
    )
  );
}
/** A heading as headings are written here: "CHILI SEASONING" is "Chili seasoning:". */
function pasteHeading(text) {
  const words = String(text)
    .replace(/\s*[:：]$/, '')
    .trim();
  return (
    (pasteLoud(words) ? words.toLowerCase().replace(/\p{L}/u, (c) => c.toUpperCase()) : words) + ':'
  );
}
/** A text in its sentences, each as it was written. */
function pasteSentences(text) {
  const pieces = String(text).split(/([.!?…]+["'”’)]*\s+)(?=["'“‘(]?\p{Lu})/u),
    said = [];
  for (let at = 0; at < pieces.length; at += 2)
    said.push((pieces[at] + (pieces[at + 1] || '')).trim());
  return said.filter(Boolean);
}
// What a step says and a picture's caption does not: how long, how hot, and what comes next.
const pasteStepCue =
  /\b(?:until|till|then)\b|→|\d\s*(?:-\s*\d+\s*)?(?:seconds?|secs?|minutes?|mins?|hours?|hrs?)\b|\d\s*°|°\s*[CF]\b|\bdegrees\b|\b[1-9]\d{2}\s?[CF]\b|\bgas (?:mark )?\d/i;
// How a step begins. Asked only where nothing else tells a step from other loose words.
const pasteVerbs = new Set(
  'add adjust allow arrange assemble bake baste beat blanch blend boil braise break bring broil brush carefully carve check chill chop coat combine continue cook cool cover crack crush cut decorate deglaze dice discard dissolve divide dollop drain drizzle drop enjoy fill finish flip fold form freeze fry gently give grate grill grind heat increase keep knead ladle layer leave let lift lightly line lower make marinate measure melt microwave mix move once open pat place plate poach pour preheat prepare press puree put reduce refrigerate remove repeat return rinse roll saute scatter scoop scrape sear separate serve set shake shape shred sift simmer slice smash soak spoon spread sprinkle steam stir store strain stuff swirl take taste tear thicken thread tip toss transfer trim turn use wait wash whip whisk wipe prep pulse process blitz parboil caramelize caramelise sweat render temper pound flatten truss dredge portion pipe thaw defrost reheat unmold unmould invert loosen run insert test rotate massage shock plunge bloom hydrate activate stretch punch deflate sieve julienne halve clean scrub reserve hold uncover unwrap seal close mist skewer eat position weigh pick snip shave tuck crimp dock prick poke pierce score slash start begin build stack soften stab push pull pile flake lay unroll dimple deseed steep infuse muddle nestle wilt smear braid plait prove tilt whizz whiz zap bash chuck throw shove dump debone devein shuck tenderise tenderize ignite blacken fluff stirfry panfry deepfry shallowfry airfry cream mop spoon when while meanwhile then after before in on over as during just using with if next finally lastly first second third now working starting slowly quickly gradually immediately to for at'.split(
    ' ',
  ),
);
// Words that begin a step and also say what goes in: "Butter the tin" and "butter", "Brown
// the beef" and "brown sugar", "Dry the chicken" and "dry white wine".
const pasteAlsoVerbs = new Set(
  'top season garnish dust butter oil salt grease zest juice dress flour sugar water cream pepper spice stock ice glaze frost brown roast toast crumble mince mash dip rub wrap squeeze peel dry warm skim pinch twist barbecue smoke cure stew bread batter dash splash rest stand sandwich cube quarter spray pop stick sit tap split tie core pit hull char crisp double light skin stone seed oven'.split(
    ' ',
  ),
);
// Words that open a step only where a clause follows them: "To serve, scatter with herbs" is
// a step, and "to serve" stands over what is served with it.
const pasteOpeners = new Set(
  'to for at in on over as with if when while after before during using just'.split(' '),
);
// What follows such a word where it begins a step: "Brown the beef", "Top with cheese".
const pasteActsOn =
  /^(?:the|a|an|your|each|all|both|it|them|everything|with|in|on|over|into|onto|until|till|well|together|off|up|down|out|\d.*)$/;
/**
 * Whether a line begins as a step does. Among the steps, `also` counts every word that can
 * begin one. Elsewhere a word that is an ingredient too begins a step only where what
 * follows says so, and "a pinch of", "a slice of" is no step at all.
 */
function pasteVerbLed(text, also) {
  const words = String(text).split(' ').filter(Boolean),
    plain = (word) => norm(word ?? '').replace(/[^a-z\d]/g, ''),
    first = plain(words[0]).replace(/\d/g, '');
  if (!pasteVerbs.has(first) && !pasteAlsoVerbs.has(first)) return false;
  // "To serve" and "For the sauce" stand over a part of the recipe.
  if (pasteOver.test(pasteLow(text))) return false;
  if (pasteOpeners.has(first) && words.length < 5 && !pasteStop.test(text)) return false;
  if (also) return true;
  if (plain(words[1]) === 'of') return false;
  return (
    pasteVerbs.has(first) ||
    pasteActsOn.test(plain(words[1])) ||
    (/^(?:and|then)$/.test(plain(words[1])) && pasteVerbs.has(plain(words[2]))) ||
    (pasteStepCue.test(text) && !words.slice(1, 4).some((word) => plain(word) === 'of'))
  );
}

// ---- The parts of a recipe ------------------------------------------------------------------
// Whose notes they are, or what sort: "Recipe Notes", "Test Kitchen Tips", "A Few Notes".
const pasteNoteLed =
  '(?:(?:recipe|cooks|chefs|bakers|test kitchen|kitchen|authors|my|our|pro|expert|top|helpful|quick|important|additional|extra|more|a few|some|cooking|baking|ingredient) )';
// Notes with a name of their own: how it keeps, what can be changed. "Storage & Reheating",
// "How to Store Leftovers", "Substitutions and Variations", "Make-Ahead Instructions".
const pasteKept = (() => {
  const one =
    '(?:(?:(?:recipe|ingredient|easy|possible) )?(?:variations?|substitutions?|swaps?|storage|storing|make(?: it)?[- ]ahead|freezing|freezer|reheating|leftovers?|serving suggestions?)|(?:how to|to) (?:store|freeze|reheat|make(?: it)? ahead)|(?:how|what) to serve(?: (?:it|with)\\b.{0,30})?)(?: (?:it|leftovers|instructions|directions|tips|notes|ideas|options|suggestions|info|information))?';
  return new RegExp('^' + one + '(?: ?(?:and|&|,|/|or) ?' + one + '){0,2}$');
})();
// Where a page's readers speak, however it names them: "Comments", "Reader Reviews (12)".
const pasteReaders =
  '(?:(?:reader|readers|user|users|customer|community|recent|top|all|latest|\\d+) )?(?:comments?|reviews?|ratings?|questions?|discussions?|replies|responses|answers|contributions)(?:[ ,&(].{0,40})?|what (?:readers|people|others|cooks) are saying';
// What a dish is made with and not of, by its other names: "Equipment" is one of pasteHolds'.
// What sends the reader on to another page: "TURN THE PAGE FOR BLOOD ORANGE", "AND ALMOND
// CAKE >".
const pasteOnward =
  /^(?:(?:please )?turn (?:the page|over|to page)|see overleaf|overleaf|(?:recipe )?(?:continues|continued) (?:overleaf|on)|next page|previous page)\b.{0,80}$|^.{2,70}\s(?:>{1,2}|[»›→▶►])$/i;
const pasteGear =
  /^(?:kit|kit list|kitchen kit|utensils|cookware|equipment needed|tools needed|special tools|(?:you(?:ll| will) )?also need)$/;
// Where a page goes on to what else it has: "More soups and light meals", "Similar threads",
// "Downloads".
const pasteElse =
  /^(?:(?:more|similar|related|other|popular|latest|recommended|suggested|trending|featured) (?:[\p{L}&,'’-]+ ){0,5}(?:recipes|soups|salads|meals|dishes|dinners|lunches|breakfasts|desserts|bakes|cakes|drinks|posts|articles|threads|stories|videos|lessons|topics|content|reading|collections|categories)|downloads?|attachments|resources|handouts|references|footnotes|citations|bibliography|further reading|see also|external links)$/u;
/**
 * What a heading stands over: 'ingredients', 'method', 'notes', 'named' (notes with a name
 * of their own, such as Storage), 'about' (what a page says of the dish), 'skip' (a part of
 * the page that is not the recipe), or '' when the line is no heading.
 */
function pastePart(line) {
  // What runs on for lines is no heading (and is not read through to find that out).
  if (line.length > 300) return '';
  const name = pasteLow(line)
    .replace(/\s*\([^)]*\)$/, '')
    .replace(/(?:\s*(?:\d+(?:\/\d+)?|[½¼¾⅓⅔])\s*x)+$/, '')
    // "Ingredients for 4 servings".
    .replace(/ for (?:about |approx\.? |around )?\d+(?:\s*[-–]\s*\d+)?(?: [\p{L}-]+){0,2}$/u, '')
    .replace(/^the /, '')
    .trim();
  if (!name || name.length > 60) return '';
  if (
    /^(?:(?:recipe )?ingredients?(?: list| needed| required| youll need| you will need)?|(?:what |all )?you(?:ll| will)? need|(?:shopping|grocery) list|what goes in(?: it)?|whats in it|raw materials|components|composition|materials|ingredientes|ingredienti|zutaten|ingredienten|ingredienser)$/.test(
      name,
    )
  )
    return 'ingredients';
  if (
    /^(?:method|directions?|instructions?|steps?|preparation|procedure|process|(?:heres |here is )?how (?:to|i|we|you) (?:make|prepare|cook|bake|do)(?: (?:it|this|them|these))?|how to|how its made|making it|to make|what to do|what you do|steps to make(?: it)?|lets (?:cook|bake|make it|get cooking)|putting it(?: all)? together|zubereitung|anleitung|preparacion|preparazione|procedimento|procedimiento|elaboracion|bereiding|bereidingswijze|modo de prepar(?:o|acion)|instrucciones|istruzioni|(?:cooking|baking|recipe|step by step|step-by-step|preparation) (?:instructions?|directions?|method|steps?|process))$/.test(
      name,
    )
  )
    return 'method';
  // A heading says no more than a few words, and does not end as a sentence does.
  const few = pasteCount(name) <= 7 && !pasteStop.test(String(line).trim());
  if (
    new RegExp(
      '^' +
        pasteNoteLed +
        '{0,2}(?:notes?|tips?|hints?)' +
        (few ? '(?: (?:and|&|for|from|on) [^.!?,;]{1,40})?' : '') +
        '$',
    ).test(name)
  )
    return 'notes';
  // Several such words are one heading: "Notes, tips, and variations", "Tips & tricks".
  if (
    few &&
    /\b(?:notes?|tips?|hints?|tricks?)\b/.test(name) &&
    /^(?:notes?|tips?|tricks?|hints?|variations?|substitutions?|swaps?|suggestions?|ideas)(?:(?:\s*,\s*(?:and\s+)?|\s+(?:and|&)\s+)(?:notes?|tips?|tricks?|hints?|variations?|substitutions?|swaps?|suggestions?|ideas))+$/.test(
      name,
    )
  )
    return 'notes';
  // Whoever's they are: "Noor's tip", "INSTRUCTOR'S NOTES", "Our editors' notes".
  if (
    few &&
    /^(?:(?:the|our|my)\s)?(?:\p{L}[\p{L}.-]*\s){0,2}\p{L}[\p{L}.-]*(?:['’]s|s['’])\s(?:(?:top|best|quick|little|handy|extra|own|favou?rite)\s)?(?:notes?|tips?|hints?)(?:\s(?:and|&|for|from|on)\s[^.!?,;]{1,40})?\s*[:：]?$/iu.test(
      String(line).trim(),
    )
  )
    return 'notes';
  if (few && pasteKept.test(name)) return 'named';
  if (
    /^(?:description|summary|about(?: this recipe| the recipe| this dish)?|overview|introduction)$/.test(
      name,
    )
  )
    return 'about';
  if (
    new RegExp(
      '^(?:(?:approximate |estimated |typical )?(?:nutrition(?:al)?(?: (?:facts|information|info|values?|estimates?|data|content|analysis|breakdown|profile|label))?|nutrients|macros|macronutrients)(?: (?:per|for|in|each) [^.!?,;:]{1,24})?|(?:featured|related|suggested|sponsored|matching|similar|popular|our) (?:products?|items)|products? (?:used|featured|in this recipe)|equipment|special equipment|tools|kitchen tools|video|recipe video|watch|' +
        pasteReaders +
        '|goes (?:well |great |nicely )?with|pairs? (?:well |nicely )?with|what to serve (?:it |this )?with|serve (?:it |this )?with|more like this|try (?:these|this) next|related(?: recipes| posts| articles)?|you (?:may|might|will) also (?:like|enjoy|love)|youll also (?:like|enjoy|love)|more recipes(?: .*)?|more .{2,30} recipes|similar recipes|other recipes(?: .*)?|popular recipes|latest recipes|leave a (?:reply|comment|review)|reader interactions|tags?|keywords?|categories|share(?: this recipe)?|faqs?|frequently asked questions|about the author|shop (?:this|the) (?:recipe|post)|recipe card|recipe rating|photos?|(?:.* )?step[ -]by[ -]step photos|recently viewed|trending|recommended(?: products| equipment| tools)?|explore more|more from .*|(?:my |your )?private notes?)$',
    ).test(name)
  )
    return 'skip';
  if (pasteGear.test(name) || pasteElse.test(name)) return 'skip';
  return '';
}
// Parts of a page where its readers speak, or where it goes on to other recipes. A recipe
// does not come back after one: "Cooking Notes" under "Private Notes" is the readers' own.
const pasteEnds = new RegExp(
  '^(?:' +
    pasteReaders +
    '|related(?: recipes| posts| articles)?|you (?:may|might|will) also (?:like|enjoy|love)|youll also (?:like|enjoy|love)|more recipes(?: .*)?|more .{2,30} recipes|similar recipes|other recipes(?: .*)?|popular recipes|latest recipes|leave a (?:reply|comment|review)|reader interactions|about the author|recently viewed|trending|explore more|more from .*|(?:my |your )?private notes?)$',
);
// Headings only a page has: what it sells, and where it goes on to.
const pastePageOnly =
  /^(?:(?:featured|related|suggested|sponsored|matching|similar|popular|our) (?:products?|items)|products? (?:used|featured|in this recipe)|shop (?:this|the) (?:recipe|post)|you (?:may|might|will) also (?:like|enjoy|love)|youll also (?:like|enjoy|love)|related (?:recipes|posts|articles)|more recipes(?: .*)?|similar recipes|popular recipes|latest recipes|leave a (?:reply|comment|review)|reader interactions|about the author|recently viewed|trending|explore more|recipe rating|recommended (?:products|equipment|tools))$/;
// Parts of a page that have lines of their own under them, even above the ingredients.
const pasteHolds =
  /^(?:(?:approximate |estimated |typical )?nutri|macros|macronutrients|equipment|special equipment|tools|kitchen tools|faqs?|frequently asked|recommended|(?:featured|related|suggested|sponsored|matching|similar|popular|our) (?:products?|items)|products? (?:used|featured|in this recipe))/;

// ---- The page's own lines -------------------------------------------------------------------
// What a page offers to do with itself. Each is a whole line, in small letters: the kind of
// thing a button says, not one website's wording.
// Who took the picture: "Photo: Sam Rivers", "Photograph by the author", "Food styling: …".
const pasteShot =
    /^(?:photo(?:graph)?s?|photography|photographer|images?|pictures?|illustrations?|credit|photo credit|styling|food styling|prop styling|recipe development|video)\s*(?:by\b|:|credit\b).*$/,
  // A picture's caption, which ends on who took it: "The glaze should be dark. Photograph
  // by the author".
  pasteCaptioned =
    /[.!?…)]\s+\(?(?:photo(?:graph)?s?|photography|images?|pictures?|illustrations?)(?: credits?)?(?:\s+(?:by|courtesy of)\b|\s*[:：])\s*[^.!?]{2,60}\)?[.!]?$/i;
// Who a letter went to, as a mailbox shows it: "to me", "to Bea, me".
const pasteToMe =
  /^to (?:me|you)(?:,? [\p{L}.'’ ,&-]{1,40})?$|^to [\p{L}.'’ ,&-]{1,40},? (?:me|you)$/iu;
const pasteOffers = [
  // What a letter sent to many has at its foot.
  /\bunsubscribe\b/,
  /^our mailing address is$|^why did i get this$|^want to change how you receive these e-?mails$|\b(?:receive|receiving|get|getting) (?:these|this|our) (?:e-?mails?|newsletters?)\b/,
  // What a letter sent to many says of itself.
  /^(?:view|read|open|see) (?:this |the |it )?(?:e-?mail |message |newsletter |issue )?(?:in|on) (?:your |a |the )?(?:web )?browser$|^(?:view|read) (?:it |this )?online$|^(?:view )?web version$/,
  /^(?:manage|update|change|edit) (?:your |my )?(?:e-?mail |subscription |newsletter )?(?:preferences|settings|subscription)$|^forward (?:this |it )?(?:e-?mail |newsletter )?to a friend$|^add us to your (?:address book|contacts)$|^no longer want (?:to receive )?these e-?mails$/,
  // Keep it, print it, pass it on, say what you thought of it.
  /^(?:saved?|print|pin|shared?|rate|review|email|e-mail|text|tweet|bookmark|favou?rite|download|copy|send|report)(?: (?:it|this|the|a|to|on|via|by|with|my|your|as|for|us|me|now|recipes?|pin|link|page|post|card|ingredients|list|friends?|family|email|e-mail|text|sms|pdf|facebook|pinterest|twitter|x|instagram|whatsapp|messenger|yummly|flipboard|reddit|recipe box|collections?|favou?rites|cookbook|later|board|profile)){0,6}$/,
  // Read more of the page, or look at more of it.
  /^(?:read|see|view|watch|show|hide|browse|explore|check out|open|load|play)(?: (?:the|all|our|my|more|full|this|these|latest|recipe|\d+))* (?:reviews?|ratings?|comments?|videos?|photos?|pictures?|images?|recipes?|posts?|nutrition(?: (?:info|information|facts))?|info|information|facts|more|less|all|details|story|article|gallery|collection)$/,
  // Go somewhere else on it.
  /^(?:jump|skip|go|scroll|back|return|continue)(?: (?:straight|right|down|up|back))? to (?:the )?(?:recipe|video|comments?|content|main content|top|nutrition|reviews?|ingredients|instructions|directions|method|notes|tips|faqs?|post|page|home|homepage)(?: card| section| facts| info| information)?$/,
  /^(?:continue to |go to |slide |photo |image |page )?\d{1,2} (?:of|\/) \d{1,2}(?: below| above)?$/,
  // What it says between its parts, and beside its list.
  /^(?:recipe|article|story|post|content|text|page) continues?(?: (?:below|after|under|on)\b.{0,40})?$/,
  /^scroll(?: down)? (?:to|for) (?:continue|keep reading|read more|more|the recipe)\b.{0,30}$/,
  /^(?:tick|check|cross|mark|strike)(?: (?:them|it|these|each|each one|things|ingredients|items|steps))?(?: off)?(?: (?:the |your )?(?:ingredients|items|steps))? as you (?:go|cook|shop|bake|make)(?: along)?$/,
  // How long it takes to read.
  /^\d{1,2}[- ]?min(?:ute)?s?\.?[- ](?:read|reading time)$/,
  /^(?:estimated )?read(?:ing)? time\s*:?\s*\d{1,2}\s*min(?:ute)?s?$/,
  // Say something to it.
  /^(?:leave|write|post|add|submit|upload|share)(?: (?:a|an|your|my|the|private))* (?:reviews?|comments?|ratings?|repl(?:y|ies)|notes?|photos?|pictures?|questions?|feedback)$/,
  // Put the recipe on a list, in a basket, in a plan.
  /^(?:add|save)(?: (?:all|recipe|ingredients|selected|items|\d+))* to (?:(?:my|your|our) )?(?:(?!(?:the|a|an) )[\w&.-]+ ){0,3}(?:carts?|baskets?|bags?|troll(?:ey|ies)|orders?|lists?|collections?|favou?rites|cookbooks?|recipe box|meal plans?|planner|menus?|calendar|wishlist|wish list|saved recipes|recipes)$/,
  // Shop for it.
  /^(?:shop|buy|order|get|purchase)(?: (?:the|all|these|this|your|my|recipe))* (?:ingredients|recipe|groceries|items|products)(?: (?:now|here|online|today|delivered|(?:on|at|from|with|via|through) [\w&. -]{2,30}))?$/,
  /^powered by\b.{0,30}$/,
  // Tick the whole list, make it for more, or measure it another way.
  /^(?:select|deselect|check|uncheck|clear|tick|untick) all(?: ingredients| items)?$/,
  /^(?:(?:\d+(?:\/\d+)?|[½¼¾⅓⅔])\s*x\s*)+$/,
  /^(?:scale|units?|convert(?: units)?|unit conversion|adjust servings?|multiply|batch size)(?: (?:(?:\d+(?:\/\d+)?|[½¼¾⅓⅔])\s*x\s*)+)?$/,
  /^(?:us customary|metric|imperial|cups|grams|ounces|volume|weight)(?:\s*(?:[-–—|/]|or)?\s*(?:us customary|us|metric|imperial|cups|grams|ounces|volume|weight))*$/,
  /^(?:units?|measurements?|measures?|system)\s*:?\s*(?:us customary|us|metric|imperial|standard)(?:\s*(?:[-–—|/]|or)?\s*(?:us customary|us|metric|imperial|standard))*$/,
  /^(?:[\w’'-]+ ){0,3}(?:guide|chart|calculator|converter)$/,
  // Cook mode, and its promise about the screen.
  /^(?:cook(?:ing)?|bak(?:e|ing)|kitchen|chef|recipe|hands[- ]free) mode\b.{0,60}$/,
  /^[\w-]+ mode(?: (?:on|off))?$/,
  /^(?:prevent|keep|stop) (?:your |the )?(?:screen|phone|device)\b.{0,50}$/,
  // What a button says to a finger: "Tap for method", "Click to expand".
  /^(?:tap|click|press|swipe|hover|touch|toggle)(?: (?:here|to|for|on|the|a|an|this|and|or|up|down|left|right|view|see|show|open|expand|collapse|reveal|hide|play|start|watch|read|get|more|full|recipe|method|ingredients|instructions|directions|steps|video|details|image|photo|picture|button|link|below|above|rate|enlarge|zoom|stars?|shop|buy|save|print|next|previous|it)){1,7}$/,
  // Join, follow, sign in.
  /^(?:subscribe|(?:magazine |newsletter )?subscriptions?|sign up|sign in|log in|login|log out|unsubscribe|my account|create (?:an )?account)\b.{0,50}$/,
  /^(?:join(?: us| now| free| today| the (?:club|community|list|newsletter))?|follow(?: (?:us|me|along|for)\b.{0,40})?|like us\b.{0,30})$/,
  /^mark as (?:cooked|made|done)$/,
  // What an app that keeps recipes writes under one it sends on.
  /^(?:shared|sent|saved|exported|printed|copied|clipped) (?:from|via|with|using) (?:the |my )?[\w&.' -]{2,40}$/,
  /^(?:get|download|try|install|open in) (?:the|our) (?:free )?app\b.{0,90}$/,
  // What a shop says beside what it sells.
  /^(?:buy|shop|order)(?: it| this| these)? (?:now|online|here|today)$/,
  /^(?:see|view|show|find|check|choose|select|compare|browse)(?: (?:all|the|our|more|other|similar|available))* (?:alternatives?|substitutes|in[- ]stores?|stockists?|availability|product(?: details| info| information)?|products|options|prices|offers|deals|similar(?: items| products)?)$/,
  /^(?:where to buy|store (?:locator|finder)|find (?:a|your|my|the)(?: (?:nearest|local))? (?:store|shop|branch|stockist))\b.{0,30}$/,
  /^enter (?:your|a) (?:zip|postal|post) ?code\b.{0,90}$/,
  /^you may already have (?:this|these|it|them)$/,
  /^(?:featured|as seen|appears|included) in\b.{0,60}$/,
  /^(?:in stock|out of stock|sold out|on sale|sale|new|bestseller|best seller|limited time)$/,
  // What others thought of it: stars, votes and counts.
  /^\(?\d(?:[.,]\d+)?\)?\s*(?:from|out of|of|\/)\s*\d[\d.,]*k?\s*(?:votes?|reviews?|ratings?|stars?)?$/,
  /^\(?\d[\d.,]*k?\+?\)?\s*(?:user |star |customer |reader |verified )?(?:votes?|reviews?|ratings?|comments?|photos?|shares?|saves?|likes?|views?|pins?|stars?|made this|people (?:made|saved|rated) (?:this|it))(?: \d(?:[.,]\d+)? (?:out of|of|\/) \d(?: stars?)?)?$/,
  /^(?:rated|rating|ratings|a star rating of|star rating|average|score)\s*:?\s*\d(?:[.,]\d+)?\s*(?:out of|of|\/)\s*\d\b.{0,30}$/,
  /^(?:no (?:ratings|reviews|comments|votes) yet|be the first to (?:rate|review|comment)\b.{0,30}|average rating\b.{0,20}|your rating|recipe rating|rate (?:this|the) recipe\b.{0,20}|(?:click|tap|hover)\b.{0,40}\b(?:rate|stars?|scale)\b.{0,20})$/,
  /\|.*\b(?:calories|kcal|carbohydrates|protein)\b|\b(?:calories|kcal)\b.*\|/,
  // A page's furniture: its menus, its advertisements and its doors to elsewhere.
  /^(?:advertisement|advertising|ad|ads|sponsored(?: content| post)?|promoted|skip ad|remove ads?|report (?:this )?ad|continue reading\b.{0,40}|keep reading\b.{0,40}|read more\b.{0,40}|learn more|show (?:more|less)|see more|view more|load more|more|less|menu|search|home|close|next|previous|prev|back|loading|shares?|comments?|reply|facebook|pinterest|twitter|x|instagram|tiktok|youtube|whatsapp|yummly|flipboard|reddit|linkedin|sms|messenger|telegram|threads|bluesky|mastodon|rss|newsletter|recipes|all recipes|recipe index|about|about me|about us|contact|contact us|start here|work with me|blog|shop|cart|privacy policy|terms(?: of (?:use|service))?|cookie (?:policy|settings|preferences)|accept(?: all)?(?: cookies)?|reject(?: all)?|got it|ok|okay|dismiss)$/,
  /^your (?:email|e-mail)(?: address)? will not be published\b.{0,60}$/,
  // A file to fetch: "Download recipe card (PDF)", "Shopping list (PDF, 88 KB)".
  /\((?:pdf|docx?|xlsx?|zip|jpe?g|png|csv|epub|mp[34])(?:,? ?[\d.,]+ ?[kmg]b)?\)$/,
  /^download\b.{0,60}$/,
  // What a page asks of itself, and says of its own keeping: "Was this page helpful?",
  // "This page was last edited on 2 November".
  /^(?:was|is) this (?:page|article|recipe|post|information|answer|guide|lesson) (?:helpful|useful)$/,
  /^this (?:page|post|article|recipe|entry|site|lesson) was (?:last |first )?(?:edited|updated|modified|reviewed|published|changed)\b.{0,80}$/,
  /^(?:text|content) is available under\b.{0,120}$/,
  // The doors at its foot.
  /^(?:accessibility(?: statement)?|site ?map|careers|advertise(?: with us)?|help cent(?:re|er)|cookies? (?:settings|policy|preferences|notice)|terms(?: (?:of|and|&) (?:use|service|conditions))?|privacy(?: policy| notice| settings)?|disclaimers?|mobile view|desktop view|legal(?: notice)?|about us|contact(?: us)?)$/,
  // What a reader may do to what another wrote, and what a thread says of itself.
  /^(?:likes?|quote|answer|respond|upvote|downvote|permalink|embed|copy link|unwatch|transcript)$/,
  /^(?:cite|quote|embed|translate|flag|export) (?:this |the )?(?:item|page|recipe|article|post|entry|source|thread|lesson)$/,
  /^(?:full|plain)[- ]text(?: view)?$/,
  /^(?:show|view|see|read|load|hide)(?: (?:all|more|the|other|older|newer|previous|next|\d+))* (?:contributions|replies|answers|responses|threads|messages|discussions?|lessons|modules|translations?|original)$/,
  /^(?:start date|reaction score|last edited|(?:well-known|active|new|senior|staff) member)$/,
  /^you must (?:log in|sign in|register|be logged in|be a member)\b.{0,60}$/,
  /^(?:translated from|translated? (?:to|into)|show original|view original|original (?:text|language))\b.{0,30}$/,
  /^(?:jump|skip) to (?:navigation|search|footer|sidebar)$/,
  /^(?:mark as (?:complete|completed|read|watched)|\d{1,3}% (?:complete|completed|done|watched))$/,
  // A shop's button, as a machine translates it: "I want to buy the raw materials".
  /^i (?:want|would like|wish) to (?:buy|order|purchase|shop)\b.{0,50}$/,
  // What a page says of its own copy of a recipe: "Recipe may be summarized."
  /^(?:this )?recipe (?:may|might|could|has|was) (?:be |have been |been )?(?:summari[sz]ed|shortened|abridged|condensed|simplified|edited|paraphrased|auto-?generated|(?:machine[- ])?translated)\b.{0,80}$/,
  // What readers made of it, as a number and how many gave one: "4.7 (213 evaluations)".
  /^\(?[0-5](?:[.,]\d{1,2})?\)?\s*\(\s*\d[\d.,]*k?\+?\s+\p{L}{4,}\s*\)$/u,
  // What plays its film: "Play Video", "0 seconds of 2 minutes", "Volume 90%".
  /^(?:play|pause|mute|unmute|replay|rewind|fast forward|fullscreen|full screen|exit fullscreen|picture[- ]in[- ]picture|playback (?:speed|rate)|captions?|subtitles?|closed captions|settings|quality|autoplay|up next|now playing|play video|video player|chapters|descriptions?|audio track|live|seek|volume|loaded|stream type|remaining time|current time|duration)\b[\s\d:%.,/-]*(?:live|off|on|selected|auto)?$/,
  /^\d+ seconds? of \d+ .*$/,
  /\bvolume \d+%/,
  /^\d{1,2}:\d{2}(?:\s*\/\s*\d{1,2}:\d{2})?$/,
  /^this is a modal window\b.*$/,
  // Who took the picture.
  pasteShot,
  /©|\ball rights reserved\b|\bgetty images\b|\bshutterstock\b/,
  // Where on the site the page is, and what the recipe costs.
  /^[^.!?\d›»]{1,30}(?:\s*[›»]\s*[^.!?\d›»]{1,40})+$/,
  /^home\s*[>/|]\s*\S.{0,80}$/,
  /^(?:us|ca|au|nz)?[$£€¥₹]\s?\d.{0,60}$/,
];
// What a page asks whoever cooked it. A friend who sends a recipe may ask the same, so one
// of these alone is no sign of a website.
const pasteAsks = [
  /^(?:i (?:made|cooked) (?:it|this)(?: recipe)?|(?:made|cooked) (?:it|this))$/,
  /^(?:did you (?:make|try|like|love|enjoy)|have you (?:made|tried|cooked))\b.{0,80}$/,
  /^(?:tried|made|loved?|liked?|enjoy(?:ed)?) (?:this|it|the|our|my)\b.{0,60}\brecipe\b.{0,60}$/,
  /^let (?:us|me) know\b.{0,80}$/,
  /^(?:shared?|send|text|email|e-mail) (?:it |this )?(?:with|to) (?:your |my |a |the )?(?:friends?|family|mum|mom|dad|everyone|someone)\b.{0,30}$/,
];
// Where a letter sent by e-mail gives way to another: the one it was sent on from, or the
// one it answers. "---------- Forwarded message ---------", "On Tue, 3 Nov, Ana wrote:".
const pasteQuoted =
  /^(?:begin )?forwarded message$|^original message$|^forwarded by\b.{0,60}$|^on .{6,90} wrote$|^\p{L}[\p{L}.' -]{1,40} wrote$/u;
// What a person's own paper carries that is no part of a recipe, and no sign of a website
// either: what a phone puts under a letter, what a book says of its pictures and its pages,
// who may copy a handout, what a mailbox shows round a letter and an office puts under one.
const pasteOwn = [
  pasteQuoted,
  /^(?:reply all|reply to all|show quoted text|hide quoted text|show trimmed content|view entire message|message clipped|in new window|print all|\d+ attachments?|download all attachments|back to inbox|to me|mark as unread|inbox|forward|forwarded)$/,
  // What an office's post puts over a letter from outside, and a scanner under any.
  /^(?:(?:caution|warning|notice|external)\s*[:：-]?\s*)?this (?:e-?mail|message) (?:originated|originates|came|comes|was sent|is) from (?:outside|an external)\b/,
  /^\[?external(?: e-?mail| sender| message)?\]?$|^virus[- ]free\b|\bscanned (?:by|for)\b.{0,40}\b(?:virus(?:es)?|malware|gateway|security)\b/,
  /^(?:confidentiality notice|legal notice|disclaimer)\b/,
  /\bthis (?:e-?mail|message|communication|transmission)\b.{0,80}\b(?:confidential|privileged|intended (?:only|solely)|intended recipient)\b/,
  /^if you (?:are not|have received|received)\b.{0,60}\b(?:intended recipient|in error)\b/,
  /^please consider the environment before printing\b/,
  // A telephone number, with or without what it is the number of.
  /^(?=(?:\D*\d){9,})(?:(?:tel|telephone|phone|mobile|mob|cell|fax|direct|direct line|office|ext|[tmfd])\s*[.:]?\s*)?\+?[\d(][\d\s().-]{7,20}\d$/,
  // A number to ring, said as one: "Ph. 555-0142", "ring the plumber 0161 555 0188".
  /\b(?:phone|tel|telephone|fax|mob|mobile|cell)\b\s*(?:no\b\.?|number|#)?\s*[.:]?\s*\(?\d(?:[\s().-]{0,2}\d){2,}/,
  /\bph\b\.?\s*:?\s*\(?\d(?:[\s().-]{0,2}\d){4,}/,
  /(?<![\d.,/-])(?:\(?0\d{2,4}\)?[\s.-]\d{3,4}[\s.-]\d{3,4}|\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4})(?![\d/-])/,
  // Who paid for a page of a parish's cookbook, who typed a page out and from what, and
  // what a notes app was asked in the same breath.
  /^compliments of\b.{0,80}$/,
  // What a class's worksheet says round its recipe.
  /^(?:learning (?:objectives?|intentions?|outcomes?|goals?)|lesson (?:objectives?|aims?)|success criteria|homework)\b.{0,120}$/,
  /^\(?(?:typed(?: up| out)?|retyped|transcribed|copied(?: out)?|scanned|written (?:out|up)) (?:by|from)\b.{0,80}$/,
  /^(?:also,? )?remind me\b.{0,80}$/,
  /^sent from (?:my |the )?[\w' -]{2,30}$/,
  /^get [\w ]{2,20} for (?:ios|android|iphone|ipad|windows|mac)$/,
  /^\(?(?:pictured|photographed|shown|illustrated|(?:see )?(?:photo(?:graph)?|picture|image|illustration)s?)(?: (?:is|are))?(?: on| at)? (?:overleaf|opposite|above|below|left|right|(?:on )?(?:the )?(?:next|previous|facing|following|opposite|front|back) (?:page|cover)|(?:on )?(?:page|p\.?|pp\.?) ?\d{1,4})\)?$/,
  /^\(?(?:recipe |method |ingredients |list )?(?:continued|continues|contd?\.?)(?: (?:overleaf|on (?:the )?(?:next|following|facing) page|on (?:page|p\.?) ?\d{1,4}|from (?:the )?(?:previous|last|facing) page|from (?:page|p\.?) ?\d{1,4}|from overleaf))?\)?$/,
  /^(?:please )?(?:do not|dont|not to be|never) (?:copy|copied|share|shared|distribute|distributed|reproduce|reproduced|redistribute|redistributed|republish|repost|photocopy|photocopied|duplicate|duplicated|circulate|circulated)\b.{0,60}$/,
  /^(?:for (?:personal|private|home|class|classroom|internal|educational|members|students)(?: and [a-z]+)? use only|not for (?:resale|sale|distribution|redistribution|reproduction|publication))\b.{0,40}$/,
];
// What a page prints that a person might write down too: when it was written, what a
// helping comes to. Where there are other signs of a page these are the page's; in a paste
// with none they are kept.
const pasteMonths = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
// A day, written out.
// The hour a day is given with, over a comment: "March 3, 2026 at 6:41 pm".
const pasteHour = '(?:,?\\s+(?:at\\s+)?\\d{1,2}[:.]\\d{2}(?:\\s*[ap]\\.?m\\.?)?)?$';
const pasteDays = [
  new RegExp(
    '^(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\\s+)?' +
      pasteMonths +
      '\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}' +
      pasteHour,
  ),
  new RegExp('^\\d{1,2}(?:st|nd|rd|th)?\\s+' + pasteMonths + ',?\\s+\\d{4}' + pasteHour),
  new RegExp('^\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}' + pasteHour),
];
const pasteDated = [
  new RegExp(
    '^(?:published|updated|posted|modified|last updated|last modified|reviewed|fact checked|tested)(?:\\s*:|\\s+(?:on|by)\\b|\\s+' +
      pasteMonths +
      '|\\s+\\d).{0,160}$',
  ),
  ...pasteDays,
  /^\d+\s*(?:kcal|calories|cals?)\b.{0,30}$/,
  /^(?:calories|kcal)\s*:?\s*\d.{0,30}$/,
];
const pasteIsDated = (line) => {
  const said = pasteLow(line);
  if (pasteDated.some((dated) => dated.test(said))) return true;
  // What a page says of its own keeping, and when: "Page last reviewed: 12 February 2026".
  const kept = /^[a-z][a-z ]{2,40}[:：]\s*(\S.*)$/.exec(said);
  return !!kept && pasteDays.some((day) => day.test(kept[1]));
};
/** Whether a line is a day and nothing else: a page's, over its story or over a comment. */
const pasteIsDay = (line) => {
  const said = pasteLow(line);
  return pasteDays.some((day) => day.test(said));
};
// After one of these, what follows is the page talking to its readers, not the recipe.
const pasteAfter =
  /^(?:i (?:made|cooked) (?:it|this)|(?:made|cooked) (?:it|this)$|did you (?:make|try)|have you (?:made|tried|cooked)|tried this|made this|let (?:us|me) know|rate (?:this|the|it)\b|(?:leave|write|post|add|submit) (?:a |an |your )?(?:reviews?|comments?|ratings?|reply)|be the first to|your rating|recipe rating|reply$|\d+ (?:comments?|reviews?|ratings?)$)/;
// Whose recipe a caption says it is: "recipe by @someone".
const pasteCredit =
  /^(?:recipe |original recipe |adapted |inspired )?(?:by|from|credit|via|source)\s*[:–-]?\s*@[\w.]+\.?$/i;
// A page's address with nothing else on its line: "saltandcinder.example".
const pasteDomain = /^(?:www\.)?[\p{L}\d][\p{L}\d-]{2,40}(?:\.[\p{L}\d-]{2,40})*\.[a-z]{2,12}$/u;
/**
 * Whether a line is one of the page's own, or several of them copied onto one line: 2 for
 * what only a page says, 1 for what a person might say too, 3 for what is no part of a
 * recipe on anybody's paper (and so says nothing of a website), 0 for none of these.
 */
function pastePages(line) {
  if (/^[★☆✩✭✮✯⭐✰]/.test(line)) return 2;
  if (line.length <= 400 && pasteCaptioned.test(line)) return 2;
  // An address to write to is nothing of a recipe's, whoever put it there.
  if (line.length <= 400 && /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.test(line)) return 3;
  // Nothing but the tags of a caption: a person's own caption has them too. A name on a
  // social network that is not whose recipe it is.
  if (/^(?:[#@][\p{L}\d_.]+[\s,]*)+$/u.test(line)) return 1;
  if (/(?:^|\s)@[A-Za-z][\w.]{2,}/.test(line) && !pasteCredit.test(line)) return 2;
  // Where on the site the page is: "Recipes > Dinner > Pasta", "Home / Soups / Lentil".
  if (
    /^\p{Lu}[\p{L}\d'’&\- ]{0,28}(?:\s*→\s*\p{Lu}[\p{L}\d'’&\- ]{0,40})+$/u.test(line) ||
    (/^\p{Lu}[\p{L}\d'’&\- ]{0,28}(?:\s+[>/|]\s+\p{Lu}[\p{L}\d'’&\- ]{0,40}){2,}$/u.test(line) &&
      // "Prep 15 min | Cook 20 min | Serves 4" is a card's line, however like a path it looks.
      !pasteSeveral(line, { top: true }))
  )
    return 2;
  const said = pasteLow(line),
    words = said.split(' ');
  if (!said) return 2;
  if (pasteOwn.some((own) => own.test(said))) return 3;
  if (words.length > 14) return 0;
  const one = (text) => pasteOffers.some((offer) => offer.test(text));
  // One word of it alone is weak: someone may write "Share" or "Enjoy" over a line too.
  // So is what a person might end their own recipe on: "Share with friends".
  if (pasteAsks.some((ask) => ask.test(said))) return 1;
  if (one(said)) return words.length > 1 ? 2 : 1;
  // The name a page gives a little picture: "clock icon".
  if (words.length <= 4 && /\bicon$/.test(said)) return 2;
  // Buttons that stood side by side: "Print recipe Pin recipe".
  const made = (from, parts) => {
    if (from === words.length) return true;
    if (parts > 4) return false;
    for (let to = from + 1; to <= Math.min(words.length, from + 5); to++)
      if (one(words.slice(from, to).join(' ')) && made(to, parts + 1)) return true;
    return false;
  };
  return words.length > 1 && words.length <= 10 && made(0, 0) ? 2 : 0;
}
// What a sentence says when it is about the page and not about the dish.
const pasteOfThePage = [
  /\b(?:in|on|to|see|below|above|under|after|before|check|find|full|printable) (?:the |this |my |our )?recipe card\b|\brecipe card (?:below|above|at the (?:bottom|end))\b/,
  /\b(?:blog|this|the|full|original) post\b/,
  /\bpost (?:above|below)\b/,
  /\b(?:photos?|pictures?|images?|videos?|tutorial)\b[^.!?]{0,50}\b(?:below|above)\b/,
  /\b(?:below|above)\b[^.!?]{0,30}\b(?:photos?|pictures?|images?|videos?|post|card)\b/,
  /\bpictured (?:above|below|here)\b/,
  /\bcomments? (?:section|below)\b/,
  /\bstep[- ]by[- ]step (?:photos?|pictures?|images?|videos?|tutorial|guide)\b/,
  /\b(?:scroll (?:down|up|to)\b|jump to (?:the )?(?:recipe|video|comments?|card|post)|(?:click|tap) (?:here|through|(?:on )?the (?:button|link|image|photo|picture|stars?|icon|heart|bell|video|title|pin|arrow|tab|box|bar|menu|print|jump|recipe|ingredient|servings?)))\b/,
  /\b(?:see|read|find|learn|get|check out)\b[^.!?]{0,70}\bhere$/,
  /\baffiliate\b/,
  /\bnewsletter\b/,
  /\bsubscribe\b/,
  /\b(?:leave|drop)\b[^.!?]{0,20}\b(?:comment|review|rating)\b/,
  /\bstar rating\b/,
  // A social network, where the page sends its reader there: not "TikTok Feta Pasta".
  /\b(?:on|via|at|to|in) (?:my |our |the )?(?:instagram|pinterest|facebook|tiktok|youtube|twitter|threads)\b|\b(?:instagram|pinterest|facebook|tiktok|youtube|twitter) (?:page|channel|account|feed|stor(?:y|ies)|reels?|profile|handle|group|board)\b|\b(?:follow|tag|mention|dm)\b[^.!?]{0,40}\b(?:instagram|pinterest|facebook|tiktok|youtube|twitter)\b/,
  /\bhashtag\b/,
  /\bcopyright\b|\ball rights reserved\b|©/,
  /\bamazon associate\b/,
  /\bnutrition(?:al)? (?:information|info|values?|facts|data|content) (?:is|are|was|were|has|have)\b/,
  /\bautomatically (?:calculated|adjusted|generated)\b/,
  /\bprivacy policy\b|\bsponsored\b|\bgiveaway\b|\bdisclosure\b/,
  /\bprint(?:able)? (?:version|recipe)\b/,
  /\bthis (?:website|site|blog|page)\b/,
  /\bmy (?:blog|website|cookbook|newsletter|channel)\b/,
  /\bwatch (?:the|my|our|this) video\b/,
  /^watch how to\b|\bwatch\b[^.!?]{0,40}\b(?:this|the) recipe\b/,
  /\bthanks for your rating\b|\b(?:would|id) love to hear\b|\bhow it (?:went|turned out)\b/,
  // What it says when something of it did not load.
  /^oops\b/,
  /\bsomething went wrong\b/,
  /\b(?:is|are|were) working on it\b/,
  /\b(?:please )?try again\b/,
  /\ban error (?:has )?occurr?ed\b/,
  /\b(?:refresh|reload) (?:the|this|your) (?:page|browser)\b/,
];
const pasteIsOfThePage = (sentence) => {
  const said = pasteLow(sentence);
  return pasteOfThePage.some((about) => about.test(said));
};
// A step that only says to get the ingredients out. The cooking screen begins with what is
// needed, ticked off as it is found, so this is no step of its own.
const pasteGather =
  /^(?:first,? |to (?:begin|start),? )?(?:gather|assemble|collect|prepare|prep|measure(?: out)?|get(?: out)?|ready|organi[sz]e|lay out|set out|round up|pull out|have)(?: (?:and|&|then) (?:prepare|prep|measure(?: out)?|ready|organi[sz]e|assemble|gather|weigh))?(?: together)?(?: all(?: of)?)?(?: (?:the|your))?(?: (?:necessary|required|needed|listed))?(?: recipe)? ingredients(?: (?:and|&) (?:equipment|tools|supplies|utensils))?(?: (?:together|ready|first|before (?:you )?(?:begin|start)|before (?:beginning|starting|cooking)|listed(?: above| below)?|needed|as listed|for (?:the|this) (?:recipe|dish)))*$/;
// The same, said before a real step: "Gather the ingredients and preheat the oven."
const pasteGatherFirst =
  /^(?:gather|assemble|collect|prepare|prep|measure(?: out)?|get(?: out)?)(?: (?:and|&) (?:prepare|prep|measure(?: out)?))?(?: all(?: of)?)?(?: (?:the|your))? ingredients(?:,? (?:and|then)|[,;]) (?=\p{L})/iu;
// What is said to the reader and not of the dish, as an assistant says it around a recipe
// it has written out, or a page around its own.
const pasteTalk = [
    /^(?:sure|certainly|absolutely|of course|okay|ok)[!,.]/i,
    // What is said on the way to a recipe: "ok here goes", "as promised".
    /^(?:(?:ok(?:ay)?|right|so|well|alright|now|yes|yep|sure)[,!.]?\s+)*(?:here (?:goes|you go|we go|it is|it comes|they are|ya go|you are)|as promised|as requested|found it|got it|this is (?:it|the one)|will do|no problem|no worries|coming up)\b[^.?!:]{0,25}[.!…:]*$/i,
    /^(?:great|good|excellent|nice|perfect|lovely|wonderful|fantastic|awesome) (?:choice|question|idea|pick|call)\b/i,
    /^here(?:['’]s| is| are)\b.*(?:\brecipe\b.*|[:：])$/i,
    /^(?:(?:just |please |so |and )?let me know|would you like|do you want me|want me to|i can also|if you(?:['’]d| would) like,? (?:i can|i could|i['’]ll|just (?:ask|say|let me know)|let me))\b/i,
    /^happy (?:cooking|baking|grilling|eating)\b/i,
    // What a letter says around its recipe.
    /^(?:ring|call|phone|text|message|e-?mail|write to|facetime|skype) (?:me|us)\b/i,
    /^hope (?:you|it|this|that|the|all|to|your|everyone|everything)\b/i,
    /^(?:give|send) (?:my|our) love\b/i,
    /^(?:see|speak to|talk to|catch) you (?:all )?(?:soon|later|then|at|on|next|in|this|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i,
    /^(?:miss|love) you(?: all| both| lots)?\b[^.?!]{0,20}[.!]*$/i,
    // How a letter to many readers winds up.
    /^that['’]?s (?:it|all|everything) (?:from|for) (?:me|us|now|today|this (?:week|time|month|issue))\b[^.?!]{0,30}[.!]*$/i,
    /^(?:next|this coming) (?:week|month|issue|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b\s*[:：,–—-]/i,
  ],
  // The kisses a letter ends on, after the name: "Mum xx".
  pasteKisses = /\s+(?:x+|(?:xo)+x?)$/i,
  // How a letter opens: "Hi love,", "Here is the soup you asked about."
  pasteHello = [/^(?:hi|hello|hey|hiya|dear)\b[^.?!]{0,30}[,!.]*$/i, /^here(?:['’]s| is| are)\b/i],
  pasteGoodbye = /^(?:enjoy|bon app[eé]tit)(?: (?:your|the|this|it)\b[^.?]{0,40})?!+$/i,
  // How one closes, and whose it was: "Love, Mom".
  pasteSigned =
    /^(?:(?:lots of |much |with |all my )?love|xoxo+|xo|hugs(?: and kisses)?|cheers|all the best|best(?=\s*[,!–—-]|[.!]*$)|(?:best|kind|warm|good|warmest|kindest) wishes|warmly|fondly|affectionately|sincerely(?: yours)?|as (?:ever|always)(?=\s*[,!–—-]|[.!]*$)|(?:many|with) thanks|thanks (?:again|a lot|a million)|thx|speak soon|god bless|blessings|big hugs|bye(?: for now)?|ciao|(?:kind |best |warm |kindest |warmest )?regards|yours(?: truly| sincerely| faithfully| ever| always| affectionately)?|take care|talk soon|(?:until|till) (?:next (?:time|week|month|sunday|monday|tuesday|wednesday|thursday|friday|saturday)|then|soon|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)|thanks(?: so much)?|thank you)(?:\s*[,!–—-])?( .*?)?[.!]*$/i;
// What friends say to each other around a recipe in a chat, and no part of it: "ha its so
// easy", "thats literally it", "nope", "send pics".
const pasteChatter = [
  /^(?:(?:ha(?:ha)*h?|lol|lmao|omg|aw+|oo+h?|oh|ah|yay|yeah|yep|yup|yes|nope|nah|ok(?:ay)?|sure|well|so|and|but|honestly|literally|basically)[\s,!.]+){0,3}(?:it['’]?s|that['’]?s|this is)\s(?:(?:so|really|super|very|dead|literally|honestly|pretty|that|just|about)\s)*(?:easy|simple|quick|it|all|everything|the lot)(?:\s(?:peasy|really|honestly|tbh|i think|to it))?[\s!.]*$/i,
  /^(?:ha(?:ha)*h?|lol|lmao|omg|yay|yeah|yep|yup|yes|nope|nah|ok(?:ay)?|sure|thanks?|thank you|ta|cheers|np|no problem|no worries|you['’]?re welcome|enjoy|good luck)(?:\s+\p{L}+)?[\s!.?]*$/iu,
  /^(?:send|show|text) (?:me |us )?(?:a |some |the )?(?:pic|pics|picture|pictures|photo|photos|snap|snaps)\b[^\d]{0,30}$/i,
];
/** Whether a line of a chat is only that. The kisses it ends on are not counted. */
const pasteIsChatter = (line) => {
  const said = String(line)
    .trim()
    .replace(/(?:^|\s+)(?:x+|(?:xo)+x?)$/i, '');
  return !said || pasteChatter.some((chatter) => chatter.test(said));
};
/**
 * Whether a sentence is only talk. `closing` counts a goodbye as well ("Enjoy!", "Cheers"),
 * and `opening` a hello ("Hi love,"). A goodbye with a name to it is one wherever it is.
 */
function pasteIsTalk(sentence, closing, opening) {
  const said = String(sentence).trim();
  if (pasteTalk.some((talk) => talk.test(said))) return true;
  if (opening && pasteHello.some((hello) => hello.test(said))) return true;
  if (closing && pasteGoodbye.test(said)) return true;
  const signed = pasteSigned.exec(said);
  if (!signed) return false;
  const whose = (signed[1] ?? '').trim().replace(pasteKisses, '');
  return whose
    ? /^(?:from )?\p{Lu}[\p{L}.'’-]*(?: \p{Lu}[\p{L}.'’-]*){0,2}$/u.test(whose)
    : !!closing;
}
// The words that stand in for a picture.
const pastePicture =
  /\b(?:overhead|close[- ]?up|side view|top[- ]down|birds?[- ]eye|(?:photos?|pictures?|images?|view|collage) of|process shots?)\b/i;

// ---- What a card says of its recipe ---------------------------------------------------------
const pasteLabels = [
  [
    'serves',
    /^(?:serves|servings?|portions?|yields?|makes|feeds|recipe yield|number of servings|enough for|number of (?:portions|people|persons|diners)|persons|people|diners|for how many(?: people)?)$/,
  ],
  [
    'total',
    /^(?:total(?: time)?|ready in|time|duration|total cook(?:ing)? time|start to finish|takes|cooks in|done in|on the table in|time needed|time required)$/,
  ],
  ['prep', /^(?:prep(?:aration)?(?: time)?|active(?: time)?|hands[- ]on(?: time)?)$/],
  ['cook', /^(?:cook(?:ing)?(?: time)?|bak(?:e|ing)(?: time)?|heat treatment|oven(?: time)?)$/],
  [
    'wait',
    /^(?:rest(?:ing)?|chill(?:ing)?|marinat(?:e|ing|ion)|inactive|additional|freez(?:e|ing)|ris(?:e|ing)|proof(?:ing)?|prov(?:e|ing)|cool(?:ing)?|soak(?:ing)?|stand(?:ing)?|refrigerat(?:e|ion)|setting|wait(?:ing)?)(?: time)?$/,
  ],
  [
    'source',
    /^(?:source|from|by|author|credit|thread starter|original poster|started by|(?:recipe |submitted |contributed |created |written |posted |cooked |developed |devised |prepared |baked )by|adapted from|(?:inserted|added|uploaded|shared|sent in|sent|published|provided) by|(?:[a-z]+[- ]){0,2}(?:chef|instructor|teacher|tutor|presenter|contributor|creator|developer|writer|editor)|(?:an? |the )?recipe from|(?:recipe )?courtesy of|recipe author|recipe credit|from the kitchen of)$/,
  ],
  ['course', /^(?:course|category|meal(?: type)?|dish type|recipe type)$/],
  [
    'other',
    /^(?:cuisine|calories|kcal|difficulty|level|skill level|diet|dietary|keywords?|cost|price|rating|published|updated|last updated|modified|date|posted|serving size|type|occasion|season|recipe cost|cost per serving|servings? per recipe)$/,
  ],
];
/** What kind of thing a label is a label for, or ''. */
function pasteKind(label) {
  if (label.length > 80) return '';
  const name = pasteLow(label);
  return (pasteLabels.find(([, is]) => is.test(name)) || [''])[0];
}
const pasteTimed = (kind) => /^(?:total|prep|cook|wait)$/.test(kind);
// A label that is also how a step begins, or what stands over a part of the recipe: "Cook",
// "Bake", "Rest", "Serving". Such a word is a card's label only above the recipe.
const pasteWorked =
  /^(?:cook(?:ing)?|bak(?:e|ing)|prep(?:aration)?|rest(?:ing)?|chill(?:ing)?|marinat(?:e|ing|ion)|freez(?:e|ing)|ris(?:e|ing)|proof(?:ing)?|prov(?:e|ing)|cool(?:ing)?|soak(?:ing)?|stand(?:ing)?|refrigerat(?:e|ion)|wait(?:ing)?|active|additional|setting|serving)$/i;
const pasteUnit =
  '(?:seconds?|secs?|sec|minutes?|mins?|min|hours?|hrs?|hr|days?|weeks?|wks?|[hmds])';
/** A length of time with each unit said once: "5 minutes mins" is "5 minutes". */
function pasteTime(value) {
  const same = (a, b) => a[0].toLowerCase() === b[0].toLowerCase();
  return String(value)
    .replace(/[\s.;,!]+$/, '')
    .replace(/\b(seconds?|minutes?|hours?|days?|secs?|mins?|hrs?)\s+\1\b/gi, '$1')
    .replace(
      /(\d\s*)(seconds?|minutes?|hours?|days?)\s+(secs?|mins?|hrs?|[smhd])\b/gi,
      (all, n, long, short) => (same(long, short) ? n + long : all),
    )
    .replace(/(\d\s*)(secs?|mins?|hrs?)\s+(seconds?|minutes?|hours?)\b/gi, (all, n, short, long) =>
      same(long, short) ? n + long : all,
    )
    .replace(/\s+/g, ' ')
    .trim();
}
/** Whether a value begins as a length of time does. */
const pasteIsTime = (value) =>
  value.length <= 40 &&
  (new RegExp(
    '^(?:(?:about|approx\\.?|around|up to|at least|under|over)\\s+|~\\s*)?(?:\\d+(?:[.,]\\d+)?|[½¼¾]|\\d+\\s*[½¼¾]|\\d+\\s+\\d\\/\\d|an?|half an?)(?:\\s*(?:[-–]|to)\\s*\\d+(?:[.,]\\d+)?)?\\s*' +
      pasteUnit +
      '\\b',
    'i',
  ).test(value) ||
    /^overnight\b/i.test(value));
/** Whether a line is a length of time and nothing else: a value whose label is elsewhere. */
const pasteOnlyTime = (value) =>
  new RegExp('^(?:\\d+(?:[.,]\\d+)?\\s*' + pasteUnit + '\\b[\\s,]*(?:and\\s+)?)+$', 'i').test(
    pasteTime(value),
  );
// One length of time: "45 minutes", "1½ hrs", "20-25 min", "an hour".
const pasteSpan = new RegExp(
    '^(?:\\d+(?:[.,]\\d+)?(?:\\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔]|\\d+\\s+\\d\\/\\d|\\d\\/\\d|an?|one|two|three|four|five|six|eight|ten|twelve|half an?|a few|a couple of)(?:\\s*(?:[-–]|to|or)\\s*\\d+(?:[.,]\\d+)?)?\\s*-?\\s*' +
      pasteUnit +
      '\\b\\.?',
    'i',
  ),
  // What a length of time is the length of, where a card says so after it: "plus chilling".
  pasteSpent =
    /^(?:(?:of\s+)?(?:total|active|inactive|hands[- ]on|resting|chilling|cooling|marinating|rising|proofing|proving|freezing|soaking|standing|setting|baking|cooking|prep(?:aration)?|waiting|simmering|roasting|infusing|draining|pressing)(?:\s+time)?|overnight|each|per (?:side|batch)|or (?:more|less|so)|if (?:needed|possible)|time|max(?:imum)?|minimum|optional|to (?:rest|chill|cool|rise|set|marinate|soak|prove|proof|freeze|stand|infuse))\b/i;
/**
 * A length of time and nothing more, each unit said once, or '' when the words say anything
 * else: "1 hr 15 mins" and "45 minutes, plus chilling" are lengths of time, and "25 min
 * until golden" and "180C for 25 min" are steps.
 */
function pasteLength(value) {
  const said = pasteTime(value);
  if (!said || said.length > 60) return '';
  let rest = said
      .replace(/\s*\([^)]{0,50}\)$/, '')
      .replace(
        /^(?:(?:about|approx\.?|approximately|around|roughly|up to|at least|under|over|less than|more than|just)\s+|[~<>≈]\s*)/i,
        '',
      ),
    spans = 0;
  while (rest) {
    const before = rest;
    rest = rest
      .replace(/^(?:[,+&]|plus\b|and\b|or\b|[-–])\s*/i, '')
      .replace(/^(?:about|at least|up to|another)\s+/i, '');
    const some =
      pasteSpan.exec(rest) || /^overnight\b/i.exec(rest) || (spans ? pasteSpent.exec(rest) : null);
    if (some) {
      spans++;
      rest = rest.slice(some[0].length).trim();
    } else if (rest === before) return '';
  }
  return spans ? said : '';
}
// How long, with what it is the length of said after it: "40 mins to prepare and cook", "15
// min prep". (1) is the length, and (2), (3) or (4) says the whole, the preparing or the
// cooking.
const pasteTimeFirst =
  /^(.+?)\s+(?:(to (?:make|prepare|cook|bake)(?: and (?:cook|bake|serve|eat))?|(?:from )?start to finish|in (?:total|all)|all in|altogether|total(?: time)?)|(prep(?:aration|ping)?|hands[- ]on|active)(?: time)?|(cook(?:ing)?|bak(?:e|ing)|in the oven)(?: time)?)$/i;
// What a length of time says when it is the whole of it: "2 hours start to finish".
const pasteAllTold =
  /[\s,]+(?:(?:from )?start to finish|in (?:total|all)|altogether|all (?:in|told))$/i;
/**
 * How many a recipe serves, as its card says it, or '' when the card gives no count. What
 * stands in brackets after it ("1 cup each") is left off: it would be doubled with the rest.
 */
function pasteServes(value) {
  const plain = String(value)
    .replace(/\(s\)/gi, 's')
    .replace(/(?:\s*\d+(?:\/\d+)?\s*x\b)+\s*$/i, '')
    .replace(/\s*\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[\s.;,!]+$/, '')
    .trim();
  return /\d/.test(plain) && plain.length <= 40 ? plain : '';
}
// How many, and no more than that: "4", "4–6 people", "about 24 cookies", "two loaves".
const pasteFeedsIs = (() => {
  const n =
    '(?:\\d+(?:[.,]\\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a dozen|a crowd)';
  return new RegExp(
    '^(?:(?:about|approx\\.?|approximately|around|roughly|up to|at least)\\s+|~\\s*)?' +
      n +
      '(?:\\s*(?:[-–]|to|or)\\s*' +
      n +
      ')?(?!\\s+(?:and|but|so|plus)\\s+\\D)(?:\\s+[\\p{L}\\d][\\p{L}\\d\'’"½-]*){0,5}$',
    'iu',
  );
})();
// How many for one way of serving it: "2 as a main", "4 as a side".
const pasteFeedsAs =
  /^\d+(?:\s*(?:[-–]|to)\s*\d+)?\s+(?:as|for)\s+(?:an?\s+)?[\p{L}-]+(?:\s+[\p{L}-]+){0,2}$/u;
/** How many a recipe serves, where the words say that and nothing else, or ''. */
function pasteFeeds(value) {
  const plain = String(value)
    .replace(/\(s\)/gi, 's')
    .replace(/(?:\s*\d+(?:\/\d+)?\s*x\b)+\s*$/i, '')
    .replace(/\s*\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[\s.;,!]+$/, '')
    // What is only said in passing: "4 by the way", "6 easily".
    .replace(
      /(?:,?\s+(?:by the way|btw|i think|i reckon|i guess|i suppose|easily|comfortably|generously|happily|nicely|at a push))+$/i,
      '',
    )
    .trim();
  // What it is served with is not how many: "4 w/ rice".
  const alone = plain.replace(/\s+(?:w\/|with)\s+[\p{L} ,&'’-]{2,30}$/iu, '');
  if (alone.length <= 40 && pasteFeedsIs.test(alone)) return alone;
  // "2 as a main, 4 as a side": how many, said for each way of serving it.
  const ways = plain.split(/\s*(?:[,;]|\bor\b|\band\b)\s*(?=\d)/);
  return plain.length <= 60 &&
    ways.length > 1 &&
    ways.length <= 3 &&
    ways.every((way) => pasteFeedsAs.test(way))
    ? plain
    : '';
}
/**
 * How many a recipe serves where the words go on to say something else: "4 and freezes
 * fine" is 4. '' when they do not, and true when what they go on to say is a card's as well
 * ("4 and takes 40 minutes"): pasteSeveral reads both.
 */
function pasteFeedsFirst(value, where) {
  const more = pasteFeedsMore(value),
    count = more ? pasteFeeds(more[1]) : '';
  if (!count) return '';
  return pasteOne(more[3], { ...where, several: true }) ? true : count;
}
// How many, what parts it from the rest, and the rest.
const pasteFeedsMore = (value) =>
  /^(.+?)(\s*[,;]\s*(?:and\s+)?|\s+[–—-]\s+|\s+(?:and|but|so|plus)\s+)(?!\d)(\S.*)$/i.exec(value);
/**
 * What such words go on to say, where it stands by itself after a comma or a dash: "keeps a
 * month in a tin" of "one 8 inch cake - keeps a month in a tin". '' where it leans on the
 * number ("4 but you will want more").
 */
function pasteFeedsApart(value) {
  const more = pasteFeedsMore(value);
  return more && !/\p{L}/u.test(more[2]) ? more[3] : '';
}
/**
 * Whoever gave a recipe to a parish's cookbook, as it prints them under the name of the dish
 * or under its last step: "Mrs. Harlan Voss, Pelham Ridge", "(Auntie Beryl)". Their name
 * without where they live, or ''.
 */
function pasteGiver(line) {
  const inner = /^\((.+)\)$/.exec(line),
    said = (inner ? inner[1] : line).replace(
      /^(?:from|by|contributed by|submitted by|sent in by)\s+/i,
      '',
    ),
    titled =
      /^((?:Mrs|Mr|Miss|Ms|Mx|Dr|Rev|Fr|Sr|Mme|Mlle|Prof|Lady|Sir)\.?(?: \p{Lu}[\p{L}.'’-]*){1,3})(?:, \p{Lu}[\p{L}.'’-]*(?: \p{Lu}[\p{L}.'’-]*){0,3})?$/u.exec(
        said,
      );
  if (titled) return /['’]s$/.test(titled[1]) ? '' : titled[1];
  const words = said.split(' ');
  return words.length <= 3 &&
    pasteKin.has(norm(words[0])) &&
    words.every((word) => /^\p{Lu}[\p{L}-]*$/u.test(word))
    ? said
    : '';
}
/** Whether a few words read as someone's name, or a book's. */
const pasteIsName = (words) =>
  words.length <= 60 &&
  pasteCount(words) <= 6 &&
  /^\p{Lu}/u.test(words) &&
  !pasteStop.test(words) &&
  !/\d/.test(words);
const pasteCourses =
  /^(?:main(?: course| dish)?s?|mains|dinner|lunch|supper|breakfast|brunch|desserts?|appeti[sz]ers?|starters?|sides?(?: dish(?:es)?)?|snacks?|drinks?|beverages?|cocktails?|soups?|salads?|breads?|baking|sauces?|condiments?)(?:\s*(?:[,/&]|and)\s*[\p{L} ]{2,20})*$/iu;
/**
 * One thing a line, or a piece of one, says of the recipe as a card would: { kind, label,
 * value }, or null. `where` is as for pasteSaid, with { several } for a piece that stands
 * beside others of its kind, and { first } for the first line of the paste.
 */
function pasteOne(text, where) {
  // A word that is also how a step begins is a label above the recipe, or beside others.
  const sure = !!where.top || (!!where.several && !where.method && !where.begun);
  // Whose it is, said beside the rest: "from Priya - feeds 4, 50 mins all in".
  if (where.several && !where.method) {
    const whose =
      /^(?:from|by|via|courtesy of)\s+(\p{Lu}[\p{L}.'’-]*(?:\s+\p{Lu}[\p{L}.'’-]*){0,2})$/u.exec(
        text,
      );
    if (whose) return { kind: 'source', label: 'From', value: whose[1] };
  }
  // How many, with no label to it: "4 servings", and "for 4 people" under a list's heading.
  const some =
    /^(for\s+)?((?:\d+(?:\s*[-–]\s*\d+)?|two|three|four|five|six|eight|ten|twelve)\s*(?:servings?|portions?|people|persons?))$/i.exec(
      text,
    );
  if (some && !(some[1] && where.method)) return { kind: 'serves', label: '', value: some[2] };
  const first = pasteTimeFirst.exec(text),
    length = first ? pasteLength(first[1]) : '';
  if (length && !where.method && (first[2] || sure))
    return {
      kind: first[2] ? 'total' : first[3] ? 'prep' : 'cook',
      label: first[2] ? 'Total' : first[3] ? 'Prep' : 'Cook',
      value: length,
    };
  // "Label: value".
  const split = /^([^:：|]{1,28}?)\s*(?:[:：|]|\s[–—-]\s)\s*(\S.*)$/.exec(text);
  if (split && pasteKind(split[1])) {
    const label = split[1].trim(),
      kind = pasteKind(label),
      said = split[2].trim(),
      worked = pasteWorked.test(pasteLow(label));
    // Among the steps a long line is a step, whatever it begins with.
    if (where.method && text.length >= 40) return null;
    // A bar or a dot says there is more than one thing here: "2 | Time: 25 minutes".
    const lone = !/[|•·∙‧;]/.test(said);
    if (pasteTimed(kind)) {
      // "Bake: 25 min" is a card's line above the recipe, and a step within it.
      if (worked && !sure) return null;
      const value =
        pasteLength(said.replace(pasteAllTold, '')) ||
        (!worked &&
        lone &&
        /\d/.test(said) &&
        said.length < 40 &&
        !/°|\b\d{2,3}\s?[CF]\b|\b(?:until|then|degrees)\b/i.test(said)
          ? pasteTime(said)
          : '');
      return value ? { kind, label, value } : null;
    }
    if (kind === 'serves') {
      if (worked && !sure) return null;
      const value = pasteFeeds(said);
      if (value) return { kind, label, value };
      // "4, and it freezes well": how many, and more besides.
      const first = pasteFeedsFirst(said, where);
      if (first)
        return first === true
          ? null
          : { kind, label, value: first, kept: true, rest: pasteFeedsApart(said) };
      const about =
        lone && sure && /^(?:(?:about|approx\.?|around|up to)\s+|~\s*)?\d/i.test(said)
          ? pasteServes(said)
          : '';
      return about ? { kind, label, value: about } : null;
    }
    if (kind === 'other' && (where.method || where.list)) return null;
    return said.length < 200 ? { kind, label, value: said.replace(/^by\s+/i, '') } : null;
  }
  // "Label value", with nothing between them.
  const words = text.split(' ');
  for (let n = Math.min(4, words.length - 1); n > 0; n--) {
    const named = words.slice(0, n).join(' '),
      found = pasteKind(named),
      said = words.slice(n).join(' ');
    if (!found) continue;
    // Whose it is, said in more than a word, can stand anywhere: "Recipe from The Hearth".
    // What only says how a thing was cooked names nobody: "Cooked by steaming".
    if (
      found === 'source' &&
      n > 1 &&
      !pasteStop.test(text) &&
      said.length <= 80 &&
      (!/^(?:cooked|developed|devised|prepared|baked) by$/i.test(named) || /^[\p{Lu}@]/u.test(said))
    )
      return { kind: found, label: named, value: said };
    if (where.method && text.length >= 40) continue;
    const worked = pasteWorked.test(pasteLow(named));
    if (pasteTimed(found) && !where.method && (sure || !worked)) {
      const value = pasteLength(said.replace(pasteAllTold, ''));
      if (value) return { kind: found, label: named, value };
    }
    if (found === 'serves' && (sure || !worked)) {
      const value = pasteFeeds(said);
      if (value) return { kind: found, label: named, value };
      const first = pasteFeedsFirst(said, where);
      if (first && first !== true)
        return {
          kind: found,
          label: named,
          value: first,
          kept: true,
          rest: pasteFeedsApart(said),
        };
    }
    // "By Sam Rivers", under a name. The first line of all is the name itself.
    if (
      found === 'source' &&
      where.top &&
      !where.first &&
      /^(?:by|author)$/i.test(named) &&
      pasteIsName(said)
    )
      return { kind: found, label: named, value: said };
    if (found === 'course' && where.top && pasteCourses.test(said))
      return { kind: found, label: named, value: said };
    // What only a card says: "Cuisine American", "Keyword chili, weeknight".
    if (
      found === 'other' &&
      /^(?:cuisine|keywords?|difficulty|skill level)$/i.test(named) &&
      !where.list &&
      !where.method &&
      pasteCount(said) <= 8 &&
      !pasteStop.test(said)
    )
      return { kind: found, label: named, value: said };
  }
  if (!where.method && text.length <= 60) {
    const yields = /\byields?\s+((?:about\s+)?\d+(?:\s*[-–]\s*\d+)?\s*[\p{L}]+)$/iu.exec(text);
    if (yields) return { kind: 'serves', label: '', value: yields[1] };
  }
  if (/^(?:https?:\/\/|www\.)\S+$/i.test(text)) return { kind: 'source', label: '', value: text };
  // A length of time and nothing else: a value whose label was a picture.
  if (pasteOnlyTime(text) || (where.several && pasteLength(text)))
    return { kind: 'loose', label: '', value: pasteTime(text) };
  // A label run into its value, as a page's separate pieces are copied: "Servings4".
  const glued = /^(\p{L}[\p{L} ]*?\p{L})(\d.*)$/u.exec(text);
  if (glued && pasteKind(glued[1])) return pasteOne(glued[1] + ' ' + glued[2], where);
  return null;
}
// How hard a recipe is, said in a word among a card's details: "Easy".
const pasteLevel =
  /^(?:(?:super|very|really|quite|fairly|pretty)\s+)?(?:easy|simple|medium|moderate|intermediate|hard|difficult|advanced|beginners?|challenging|effortless|tricky|a (?:little|bit of) effort|more effort|a challenge)$/i;
/**
 * Several things said on one line, each as pasteOne reads it, or null when any piece of the
 * line says something else: "Prep 10 min | Cook 20 min | Serves 4", "Serves 4, takes 40
 * min", "Prep Time 15 mins Cook Time 30 mins Servings 6".
 */
function pasteSeveral(line, where) {
  if (line.length > 140) return null;
  const among = { ...where, several: true },
    all = (pieces) => {
      const some = pieces.map((piece) => piece.trim()).filter(Boolean);
      if (some.length < 2 || some.length > 6) return null;
      const said = some.map(
        (piece) =>
          pasteOne(piece, among) ||
          (pasteLevel.test(piece) ? { kind: 'other', label: 'Difficulty', value: piece } : null),
      );
      return said.every(Boolean) &&
        said.filter((one) => one.label || one.kind !== 'other').length > 1
        ? said
        : null;
    };
  const marked = all(line.split(/\s*[|•·∙‧;]\s*|\s+[–—-]\s+|\s+\/\s+/));
  if (marked) return marked;
  const listed = all(line.split(/\s*,\s*(?:and\s+)?|\s+and\s+/));
  if (listed) return listed;
  // Parted both ways at once: "from Priya - feeds 4, 50 mins all in".
  const mixed = all(line.split(/\s*[|•·∙‧;,]\s*(?:and\s+)?|\s+[–—-]\s+|\s+\/\s+|\s+and\s+/));
  if (mixed) return mixed;
  // With nothing between them, each begins where a label does.
  const words = line.split(' '),
    cuts = [];
  for (let at = 0; at < words.length;) {
    let n = Math.min(4, words.length - at);
    while (
      n > 0 &&
      !pasteKind(
        words
          .slice(at, at + n)
          .join(' ')
          .replace(/[:：]$/, ''),
      )
    )
      n--;
    // A label with nothing after it but another label is the end of what came before:
    // "Makes 12 servings".
    if (n && (at + n < words.length || !cuts.length)) {
      const after = words.slice(at + n, at + n + 1).join('');
      if (!cuts.length || !pasteKind(after.replace(/[:：]$/, '')) || /\d/.test(after))
        cuts.push(at);
    }
    at += n || 1;
  }
  if (cuts.length < 2 || cuts[0] !== 0) return null;
  return all(cuts.map((from, at) => words.slice(from, cuts[at + 1] ?? words.length).join(' ')));
}
/**
 * What a line says of the recipe as a card would: how many it serves, how long it takes,
 * whose it is. `next` is the line after it, where a label alone on its line keeps its
 * value; `where` says where the line stands: { top } above the recipe, { list } among the
 * ingredients, { method } among the steps, { begun } once there are steps, { first } for
 * the first line of the paste.
 *
 * Returns null when the line says none of that. Otherwise { takes } with how many lines
 * were read, and either { kind, label, value } for something said, with any others said on
 * the same line in { more }, or { gone: true } for a label, or a value, that came without
 * the other.
 */
function pasteSaid(line, next, where) {
  const one = pasteOne(line, where);
  if (one) {
    if (one.kind !== 'loose') return { ...one, takes: 1 };
    // A length of time alone: how long the recipe takes, where it stands above the recipe.
    // Among the steps it is a step, and in a list it is a value whose label was a picture.
    return where.top
      ? { ...one, takes: 1 }
      : where.method || where.begun
        ? null
        : { gone: true, takes: 1 };
  }
  const several = pasteSeveral(line, where);
  if (several) return { ...several[0], more: several.slice(1), takes: 1 };
  // A label alone on its line: its value is the next line, when that reads as one.
  if (!pasteKind(line) || pasteStop.test(line)) return null;
  const label = line,
    kind = pasteKind(line),
    worked = pasteWorked.test(pasteLow(line)),
    within = !!(where.list || where.method || where.begun),
    free = !!next && !pastePart(next) && !pasteKind(next) && !pastePages(next);
  if (pasteTimed(kind) || kind === 'serves') {
    const value =
      !free || next.length > 40
        ? ''
        : kind !== 'serves'
          ? pasteLength(next)
          : within
            ? /^\d+(?:\s*[-–]\s*\d+)?$/.test(next)
              ? next
              : ''
            : pasteFeeds(next);
    if (value && !(worked && within && kind !== 'serves')) return { kind, label, value, takes: 2 };
    // A word that also begins a step, or stands over part of a recipe, is that here.
    if (worked) return null;
    return where.top || where.list ? { gone: true, takes: 1 } : null;
  }
  if (!where.top) return kind === 'other' && where.list ? { gone: true, takes: 1 } : null;
  const few = free && pasteCount(next) <= 6 && !pasteStop.test(next);
  if (kind === 'other')
    return few ? { kind, label, value: next, takes: 2 } : { gone: true, takes: 1 };
  return few && !pasteAmount.test(next)
    ? { kind, label, value: next, takes: 2 }
    : { gone: true, takes: 1 };
}

// ---- Prices ---------------------------------------------------------------------------------
// A price: "$1.20", "$.45", "£2", "0,89 €", "15p", "20 cents". (Never a bare "c": 1 c is a cup.)
const pasteMoney = (() => {
  const one =
    '(?:(?:US|CA|AU|NZ)?[$£€¥₹]\\s?(?:\\d+(?:[.,]\\d{1,2})?|[.,]\\d{1,2})|\\d+(?:[.,]\\d{1,2})?\\s?(?:[€£¢]|(?:USD|CAD|AUD|GBP|EUR)\\b|(?:cents?|pence)\\b)|\\d{1,3}p\\b)';
  return (
    one +
    '(?:\\s?(?:[-–]|to)\\s?' +
    one +
    ')?(?:\\s?(?:each|ea\\b\\.?|per \\w+|\\/\\s?\\w+))?\\*{0,3}'
  );
})();
// What is left of a line that only said what something costs: "Total cost:", "Price per serving".
const pasteCost =
  /^(?:(?:total|estimated|est\.?|approx(?:imate)?\.?|recipe|ingredients?|overall)\s+)?(?:(?:cost|price|total|subtotal)s?)(?:\s+(?:per|of|for)\s+[\w ]{1,20})?\s*[:：=]?$/i;
// And what is left of a shop's line about its own price: "Fenn Card price", "Was", "Special
// offer".
const pastePriced =
  /^(?:(?:[\p{L}'’&-]+\s+){0,3}(?:prices?|offers?|deals?|savings?|discount|rrp)|(?:was|now|save|only|just|from)(?:\s+(?:only|just|now))?)\s*[:：=]?$/iu;
/**
 * An ingredient without what it costs: { text, taken } with how many prices were taken off.
 * The brackets a price stood in are tidied after it: "(minced, $0.12)" is "(minced)".
 */
function pasteWithoutPrices(line) {
  let taken = 0;
  const count = () => (taken++, '');
  let text = String(line)
    .replace(
      new RegExp(
        '\\(\\s*(?:(?:about|approx\\.?|around|est\\.?|roughly)\\s+|~\\s*)?' +
          pasteMoney +
          '\\s*\\)',
        'gi',
      ),
      count,
    )
    .replace(
      new RegExp(
        '(?:\\s*[,;:]|\\s+[-–—=@~]|\\s+(?:about|approx\\.?|around|costs?))?\\s*' + pasteMoney,
        'gi',
      ),
      count,
    );
  if (!taken) return { text: String(line), taken };
  // Brackets inside brackets, as a card writes a note beside a price, read as one note.
  let depth = 0,
    flat = '';
  for (const c of text) {
    if (c === '(' && ++depth > 1) {
      flat = flat.replace(/\s+$/, '');
      flat += /[,(]$/.test(flat) ? ' ' : ', ';
    } else if (c === ')' && depth > 0 && depth-- > 1) continue;
    else flat += c;
  }
  text = flat
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\(\s*[,;]\s*/g, '(')
    .replace(/\s*[,;]\s*\)/g, ')')
    .replace(/\s*\(\s*\)/g, '')
    .replace(/\s+([,;])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s,;:–—-]+$/, '')
    .trim();
  // A line that only said what the whole of it costs says nothing once the price is gone.
  return { text: pasteCost.test(text) || (taken > 0 && pastePriced.test(text)) ? '' : text, taken };
}

// ---- A name, where the paste gives none ------------------------------------------------------
// Words that praise a dish without naming it.
const pastePraise = new Set(
  'best easy easiest simple simplest quick quickest perfect favorite favourite delicious ultimate amazing awesome tasty yummy great good incredible wonderful fantastic famous popular foolproof fool-proof no-fail go-to new super really very most absolute absolutely only ever all-time totally truly seriously insanely'.split(
    ' ',
  ),
);
// Words that say what sort of recipe it is, or nothing at all: none of them is a dish.
const pasteSorts = new Set(
  'family weeknight dinner lunch breakfast brunch dessert snack appetizer side main entree course cuisine holiday summer winter fall autumn spring secret original copycat restaurant vegetarian vegan healthy keto paleo budget kid-friendly freezer comfort food meal dish recipe recipes this that it one way thing kind version day night week time whole classic basic traditional authentic everyday homemade promised requested full same following old real actual exact right entire written typed printed other usual proper official updated corrected final latest first second last next'.split(
    ' ',
  ),
);
// Words a name does not run through: where one of these stands, the name begins after it.
const pasteEdges = new Set(
  'please pls plz thanks thx asap btw lol this that these those the a an my our your his her their its is are was were be been am for to at by from as but if so than then when while who which what where why how make makes made making try tried love loved loves like liked likes share shared sharing need needs want wants have has had get gets got will would can could should may might must do does did here there you we i they he she not no all some any every each many much more such just also too asked promised mentioned'.split(
    ' ',
  ),
);
/**
 * The name of a recipe worked out from what is said of it, or ''. A page that gives no name
 * line still calls the recipe something: "This is the best homemade chili recipe" names a
 * homemade chili, and "Here is Nan's apple cake like I promised" an apple cake of Nan's.
 * `text` is everything that was pasted: a name of one word is only taken where the recipe
 * goes on to speak of the same thing.
 */
function pasteNameFrom(said, text) {
  const word = (w) => w.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ''),
    whole = norm(text),
    often = (name) => {
      const last = norm(name.split(' ').pop()).replace(/(?:'s|s)$/, '');
      return last.length > 2 && whole.split(last).length > 2;
    };
  // The words of a name, its praise taken off the front; '' when nothing of a dish is left.
  // `called` is for words the paste itself gives as what the recipe is called.
  const named = (words, called, plainly) => {
    const kept = words.map(word).filter(Boolean);
    while (kept.length && (pastePraise.has(norm(kept[0])) || /^(?:and|&|of|with)$/i.test(kept[0])))
      kept.shift();
    const last = norm(kept.at(-1) ?? '');
    if (!kept.length || kept.length > 6 || pasteSorts.has(last) || pastePraise.has(last)) return '';
    if (kept.some((w) => /\d/.test(w)) || kept.every((w) => pasteSorts.has(norm(w)))) return '';
    // A name someone's own keeps its capitals: "Grandpa Leif's chicken and dumplings".
    const name = pasteNamed(
      kept
        .map((w) =>
          /^\p{Lu}\p{Ll}/u.test(w) && !pasteSmall.has(w.toLowerCase()) ? w : w.toLowerCase(),
        )
        .join(' '),
    );
    return (called && (kept.length > 1 || plainly)) || often(name) ? name : '';
  };
  const sentences = said.flatMap(pasteSentences).map((s) => s.replace(/[.!?…:：]+["'”’)]*$/, '')),
    // "This is the flapjack recipe from school": what it is called, said in a word.
    intro =
      /^(?:(?:ok(?:ay)?|so|right|well|anyway|hi|hello|hey)\b[\s,!.]*)*(?:this is|here(?:['’]s| is)|it['’]s|that['’]s|below is|attached is)\b/i;
  // "…the best homemade chili recipe": the words before "recipe", back to where they begin.
  for (const sentence of sentences) {
    const words = sentence.split(' ');
    for (let at = 1; at < words.length; at++) {
      if (!/^recipe[,;:]?$/i.test(words[at])) continue;
      let from = at;
      while (
        from > 0 &&
        at - from < 7 &&
        !/[,;:()]$/.test(words[from - 1]) &&
        !pasteEdges.has(norm(word(words[from - 1])))
      )
        from--;
      const name = named(words.slice(from, at), from > 0, intro.test(sentence));
      if (name) return name;
    }
  }
  // "A recipe for…", "How to make…", "Here is…": the words after, as far as they go.
  for (const sentence of sentences) {
    const after =
        /\b(?:recipe for|how to make)\s+(.+)$/i.exec(sentence) ||
        /^(?:(?:ok(?:ay)?|so|right|well|anyway)[, ]+)?here(?:['’]s| is| are)\s+(.+)$/i.exec(
          sentence,
        ) ||
        // "here you go, the flatbreads".
        /^(?:(?:ok(?:ay)?|so|right|well|anyway)[, ]+)?here (?:you go|it is|goes|we go|they are)\s*[,:–—-]\s*(.+)$/i.exec(
          sentence,
        ),
      // "this is the sausage and bean stew mum makes", "ok the spritz from last night":
      // named by where it was had, or who makes it.
      known = after
        ? null
        : /^(?:(?:ok(?:ay)?|so|right|well|anyway|hi|hello|hey)\b[\s,!.]*)*(?:(?:this is|that['’]?s|it['’]?s)\s+)?(?:the|that|those)\s+(?=.*\s(?:makes|made|used to make|asked|wanted|told|promised|mentioned|from last|from the other|from (?:sun|mon|tues|wednes|thurs|fri|satur)day)\b)(.+)$/i.exec(
            sentence,
          );
    if (known) {
      const words = known[1].split(' ');
      let to = 0;
      while (to < words.length && to < 6 && !pasteEdges.has(norm(word(words[to])))) {
        to++;
        if (/[,;:()]$/.test(words[to - 1])) break;
      }
      // Whoever makes it is not part of what it is called: "…stew mum makes".
      if (to > 1 && pasteKin.has(norm(word(words[to - 1])))) to--;
      const name = named(words.slice(0, to), true, true);
      if (name) return name;
    }
    if (!after) continue;
    const words = after[1].split(' ');
    while (
      words.length &&
      /^(?:the|a|an|my|our|your|his|her|their|this|these|that|those)$/i.test(words[0])
    )
      words.shift();
    let to = 0;
    while (to < words.length && to < 6 && !pasteEdges.has(norm(word(words[to])))) {
      to++;
      if (/[,;:()]$/.test(words[to - 1])) break;
    }
    const name = named(words.slice(0, to), true);
    if (name) return name;
  }
  // "Chili is the ultimate comfort food": what a sentence is about.
  for (const sentence of sentences) {
    const about = /^((?:[\p{L}'’&-]+\s+){0,4}?[\p{L}'’&-]+)\s+(?:is|are)\s+\S/u.exec(sentence);
    if (!about) continue;
    const words = about[1].split(' ');
    while (words.length && /^(?:the|a|an|my|our|your|this|these)$/i.test(words[0])) words.shift();
    if (!words.length || words.length > 4 || words.some((w) => pasteEdges.has(norm(w)))) continue;
    const name = named(words);
    if (name) return name;
  }
  return '';
}

// ---- The parts, cleaned ----------------------------------------------------------------------
// A line that stands over part of what goes in, or part of the making: "Filling", "To serve".
const pasteMade =
    'sauce|filling|crust|base|toppings?|dressing|marinade|glaze|frosting|icing|dough|batter|garnish(?:es)?|seasoning|rub|vinaigrette|crumble|streusel|stuffing|brine|slaw|coating|breading|ganache|buttercream|meringue|crema|assembly|serving|pastry|sponge|cake|syrup|drizzle|salad|salsa|gravy|pickle|crumb|custard|caramel|broth|soup|dumplings|meatballs|patties|burgers|noodles|rice|pasta',
  pasteOver = new RegExp(
    '^(?:(?:for (?:the )?)?(?:' +
      pasteMade +
      '|spice (?:mix|blend|rub)|wet ingredients|dry ingredients|optional(?: toppings| garnish(?:es)?| add-ins| extras)?|add-ins|mix-ins|extras)|to (?:serve|finish|garnish|assemble|decorate|top))$',
  ),
  // Words written as a title that end in the name of something made: "Honey Glaze".
  pasteMakes = new RegExp('(?:^| )(?:' + pasteMade + ')$'),
  // What goes in with no amount to it, so often that a line ending in one is no heading.
  pasteStaples =
    /(?:^| )(?:salt|pepper|oil|water|spray|ice|butter|flour|sugar|milk|eggs?|cheese|garlic|onions?|lemons?|limes?|parsley|cilantro|coriander|basil|herbs)$/,
  // What is as often bought as made: a line of one of these stands over a part of the list
  // only where it looks it.
  pasteDishes =
    /^(?:rice|pasta|noodles|salad|soup|cake|broth|syrup|caramel|custard|salsa|gravy|pickle|dumplings|meatballs|patties|burgers|crumb|pastry|dough|stuffing|slaw)$/,
  // How something that goes in begins when it says no amount: by how it comes, or by where
  // it was bought. "Fresh basil leaves", "Soy sauce".
  pasteReady =
    /^(?:fresh(?:ly)?|dried|ground|flaky|kosher|coarse|sea|unsalted|salted|extra|plain|frozen|canned|tinned|jarred|bottled|chopped|grated|shredded|sliced|diced|minced|crushed|melted|softened|cooked|leftover|store[- ]bought|shop[- ]bought|ready[- ]made|prepared|some|more|any|your|a little|a few|plenty of|lots of)\b/,
  pasteBought =
    /^(?:soy|tamari|hot|fish|oyster|worcestershire|tomato|pasta|pizza|bbq|barbecue|chill?i|sweet chill?i|hoisin|teriyaki|enchilada|marinara|cranberry|apple|chicken|beef|vegetable|veggie|veg|bone|maple|golden|corn|simple|agave|puff|shortcrust|filo|phyllo|pie|white|brown|basmati|jasmine|wild|egg|rice|ramen|udon|soba|instant)\b/;
// An amount said in words: "a pinch of salt", "half an onion", "two eggs", "juice of 1 lemon".
const pasteWorded = new RegExp(
    '^(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half(?: an?| of an?| the)?|a few|a couple(?: of)?|several|plenty of|lots of)\\s+\\S|(?:an?|some|one|the)\\s+(?:(?:good|generous|big|small|large|little|tiny|heaped|scant|level)\\s+)?(?:bit|bunch|pinch|dash|handful|splash|knob|drizzle|squeeze|glug|sprinkle|sprinkling|grating|slug|dollop|spoonful|cup|mug|glass|tin|can|jar|packet|pack|package|bag|box|tub|block|stick|slice|clove|head|sprig|piece|thumb|drop|scoop|shot|double shot|tablespoon|teaspoon|tbsp|tsp|litre|liter|pint|quart|gallon|kilo|pound|ounce|bottle|carton|punnet|sachet|sheet|cube|rasher|fillet|wedge|ladle|loaf)(?:ful)?\\b|(?:(?:good|generous|big|small|large|little|heaped)\\s+)?(?:pinch|dash|handful|splash|knob|drizzle|squeeze|glug|sprinkle|sprinkling|grating|dollop|spoonful|bunch|sprig|slug|drop|double shot|shot)(?:es|s)? of \\S|(?:juice|zest|rind|peel|seeds|leaves)(?: and (?:juice|zest|rind))? (?:of|from) \\S)',
    'i',
  ),
  // "an onion", "a lemon, zested", "some butter": something that goes in, said shortly.
  pasteAnItem = /^(?:an?|some)\s+[\p{L}-]+(?:\s+[\p{L}-]+)?(?:,.*)?$/iu,
  // A number and a word that together say what kind of dish it is: "3 Bean Chili", "One Pot
  // Pasta", "30 Minute Meal". No amount of anything.
  pasteCompound =
    /^(?:(?:\d+|two|three|four|five|six|seven|eight|nine|ten)[- ](?:ingredient|minute|min|hour|layer|bean|cheese|step|alarm|grain|star|way|day|spice|veg|meat|egg|pepper|herb|berry|citrus|nut|seed|tier|pot|pan|bowl|dish|tray)|(?:1|one)[- ](?:pot|pan|bowl|skillet|dish|tray|ingredient|minute|hour|step))\b/i,
  // How a line that says what goes in tends to end: what it is for, or how it is made ready.
  pasteServed =
    /\b(?:to (?:serve|taste|garnish|finish|fill|top|decorate|dust|drizzle|glaze|coat|grease|fry|sprinkle|dip|brush|season)|for (?:garnish|serving|frying|greasing|dusting|drizzling|brushing|sprinkling|dipping|decorating|decoration|the (?:pan|tin|top|tray|dish))|as needed|as required|optional|if (?:you like|desired|using|needed|liked))\)?$/i,
  pastePrepped =
    /(?:,|\s[–-])\s*(?:[\p{L}-]+ly\s+)?(?:chopped|diced|minced|sliced|grated|melted|softened|beaten|drained|rinsed|peeled|crushed|divided|cubed|halved|quartered|shredded|trimmed|juiced|zested|toasted|cooked|thawed|defrosted|sifted|mashed|crumbled|torn|pitted|stoned|seeded|deseeded|cored|smashed|whisked|separated|packed|cooled|warmed|chilled|washed|scrubbed|picked|squeezed|ground)\b[^.!?]*$/iu;
/** Whether a line says an amount of something, in figures or in words. */
const pasteMeasured = (text) =>
  !pasteCompound.test(text) && (pasteGoesIn(text) || pasteWorded.test(text));
// How a line begins that is said about the recipe, and is no step of it.
const pasteNoteLike =
  /^(?:(?:notes?|tips?|nb|n\.b\.|p\.?s\.?|hint|variations?|optional|options?)\b\s*[:：–-]?|\*|\(|(?:i|we|my|our|mum|mom|mam|dad|gran|granny|grandma|nana|nan|kids|everyone|they|he|she|it|its|it['’]s|this|these|that|you|your)\b|(?:keeps|freezes|stores|lasts|reheats|doubles|halves|works|goes|tastes|best|great|good|nice|lovely|delicious|perfect|even better|also|sometimes|originally|can be|could be|should be|feel free|leftovers?)\b)/i;

/**
 * Whether a line says how the dish keeps, and so is said about the recipe even where it
 * begins as a step does: "Freeze well", "Store in an airtight tin", "The loaf keeps a week".
 * ("Keep warm" and "Freeze for 2 hours until firm" are steps.)
 */
function pasteKeeps(text) {
  const words = pasteLow(text).split(' '),
    at = words.findIndex((word) =>
      /^(?:keeps?|kept|freezes?|frozen|stores?|stored|lasts?|reheats?|refrigerate)$/.test(word),
    );
  if (at < 0 || at > 4) return false;
  // What stands before it is what keeps, and no step of its own: "Leftovers will".
  if (words.slice(0, at).some((word) => pasteVerbs.has(word) || word.endsWith(','))) return false;
  const said = words.slice(at).join(' ');
  return (
    /^stor/.test(said) ||
    /\b(?:well|nicely|beautifully|brilliantly|perfectly|fine|airtight)\b/.test(said) ||
    /\b(?:a|an|\d+|one|two|three|four|five|six|seven|several|few|couple|couple of)\s+(?:more\s+)?(?:days?|weeks?|months?)\b/.test(
      said,
    )
  );
}

/**
 * The ingredients of a paste as they are kept: a line each, with a heading where one stands
 * over the lines after it. `raw` is the lines found there ({ at, text, marked, line, gap }),
 * `site` whether the paste came from a website, `out(at, words)` is told each line left out
 * and `note(words, at)` each line that is a note, and `speaks(words)` says whether the method
 * speaks of them. Returns { lines, prices }.
 */
function pasteIngredients(raw, site, out, note, speaks) {
  let prices = 0;
  const lines = [];
  for (const one of raw) {
    const cleaned = pasteWithoutPrices(one.text);
    // A line that was only a price says nothing once it is gone: it is one of the page's
    // lines, and not a price beside an ingredient.
    if (cleaned.text) {
      prices += cleaned.taken;
      lines.push({ ...one, text: cleaned.text });
    } else if (cleaned.taken && !one.quiet) out(one.at, one.line);
  }
  // A list that came with its lines counted: "1. 2 cups flour", "2. 1 egg".
  const counts = lines.map((l) => /^(\d{1,2})\s*[.)]\s+\S/.exec(l.text)),
    counted = counts.filter(Boolean).map((count) => Number(count[1]));
  if (counted.length > 1 && counted.every((n, at) => n === at + 1))
    lines.forEach((l, at) => {
      if (counts[at]) l.text = l.text.replace(/^\d{1,2}\s*[.)]\s+/, '');
    });
  const goes = (l) => pasteMeasured(l.text),
    led = lines.filter(goes),
    share = (is) => led.filter(is).length / (led.length || 1),
    // A list where the ingredients are marked, one written all in capitals, one written in
    // small letters, where a line written as a title stands out, and one where every line
    // ends as a sentence does.
    ticked = lines.some((l) => pasteTick.test(l.line)),
    marks = led.length > 1 && share((l) => l.marked) >= 0.6,
    loud = led.length > 0 && share((l) => pasteLoud(l.text)) > 0.5,
    small =
      led.length > 1 &&
      share((l) => (l.text.match(/(?:^|[\s(])\p{Lu}\p{Ll}/gu) || []).length >= 2) <= 0.3,
    stops =
      lines.length > 2 && lines.filter((l) => pasteStop.test(l.text)).length >= lines.length * 0.6,
    gaps = lines.some((l, at) => at > 0 && l.gap),
    // Where nearly every line says how much, the one that says none is something else.
    careful =
      led.length > 3 &&
      lines.filter((l) => !goes(l) && !l.marked).length <=
        Math.max(2, Math.floor(lines.length / 6)),
    // Whether the list says outright that it has parts: "For the sauce", "Topping:".
    parts = lines.some((l) => /[:：]$/.test(l.text) || /^for the \S/i.test(l.text)),
    measures = new RegExp('^(?:' + pasteMeasure + ')$', 'i'),
    stems = (text) =>
      new Set(
        norm(text)
          .split(/[^a-z]+/)
          .filter((word) => word.length > 3 && !pasteSmall.has(word) && !measures.test(word))
          .map((word) => word.replace(/(?:es|s)$/, '')),
      ),
    // What a shop puts under each thing that goes in is what it sells: "2 tsp ground cumin"
    // and, under it, "Casa Alba Ground Cumin, 2 oz". A list never says a thing twice running.
    echo = (l, at) => {
      if (!site || at === 0 || goes(l) || l.marked || l.quiet || !goes(lines[at - 1])) return false;
      const above = stems(lines[at - 1].text);
      return [...stems(l.text)].some((word) => above.has(word));
    },
    sold = lines.filter(echo).length > 2,
    // And what a page sells it names again under its list: "Golden Acre Long Grain Rice",
    // written as a title, every word of it said already by a line with an amount.
    twice = (l, at) => {
      if (!site || goes(l) || l.marked || l.quiet || !pasteTitled(l.text)) return false;
      const said = [...stems(l.text)];
      return (
        said.length > 1 &&
        lines.some(
          (other, where) =>
            where !== at && goes(other) && said.every((word) => stems(other.text).has(word)),
        )
      );
    },
    // And what a page says again and again down its list is the page's.
    again = new Map();
  for (const l of lines)
    if (!goes(l)) again.set(pasteLow(l.text), (again.get(pasteLow(l.text)) || 0) + 1);
  // A few words with no amount to them, over a line that has one: the name of a part of the
  // recipe, or something that goes in.
  const might = (l, at) =>
    !goes(l) &&
    !l.marked &&
    pasteCount(l.text) <= 4 &&
    !/[,\d]/.test(l.text) &&
    !pasteStop.test(l.text) &&
    !!lines[at + 1] &&
    goes(lines[at + 1]);
  const kinds = lines.map((l, at) => {
    const text = l.text,
      low = pasteLow(text),
      next = lines[at + 1],
      count = pasteCount(text),
      // Whether an ingredient follows, for this line to stand over.
      over = !!next && (goes(next) || (marks && next.marked)),
      sentence = pasteStop.test(text) && count >= 9 && !stops,
      // What a line is when it is neither an ingredient nor a heading over one.
      spare = sentence ? 'note' : site ? 'left' : 'item';
    if (l.quiet) return 'head';
    if ((sold && echo(l, at)) || twice(l, at) || (site && !goes(l) && again.get(low) > 2))
      return 'left';
    // A whole line in brackets is said about the list: "(all at room temperature)".
    if (/^\([^()]*\)[.!]?$/.test(text) && !goes({ text: text.slice(1) })) return 'note';
    // What else is needed, and does not go in: "You will also need: a 1.5 litre dish".
    if (
      /^(?:you(?:['’]ll| will)? also need|(?:special )?equipment|tools|kit)\s*[:：]\s*\S/i.test(
        text,
      )
    )
      return 'note';
    if (goes(l)) return 'item';
    if (/[:：]$/.test(text)) return count <= 8 ? 'head' : 'item';
    if (/^for the \S/i.test(text) && count <= 5 && !pasteStop.test(text)) return 'head';
    // What is as often bought as made ("rice", "salsa") is over a part of the list only
    // where it looks it: first of all, set apart, shouted, or in a list that says it has parts.
    if (
      pasteOver.test(low) &&
      !!next &&
      !pasteStaples.test(low) &&
      (!pasteDishes.test(low) ||
        (over && (at === 0 || (gaps && l.gap) || pasteLoud(text) || parts)))
    )
      return 'head';
    if (pasteLoud(text) && !loud && count <= 8) {
      // Letters said one by one are something that goes in: MSG.
      if (count === 1 && text.length <= 4) return 'item';
      return over ? 'head' : speaks(text) ? 'item' : spare;
    }
    if ((ticked || (site && marks)) && !l.marked)
      return over && count <= 8 && !pasteStop.test(text) ? 'head' : spare;
    if (l.marked) return 'item';
    if (site && pastePicture.test(text)) return 'left';
    if (sentence || /^\*/.test(text)) return 'note';
    // Something that goes in, said with no amount: "Fresh basil leaves", "Crackers or
    // baguette slices", "Soy sauce", "rice".
    const plain =
      pasteReady.test(low) ||
      / or /.test(low) ||
      pasteDishes.test(low) ||
      (pasteMakes.test(low) && pasteBought.test(low));
    if (might(l, at) && !pasteStaples.test(low) && !plain) {
      const makes = pasteMakes.test(low);
      // Set apart from the lines above it, and not from those below.
      if (gaps && (l.gap || at === 0) && !next.gap) return 'head';
      // Written as a title among small letters: a heading, unless the method speaks of it
      // as it does of anything that goes in.
      if (small && (pasteTitled(text) || makes)) return speaks(text) && !makes ? 'item' : 'head';
      // Among lines that all say how much, one that says none and names something made.
      if (makes && careful) return 'head';
      return 'maybe';
    }
    // Written as a title among small letters, with nothing under it and no word of it in the
    // method: the page's, not the list's.
    if (
      site &&
      small &&
      pasteTitled(text) &&
      !pasteStaples.test(low) &&
      !plain &&
      !/ (?:and|&) /.test(low) &&
      !pasteServed.test(text) &&
      !speaks(text)
    )
      return 'left';
    return 'item';
  });
  // Where a list has parts with names, the few words over its first lines name the first.
  const parted = kinds.includes('head');
  kinds.forEach((kind, at) => {
    if (kind === 'maybe') kinds[at] = parted && at === 0 ? 'head' : 'item';
  });
  const made = [];
  lines.forEach((l, at) => {
    const kind = kinds[at];
    if (kind === 'left') out(l.at, l.line);
    else if (kind === 'note') note(l.text.replace(/^\*+\s*/, ''), l.at);
    else if (kind === 'item') made.push(l.text);
    else {
      // A heading with nothing under it is not one.
      const under = kinds.slice(at + 1).find((next) => next === 'item' || next === 'head');
      if (under === 'item') made.push(pasteHeading(l.text));
      else if (l.quiet) return;
      else if (site) out(l.at, l.line);
      else made.push(l.text);
    }
  });
  return { lines: made, prices };
}
// How a sentence begins that goes on about the step before it, and is no step of its own:
// "It will look curdled.", "The tin should be warm.", "Don't worry if it splits."
const pasteGoesOn = new Set(
  'it its this that these those they them there the a an you your youll youre youd i ive id im we weve wed my mine our ours he she dont do no not some any one which who and but or so because otherwise alternatively also however though although ideally hopefully personally honestly about around roughly approximately total makes serves enough perfect great good lovely delicious best even either each both all every most many much more less what how why where nothing everything anything something'.split(
    ' ',
  ),
);
/**
 * Whether a sentence of a method written as running prose begins a step of its own. A step
 * begins with what to do, whatever the word for it: "Mark into squares" is one as much as
 * "Cut into squares". What begins with the thing spoken of goes on about the step before.
 */
function pasteBeginsStep(sentence) {
  if (pasteVerbLed(sentence, true)) return true;
  const first = norm(String(sentence).trim().split(' ')[0] ?? '').replace(/[^a-z]/g, '');
  return !!first && !pasteGoesOn.has(first) && !pasteKin.has(first) && !/[^s]s$/.test(first);
}
/**
 * The method of a paste as it is kept: a step on each line, with a heading where one stands
 * over the steps after it. `site` is whether the paste came from a website, and `chatty`
 * whether whoever wrote it out talks to the reader, so that a goodbye at the end is no step.
 */
/**
 * Credits run together on one line, as a magazine sets them: "Recipe Odile Ferrant
 * Photograph Tam Whitlow". Returns { source } with whoever the recipe or its words are by
 * ('' where nobody is said to be), or null for any other line. Only a line that also says
 * whose pictures they are is read so.
 */
function pasteCredits(line) {
  const did =
      /^(?:recipes?|words|text|story|food|photograph(?:s|y|er)?|photos?|pictures?|images?|illustrations?|styling|stylist|props?|production)$/i,
    wrote = /^(?:recipes?|words|text|story)$/i,
    drew = /^(?:photograph(?:s|y|er)?|photos?|pictures?|images?|illustrations?)$/i,
    joins = /^(?:and|&)$/i,
    words = line.split(/\s+/).filter((word) => !/^[|•·∙‧/]$/.test(word)),
    credits = [];
  if (words.length < 6 || words.length > 24) return null;
  for (let at = 0; at < words.length;) {
    const what = [];
    while (
      at < words.length &&
      (did.test(words[at].replace(/[:：]$/, '')) || (what.length > 0 && joins.test(words[at])))
    )
      what.push(words[at++].replace(/[:：]$/, ''));
    if (!what.length || joins.test(what.at(-1))) return null;
    if (/^by$/i.test(words[at] ?? '')) at++;
    const who = [];
    while (
      at < words.length &&
      who.length < 4 &&
      /^\p{Lu}[\p{L}.'’-]*[,;]?$/u.test(words[at]) &&
      !did.test(words[at])
    ) {
      const word = words[at++];
      who.push(word.replace(/[,;]$/, ''));
      if (/[,;]$/.test(word)) break;
    }
    if (who.length < 2) return null;
    credits.push({ what, who: who.join(' ') });
  }
  if (credits.length < 2 || !credits.some((one) => one.what.some((word) => drew.test(word))))
    return null;
  const by = credits.find((one) => one.what.some((word) => wrote.test(word)))?.who ?? '';
  return { source: pasteLoud(by) ? pasteNamed(by) : by };
}
function pasteMethod(raw, site, out, chatty, note, yielded) {
  const lines = [];
  raw.forEach((one, index) => {
    if (one.quiet) return lines.push(one);
    // What a step says in passing about the page is taken out of it: "(see the video above)".
    const whole = one.text
        .replace(/\s*\(([^()]*)\)/g, (all, inside) =>
          pasteIsOfThePage(inside) ? (out(one.at, all.trim()), '') : all,
        )
        .trim(),
      last = index === raw.length - 1,
      // What a step says about the page, to the reader, or about fetching the ingredients,
      // is not a step.
      said = pasteSentences(whole),
      // "Makes 3 dozen." among the sentences of a step says how many, as a card would.
      saysMany =
        yielded && said.length > 1
          ? said.filter((s) => {
              const many =
                pasteCount(s) <= 6
                  ? pasteSaid(s.replace(/[.!]+$/, ''), '', { method: true, begun: true })
                  : null;
              if (
                !many ||
                many.kind !== 'serves' ||
                many.takes > 1 ||
                many.gone ||
                many.more ||
                many.kept
              )
                return false;
              yielded(many, one.at);
              return true;
            })
          : [],
      kept = said.filter(
        (s) =>
          !saysMany.includes(s) &&
          !pasteIsOfThePage(s) &&
          !pasteIsTalk(s, chatty || (last && said.length === 1)) &&
          !pasteGather.test(pasteLow(s)),
      );
    for (const s of said) if (!kept.includes(s) && !saysMany.includes(s)) out(one.at, s);
    if (!kept.length) return;
    let text = kept.length === said.length ? whole : kept.join(' ');
    if (pasteGatherFirst.test(text))
      text = text.replace(pasteGatherFirst, '').replace(/^\p{Ll}/u, (c) => c.toUpperCase());
    lines.push({ ...one, text });
  });
  // Among steps that are counted, a line with no number that stands directly under a step
  // and before the next number is more of that step: the column of a page ended a sentence
  // there.
  const fullStop = /[.!?]["'”’)]*$/;
  if (lines.filter((l) => l.numbered).length >= 2)
    for (let at = 1; at < lines.length - 1; at++) {
      const l = lines[at],
        step = lines[at - 1];
      if (
        !l.numbered &&
        !l.quiet &&
        !l.gap &&
        step.numbered &&
        !step.quiet &&
        fullStop.test(step.text) &&
        fullStop.test(l.text) &&
        !/^[^:：.!?]{2,30}[:：]\s/.test(l.text) &&
        !/^\p{Lu}[\p{Lu}'’&-]+\s/u.test(l.text) &&
        lines.slice(at + 1).some((n) => n.numbered)
      ) {
        lines.splice(at - 1, 2, { ...step, text: step.text + ' ' + l.text });
        at--;
      }
    }
  // A note begun with its label in capitals, as a magazine sets it: "GET AHEAD Braise up to
  // the end of step 3 a day ahead". The label is written as one: "Get ahead: Braise up to…".
  for (const [at, l] of lines.entries()) {
    const shout =
      l.numbered || l.quiet
        ? null
        : /^(\p{Lu}[\p{Lu}'’&-]*(?:\s+\p{Lu}[\p{Lu}'’&-]*){0,2})\s+(\p{Lu}\p{Ll}.*)$/u.exec(l.text);
    if (shout && shout[1].length >= 3 && pasteCount(shout[2]) >= 4 && !pasteMeasured(l.text))
      lines[at] = {
        ...l,
        text: shout[1][0] + shout[1].slice(1).toLowerCase() + ': ' + shout[2],
      };
  }
  // A method written as one solid paragraph, or two, is running prose: each sentence that
  // begins as a step does is a step, and one that does not goes with the step before it.
  // Where three lines or more are written as sentences, the lines are the steps already.
  // What a line of the method does: it begins as a step, or says how hot or how long.
  const works = (l) =>
      l.quiet ||
      l.numbered ||
      (pasteVerbLed(l.text, true) && !/^if you(?:r|['’]re)?\b/i.test(l.text)) ||
      pasteStepCue.test(l.text) ||
      pasteHeat.test(l.text) ||
      pasteTimeLed.test(l.text),
    // Where the lines after the steps begin that stand apart and do none of that: they are
    // said about the recipe, and a page did not break the steps there.
    after = (() => {
      let from = lines.length;
      while (from > 1 && !works(lines[from - 1])) from--;
      const apart = lines.findIndex((l, at) => at >= from && !!l.gap);
      return apart > 0 ? apart : lines.length;
    })(),
    told = (l) => (l.quiet ? 0 : pasteSentences(l.text).length),
    // Lines that a narrow page broke, standing together with no empty line between them
    // and each run to the edge: where one of them ends is the page's doing, and each
    // sentence is a step. (A line that stops short of the edge ends a paragraph of the
    // writer's, and then the paragraphs are the steps.)
    paged =
      lines.some((l) => l.folded) &&
      !lines.some((l, at) => at > 0 && at < after && l.gap) &&
      lines.every((l, at) => at >= after - 1 || l.flush),
    blocks = lines.filter((l) => !l.numbered && told(l) > (paged || lines.length === 1 ? 1 : 2)),
    within = blocks.reduce((sum, l) => sum + told(l), 0),
    prose =
      blocks.length > 0 &&
      !lines.some((l) => l.numbered) &&
      (paged ||
        (lines.filter((l) => !l.quiet && /[.!?…]["'”’)]*$/.test(l.text) && pasteCount(l.text) > 2)
          .length < 3 &&
          within * 2 >= lines.reduce((sum, l) => sum + told(l), 0)));
  if (prose)
    for (let at = lines.length - 1; at >= 0; at--) {
      if (!blocks.includes(lines[at])) continue;
      const steps = [];
      for (const s of pasteSentences(lines[at].text))
        if (steps.length && !pasteBeginsStep(s)) steps[steps.length - 1] += ' ' + s;
        else steps.push(s);
      // (Only the first of them stands after the empty line the paragraph stood after.)
      lines.splice(
        at,
        1,
        ...steps.map((text, n) => ({ ...lines[at], text, gap: n ? false : lines[at].gap })),
      );
    }
  // What stands after the last step and is no step. A few words that wish the reader well:
  // "Good appetite!" What says how it keeps: "Store in a tin for up to a week." And, after
  // steps that are counted, a line with no number that is said about the recipe: "Make it
  // veggie: leave out the bacon", "It is even better the next day". ("To serve: …" and "For
  // the icing: …" are still the making of it.)
  const counts = lines.filter((l) => l.numbered).length >= 2,
    making =
      /^(?:to (?:serve|finish|assemble|garnish|decorate|plate|top|fill|glaze|ice|frost|make|cook|bake|prepare)|for (?:the|serving|assembly)|serving|assembly|finishing|then|next|finally|meanwhile|lastly|first|second|third|step|day|stage|part)\b/i,
    warns =
      /^(?:do not|don['’]?t|never|always|make sure|be careful|careful|caution|warning|important|remember|note)\b/i,
    wish = (l) =>
      /^[^.?!\d]{2,30}!+$/.test(l.text) &&
      pasteCount(l.text) <= 3 &&
      !pasteVerbLed(l.text, true) &&
      !warns.test(l.text),
    aside = (l) => {
      if (pasteKeeps(l.text)) return true;
      const does = pasteVerbLed(l.text, true),
        wordy = pasteCount(l.text) > 2;
      if (!counts) return false;
      const led = /^([^:：.!?]{2,30})[:：]\s+(\S.*)$/.exec(l.text);
      if (led) return pasteCount(led[1]) <= 4 && pasteCount(led[2]) > 2 && !making.test(led[1]);
      if (!wordy || making.test(l.text)) return false;
      // Under counted steps, what does not begin as a step does is said about the recipe.
      // What does is a step still, unless it is set apart and speaks to the reader: "Wrap
      // it up and leave it a day if you can bear to."
      return does
        ? !!l.gap && pasteSpoken.test(l.text)
        : pasteNoteLike.test(l.text) || pasteSpoken.test(l.text) || /[.!?…]["'”’)]*$/.test(l.text);
    },
    asides = [];
  // Under steps that are not counted and stand one under the other, an empty line sets
  // something apart: lines after it that do not begin as a step does, and say neither how
  // hot nor how long, are said about the recipe. "If you're making it the night before,
  // keep the dressing separate", "P says rose harissa is nicer".
  // Under steps that are counted, a word or two set apart with no number is the name of
  // something else the paper goes on to: "Evaluation", "To drink". With nothing of a step
  // under it, it and what it stands over are kept with the notes; with nothing at all under
  // it, it is left out.
  if (note && counts) {
    const last = lines.findLastIndex((l) => l.numbered),
      over = lines.findIndex(
        (l, at) =>
          at > last &&
          !!l.gap &&
          !l.quiet &&
          pasteCount(l.text) <= 3 &&
          /^\p{Lu}/u.test(l.text) &&
          !/[.!?…,;]$/.test(l.text) &&
          !/\d/.test(l.text) &&
          !pasteVerbLed(l.text, true) &&
          !making.test(l.text) &&
          !pasteOver.test(pasteLow(l.text)),
      );
    if (over > 0 && lines.slice(over + 1).every((l) => !works(l))) {
      const [named, ...under] = lines.splice(over);
      if (under.length)
        asides.push({ ...named, text: pasteHeading(named.text), head: true }, ...under);
      else out(named.at, named.line);
    }
  }
  if (note && !counts) {
    let from = lines.length;
    while (from > 1 && !works(lines[from - 1])) from--;
    const tight = lines
        .slice(0, from)
        .some((l, at) => at > 0 && !l.gap && !l.quiet && !lines[at - 1].quiet),
      apart = lines.findIndex((l, at) => at >= from && !!l.gap);
    if (tight && apart > 0) asides.push(...lines.splice(apart));
  }
  while (lines.length > 1) {
    const l = lines.at(-1);
    if (l.quiet || l.numbered) break;
    if (wish(l)) out(l.at, l.line);
    else if (note && aside(l)) asides.unshift(l);
    else break;
    lines.pop();
  }
  for (const l of asides) note(l);
  const closed = /[.!?…:：)"”’]$/,
    times = new Map(),
    busy = (text) => pasteVerbLed(text, true) || pasteStepCue.test(text) || pasteCount(text) >= 8;
  for (const l of lines) if (!closed.test(l.text)) times.set(l.text, (times.get(l.text) || 0) + 1);
  // The same words under every picture say whose pictures they are.
  const again = (l) => site && times.get(l.text) > 1 && !busy(l.text) && !l.quiet,
    full = lines.filter((l) => pasteCount(l.text) >= 4 && !again(l) && !/^\p{Ll}/u.test(l.text)),
    // The lines that begin as a step does, or run as long as one.
    worked = full.filter((l) => pasteVerbLed(l.text, true) || pasteCount(l.text) >= 12),
    // Steps that are written as sentences, and steps written all in capitals.
    stopped =
      worked.length >= 2 &&
      worked.filter((l) => closed.test(l.text)).length >= worked.length * 0.75,
    loud = full.length > 0 && full.filter((l) => pasteLoud(l.text)).length > full.length / 2,
    // Steps that came with their numbers: a line without one is something else.
    numbers = lines.filter((l) => l.numbered).length >= 2,
    // A few open words with a whole step straight after them.
    brief = (l, at) =>
      !l.numbered &&
      !closed.test(l.text) &&
      pasteCount(l.text) <= 4 &&
      !pasteStepCue.test(l.text) &&
      !/\d/.test(l.text) &&
      !!lines[at + 1] &&
      closed.test(lines[at + 1].text) &&
      pasteCount(lines[at + 1].text) >= 3,
    // Several of them, each written as a heading is, where the steps are not counted.
    several =
      !(site && lines.some((l) => l.numbered)) &&
      lines.filter((l, at) => brief(l, at) && /^\p{Lu}/u.test(l.text)).length > 1;
  const kept = lines.map((l, at) => {
    const text = l.text,
      count = pasteCount(text),
      open = !closed.test(text),
      // Whether a step that is a sentence comes after this line.
      later = lines.slice(at + 1).some((n) => closed.test(n.text) && pasteCount(n.text) >= 3);
    let kind = 'step';
    if (l.quiet) kind = 'head';
    else if (again(l)) kind = 'left';
    else if (/[:：]$/.test(text) && count <= 8) kind = 'head';
    else if (/^for the \S/i.test(text) && count <= 5 && !pasteStop.test(text)) kind = 'head';
    else if (open && pasteOver.test(pasteLow(text))) kind = 'head';
    else if (l.numbered) kind = 'step';
    else if (pasteLoud(text) && !loud && count <= 8)
      // A warning shouts too: "DO NOT OPEN THE OVEN DOOR".
      kind = warns.test(text) || !later ? 'step' : 'head';
    else if (stopped && open) {
      // Among steps that are sentences, loose words are something else. A few of them
      // stand over the steps after them where there are several such ("Stovetop", "Slow
      // Cooker"), or where they are written as a title and say what is made or done ("Make
      // the Sauce"). They are a step when they begin as one, run as long as one, or say what
      // a step says. On a website anything else is a picture's caption, a credit, or the
      // page going on after the recipe.
      const led = pasteVerbLed(text, true),
        names = led || /^(?:for|to) /i.test(text) || pasteMakes.test(pasteLow(text));
      const few = brief(l, at);
      if (few && several && /^\p{Lu}/u.test(text)) kind = 'head';
      else if (pasteTitled(text))
        kind = names
          ? later
            ? 'head'
            : led || !site
              ? 'step'
              : 'left'
          : site
            ? 'left'
            : few
              ? 'head'
              : 'step';
      // Among numbered steps, a few words that say what is done stand over the next ones.
      else if (numbers && led && count <= 6 && !pasteStepCue.test(text))
        kind = later ? 'head' : site ? 'left' : 'step';
      else if (few && !led) kind = site ? 'left' : 'head';
      else kind = led || count >= 12 || pasteStepCue.test(text) || !site ? 'step' : 'left';
    }
    return { ...l, kind };
  });
  // Where one part of the steps has its name, a few words that stand the same way over the
  // next counted steps are the name of the next part, on a page as anywhere.
  if (site && kept.some((l) => l.kind === 'head' && !l.quiet))
    kept.forEach((l, at) => {
      if (
        l.kind === 'left' &&
        !again(l) &&
        brief(l, at) &&
        /^\p{Lu}/u.test(l.text) &&
        !/[:：]/.test(l.text) &&
        kept[at + 1].numbered
      )
        l.kind = 'head';
    });
  const made = [];
  kept.forEach((l, at) => {
    if (l.kind === 'left') out(l.at, l.line);
    else if (l.kind === 'step') made.push(l.text);
    else {
      const under = kept.slice(at + 1).find((n) => n.kind === 'step' || n.kind === 'head');
      if (under?.kind === 'step') made.push(pasteHeading(l.text));
      else if (l.quiet) return;
      else if (site) out(l.at, l.line);
      else made.push(l.text);
    }
  });
  return made;
}

// ---- A recipe, pasted -----------------------------------------------------------------------
// A number drawn as a little picture at the start of a line: a keycap, or a number in a ring.
const pasteRinged =
  /^\s*(?:((?:\d\uFE0F?\u20E3\s?)+)|(\u{1F51F})|([\u2460-\u2473\u2776-\u2793]))\uFE0F?\s*/u;
// When a message in a chat was sent, as an export of the chat writes it before each one:
// "[18/10, 17:42]", "18/10/2026, 17:42 -", "[5:42:10 PM]". (1) is the day, where it says.
const pasteStamp =
  '(\\[)?(?:(\\d{1,4}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?),?\\s+)?\\d{1,2}[:.]\\d{2}(?::\\d{2})?(?:\\s?[ap]\\.?m\\.?)?\\]?';
/**
 * A chat that was exported or copied whole, as only what one of its people wrote: whoever
 * wrote the most lines of it is whoever sent the recipe. Returns { text, sender, gone }, with
 * what the others said in 'gone', or null when the paste is no chat.
 */
function pasteChat(pasted) {
  const rows = String(pasted ?? '')
      .replace(/\r\n?/g, '\n')
      .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '')
      .split('\n'),
    said = new RegExp(
      '^\\s*' + pasteStamp + '\\s*(?:[-–—]\\s*)?([^:\\[\\]]{1,30}?):\\s+(\\S.*)$',
      'i',
    ),
    // What the chat itself says, with nobody's name to it: "Messages are encrypted".
    told = new RegExp('^\\s*' + pasteStamp + '\\s*(?:[-–—]\\s*)?\\S', 'i'),
    heads = rows.map((row) => said.exec(row)),
    stamped = heads.filter(Boolean);
  if (!stamped.length) return pasteTurns(rows);
  // A day or a bracket makes a stamp of it. A time alone does where someone speaks twice:
  // "9:00 - Feed the starter: 50 g flour" is a baker's plan for the day.
  const names = stamped.map((head) => head[3].trim().toLowerCase()),
    twice = names.some((name, at) => names.indexOf(name) !== at);
  if (!stamped.every((head) => head[1] || head[2]) && !(stamped.length > 1 && twice)) return null;
  const messages = [];
  let open = null;
  rows.forEach((row, at) => {
    const head = heads[at];
    if (head) messages.push((open = { sender: head[3].trim(), lines: [head[4]], rows: [row] }));
    else if (told.test(row) && /^\s*\[|\d[/.-]\d/.test(row)) {
      messages.push({ sender: '', lines: [], rows: [row] });
      open = null;
    } else if (open) {
      open.lines.push(row);
      open.rows.push(row);
    } else messages.push({ sender: null, lines: [row], rows: [row] });
  });
  const most = new Map();
  for (const one of messages)
    if (one.sender)
      most.set(one.sender, (most.get(one.sender) ?? 0) + one.lines.filter((l) => l.trim()).length);
  const sender = [...most].reduce((a, b) => (b[1] > a[1] ? b : a))[0],
    // What a chat puts where a picture or a sound was.
    none =
      /^<[^<>]{1,60}>$|^(?:image|video|audio|sticker|gif|document|media|photo|voice message) omitted$/i,
    kept = [],
    gone = [];
  for (const one of messages) {
    if (one.sender === null) kept.push(...one.lines);
    else if (one.sender === sender) {
      const lines = one.lines.filter((l) => !none.test(l.trim()));
      if (lines.some((l) => l.trim())) kept.push('', ...lines);
    } else gone.push(...one.rows.filter((row) => row.trim()));
  }
  return { text: kept.join('\n'), sender, gone };
}
/**
 * A conversation copied off a screen with no times to it: whoever spoke stands on a line of
 * their own over what they said, "Dani" and "You" by turns. It is one only where every part
 * of the paste begins with one of the same few names, so that a recipe with a heading said
 * twice is never taken for people talking. Returns what pasteChat does, or null.
 */
function pasteTurns(rows) {
  const texts = rows.map((row) => row.trim()),
    name = /^\p{Lu}[\p{L}'’.-]*(?: \p{Lu}[\p{L}'’.-]*){0,2}$/u,
    count = new Map();
  for (const text of texts)
    if (text.length <= 30 && name.test(text)) count.set(text, (count.get(text) ?? 0) + 1);
  const me = /^(?:you|me)$/i,
    people = new Set(
      [...count]
        .filter(
          ([who, n]) =>
            (n > 1 || me.test(who)) &&
            !pastePart(who) &&
            !pastePages(who) &&
            !pasteOver.test(pasteLow(who)),
        )
        .map(([who]) => who),
    ),
    heads = texts.map((text) => people.has(text)),
    first = texts.findIndex(Boolean);
  if (people.size < 2 || people.size > 6 || heads.filter(Boolean).length < 3 || !heads[first])
    return null;
  for (let at = first; at < texts.length; at++) {
    // Under a name, what they said; and whatever begins after an empty line is somebody's.
    if (heads[at] && (!texts[at + 1] || heads[at + 1])) return null;
    if (texts[at] && !texts[at - 1] && at > first && !heads[at]) return null;
  }
  const messages = [];
  texts.forEach((text, at) => {
    if (heads[at]) messages.push({ sender: text, lines: [] });
    else if (messages.length) messages.at(-1).lines.push(rows[at]);
  });
  const most = new Map();
  for (const one of messages)
    most.set(one.sender, (most.get(one.sender) ?? 0) + one.lines.filter((l) => l.trim()).length);
  // Someone in a chat only asks and answers: where everyone counts things out, the names
  // are the parts of one recipe ("Cake", "Buttercream").
  if (
    [...people].every((who) =>
      messages.some((one) => one.sender === who && one.lines.some((l) => pasteMeasured(l.trim()))),
    )
  )
    return null;
  const sender = [...most].reduce((a, b) => (b[1] > a[1] ? b : a))[0],
    kept = [],
    gone = [];
  for (const one of messages)
    if (one.sender === sender) kept.push('', ...one.lines);
    else gone.push(...one.lines.filter((l) => l.trim()));
  // "You" is whoever copied it, and no name to put to a recipe.
  return { text: kept.join('\n'), sender: me.test(sender) ? '' : sender, gone };
}
/**
 * A list said in one breath, as it is typed into a message: "2 cups flour, 1 tsp salt, 3
 * eggs", or after what leads in to it, "you need: 3 avocados, 1 lime, half a red onion".
 * Where three things or more each begin with an amount, each gets a line of its own, and
 * what is said of one of them stays with it ("1 onion, chopped"). Returns the lines, or null
 * where the line is no such list.
 */
function pasteRunOn(line) {
  const mark = pasteMark.exec(line)?.[0] ?? '',
    said = line.slice(mark.length);
  if (said.length > 400 || !/,\s/.test(said) || pasteNumber.test(line)) return null;
  const lead = /^(\D{1,80}?)[:：]\s+(?=\S)/.exec(said),
    rest = lead ? said.slice(lead[0].length) : said,
    pieces = [];
  if (lead) {
    const part = pastePart(lead[1] + ':');
    if (
      (part && part !== 'ingredients') ||
      /^(?:notes?|tips?|nb|n\.b\.|p\.?s\.?|hints?|variations?|optional|options?|substitutions?|swaps?|storage|to store|make ahead)\b/i.test(
        lead[1],
      )
    )
      return null;
  }
  // A comma inside brackets is part of one thing: "1 cup nuts (almonds, pecans)".
  let depth = 0,
    from = 0;
  for (let at = 0; at < rest.length; at++) {
    const c = rest[at];
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if ((c === ',' || c === ';') && !depth && rest[at + 1] === ' ') {
      pieces.push(rest.slice(from, at).trim());
      from = at + 1;
    }
  }
  pieces.push(rest.slice(from).trim());
  const things = [];
  for (const piece of pieces) {
    const one = piece.replace(/^(?:and|&)\s+/i, '');
    if (pasteMeasured(one) && /\p{L}{2}/u.test(one)) things.push(one);
    else if (things.length) things[things.length - 1] += ', ' + piece;
    else return null;
  }
  // The last of them comes after "and": "…half a pint of stock and a handful of parsley".
  const last = /^(.+?)\s+and\s+(.+)$/i.exec(things.at(-1) ?? '');
  if (
    last &&
    things.length > 2 &&
    pasteMeasured(last[1]) &&
    /\p{L}{2}/u.test(last[1]) &&
    /^(?:\d|(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half an?|a few|a couple of|some)\s)/i.test(
      last[2],
    ) &&
    pasteMeasured(last[2])
  )
    things.splice(-1, 1, last[1], last[2]);
  if (
    things.length < 3 ||
    pasteCount(things.at(-1)) > 8 ||
    // What a card says of the food, and how much it makes, is counted the same way.
    /^\d+\s*(?:kcal|calories|cals?)\b/i.test(things[0]) ||
    things.filter((one) =>
      /\b(?:fat|carbs?|carbohydrates?|protein|fib(?:re|er)|sodium|cholesterol|saturates)$/i.test(
        one,
      ),
    ).length > 1 ||
    pasteSaid(said, '', { top: true })
  )
    return null;
  return [...(lead ? [mark + lead[1].trim() + ':'] : []), ...things.map((one) => mark + one)];
}
/**
 * A recipe told in one breath, as it is spoken into a telephone or typed as one message:
 * "…Serves four. You need eight sausages, one onion, two tins of beans and a handful of
 * parsley. Brown the sausages…". What such a sentence says is needed is the list, a line to
 * each thing, and every other sentence gets a line as well. Where the words for a new line
 * were written down and not obeyed, they are one. Returns the lines, or null where the line
 * tells no recipe so.
 */
function pasteTold(line) {
  if (pasteCount(line) < 25 || line.length > 4000) return null;
  const need =
      /^(?:(?:and|so|then|ok(?:ay)?|right|first)[, ]+)*(?:you(?:['’]ll| will)? need|you(?:['’]ll| will) want|we need|i used?|it takes|ingredients(?: are)?|(?:what|all) you need is)\s*[:：,–-]?\s+(\S.*)$/i,
    rows = [];
  let listed = false;
  for (const part of line.split(/\s+new (?:line|paragraph)\s+(?=\p{Ll})/u)) {
    for (const sentence of pasteSentences(part)) {
      const needed = listed ? null : need.exec(sentence),
        things = needed ? pasteRunOn(needed[1].replace(/[.!]+$/, '')) : null;
      if (things) {
        rows.push(...things, '');
        listed = true;
      } else rows.push(sentence);
    }
  }
  return listed ? rows : null;
}
/**
 * A paste a line at a time, as it was written, without what only dresses it: the stars and
 * hashes a chat assistant writes its answers in, the little pictures of a caption, the rules
 * drawn round a heading, the tags a caption ends on. An empty string stands where the paste
 * left a line empty, since that is how a typed recipe sets its parts apart.
 *
 * Returns { typed, tags }: the lines, and the tags that were taken off the ends of them.
 */
function pasteWritten(pasted) {
  const tags = [],
    rows = [],
    rule = /^(?:[=\-_~.·•–—*#+]\s?){3,}$/,
    frame = '[=\\-_~–—•·*+|<>]+',
    // Whether a rule closes as it opened: "— … —", "<< … >>".
    mirrors = (open, close) =>
      close === open ||
      close ===
        [...open]
          .reverse()
          .map((c) => ({ '<': '>', '>': '<' })[c] ?? c)
          .join('');
  const clean = (words) => {
    let text = words
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^(?:>\s*)+/, '')
      .replace(/^#{1,6}\s+/, '');
    // A rule drawn under a name or between two parts says no more than an empty line does.
    if (rule.test(text)) return '';
    // "---------- Forwarded message ---------", "-----Original Message-----".
    if (/^[-=_*\s]*(?:begin )?(?:forwarded|original) message[-=_*\s:]*$/i.test(text))
      return 'Forwarded message';
    text = text
      .replace(/[*_]{2,}|`+/g, '')
      .replace(/\[([^\]]+)\]\((?:https?:\/\/|www\.)[^)\s]*\)/gi, '$1')
      .replace(/(^|[\s(])\*(?=\S)([^*]*\S)\*(?=$|[\s).,;:!?])/g, '$1$2')
      .replace(/(^|[\s(])_(?=\S)([^_]*\S)_(?=$|[\s).,;:!?])/g, '$1$2')
      .replace(pasteDressed, '')
      // What a page anyone can edit hangs on its headings and on its sentences: "[edit]",
      // "[edit | edit source]", "[1]", "[citation needed]".
      .replace(/\s*\[\s*edit(?: source)?(?:\s*\|\s*edit(?: source)?)?\s*\]\s*$/i, '')
      .replace(
        /(?<=[\p{L}\d.,;:!?)”"'’])\[(?:\d{1,3}|citation needed|note \d{1,2})\](?=$|[\s.,;:!?)])/giu,
        '',
      )
      .trim();
    // "Crispy noodles #noodles #easydinner": the tags are the caption's, not the line's.
    // (Found from the end of the line: a long line is not gone through once for every word.)
    const tail = /\s+((?:#\p{L}[\p{L}\d_]*\s*)+)$/u.exec(text),
      tagged =
        tail && /[\p{L}\d]/u.test(text.slice(0, tail.index))
          ? [text, text.slice(0, tail.index), tail[1]]
          : null;
    if (tagged && !/^(?:[#@]\S+\s*)+$/.test(tagged[1]) && !pasteIsOfThePage(tagged[1])) {
      tags.push(tagged[2].trim());
      text = tagged[1].replace(pasteDressed, '').trim();
    }
    // "— INGREDIENTS —", "=== Sauce ===": a heading with a rule drawn either side of it.
    const framed = new RegExp('^(' + frame + ')\\s*(\\S.*?)\\s*(' + frame + ')$').exec(text);
    if (framed && /\p{L}/u.test(framed[2]) && mirrors(framed[1], framed[3])) {
      const inner = framed[2];
      if (pastePart(inner)) text = inner;
      else if (
        (framed[1].length > 1 && framed[3].length > 1) ||
        (pasteLoud(inner) && pasteCount(inner) <= 5 && !pasteAmount.test(inner))
      )
        text = inner.replace(/\s*[:：]$/, '') + ':';
    }
    return text;
  };
  let indent = 0,
    across = 0;
  const all = String(pasted ?? '')
      .replace(/\r\n?/g, '\n')
      .replace(/[\u00a0\u2007\u202f]/g, ' ')
      .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '')
      // A hyphen a page only shows where it breaks a word says, at the end of a line, that
      // the word goes on. Anywhere else it says nothing.
      .replace(/\u00ad[ \t]*(?=\n)/g, '\u0001')
      .replace(/\u00ad/g, '')
      .replace(/\u0001/g, '\u00ad')
      .replace(/(\d)\u2044(\d)/g, '$1/$2')
      .split('\n'),
    // A tab stands between the cells of a table, as a spreadsheet is copied: each of its
    // rows is a line, and a cell left empty sets nothing in.
    table = all.filter((row) => /\S\t+\S/.test(row)).length > 1,
    column =
      /^(?:qty|quantity|amount|amt|how much|unit|units|measure|measurement|ingredients?|items?|what|steps?|no\.?|#|what to do|instructions?|method|directions?|description|notes?|comments?)$/i;
  // What a reader for books puts round what is copied out of one: under it "Excerpt From",
  // the name of the book, whoever wrote it and a word about copying; round it, quotation
  // marks. Or, on one line under it, whose book, its name and where in it.
  let book = '';
  const cited = all.findIndex((row) => /^\s*excerpt from\s*[:：]?\s*$/i.test(row)),
    credits = [];
  if (cited >= 0)
    for (const row of all.slice(cited + 1)) {
      const said = row.trim();
      if (!said || /^this material may be protected by copyright\.?$/i.test(said)) continue;
      credits.push(said);
    }
  const imprint = credits.filter(
    (said) => !/^(?:https?:\/\/|www\.)\S+$/i.test(said) && !pasteDomain.test(said),
  );
  if (cited >= 0 && credits.length <= 3 && imprint.length && imprint.length <= 2) {
    book = imprint.join(', ');
    all.length = cited;
  }
  const closes = all.findLastIndex((row) => row.trim()),
    kindle =
      closes >= 0
        ? /^(.{2,80}?)\. (.{2,120}?) \((?:pp?\.|pages?|(?:kindle )?loc(?:ation)?s?\.?) ?[\d,\s–-]+\)\. (?:.{1,80}\. )?Kindle Edition\.?$/i.exec(
            all[closes].trim(),
          )
        : null;
  if (!book && kindle) {
    const [family, given] = kindle[1].split(/,\s*/);
    book = kindle[2] + ', ' + (given ? given + ' ' + family : kindle[1]);
    all.length = closes;
  }
  if (book) {
    const opens = all.findIndex((row) => row.trim()),
      shut = all.findLastIndex((row) => row.trim());
    if (opens >= 0 && /^\s*[“"]/.test(all[opens]) && /[”"]\s*$/.test(all[shut])) {
      all[opens] = all[opens].replace(/^\s*[“"]/, '');
      all[shut] = all[shut].replace(/[”"]\s*$/, '');
    }
  }
  // A list typed in two columns, or three: on each row an ingredient and, a wide gap further
  // on, another. It reads down the first column and then down the next.
  const inCells = (row) =>
      (row ?? '')
        .replace(/\t/g, '    ')
        .trim()
        .split(/ {3,}/)
        .map((cell) => cell.trim())
        .filter(Boolean),
    anItem = (cell) =>
      cell.length <= 60 &&
      !/[.!?:：]$/.test(cell) &&
      pasteAmount.test(cell) &&
      !pasteOnlyAmount.test(cell),
    aWord = (cell) => cell.length <= 40 && !/[.!?:：]$/.test(cell) && !pasteKind(cell);
  for (let at = 0; at < all.length; at++) {
    const width = inCells(all[at]).length;
    if (width < 2 || width > 3) continue;
    let to = at;
    while (to < all.length) {
      const cells = inCells(all[to]);
      if (cells.length !== width || !anItem(cells[0]) || !cells.slice(1).every(aWord)) break;
      to++;
    }
    const grid = all.slice(at, to).map(inCells);
    if (grid.filter((cells) => cells.every(anItem)).length < 2) continue;
    // The last row of such a list may have its first column only.
    const odd = inCells(all[to]);
    if (odd.length === 1 && anItem(odd[0])) {
      grid.push(odd);
      to++;
    }
    const down = [];
    for (let nth = 0; nth < width; nth++)
      for (const cells of grid) if (cells[nth]) down.push(cells[nth]);
    all.splice(at, to - at, ...down);
    at += down.length - 1;
  }
  const banners = [],
    forms = [];
  for (const [nth, row] of all.entries()) {
    const cells = table && row.includes('\t'),
      raw = (cells ? row.trim() : row).replace(/\t/g, '    ');
    if (!raw.trim()) {
      rows.push('');
      continue;
    }
    // How wide the page was: the longest line as it was written.
    if (!/https?:|www\./i.test(raw)) across = Math.max(across, raw.trimEnd().length);
    // A line set in from the one before it, and going on in small letters, is the end of it:
    // a book sets the second line of an ingredient in.
    const lead = /^ */.exec(raw)[0].length,
      hangs = lead >= indent + 2 && /^ +\p{Ll}/u.test(raw) && !!rows.at(-1);
    // A line set in a little, that begins a sentence after one that ended, begins a
    // paragraph as a book sets one: an empty line would say the same.
    const lastRow = rows.at(-1) ?? '';
    if (
      lead >= indent + 2 &&
      lead <= indent + 6 &&
      /^ +\p{Lu}[\p{Ll} ]/u.test(raw) &&
      raw.trim().length >= 40 &&
      /[.!?]["'”’)]*$/.test(lastRow) &&
      !pasteNumber.test(lastRow) &&
      !pasteMark.test(lastRow)
    )
      rows.push('');
    if (!hangs) indent = lead;
    const counted = raw
      .replace(pasteRinged, (all, keys, ten, ring) => {
        const code = ring ? ring.codePointAt(0) : 0;
        return (
          (keys
            ? keys.replace(/\D/g, '')
            : ten
              ? 10
              : code < 0x2474
                ? code - 0x245f
                : ((code - 0x2776) % 10) + 1) + '. '
        );
      })
      .replace(/^(\s*[^\p{L}\d\s])\uFE0F/u, '$1');
    // (A blank nobody wrote on says nothing, and neither does its label: "Prep time: ____".
    // A blank in the middle of what is said makes it a line of a form.)
    const pieces = [],
      holed = [];
    for (const one of counted.trim().split(/ {3,}/)) {
      const piece = clean(one),
        hole = /_{4,}/.test(one);
      if (!piece || (hole && /[:：]$/.test(piece) && !pastePart(piece) && pasteCount(piece) <= 4))
        continue;
      pieces.push(piece);
      holed.push(hole);
    }
    if (!pieces.length) {
      rows.push('');
      continue;
    }
    // A table's row of column names says only what stands under it.
    if (cells && pieces.length > 1 && pieces.every((piece) => column.test(piece))) {
      const names = pieces.join(' ').toLowerCase(),
        over = /ingredient|item/.test(names)
          ? 'Ingredients'
          : /step|instruction|method|direction|what to do/.test(names)
            ? 'Method'
            : '';
      rows.push(over && pastePart(rows.findLast(Boolean) ?? '') !== pastePart(over) ? over : '');
      continue;
    }
    // A heading with what stands under it in the cell beside it: "Notes", and a note.
    if (
      pieces.length === 2 &&
      /^(?:ingredients|method|notes)$/.test(pastePart(pieces[0])) &&
      !pasteKind(pieces[0]) &&
      pasteCount(pieces[1]) > 2
    ) {
      rows.push(...pieces);
      continue;
    }
    // Words set side by side with a wide gap between them: a label and its value are one
    // thing said, a card's details are a line each, and anything else is one line's words.
    const said = [],
      form = [];
    for (let at = 0; at < pieces.length; at++)
      if (at + 1 < pieces.length && pasteKind(pieces[at]) && !/\d/.test(pieces[at])) {
        form.push(holed[at] || holed[at + 1]);
        said.push(pieces[at].replace(/\s*[:：]$/, '') + ': ' + pieces[++at]);
      } else {
        form.push(holed[at]);
        said.push(pieces[at]);
      }
    const apart =
        said.length > 1 &&
        said.slice(1).every((piece) => !!pasteOne(piece, { top: true, several: true })),
      texts = apart ? said : [said.join(' ')];
    // A blank to write on makes a line part of a form: "Name: ______", "What went well? ____".
    if (apart) forms.push(...said.filter((piece, n) => form[n]));
    else if (form.some(Boolean)) forms.push(...texts);
    // What a page prints over itself, its words set far apart: "Cakes & Breads      57", "Year
    // 8 Food Technology      Practical 6". No line of a recipe, though it may be all there
    // is to call one by. A number alone in it is the page's.
    const leaf = said.findIndex((piece) => /^\d{1,4}$/.test(piece)),
      words = said.filter((piece, at) => at !== leaf),
      topped =
        !hangs &&
        !apart &&
        said.length > 1 &&
        said.length <= 3 &&
        words.length > 0 &&
        !(all[nth + 1] ?? '').trim() &&
        (!rows.some(Boolean) || (leaf >= 0 && !rows.at(-1))) &&
        words.every(
          (piece) =>
            pasteCount(piece) <= 6 &&
            /\p{L}{2}/u.test(piece) &&
            !/[.!?,;:：]$/.test(piece) &&
            !pasteAmount.test(piece) &&
            !pastePart(piece) &&
            !pasteKind(piece) &&
            !pasteOne(piece, { top: true, several: true }),
        );
    if (topped) {
      banners.push(said.join(' '));
      rows.push(said.join(' '));
    } else if (hangs) rows[rows.length - 1] += ' ' + texts.join(' ');
    else rows.push(...texts);
  }
  // "Ingredients -", "Meat sauce –", "Notes-": a heading with a dash where its colon would
  // be. It is one where it names a part of a recipe, or where a list begins under it. (The
  // first line is the name of the dish, however it ends.)
  const begins = rows.findIndex(Boolean);
  for (let at = begins + 1; at < rows.length; at++) {
    const dashed = /^(\p{L}[^.!?,;:()\d]*?)\s*[-–—]$/u.exec(rows[at]);
    if (!dashed || pasteCount(dashed[1]) > 4) continue;
    const name = dashed[1].trim(),
      low = pasteLow(name),
      next = rows.slice(at + 1).find(Boolean) ?? '';
    if (
      pastePart(name) ||
      pasteOver.test(low) ||
      pasteMakes.test(low) ||
      /^for the \S/i.test(name) ||
      ((pasteMark.test(next) ||
        pasteNumber.test(next) ||
        pasteAmount.test(next.replace(pasteMark, ''))) &&
        !pasteVerbLed(name, true))
    )
      rows[at] = name + ':';
  }
  // Where nearly every line has an empty one after it, an empty line sets nothing apart:
  // only two of them do.
  const content = [];
  let blanks = 0;
  for (const row of rows)
    if (!row) blanks++;
    else {
      content.push({ text: row, blanks: content.length ? blanks : 0 });
      blanks = 0;
    }
  const spaced =
    content.length > 3 &&
    content.filter((one) => one.blanks > 0).length >= (content.length - 1) * 0.6;
  let typed = [];
  for (const one of content) {
    if (one.blanks > (spaced ? 1 : 0)) typed.push('');
    typed.push(one.text);
  }
  // "Method: Mix it all together" is a heading and the first line under it, and so is
  // "INGREDIENTS – SERVES 4". ("Method: Stovetop" and "Preparation: 20 minutes" are a card's.)
  typed = typed.flatMap((line) => {
    const led =
      /^(ingredients?|method|directions?|instructions?|notes|tips|steps|preparation)\s*(?:[:：]\s+|\s[–—-]\s+|\s\|\s+)(\S.*)$/i.exec(
        line,
      );
    return led && !(/^method$/i.test(led[1]) && pasteCount(led[2]) <= 2) && !pasteLength(led[2])
      ? [led[1], led[2]]
      : [line];
  });
  // Steps counted with a bare number, as a book prints them: "1 Heat the oven", "2 Melt the
  // butter". They are told from "1 Egg" by running 1, 2, 3 and beginning as steps do.
  const counts = (line) => /^(\d{1,2})\s+(\p{Lu}(?:\p{Ll}|\s).*)$/u.exec(line);
  if (typed.filter((line) => counts(line) && pasteVerbLed(counts(line)[2])).length > 1) {
    const found = [];
    typed.forEach((line, at) => {
      const count = counts(line);
      if (
        count &&
        Number(count[1]) === found.length + 1 &&
        (pasteVerbLed(count[2]) || pasteCount(count[2]) >= 5)
      )
        found.push(at);
    });
    if (found.filter((at) => pasteVerbLed(counts(typed[at])[2])).length > 1)
      for (const at of found) typed[at] = typed[at].replace(/^(\d{1,2})\s+/, '$1. ');
  }
  // Amounts given for two sizes of the same recipe, as a meal kit prints them: "2 | 4
  // chicken breasts", "15 g | 30 g rose harissa paste". Where a list is written so, the
  // first of each is kept, and the line that says what the sizes are says how many the
  // first is for: "Amounts for 2 | 4 people".
  const eachSize = '(?:' + amountSource + ')(?:\\s?(?:' + pasteMeasure + ')(?!\\p{L}))?',
    twoSizes = new RegExp(
      '^(' + eachSize + ')(?:\\s*\\|\\s*' + eachSize + '){1,2}\\s+(\\S.*)$',
      'iu',
    );
  let sizes = '';
  if (typed.filter((line) => twoSizes.test(line.replace(pasteMark, ''))).length >= 3) {
    typed = typed.map((line) => {
      const mark = pasteMark.exec(line)?.[0] ?? '',
        two = twoSizes.exec(line.slice(mark.length));
      return two ? mark + two[1] + ' ' + two[2] : line;
    });
    for (const line of typed) {
      const many =
        /^(?:(?:amounts?|quantities|ingredients|servings?|serves|portions)\s+)?(?:for\s+)?(\d{1,2})\s*\|\s*\d{1,2}(?:\s*\|\s*\d{1,2})?(?:\s+(?:people|persons|servings|portions))?$/i.exec(
          line,
        );
      if (many) {
        sizes ||= many[1];
        forms.push(line);
      }
    }
  }
  // A recipe told in one breath has no list of its own.
  if (typed.filter((line) => line && pasteMeasured(line.replace(pasteMark, ''))).length < 2)
    typed = typed.flatMap((line) => (line ? pasteTold(line) : null) ?? [line]);
  // Under "Method" or "Notes", a line that counts things off is a sentence of theirs.
  let under = '';
  typed = typed.flatMap((line) => {
    under = (line && pastePart(line)) || under;
    return (
      (line && !/^(?:method|notes|named|skip)$/.test(under) ? pasteRunOn(line) : null) ?? [line]
    );
  });
  return { typed, tags, across, banners, forms, book, sizes };
}
/**
 * The lines of a paste as they were written, where a narrow page broke them up: a recipe out
 * of a book, a photograph or an e-mail comes in pieces. A piece goes back with the one before
 * it when that one could not have ended where it does (an open bracket, "and", "roughly"),
 * or when it ran to the edge of its page and the piece begins in small letters, with a
 * number and what it counts ("20 minutes."), or with a name in the middle of a sentence. The
 * edge is only believed of a paste that looks like one: no line longer than a page is wide,
 * lines that begin with capitals wherever the one before had ended, and more than one line
 * broken. A word the page broke in two with a hyphen is one word again ("caramel-" and
 * "ised"), and keeps the hyphen only where it is the word's own ("heavy-" and "based").
 * Nothing is joined across an empty line.
 *
 * Returns { typed, folded, flush }: the lines, for each whether it was put together from
 * pieces, and whether it ran to the edge of its page with the next line straight after it.
 */
// Words that take a hyphen and another word after them, in a kitchen: "self-raising".
const pasteJoinsOn =
    /^(?:self|non|semi|well|half|extra|heavy|deep|slow|quick|low|high|full|bite|room|sugar|fat|gluten|dairy|ready|store|shop|medium|large|small|thick|thin|fine|light|dark|golden|hard|soft|hot|cold|dry|double|single|triple|one|two|three|four|five|stir|oven|air|home|ice|bone|skin)$/,
  // Words that come after one: "heavy-based", "bite-sized".
  pasteJoinedOn =
    /^(?:based|free|style|sized?|shaped|proof|safe|bottomed|flavou?red|colou?red|fried|cooked|roasted|dried|boiled|baked|smoked|cured|fed|raising|rising|purpose|quality|grain|range|fat|salt|sodium|strength|minute|hour|assisted|forced|virgin|fashioned)$/,
  // Words a writer goes on with after a dash, and the few that end in one of them.
  pasteGoesOnWith =
    /^(?:the|and|or|but|then|one|two|to|in|on|at|for|with|until|about|if|it|is|as|so|not|just|use|add|mix|stir|you|your|this|that|they|them|these|those|when|while|which|what|all|any|each|both|some|more|most|very|also|only|even|etc)$/,
  pasteShut =
    /^(?:into|onto|unto|upon|within|without|anyone|someone|everyone|somewhat|overall|anymore|furthermore|evermore|cannot|whereas|meanwhile|roundabout|wholesome|handsome|awesome|almost|utmost|topmost|foremost)$/,
  // What only ends a word: the page broke it before its ending.
  pasteEnding =
    /^(?:ers?|est|ly|ings?|ed|fuls?|ness|less|ments?|ish|en|ened|ening|ery|ies|ier|iest|tions?|sions?|tures?|able|ible|ous|ive|al|ally|ity|ated?|i[sz]ed?|i[sz]ing)$/;
function pasteUnwrapped(typed, across) {
  const small = (line) => /^\p{Ll}/u.test(line),
    ends = (line) => /[.!?…:：;]["'”’)]*$/.test(line),
    open = (line) => (line.match(/\(/g) || []).length > (line.match(/\)/g) || []).length,
    plain = (line) => !!line && !pastePart(line) && !pasteKind(line),
    fits = (line, before) =>
      !!before && !pasteMark.test(line) && !pasteNumber.test(line) && plain(line) && plain(before),
    // A step counted with a bare number is no line of a list: "1 Chop the tomatoes".
    stepped = (line) =>
      /^\d{1,2}\s+\p{Lu}\p{Ll}/u.test(line) && pasteVerbLed(line.replace(/^\d{1,2}\s+/, ''), true),
    // How long, said where a sentence goes on, is no line of a list either: "1½ hours until
    // thick, stirring".
    timed =
      /^(?:\d[\d.,/]*\s?[½⅓⅔¼¾⅛⅜⅝⅞]?|[½⅓⅔¼¾⅛⅜⅝⅞])(?:\s?(?:[-–]|to|or)\s?\d[\d.,/]*)?\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?)\b/i,
    listed = (line) =>
      pasteAmount.test(line.replace(pasteMark, '')) && !stepped(line) && !timed.test(line),
    // Words no line ends on, whatever the next one begins with.
    hangs =
      /(?: and| or| the| until| till| an| a| your| its| their| than| as| if| while| but| plus| per| &)$/,
    // (Only the end of the line is looked at first: a line that goes on and on is joined
    // a piece at a time, and is not read through again for every piece.)
    hung = (before) => {
      const end = before.slice(-12);
      return hangs.test(end) || (hangs.test(end.toLowerCase()) && pasteLoud(before));
    },
    cut = (before) =>
      open(before) ||
      hung(before) ||
      // Words a sentence may end on, and a line of a recipe does not.
      /(?: of| with| into)$/.test(before) ||
      /\s[–—-]$/.test(before) ||
      (/,$/.test(before) && before.length >= 40) ||
      // "2 oz walnuts, roughly" has still to say what is done to them.
      /(?:[,;(]|\s[–—-]|\b(?:and|or|then))\s*(?:very |really |quite )?(?!(?:curly|crumbly|bubbly|oily|early|jelly|belly|chilly|family|lovely|only|july|italy)$)\p{L}{3,}ly$/iu.test(
        before,
      ),
    // The word a page had to find room for: a number stays with what it counts.
    word = (line) =>
      line
        .split(' ')
        .slice(0, /^\d/.test(line) ? 2 : 1)
        .join(' '),
    // How wide the page was: a line broken by it ran most of the way across.
    sheet = Math.min(
      100,
      across ||
        Math.max(
          0,
          ...typed.filter((line) => !/https?:|www\./i.test(line)).map((line) => line.length),
        ),
    ),
    // The lines a page broke in the middle of a sentence that a later line ends: each ran
    // to the edge of its column. Where the longest of them is far shorter than the longest
    // line of all, the page had a narrow column, and a thing or two set wider than it: its
    // name across the top, an advertisement.
    snapped = typed.flatMap((line, at) => {
      const next = typed[at + 1];
      if (!line || !next || ends(line) || listed(line) || !small(next) || !fits(next, line))
        return [];
      for (let to = at + 1; to < typed.length && to <= at + 8 && typed[to]; to++) {
        if (!fits(typed[to], typed[to - 1]) || !/^[\p{Ll}\d]/u.test(typed[to])) return [];
        if (ends(typed[to])) return [at];
      }
      return [];
    }),
    strip = Math.max(0, ...snapped.map((at) => typed[at].length)),
    slim =
      snapped.length >= 3 &&
      sheet > strip * 1.25 &&
      typed.filter((line) => line.length > strip * 1.15 && !/https?:|www\./i.test(line)).length <=
        2 &&
      snapped.filter((at) => typed[at].length + 1 + word(typed[at + 1]).length > strip * 0.88)
        .length >=
        snapped.length * 0.8,
    wide = slim ? strip : sheet,
    // A line broken by its page had no room for the word that begins the next. 'tail' is
    // how long the last of its pieces was.
    edge = (tail, before, line) =>
      tail >= Math.min(30, wide * (slim ? 0.7 : 0.75)) &&
      tail + 1 + word(line).length > wide * 0.88 &&
      !ends(before) &&
      !listed(before),
    // What a sentence says in passing, begun with its number: "20 minutes.", "5 cm apart".
    passing =
      /^(?:\d[\d.,/]*\s?[½⅓⅔¼¾⅛⅜⅝⅞]?|[½⅓⅔¼¾⅛⅜⅝⅞])(?:\s?(?:[-–]|to|or)\s?\d[\d.,/]*)?\s*(?:°|º|degrees\b|seconds?\b|secs?\b|minutes?\b|mins?\b|hours?\b|hrs?\b|days?\b|weeks?\b|months?\b|cm\b|mm\b|inch(?:es)?\b|times\b|more\b)/i,
    // Words that ask for a number after them: "cook for about", "bake at".
    asks =
      /(?: for| to| at| about| in| after| every| another| under| over| within| around| roughly| approximately| nearly| almost| least| most| steps?| stage| mark)$/i,
    // The line before this one, however many empty lines stand between them.
    prior = (at) => {
      for (let b = at - 1; b >= 0; b--) if (typed[b]) return typed[b];
      return '';
    },
    narrow =
      typed.every((line) => line.length <= 100) &&
      // Whoever wrote this begins a sentence with a capital, on a new line or within one.
      typed.some(
        (line, at) =>
          (at > 0 && /^[\p{Lu}\d]/u.test(line) && ends(prior(at))) ||
          /\p{Ll}[.!?]["'”’)]*\s+\p{Lu}\p{Ll}/u.test(line),
      ) &&
      !typed.some((line, at) => at > 0 && small(line) && ends(typed[at - 1])) &&
      typed.filter(
        (line, at) =>
          at > 0 &&
          fits(line, typed[at - 1]) &&
          edge(typed[at - 1].length, typed[at - 1], line) &&
          // It goes on in small letters, or from a word no line ends on, or with the number
          // such a word asks for: "Bake at" and "350° for 55 to 60 min."
          (small(line) || hung(typed[at - 1]) || (asks.test(typed[at - 1]) && /^\d/.test(line))),
      ).length > 1,
    said = typed.join('\n').toLowerCase(),
    // Whether the hyphen a line ends on is the word's own: the recipe writes it so on one
    // line somewhere, or it is how such words are written. (A word the recipe writes whole
    // elsewhere, a letter doubled across the break, a bare ending: the page's hyphen.)
    own = (head, rest) => {
      const [a, b] = [head.toLowerCase(), rest.toLowerCase()];
      if (said.includes(a + '-' + b)) return true;
      if (new RegExp('(?<![\\p{L}-])' + a + b + '(?![\\p{L}-])', 'u').test(said)) return false;
      // "with the eggs-" and "one at a time": a dash written close, between two words of
      // which the first is a word of this recipe.
      if (
        pasteGoesOnWith.test(b) &&
        !pasteShut.test(a + b) &&
        new RegExp('(?<![\\p{L}-])' + a + '(?!\\p{L}|-\\n)', 'u').test(said)
      )
        return true;
      if (a.at(-1) === b[0] && !/[aeiou]/.test(b[0])) return false;
      if (pasteEnding.test(b)) return false;
      return pasteJoinsOn.test(a) || pasteJoinedOn.test(b) || (a.length >= 5 && a.endsWith('ly'));
    },
    lines = [],
    folded = [],
    flush = [],
    beyond = [];
  let tail = 0;
  for (const line of typed) {
    const before = lines.at(-1) ?? '',
      // A word the page broke in two: "caramel-" and "ised", or a hyphen only a page shows.
      soft = !!line && before.endsWith('\u00ad'),
      broken =
        line &&
        !soft &&
        before.endsWith('-') &&
        small(line) &&
        fits(line, before) &&
        before.includes(' ')
          ? /(\p{L}{2,})-$/u.exec(before.slice(-60))
          : null,
      // "Bake 10-" and "12 minutes": a range the page broke at its dash.
      ranged = !!line && !soft && fits(line, before) && /\d[-–]$/.test(before) && /^\d/.test(line);
    if (soft || broken || ranged) {
      lines[lines.length - 1] =
        (soft || (broken && !own(broken[1], /^\p{L}+/u.exec(line)[0]))
          ? before.slice(0, -1)
          : before) + line;
      folded[folded.length - 1] = true;
      tail = line.length;
      continue;
    }
    let goes = false;
    if (line && fits(line, before)) {
      // (The first line of a paragraph may have been set in: it had a little less room.)
      const edged =
        narrow && edge(tail + (lines.length > 1 && lines.at(-2) === '' ? 4 : 0), before, line);
      if (small(line)) goes = cut(before) || edged;
      // What begins with a capital or a number goes on only from what is no line of a list:
      // "Smoky Bean and" / "Kale Stew", "simmer for" / "20 minutes.", and at the edge of a
      // page a name in the middle of a sentence, which the line goes on to end.
      else if (!listed(before))
        goes =
          hung(before) ||
          (passing.test(line) && (edged || asks.test(before))) ||
          // "Bake at" and, on the next line, what a machine made of "350°".
          (edged && asks.test(before) && /^\d/.test(line)) ||
          (edged &&
            /^\p{Lu}/u.test(line) &&
            /\p{Ll}/u.test(before) &&
            /[.!?…]/.test(line) &&
            !pasteVerbLed(line, true));
    }
    if (goes) {
      lines[lines.length - 1] = before + ' ' + line;
      folded[folded.length - 1] = true;
    } else {
      // Where a line ran to the edge of its page, its end says nothing of where the
      // writer's paragraph ended.
      if (before && line) flush[lines.length - 1] = tail + 1 + word(line).length > wide * 0.88;
      lines.push(line);
      folded.push(false);
      // Set wider than the column the rest of the page keeps to.
      beyond.push(slim && line.length > wide * 1.25 && !/https?:|www\./i.test(line));
    }
    tail = line.length;
  }
  return { typed: lines.map((line) => line.replace(/\u00ad/g, '')), folded, flush, beyond };
}
/**
 * What each of some lines is, where no heading says: 'T' for what stands above a recipe (its
 * name, what is said of it), 'I' for something that goes in, 'S' for a step, 'N' for a note.
 * A recipe has its order whoever writes it down, so the lines are not judged one at a time:
 * each kind of line is worth so much in each place, going from one part to the next costs
 * what it is unlikely to happen, and the lines are read the way that is worth most over
 * all. So "salt" under seven amounts is an ingredient and "salt to taste" among the steps
 * is a step.
 *
 * `rows` are { text, marked, gap, clear, detail }: `gap` for a line with an empty one above
 * it, `clear` for a line that is none of these (a page's button, a card's detail) and
 * `detail` for one that reads as a card's detail above the recipe only. `allowed` names the
 * parts the lines may be, and `start` the part they follow.
 */
function pasteStates(rows, allowed, start) {
  if (!rows.length) return [];
  const worded = /\b(?:the|it|them|until|till|then)\b/i,
    within = new RegExp(
      '[,(–-]\\s*(?:' + amountSource + ')\\s*(?:' + pasteMeasure + '|c|t|tbsp|tsp)(?!\\p{L})',
      'iu',
    ),
    named = allowed.includes('T'),
    told = rows.map((row) => {
      const numbered = pasteNumber.test(row.text) || !!row.counted,
        text = row.text.replace(pasteNumber, ''),
        count = pasteCount(text),
        stop = pasteStop.test(text),
        // "Freeze well, reheat from frozen" says how it keeps: no step, for all it begins as one.
        keeps = pasteKeeps(text),
        verb = !keeps && pasteVerbLed(text);
      return {
        ...row,
        numbered,
        count,
        stop,
        verb,
        also: !verb && !keeps && pasteVerbLed(text, true),
        amount: pasteMeasured(text),
        heat: pasteHeat.test(text) || pasteTimeLed.test(text),
        cue: pasteStepCue.test(text),
        over: pasteOver.test(pasteLow(text)) || /^for the \S/i.test(text),
        // Said outright to be a part of the recipe, and so no name for all of it: "Crust:".
        part: /[:：]$/.test(text) || /^(?:for the|to) \S/i.test(text),
        head: /[:：]$/.test(text) || pasteOver.test(pasteLow(text)) || /^for the \S/i.test(text),
        note: keeps || pasteNoteLike.test(text) || /^\([^()]*\)[.!]?$/.test(text),
        runs: pasteRuns(text) || (stop && count >= 6),
        worded: worded.test(text),
        within: within.test(text),
        ends: pasteServed.test(text) || pastePrepped.test(text),
        item: pasteAnItem.test(text),
      };
    }),
    first = told.findIndex((row) => !row.clear),
    gapped = told.some((row, at) => at > 0 && row.gap),
    share = told.filter((row) => row.marked).length / told.length,
    // Marks tell something where some lines have them and some do not.
    tells = share >= 0.15 && share <= 0.85,
    some = told.some((row) => row.amount),
    before = [],
    // Whether one of the next two lines says an amount.
    ahead = (at) => {
      for (let next = at + 1, seen = 0; next < told.length && seen < 2; next++) {
        if (told[next].clear) continue;
        if (told[next].amount) return true;
        seen++;
      }
      return false;
    },
    // Whether the line after this one is set apart from it and says no amount: a list does
    // not begin with one line, an empty line, and something else.
    apart = (at) => {
      const next = told.slice(at + 1).find((row) => !row.clear);
      return !!next && !!next.gap && !next.amount;
    },
    // Whether no line after the first stands over amounts as the name of a part does. Where
    // one does, a first line like it is a part's name too: "Crust" … "Filling".
    lone = !told.some(
      (row, at) =>
        at > first && !row.clear && !row.amount && !row.numbered && row.head && ahead(at),
    );
  told.reduce((seen, row, at) => {
    before[at] = seen;
    // A first line that stands apart is no beginning of the list, whatever number it has.
    // (A page's head is no beginning of it either: "52 HEARTH QUARTERLY".)
    return (
      seen ||
      (!row.clear && ((row.amount && !(at === first && apart(at))) || (tells && row.marked)))
    );
  }, false);
  const worth = (row, at, state) => {
    // What a card says of a recipe stands under its name, and over its list.
    if (row.clear) return row.card && state === 'T' ? 1 : 0;
    const listed = row.numbered && row.amount;
    let n = 0;
    if (state === 'T') {
      // The first line is the name, unless it is marked or counted as a line of a list is. A
      // number at the front of it is an amount where more amounts follow, and part of a
      // name where none do: "3 Bean Chili", a page number over a book's page.
      if (at === first)
        n += row.marked
          ? -3
          : row.numbered
            ? -5
            : row.amount
              ? ahead(at) && !apart(at)
                ? -4
                : 2
              : row.over && (row.part || !lone) && ahead(at)
                ? 0
                : 4;
      else if (row.amount) n -= 4;
      else if (row.numbered) n -= 3;
      if ((row.note || row.runs) && !row.verb) n += 2;
      if (row.detail) n += 3;
    } else if (state === 'I') {
      if (row.amount)
        n += named && at === first && !row.marked && (!ahead(at) || apart(at)) ? -2 : 4;
      if (row.within) n += 2;
      if (tells && row.marked) n += 2;
      if (row.ends && !row.verb) n += 2;
      if (row.item) n += 2;
      // A few open words among the amounts: "salt", "fresh basil". Where nothing in the
      // list has an amount, that is all there is to go on.
      if (
        row.count <= 4 &&
        !row.stop &&
        !row.verb &&
        !row.numbered &&
        !row.amount &&
        (before[at] || !some)
      )
        n += 1;
      if (row.head && ahead(at)) n += named && at === first && !row.part && lone ? 0 : 3;
      // Words above the first amount that are none and stand over none: said of the recipe,
      // where nothing says more.
      else if (
        named &&
        some &&
        !before[at] &&
        !row.amount &&
        !row.marked &&
        !row.item &&
        row.count > 4
      )
        n -= 0.5;
      // A line set apart from what follows it, which is no amount either, stands over more
      // than a list: "FISH PIE (for 6)", an empty line, "The fish".
      else if (named && some && !before[at] && !row.amount && !row.marked && !row.head && apart(at))
        n -= 1;
      if (row.stop && row.count >= 5) n -= 3;
      if (row.numbered && !listed) n -= 4;
      if (row.cue) n -= 2;
      if (row.count > 12) n -= 2;
      if (row.heat) n -= 3;
      if (row.verb) n -= 2;
    } else if (state === 'S') {
      // Running on does not make a step of what is said about the recipe ("They keep for a
      // week in a tin"), nor of anything said before the first amount that does not begin as
      // a step does: above its list a recipe has its story, and a story runs on.
      const story = named && some && !before[at] && !row.verb && !row.numbered && !row.heat,
        aside = story || (row.note && !row.verb && !row.cue && !row.heat);
      if (row.numbered) n += listed ? -2 : 5;
      if (row.heat) n += 3;
      if (row.verb) n += 3;
      else if (row.also && (row.count > 1 || row.stop)) n += 1;
      if (row.stop && row.count >= 4 && !aside) n += 2;
      if (row.count >= 10 && !aside) n += 2;
      if (row.cue && !story) n += 2;
      if (row.worded && !story) n += 1;
      if (row.amount && !row.numbered) n -= 3;
      if (row.count <= 3 && !row.stop && !row.verb && !row.numbered && !row.heat) n -= 2;
      if (row.note) n -= 1;
    } else {
      n += row.note ? 4 : -2;
      if (row.verb) n -= 2;
      else if (row.also) n -= 1;
      if (row.numbered) n -= 4;
      if (row.amount) n -= 3;
    }
    return n;
  };
  // What it costs to go from one part to the next. A name does not come back, steps rarely
  // go back to a list (a recipe in two parts does), and notes come last.
  const moves = {
      T: { T: 0, I: 0, S: -3 },
      I: { I: 0, S: 0, N: -3 },
      S: { I: -8, S: 0, N: -1 },
      N: { I: -8, S: -8, N: 0 },
    },
    kinds = [...allowed];
  let best = {};
  told.forEach((row, at) => {
    const next = {};
    for (const to of kinds) {
      let top = null;
      for (const from of at ? kinds : [start]) {
        const was = at ? best[from] : { score: 0, path: [] },
          move = moves[from][to];
        if (!was || move === undefined) continue;
        // Where a paste sets its parts apart with empty lines, a part ends at one.
        const score =
          was.score +
          move +
          // A note may follow the last step with none.
          (gapped && at > 0 && !row.gap && from !== to ? (to === 'N' ? -0.5 : -1.5) : 0) +
          worth(row, at, to);
        // On a tie, staying is better than moving.
        if (!top || score > top.score || (score === top.score && from === to))
          top = { score, path: was.path };
      }
      if (top) next[to] = { score: top.score, path: [...top.path, to] };
    }
    best = next;
  });
  return Object.values(best).reduce((a, b) => (b.score > a.score ? b : a)).path;
}
/** About how many minutes a length of time is, to tell the longest of several. */
function pasteMinutes(value) {
  let minutes = 0;
  for (const [, n, unit] of String(value).matchAll(
    new RegExp('(\\d+(?:[.,]\\d+)?)\\s*(' + pasteUnit + ')\\b', 'gi'),
  ))
    minutes +=
      Number(n.replace(',', '.')) *
      ({ s: 1 / 60, m: 1, h: 60, d: 1440, w: 10080 }[unit[0].toLowerCase()] || 0);
  return minutes;
}

// Who a recipe is called after, said as who they are to the family: "Nana Odile's".
const pasteKin = new Set(
  'mum mom mam mama mamma mummy mommy mother dad daddy papa pop pops father gran granny grandma grandmother grandpa grandad granddad grandfather nan nana nanna nanny nonna nonno oma opa abuela abuelo bubbe aunt auntie aunty uncle cousin sister brother great-aunt great-uncle great-grandma great-granny'.split(
    ' ',
  ),
);
// A name as someone signs it: "Mum", "Auntie Maren".
const pasteWhose = /^(?:from )?\p{Lu}[\p{L}.'’-]*(?: \p{Lu}[\p{L}.'’-]*){0,2}$/u;
// What a page counts its readers' opinions in: stars, votes, a bare "4.7" or "(1,284)".
const pasteRates = (line) =>
  /^[★☆✩✭✮✯⭐✰]/.test(line) ||
  /^\(?\d(?:[.,]\d+)?\)?$/.test(line) ||
  /^\(\d[\d.,]*k?\)$/.test(line) ||
  (/\d/.test(line) && /\b(?:reviews?|ratings?|votes?|stars?)\b/i.test(line)) ||
  /^(?:rated|rating)\b/i.test(line);
/** Whose name a goodbye is signed with, or '': "Lots of love, Auntie Maren xx". */
function pasteSigner(sentence) {
  const signed = pasteSigned.exec(String(sentence).trim()),
    name = (signed?.[1] ?? '')
      .trim()
      .replace(pasteKisses, '')
      .replace(/^from /i, '');
  return name && pasteWhose.test(name) ? name : '';
}
// A recipe is a page or two. What is pasted past this much (a whole website with every
// comment under it, a whole book) is not read through: the recipe is looked for in the
// first part of it, and the form says that it was.
const pasteMost = { lines: 2500, letters: 150000 };
/** The part of a paste that is read, and how many lines after it are not. */
function pasteReadable(pasted) {
  const rows = String(pasted ?? '').split(/\r\n?|\n/);
  let at = 0,
    letters = 0;
  while (at < rows.length && at < pasteMost.lines && letters + rows[at].length <= pasteMost.letters)
    letters += rows[at++].length + 1;
  // One line longer than all of that is read as far as that.
  if (!at && rows.length) return { text: rows[0].slice(0, pasteMost.letters), unread: rows.length };
  return {
    text: rows.slice(0, at).join('\n'),
    unread: rows.slice(at).filter((row) => row.trim()).length,
  };
}
/**
 * A recipe pasted as plain text, sorted. { title, course, serves, time, source, ingredients,
 * method, notes } are the boxes of its form, each a text ('' when the paste has none).
 * Headings such as "Ingredients" and "Method" are followed where there are any; where there
 * are none, the lines are told apart by what they say and where they stand (pasteStates).
 *
 * With them: `about`, what a website says of the dish, kept out of the notes for the reader
 * to put there or not; `guessed`, whether the name was worked out from that and not found on
 * a line of its own; `left`, the lines left out as the page's own, as they were pasted;
 * `prices`, how many prices were taken off the ingredients; `under`, the headings whose
 * part of the page was passed over (Nutrition, Comments); and `unread`, how many lines at
 * the end of a paste too long to be a recipe were not read at all.
 */
function recipeFromText(pasted) {
  pasteLowered.clear();
  const readable = pasteReadable(pasted),
    thread = pasteChat(readable.text),
    {
      typed: written,
      tags,
      across,
      banners,
      forms,
      book,
      sizes,
    } = pasteWritten(thread ? thread.text : readable.text),
    { typed, folded, flush, beyond } = pasteUnwrapped(written, across),
    lines = [],
    gaps = [],
    wrapped = [],
    measure = new RegExp('^' + pasteMeasure + '$', 'i'),
    // An amount and nothing else, not even its measure.
    figure = new RegExp(
      '^(?:' + amountSource + ')(?:\\s*(?:[-–]|to)\\s*(?:' + amountSource + '))?$',
    ),
    // An amount run into its measure, as a page's separate pieces are copied: "2tablespoons".
    glued = new RegExp(
      '^((?:[-*•·▢☐□◦‣▪▫◻◽●○■–—✓✔☑]+\\s*)?(?:' +
        amountSource +
        '))(?=(?:' +
        pasteMeasure +
        ')(?!\\p{L}))(?=\\p{L}{3})',
      'iu',
    ),
    // An amount run into what it is an amount of: "3garlic cloves", "1(16-ounce) package".
    stuckTo = new RegExp(
      '^((?:[-*•·▢☐□◦‣▪▫◻◽●○■–—✓✔☑]+\\s*)?(?:' + amountSource + '))(?=\\p{Ll}{3}|\\()',
      'u',
    ),
    unmarked = (line) => (line ?? '').replace(pasteMark, ''),
    alone = (line) => !!line && pasteOnlyAmount.test(unmarked(line)),
    worded = (next) => !!next && !pastePart(next) && !pasteKind(next),
    free = (next) => worded(next) && /^[\p{L}(]/u.test(next),
    listed = [];
  for (let at = 0, within = false; at < typed.length; at++) {
    const part = pastePart(typed[at]);
    if (part) within = part === 'ingredients';
    listed.push(within && !part);
  }
  // An amount alone on its line, as a page that keeps its amounts in a column of their own
  // is copied, belongs with the line after it: "2" and "cups flour", or "2 cups" and "flour".
  // Where a list is kept so, what follows an amount may begin with a number itself: "2" and
  // "15-oz. cans chickpeas".
  const columns =
      typed.filter((line, at) => listed[at] && figure.test(unmarked(line)) && free(typed[at + 1]))
        .length > 1,
    follows = (line, next) =>
      free(next) ||
      (columns &&
        figure.test(unmarked(line)) &&
        worded(next) &&
        /^\d/.test(next) &&
        /\p{L}{3}/u.test(next) &&
        !alone(next));
  let split = 0;
  for (let at = 0, gap = false; at < typed.length; at++) {
    let line = typed[at];
    if (!line) {
      gap = true;
      continue;
    }
    if (listed[at] && alone(line) && follows(line, typed[at + 1])) {
      line += ' ' + typed[++at];
      // Its measure can stand on a line of its own as well: "2", "cups", "flour".
      if (measure.test(typed[at]) && free(typed[at + 1])) line += ' ' + typed[++at];
      split++;
    } else if (
      // A card's number and what it counts, a line each under their label: "10", "minutes".
      figure.test(line) &&
      /^(?:servings?|portions?|people|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)$/i.test(
        typed[at + 1] ?? '',
      ) &&
      pasteKind(lines.at(-1) ?? '')
    )
      line += ' ' + typed[++at];
    if (listed[at]) line = line.replace(stuckTo, '$1 ');
    lines.push(line.replace(glued, '$1 '));
    gaps.push(gap);
    wrapped.push({ folded: !!folded[at], flush: !!flush[at], beyond: !!beyond[at] });
    gap = false;
  }
  const parts = lines.map(pastePart);
  // A card's label over its value is no heading: "Preparation" over "25 min".
  parts.forEach((part, at) => {
    if (part === 'method' && pasteKind(lines[at]) && pasteLength(lines[at + 1] ?? ''))
      parts[at] = '';
  });
  const bare = lines.map((line) => line.replace(pasteMark, '')),
    headed = new Set(parts.filter(Boolean)),
    found = { serves: '', source: '', course: '' },
    times = [],
    loose = [],
    others = [],
    top = [],
    ingredients = [],
    method = [],
    notes = [],
    left = [],
    under = [],
    skipped = [],
    out = (at, words) => left.push([at, words]),
    same = (a, b) => pasteLow(a) === pasteLow(b);
  // A sign of a website anywhere in the paste: one of its buttons, a card's tick box, a
  // length of time said twice, amounts in a column of their own, a sentence about the page.
  // (A label with its value on the next line is another, found on the way.)
  let weak =
      (split === 1 ? 1 : 0) +
      lines.filter(
        (line, at) => !parts[at] && (pastePages(bare[at]) === 1 || pasteIsOfThePage(line)),
      ).length,
    website =
      split > 1 ||
      weak > 1 ||
      lines.some(
        (line, at) =>
          pasteTick.test(line) ||
          pasteTwice.test(line) ||
          (!parts[at] && pastePages(bare[at]) === 2) ||
          (parts[at] === 'skip' && pastePageOnly.test(pasteLow(bare[at]))),
      );
  // A whole page pasted says "Ingredients" over part of its story as well as over its list.
  // The list is the one with the most amounts under it: what stands above it is the story.
  // So is a part of the making, or of the notes, that stands above the only list.
  const lists = parts.flatMap((part, at) => (part === 'ingredients' ? [at] : []));
  let card = -1;
  if (website && lists.length > 1) {
    let most = -1;
    for (const at of lists) {
      let count = 0;
      for (let next = at + 1; next < lines.length && !parts[next]; next++)
        if (pasteTick.test(lines[next]) || pasteAmount.test(bare[next])) count++;
      if (count >= most) [most, card] = [count, at];
    }
  } else if (
    website &&
    lists.length === 1 &&
    parts.slice(0, lists[0]).some((part) => /^(?:method|notes|named)$/.test(part))
  )
    card = lists[0];
  const ahead = (at) =>
      parts.some((part, next) => next > at && (part === 'ingredients' || part === 'method')),
    // How many of the lines under a heading say an amount.
    amounts = (at) => {
      let count = 0;
      for (let next = at + 1; next < lines.length && !parts[next]; next++)
        if (pasteTick.test(lines[next]) || pasteAmount.test(bare[next])) count++;
      return count;
    },
    short = (line) => pasteCount(line) <= 6 && !pasteStop.test(line) && !pasteNumber.test(line),
    // One of a row of single words is a button of a page's menu, whatever it says: "News",
    // "Maps", "More", "Tools".
    inRow = (at) =>
      at >= 3 &&
      [1, 2, 3].every((n) => !gaps[at - n + 1] && /^\p{L}+$/u.test(bare[at - n] ?? '')) &&
      bare.some((line) => !!line && pastePages(line) === 2),
    // One of three single words or more, a line each with nothing between, on a page: its
    // menu. ("Home", "Recipes", "About")
    menuAt = (at) => {
      const lone1 = (n) => /^\p{L}+$/u.test(bare[n] ?? '');
      if (!lone1(at)) return false;
      let [from, to] = [at, at];
      while (lone1(from - 1) && !gaps[from]) from--;
      while (lone1(to + 1) && !gaps[to + 1]) to++;
      return to - from >= 2 && bare.some((line) => !!line && pastePages(line) === 2);
    },
    // "Label: a word or two", and one whose label is a card's.
    detail = (text) =>
      /^\p{L}[\p{L} ]{1,20}[:：]\s*[^\d\s]\D{0,30}$/u.test(text ?? '') &&
      pasteCount(text.split(/[:：]/)[1]) <= 2,
    carded = (text) =>
      !!text && /^[^:：]{1,28}[:：]\s*\S/.test(text) && !!pasteKind(text.split(/[:：]/)[0]),
    aside =
      /^(?:(?:cook['’]?s |chef['’]?s |pro |top )?(?:note|tip)(?:\s*#?\d{1,2})?\s*[:：]|n\.?b\.?[:：,]?)\s+(\S.*)$/i,
    counter = (line) => /^\(?\d{1,2}[.)]?\)?$/.test(line) || /^step\s*\d{1,2}\s*[.:]?$/i.test(line),
    // After the ingredients, "How to Make Lentil Soup" stands over the steps.
    howTo = (line) =>
      !pasteStop.test(line) && /^how to (?:make|prepare|cook|assemble)\b.{0,40}$/i.test(line),
    // A few words that could be what a recipe is called.
    nameLike = (text) =>
      !pasteStop.test(text) && !pasteRuns(text) && pasteCount(text) <= 10 && /\p{L}{2}/u.test(text);

  // Whoever a page says wrote it: a line after the recipe that begins with their name is
  // about them, and not about the dish. ("Yusra Bell's first cookbook is out in March.")
  const byline =
      bare
        .map((line) => {
          const by = /^(?:(?:recipe|words|text|story|written|cooked|created) )?by[:：]?\s+/i.exec(
              line,
            ),
            who = by ? line.slice(by[0].length) : '';
          return /^\p{Lu}[\p{L}.'’-]+(?:\s+\p{Lu}[\p{L}.'’-]+){1,3}$/u.test(who) ? who : '';
        })
        .find(Boolean) ?? '',
    writer = pasteLow(byline),
    ofWriter = (line) =>
      !!writer &&
      line.length > writer.length + 8 &&
      pasteLow(line).startsWith(writer) &&
      /^s?\s/.test(pasteLow(line).slice(writer.length)),
    // How often each line stands in the paste.
    standing = bare.reduce(
      (all, line) => all.set(pasteLow(line), (all.get(pasteLow(line)) ?? 0) + 1),
      new Map(),
    ),
    // The number of a page, and a page's running head: what stands again beside one.
    folio =
      /^(?:(?:page|pg\.?|p\.)\s?\d{1,3}(?:\s?(?:of|\/)\s?\d{1,3})?|\d{1,3} of \d{1,3}|[-–—]\s?\d{1,3}\s?[-–—])$/i,
    running = new Set(
      bare.flatMap((line, at) =>
        !parts[at] &&
        pasteCount(line) > 1 &&
        standing.get(pasteLow(line)) > 1 &&
        !folio.test(line) &&
        !pasteMeasured(line) &&
        !pasteMark.test(lines[at]) &&
        (folio.test(bare[at - 1] ?? '') || folio.test(bare[at + 1] ?? ''))
          ? [pasteLow(line)]
          : [],
      ),
    ),
    // In the column of a page, what is set wider than the column and apart from it was set
    // beside the recipe and not in it: an advertisement, what a picture shows. The recipe
    // goes on under it.
    // A line of a form, with its blanks to write on, is no line of a recipe either.
    formed = new Set(forms.map((text) => pasteLow(text))),
    strays = new Set(
      lines.flatMap((line, at) =>
        formed.has(pasteLow(line)) ||
        (wrapped[at].beyond &&
          gaps[at] &&
          gaps[at + 1] &&
          bare.slice(0, at).some((one) => pasteMeasured(one)))
          ? [at]
          : [],
      ),
    ),
    // What a page sets large beside the recipe, in quotation marks and apart from it, once
    // the list has begun: said about the dish, and no part of it. "“It should shrug off the
    // bone at the nudge of a spoon”".
    quoted = new Set(
      bare.flatMap((line, at) => {
        if (
          !line ||
          !gaps[at] ||
          !/^[“"«]/.test(line) ||
          !bare.slice(0, at).some((one) => pasteMeasured(one))
        )
          return [];
        for (let to = at; to < bare.length && to < at + 4; to++) {
          if (to > at && gaps[to]) return [];
          if (/[”"»][.!]?$/.test(bare[to]))
            return to + 1 >= bare.length || gaps[to + 1]
              ? Array.from({ length: to - at + 1 }, (_, n) => at + n)
              : [];
          if (/[”"»]/.test(bare[to].slice(1))) return [];
        }
        return [];
      }),
    ),
    // What stands over an e-mail: who it is from and to, when it was sent, what it is about.
    // Two such lines together are the head of one.
    mailHead = bare.map((line) =>
      /^(from|to|cc|bcc|subject|date|sent|reply-to)\s*[:：]\s*(\S.*)$/i.exec(line),
    ),
    envelope = new Set(
      bare.flatMap((line, at) =>
        mailHead[at] && (mailHead[at - 1] || mailHead[at + 1]) ? [at] : [],
      ),
    ),
    // A mailbox on the web shows the same on lines of their own, over the letter: "Ravi
    // Menon", "Tue, 1 Dec, 18:22", "to me". The lines directly over who it went to are
    // whose it is and when it came.
    boxed = new Map(),
    toMe = bare.findIndex((line, at) => at < 14 && pasteToMe.test(line));
  for (const text of banners) running.add(pasteLow(text));
  if (toMe >= 0 && !bare.slice(0, toMe).some((line) => pasteMeasured(line))) {
    boxed.set(toMe, 'to');
    for (let at = toMe - 1, seen = 0; at >= 0 && seen < 3; at--) {
      const line = bare[at];
      if (!line) continue;
      seen++;
      if (
        /\d/.test(line) &&
        line.length <= 50 &&
        !/[.!?]$/.test(line) &&
        (pasteIsDay(line) ||
          /\d[:.]\d\d|\bago\b/i.test(line) ||
          new RegExp('\\b' + pasteMonths + '(?:\\s|,|$)', 'i').test(line))
      )
        boxed.set(at, 'when');
      else {
        // The nearest line over it is whose it is; what stands over that is the mailbox's.
        if (
          /^[^<>]{0,60}<[^<>\s@]+@[^<>\s@]+>$/.test(line) ||
          (pasteWhose.test(line) && pasteCount(line) <= 3 && !pastePart(line) && !pastePages(line))
        )
          boxed.set(at, 'who');
        break;
      }
    }
  }
  // Where no heading says what the lines under it are, they are told apart by what they say
  // and where they stand.
  const state = lines.map(() => ''),
    named = new Set(),
    read = (from, to, allowed, start) => {
      const rows = [],
        opening = bare.findIndex(Boolean);
      let counted = false,
        taken = false,
        begun = false;
      for (let at = from; at < to; at++) {
        const line = bare[at],
          next = bare[at + 1] ?? '',
          row = {
            at,
            text: line,
            marked: !!line && pasteMark.test(lines[at]),
            gap: gaps[at],
            counted,
          };
        counted = false;
        if (taken || !line) [row.clear, taken] = [true, false];
        else if (counter(line)) row.clear = counted = true;
        else if (
          pastePages(line) ||
          /^\(?\d[\d.,]*k?\)?$/.test(line) ||
          folio.test(lines[at]) ||
          folio.test(line) ||
          aside.test(line) ||
          howTo(line) ||
          running.has(pasteLow(line)) ||
          strays.has(at) ||
          quoted.has(at) ||
          pasteOnward.test(line) ||
          !!pasteCredits(line) ||
          // Whoever gave the recipe to the book it is printed in, between its name and its
          // list. Under the last step they are found as the recipe is read.
          (!row.marked &&
            at > opening &&
            !!pasteGiver(line) &&
            (pasteMeasured(next) ||
              ((/[:：]$/.test(next) || /^for the /i.test(next) || pasteOver.test(pasteLow(next))) &&
                pasteMeasured(bare[at + 2] ?? '')))) ||
          // What a book prints over its page, with the number of the page: "148 PUDDINGS".
          (at === opening &&
            pasteLoud(line) &&
            (/^\d{1,3}\s+\p{Lu}/u.test(line) || /\p{Lu}\s+\d{1,3}$/u.test(line)) &&
            pasteCount(line) <= 5 &&
            !pasteMeasured(next) &&
            !!next) ||
          (!!thread && pasteIsChatter(line)) ||
          envelope.has(at) ||
          boxed.has(at) ||
          // What only leads in to the list stands over none of it: "here you go, the
          // flatbreads:".
          (!begun &&
            /[:：]$/.test(line) &&
            pasteIsTalk(line.replace(/\s*[:：]$/, ''), false, true)) ||
          pasteDomain.test(line) ||
          (begun && ofWriter(line)) ||
          (website && pasteIsDated(line)) ||
          // What is only said to the reader: "ring me if it goes wrong! lots of love, Mum".
          // Above the recipe it may still say what the recipe is called.
          (begun &&
            pasteCount(line) > 2 &&
            line.split(/(?<=[.!?])\s+/).every((s) => pasteIsTalk(s, true, true)))
        )
          row.clear = true;
        else {
          // What a card says of the recipe is no part of it, wherever it stands. What reads
          // so only above a recipe ("Bake: 25 min") is a step within one.
          const tall = pasteSaid(line, next, { top: true, first: at === 0 }),
            list = pasteSaid(line, next, { list: true }),
            made = pasteSaid(line, next, { method: true, begun: true }),
            // Several things a card says, with bars between them, are a card's wherever
            // they stand: "Serves 6 | Hands-on 30 minutes | Oven 3 hours 30 minutes".
            barred = !!tall && !!tall.more && /\s[|•·∙‧]\s/.test(line);
          if (barred) [row.clear, row.card] = [true, true];
          else if (tall && list && made)
            [row.clear, row.card, taken] = [
              true,
              true,
              tall.takes > 1 && list.takes > 1 && made.takes > 1,
            ];
          else if (tall) row.detail = true;
          if (row.marked || pasteMeasured(line) || pasteNumber.test(line)) begun = true;
        }
        rows.push(row);
      }
      const path = pasteStates(rows, allowed, start);
      rows.forEach((row, at) => (state[row.at] = path[at]));
      if (!allowed.includes('T')) return;
      // The few words directly over the list are the name, where nothing above them is one.
      const open = rows.filter((row) => !row.clear),
        over = open.findIndex((row) => state[row.at] === 'I'),
        // The lines of the list that stand over amounts as the name of a part does.
        heads = open.filter(
          (row, at) =>
            state[row.at] === 'I' &&
            !row.marked &&
            !pasteMeasured(row.text) &&
            (/[:：]$/.test(row.text) ||
              /^for the /i.test(row.text) ||
              pasteOver.test(pasteLow(row.text))) &&
            !!open[at + 1] &&
            pasteMeasured(open[at + 1].text),
        ).length,
        // "Hi love," is no name for a recipe.
        talks = (row) => row.text.split(/(?<=[.!?])\s+/).every((s) => pasteIsTalk(s, true, true)),
        names = (row, alone) => {
          const low = pasteLow(row.text);
          return (
            !row.marked &&
            !row.detail &&
            nameLike(row.text) &&
            (pasteCount(row.text) > 1 || (!!alone && /^\p{Lu}/u.test(row.text))) &&
            !pasteMeasured(row.text) &&
            !/[,\d:：]/.test(row.text) &&
            !pasteStaples.test(low) &&
            // "Potato Soup" over the only list there is: the dish, and not a part of it.
            (!pasteOver.test(low) || (!!alone && heads < 2)) &&
            !/^for the /i.test(row.text)
          );
        };
      if (over < 0 || !open[over + 1] || state[open[over + 1].at] !== 'I') return;
      if (open.slice(0, over).some((row) => nameLike(row.text) && !row.detail && !talks(row))) {
        if (over > 0 && names(open[over - 1])) named.add(open[over - 1].at);
      } else if (names(open[over], true) && pasteMeasured(open[over + 1].text)) {
        state[open[over].at] = 'T';
        named.add(open[over].at);
      }
    },
    heads = parts.findIndex(Boolean),
    // Where no heading says where the ingredients are, and the first list of amounts stands
    // beyond a part of the page that is none of a recipe ("Comments", "Watch"), the recipe
    // is one of the things written there: what a reader added, one post of many. It is read
    // from the last such heading to the next.
    runOf = (at) =>
      [0, 1, 2].every(
        (n) => !!bare[at + n] && pasteMeasured(bare[at + n]) && (n === 0 || !gaps[at + n]),
      ),
    listedAt = bare.findIndex((line, at) => runOf(at)),
    posted =
      !headed.has('ingredients') &&
      !headed.has('method') &&
      heads >= 0 &&
      listedAt > heads &&
      parts.slice(0, listedAt).every((part) => !part || part === 'skip') &&
      // Under "Equipment" or "Nutrition" stands what the recipe's own writer put there.
      ((low) => !pasteGear.test(low) && !pasteHolds.test(low))(
        pasteLow(lines[parts.slice(0, listedAt).lastIndexOf('skip')]),
      ),
    postAt = posted ? parts.slice(0, listedAt).lastIndexOf('skip') + 1 : 0,
    postEnd = posted
      ? ((at) => (at < 0 ? lines.length : listedAt + at))(parts.slice(listedAt).findIndex(Boolean))
      : 0,
    // Under "Equipment" a recipe says what to cook with, and where it has no heading for
    // what goes in, that begins after an empty line: the list is read on from there.
    resumeAt =
      posted || headed.has('ingredients') || headed.has('method') || heads < 0 || listedAt < heads
        ? -1
        : bare.findIndex(
            (line, at) =>
              at > heads + 1 &&
              gaps[at] &&
              runOf(at) &&
              parts.slice(0, at).every((part) => !part || part === 'skip'),
          );
  if (posted) read(postAt, postEnd, 'TISN', 'T');
  else if (!headed.has('ingredients')) {
    read(0, heads < 0 ? lines.length : heads, headed.has('method') ? 'TI' : 'TISN', 'T');
    if (resumeAt >= 0)
      read(
        resumeAt,
        ((at) => (at < 0 ? lines.length : resumeAt + at))(parts.slice(resumeAt).findIndex(Boolean)),
        'ISN',
        'I',
      );
  } else if (!headed.has('method'))
    parts.forEach((part, at) => {
      if (part !== 'ingredients') return;
      let to = at + 1;
      while (to < lines.length && !parts[to]) to++;
      read(at + 1, to, 'ISN', 'I');
    });

  // What a line says of the recipe as a card would, put where it belongs.
  let fed = false;
  const whose = (value) => {
      const said = value.replace(/[®™]/g, '').trim(),
        names = (said.match(/\p{Lu}[\p{L}.'’-]+(?:\s+\p{Lu}[\p{L}.'’-]+)*/gu) || []).filter(
          (name) => name.length > 1,
        );
      // "my flatmate Ines who makes it every week" is Ines.
      return pasteCount(said) > 4 && /^\p{Ll}/u.test(said) && names.length === 1 ? names[0] : said;
    },
    take = (said, at) => {
      const whole = lines[at],
        line = bare[at];
      if (said.takes > 1 || (said.gone && ++weak > 1)) website = true;
      for (const one of [said, ...(said.more || [])]) {
        // What a card says that the form has no box for. Someone may have typed it, too.
        if (one.kind === 'other' && said.takes === 1 && !one.gone)
          others.push({
            at,
            text: said.more ? [one.label, one.value].filter(Boolean).join(': ') : line,
            line: whole,
          });
        else if (one.gone || one.kind === 'other') {
          out(at, whole);
          if (said.takes > 1) out(at + 1, lines[at + 1]);
        } else if (one.kind === 'loose') loose.push(one.value);
        else if (pasteTimed(one.kind)) times.push([one.kind, one.value, one.label]);
        else if (one.kind === 'serves') {
          // "Serves 10" before "Yields 1 loaf": how many eat is what the box asks.
          const eats =
            /^(?:serv|portion|feed|enough)/i.test(one.label) ||
            /serving|portion|people|person/i.test(one.value);
          if (!found.serves || (eats && !fed)) [found.serves, fed] = [one.value, eats];
        } else if (one.kind === 'source') found.source ||= whose(one.value);
        else found[one.kind] ||= one.value;
      }
      // "Feeds 4 and freezes fine" says more than how many: the line is kept as well.
      if (said.kept) others.push({ at, text: said.rest || line, line: whole });
    };

  // A letter says hello first: what it says before its recipe is said to someone.
  const greets =
    !!thread ||
    envelope.size > 0 ||
    boxed.size > 0 ||
    bare
      .filter(Boolean)
      .slice(0, 3)
      .some((line) => pasteHello[0].test(pasteSentences(line)[0] ?? ''));
  let section = 'top',
    passed = '',
    counted = -1,
    ended = false,
    closedBy = false,
    // Where, under the steps, a line said how much the recipe makes.
    yieldAt = -1,
    // What the recipe under the end of this one is called, where there is another.
    nextOne = '',
    endAt = -1,
    over = '',
    last = '',
    signer = '',
    closing = false,
    paused = 0,
    soft = false,
    parted = false,
    domain = '',
    mailer = '',
    mailed = '',
    tabbed = '';
  for (let at = 0; at < lines.length; at++) {
    const whole = lines[at],
      part = parts[at];
    // Where the recipe is one post of a page, it begins there.
    if (posted && at === postAt) [section, passed, over, website] = ['top', '', '', true];
    if (at === resumeAt) [section, passed, over] = ['ingredients', '', ''];
    // A button under the steps is not yet the end of a page's recipe: its notes can follow.
    if (ended && soft && (part === 'notes' || part === 'named'))
      [ended, soft, endAt] = [false, false, -1];
    if (ended) {
      if (part) {
        over = whole.replace(/\s*[:：]$/, '');
        // Where the readers speak, "Notes" is theirs.
        if (part === 'skip' && pasteEnds.test(pasteLow(over))) soft = false;
      } else {
        if (passed && !under.includes(passed)) under.push(passed);
        skipped.push({ head: over, text: bare[at], other: !!nextOne });
      }
      continue;
    }
    // After a letter's goodbye and its name, only a postscript is still the recipe's.
    if (parted) {
      // Under the first of their names, the whole of it: "Sam Okafor | Payroll Officer".
      const more =
        signer && !signer.includes(' ') && bare[at].startsWith(signer + ' ')
          ? /^\p{Lu}[\p{L}'’-]+(?=$|\s*[|,–—-])/u.exec(bare[at].slice(signer.length + 1))
          : null;
      if (more) signer += ' ' + more[0];
      if (/^p\.?\s?s\b/i.test(bare[at])) notes.push({ at, text: bare[at], line: whole });
      else if (whole) out(at, whole);
      continue;
    }
    // A page's running head is the name of the recipe only where nothing else is.
    if (!part && running.has(pasteLow(bare[at]))) {
      if (section === 'top' && !top.some((one) => one.running))
        top.push({ at, text: bare[at], line: whole, running: true });
      else out(at, whole);
      continue;
    }
    if (part) {
      const name = whole.replace(/\s*[:：]$/, '');
      // "About" among the single words of a page's menu is one of its buttons.
      if (part === 'about' && section === 'top' && menuAt(at)) {
        website = true;
        out(at, whole);
        continue;
      }
      // Above the ingredients a page names things that are no part of it: "Comments", "Share".
      if (
        part === 'skip' &&
        (section === 'top' || section === 'about') &&
        ahead(at) &&
        (inRow(at) || (!pasteHolds.test(pasteLow(whole)) && !pasteGear.test(pasteLow(whole))))
      ) {
        website = true;
        out(at, whole);
        continue;
      }
      // Over the steps a page says "Watch" or "Video" where its film stands: the steps are
      // still to come.
      if (
        part === 'skip' &&
        ((section === 'method' && !method.length) ||
          (section === 'ingredients' && !ingredients.length)) &&
        (/^(?:video|recipe video|watch|photos?|share(?: this recipe)?|recipe card)$/.test(
          pasteLow(whole),
        ) ||
          // A button under "Ingredients" can have a name like a part of the page's: "Shop
          // this recipe". The list is still what stands under it.
          (section === 'ingredients' && amounts(at) > 1))
      ) {
        out(at, whole);
        continue;
      }
      if (at < card) {
        // Above the list of a whole page, a heading is one of its story's.
        section = part === 'skip' ? 'skip' : 'top';
        passed = part === 'skip' ? name : '';
        if (part !== 'skip') out(at, whole);
        continue;
      }
      if (card >= 0 && at > card && part === 'ingredients') {
        [section, passed] = ['skip', name];
        continue;
      }
      // A tip set in among counted steps does not end them: the count goes on after it.
      paused =
        (part === 'notes' || part === 'named') && section === 'method'
          ? method.filter((one) => one.numbered).length + 1
          : 0;
      section = part === 'named' ? 'notes' : part;
      passed = over = part === 'skip' ? name : '';
      ended =
        part === 'skip' &&
        method.length > 0 &&
        (pasteEnds.test(pasteLow(name)) || pasteElse.test(pasteLow(name)));
      if (ended) endAt = at;
      // Notes with a name of their own keep it: "Storage:".
      if (part === 'named') notes.push({ at, text: pasteHeading(whole), head: true });
      // "Ingredients (serves 4)".
      const beside = /\(([^)]*)\)\s*[:：]?$/.exec(whole),
        served = part === 'ingredients' && beside && pasteSaid(beside[1], '', { top: true }),
        // "Ingredients for 4 servings".
        sized =
          /\bfor ((?:about |approx\.? |around )?\d+(?:\s*[-–]\s*\d+)?(?: [\p{L}-]+){0,2})\s*[:：]?$/u.exec(
            whole,
          );
      if (served && served.kind === 'serves') found.serves ||= served.value;
      if (part === 'ingredients' && sized) found.serves ||= sized[1];
      continue;
    }
    if (strays.has(at)) {
      out(at, whole);
      continue;
    }
    const marked = pasteMark.test(whole),
      line = bare[at];
    // Under "--" a letter has whoever sent it, and what they always say: no part of a recipe.
    if (
      /^--\s*$/.test(whole) &&
      method.length &&
      (lines.length - at <= 5 || bare.slice(at + 1, at + 12).some((l) => pastePages(l) === 3))
    ) {
      parted = true;
      continue;
    }
    if (!line) continue;
    if (section === 'skip') {
      // A page says the name of its recipe again over its card, wherever that stands: what
      // follows is the card's.
      if (
        website &&
        !ingredients.length &&
        !method.length &&
        nameLike(line) &&
        /^[\p{Lu}\d"“]/u.test(line) &&
        top.some((one) => same(one.text, line))
      )
        [section, passed] = ['top', ''];
      else {
        if (passed && !under.includes(passed)) under.push(passed);
        skipped.push({ head: passed, text: line });
        continue;
      }
    }
    if (paused > 1 && section === 'notes') {
      const count =
        /^\(?(\d{1,2})[.)]?\)?$/.exec(line) ||
        /^step\s*(\d{1,2})\s*[.:]?$/i.exec(line) ||
        /^(?:step\s*)?(\d{1,2})\s*[.):]\s+\S/i.exec(line);
      if (count && Number(count[1]) === paused) section = 'method';
      // Notes that are counted from 1 are counted for themselves.
      if (count) paused = 0;
    }
    // What the lines are where no heading says.
    const here =
      state[at] && (section === 'top' || section === 'ingredients')
        ? { T: 'top', I: 'ingredients', S: 'method', N: 'notes' }[state[at]]
        : section;
    // A number alone only counts the steps: the line after it is the step it counts.
    if (here !== 'ingredients' && /^\(?\d{1,2}[.)]?\)?$/.test(line)) {
      counted = at + 1;
      continue;
    }
    // What only leads in to the list is none of it: "here you go, the flatbreads:".
    if (
      here === 'ingredients' &&
      section === 'top' &&
      !ingredients.length &&
      !method.length &&
      !marked &&
      !pasteMeasured(line) &&
      pasteIsTalk(line.replace(/\s*[:：]$/, ''), false, true)
    ) {
      top.push({ at, text: line.replace(/\s*[:：]$/, ''), line: whole });
      continue;
    }
    // The head of an e-mail: who sent it may be whose recipe it is, and what it was about
    // the name of the dish. Nothing else of it is kept, and under the recipe it begins
    // another letter, as the line does that says whose letter this one answers.
    if (envelope.has(at)) {
      const [, label, value] = mailHead[at],
        who = value
          .replace(/\s*<[^<>]*>\s*$/, '')
          .replace(/^["“]|["”]$/g, '')
          .split(/\s+(?:from|at|via|of|for|[|@–—-])\s+/)[0]
          .trim();
      if (method.length) parted = true;
      // Of a letter sent on and on, the one it began with is whose the recipe was.
      else if (/^from$/i.test(label) && pasteWhose.test(who)) mailer = who;
      else if (/^subject$/i.test(label))
        mailed ||= value.replace(/^(?:(?:re|fwd?|fw)\s*[:：]\s*)+/i, '').trim();
      out(at, whole);
      continue;
    }
    if (method.length && pasteQuoted.test(pasteLow(line))) {
      parted = true;
      out(at, whole);
      continue;
    }
    if (boxed.has(at)) {
      const who = line
        .replace(/\s*<[^<>]*>\s*$/, '')
        .replace(/^["“]|["”]$/g, '')
        .split(/\s+(?:from|at|via|of|for|[|@–—-])\s+/)[0]
        .trim();
      if (boxed.get(at) === 'who' && pasteWhose.test(who)) mailer ||= who;
      out(at, whole);
      continue;
    }
    // Whoever a letter is from, alone on a line under it: "Ravi".
    if (
      method.length &&
      mailer &&
      gaps[at] &&
      line.length > 1 &&
      (mailer.toLowerCase() === line.toLowerCase() ||
        mailer.toLowerCase().startsWith(line.toLowerCase() + ' '))
    ) {
      signer ||= line;
      out(at, whole);
      closing = true;
      parted = true;
      continue;
    }
    // Who an e-mail is from: "Tilda Varga from The Sunday Spoon <hello@…>". The address is
    // never kept.
    const sender =
      /^(?:from\s*[:：]\s*)?["“]?([^<>"”@]{2,60}?)["”]?\s*<[^<>\s@]+@[^<>\s@]+>$/i.exec(line);
    if (sender) {
      const who = sender[1].split(/\s+(?:from|at|via|of|for|[|@–—-])\s+/)[0].trim();
      if (pasteWhose.test(who)) found.source ||= who.replace(/^from /i, '');
      out(at, whole);
      continue;
    }
    // A page's address alone on its line: whose the recipe is, where nothing else says.
    if (pasteDomain.test(line)) {
      domain ||= line;
      out(at, whole);
      continue;
    }
    // "Recipe: Corin Ashdown" beside "Photographs: Mila Okafor" says whose each is.
    const credit =
      /^(?:recipe|words|text|recipe (?:and|&) words|words (?:and|&) recipe)s?\s*[:：]\s*(\S.*)$/i.exec(
        line,
      );
    if (
      credit &&
      pasteWhose.test(credit[1]) &&
      pasteCount(credit[1]) > 1 &&
      [bare[at - 1], bare[at + 1]].some((near) => !!near && pasteShot.test(pasteLow(near)))
    ) {
      found.source ||= credit[1];
      out(at, whole);
      continue;
    }
    // Credits run together: whose the recipe is, and whose the pictures are.
    const credits = marked ? null : pasteCredits(line);
    if (credits) {
      found.source ||= credits.source;
      out(at, whole);
      continue;
    }
    // What a page sets large in quotation marks beside the recipe. On a page it is left
    // out; in what somebody wrote down, it is something they said about it.
    if (quoted.has(at)) {
      if (website || running.size > 0) out(at, whole);
      else notes.push({ at, text: line, line: whole });
      continue;
    }
    if (pasteOnward.test(line) || (!!thread && !marked && pasteIsChatter(line))) {
      out(at, whole);
      continue;
    }
    // What a page says of whoever wrote the recipe, after it.
    if (ofWriter(line) && (ingredients.length || method.length)) {
      out(at, whole);
      continue;
    }
    // Under its recipe a page answers its readers: a line that only asks something is the
    // first of that, and no step.
    if (
      website &&
      section === 'method' &&
      method.length > 1 &&
      !marked &&
      /^(?:is|are|can|could|should|would|will|do|does|did|why|how|what|when|where|which|who)\s[^.!?]{8,120}\?$/i.test(
        line,
      )
    ) {
      [section, passed, over] = ['skip', line, line];
      out(at, whole);
      continue;
    }
    const pages = pastePages(line);
    if (
      pages ||
      /^\(?\d[\d.,]*k?\)?$/.test(line) ||
      folio.test(whole) ||
      folio.test(line) ||
      (website && pasteIsDated(line))
    ) {
      if (pages === 2) website = true;
      // What readers press under a post ends it: the next one is somebody else's.
      if (
        posted &&
        method.length > 0 &&
        /^(?:reply|replies|quote|likes?|report|share|permalink|upvote|downvote|helpful|thanks)$/.test(
          pasteLow(line),
        )
      ) {
        out(at, whole);
        [section, passed, over, ended, endAt, soft] = ['skip', line, line, true, at, false];
        continue;
      }
      out(at, whole);
      // Whose it is, said beside when it was written: "Published May 2 by Sam Rivers".
      const by = /\bby\s+(\p{Lu}[\p{L}.'’-]+(?:\s+\p{Lu}[\p{L}.'’-]+){0,3})/u.exec(line);
      if (by && pasteIsDated(line)) found.source ||= by[1];
      // Once the steps have begun, a question to the reader ends the recipe.
      if ((here === 'method' || here === 'notes') && pasteAfter.test(pasteLow(line))) {
        [section, passed, ended] = ['skip', whole.replace(/[\s?:.!]+$/, ''), method.length > 0];
        if (ended) [endAt, soft] = [at, true];
      }
      over = passed;
      continue;
    }
    // Under the steps, a name set apart over a list of its own begins another recipe: a
    // page of a book has more than one. It is told from a part of this one ("For the
    // icing", "Frosting") by what stands before it: whoever gave this recipe, or nothing
    // else of it written in capitals as the name is.
    if (
      method.length > 0 &&
      !marked &&
      !parts[at] &&
      nameLike(line) &&
      pasteCount(line) >= 2 &&
      pasteCount(line) <= 8 &&
      !pasteMeasured(line) &&
      !/[:：.!?]$/.test(line) &&
      !/^(?:for|to) /i.test(line) &&
      !pasteOver.test(pasteLow(line)) &&
      ((!!gaps[at] &&
        [1, 2, 3].every(
          (n) => !!bare[at + n] && pasteMeasured(bare[at + n]) && (n === 1 || !gaps[at + n]),
        ) &&
        (closedBy ||
          (pasteLoud(line) &&
            top.some((one) => pasteLoud(one.text) && nameLike(one.text)) &&
            ![...ingredients, ...method].some((one) => pasteLoud(one.text))))) ||
        // …or by how much this one makes, said straight over it under the last step: the
        // page may end before the other recipe's list does.
        (yieldAt >= 0 &&
          bare.slice(yieldAt + 1, at).every((between) => !between) &&
          at + 1 < lines.length &&
          [1, 2, 3].every(
            (n) => at + n >= lines.length || (!!bare[at + n] && pasteMeasured(bare[at + n])),
          )))
    ) {
      out(at, whole);
      nextOne = pasteLoud(line) ? pasteNamed(line) : line;
      [section, passed, ended, endAt, soft] = [
        'skip',
        pasteLoud(line) ? pasteNamed(line) : line,
        true,
        at,
        false,
      ];
      over = passed;
      continue;
    }
    // Whoever gave the recipe, under its name or under its last step: "Mrs. Harlan Voss,
    // Pelham Ridge", "(Auntie Beryl)".
    // Whoever wrote a post stands over it, with when: "Delphine Okafor", "March 3, 2026 at
    // 6:41 pm".
    if (
      posted &&
      at >= postAt &&
      !ingredients.length &&
      !method.length &&
      !marked &&
      pasteWhose.test(line) &&
      pasteCount(line) <= 3 &&
      pasteIsDated(bare[at + 1] ?? '')
    ) {
      found.source ||= line;
      out(at, whole);
      continue;
    }
    const giver =
      (here !== 'ingredients' || (section === 'top' && !ingredients.length)) &&
      !marked &&
      at > bare.findIndex(Boolean)
        ? pasteGiver(line)
        : '';
    if (giver) {
      // Over the name of the recipe, and under the end of some sentence, it is whoever gave
      // the recipe before this one: the page began in the middle of that, and none of it
      // is this recipe's.
      const tailOf =
        !ingredients.length &&
        !method.length &&
        top.length > 0 &&
        (pasteStop.test(top.at(-1).text) || /^\p{Ll}/u.test(top.at(-1).text)) &&
        (() => {
          for (let n = at + 1; n < lines.length && n <= at + 4; n++) {
            if (pasteMeasured(bare[n])) return false;
            if (
              gaps[n] &&
              !parts[n] &&
              nameLike(bare[n]) &&
              pasteCount(bare[n]) <= 8 &&
              !/[:：]$/.test(bare[n]) &&
              !pasteOver.test(pasteLow(bare[n]))
            )
              return true;
          }
          return false;
        })();
      if (tailOf) for (const one of top.splice(0)) out(one.at, one.line);
      else {
        found.source ||= giver;
        closedBy = method.length > 0;
      }
      out(at, whole);
      continue;
    }
    // A name and kisses under the steps, or kisses alone: "Mum xx".
    const kissed = method.length
      ? /^(?:(\p{Lu}[\p{L}.'’-]*(?: \p{Lu}[\p{L}.'’-]*)?)\s+)?(?:[xX]{1,6}|(?:[xX][oO])+[xX]?)$/u.exec(
          line,
        )
      : null;
    if (kissed && (at >= lines.length - 3 || !pasteVerbLed(line, true))) {
      if ((kissed[1] ?? '').length > 1) signer ||= kissed[1];
      out(at, whole);
      closing = true;
      parted = at < lines.length - 3;
      continue;
    }
    // The same at the end of the last thing a letter says: "Let me know how it turns out.
    // Fi x".
    const sealed =
      method.length && at >= lines.length - 3
        ? /^(.*[.!?…])\s+(\p{Lu}[\p{L}.'’-]*(?: \p{Lu}[\p{L}.'’-]*)?)\s+(?:[xX]{1,6}|(?:[xX][oO])+[xX]?)$/u.exec(
            line,
          )
        : null;
    if (sealed && pasteSentences(sealed[1]).every((s) => pasteIsTalk(s, true, true))) {
      if (sealed[2].length > 1) signer ||= sealed[2];
      out(at, whole);
      closing = true;
      continue;
    }
    // How a letter closes, and whose it was: "Love, Mum", or "Love," and "Mum" under it.
    const signed = pasteSigned.exec(line);
    if (signed && (ingredients.length || method.length)) {
      const sent = (signed[1] ?? '').trim().replace(pasteKisses, ''),
        next = (bare[at + 1] ?? '').replace(pasteKisses, ''),
        // "Love to Helen and the boys," has whose it was on the line under it.
        onward = !!sent && !pasteWhose.test(sent) && /[,–—-]$/.test(line),
        name = onward ? '' : sent,
        below = !name && pasteWhose.test(next) && !pastePart(next),
        late = at >= lines.length - 3,
        // Before the last lines a goodbye is one only with whose it was, set apart from it.
        sure = method.length > 0 && (below || (!!name && /^[^,!–—-]+[,!–—-]/.test(line)));
      if ((!onward || below) && (name ? pasteWhose.test(name) && (late || sure) : late || sure)) {
        out(at, whole);
        closing = true;
        if (name) signer ||= name.replace(/^from /i, '');
        else if (below) {
          signer ||= next;
          out(++at, lines[at]);
        }
        // What comes after it there is the letter's, and a page's under that.
        parted = !late;
        continue;
      }
    }
    // "Tip 2" on a line of its own only counts the notes.
    if (here === 'notes' && /^(?:tip|note|hint|idea)\s*#?\s*\d{1,2}\s*[.:)]?$/i.test(line))
      continue;
    // "Tip: use ripe bananas" is a note wherever it stands.
    const tip = aside.exec(line);
    if (tip) {
      notes.push({ at, text: tip[1], line: whole });
      continue;
    }
    // So is a line that begins as a part of the notes would: "Variations: add peas."
    const led = /^([^:：]{3,40})[:：]\s+(\S.*)$/.exec(line);
    if (led && /^(?:notes|named)$/.test(pastePart(led[1])) && pasteCount(led[2]) > 2) {
      notes.push({ at, text: line, line: whole });
      continue;
    }
    const where = {
        top: here === 'top' || here === 'about',
        card: here === 'top' && headed.has('ingredients'),
        list: here === 'ingredients',
        method: here === 'method',
        begun: method.length > 0,
        first: at === 0,
      },
      // "(serves 12, takes 2 hours)" says the same in brackets.
      inner = /^\((.+)\)[.!]?$/.exec(line),
      said =
        pasteSaid(line, bare[at + 1] ?? '', where) ||
        (inner && !/[()]/.test(inner[1]) ? pasteSaid(inner[1], '', where) : null) ||
        // Several things a card says, with bars between them, are a card's wherever they
        // stand.
        (/\s[|•·∙‧]\s/.test(line) && pasteSeveral(line, { top: true })
          ? pasteSaid(line, '', { top: true })
          : null);
    if (said && !(said.gone && inner)) {
      take(said, at);
      at += said.takes - 1;
      if (method.length > 0 && said.kind === 'serves') yieldAt = at;
      continue;
    }
    // "(for 6)" on a line of its own above the recipe, or "For 4 people", says how many.
    const many = here === 'top' && !marked ? pasteForMany.exec(inner ? inner[1] : line) : null;
    if (many && (inner || many[2])) {
      found.serves ||= many[1];
      continue;
    }
    // One sentence of a line says a card's detail, and the others nothing of the recipe:
    // "will do. feeds 4 by the way".
    if (
      (here === 'notes' || here === 'top' || here === 'method') &&
      line.length <= (greets && here === 'top' ? 300 : 120) &&
      /[.!?]\s+\S/.test(line)
    ) {
      // Before a letter's recipe everything is said to someone, whatever else it says.
      const opens = greets && here === 'top' && !ingredients.length && !method.length,
        each = line.split(/(?<=[.!?])\s+/),
        details = each.map((s) => pasteSaid(s.replace(/[.!?]+$/, ''), '', where)),
        detail = details.find(Boolean),
        idle = (s) =>
          pasteIsTalk(s, true, true) ||
          (pasteCount(s) <= 3 &&
            !pasteNoteLike.test(s) &&
            !pasteKeeps(s) &&
            !pasteMeasured(s) &&
            !pasteVerbLed(s, true));
      if (
        each.length <= (opens ? 6 : 3) &&
        details.filter(Boolean).length === 1 &&
        !detail.gone &&
        detail.takes === 1 &&
        (detail.kind === 'serves' || pasteTimed(detail.kind)) &&
        each.every((s, n) => details[n] || opens || idle(s))
      ) {
        take(detail, at);
        // The rest of a letter's opening may still name the dish.
        if (opens)
          top.push({ at, text: each.filter((s, n) => !details[n]).join(' '), line: whole });
        else
          each.forEach((s, n) => {
            if (!details[n]) out(at, s);
          });
        continue;
      }
    }
    // A card's line beside its others is the card's, whatever it is of: "Method: Stovetop"
    // between "Category: Dinner" and "Cuisine: Italian".
    if (
      (here === 'top' || here === 'notes') &&
      detail(line) &&
      !/^(?:notes|named)$/.test(pastePart(line.split(/[:：]/)[0])) &&
      !pasteNameLabel.test(line) &&
      (carded(bare[at - 1]) || carded(bare[at + 1]))
    ) {
      others.push({ at, text: line, line: whole });
      continue;
    }
    if (
      (here === 'ingredients' || here === 'method') &&
      ingredients.length &&
      !method.length &&
      howTo(line)
    ) {
      section = 'method';
      continue;
    }
    // A recipe typed in several parts, each with its own ingredients: the short line above
    // each "Ingredients" names the part, over its ingredients and over its steps. So does
    // the short line where the steps give way to more ingredients, with no heading at all.
    const before = last;
    if (state[at]) last = state[at];
    // A part named again where its steps begin: "For the cake" over what goes in, and once
    // more over what is done with it.
    if (
      !website &&
      state[at] === 'I' &&
      before === 'I' &&
      short(line) &&
      !pasteMeasured(line) &&
      state[bare.findIndex((later, n) => n > at && !!later)] === 'S' &&
      [...top, ...ingredients].some(
        (one) => one.at < at && same(one.text, line) && pasteMeasured(bare[one.at + 1] ?? ''),
      )
    ) {
      method.push({ at, text: line.replace(/\s*[:：]$/, '') + ':', line: whole, quiet: true });
      continue;
    }
    if (
      (!website &&
        lists.length > 1 &&
        parts[at + 1] === 'ingredients' &&
        (top.length || ingredients.length) &&
        short(line) &&
        !pasteAmount.test(line)) ||
      (state[at] === 'I' && before === 'S' && short(line) && !pasteMeasured(line))
    ) {
      const quiet = { at, text: line.replace(/\s*[:：]$/, '') + ':', line: whole, quiet: true };
      ingredients.push(quiet);
      method.push(quiet);
      continue;
    }
    // A browser's title bar, copied with its page: "Lentil Soup | Nettle & Crumb". What it
    // says, the page says again on lines of their own. The name of the dish comes first:
    // where the page says that again, the rest is the name of the site.
    const halves = here === 'top' && /\s[|•·–—-]\s/.test(line) ? line.split(/\s+[|•·–—-]\s+/) : [],
      known = halves.map((half) => {
        const low = pasteLow(half);
        return !!low && (standing.has(low) || standing.has(low.replace(/ recipes?$/, '')));
      });
    if (halves.length > 1 && halves.length <= 3 && known.some(Boolean)) {
      const rest = halves.filter((half, n) => !known[n]);
      if (rest.length && !known[0]) top.push({ at, text: rest.join(' – '), line: whole });
      else {
        if (rest.length) tabbed ||= rest.at(-1);
        out(at, whole);
      }
      continue;
    }
    // Off paper, the last word of a name in capitals stands under the rest of it and apart
    // from the list, however much it reads as the name of a part: "CHOCOLATE", "CAKE".
    if (
      !website &&
      here === 'ingredients' &&
      !ingredients.length &&
      !marked &&
      !gaps[at] &&
      !!gaps[at + 1] &&
      /^\p{L}[\p{L}'’-]+$/u.test(line) &&
      pasteLoud(line) &&
      top.length > 0 &&
      top.at(-1).at === at - 1 &&
      pasteLoud(top.at(-1).text)
    ) {
      top.push({ at, text: line, line: whole });
      continue;
    }
    // In a post, what stands alone over the whole list is what the post calls its recipe:
    // the name at the head of the page is the thread's.
    if (
      posted &&
      here === 'ingredients' &&
      !ingredients.length &&
      !marked &&
      !pasteMeasured(line) &&
      short(line) &&
      /^\p{Lu}/u.test(line) &&
      !/[:：]$/.test(line) &&
      !/^for\b/i.test(line) &&
      pasteMeasured(bare[at + 1] ?? '') &&
      !bare
        .slice(at + 2, postEnd)
        .some(
          (later, n) =>
            !!later &&
            state[at + 2 + n] === 'I' &&
            !pasteMeasured(later) &&
            pasteMeasured(bare[at + 3 + n] ?? ''),
        )
    ) {
      top.push({ at, text: line, line: whole, post: true });
      continue;
    }
    if (here === 'about') top.push({ at, text: line, line: whole, about: true });
    else if (here === 'top') top.push({ at, text: line, line: whole });
    else if (here === 'ingredients')
      ingredients.push({ at, text: line, marked, line: whole, gap: gaps[at] });
    else if (here === 'method') {
      // A bare number run into its step counts it too, where it is the next number: "2Add".
      const stuck = /^(\d{1,2})(?=\p{Lu}\p{Ll})/u.exec(line),
        due = method.filter((one) => one.numbered).length + 1,
        // A bare number and a space count a step where the next number does so too, and
        // what follows begins as a step does: "1 Chop the tomatoes", "2 Put everything".
        bareNo = /^(\d{1,2})\s+(?=\p{Lu}\p{Ll})/u.exec(line),
        counts =
          !!bareNo &&
          Number(bareNo[1]) === due &&
          pasteVerbLed(line.slice(bareNo[0].length), true) &&
          (due > 1 || bare.slice(at + 1).some((later) => /^2\s+\p{Lu}\p{Ll}/u.test(later))),
        text =
          stuck && Number(stuck[1]) === due
            ? line.slice(stuck[1].length)
            : counts
              ? line.slice(bareNo[0].length)
              : line.replace(pasteNumber, '');
      // "Step 2" on a line of its own only counts the steps.
      if (/^step\s*\d{1,2}\s*[.:]?$/i.test(text)) counted = at + 1;
      else if (text)
        method.push({
          at,
          text,
          line: whole,
          numbered: text !== line || counted === at,
          ...wrapped[at],
          // Set apart from the step before it, whatever else stood between them.
          gap:
            gaps[at] || (method.length > 0 && gaps.slice(method.at(-1).at + 1, at).some(Boolean)),
        });
    } else notes.push({ at, text: line, line: whole });
  }
  for (const tag of tags) out(lines.length, tag);
  for (const row of thread ? thread.gone : []) out(-1, row.trim());

  // Above the ingredients: the name, then what is said of the dish.
  const about = [],
    said = [],
    // A letter says hello first, and talks before it comes to the recipe.
    letter =
      !!thread ||
      ((envelope.size > 0 || boxed.size > 0) && !website) ||
      top.slice(0, 2).some((one) => pasteHello[0].test(pasteSentences(one.text)[0] ?? '')),
    sentences = (text) =>
      pasteSentences(text).flatMap((s) =>
        letter || closing ? s.split(/(?<=[!?])\s+(?=\p{Ll})/u) : [s],
      ),
    // What is only said to the reader says nothing of the dish.
    chat = top.filter((one) => sentences(one.text).every((s) => pasteIsTalk(s, true, true))),
    above = top.filter((one) => !chat.includes(one)),
    prose = (one) => !!one.about || pasteStop.test(one.text) || pasteRuns(one.text),
    // A page with its story: the name and what is said of the dish are the card's, not
    // the first line and every paragraph.
    story = website && (card >= 0 || above.filter(prose).length > 3);
  for (const one of chat) out(one.at, one.line);
  for (const one of above.filter((head) => head.running))
    if (above.some((other) => !other.running && !other.about && nameLike(other.text))) {
      out(one.at, one.line);
      above.splice(above.indexOf(one), 1);
    }
  // What stands over a page's running head is the page's too, where a name stands under
  // it: "WINTER TABLE" over "52 HEARTH QUARTERLY".
  const mast = bare.findIndex((line) => !!line && running.has(pasteLow(line))),
    topmost = mast > 0 ? above.filter((one) => one.at < mast) : [];
  if (
    topmost.length > 0 &&
    topmost.length <= 3 &&
    topmost.every((one) => !one.about && pasteCount(one.text) <= 14 && !/[.!?,]$/.test(one.text)) &&
    above.some(
      (one) => one.at > mast && !one.about && nameLike(one.text) && !pasteMeasured(one.text),
    )
  )
    for (const one of topmost) {
      out(one.at, one.line);
      above.splice(above.indexOf(one), 1);
    }
  // A name set in two lines: "SLOW-BRAISED LAMB SHOULDER", "WITH WHITE BEANS AND ANCHOVY".
  for (let at = 0; at + 1 < above.length; at++) {
    const [one, two] = [above[at], above[at + 1]];
    if (
      two.at === (one.end ?? one.at) + 1 &&
      !gaps[two.at] &&
      !one.about &&
      !two.about &&
      !one.running &&
      !two.running &&
      (/^(?:with|and|in|on|or|for|of|from|&)\s/i.test(two.text) ||
        // Off paper, the last word of a name drops to a line of its own, where capitals
        // are the name's and not the whole paste's: "SMOKY BEAN", "HOTPOT".
        (!website &&
          /^\p{L}[\p{L}'’-]+$/u.test(two.text) &&
          pasteCount(one.text) <= 4 &&
          !pasteCourses.test(pasteLow(one.text)) &&
          !pasteCourses.test(pasteLow(two.text)) &&
          ![...ingredients, ...method].some((other) => pasteLoud(other.text)))) &&
      // (Under a name in small letters, a line in small letters is set as something
      // else: what the dish comes with.)
      pasteLoud(one.text) &&
      pasteLoud(two.text) &&
      nameLike(one.text) &&
      !/[.!?:：,]$/.test(one.text) &&
      !/[.!?:：]$/.test(two.text) &&
      pasteCount(one.text) <= 8 &&
      pasteCount(two.text) <= 8
    ) {
      above.splice(at, 2, {
        ...one,
        text: one.text + ' ' + two.text,
        line: one.line + ' ' + two.line,
        end: two.at,
      });
      if (named.has(two.at)) named.add(one.at);
      // A third line may go on from the two.
      at--;
    }
  }
  // A caption puts a little picture after the name and goes on: "GARLIC PASTA 🍝 save this
  // for later!" The words after it in small letters are not the name.
  if (above[0] && pasteInside.test(above[0].text)) {
    const pieces = above[0].text.split(pasteInside).map((piece) => piece.trim()),
      rest = pieces.findIndex((piece, at) => at > 0 && /^\p{Ll}/u.test(piece)),
      name = rest > 0 ? pieces.slice(0, rest).filter(Boolean).join(' ') : '';
    if (name) {
      out(above[0].at, pieces.slice(rest).filter(Boolean).join(' '));
      above[0] = { ...above[0], text: name };
    }
  }
  // A line without what it says to the reader, or of the page: what is left says something
  // of the dish. '' when nothing is.
  const ofTheDish = (text, at) => {
    const all = sentences(text),
      kept = all.filter((s) => {
        if (!pasteIsTalk(s, true)) return !(website && pasteIsOfThePage(s));
        signer ||= pasteSigner(s);
        return false;
      });
    if (!kept.length) out(at, text);
    else for (const s of all) if (!kept.includes(s)) out(at, s);
    return kept.length === all.length ? text : kept.join(' ');
  };
  let title = '',
    guessed = false;
  const call = (text) => {
      const name = text
        .replace(pasteNameLabel, '')
        .replace(/^recipe\s*(?:(?:for|of)\b\s*[:：–-]?|[:：–-])\s*/i, '')
        // The shelf a shared cookbook keeps its page on: "Cookbook:Brown Onion Gravy".
        .replace(/^\p{Lu}\p{Ll}{2,14}:(?=\p{Lu})/u, '')
        .replace(/[®™]/g, '')
        .replace(/\s*[:：]$/, '')
        .trim()
        .slice(0, 200);
      return pasteLoud(name) ? pasteNamed(name) : name;
    },
    // What stands over a name and is none: the day, an e-mail's subject, the page of a book.
    subject = /^(?:(?:subject|re|fwd?|fw)\s*:\s*)+/i,
    // One of a row of a page's buttons: single words, a line each with nothing between,
    // three of them or more, and no word of the recipe. ("All", "Images", "Videos")
    oneWord = (at) => /^\p{L}+$/u.test(bare[at] ?? ''),
    rowed = (one) => {
      if (!website || !oneWord(one.at)) return false;
      let [from, to] = [one.at, one.at];
      while (oneWord(from - 1) && !gaps[from]) from--;
      while (oneWord(to + 1) && !gaps[to + 1]) to++;
      const word = norm(one.text);
      return (
        to - from >= 2 &&
        ![...ingredients, ...method].some((other) =>
          norm(other.text)
            .split(/[^a-z]+/)
            .includes(word),
        )
      );
    },
    // The first line that is none of them.
    lead = above.find((one) => !rowed(one)),
    // Whose a page says it is, at its foot: "© 2026 The Tin Kettle".
    owners = new Set(
      bare.flatMap((line) =>
        [
          /(?:©|\([cC]\)|\b[Cc]opyright\b)\s*(?:©\s*)?(?:\d{4}(?:\s*[-–]\s*\d{2,4})?,?\s*)?(?:by\s+)?(\p{Lu}[^.|,©]{2,40})/u.exec(
            line,
          )?.[1],
          /^(\p{Lu}[^.|,©]{2,40}?)\s*©\s*\d{4}/u.exec(line)?.[1],
        ]
          .filter(Boolean)
          .map((name) => pasteLow(name.replace(/\s+all rights reserved.*$/i, ''))),
      ),
    ),
    scrap = (one) =>
      rowed(one) ||
      // What a page signs itself as is its own name, and not the dish's.
      (website && owners.has(pasteLow(one.text))) ||
      pasteIsDay(one.text) ||
      subject.test(one.text) ||
      (pasteLoud(one.text) && /^\d+\s/.test(one.text)) ||
      // "COOKERY 83" over another line that could be the name.
      (pasteLoud(one.text) &&
        /\s\d{1,3}$/.test(one.text) &&
        pasteCount(one.text) <= 4 &&
        above.some(
          (other) =>
            other.at > one.at && !other.about && nameLike(other.text) && !pasteMeasured(other.text),
        )) ||
      (pasteCourses.test(one.text) && pasteCount(one.text) <= 3),
    // What begins as talk does is no name: "ok the spritz from last night, nonna's way".
    talky = (one) => /^(?:ok(?:ay)?|anyway)[, ]/i.test(one.text),
    fits = above.filter(
      (one) =>
        !one.about &&
        !scrap(one) &&
        !talky(one) &&
        !(letter && pasteSpoken.test(one.text)) &&
        !/^how to\b/i.test(one.text) &&
        // Whoever wrote it is not what it is called.
        !(found.source && same(one.text, found.source)) &&
        pasteCount(one.text) <= 10 &&
        one.text.length <= 90 &&
        /\p{L}{2}/u.test(one.text) &&
        (named.has(one.at) || !prose(one)),
    ),
    // How much says a line is the name: the recipe speaks of the same things, a page says
    // it twice, it is where the page's path ends, and what follows it is whose it is, when
    // it was written or what its readers made of it.
    recipe = norm([...ingredients, ...method].map((one) => one.text).join('\n')),
    until = endAt < 0 ? lines.length : endAt,
    crumbs = bare
      .filter((line) => /\s[>/|›»→]\s/.test(line) && pastePages(line) === 2)
      .map((line) => pasteLow(line.split(/\s+[>/|›»→]\s+/).pop())),
    // How often each line stands in the recipe's part of the paste.
    stands = bare
      .slice(0, until)
      .reduce(
        (all, line) => all.set(pasteLow(line), (all.get(pasteLow(line)) ?? 0) + 1),
        new Map(),
      ),
    scores = new Map(),
    score = (one) => {
      if (!scores.has(one)) scores.set(one, weigh(one));
      return scores.get(one);
    },
    weigh = (one) => {
      const words = [
          ...new Set(
            norm(one.text)
              .split(/[^a-z]+/)
              .filter(
                (word) =>
                  word.length > 2 &&
                  !pasteSmall.has(word) &&
                  !pasteSorts.has(word) &&
                  !pastePraise.has(word),
              )
              .map((word) => word.replace(/(?:ies|es|s|y)$/, '')),
          ),
        ],
        next = bare[one.at + 1] ?? '',
        // What a name says in brackets after it is a remark: "(finally got it right)".
        unsaid = one.text.replace(/\s*\([^()]*\)$/, ''),
        big = unsaid.split(' ').filter((word) => /^["“(]?\p{Lu}/u.test(word)).length;
      let n = Math.min(3, words.filter((word) => word.length > 2 && recipe.includes(word)).length);
      // A single word the recipe never says is one of the page's buttons or labels, however
      // often it stands there and whatever stands under it: "Videos", "Messages" and a
      // number, "Joined" and a day.
      const button = n === 0 && pasteCount(one.text) === 1;
      if (stands.get(pasteLow(one.text)) > 1 && !button) n += 3;
      if (crumbs.includes(pasteLow(one.text))) n += 2;
      if (
        !button &&
        (pasteRates(next) ||
          pasteIsDated(next) ||
          /^(?:by|recipe by|recipe courtesy of|submitted by)\s+\S/i.test(next))
      )
        n += 2;
      // Words that run on in small letters say what a picture shows.
      if (pasteCount(unsaid) >= 7 && big * 2 < pasteCount(unsaid)) n -= 2;
      return n;
    },
    // The first line is the name, as a recipe is written down; in a letter, the last line
    // before the recipe begins. Another line takes its place only where far more says so.
    base = letter
      ? (fits.findLast((one) => named.has(one.at)) ?? fits.at(-1) ?? null)
      : lead && !lead.about && !scrap(lead) && !pasteRuns(lead.text) && !talky(lead)
        ? lead
        : null,
    rivals = fits.filter(
      (one) => one !== base && (named.has(one.at) || /^[\p{Lu}\d"“]/u.test(one.text)),
    ),
    best = rivals.reduce((most, one) => (!most || score(one) > score(most) ? one : most), null);
  let head = base;
  if (base ? best && score(best) >= score(base) + 2 : best)
    head = base || named.has(best.at) || score(best) > 0 ? best : null;
  if (!head && !letter) head = rivals.find((one) => named.has(one.at)) ?? null;
  // What a post calls its recipe.
  head = above.find((one) => one.post) ?? head;
  // A card says which line is the name: "Recipe name: Cheese Scones".
  head = above.find((one) => !one.about && pasteNameLabel.test(one.text)) ?? head;
  // A caption puts a little picture after the name and goes on: "GARLIC PASTA 🍝 save this
  // for later!" Words after it in small letters are not the name. A picture inside a name
  // ("Spicy 🌶 Chicken Tacos") is only taken out.
  if (head && pasteInside.test(head.text)) {
    const pieces = head.text.split(pasteInside).map((piece) => piece.trim()),
      rest = pieces.findIndex((piece, at) => at > 0 && /^\p{Ll}/u.test(piece)),
      name = (rest > 0 ? pieces.slice(0, rest) : pieces).filter(Boolean).join(' ');
    if (name) {
      if (rest > 0) out(head.at, pieces.slice(rest).filter(Boolean).join(' '));
      head = above[above.indexOf(head)] = { ...head, text: name };
    }
  }
  // "Cheese scones (makes 8)": what stands in brackets after the name is the card's.
  const trailing = head ? /^(.*\S)\s*\(([^()]{1,40})\)$/.exec(head.text) : null,
    besides = trailing ? pasteSaid(trailing[2], '', { top: true }) : null;
  if (
    besides &&
    besides.takes === 1 &&
    !besides.gone &&
    !besides.more &&
    (besides.kind === 'serves' || pasteTimed(besides.kind))
  ) {
    take(besides, head.at);
    head = above[above.indexOf(head)] = { ...head, text: trailing[1] };
  }
  // "(for 6)" after the name says how many, and "(the one from the bake sale!)" is said to
  // whoever it was sent to.
  const shorn = (text, at) => {
    const bracket = /^(.*\S)\s*\(([^()]{1,60})\)$/.exec(text),
      many = bracket
        ? /^(?:enough )?for (\d{1,3}(?:\s*[-–]\s*\d{1,3})?)(?: (?:people|persons|servings|portions))?$/i.exec(
            bracket[2],
          )
        : null;
    if (many) found.serves ||= many[1];
    if (
      !many &&
      !(
        bracket &&
        (/!$/.test(bracket[2]) ||
          /^(?:the|that|those|these) ones?\b/i.test(bracket[2]) ||
          pasteSpoken.test(bracket[2]))
      )
    )
      return text;
    out(at, '(' + bracket[2] + ')');
    return bracket[1];
  };
  if (head) {
    const less = shorn(head.text, head.at);
    if (less !== head.text) head = above[above.indexOf(head)] = { ...head, text: less };
  }
  // "Dal - from Mrs Okafor" says whose it is after the name.
  const given = head
    ? /^(.{2,60}?)\s*(?:[–—-]\s+|,\s+|\(\s*)(?:from|by|via|courtesy of)\s+(?!Scratch\b|Frozen\b|Memory\b|Home\b|Leftovers?\b)(\p{Lu}[\p{L}.'’-]*(?:\s+\p{Lu}[\p{L}.'’-]*){0,2})\s*\)?$/u.exec(
        head.text,
      )
    : null;
  if (given) {
    found.source ||= given[2];
    head = above[above.indexOf(head)] = { ...head, text: given[1] };
  }
  if (head) title = call(head.text);
  // In a story, one thing said of the dish is kept. Where the name stands a second time, over
  // a card, it is the last thing said after it, before the list: the card's own. Where there
  // is no card, it is the first thing the story says.
  let summary = -1;
  if (story) {
    const from = title
        ? above.reduce((last, one, at) => (same(one.text, head.text) ? at : last), -1)
        : -1,
      twice = !!title && bare.filter((line) => same(line, head.text)).length > 1;
    above.forEach((one, at) => {
      if (
        at > from &&
        (twice || summary < 0) &&
        prose(one) &&
        !pasteSentences(one.text).every(pasteIsOfThePage)
      )
        summary = at;
    });
  }
  let subjected = '';
  above.forEach((one, at) => {
    if (one === head || (title && !prose(one) && same(one.text, head.text))) return;
    // What begins as talk is said to whoever it was sent to: the name can be in it, and
    // nothing else of the recipe is.
    if (talky(one)) return out(one.at, one.line);
    // What stands over the name: what course it is, or nothing of the recipe's at all.
    if (scrap(one) && (!head || one.at < head.at)) {
      if (pasteCourses.test(one.text)) found.course ||= one.text;
      else if (subject.test(one.text)) subjected ||= one.text.replace(subject, '');
      return out(one.at, one.line);
    }
    // A story says how much its recipe makes in a sentence of its own: "Makes about 1
    // litre."
    if (prose(one) && !found.serves) {
      const told = sentences(one.text);
      for (const s of told.length > 1 ? told : []) {
        const many = pasteCount(s) <= 6 && pasteSaid(s.replace(/[.!]+$/, ''), '', { top: true });
        if (many && many.kind === 'serves' && !many.more && !many.kept) found.serves ||= many.value;
      }
    }
    // In a letter, what comes before the recipe is said to whoever it was sent to.
    if (letter && (!head || one.at < head.at)) return out(one.at, one.line);
    // In what was copied out of a book, what stands over the name is the end of what the
    // book said before it.
    if (book && head && one.at < head.at) return out(one.at, one.line);
    // Over a post, what a page says in sentences is said of something else.
    if (posted && one.at < postAt && prose(one)) return out(one.at, one.line);
    if (prose(one)) {
      if (story && at !== summary) return out(one.at, one.line);
      // A few words that only ask the reader something are the page's: "Ready to make?"
      if (website && /^[^.!?]{1,40}\?$/.test(one.text) && pasteCount(one.text) <= 5)
        return out(one.at, one.line);
      // Whole sentences: what they say of the dish is kept, what they say of the page is not.
      const kept = ofTheDish(one.text, one.at);
      if (kept) (website ? about : said).push(kept);
    } else if (website) out(one.at, one.line);
    else said.push(one.text);
  });
  if (!title) {
    const words = website ? about : said;
    title = pasteNameFrom(
      [
        ...above.filter(talky).map((one) => one.text),
        ...words,
        ...top.filter((one) => !above.includes(one) || letter).map((one) => one.text),
        // In a chat, whoever asked for the recipe said what it is: "whats the recipe for
        // those yoghurt flatbreads".
        ...(thread ? thread.gone : []),
      ],
      lines.join('\n'),
    );
    guessed = !!title;
    // What an e-mail was about, where it says so and the letter itself does not.
    if (
      !title &&
      !subjected &&
      !/^(?:\(?no subject\)?|(?:the |that |this |my |your |a )?recipes?)$/i.test(mailed)
    )
      subjected = mailed;
    if (!title && subjected) title = call(subjected.replace(/[.!…]+$/, ''));
    // A first line that is one short sentence is the name after all.
    const first = above[0];
    if (
      !title &&
      !letter &&
      first &&
      !first.about &&
      !scrap(first) &&
      pasteCount(first.text) <= 12 &&
      first.text.length <= 90
    ) {
      title = call(shorn(first.text.replace(/[.…]+$/, ''), first.at));
      const at = words.indexOf(first.text);
      if (at >= 0) words.splice(at, 1);
    }
  }
  if (book) found.source ||= book;
  if (sizes) found.serves ||= sizes;
  // Whose it is, where no line says: a page's own name, where the page speaks of itself
  // by it again, and whoever the recipe is called after.
  if (website && !found.source && head && fits[0] && fits[0].at < head.at) {
    const site = fits[0].text.replace(/[®™©]/g, '').trim(),
      low = pasteLow(site);
    if (
      pasteCount(site) <= 4 &&
      /^\p{Lu}/u.test(site) &&
      low.length > 3 &&
      bare.filter((line) => pasteLow(line.replace(/[®™©]/g, '')).includes(low)).length > 1
    )
      found.source = site;
  }
  // …and what it signs itself as at its foot, where that stands at its head as well.
  if (website && !found.source) {
    const own = above.find((one) => owners.has(pasteLow(one.text)));
    if (own) found.source = own.text.replace(/[®™©]/g, '').trim();
  }
  // A page names itself where it greets the reader, or asks something of them: "Cookies on
  // Eat Well Northshire", "From Open Kitchen Wiki, the cookbook anyone can edit". Where it
  // speaks of itself by that name again, that is whose the recipe is.
  if (website && !found.source) {
    const selfNamed = bare
      .map(
        (line) =>
          /^(?:From|Cookies on|Welcome to|About|More from|Follow|Join|Support|Subscribe to|Sign up to|New to)\s+((?!(?:This|The|These|Our|Us|Me|My|Your|Now|Here)\b)\p{Lu}[\p{L}&'’.-]*(?:\s+(?:&\s+)?\p{Lu}[\p{L}&'’.-]*){1,3})(?=$|,\s+(?:the|a|an|your|our)\s)/u.exec(
            line.replace(/[®™©]/g, ''),
          )?.[1] ?? '',
      )
      .find(
        (name) =>
          !!name &&
          !pasteLow(title).includes(pasteLow(name)) &&
          bare.filter((line) => pasteLow(line.replace(/[®™©]/g, '')).includes(pasteLow(name)))
            .length > 1,
      );
    if (selfNamed) found.source = selfNamed;
  }
  if (!found.source && title) {
    const own = /^([\p{L}-]+(?:\s+[\p{L}.-]+){0,2})['’]s\s+\S/u.exec(title),
      words = own ? own[1].split(/\s+/) : [];
    if (
      words.length &&
      pasteKin.has(words[0].toLowerCase()) &&
      words.slice(1).every((word) => /^\p{Lu}/u.test(word))
    )
      found.source = own[1];
  }
  // Whose it is, said in passing by one of the family: "the stew mum makes", "nonna's way".
  if (!found.source && !website)
    for (const words of [title, ...above.filter(talky).map((one) => one.text), ...said]) {
      const whose =
        /(?:^|[\s,])([\p{L}-]+)(?:['’]s (?:way|recipe|version|one)|\s(?:makes|made|used to make|always (?:makes|made)))(?![\p{L}])/iu.exec(
          words,
        );
      if (whose && pasteKin.has(whose[1].toLowerCase())) {
        found.source = whose[1][0].toUpperCase() + whose[1].slice(1);
        break;
      }
    }

  for (const one of others)
    if (website) out(one.at, one.line);
    else said.push(one.text);
  // Whether the method speaks of what a line names, as it does of anything that goes in.
  const making = norm(method.map((one) => one.text).join(' ')),
    speaks = (words) =>
      norm(words)
        .split(/[^a-z]+/)
        .some(
          (word) =>
            word.length > 3 &&
            !pasteSmall.has(word) &&
            !pasteVerbs.has(word) &&
            making.includes(word.replace(/(?:es|s)$/, '')),
        ),
    sorted = pasteIngredients(
      ingredients,
      website,
      out,
      (words, at) => {
        const kept = ofTheDish(words, at);
        if (kept) said.push(kept);
      },
      speaks,
    ),
    // Someone who says "Here's a recipe" and "Let me know" says goodbye as well.
    chatty =
      letter ||
      closing ||
      chat.length > 0 ||
      lines.some((line) => pasteSentences(line).some((s) => pasteIsTalk(s))),
    steps = pasteMethod(
      method,
      website,
      out,
      chatty,
      (one) => notes.push({ at: one.at, text: one.text, line: one.line, head: !!one.head }),
      (many, at) => take(many, at),
    );
  notes.sort((a, b) => a.at - b.at);
  // The notes: without the page's own sentences, and without a named heading left bare.
  const noted = [];
  notes.forEach((one, at) => {
    if (one.head) {
      if (notes[at + 1] && !notes[at + 1].head) noted.push(one.text);
      return;
    }
    const kept = ofTheDish(one.text, one.at);
    if (kept) noted.push(kept);
  });
  while (noted.length && /[:：]$/.test(noted.at(-1)) && pasteCount(noted.at(-1)) <= 4) noted.pop();
  // A paste with no sign of a page in it is kept whole: what stands under "Equipment" or
  // "Comments" there is the cook's own, and goes with the notes under its heading.
  if (!website) {
    let head = null;
    for (const one of skipped) {
      // Another recipe is no note to this one.
      if (one.other) continue;
      if (one.head !== head && one.head) noted.push(pasteHeading(one.head));
      head = one.head;
      noted.push(one.text);
    }
  }
  // Whoever signed with the first of their names has the whole of it over the letter.
  if (signer && mailer.toLowerCase().startsWith(signer.toLowerCase() + ' ')) signer = mailer;
  found.source ||=
    // A letter sent to all its readers is its sender's, whoever signs it off.
    (website ? mailer : '') ||
    signer ||
    (thread && /\p{L}/u.test(thread.sender) && !/\d{4}/.test(thread.sender) ? thread.sender : '') ||
    mailer ||
    domain ||
    tabbed;

  // How long it takes: the whole of it where that is said, else its parts.
  const total = times.find(([kind]) => kind === 'total'),
    pieces = [];
  for (const [kind, value, label] of times) {
    const name =
      kind === 'prep'
        ? 'Prep'
        : kind === 'cook'
          ? 'Cook'
          : pasteHeading(label.replace(/\s*time$/i, '')).slice(0, -1);
    if (kind !== 'total' && !pieces.some((p) => p.startsWith(name + ' ')))
      pieces.push(name + ' ' + value);
  }
  // Times that came with no label: the longest of them is the whole.
  const longest = loose.sort((a, b) => pasteMinutes(b) - pasteMinutes(a))[0] || '';
  return {
    title,
    course: found.course,
    serves: found.serves,
    time: total ? total[1] : pieces.join(' · ') || longest,
    source: found.source,
    ingredients: sorted.lines.join('\n'),
    method: steps.join('\n'),
    notes: [...said, ...noted].join('\n'),
    about: about.join(' '),
    guessed,
    left: left.sort((a, b) => a[0] - b[0]).map(([, words]) => words),
    prices: sorted.prices,
    // Of a paste kept whole, only another recipe is left out by its name.
    under: website ? under : nextOne && skipped.some((one) => one.other) ? [nextOne] : [],
    unread: readable.unread,
  };
}

/** In a few words, what a paste was sorted into. (What was left out of it: leftOutHtml.) */
function sortedWords(found) {
  const count = (text) => recipeParts(text).filter((part) => part.kind === 'item').length,
    n = count(found.ingredients),
    m = count(found.method);
  if (!n && !m)
    return found.unread
      ? 'That is a great deal of text, and no ingredients or steps could be told apart in the first part of it. Paste only the recipe.'
      : 'No ingredients or steps could be told apart in that. Paste the whole recipe, a line for each ingredient and each step.';
  const some = (count, one, many) => count + ' ' + (count === 1 ? one : many);
  return (
    'Sorted into ' +
    [
      found.title ? 'a name' : '',
      n ? some(n, 'ingredient', 'ingredients') : '',
      m ? some(m, 'step', 'steps') : '',
    ]
      .filter(Boolean)
      .join(', ')
      .replace(/, ([^,]*)$/, ' and $1') +
    '.' +
    (found.guessed
      ? ' The name was worked out from what is said of it, so check it.'
      : found.title
        ? ''
        : ' No name was found in it, so give it one.') +
    (found.unread ? ' That was a great deal of text: only the first part of it was read.' : '') +
    ' Check the boxes below, then save.'
  );
}

// ---- In the form ----------------------------------------------------------------------------
// What a page calls a course, as the form's own choices call it.
const pasteCourseNames = {
  breakfast: /^(?:breakfast|brunch)/,
  starter: /^(?:starter|appeti[sz]er|first course|hors)/,
  main: /^(?:main|dinner|lunch|supper|entree)/,
  side: /^(?:side|accompaniment)/,
  dessert: /^(?:dessert|sweet|pudding)/,
  baking: /^(?:baking|bread|baked|pastr)/,
  snack: /^snack/,
  drink: /^(?:drink|beverage|cocktail|smoothie)/,
  sauce: /^(?:sauce|condiment|dressing|dip|marinade)/,
};
/**
 * Which of a form's own choices a page's course is ("Main Course, Dinner" is Main), or ''
 * when it is none of them.
 */
function pasteCourse(said, choices) {
  const known = (choices || []).filter(Boolean);
  for (const piece of String(said ?? '').split(/\s*(?:[,/&|]|\band\b)\s*/)) {
    const words = pasteLow(piece);
    if (!words) continue;
    const same = known.find((choice) => pasteLow(choice) === words);
    if (same) return same;
    for (const [name, is] of Object.entries(pasteCourseNames))
      if (is.test(words)) {
        const choice = known.find((c) => pasteLow(c) === name);
        if (choice) return choice;
      }
  }
  return '';
}
/**
 * What was left out of a paste, for the reader to see: what the page says of the dish, with
 * a button that puts it in the notes, and the page's own lines under a fold.
 */
function leftOutHtml(found) {
  const lines = found.left || [],
    under = found.under || [],
    shown = 40;
  if (!found.about && !lines.length && !found.prices && !under.length) return '';
  const some = (count, one, many) => count + ' ' + (count === 1 ? one : many),
    list = (names) => names.join(', ').replace(/, ([^,]*)$/, ' and $1'),
    counted = [
      lines.length
        ? (lines.length === 1 ? '1 line that is' : lines.length + ' lines that are') +
          ' no part of the recipe'
        : '',
      found.prices ? some(found.prices, 'price', 'prices') + ' beside the ingredients' : '',
      under.length ? 'what stood under ' + list(under) : '',
    ].filter(Boolean);
  return (
    (found.about
      ? '<p class="small">The page says of it: <q>' +
        esc(found.about) +
        '</q> <button type="button" class="chip" data-about>Put this in Notes</button></p>'
      : '') +
    (counted.length
      ? '<details><summary>Left out: ' +
        esc(list(counted)) +
        '</summary>' +
        (lines.length
          ? '<ul>' +
            lines
              .slice(0, shown)
              .map((line) => '<li>' + esc(line) + '</li>')
              .join('') +
            (lines.length > shown ? '<li>and ' + (lines.length - shown) + ' more</li>' : '') +
            '</ul>'
          : '') +
        '<p class="small">None of this was put in a box. Copy across anything that is the recipe’s after all.</p></details>'
      : '')
  );
}
/**
 * Puts the place to paste a recipe at the top of the form for a new one (collections.js
 * draws the form). What is pasted fills the form's own boxes; saving is still the form's.
 */
function pasteRecipeInto(schema, record, form) {
  if (record || !isRecipeSet(schema)) return;
  $('#item-fields').insertAdjacentHTML(
    'afterbegin',
    '<details class="paste-recipe"><summary>Paste a recipe</summary><label>The whole recipe, as text<textarea id="recipe-paste" rows="7" placeholder="Its name, what goes in it and how it is made, copied from anywhere."></textarea></label><p><button type="button" id="recipe-sort" class="chip bookcase-done">Sort it into the boxes below</button></p><p class="small">Only what you paste is read. Nothing is fetched from a website.</p></details><p class="small paste-said" id="recipe-sorted" role="status"></p><div class="paste-left" id="recipe-left" hidden></div>',
  );
  // What the last sorting put in each box, so that sorting again takes back what it put
  // and leaves alone what was typed.
  const put = new Map();
  $('#recipe-sort').onclick = () => {
    const found = recipeFromText($('#recipe-paste').value),
      aside = $('#recipe-left');
    $('#recipe-sorted').textContent = sortedWords(found);
    if (!found.ingredients && !found.method) return;
    const course = form.elements.namedItem('course'),
      boxes = {
        Title: found.title,
        serves: found.serves,
        time: found.time,
        source: found.source,
        ingredients: found.ingredients,
        method: found.method,
        notes: found.notes,
        course:
          course?.options && found.course
            ? pasteCourse(
                found.course,
                [...course.options].map((option) => option.value),
              )
            : '',
      };
    for (const [id, value] of Object.entries(boxes)) {
      const input = form.elements.namedItem(id);
      if (!input || !('value' in input) || input.type === 'file') continue;
      if (value) input.value = value;
      else if (put.has(id) && input.value === put.get(id)) input.value = '';
      put.set(id, value);
    }
    aside.innerHTML = leftOutHtml(found);
    aside.hidden = !aside.innerHTML;
    const more = aside.querySelector('[data-about]');
    if (more)
      more.onclick = () => {
        const notes = form.elements.namedItem('notes');
        if (!notes) return;
        notes.value = [found.about, notes.value.trim()].filter(Boolean).join('\n');
        put.set('notes', notes.value);
        more.closest('p').remove();
        aside.hidden = !aside.innerHTML.trim();
      };
    $('#item-fields').querySelector('.paste-recipe').open = false;
    form.elements.namedItem('Title')?.focus();
  };
}
