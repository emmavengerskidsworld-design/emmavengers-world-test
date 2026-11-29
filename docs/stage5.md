# Stage 5: family and home features (draft, test site only)

Built 29 Nov 2026 on branch `stage5-foundation`. Everything is data in one **draft** record,
`content/src/core/experience.json` (`ew.experience.app`, type `experience`). The live channel does not carry it,
so the live site is unchanged; the test/preview sites and localhost read the preview channel and show it.
`stage5.js` / `stage5.css` do nothing when the record is missing.

## What the record holds
| Part | Data | Screen |
|---|---|---|
| First launch | `firstLaunch.steps` (welcome, language, explorer, comfort, promise) | `s5first` |
| Little / Big Explorers | `explorers` (age bands; stored in `emmaCtryPrefs.age`, shared with quiz and country) | first launch, Parents' Corner |
| Accessible land list | `landList` (reads the land records through `EWLib.find`) | `s5lands` |
| Treasure | `treasure` (free stickers per land after `stickerAfter` activities, badges with rules, daily goal). `shop` must be `false` (schema const + validator) | `s5treasure` |
| Country of the Day | `countryOfDay.sources` (country packs, then the countries deck) | card on home |
| Comfort | `comfort` (quiet, less movement, captions, sound effects) | Parents' Corner, first launch |
| Missions | `missions` (gentle / firm, grown-up confirms) | `s5mission` |
| Together Time | `together` | `s5together` |
| Screen limit | `screenLimits` (warn, time up, extend with grown-up, offline ideas) | `s5timeup` |
| Bedtime | `bedtime` (prayer, story module, music off, dim) | `s5bedtime` |
| Promise | `promise` | `s5promise` |
| Privacy | `privacy` (DRAFT, checked against this build) | `s5privacy` |
| Samples | `samples.map`, `samples.intro` (draft art, Emmanuel to approve) | home map, `s5intro` |

Which settings a parent may change, and their limits, live in `ew.settings.app` (`parentsMayChange`, clamped).
On the test channel missions and Together Time are on; screen limit and bedtime are off until a parent sets them.

## Rules the validator enforces (`type_experience`)
One experience record; land keys exist; no shop; daily goal in range; unique badges; COTD deck exists;
intro total <= `maxSeconds` (10 s) and only Ari or Ezra speak; every spoken line has a clip (E3 English, French
machine draft flagged for fluent review); no web links; a published record may not carry draft samples.

## Grown-up gate
Multiplication (12-19 x 6-12) or a PIN; limited tries then a short lock. Used for Parents' Corner, extending time,
confirming missions and the YouTube link.

## Tests
`tools/test_stage5.py [SHOT_DIR] [--url URL]` (part of `tools/run_tests.py`), and the Stage 5 lines in
`tools/verify_preview.py` (live: no Stage 5 UI; test: home bar, Treasure offline, no shop buttons).

## Faith lists as data (draft)
The 100 House items (`ew.deck.house`), the 11 Bible books (`ew.bible.*`, type `bible-book`) and Mia's Morning
Routine (`ew.routine.morning`, type `routine`) live in `content/src/core/{house,bible,morning}.json`. They are
**draft**, so the live channel is unchanged. On the test site the app hydrates `ITEMS` / `BIBLE` / `MORNING` from
the library when those records are present; otherwise it keeps the hard-coded lists in `index.html` (live fallback).
English wording is unchanged; French is not in these lists yet.

## Still open
Learn / Play / Quiz / Stories is the full-screen pattern for Faith, Letter, Number, Nature and World Land on the test site (data in the draft experience record; empty modes say this will be ready as we add more; Cameroon keeps its own hub). Study Land is the library. On the test site it also shelves Prayers, Mia's Day, and Cameroon facts and stories, from the draft experience (live still has the original six shelves). Local family profile slots start with one default child; a parent can add more in the Parents' Corner (device only). Still open: art pass (map, intro; Study Land island now shows Ari, Bible Stories shelf now shows Ezra); fluent French review; privacy
operator/contact and legal review; a safeguarding read of missions and Together Time; the star shop is not built
(decision pending).
