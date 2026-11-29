# Kid-safe search (Stage 4)

A child taps the big yellow **🔍 Search** button on the home map, in a land, or in Study Land, then types a word or
taps a picture. Search looks **only inside the app's own checked library** on the phone (lands, places, animal /
letter / number / flag / prayer cards, Study shelves, house things, Bible stories, countries with their cards,
games, stories and quizzes). It never goes to the open web and sends nothing anywhere.

## Privacy (COPPA / GDPR-K)

- What is typed is **never stored, logged, sent or put in the address**. There is no history and no "recent searches".
  The box is emptied when a result opens, when the child leaves search, and when a blocked word is typed.
- The search box is not in a form, has no `name`, and has autocomplete, autocorrect, auto-capitalise and spellcheck off
  (the phone keyboard itself may still learn words - the app cannot control that).
- No microphone / voice input (pilot rule). `tools/test_search.py` proves: no network request while typing, nothing
  written to localStorage / sessionStorage / IndexedDB / cookies, the address and history unchanged.

## How it works

- `search.js` part 1 is a small pure engine (also run by node in `tools/test_search_engine.js`); part 2 is the screen.
- **The index is built on the phone each time search opens** from what the library has (a few hundred entries,
  under 20 ms). Nothing to rebuild: a new country, card, game, story or Bible book is searchable as soon as it is in the
  library. Drafts are excluded wherever the channel strips them (live strips drafts; test/preview show them).
- Matching (blueprint 08 §9): text is normalised (accents and punctuation removed, apostrophes joined, any alphabet
  kept); exact and prefix matches first, then editor-reviewed **synonyms** (`lion` = `Ari` = `big cat`), then bounded
  typo matching: none under 4 letters, 1 change from 4 letters, 2 changes from 7. When only typo matches are found the
  screen shows **"Did you mean Elephant?"** - it never silently replaces the word. Small words (the, a, my, find...) are
  ignored in longer searches. Results the child's age band cannot play (Little 5-7 vs Big 8-13 games) are removed
  before showing. Input is capped at 80 letters.
- **Scope**: from home, all lands. From a land, that land first (labelled, with an "All lands" button); when nothing
  is found there, all lands are shown with "Nothing in Nature Land. Here is what I found in all lands."
- **Picture buttons** (Animals, Countries, Letters, Numbers, Bible stories, Prayers, Stories, Quizzes, Games, Home
  things, plus the six lands) for children who cannot type yet.
- **States**: results, no match ("We couldn't find that in our library. Try a shorter word, or choose a land."),
  blocked ("Let's search for something else!"), needs internet (a country not downloaded yet / a Bible story never
  opened, while offline), and the help line.

## Words that are blocked, and the help line

- `blocked.words` (whole words) and `blocked.parts` (inside words) are stored **ROT13** in the rules so the file does
  not show them plainly. Use `python3 tools/search_words.py --list | --add WORD [--lang fr] | --remove WORD | --check TEXT`.
  The check undoes simple tricks (`sh!t`, `p0rn`, `f u c k`, repeated letters). A blocked search shows only
  "Let's search for something else!", empties the box and **never shows the word back**. Only the child's own language
  chain is checked (French `bite` is an ordinary English word).
- The validator refuses any title, keyword or synonym in the library that the list would block (this is how
  "Nigeria" was caught and the part was removed). Ordinary curriculum words (body, death, Cain killed Abel) are not
  blocked - tested.
- **Help words** (`help.words`: help, scared, hurt me, bullied, j'ai peur...) show Ezra with: "If something is
  worrying you, talk to a trusted grown-up. If you are in danger now, ask for urgent local help." Results still show
  (help words themselves are not searched for). "Need help staying safe?" is always at the bottom. Little Explorers
  hear it; Big Explorers only when they tap 🔊 or have Read to me on. **This wording needs a safeguarding review.**

## Voice

Little (5-7): the prompt is read when search opens, and "Here is what I found!" + the first result about 1 second
after typing stops (not on every letter). Big (8-13): silent unless Read to me is on; every result has its own 🔊.
All lines are recorded clips (E3 voice in English, the French voice in French) - no text-to-speech. Result voice reuses
existing clips (card lines, Bible cover lines, game and story titles); new clips exist for land / place / shelf /
country names, picture buttons and the search lines (`tools/voice_jobs.py` finds them; the validator errors when an
English clip is missing).

## Everything is data: `content/src/core/search.json`

One `search-rules` record (`ew.searchrules.default`, schema `$defs.searchRules`): on/off (`enabled`), where the
button shows (`entry`), scope, input limits, typo distances, max results, `kindBoost` (which result comes first when
two match equally - the country before its flag card), voice per age band, spoken lines, screen labels, kind names,
picture buttons, synonyms, small words, blocked words and help words, all in English and French.

**It is `draft`**: the live site has no Search button until Emmanuel approves. To go live: set `"status": "published"`,
run `python3 tools/content_build.py`, test, publish (see authoring-guide "Publishing to the live site"). The French
text is a machine draft waiting for a fluent review.

## Tests

- `node tools/test_search_engine.js` - normalising, synonyms, typos, "Did you mean", stop words, age / scope,
  blocked tricks and false positives, help words, input cap, speed on 2,000 entries.
- `python3 tools/test_search.py [shots]` - phone portrait 390x844: everything above in a real browser, French,
  offline, tap targets >= 48 px, button names, no console errors; Python and JS agree on normalising / blocking / help.
