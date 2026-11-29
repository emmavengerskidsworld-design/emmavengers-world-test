/* Unit tests for the kid-safe search engine (search.js part 1):  node tools/test_search_engine.js
   Uses the real rules record (content/src/core/search.json) and a small fake library. */
const E = require('../search.js'), fs = require('fs'), path = require('path');
const doc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'src', 'core', 'search.json'), 'utf8'));
const R = doc.records.find(r => r.type === 'search-rules').payload;
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m) } };
const EN = ['en'], FR = ['fr', 'en'];
const kinds = { animal: 'Animal', letter: 'Letter', number: 'Number', land: 'Land', place: 'Place', quiz: 'Quiz', cards: 'Cards', bible: 'Bible story', country: 'Country', flagcard: 'Country card', game: 'Game', story: 'Story', thing: 'House thing', shelf: 'Shelf', prayer: 'Prayer' };
const mk = (id, kind, title, extra, lands, bands, keys) => E.prepEntry({ id, kind, title, extra, lands: lands || ['nature'], bands, keys }, kinds[kind]);
const lib = [
  mk('land:nature', 'land', 'Nature Land'), mk('place:safari', 'cards', 'Animal Safari'), mk('place:animalquiz', 'quiz', 'Animal Quiz'),
  mk('card:lion', 'animal', 'Lion'), mk('card:elephant', 'animal', 'Elephant'), mk('card:hippo', 'animal', 'Hippopotamus'), mk('card:rhino', 'animal', 'Rhinoceros'),
  mk('card:a', 'letter', 'A · Apple', ['A', 'Apple'], ['letter']), mk('card:b', 'letter', 'B · Ball', ['B', 'Ball'], ['letter']),
  mk('card:3', 'number', '3 · Three', ['3', 'Three'], ['number']),
  mk('bible:noah', 'bible', "Noah's Ark", [], ['faith', 'study']), mk('bible:creation', 'bible', 'Creation God Made Everything', [], ['faith', 'study']),
  mk('country:cameroon', 'country', 'Cameroon', [], ['world']), mk('card:nigeria', 'flagcard', 'Nigeria', [], ['world']), mk('card:france', 'flagcard', 'France', [], ['world']),
  mk('game:big', 'game', 'School to library', [], ['world'], ['8-10', '11-13']), mk('game:little', 'game', 'Build the flag', [], ['world'], ['5-7']),
  mk('thing:cup', 'thing', 'Cup', ['Kitchen'], ['study']),
];
lib.forEach((e, i) => e.order = i);
const o = (extra) => Object.assign({ rules: R, langs: EN, band: '5-7', land: null }, extra || {});
const ids = r => r.results.map(e => e.id);
const top = (q, x) => { const r = E.run(lib, q, o(x)); return r.results[0] && r.results[0].id };

// normalization
ok(E.norm("Noah's Ark") === 'noahs ark', 'apostrophe joined');
ok(E.norm('  Éléphant!! ') === 'elephant', 'accents and punctuation');
ok(E.norm('<script>alert(1)</script>') === 'script alert 1 script', 'markup is just letters');
ok(E.norm('مرحبا بك') === 'مرحبا بك', 'Arabic letters kept');
// exact, prefix, synonyms, typos
ok(top('lion') === 'card:lion', 'lion -> Lion card');
ok(top('Lion') === 'card:lion' && top('LION ') === 'card:lion', 'case and spaces');
ok(top('ari') === 'card:lion', "Ari (the lion cub) -> Lion card (synonym)");
ok(top('big cat') === 'card:lion', 'two-word synonym big cat -> Lion');
ok(top('hippo') === 'card:hippo', 'hippo -> Hippopotamus');
ok(top('rhino') === 'card:rhino', 'rhino -> Rhinoceros');
ok(top('eleph') === 'card:elephant', 'prefix');
ok(top('elefant') === 'card:elephant', 'typo (1 edit) elefant');
ok(top('lino') === 'card:lion', 'swapped letters lino');
ok(top('hipopotamus') === 'card:hippo', 'typo in a long word');
ok(E.run(lib, 'elefant', o()).suggest === 'Elephant', 'typo shows "Did you mean Elephant?"');
ok(E.run(lib, 'lion', o()).suggest === null, 'no suggestion on an exact hit');
ok(top('noah') === 'bible:noah' && top("noah's ark") === 'bible:noah', 'Bible story by name');
ok(top('cameroun', { langs: FR }) === 'country:cameroon', 'French name finds Cameroon (synonym)');
ok(top('animals') === 'place:safari' || top('animals') === 'place:animalquiz', 'plural animals -> the animal places first');
ok(ids(E.run(lib, 'animals', o())).includes('card:lion'), 'animals also lists animal cards (kind word)');
ok(top('a') === 'card:a', 'single letter a -> letter A (exact only)');
ok(!ids(E.run(lib, 'a', o())).includes('card:lion'), 'single letter does not prefix-match everything');
ok(top('3') === 'card:3' && top('three') === 'card:3', 'number by digit and word');
ok(top('find the lion') === 'card:lion', 'stop words ignored in longer queries');
ok(top('lion picture') === 'card:lion', 'one unknown word does not hide the result');
ok(E.run(lib, 'xq', o()).state === 'none', 'short nonsense: no match, no fuzzy');
ok(E.run(lib, 'zzzzqqq', o()).state === 'none', 'nonsense: friendly no-match state');
ok(E.run(lib, '   ', o()).state === 'empty', 'empty query: picture buttons');
ok(E.run(lib, 'https://www.example.com', o()).state === 'none', 'a web address only searches the library (nothing opens)');
// age and scope
ok(!ids(E.run(lib, 'library', o())).includes('game:big'), 'a Big-only game is hidden for Little explorers');
ok(ids(E.run(lib, 'library', o({ band: '8-10' }))).includes('game:big'), 'and shown for Big explorers');
ok(!ids(E.run(lib, 'flag', o({ band: '8-10' }))).includes('game:little'), 'Little-only game hidden for Big');
const sc = E.run(lib, 'lion', o({ land: 'nature' }));
ok(sc.results[0].id === 'card:lion' && !sc.widened, 'land scope');
const wd = E.run(lib, 'noah', o({ land: 'nature' }));
ok(wd.widened && wd.results[0].id === 'bible:noah', 'nothing in this land -> all lands, said clearly (widened)');
// blocked words: gentle message, no results
const blocked = ['shit', 'SH1T', 'sh!t happens', 'f u c k', 'fuuuuck', 'bullshitting', 'porn', 'p0rn', 'what the fuck lion'];
blocked.forEach(q => { const r = E.run(lib, q, o()); ok(r.state === 'blocked' && r.results.length === 0, 'blocked: ' + q.replace(/[a-z]/gi, '*')) });
ok(E.run(lib, 'merde', o({ langs: FR })).state === 'blocked', 'French list for a French chain');
['Nigeria', 'Essex', 'class', 'assessment', 'cocktail', 'grape', 'Scrabble', 'peacock', 'hello', 'Cameroon', 'body', 'death', 'Cain killed Abel']
  .forEach(q => ok(E.run(lib, q, o()).state !== 'blocked', 'not blocked: ' + q));
ok(!E.isBlocked('bite', R, EN) && E.isBlocked('bite', R, FR), 'a French-only word is checked only for a French chain');
// help route
['help', 'help me', 'Someone hurt me', "I'm scared", 'I am being bullied'].forEach(q => ok(E.run(lib, q, o()).help === true, 'help line: ' + q));
ok(E.run(lib, "j'ai peur", o({ langs: FR })).help === true, 'help line in French');
ok(E.run(lib, 'lion', o()).help === false, 'no help line for an ordinary search');
ok(E.run(lib, 'help lion', o()).results[0].id === 'card:lion', 'help line does not hide results');
// limits
ok(E.limitInput('x'.repeat(200), 80).length === 80, 'input capped at 80');
ok(Array.from(E.limitInput('🦁'.repeat(100), 80)).length === 80, 'cap counts emoji as one');
const t0 = Date.now(); for (let i = 0; i < 200; i++) E.run(lib, 'elefnat', o()); ok(Date.now() - t0 < 1500, 'fast enough');
// a bigger library stays fast (2,000 entries)
const big = []; for (let i = 0; i < 2000; i++) big.push(Object.assign(E.prepEntry({ id: 'x' + i, kind: 'animal', title: 'Animal number ' + i + ' ' + ['zebra', 'gorilla', 'leopard', 'crocodile'][i % 4], lands: ['nature'] }, 'Animal'), { order: i }));
const t1 = Date.now(); const rb = E.run(big, 'gorila', o()); ok(Date.now() - t1 < 400 && rb.results.length > 0, 'fuzzy over 2,000 entries under 0.4 s (' + (Date.now() - t1) + ' ms)');
ok(E.dist('kitten', 'sitting', 3) === 3 && E.dist('ab', 'ba', 1) === 1 && E.dist('lion', 'tiger', 1) === 2, 'distance');
// later fixes: help words are not searched for; equal matches prefer the country; one-word synonyms only
{ const lib2 = lib.concat([mk('card:cameroonflag', 'flagcard', 'Cameroon', [], ['world']), mk('card:c', 'letter', 'C · Cat', ['C', 'Cat'], ['letter']),
    mk('story:ari', 'story', 'Ari and Ezra visit Cameroon', [], ['world']), mk('game:helpers', 'game', 'Helping hands', [], ['world'])]);
  lib2.forEach((e, i) => e.order = i);
  const r2 = q => E.run(lib2, q, o());
  ok(r2('help lion').help && ids(r2('help lion'))[0] === 'card:lion', 'help + lion: help line AND the lion first (help word not searched)');
  ok(r2("I'm scared").state === 'empty' && r2("I'm scared").help, 'only help words: help line + picture buttons, no "no match"');
  ok(ids(r2('cameroon'))[0] === 'country:cameroon', 'Cameroon: the country before its flag card (kindBoost)');
  ok(!ids(r2('lion')).includes('card:c'), "lion does not find 'Cat' (only whole synonym phrases)");
  ok(ids(r2('ari')).slice(0, 2).includes('card:lion') && ids(r2('ari')).includes('story:ari'), 'Ari: the Lion card and the Ari story');
  ok(!r2('big cat').suggest, 'a synonym phrase is not a "Did you mean"'); }
console.log(bad ? `FAILED ${bad}/${n}` : `ALL OK (${n} checks)`);
process.exit(bad ? 1 : 0);
