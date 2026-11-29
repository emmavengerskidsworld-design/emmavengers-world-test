/* ===== Kid-safe search (Stage 4) - docs/search.md =====
   Search runs ON THE PHONE over the app's own checked library only: the lands, places, cards, Study shelves, Bible
   stories, countries, games, stories and quizzes that this release already contains (drafts are not in a live
   release, so they are never found there). No web, no network request, no AI. What a child types stays in the box on
   the screen: it is never saved, logged, put in the address, or sent anywhere, and it is cleared when they leave.
   Every rule, word list and app word is data: the search-rules record (content/src/core/search.json); new content is
   found with no code change because the index is rebuilt from the library each time search opens.
   Part 1 is the pure engine (also run by node tools/test_search_engine.js); part 2 is the screen. */
(function (G) {
'use strict';
/* ======================= Part 1: engine (no DOM) ======================= */
const NOT_KEEP = /[^\p{L}\p{N}\p{M}]+/gu;
/* lower case; Latin accents removed (an extra lookup key - other scripts keep their marks); apostrophes joined
   ("Noah's" -> "noahs"); anything that is not a letter, digit or mark -> one space. Same as tools/content/search.py */
function norm(s) {
  return String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/['\u2019\u02bc`]/g, '').replace(NOT_KEEP, ' ').trim().replace(/\s+/g, ' ');
}
const toks = s => { const n = norm(s); return n ? n.split(' ') : [] };
const rot13 = s => String(s).replace(/[a-z]/gi, c => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - b + 13) % 26 + b) });
const squash = t => t.replace(/(.)\1+/gu, '$1');
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };
/* what is kept of the typed text: at most maxLength characters (grapheme clusters where the browser can count them) */
function limitInput(s, max) {
  s = String(s || ''); max = max || 80;
  try { if (typeof Intl !== 'undefined' && Intl.Segmenter) { const seg = [...new Intl.Segmenter().segment(s)]; return seg.length > max ? seg.slice(0, max).map(x => x.segment).join('') : s } } catch (e) {}
  const a = Array.from(s); return a.length > max ? a.slice(0, max).join('') : s;
}
function blockedSets(rules, langs) {
  const b = (rules && rules.blocked) || {}, dec = b.encoding === 'rot13' ? rot13 : (x => x), words = new Set();
  Object.entries(b.words || {}).forEach(([lg, L]) => { if (!langs || langs.includes(lg)) (L || []).forEach(w => words.add(squash(norm(dec(w))))) });
  return { words, parts: (b.parts || []).map(p => squash(norm(dec(p)))).filter(Boolean) };
}
/* true -> the gentle "Let's search for something else!" and no results (the words are never shown back) */
function isBlocked(text, rules, langs, sets) {
  const B = sets || blockedSets(rules, langs);
  const t = norm(String(text || '').replace(/@/g, 'a').replace(/\$/g, 's').replace(/[!|]/g, 'i')).split(' ').filter(Boolean)
    .map(x => /[^\d\s]/u.test(x) && /\p{L}/u.test(x) ? x.replace(/[013457]/g, d => LEET[d]) : x).map(squash);
  if (t.some(x => B.words.has(x))) return true;
  const runs = []; let cur = '';
  t.forEach(x => { if (x.length === 1) cur += x; else { if (cur) runs.push(cur); cur = '' } }); if (cur) runs.push(cur);
  return t.concat(runs.map(squash)).some(x => B.parts.some(p => p && x.includes(p)));
}
/* true -> show the help line (trusted grown-up / urgent local help). Not a crisis detector; nothing is logged */
/* which query words belong to a help phrase (the help line shows; those words are not searched for) */
function helpSpan(text, rules, langs) {
  const q = toks(text), W = ((rules && rules.help) || {}).words || {}, hit = new Set();
  Object.entries(W).forEach(([lg, L]) => { if (langs && !langs.includes(lg)) return; (L || []).forEach(ph => {
    const p = toks(ph); if (!p.length) return;
    for (let i = 0; i + p.length <= q.length; i++) if (p.every((x, j) => q[i + j] === x)) p.forEach((x, j) => hit.add(i + j)) }) });
  return hit;
}
function helpHit(text, rules, langs) { return helpSpan(text, rules, langs).size > 0 }
const stem = t => t.length > 4 && t.endsWith('es') ? t.slice(0, -2) : t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t;
const same = (a, b) => a === b || stem(a) === stem(b);
/* Damerau (optimal string alignment) distance, stops early above max */
function dist(a, b, max) {
  a = Array.from(a); b = Array.from(b); const n = a.length, m = b.length; if (Math.abs(n - m) > max) return max + 1;
  let p2 = null, p = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) { const c = [i]; let lo = i;
    for (let j = 1; j <= m; j++) { const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + cost);
      if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      c[j] = v; if (v < lo) lo = v }
    if (lo > max) return max + 1; p2 = p; p = c }
  return p[m];
}
/* what one entry can be found by: phrases with a weight (title 10, reviewed keywords 7, extra words 6, kind 3) */
function terms(list, w) { return (list || []).filter(Boolean).map(x => { const p = norm(x); return p ? { p, t: p.split(' '), w } : null }).filter(Boolean) }
function prepEntry(e, kindWord) {
  e.terms = [].concat(terms([e.title], 10), terms(e.keys, 7), terms(e.extra, 6), terms([kindWord], 3), terms(e.weak, 2)); return e;
}
/* reviewed synonym groups -> list of groups, each a list of normalized phrases (all languages of the child's chain) */
function synGroups(rules, langs) {
  const out = [];
  ((rules && rules.synonyms) || []).forEach(g => { const ps = new Set();
    Object.entries(g).forEach(([lg, txt]) => { if (!langs || langs.includes(lg)) String(txt).split(',').forEach(x => { const n = norm(x); if (n) ps.add(n) }) });
    if (ps.size) out.push([...ps]) });
  return out;
}
function stopSet(rules, langs) {
  const s = new Set(), L = (rules && rules.stopWords) || {};
  Object.entries(L).forEach(([lg, txt]) => { if (!langs || langs.includes(lg)) String(txt).split(',').forEach(x => { const n = norm(x); if (n) s.add(n) }) });
  return s;
}
const bandOk = (e, band) => !e.bands || !e.bands.length || (band === '5-7' ? e.bands.includes('5-7') : e.bands.some(b => b !== '5-7'));
const inScope = (e, land) => !land || (e.lands || []).includes(land);
/* the search itself. opts: {rules, langs, band, land (scope) }. Returns
   {state: 'empty'|'blocked'|'results'|'none', help, results, suggest (entry title for "Did you mean ...?"), widened} */
function run(entries, query, opts) {
  const R = opts.rules || {}, langs = opts.langs, I = R.input || {}, F = R.fuzzy || {};
  const q = limitInput(query, I.maxLength || 80), hs = helpSpan(q, R, langs), help = hs.size > 0;
  let qt = toks(q);
  if (!qt.length) return { state: 'empty', help: false, results: [] };
  if (isBlocked(q, R, langs, opts.blockedSets)) return { state: 'blocked', help, results: [] };
  const stop = opts.stop || stopSet(R, langs);
  if (help) { qt = qt.filter((t, i) => !hs.has(i) && !stop.has(t)); if (!qt.length) return { state: 'empty', help, results: [] } }
  if (qt.length > 1) { const k = qt.filter(t => !stop.has(t)); if (k.length) qt = k }
  qt = qt.slice(0, 8);
  const minP = I.minPrefix || 2, d1 = F.distance1From || 4, d2 = F.distance2From || 7, fz = F.enabled !== false;
  const groups = opts.groups || synGroups(R, langs);
  const qn = qt.join(' ');
  /* synonym words for each query word: a group applies when one of its phrases is in the query */
  /* one-word synonyms count for the matching query word; a whole synonym phrase ("big cat") counts for a whole name */
  const syn = qt.map(() => new Set()), synPh = new Set();
  groups.forEach(g => g.forEach(ph => { const p = ph.split(' ');
    for (let i = 0; i + p.length <= qt.length; i++) if (p.every((x, j) => same(qt[i + j], x))) {
      g.forEach(o => { synPh.add(o); if (!o.includes(' ')) for (let j = 0; j < p.length; j++) syn[i + j].add(stem(o)) }) } }));
  const boost = R.kindBoost || {};
  const pool = entries.filter(e => bandOk(e, opts.band));
  const score = e => { let sum = 0, matched = 0, fuzzyOnly = true;
    qt.forEach((t, k) => { let best = 0, fuzzy = false; const allowed = !fz || t.length < d1 ? 0 : t.length >= d2 ? 2 : 1;
      for (const term of e.terms) for (const x of term.t) {
        let m = 0, f = false;
        if (same(x, t)) m = 1;
        else if (t.length >= minP && x.startsWith(t)) m = .8;
        else if (syn[k].size && syn[k].has(stem(x))) m = .7;
        else if (allowed && x.length >= d1 - 1 && dist(t, x, allowed) <= allowed) { m = .45; f = true }
        if (m * term.w > best) { best = m * term.w; fuzzy = f } }
      if (best > 0) { matched++; sum += best; if (!fuzzy) fuzzyOnly = false } });
    for (const term of e.terms) { if (term.p === qn) sum += term.w * 1.5; else if (synPh.has(term.p)) { sum += term.w * 1.2; fuzzyOnly = false; if (!matched) matched = qt.length }
      else if (qn.length >= minP && term.p.startsWith(qn)) sum += term.w * .5 }
    if (sum > 0) sum += +boost[e.kind] || 0;
    return { e, sum, matched, fuzzyOnly } };
  const need = Math.ceil(qt.length / 2);
  const rank = list => list.map(score).filter(s => s.matched >= need && s.sum > 0)
    .sort((a, b) => b.matched - a.matched || b.sum - a.sum || a.e.order - b.e.order);
  let hits = rank(pool.filter(e => inScope(e, opts.land))), widened = false;
  if (!hits.length && opts.land) { hits = rank(pool); widened = hits.length > 0 }
  hits = hits.slice(0, R.maxResults || 24);
  if (!hits.length) return { state: 'none', help, results: [] };
  const suggest = F.suggest !== false && hits.every(h => h.fuzzyOnly) ? hits[0].e.title : null;
  return { state: 'results', help, results: hits.map(h => h.e), suggest, widened };
}
/* a picture button: every entry of the listed kinds (in scope, for this age), in library order */
function byKinds(entries, kinds, opts) {
  return entries.filter(e => kinds.includes(e.kind) && bandOk(e, opts.band) && inScope(e, opts.land)).sort((a, b) => a.order - b.order);
}
const ENGINE = { norm, toks, rot13, limitInput, isBlocked, blockedSets, helpHit, helpSpan, dist, prepEntry, synGroups, stopSet, run, byKinds, bandOk };
if (typeof module !== 'undefined' && module.exports) { module.exports = ENGINE; return }
G.EWSearchEngine = ENGINE;
if (typeof document === 'undefined' || typeof XSCREENS === 'undefined') return;

/* ======================= Part 2: the search screen (in the app only) ======================= */
const pickT = lt => { if (lt == null) return ''; if (typeof lt === 'string') return lt;
  const r = G.EWLib && EWLib.pick ? EWLib.pick(lt) : { text: lt.en, lang: 'en' }; if (r.text && r.lang && G.EWi18n) EWi18n.markLang(r.text, r.lang); return r.text || '' };
const chain = () => (G.EWi18n && EWi18n.ok && EWi18n.chain) || ['en'];
const fmt = (lt, vars) => { const t = pickT(lt); return G.EWi18n && EWi18n.format ? EWi18n.format(t, vars) : t.replace(/\{(\w+)\}/g, (_, k) => vars[k]) };
const escS = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* the release's search rules (null = no search in this release: no button anywhere) */
function rules() {
  if (!G.EWLib || !EWLib.find) return null;
  try { const r = EWLib.find({ type: 'search-rules' }).filter(x => x.payload && x.payload.enabled)[0]; return r ? r.payload : null } catch (e) { return null }
}
const band = () => (G.EWQuiz ? EWQuiz.childBand() : '5-7');
const vflag = (R, k) => { const v = ((R && R.voice) || {})[k]; return typeof v === 'boolean' ? v : !!(v && v[band()]) };
const readOn = R => vflag(R, 'readAloudToggle') && G.EWQuiz && EWQuiz.progress.readAloud();
const autoVoice = (R, k) => vflag(R, k) || readOn(R);
const kw = id => { try { const r = EWLib.get(id); return ((r && r.tags && r.tags.keywords) || []).map(pickT).filter(Boolean) } catch (e) { return [] } };

/* ---- the index: rebuilt from what is on this phone each time search opens (a few hundred entries: < 20 ms) ---- */
function buildIndex(R) {
  const out = [], kindWord = k => pickT((R.kinds || {})[k]);
  const add = e => { e.order = out.length; out.push(prepEntry(e, kindWord(e.kind))); return e };
  if (typeof LANDS === 'undefined' || !LANDS) return out;
  const landName = id => { const L = landById(id); return L ? L.name : '' };
  const deckEntry = {};      /* deck key -> entries already indexed from a land's card place */
  const KIND = { animal: 'animal', letter: 'letter', number: 'number', country: 'flagcard', prayer: 'prayer' };
  LANDS.lands.forEach(L => {
    const art = L.m6 ? m2(L.m6.art2, L.m6.art) : L.img;
    add({ id: 'land:' + L.id, kind: 'land', title: L.name, img: art || '', icon: '🗺️', lands: [L.id], say: [L.name], keys: kw('ew.land.' + L.id),
      open: () => L.type === 'library' ? go('study') : go('land', { id: L.id }) });
    L.places.forEach(p => {
      if (p.type === 'country') return;   /* the country itself is indexed from its pack below */
      const kind = p.type === 'cards' ? 'cards' : ['quiz', 'count', 'bank'].includes(p.type) ? 'quiz' : 'place';
      add({ id: 'place:' + L.id + '.' + p.id, kind, title: p.name, img: p.icon || '', icon: '⭐', lands: [L.id], say: [p.name],
        keys: p.quiz ? kw(p.quiz) : [], open: () => openPlace(L, p) });
      if (p.type !== 'cards' || !p.deck || !wDeck(p.deck)) return;
      const D = wDeck(p.deck), k = KIND[D.kind]; if (!k || deckEntry[p.deck]) return; deckEntry[p.deck] = [];
      D.items.forEach((it, i) => deckEntry[p.deck].push(add(itemEntry(D, it, k, [L.id], () => { go('wcards', { l: L.id, p: p.id }); showWCard(D, p, i) }))));
    });
  });
  const S = LANDS.lands.find(l => l.type === 'library');
  if (S && LANDS.study) LANDS.study.sections.forEach(s => {
    add({ id: 'shelf:' + s.id, kind: 'shelf', title: s.name, img: m2(s.icon2, s.icon) || '', icon: '📚', lands: [S.id], say: [s.name],
      open: () => go('ssec', { s: s.id }) });
    const src = s.source || '';
    if (src.startsWith('deck:')) { const key = src.slice(5);
      if (deckEntry[key]) { deckEntry[key].forEach(e => e.lands.push(S.id)); return }
      const D = wDeck(key), k = D && KIND[D.kind]; if (!k) return;
      D.items.forEach((it, i) => add(itemEntry(D, it, k, [S.id], () => { go('ssec', { s: s.id }); showSCard(s, studyItems(s), i) })));
    } else if (src === 'house') {
      studyItems(s).forEach((it, i) => add({ id: 'thing:' + i, kind: 'thing', title: it.label, img: it.thumb || it.img, icon: '🏠', lands: [S.id, 'faith'],
        say: it.say, extra: [it.group], open: () => { go('ssec', { s: s.id }); showSCard(s, studyItems(s), i) } }));
    } else if (src === 'bible' && typeof BIBLE !== 'undefined') {
      Object.entries(BIBLE).forEach(([k, b]) => add({ id: 'bible:' + k, kind: 'bible', title: b.title, img: bImg(b, 'thumb'), fb: bImg(b, 'cover'), icon: '📖',
        lands: ['faith', S.id], say: [((b.pages[0] || {}).say || [b.title])[0]], book: k,
        open: () => { if (typeof studyFrom !== 'undefined') studyFrom = null; go('reader', { b: k, i: 0 }) } }));
    }
  });
  /* countries: every country of this release (a country not on the phone yet shows "Needs internet" when offline) */
  try {
    const flags = {}; Object.values(LANDS.decks).forEach(D => D.kind === 'country' && D.items.forEach(it => { flags[it.id] = it.flag }));
    const idx = (typeof CT !== 'undefined' && CT.index) || (EWLib.legacy && EWLib.legacy.countryIndex());
    const sums = {}; (EWLib.packs ? EWLib.packs() : []).forEach(p => { if (p.summary) sums[p.summary.id] = p });
    ((idx && idx.countries) || []).forEach(c => {
      const pk = typeof CT !== 'undefined' && CT.packs[c.slug], land = c.land || 'world', P = pk && pk.payload;
      const rec = EWLib.get(c.id), name = pickT(P ? P.name : rec ? rec.payload.name : (sums[c.id] && sums[c.id].summary.name)) || c.slug;
      const net = () => !pk && navigator.onLine === false, keys = kw(c.id), weak = [name];
      add({ id: 'country:' + c.slug, kind: 'country', title: name, img: flags[c.slug] ? wThumb(flags[c.slug]) : '', fb: flags[c.slug], icon: '🌍', lands: [land],
        say: [name], keys, needsNet: net, open: () => go('ctry', { c: c.slug, from: 'land' }) });
      if (!P) return;
      add({ id: 'learn:' + c.slug, kind: 'cards', title: name + ' · ' + pickT(P.ui && P.ui.learn || (CT.ui && CT.ui.strings.learn)), icon: '📖', lands: [land], say: [name], weak,
        open: () => go('clearn', { c: c.slug, i: 0 }) });
      (P.play || []).forEach(g => add({ id: 'game:' + c.slug + '.' + g.id, kind: 'game', title: pickT(g.title), icon: g.icon || '🧩', lands: [land], bands: g.bands,
        say: [pickT(g.title)], weak, open: () => go('cgame', { c: c.slug, g: g.id }) }));
      (P.stories || []).forEach((s, i) => add({ id: 'story:' + c.slug + '.' + i, kind: 'story', title: pickT(s.title), icon: i ? '🦅' : '📖', lands: [land],
        say: [pickT(s.title)], weak, open: () => go('cread', { c: c.slug, s: i, i: 0 }) }));
      add({ id: 'cquiz:' + c.slug, kind: 'quiz', title: name + ' · ' + pickT(P.ui && P.ui.quiz || (CT.ui && CT.ui.strings.quiz)), icon: '❓', lands: [land], say: [name], weak,
        open: () => go('cquiz', { c: c.slug }) });
    });
  } catch (e) { console.warn('search: countries not indexed', e && e.message) }
  return out;
}
function itemEntry(D, it, kind, lands, open) {
  const img = D.kind === 'country' ? it.flag : it.img;
  const title = D.kind === 'letter' ? `${it.id} · ${it.word}` : D.kind === 'number' ? `${it.n} · ${it.word}` : it.name;
  const extra = D.kind === 'letter' ? [it.id, it.word] : D.kind === 'number' ? [String(it.n), it.word] : [];
  return { id: 'card:' + D.kind + '.' + (it.id || it.n), kind, title, img: img ? wThumb(img) : '', fb: img, icon: '⭐', lands: lands.slice(),
    say: [(it.say && it.say[0]) || it.name || it.word], extra, open };
}

/* ---- the screen ---- */
const SS = { R: null, idx: [], from: null, land: null, q: '', t: null, vt: null, lastSaid: '', chip: null, res: null };
function forget() { SS.q = ''; SS.pin = false; SS.chip = null; SS.res = null; SS.lastSaid = ''; clearTimeout(SS.t); clearTimeout(SS.vt) }   /* nothing typed is kept */
function opts() { return { rules: SS.R, langs: chain(), band: band(), land: SS.land, groups: SS.groups, stop: SS.stop, blockedSets: SS.bs } }
function lineOf(k) { return pickT(((SS.R || {}).lines || {})[k]) }
function labelOf(k, v) { const lt = ((SS.R || {}).labels || {})[k]; return lt ? (v ? fmt(lt, v) : pickT(lt)) : '' }
function sayIf(k, lines) { if (autoVoice(SS.R, k)) say(lines.filter(Boolean), 0, 1) }

function search(a) {
  const R = rules(); if (!R) { go('home'); return }
  forget(); SS.R = R; SS.from = (a && a.from) || { s: 'home' };
  SS.land = (a && a.land && (R.scope || {}).land !== 'all') ? a.land : null;
  const L = chain(); SS.groups = synGroups(R, L); SS.stop = stopSet(R, L); SS.bs = blockedSets(R, L);
  try { SS.idx = buildIndex(R) } catch (e) { console.warn('search index', e && e.message); SS.idx = [] }
  $('#title').textContent = '🔍 ' + labelOf('title');
  const I = R.input || {}, fromLand = a && a.land && landById(a.land);
  const VM = { band: band(), toggle: vflag(R, 'readAloudToggle'), on: readOn(R) };
  main.innerHTML = `<div class="srch">
   <div class="sprompt"><img src="img/world/guides/ari-hello.webp" alt=""><span id="sline">${escS(lineOf('prompt'))}</span><button class="say" id="ssay" aria-label="${escS(labelOf('readAloud'))}">🔊</button></div>
   <div class="sbox"><span class="sico" aria-hidden="true">🔍</span><input id="sq" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" maxlength="${I.maxLength || 80}" aria-label="${escS(labelOf('inputLabel'))}" placeholder="${escS(labelOf('placeholder'))}" dir="auto"><button class="sclr" id="sclr" aria-label="${escS(labelOf('clear'))}">✖</button></div>
   ${fromLand ? `<div class="sscope" role="group"><button class="sscb${SS.land ? '' : ' on'}" data-l="" aria-pressed="${!SS.land}">🗺️ ${escS(labelOf('allLands'))}</button><button class="sscb${SS.land ? ' on' : ''}" data-l="${escS(fromLand.id)}" aria-pressed="${!!SS.land}">${escS(fromLand.name)}</button></div>` : ''}
   ${G.EWQuiz && EWQuiz.toggleHtml ? EWQuiz.toggleHtml(VM) : ''}
   <div class="sstat" id="sstat" role="status" aria-live="polite"></div>
   <div id="sres"></div>
   <button class="shelpb" id="shelpb">🤝 ${escS(labelOf('helpButton'))}</button></div>`;
  const inp = $('#sq');
  inp.addEventListener('input', () => { clearTimeout(SS.t); SS.chip = null; SS.t = setTimeout(() => runQuery(true), I.debounceMs == null ? 250 : I.debounceMs) });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(SS.t); runQuery(false); inp.blur() } });
  $('#sclr').onclick = () => { sfx.tap(); inp.value = ''; forget(); show(); inp.focus() };
  $('#ssay').onclick = () => { sfx.tap(); say([$('#sline').textContent], 0, 1) };
  $('#shelpb').onclick = () => { sfx.tap(); helpCard(true) };
  main.querySelectorAll('.sscb').forEach(b => b.onclick = () => { sfx.tap(); SS.land = b.dataset.l || null;
    main.querySelectorAll('.sscb').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)) }); rerun() });
  bindAge();
  show();
  const chips = (R.chips || []).map(c => pickT(c.label));
  warmVoice([lineOf('prompt'), lineOf('found'), lineOf('noMatch'), lineOf('else')], 1);
  cacheClips([...Object.keys(R.lines || {}).map(lineOf), ...chips]);
  sayIf('readPromptOnOpen', [lineOf('prompt')]);
}
/* Little / Big switch and Read to me (the same switches as the quizzes; the query and results stay) */
function bindAge() {
  main.querySelectorAll('.qagebtn').forEach(x => x.onclick = () => { if (x.classList.contains('on')) return; sfx.tap(); stopVoice();
    try { const o = JSON.parse(localStorage.getItem('emmaCtryPrefs') || '{}'); o.age = x.dataset.age; localStorage.setItem('emmaCtryPrefs', JSON.stringify(o)) } catch (e) {}
    const row = main.querySelector('.qreadrow'); if (row && G.EWQuiz) { const tmp = document.createElement('div');
      tmp.innerHTML = EWQuiz.toggleHtml({ band: band(), toggle: vflag(SS.R, 'readAloudToggle'), on: readOn(SS.R) }); row.replaceWith(tmp.firstElementChild); bindAge() }
    rerun() });
  const b = main.querySelector('#qread'); if (!b) return;
  b.onclick = () => { const on = EWQuiz.progress.readAloud(!EWQuiz.progress.readAloud()); sfx.tap();
    const row = main.querySelector('.qreadrow'), tmp = document.createElement('div');
    tmp.innerHTML = EWQuiz.toggleHtml({ band: band(), toggle: true, on }); row.replaceWith(tmp.firstElementChild); bindAge();
    if (on) say([$('#sline').textContent], 0, 1); else stopVoice() };
}
function rerun() { if (SS.chip) chipRun(SS.chip, false); else runQuery(false) }
function runQuery(typing) {
  const inp = $('#sq'); if (!inp) return;
  const v = limitInput(inp.value, (SS.R.input || {}).maxLength || 80); if (v !== inp.value) inp.value = v;
  SS.q = v; SS.res = run(SS.idx, v, opts());
  if (SS.res.state === 'blocked') { inp.value = ''; SS.q = '' }   /* never shown back */
  show();
  /* Little Explorers hear the answer once the typing stops (not on every letter) */
  clearTimeout(SS.vt); SS.vt = setTimeout(() => speakState(), typing ? 1100 : 0);
}
function speakState() {
  const r = SS.res; if (!r || !$('#sres')) return;
  let lines = [];
  if (r.help) lines.push(lineOf('help'));
  if (r.state === 'blocked') lines.push(lineOf('else'));
  else if (r.state === 'none') lines.push(lineOf('noMatch'));
  else if (r.state === 'results') lines.push(lineOf('found'), ...(r.results[0].say || []));
  const key = lines.join('|'); if (!lines.length || key === SS.lastSaid) return; SS.lastSaid = key;
  sayIf('readResultsOnShow', lines);
}
function chipRun(c, speak) {
  SS.chip = c; const inp = $('#sq'); if (inp) inp.value = ''; SS.q = '';
  const list = c.kinds ? byKinds(SS.idx, c.kinds, opts()) : SS.idx.filter(e => (e.lands || []).includes(c.land)).sort((a, b) => a.order - b.order);
  SS.res = { state: list.length ? 'results' : 'none', help: false, results: list.slice(0, 60), chip: c };
  show();
  if (speak) { SS.lastSaid = ''; const l = [c.label]; if (list.length) l.push(lineOf('found'), ...(list[0].say || [])); else l.push(lineOf('noMatch')); sayIf('readResultsOnShow', l) }
}
function chipsHtml() {
  const R = SS.R, lands = (typeof LANDS !== 'undefined' && LANDS) ? LANDS.lands : [];
  return `<h3 class="shd">${escS(labelOf('pictures'))}</h3><div class="schips">${(R.chips || []).map((c, i) =>
    `<button class="schip" data-c="${i}"><i aria-hidden="true">${escS(c.icon)}</i><b>${escS(pickT(c.label))}</b></button>`).join('')}</div>
   <div class="schips lands">${lands.map(L => { const art = L.m6 ? m2(L.m6.art2, L.m6.art) : '';
    return `<button class="schip sland" data-land="${escS(L.id)}" style="--c:${escS(L.color || '#2f86e8')}">${art ? `<img src="${escS(art)}" alt="">` : '<i aria-hidden="true">🗺️</i>'}<b>${escS(L.name)}</b></button>` }).join('')}</div>`;
}
function cardHtml(e, i) {
  const where = (e.lands || []).map(id => { const L = landById(id); return L ? L.name : '' }).filter(Boolean)[0] || '';
  const kind = pickT((SS.R.kinds || {})[e.kind]), net = e.needsNet && e.needsNet();
  const pic = e.img ? `<img src="${escS(e.img)}"${e.fb ? ` data-fb="${escS(e.fb)}"` : ''} alt="" loading="lazy">` : `<i aria-hidden="true">${escS(e.icon || '⭐')}</i>`;
  const label = [e.title, kind, where, net ? labelOf('needsInternet') : ''].filter(Boolean).join(', ');
  return `<div class="scard${net ? ' snet' : ''}" role="listitem"><button class="sopen" data-i="${i}" aria-label="${escS(label)}"><span class="spic">${pic}</span><b>${escS(e.title)}</b><small>${escS(kind)}${where ? ' · ' + escS(where) : ''}</small>${net ? `<em>📶 ${escS(labelOf('needsInternet'))}</em>` : ''}</button><button class="say ssay1" data-i="${i}" aria-label="${escS(labelOf('readAloud') + ': ' + e.title)}">🔊</button></div>`;
}
function msgCard(cls, img, text) {
  return `<div class="smsg ${cls}"><img src="${img}" alt=""><p>${escS(text)}</p><button class="say smsay" aria-label="${escS(labelOf('readAloud'))}" data-t="${escS(text)}">🔊</button></div>`;
}
function helpCard(speak) {
  SS.pin = true;   /* asked for: stays on screen while they keep searching */
  const box = $('#sres'); if (!box) return; const old = box.querySelector('.shelp'); if (old) old.remove();
  box.insertAdjacentHTML('afterbegin', msgCard('shelp', 'img/world/guides/ezra-face.webp', lineOf('help')));
  bindMsgSay(box); if (speak) say([lineOf('help')], 0, 1); box.querySelector('.shelp').scrollIntoView({ block: 'nearest' });
}
function bindMsgSay(box) { box.querySelectorAll('.smsay').forEach(b => b.onclick = () => { sfx.tap(); say([b.dataset.t], 0, 1) }) }
function show() {
  const box = $('#sres'), st = $('#sstat'); if (!box) return;
  const r = SS.res || { state: 'empty' }; let h = '', status = '';
  if (r.help || SS.pin) h += msgCard('shelp', 'img/world/guides/ezra-face.webp', lineOf('help'));
  if (r.state === 'empty') h += chipsHtml();
  else if (r.state === 'blocked') { h += msgCard('selse', 'img/world/guides/ari-think.webp', lineOf('else')) + chipsHtml(); status = lineOf('else') }
  else if (r.state === 'none') { h += msgCard('snone', 'img/world/guides/ari-think.webp', lineOf('noMatch')) + chipsHtml(); status = lineOf('noMatch') }
  else {
    if (r.chip) h += `<h3 class="shd">${r.chip.icon ? escS(r.chip.icon) + ' ' : ''}${escS(r.chip.label || r.chip.name || '')}</h3>`;
    if (r.suggest) h += `<button class="sdym" id="sdym">${escS(labelOf('didYouMean', { name: '\u0001' })).replace('\u0001', '<b>' + escS(r.suggest) + '</b>')}</button>`;
    if (r.widened && SS.land) { const L = landById(SS.land); h += `<p class="snote">${escS(labelOf('nothingInLand', { name: L ? L.name : '' }))}</p>` }
    h += `<div class="sgrid2" role="list">${r.results.map(cardHtml).join('')}</div>`;
    status = labelOf('count', { n: r.results.length });
  }
  box.innerHTML = h; st.textContent = status;
  box.querySelectorAll('img[data-fb]').forEach(im => { im.onerror = () => { im.onerror = null; im.src = im.dataset.fb } });
  box.querySelectorAll('.schip').forEach(b => b.onclick = () => { sfx.tap(); stopVoice();
    if (b.dataset.land) { const L = landById(b.dataset.land); chipRun({ land: L.id, label: L.name, name: L.name }, true) }
    else { const c = SS.R.chips[+b.dataset.c]; chipRun({ kinds: c.kinds, label: pickT(c.label), icon: c.icon }, true) } });
  const list = (r.results || []);
  box.querySelectorAll('.sopen').forEach(b => b.onclick = () => { const e = list[+b.dataset.i]; if (!e) return; sfx.tap();
    if (e.needsNet && e.needsNet()) { say([lineOf('needsInternet')], 0, 1); b.closest('.scard').classList.add('shake'); return }
    forget(); stopVoice(); try { e.open() } catch (err) { console.warn('search open', err && err.message); go('home') } });
  box.querySelectorAll('.ssay1').forEach(b => b.onclick = () => { const e = list[+b.dataset.i]; if (e) { sfx.tap(); say(e.say, 0, 1) } });
  const d = $('#sdym'); if (d) d.onclick = () => { sfx.tap(); const inp = $('#sq'); inp.value = r.suggest; runQuery(false) };
  bindMsgSay(box);
  if (r.state === 'results') { warmVoice(list.slice(0, 4).map(e => e.say), 1); offlineMarks(list) }
}
/* offline: a Bible story that was never opened on this phone is not saved for offline yet */
function offlineMarks(list) {
  if (navigator.onLine !== false || typeof caches === 'undefined') return;
  list.forEach((e, i) => { if (e.kind !== 'bible' || typeof BIBLE === 'undefined') return; const b = BIBLE[e.book];
    caches.match(bImg(b, 'p01')).then(m => { if (m) return; e.needsNet = () => navigator.onLine === false;
      const c = main.querySelector(`.sopen[data-i="${i}"]`); if (c && list === (SS.res || {}).results && !c.querySelector('em')) { c.closest('.scard').classList.add('snet'); c.insertAdjacentHTML('beforeend', `<em>📶 ${escS(labelOf('needsInternet'))}</em>`) } }).catch(() => {}) });
}

/* ---- the big Search button (home map, each land, Study Land) - only when this release has search ---- */
G.searchBtnHtml = function (where) { const R = rules(); if (!R || !(R.entry || {})[where]) return '';
  SS.R = R; return `<button class="btn ewsearch ewsearch-${where}" id="ewsearch" aria-label="${escS(labelOf('button'))}">🔍 <span>${escS(labelOf('button'))}</span></button>` };
G.bindSearchBtn = function (from) { const b = document.getElementById('ewsearch'); if (!b) return;
  b.onclick = () => { sfx.tap(); go('search', { from, land: from && from.s === 'land' ? from.id : null }) } };
function back() { const f = SS.from || { s: 'home' }; forget(); if (f.s === 'land') go('land', { id: f.id }); else if (f.s === 'study') go('study'); else go('home') }
Object.assign(XSCREENS, { search });
Object.assign(XBACK, { search: back });
/* the language changed: rebuild in the new language (the box is cleared) */
addEventListener('ewlang', () => { if (typeof screen !== 'undefined' && screen === 'search') setTimeout(() => go('search', { from: SS.from, land: SS.land }), 0) });
G.__searchState = () => ({ q: SS.q, entries: SS.idx.length, state: SS.res && SS.res.state, results: ((SS.res && SS.res.results) || []).map(e => e.id), suggest: SS.res && SS.res.suggest, help: !!(SS.res && SS.res.help), land: SS.land });
G.__searchIndex = () => { const R = rules(); return R ? buildIndex(R).map(e => ({ id: e.id, kind: e.kind, title: e.title, say: e.say, lands: e.lands, bands: e.bands || null })) : [] };
})(typeof window !== 'undefined' ? window : globalThis);
