/* ===== Stage 5: family and home features (docs/stage5.md) =====
   Everything here reads the content library: the experience record ew.experience.app (words, lines, stickers, badges,
   promise, privacy page, art samples), the settings record ew.settings.app (rules a parent may change), the land records
   (the land list, Country of the Day, stickers) and the mission / together records. No record (the live channel today)
   = nothing here runs and the app behaves exactly as before.
   Screens: s5first (first launch), s5lands (accessible land list), s5treasure, s5mission, s5together, s5timeup,
   s5bedtime, s5privacy, s5promise, s5intro (SAMPLE). Device-only storage: localStorage emmaS5 (never sent anywhere). */
(function (G) {
'use strict';
const KEY = 'emmaS5';
const today = (d) => { d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
const dayNo = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
function st() { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {} } catch (e) { return {} } }
function put(o) { try { localStorage.setItem(KEY, JSON.stringify(o)) } catch (e) {} }
function upd(fn) { const o = st(); fn(o); put(o); return o }
const E = () => { try { if (!G.EWLib || !EWLib.find) return null; const r = EWLib.find({ type: 'experience' }).filter(x => x.payload && x.payload.enabled)[0]; return r ? r.payload : null } catch (e) { return null } };
const SET = () => { try { return EWLib.settings() } catch (e) { return null } };
/* Family profile slots: local only, never sent. One "default" child until a parent adds more.
   Quiz progress already keys off localStorage emmaProfile. Other child progress is snapshotted
   when the parent switches. Family settings (comfort, language, bedtime, PIN) stay on the device. */
const PROF_KEY = 'emmaProfiles';
const CHILD_LS = ['emmaStars', 'emmaLevels', 'emmaWorld', 'emmaCtry', 'emmaBible', 'emmaCtryPrefs'];
const CHILD_S5 = ['act', 'lp', 'days', 'goals', 'stickers', 'badges', 'missions', 'together', 'countries', 'announce', 'used', 'extend', 'goal', 'warned', 'cotdHide', 'cotdSaid', 'actOld'];
const profilesOn = () => { const S = SET(); return !!(S && S.profiles && S.profiles.enabled) };
function profRaw() {
  try { const o = JSON.parse(localStorage.getItem(PROF_KEY) || 'null'); if (o && o.v && Array.isArray(o.slots) && o.slots.length) return o } catch (e) {}
  return { v: 1, active: 'default', slots: [{ id: 'default', name: '' }], bags: {} }
}
function profPut(o) { try { localStorage.setItem(PROF_KEY, JSON.stringify(o)); localStorage.setItem('emmaProfile', o.active || 'default') } catch (e) {} }
function snapBag() {
  const ls = {};
  CHILD_LS.forEach(k => { try { ls[k] = localStorage.getItem(k) } catch (e) { ls[k] = null } });
  const s5 = st(), part = {};
  CHILD_S5.forEach(k => { if (s5[k] !== undefined) part[k] = s5[k] });
  return { ls, s5: part }
}
function applyBag(bag) {
  CHILD_LS.forEach(k => {
    try {
      if (bag && bag.ls && bag.ls[k] != null) localStorage.setItem(k, bag.ls[k]);
      else localStorage.removeItem(k);
    } catch (e) {}
  });
  upd(o => { CHILD_S5.forEach(k => { if (bag && bag.s5 && Object.prototype.hasOwnProperty.call(bag.s5, k)) o[k] = bag.s5[k]; else delete o[k] }) });
  try { if (typeof stars !== 'undefined') { stars = parseInt(localStorage.getItem('emmaStars') || '0', 10) || 0; if (typeof setScore === 'function') setScore() } } catch (e) {}
}
function listProfiles() { const o = profRaw(); if (!o.slots.some(s => s.id === 'default')) o.slots.unshift({ id: 'default', name: '' }); return o.slots }
function activeProfile() { return profRaw().active || 'default' }
function labelOf(slot) { const name = slot && String(slot.name || '').trim(); if (name) return name; if (!slot || slot.id === 'default') return W('pProfileDefault'); const n = listProfiles().findIndex(s => s.id === slot.id) + 1; return W('pProfileNth', { n }) }
function setActiveProfile(id) {
  const o = profRaw();
  if (!o.slots.some(s => s.id === id)) return false;
  if (o.active === id) { profPut(o); return true }
  o.bags = o.bags || {};
  o.bags[o.active] = snapBag();
  o.active = id;
  applyBag(o.bags[id] || { ls: {}, s5: {} });
  profPut(o);
  return true
}
function addProfile(name) {
  const S = SET(), max = (S && S.profiles && S.profiles.maxSlots) || 6;
  const o = profRaw();
  if (o.slots.length >= max) return null;
  const id = 'c' + Date.now().toString(36);
  o.bags = o.bags || {};
  o.bags[o.active] = snapBag();
  o.slots.push({ id, name: String(name || '').trim().slice(0, 24) });
  o.active = id;
  applyBag({ ls: {}, s5: {} });
  profPut(o);
  return id
}
function renameProfile(id, name) {
  const o = profRaw();
  const s = o.slots.find(x => x.id === id);
  if (!s) return;
  s.name = String(name || '').trim().slice(0, 24);
  profPut(o)
}
function removeProfile(id) {
  if (id === 'default') return false;
  const o = profRaw();
  if (!o.slots.some(s => s.id === id)) return false;
  if (o.active === id) { applyBag((o.bags || {}).default || { ls: {}, s5: {} }); o.active = 'default' }
  o.slots = o.slots.filter(s => s.id !== id);
  if (o.bags) delete o.bags[id];
  profPut(o);
  return true
}
G.EWProfiles = { enabled: profilesOn, list: listProfiles, active: activeProfile, label() { const o = profRaw(); return labelOf(o.slots.find(s => s.id === o.active) || { name: '' }) }, setActive: setActiveProfile, add: addProfile, rename: renameProfile, remove: removeProfile };
if (profilesOn()) profPut(profRaw());

const escS = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/* a localized text in the app language (fallback chain); the language is remembered so the voice picks the right clip */
function X(lt, vars) { if (lt == null) return ''; let t, lg = null;
  if (typeof lt === 'string') t = lt; else { const r = G.EWLib && EWLib.pick ? EWLib.pick(lt) : { text: lt.en, lang: 'en' }; t = r.text || ''; lg = r.lang }
  if (vars) t = t.replace(/\{(\w+)\}/g, (_, k) => vars[k] != null ? (G.EWi18n ? EWi18n.n(vars[k]) : vars[k]) : '');
  if (lg && G.EWi18n && t) EWi18n.markLang(t, lg); return t }
const W = (k, v) => { const e = E(); return X(e && e.strings[k], v) || k };   /* screen words */
const LN = k => { const e = E(); return X(e && e.lines[k]) };               /* spoken lines */
const speak = (t, h) => { if (t && typeof say === 'function') say(t, h) };
const isTest = () => !!G.EW_TEST || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const automated = () => !!navigator.webdriver && !localStorage.getItem('emmaS5Force');
const reco = id => { try { return EWLib.get(id) } catch (e) { return null } };

/* ---------- explorer (Little 5-7 / Big 8-13): same store as the quiz and Cameroon screens ---------- */
function explorer() { try { return JSON.parse(localStorage.getItem('emmaCtryPrefs') || '{}').age || null } catch (e) { return null } }
function setExplorer(a) { try { const o = JSON.parse(localStorage.getItem('emmaCtryPrefs') || '{}'); o.age = a; localStorage.setItem('emmaCtryPrefs', JSON.stringify(o)) } catch (e) {} }
const bandsNow = () => { const e = E(), ex = (e && e.explorers) || {}; return ((ex[explorer() === 'big' ? 'big' : 'little'] || {}).bands) || (explorer() === 'big' ? ['8-10', '11-13'] : ['5-7']) };

/* ---------- comfort: narration / effects / music / quiet / captions / less movement ---------- */
function comfort() { const e = E(), d = Object.assign({ narration: true, effects: true, music: true, quiet: false, captions: false, reduceMotion: false }, (e && e.comfort && e.comfort.defaults) || {});
  const mine = st().comfort || {};
  if (mine.reduceMotion == null && G.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) d.reduceMotion = true;
  const c = Object.assign(d, mine); c.narration = !(typeof voiceOff !== 'undefined' && voiceOff); c.music = !(typeof muted !== 'undefined' && muted); return c }
function quietMutes(k) { const e = E(), q = (e && e.comfort && e.comfort.quietMutes) || ['music', 'effects']; return comfort().quiet && q.includes(k) }
G.fxMuted = function () { if (!E()) return typeof muted !== 'undefined' && muted; const c = comfort(); return !c.effects || quietMutes('effects') };
function setComfort(k, v) {
  if (k === 'narration') { if (typeof setVoiceOff === 'function') setVoiceOff(!v); return applyComfort() }
  if (k === 'music') { if (typeof muted !== 'undefined') { muted = !v; localStorage.setItem('emmaMute', muted ? '1' : '0'); if (typeof setMuteBtn === 'function') setMuteBtn(); if (muted) bgmStop(); else bgmFor(screen) } return applyComfort() }
  upd(o => { o.comfort = Object.assign({}, o.comfort, { [k]: !!v }) }); applyComfort();
  if (k === 'quiet') { if (v) bgmStop(); else bgmFor(screen) } }
function applyComfort() { if (!E()) return; const c = comfort(); document.body.classList.toggle('s5still', !!c.reduceMotion); document.body.classList.toggle('s5caps', !!c.captions) }
/* captions: the words Ari says stay on screen in a caption bar */
function caption(t) { const c = comfort(); if (!c.captions || !t) return; let b = document.getElementById('s5cap');
  if (!b) { b = document.createElement('div'); b.id = 's5cap'; b.setAttribute('role', 'status'); b.setAttribute('aria-live', 'polite'); document.body.appendChild(b) }
  b.textContent = t; b.classList.add('on'); clearTimeout(caption.t); caption.t = setTimeout(() => b.classList.remove('on'), Math.max(3000, t.length * 75)) }

/* ---------- activity log: places opened per day, per land (device only) ---------- */
function placeOf(s, a) { a = a || {};
  if (['wcards', 'wquiz', 'wcount', 'qplay'].includes(s) && a.l && a.p) return [a.l, a.l + ':' + a.p];
  if (s === 'ctry' && a.c) return ['world', 'ctry:' + a.c];
  if (['house', 'bible', 'morning'].includes(s)) return ['faith', 'faith:' + s];
  if (s === 'ssec' && a.s) return ['study', 'study:' + a.s];
  return null }
function track(s, a) { const p = placeOf(s, a); if (!p) return; const d = today();
  upd(o => { o.act = o.act || {}; const L = o.act[d] = o.act[d] || []; if (!L.includes(p[1])) L.push(p[1]);
    for (const k of Object.keys(o.act)) if (k < today(new Date(Date.now() - 40 * 864e5))) delete o.act[k];  /* keep ~40 days */
    o.lp = o.lp || {}; const lp = o.lp[p[0]] = o.lp[p[0]] || []; if (!lp.includes(p[1])) lp.push(p[1]);
    o.days = o.days || []; if (!o.days.includes(d)) o.days.push(d);
    if (s === 'ctry') { o.countries = o.countries || []; if (!o.countries.includes(a.c)) o.countries.push(a.c) } });
  rewards() }
const goalSize = () => { const e = E(), g = (e && e.treasure && e.treasure.dailyGoal) || { default: 3, min: 1, max: 10 }; const v = st().goal; return Math.min(g.max, Math.max(g.min, v || g.default)) };
const doneToday = () => ((st().act || {})[today()] || []).length;
function stickerAfter(k) { const e = E(), L = e && e.lands && e.lands[k]; return (L && L.stickerAfter) || 2 }
function countFor(kind, o) { switch (kind) {
  case 'activities': return Object.values(o.act || {}).reduce((n, l) => n + l.length, 0) + (o.actOld || 0);
  case 'lands': return Object.keys(o.lp || {}).filter(k => (o.lp[k] || []).length).length;
  case 'goals': return (o.goals || []).length; case 'days': return (o.days || []).length;
  case 'missions': return (o.missions && o.missions.n) || 0; case 'together': return o.together || 0;
  case 'countries': return (o.countries || []).length; case 'stars': return typeof stars !== 'undefined' ? stars : 0 } return 0 }
/* new stickers, badges and today's goal: shown at once (no sound, so an activity's own voice is not cut off); Ari says
   the line the next time the child is on the home map */
function rewards() { const e = E(); if (!e || !e.treasure || !e.treasure.enabled) return; const news = [];
  upd(o => { o.stickers = o.stickers || {}; o.badges = o.badges || {};
    for (const k of Object.keys(e.lands || {})) if (!o.stickers[k] && ((o.lp || {})[k] || []).length >= stickerAfter(k)) { o.stickers[k] = today(); news.push(['sticker', e.lands[k].sticker.emoji, X(e.lands[k].sticker.name)]) }
    const d = today(); o.goals = o.goals || [];
    if (!o.goals.includes(d) && ((o.act || {})[d] || []).length >= goalSize()) { o.goals.push(d); news.push(['goal', '🎯', W('dailyGoal')]) }
    for (const b of e.treasure.badges || []) if (!o.badges[b.key] && countFor(b.rule.kind, o) >= b.rule.count) { o.badges[b.key] = today(); news.push(['badge', b.emoji, X(b.name)]) }
    if (news.length) o.announce = (o.announce || []).concat(news.map(n => n[0])) });
  news.forEach((n, i) => setTimeout(() => toast(n[1] + ' ' + n[2]), i * 1600)) }
function toast(t) { const d = document.createElement('div'); d.className = 's5toast'; d.setAttribute('role', 'status'); d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3200) }
function announce() { const o = st(); if (!o.announce || !o.announce.length) return false; const k = o.announce[o.announce.length - 1]; upd(x => { x.announce = [] });
  speak(LN(k === 'badge' ? 'badgeEarned' : k === 'goal' ? 'goalDone' : 'stickerEarned'), 1); if (!comfort().reduceMotion && typeof confetti === 'function') confetti(40); return true }

/* ---------- the grown-up check (settings.parentGate: math or PIN, tries, lock) ---------- */
function gateHtml(pin, a, b) { return `<div class="subh">${escS(pin ? W('gatePin') : W('gateMath', { a, b }))}</div>
  <div class="row"><input id="pIn" type="password" inputmode="numeric" autocomplete="off" maxlength="${pin ? 8 : 4}" dir="ltr" aria-label="${escS(pin ? W('gatePin') : W('gateTitle'))}"></div><div class="err" id="pErr" role="alert"></div>` }
function gate(box, onPass, onCancel, purpose) {
  const S = SET() || { parentGate: {} }, pg = S.parentGate || {}, pin = localStorage.getItem('emmaParentPin');
  const usePin = !!pin && (pg.methods || ['math', 'pin']).includes('pin');
  const a = 12 + Math.floor(Math.random() * 8), b = 6 + Math.floor(Math.random() * 7);
  const lockLeft = () => Math.max(0, Math.ceil(((st().gateLock || 0) - Date.now()) / 1000));
  box.innerHTML = `<h2>🔒 ${escS(W('gateTitle'))}</h2>${gateHtml(usePin, a, b)}
   <div class="row"><button type="button" class="btn" id="pOk">${escS(W('ok'))}</button><button type="button" class="btn" id="pX">${escS(W('cancel'))}</button></div>`;
  const err = box.querySelector('#pErr'), inp = box.querySelector('#pIn');
  const showLock = () => { const s = lockLeft(); if (s) { err.textContent = W('gateLocked', { s }); inp.disabled = true; setTimeout(showLock, 1000) } else { inp.disabled = false; if (err.textContent && /\d/.test(err.textContent)) err.textContent = '' } };
  showLock();
  box.querySelector('#pX').onclick = () => { sfx.tap(); onCancel && onCancel() };
  box.querySelector('#pOk').onclick = () => { if (lockLeft()) return showLock(); const v = (typeof toLatinDigits === 'function' ? toLatinDigits(inp.value.trim()) : inp.value.trim());
    if (usePin ? v === pin : +v === a * b) { upd(o => { o.gateFails = 0; if (pg.logConfirmations && purpose) { o.checks = (o.checks || []).slice(-19); o.checks.push({ what: purpose, at: new Date().toISOString().slice(0, 16) }) } }); onPass() }
    else { const o = upd(x => { x.gateFails = (x.gateFails || 0) + 1; if (x.gateFails >= (pg.maxTries || 5)) { x.gateLock = Date.now() + 1000 * (pg.lockSeconds == null ? 60 : pg.lockSeconds); x.gateFails = 0 } });
      inp.value = ''; if (o.gateLock > Date.now()) showLock(); else err.textContent = W('gateWrong') } };
  inp.onkeydown = e => { if (e.key === 'Enter') box.querySelector('#pOk').click() }; setTimeout(() => inp.focus && inp.focus(), 50) }
/* a small grown-up check over any screen */
function askGrownup(purpose, onPass) { const d = document.createElement('div'); d.className = 'vpanel pgate'; d.id = 's5gate';
  d.innerHTML = '<div class="box" role="dialog" aria-modal="true"></div>'; document.body.appendChild(d);
  gate(d.firstChild, () => { d.remove(); onPass() }, () => d.remove(), purpose) }

/* ---------- time: screen limit and bedtime ---------- */
let lastAct = Date.now(), sessionActive = 0;
['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, () => { lastAct = Date.now() }, true));
const usedSec = () => ((st().used || {})[today()] || 0);
function limitMin() { const S = SET(); if (!S || !S.screenTime || !S.screenTime.enabled) return null; const dm = S.screenTime.dailyMinutes; const v = dm && dm.default; if (!v) return null; return v + ((st().extend || {})[today()] || 0) }
const timeUp = () => { const L = limitMin(); return L != null && usedSec() >= L * 60 };
setInterval(() => { if (!E() || document.hidden || Date.now() - lastAct > 120000) return; sessionActive += 15;
  upd(o => { o.used = o.used || {}; const d = today(); o.used = { [d]: (o.used[d] || 0) + 15 } });
  const L = limitMin(), S = SET();
  if (L != null) { const warnAt = (L - ((S.screenTime.warnBeforeMinutes) || 0)) * 60, u = usedSec();
    if (u >= warnAt && u < L * 60 && st().warned !== today()) { upd(o => { o.warned = today() }); toast('⏱️ ' + LN('timeWarn')); speak(LN('timeWarn')) }
    if (u >= L * 60 && !['s5timeup'].includes(screen)) go('s5timeup') }
  const M = S && S.missions; if (M && M.enabled && M.breakAfterMinutes && M.breakAfterMinutes.default && sessionActive >= M.breakAfterMinutes.default * 60 && !breakShown && !missionDoneToday() && screen === 'home') { breakShown = true; go('s5mission', { why: 'break' }) } }, 15000);
const toMin = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return h * 60 + m };
function bedtimeNow() { const S = SET(); if (!E() || !S || !S.bedtime || !S.bedtime.enabled) return false; if ((st().bedOverride || 0) > Date.now()) return false;
  const n = new Date(), m = n.getHours() * 60 + n.getMinutes(), a = toMin(S.bedtime.start), b = toMin(S.bedtime.end); return a <= b ? (m >= a && m < b) : (m >= a || m < b) }
function bedAllowed(s) { const S = SET(), T = (S && S.bedtime && S.bedtime.allowTypes) || [];
  const map = { story: ['bible', 'reader', 'bquiz', 'bdone'], together: ['s5together'], mission: ['s5mission'] };
  return ['s5bedtime', 's5privacy', 's5promise', 's5intro', 's5first'].includes(s) || T.some(t => (map[t] || []).includes(s)) }

/* ---------- missions (records of type mission, rules in settings.missions) ---------- */
let breakShown = false, openShown = false;
function periodNow() { const h = new Date().getHours() + new Date().getMinutes() / 60; return h < 11 ? 'morning' : h < 17 ? 'day' : h < 19.5 ? 'evening' : 'bedtime' }
function missionToday() { let L = []; try { L = EWLib.find({ type: 'mission' }) } catch (e) {} if (!L.length) return null;
  const S = SET(), kinds = (S && S.missions && S.missions.kinds) || [], bands = bandsNow();
  let pool = L.filter(r => (!kinds.length || kinds.includes(r.payload.kind)) && (r.tags.ageBands || []).some(b => bands.includes(b)));
  const tp = pool.filter(r => (r.payload.timeOfDay || []).includes(periodNow())); if (tp.length) pool = tp; if (!pool.length) pool = L;
  pool.sort((a, b) => a.id < b.id ? -1 : 1); const m = st().missions || {};
  if (m.date === today() && m.id) { const r = L.find(x => x.id === m.id); if (r) return r }
  return pool[dayNo() % pool.length] }
const missionState = () => { const m = st().missions || {}; return m.date === today() ? m : { date: today(), state: 'new', later: 0, n: m.n || 0 } };
const missionDoneToday = () => ['done', 'skipped'].includes(missionState().state);
function setMission(p) { upd(o => { const m = o.missions && o.missions.date === today() ? o.missions : { date: today(), state: 'new', later: 0, n: (o.missions && o.missions.n) || 0 }; o.missions = Object.assign(m, p) }) }
function firmBlocks(s) { const S = SET(), M = S && S.missions; if (!M || !M.enabled || M.defaultMode !== 'firm') return false;
  const ms = missionState(); return (ms.state === 'accepted' || (ms.state === 'offered' && (ms.later || 0) >= (M.laterAllowed || 0))) && !['s5mission', 's5privacy', 's5promise'].includes(s) }

/* ---------- first launch / intro sample ---------- */
const needFirst = () => { const e = E(); return e && e.firstLaunch && e.firstLaunch.enabled && !st().fl && !automated() };
const introOn = () => { const e = E(), s = e && e.samples; return s && s.draft && isTest() && s.intro && s.intro.enabled };
const mapSampleOn = () => { const e = E(), s = e && e.samples; if (!(s && s.draft && isTest() && s.map && s.map.enabled)) return false; const v = st().mapSample; return v == null ? !!s.map.defaultOn : v };

/* ---------- wrap go(): rules first, then the screen, then the log and the home extras ---------- */
const _go = G.go;
G.go = go = function (s, a) {
  if (!E()) return _go(s, a);
  if (s === 'home' && needFirst()) return noBack(_go('s5first', { i: 0 }));
  if (timeUp() && !['s5timeup', 's5privacy', 's5promise'].includes(s)) return noBack(_go('s5timeup'));
  const bt = bedtimeNow(); document.body.classList.toggle('s5dim', !!(bt && SET().bedtime.dim));
  if (bt && !bedAllowed(s)) return noBack(_go('s5bedtime', { blocked: s !== 'home' }));
  if (firmBlocks(s)) return _go('s5mission', { why: 'firm' });
  _go(s, a); noBack(); applyComfort(); track(s, a);
  if (s === 'home') afterHome() };
function noBack() { if (['s5first', 's5timeup', 's5bedtime'].includes(screen)) $('#backBtn').classList.add('hidden') }
const _bgmFor = G.bgmFor; G.bgmFor = bgmFor = function (s) { if (E()) { const S = SET(); if (quietMutes('music') || (bedtimeNow() && S.bedtime.musicOff) || (typeof muted !== 'undefined' && muted)) { bgmStop(); return } } return _bgmFor(s) };
const _say = G.say; G.say = say = function (t, h, q) { const r = _say(t, h, q); if (E()) caption((Array.isArray(t) ? t : [t]).filter(Boolean).join(' ')); return r };
const _conf = G.confetti; G.confetti = confetti = function (n) { if (E() && comfort().reduceMotion) return; return _conf(n) };
const _burst = G.burst; G.burst = burst = function (x, y, s) { if (E() && comfort().reduceMotion) return; return _burst(x, y, s) };

/* ---------- home extras: the bar (treasure, list/map, Together), Country of the Day, map sample, list view ---------- */
function afterHome() { const e = E(); if (!e) return;
  if ((st().view || (e.landList && e.landList.defaultView)) === 'list' && e.landList && e.landList.enabled) { landList(true); return finishHome() }
  if (mapSampleOn()) mapSample();
  const wm = document.getElementById('wmap'); if (!wm && !mapSampleOn()) return;
  if (mapSampleOn()) { main.insertAdjacentHTML('afterbegin', barHtml()); if (typeof G.searchBtnHtml === 'function' && !document.getElementById('ewsearch')) { main.insertAdjacentHTML('afterbegin', G.searchBtnHtml('home')); G.bindSearchBtn && G.bindSearchBtn('home') } bindBar(); return finishHome() }
  wm.insertAdjacentHTML('beforebegin', barHtml()); bindBar(); if (typeof fitMap === 'function') fitMap(); finishHome() }
function finishHome() { const S = SET();
  if (!announce() && S && S.missions && S.missions.enabled && S.missions.showOnOpen && !openShown && !missionDoneToday() && missionToday() && !automated()) { openShown = true; setTimeout(() => { if (screen === 'home') go('s5mission', { why: 'open' }) }, 400) } }
function cotd() { const e = E(); if (!e || !e.countryOfDay || !e.countryOfDay.enabled) return null; if (st().cotdHide === today()) return null; const pool = [];
  for (const src of e.countryOfDay.sources || []) {
    if (src === 'country-packs') (EWLib.packs ? EWLib.packs() : []).forEach(p => { const s = p.summary; if (s && s.type === 'country') pool.push({ kind: 'pack', slug: s.slug, name: X(s.name) || s.slug, flag: s.flag || null }) });
    else if (src.startsWith('deck:') && G.LANDS) { const r = reco(src.slice(5)); const D = r && LANDS.decks[r.payload.key];
      (D ? D.items : []).forEach((it, i) => { if (!pool.some(x => x.name === it.name)) pool.push({ kind: 'card', deck: r.payload.key, i, name: it.name, flag: it.flag }) }) } }
  if (!pool.length) return null; return pool[dayNo() % pool.length] }
function cotdOpen(c) { if (c.kind === 'pack') { go('ctry', { c: c.slug, from: 'home' }); return }
  const W0 = landById('world'), p = W0 && W0.places.find(q => q.deck === c.deck && q.type === 'cards'); if (!p) return;
  go('wcards', { l: 'world', p: p.id }); setTimeout(() => { const t = main.querySelector(`.wtile[data-i="${c.i}"]`); if (t) t.click() }, 80) }
function barHtml() { const e = E(), S = SET(), c = cotd(), list = e.landList && e.landList.enabled;
  return `<div class="s5bar" role="toolbar">${e.treasure && e.treasure.enabled ? `<button class="s5chip" id="s5tre">⭐ ${escS(W('treasureBtn'))}<b>${doneToday()}/${goalSize()}</b></button>` : ''}
   ${list ? `<button class="s5chip" id="s5list" aria-pressed="false">📋 ${escS(W('listBtn'))}</button>` : ''}
   ${S && S.together && S.together.enabled ? `<button class="s5chip" id="s5tog">💛 ${escS(W('togetherBtn'))}</button>` : ''}</div>
   ${c ? `<div class="s5cotd"><span class="s5cf">${c.flag ? `<img src="${escS(c.flag)}" alt="">` : '🌍'}</span><span class="s5ct"><small>${escS(W('cotdTitle'))}</small><b>${escS(c.name)}</b></span><button class="s5mini go" id="s5cgo">${escS(W('explore'))}</button><button class="s5mini" id="s5cno">${escS(W('notNow'))}</button></div>` : ''}` }
function bindBar() { const b = id => document.getElementById(id);
  const sb = b('ewsearch'), bar = document.querySelector('.s5bar'); if (sb && bar && sb.classList.contains('ewsearch-home')) { bar.prepend(sb); sb.classList.add('s5inbar') }  // keep the map clear: Search joins the bar
  b('s5tre') && (b('s5tre').onclick = () => { sfx.tap(); go('s5treasure') });
  b('s5list') && (b('s5list').onclick = () => { sfx.tap(); upd(o => { o.view = 'list' }); go('home') });
  b('s5tog') && (b('s5tog').onclick = () => { sfx.tap(); go('s5together') });
  const c = cotd(); if (c) { b('s5cgo').onclick = () => { sfx.tap(); cotdOpen(c) }; b('s5cno').onclick = () => { sfx.tap(); upd(o => { o.cotdHide = today() }); go('home') };
    if (!st().cotdSaid || st().cotdSaid !== today()) { upd(o => { o.cotdSaid = today() }) } } }

/* ---------- accessible land list: the lands straight from the library records (world order) ---------- */
function landRecords() { const w = reco('ew.world.home'); return w ? w.payload.lands.map(id => reco(id)).filter(Boolean) : [] }
function landList(asHome) { const e = E(); $('#title').textContent = W('landsTitle'); const o = st();
  const items = landRecords().map(r => { const p = r.payload, k = p.key, ex = (e.lands || {})[k] || {}, art = (p.layout && p.layout.m6 && p.layout.m6.art) || null;  // Study Land has no small island art yet: its sticker emoji stands in
    const n = (p.places || []).length || ((typeof LANDS !== 'undefined' && LANDS && LANDS.study && p.landType === 'library') ? LANDS.study.sections.length : 0);
    const got = (o.stickers || {})[k];
    return `<li><button class="s5land" data-l="${escS(k)}" style="--c:${escS(p.color || '#2f86e8')}"><span class="s5li">${art ? `<img src="${escS(art)}" alt="">` : `<i class="s5lemo" aria-hidden="true">${escS((ex.sticker && ex.sticker.emoji) || '🏝️')}</i>`}</span><span class="s5lt"><b>${escS(X(p.name))}</b><span>${escS(X(ex.about))}</span><small>${escS(W('places', { n }))}${got ? ' · ' + escS(ex.sticker.emoji) : ''}</small></span></button></li>` }).join('');
  main.innerHTML = `${asHome ? barHtml().replace(`📋 ${escS(W('listBtn'))}`, `🗺️ ${escS(W('mapBtn'))}`).replace('aria-pressed="false"', 'aria-pressed="true"') : ''}<div class="prompt"><span>${escS(LN('landList'))}</span><button class="say" aria-label="${escS(T('readAloud'))}">🔊</button></div><ul class="s5lands" aria-label="${escS(W('landsTitle'))}">${items}</ul>`;
  main.querySelector('.say').onclick = () => speak(LN('landList'));
  main.querySelectorAll('.s5land').forEach(b => b.onclick = () => { sfx.tap(); const L = landById(b.dataset.l); if (L && L.type === 'library') go('study'); else go('land', { id: b.dataset.l }) });
  if (asHome) { bindBar(); const l = document.getElementById('s5list'); if (l) l.onclick = () => { sfx.tap(); upd(x => { x.view = 'map' }); go('home') } } }
function s5lands() { landList(false); speak(LN('landList')) }

/* ---------- treasure: daily goal, stickers per land, badges. Free; no shop. ---------- */
function s5treasure() { const e = E(), o = st(), g = goalSize(), d = Math.min(doneToday(), g); $('#title').textContent = '⭐ ' + W('treasureTitle');
  const stick = landRecords().map(r => { const k = r.payload.key, ex = (e.lands || {})[k]; if (!ex) return ''; const got = (o.stickers || {})[k];
    return `<li class="s5st${got ? ' got' : ''}"><span class="s5se" aria-hidden="true">${got ? escS(ex.sticker.emoji) : '❔'}</span><b>${escS(got ? X(ex.sticker.name) : X(r.payload.name))}</b>${got ? '' : `<small>${escS(W('stickerHow', { n: stickerAfter(k) }))}</small>`}</li>` }).join('');
  const bad = (e.treasure.badges || []).map(b => { const got = (o.badges || {})[b.key], n = Math.min(countFor(b.rule.kind, o), b.rule.count);
    return `<li class="s5bd${got ? ' got' : ''}"><span class="s5se" aria-hidden="true">${escS(b.emoji)}</span><b>${escS(X(b.name))}</b><small>${got ? '✓' : `${NF(n)} / ${NF(b.rule.count)}`}</small></li>` }).join('');
  main.innerHTML = `<div class="prompt"><span>${escS(LN('treasure'))}</span><button class="say" aria-label="${escS(T('readAloud'))}">🔊</button></div>
   <section class="s5goal" aria-label="${escS(W('dailyGoal'))}"><h3>🎯 ${escS(W('dailyGoal'))}</h3><div class="s5bar2" role="progressbar" aria-valuemin="0" aria-valuemax="${g}" aria-valuenow="${d}"><i style="width:${(100 * d / g).toFixed(0)}%"></i></div><p>${escS(W('goalText', { done: d, goal: g }))}</p><p class="s5stars">⭐ ${NF(typeof stars !== 'undefined' ? stars : 0)}</p></section>
   <h3 class="s5h">${escS(W('stickers'))}</h3><ul class="s5grid">${stick}</ul><h3 class="s5h">${escS(W('badges'))}</h3><ul class="s5grid">${bad}</ul><p class="s5note">${escS(W('noShop'))}</p>`;
  main.querySelector('.say').onclick = () => speak(LN('treasure')); speak(LN('treasure')) }

/* ---------- Daily Ari Mission ---------- */
function s5mission(a) { const r = missionToday(), S = SET(); if (!r) { go('home'); return } const p = r.payload, M = S.missions || {}, firm = M.defaultMode === 'firm';
  if (missionState().state === 'new') setMission({ id: r.id, state: 'offered' }); const ms = missionState();
  $('#title').textContent = '🎯 ' + W('missionTitle');
  const task = X(p.task), lead = a && a.why === 'break' ? LN('missionBreak') : a && a.why === 'firm' ? LN('missionWait') : '';
  const canLater = ms.state !== 'accepted' && (ms.later || 0) < (M.laterAllowed || 0);
  main.innerHTML = `<div class="s5card s5mis"><img class="s5guide" src="img/world/guides/ari-thumbs.webp" alt="Ari"><h2>${escS(X(p.title))}</h2>${lead ? `<p class="s5lead">${escS(lead)}</p>` : ''}<p class="s5task">${escS(task)} <button class="say" aria-label="${escS(T('readAloud'))}">🔊</button></p>
   ${(p.steps || []).length ? `<ol class="s5steps">${p.steps.map(x => `<li>${escS(X(x))}</li>`).join('')}</ol>` : ''}<p class="s5meta">⏱️ ${escS(W('minutes', { n: p.minutes || 5 }))}${p.stars ? ' · ⭐ ' + NF(p.stars) : ''}</p>
   <div class="s5row">${ms.state === 'accepted' ? `<button class="btn s5big" id="s5did">${escS(W('missionDid'))}</button>` : `<button class="btn s5big" id="s5now">${escS(W('missionDoNow'))}</button>`}
   ${canLater ? `<button class="btn s5soft" id="s5later">${escS(W('missionLater'))}</button>` : ''}${firm ? `<button class="btn s5soft" id="s5skip">${escS(W('missionSkipGrownup'))}</button>` : ''}</div></div>`;
  main.querySelector('.say').onclick = () => speak(task); speak(lead ? [lead, task] : task);
  const b = id => document.getElementById(id);
  b('s5now') && (b('s5now').onclick = () => { sfx.tap(); setMission({ state: 'accepted' }); go('s5mission', {}); speak(LN('missionAskGrownup')) });
  b('s5did') && (b('s5did').onclick = () => { sfx.tap(); if (M.confirm === 'none') return finish(); askGrownup('mission:' + p.key, finish) });
  b('s5later') && (b('s5later').onclick = () => { sfx.tap(); setMission({ later: (ms.later || 0) + 1 }); speak(LN('missionLater')); _go('home'); afterHomeQuiet() });
  b('s5skip') && (b('s5skip').onclick = () => { sfx.tap(); askGrownup('mission-skip', () => { setMission({ state: 'skipped' }); go('home') }) });
  function finish() { setMission({ state: 'done', n: (missionState().n || 0) + 1 }); if (p.stars && typeof stars !== 'undefined') { stars += p.stars; setScore() }
    rewards(); main.innerHTML = `<div class="s5card s5mis"><img class="s5guide" src="img/world/guides/ari-cheer.webp" alt="Ari"><h2>🎉 ${escS(X(p.title))}</h2><p class="s5task">${escS(X(p.doneText))}</p><div class="s5row"><button class="btn s5big" id="s5home">${escS(W('done'))}</button></div></div>`;
    if (typeof sfx.win === 'function') sfx.win(); if (typeof confetti === 'function') confetti(60); speak(X(p.doneText), 1); b('s5home').onclick = () => { sfx.tap(); go('home') } } }
function afterHomeQuiet() { openShown = true; afterHome() }

/* ---------- Together Time ---------- */
function s5together() { let L = []; try { L = EWLib.find({ type: 'together' }).filter(r => r.payload.audience !== 'parent') } catch (e) {} $('#title').textContent = '💛 ' + W('togetherTitle');
  const bands = bandsNow(); L = L.filter(r => (r.tags.ageBands || []).some(b => bands.includes(b))).sort((a, b) => a.id < b.id ? -1 : 1);
  main.innerHTML = `<div class="prompt"><span>${escS(LN('together'))}</span><button class="say" aria-label="${escS(T('readAloud'))}">🔊</button></div>${L.map((r, i) => { const p = r.payload; return `<article class="s5card s5tog">
   <h2>${escS(X(p.title))} <small>⏱️ ${escS(W('minutes', { n: p.minutes || 10 }))}${p.screen === 'off' ? ' · 📵 ' + escS(W('screenOff')) : ''}</small></h2>${p.intro ? `<p>${escS(X(p.intro))}</p>` : ''}
   ${(p.steps || []).length ? `<ol class="s5steps">${p.steps.map(x => `<li>${escS(X(x))}</li>`).join('')}</ol>` : ''}${(p.talkAbout || []).length ? `<h3>💬 ${escS(W('togetherTalk'))}</h3><ul class="s5talk">${p.talkAbout.map(x => `<li>${escS(X(x))}</li>`).join('')}</ul>` : ''}
   ${(p.scripture || []).length ? `<p class="s5meta">📖 ${escS(p.scripture.join(', '))}</p>` : ''}<div class="s5row"><button class="btn s5soft s5say" data-i="${i}">🔊</button><button class="btn s5big s5did" data-i="${i}">${escS(W('togetherDid'))}</button></div></article>` }).join('')}`;
  main.querySelector('.prompt .say').onclick = () => speak(LN('together')); speak(LN('together'));
  main.querySelectorAll('.s5say').forEach(b => b.onclick = () => { const p = L[+b.dataset.i].payload; speak([X(p.title), X(p.intro), ...(p.steps || []).map(x => X(x))].filter(Boolean)) });
  main.querySelectorAll('.s5did').forEach(b => b.onclick = () => { sfx.tap(); upd(o => { o.together = (o.together || 0) + 1 }); rewards(); speak(LN('togetherDone'), 1); if (typeof confetti === 'function') confetti(40); b.disabled = true; b.textContent = '✓ ' + b.textContent }) }

/* ---------- screen limit reached: a gentle goodbye, offline ideas, grown-up can add time ---------- */
function s5timeup() { const e = E(), ideas = ((e.screenLimits || {}).offlineIdeas || []).map(x => X(x)), ext = (e.screenLimits || {}).extendMinutes || 10; $('#title').textContent = '⏱️ ' + W('timeUpTitle');
  if (typeof bgmStop === 'function') bgmStop();
  main.innerHTML = `<div class="s5card s5calm"><img class="s5guide" src="img/world/guides/ari-hello.webp" alt="Ari"><h2>${escS(W('timeUpTitle'))}</h2><p class="s5task">${escS(LN('timeUp'))}</p>
   ${ideas.length ? `<h3>${escS(W('offlineIdeas'))}</h3><ul class="s5talk">${ideas.map(t => `<li>${escS(t)}</li>`).join('')}</ul>` : ''}<div class="s5row"><button class="btn s5soft" id="s5more">${escS(W('grownupMore'))}</button></div></div>`;
  speak([LN('timeUp')]); document.getElementById('s5more').onclick = () => { sfx.tap(); askGrownup('screen-time+' + ext, () => { upd(o => { o.extend = { [today()]: (((o.extend || {})[today()]) || 0) + ext } }); go('home') }) } }

/* ---------- bedtime: calm screen, stories, goodnight prayer, Together Time ---------- */
function s5bedtime(a) { const e = E(), S = SET(), T0 = (S.bedtime.allowTypes || []), pr = ((e.bedtime || {}).prayer || []).map(x => X(x)); $('#title').textContent = '🌙 ' + W('bedtimeTitle');
  document.body.classList.toggle('s5dim', !!S.bedtime.dim);
  const lead = a && a.blocked ? LN('bedtimeLand') : LN('bedtime');
  main.innerHTML = `<div class="s5card s5night"><img class="s5guide" src="img/world/guides/ari-think.webp" alt="Ari"><h2>🌙 ${escS(W('bedtimeTitle'))}</h2><p class="s5task">${escS(lead)}</p>
   <div class="s5col">${T0.includes('story') ? `<button class="btn s5big" id="s5bst">${escS(W('bedtimeStories'))}</button>` : ''}<button class="btn s5big" id="s5bpr">${escS(W('bedtimePray'))}</button>
   ${T0.includes('together') ? `<button class="btn s5big" id="s5bto">${escS(W('bedtimeTogether'))}</button>` : ''}<button class="btn s5big" id="s5bgn">${escS(W('bedtimeNight'))}</button><button class="btn s5soft" id="s5bov">${escS(W('grownupOpen'))}</button></div>
   <div class="s5prayer" id="s5prayer" hidden>${pr.map(t => `<p>${escS(t)}</p>`).join('')}</div></div>`;
  speak(lead); const b = id => document.getElementById(id);
  b('s5bst') && (b('s5bst').onclick = () => { sfx.tap(); go(((e.bedtime || {}).storyModule) || 'bible') });
  b('s5bto') && (b('s5bto').onclick = () => { sfx.tap(); go('s5together') });
  b('s5bpr').onclick = () => { b('s5prayer').hidden = false; speak(pr) };
  b('s5bgn').onclick = () => { speak(LN('goodnight')); b('s5prayer').hidden = false; b('s5prayer').innerHTML = `<p class="s5gn">🌙 ${escS(LN('goodnight'))}</p>` };
  b('s5bov').onclick = () => { sfx.tap(); askGrownup('bedtime-open', () => { upd(o => { o.bedOverride = Date.now() + 30 * 60000 }); document.body.classList.remove('s5dim'); go('home') }) } }

/* ---------- privacy page and promise page ---------- */
function s5privacy() { const e = E(), P = e.privacy; $('#title').textContent = W('privacyTitle');
  main.innerHTML = `<article class="s5doc"><h2>📄 ${escS(W('privacyTitle'))}</h2>${P.status !== 'final' ? `<p class="s5draft">${escS(W('draftNote'))} (${escS(P.checkedOn)})</p>` : ''}
   ${P.sections.map(s => `<section><h3>${escS(X(s.title))}</h3>${s.body.map(t => `<p>${escS(X(t))}</p>`).join('')}</section>`).join('')}</article>` }
function s5promise() { const e = E(); $('#title').textContent = W('promiseTitle');
  main.innerHTML = `<article class="s5doc"><h2>🤝 ${escS(W('promiseTitle'))}</h2><ul class="s5prom">${(e.promise || []).map(p => `<li><span aria-hidden="true">${escS(p.icon)}</span><div><b>${escS(X(p.title))}</b><p>${escS(X(p.text))}</p></div></li>`).join('')}</ul>
   <p><button class="btn s5soft" id="s5toPriv">${escS(W('privacyBtn'))}</button></p></article>`;
  document.getElementById('s5toPriv').onclick = () => { sfx.tap(); go('s5privacy', { from: 'promise' }) } }

/* ---------- first launch (parent-led) ---------- */
function toggles(keys) { const c = comfort(), o = st(), e = E();
  return `<div class="s5tg">${keys.map(k => { const on = k === 'listView' ? (o.view || (e.landList && e.landList.defaultView)) === 'list' : !!c[k];
    return `<button class="s5sw${on ? ' on' : ''}" role="switch" aria-checked="${on}" data-k="${k}"><span>${escS(W(k))}</span><i>${escS(on ? W('on') : W('off'))}</i></button>` }).join('')}</div>` }
function bindToggles(root, redraw) { root.querySelectorAll('.s5sw').forEach(b => b.onclick = () => { sfx.tap(); const k = b.dataset.k, on = b.getAttribute('aria-checked') !== 'true';
  if (k === 'listView') upd(o => { o.view = on ? 'list' : 'map' }); else setComfort(k, on); redraw() }) }
function s5first(a) { const e = E(); let steps = (e.firstLaunch.steps || []).slice(); if (typeof langOffered === 'function' && langOffered().length < 2) steps = steps.filter(s => s !== 'language');
  const i = Math.min((a && a.i) || 0, steps.length - 1), k = steps[i]; $('#title').textContent = 'Emmavengers World';
  const nav = (last) => `<div class="s5row">${i ? `<button class="btn s5soft" id="s5fb">${escS(W('flBack'))}</button>` : ''}<button class="btn s5big" id="s5fn">${escS(last ? W('flDone') : i ? W('flNext') : W('flStart'))}</button></div>`;
  const dots = `<div class="s5dots" aria-hidden="true">${steps.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('')}</div>`;
  let body = '';
  if (k === 'welcome') body = `<div class="s5duo"><img src="img/world/guides/ari-hello.webp" alt="Ari"><img src="img/world/guides/ezra-face.webp" alt="Ezra"></div><h2>${escS(W('flTitle'))}</h2><p>${escS(W('flIntro'))}</p>`;
  if (k === 'language') body = `<h2>🌐 ${escS(W('flLanguage'))}</h2><div class="lgrid" id="s5langs">${langCards(langOffered(), true)}</div><div class="vdl" id="s5lmsg"></div>`;
  if (k === 'explorer') { const ex = explorer(), E0 = e.explorers || {}; body = `<h2>${escS(W('flWho'))}</h2><div class="s5who">${['little', 'big'].map(b => `<button class="s5age${ex === b ? ' on' : ''}" data-age="${b}" aria-pressed="${ex === b}"><span>${escS((E0[b] || {}).emoji || '')}</span><b>${escS(W(b))}</b><small>${escS(W(b + 'Age'))}</small></button>`).join('')}</div><p class="s5note">${escS(W('flWhoNote'))}</p>` }
  if (k === 'comfort') body = `<h2>🎧 ${escS(W('flComfort'))}</h2>${toggles(['narration', 'effects', 'music', 'captions', 'reduceMotion', 'listView'])}`;
  if (k === 'promise') body = `<h2>🤝 ${escS(W('flPromise'))}</h2><ul class="s5prom small">${(e.promise || []).map(p => `<li><span aria-hidden="true">${escS(p.icon)}</span><div><b>${escS(X(p.title))}</b></div></li>`).join('')}</ul><p><button class="btn s5soft" id="s5fp">${escS(W('flPrivacyLink'))}</button></p>`;
  main.innerHTML = `<div class="s5card s5first" data-step="${k}">${dots}${body}${nav(i === steps.length - 1)}</div>`;
  const b = id => document.getElementById(id);
  if (k === 'welcome') speak(LN('welcome'), 1);
  if (k === 'explorer') { speak(LN('whoExplores')); main.querySelectorAll('.s5age').forEach(x => x.onclick = () => { sfx.tap(); setExplorer(x.dataset.age); _go('s5first', { i }); speak(LN(x.dataset.age === 'big' ? 'bigChosen' : 'littleChosen'), 1) }) }
  if (k === 'language') bindLangCards(main, '#s5lmsg', () => _go('s5first', { i }));
  if (k === 'comfort') bindToggles(main, () => _go('s5first', { i }));
  if (b('s5fp')) b('s5fp').onclick = () => { sfx.tap(); _go('s5privacy', { from: 'first', i }) };
  if (b('s5fb')) b('s5fb').onclick = () => { sfx.tap(); _go('s5first', { i: i - 1 }) };
  b('s5fn').onclick = () => { sfx.tap();
    if (k === 'explorer' && !explorer()) setExplorer('little');
    if (i < steps.length - 1) return _go('s5first', { i: i + 1 });
    upd(o => { o.fl = today() }); speak(LN('ready'), 1);
    if (introOn() && e.samples.intro.autoplayAfterFirstLaunch) return _go('s5intro', { then: 'home' }); go('home') } }

/* ---------- SAMPLE: Ari and Ezra intro (5-10 s, Skip) ---------- */
let introTok = 0;
function s5intro(a) { const e = E(), I = e.samples.intro, tok = ++introTok; $('#title').textContent = 'Emmavengers World';
  main.innerHTML = `<div class="s5intro" role="region" aria-label="Intro"><span class="s5sample">${escS(W('sampleBadge'))}</span><button class="btn s5skip" id="s5skip">${escS(W('skip'))}</button>
   <i class="s5sun" aria-hidden="true">☀️</i><i class="s5cl c1" aria-hidden="true">☁️</i><i class="s5cl c2" aria-hidden="true">☁️</i><div class="s5stage" id="s5stage"></div><div class="s5sub" id="s5sub" aria-live="polite"></div></div>`;
  const end = () => { if (tok !== introTok) return; introTok++; stopVoice(); upd(o => { o.introSeen = today() }); go((a && a.then) || 'home') };
  document.getElementById('s5skip').onclick = () => { sfx.tap(); end() };
  let t = 0; I.beats.forEach((bt, j) => { setTimeout(() => { if (tok !== introTok) return; const sp = reco(bt.speaker), line = LN(bt.line);
      document.getElementById('s5stage').innerHTML = `<img class="s5ch ${sp && sp.payload.key === 'ezra' ? 's5fly' : 's5popin'}" src="${escS(bt.image || '')}" alt="${escS(sp ? X(sp.payload.name) : '')}">`;
      document.getElementById('s5sub').textContent = line; if (typeof _say === 'function') _say(line, 1, 1) }, t); t += bt.ms });
  setTimeout(end, Math.min(t, 1000 * (I.maxSeconds || 10)) + 300) }

/* ---------- SAMPLE: new opening map (real continent shapes, six lands, glowing paths, wooden sign, sun, whale, boat) ---------- */
function mapSample() { const e = E(), M = e.samples.map, Wd = reco('ew.world.home'); if (!Wd) return; const lands = landRecords(), deco = new Set(M.deco || []);
  const pos = k => M.lands[k] || [50, 50], hub = lands.find(r => r.payload.landType === 'library');
  const paths = deco.has('paths') && hub ? lands.filter(r => r !== hub).map(r => { const [x1, y1] = pos(hub.payload.key), [x2, y2] = pos(r.payload.key); return `<path d="M${x1} ${y1} Q ${(x1 + x2) / 2} ${Math.min(y1, y2) - 6} ${x2} ${y2}"/>` }).join('') : '';
  main.innerHTML = `<div class="s5mapbox"><span class="s5sample">${escS(W('sampleBadge'))}</span>${deco.has('sign') ? `<div class="s5sign">${escS(X(Wd.payload.title))}</div>` : ''}${deco.has('sun') ? '<i class="s5sun" aria-hidden="true">☀️</i>' : ''}
   <div class="s5mapwrap" id="s5mapwrap"><div class="s5map" id="s5map"><img class="s5world" src="img/world/sample/world-land.svg" alt=""><svg class="s5paths" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>
   ${['whale', 'boat'].filter(k => deco.has(k)).map(k => { const at = (M.decoAt || {})[k]; return `<i class="s5${k}" aria-hidden="true"${at ? ` style="left:${at[0]}%;top:${at[1]}%"` : ''}>${k === 'whale' ? '🐋' : '⛵'}</i>` }).join('')}
   ${lands.map(r => { const p = r.payload, [x, y] = pos(p.key), art = (p.layout && p.layout.m6 && p.layout.m6.art) || null;
      return `<button class="s5pin" data-l="${escS(p.key)}" style="left:${x}%;top:${y}%;--c:${escS(p.color || '#2f86e8')}" aria-label="${escS(X(p.name))}"><span class="s5pi">${art ? `<img src="${escS(art)}" alt="">` : '📚'}</span><span class="s5pl">${escS(X(p.name))}</span></button>` }).join('')}</div>
   </div><p class="s5swipe" aria-hidden="true">⟵ 👆 ⟶</p><button class="say wsay" aria-label="${escS(T('readAloud'))}">🔊</button></div>`;
  const wrap = document.getElementById('s5mapwrap'), map = document.getElementById('s5map');
  /* about half the world fits the phone's width (all six lands at once on a 390 px phone); swipe to see the rest */
  const fit = () => { const h = Math.min(wrap.clientHeight - 90, wrap.clientWidth * 1.8 * 494 / 1000); map.style.height = Math.max(240, h) + 'px';
    const xs = lands.map(r => pos(r.payload.key)[0]), mid = (Math.min(...xs) + Math.max(...xs)) / 2; wrap.scrollLeft = Math.max(0, map.offsetWidth * mid / 100 - wrap.clientWidth / 2) };
  requestAnimationFrame(fit);
  main.querySelector('.s5mapbox .wsay').onclick = () => speak(X(Wd.payload.intro));
  wrap.querySelectorAll('.s5pin').forEach(b => b.onclick = () => { sfx.tap(); const L = landById(b.dataset.l); if (L && L.type === 'library') go('study'); else go('land', { id: b.dataset.l }) }) }

/* ---------- Parents' Corner (gate, then every family setting on one page) ---------- */
const _openParents = G.openParents;
function weeklyTip() { let L = []; try { L = EWLib.find({ type: 'together' }).filter(r => r.payload.audience === 'parent') } catch (e) {} if (!L.length) return null;
  L.sort((a, b) => a.id < b.id ? -1 : 1); return L[Math.floor(dayNo() / 7) % L.length] }
G.openParents = openParents = function () { if (!E()) return _openParents();
  audioUnlock(); sfx.tap(); const d = document.createElement('div'); d.className = 'vpanel pgate s5par'; d.id = 'ppanel';
  d.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="${escS(W('pTitle'))}"></div>`; const box = d.firstChild; const close = () => { sfx.tap(); d.remove() };
  d.addEventListener('click', ev => { if (ev.target === d) close() }); document.body.appendChild(d);
  gate(box, () => inside(), close, 'parents');
  function sec(id, icon, title, html) { return `<section class="s5ps" id="${id}"><h3>${icon} ${escS(title)}</h3>${html}</section>` }
  function inside() { const S = SET(), e = E(), o = st(), ex = explorer(), langs = typeof langOffered === 'function' ? langOffered() : [], pin = localStorage.getItem('emmaParentPin');
    const may = new Set(S.parentsMayChange || []), sw = (id, on, label) => `<button class="s5sw${on ? ' on' : ''}" role="switch" aria-checked="${!!on}" id="${id}"><span>${escS(label)}</span><i>${escS(on ? W('on') : W('off'))}</i></button>`;
    const rng = (id, r, step) => { const opts = []; for (let v = r.min; v <= r.max; v += step) opts.push(v); return `<select id="${id}">${opts.map(v => `<option value="${v}"${v === r.default ? ' selected' : ''}>${v}</option>`).join('')}</select>` };
    const tip = weeklyTip(), g = (e.treasure && e.treasure.dailyGoal) || { min: 1, max: 10 };
    const stats = W('pStats', { today: doneToday(), days: (o.days || []).length, stickers: Object.keys(o.stickers || {}).length, badges: Object.keys(o.badges || {}).length, stars: typeof stars !== 'undefined' ? stars : 0 });
    const M = S.missions || {}, ST = S.screenTime || {}, B = S.bedtime || {}, TG = S.together || {};
    box.innerHTML = `<h2>👨‍👩‍👧 ${escS(W('pTitle'))}</h2>
     ${sec('s5pWho', '🧒', W('pWho'), `<div class="s5who small">${['little', 'big'].map(b => `<button class="s5age${ex === b ? ' on' : ''}" data-age="${b}" aria-pressed="${ex === b}"><span>${escS(((e.explorers || {})[b] || {}).emoji || '')}</span><b>${escS(W(b))}</b><small>${escS(W(b + 'Age'))}</small></button>`).join('')}</div>`)}
     ${profilesOn() ? sec('s5pProf', '👨‍👧‍👦', W('pProfiles'), (() => { const slots = listProfiles(), cur = activeProfile(), max = (SET().profiles && SET().profiles.maxSlots) || 6, slot = slots.find(s => s.id === cur) || slots[0];
        const btns = slots.map(s => `<button type="button" class="${s.id === cur ? 'on' : ''}" data-pid="${escS(s.id)}" aria-pressed="${s.id === cur}">${escS(labelOf(s))}</button>`).join('');
        return `<p class="s5note">${escS(W('pProfileNote'))}</p><div class="s5plist" role="group" aria-label="${escS(W('pProfiles'))}">${btns}</div>
         <label class="s5lab">${escS(W('pProfileName'))}<input class="s5pname" id="s5pname" maxlength="24" autocomplete="off" value="${escS(slot.name || '')}"></label>
         ${slots.length < max ? `<button type="button" class="btn s5soft" id="s5padd">${escS(W('pProfileAdd'))}</button>` : `<p class="s5note">${escS(W('pProfileFull', { n: max }))}</p>`}
         ${cur !== 'default' ? `<button type="button" class="btn s5soft" id="s5prem">${escS(W('pProfileRemove'))}</button>` : ''}` })()) : ''}
     ${langs.length > 1 ? sec('s5pLang', '🌐', TT('childLanguage', 0, "Child's language"), `<div class="lgrid" id="pLangs">${langCards(langs, true)}</div><div class="vdl" id="pLangMsg"></div>`) : ''}
     ${sec('s5pComfort', '🎧', W('pComfort'), toggles(['narration', 'effects', 'music', 'quiet', 'captions', 'reduceMotion', 'listView']))}
     ${may.has('screenTime.enabled') ? sec('s5pScreen', '⏱️', W('pScreen'), `${sw('s5stOn', ST.enabled, W('pScreenOn'))}<label class="s5lab">${escS(W('pScreenMin'))} ${rng('s5stMin', Object.assign({}, ST.dailyMinutes, { default: (ST.dailyMinutes && ST.dailyMinutes.default) || 60 }), 15)}</label><p class="s5note">${escS(W('pScreenUsed', { n: Math.floor(usedSec() / 60) }))}</p>`) : ''}
     ${may.has('bedtime.enabled') ? sec('s5pBed', '🌙', W('pBedtime'), `${sw('s5bdOn', B.enabled, W('pBedtimeOn'))}<label class="s5lab">${escS(W('pFrom'))} <input type="time" id="s5bdS" value="${escS(B.start || '19:30')}"></label><label class="s5lab">${escS(W('pTo'))} <input type="time" id="s5bdE" value="${escS(B.end || '06:30')}"></label>`) : ''}
     ${may.has('missions.enabled') ? sec('s5pMis', '🎯', W('pMissions'), `${sw('s5msOn', M.enabled, W('pMissionsOn'))}<div class="cseg" role="group" aria-label="${escS(W('pMissionMode'))}">${['gentle', 'firm'].filter(m => (M.modes || []).includes(m)).map(m => `<button class="s5mode${M.defaultMode === m ? ' on' : ''}" data-m="${m}">${escS(W(m === 'gentle' ? 'pGentle' : 'pFirm'))}</button>`).join('')}</div>${M.breakAfterMinutes ? `<label class="s5lab">${escS(W('pBreakAfter'))} ${rng('s5msBr', Object.assign({}, M.breakAfterMinutes, { default: M.breakAfterMinutes.default || 25 }), 5)}</label>` : ''}`) : ''}
     ${may.has('together.enabled') ? sec('s5pTog', '💛', W('pTogether'), `${sw('s5tgOn', TG.enabled, W('pTogetherOn'))}${tip ? `<div class="s5tip"><b>💡 ${escS(W('pTip'))}: ${escS(X(tip.payload.title))}</b>${(tip.payload.steps || []).map(x => `<p>${escS(X(x))}</p>`).join('')}</div>` : ''}`) : ''}
     ${e.treasure && e.treasure.enabled ? sec('s5pProg', '⭐', W('pProgress'), `<label class="s5lab">${escS(W('pGoal'))} ${rng('s5goal', { min: g.min, max: g.max, default: goalSize() }, 1)}</label><p class="s5note">${escS(stats)}</p><button class="btn s5soft" id="s5clear">${escS(W('pClear'))}</button>${(o.checks || []).length ? `<details><summary>${escS(W('pChecks'))}</summary><ul class="s5talk">${o.checks.slice().reverse().map(c => `<li>${escS(c.at.replace('T', ' '))} · ${escS(c.what)}</li>`).join('')}</ul></details>` : ''}`) : ''}
     ${sec('s5pPin', '🔐', W('pPin'), `<div class="subh">${escS(pin ? TT('changePin', 0, 'Change parent PIN (4 digits)') : TT('setPin', 0, 'Set parent PIN (4 digits)'))}</div><div class="row"><input id="pNew" type="password" inputmode="numeric" maxlength="4" dir="ltr"><button type="button" class="btn" id="pSave">${escS(TT('savePin', 0, 'Save PIN'))}</button></div><div class="err" id="pErr"></div>`)}
     ${sec('s5pInfo', 'ℹ️', W('pInfo'), `<div class="pbtns"><button class="btn" id="s5priv">${escS(W('privacyBtn'))}</button><button class="btn" id="s5prom">${escS(W('promiseBtn'))}</button><button type="button" class="btn" id="pVoice">${escS(TT('voiceSettingsBtn', 0, '🔊 Voice Settings'))}</button><a class="btn" id="pYt" href="${YOUTUBE_URL}" target="_blank" rel="noopener">${escS(TT('youtube', 0, '▶️ Emmavengers on YouTube'))}</a></div>`)}
     ${e.samples && e.samples.draft && isTest() ? sec('s5pArt', '🎨', W('pSamples'), `${e.samples.map && e.samples.map.enabled ? sw('s5mapOn', mapSampleOn(), W('pMapSample')) : ''}${introOn() ? `<button class="btn s5soft" id="s5intro">${escS(W('pIntroPlay'))}</button>` : ''}<button class="btn s5soft" id="s5again">${escS(W('pFirstLaunch'))}</button>`) : ''}
     <div class="row"><button type="button" class="btn" id="pX">${escS(W('done'))}</button></div>`;
    const b = id => box.querySelector('#' + id), redraw = () => { const y = box.scrollTop; inside(); box.scrollTop = y };
    const setS = (path, v) => { EWLib.setParentSetting(path, v); redraw() };
    b('pX').onclick = close; b('pVoice').onclick = () => { d.remove(); openVoiceSettings() };
    box.querySelectorAll('#s5pWho .s5age').forEach(x => x.onclick = () => { sfx.tap(); setExplorer(x.dataset.age); redraw() });
    box.querySelectorAll('#s5pProf .s5plist button').forEach(x => x.onclick = () => { sfx.tap(); setActiveProfile(x.dataset.pid); redraw() });
    const pn = b('s5pname'); if (pn) pn.onchange = pn.onblur = () => { renameProfile(activeProfile(), pn.value); redraw() };
    b('s5padd') && (b('s5padd').onclick = () => { sfx.tap(); addProfile(''); redraw() });
    b('s5prem') && (b('s5prem').onclick = () => { sfx.tap(); if (confirm(W('pProfileRemoveAsk'))) { removeProfile(activeProfile()); redraw() } });
    if (b('pLangs')) bindLangCards(box, '#pLangMsg', redraw);
    bindToggles(b('s5pComfort'), redraw);
    b('s5stOn') && (b('s5stOn').onclick = () => setS('screenTime.enabled', !ST.enabled)); b('s5stMin') && (b('s5stMin').onchange = ev => { EWLib.setParentSetting('screenTime.dailyMinutes', +ev.target.value); if (!ST.enabled) EWLib.setParentSetting('screenTime.enabled', true); redraw() });
    b('s5bdOn') && (b('s5bdOn').onclick = () => setS('bedtime.enabled', !B.enabled)); b('s5bdS') && (b('s5bdS').onchange = ev => setS('bedtime.start', ev.target.value)); b('s5bdE') && (b('s5bdE').onchange = ev => setS('bedtime.end', ev.target.value));
    b('s5msOn') && (b('s5msOn').onclick = () => setS('missions.enabled', !M.enabled)); box.querySelectorAll('.s5mode').forEach(x => x.onclick = () => setS('missions.defaultMode', x.dataset.m));
    b('s5msBr') && (b('s5msBr').onchange = ev => setS('missions.breakAfterMinutes', +ev.target.value));
    b('s5tgOn') && (b('s5tgOn').onclick = () => setS('together.enabled', !TG.enabled));
    b('s5goal') && (b('s5goal').onchange = ev => { upd(z => { z.goal = +ev.target.value }); redraw() });
    b('s5clear') && (b('s5clear').onclick = () => { if (!confirm(W(profilesOn() ? 'pClearAskChild' : 'pClearAsk'))) return; clearProgress(); redraw(); toast('✓ ' + W('pCleared')) });
    b('pSave').onclick = () => { const v = toLatinDigits(b('pNew').value.trim()); if (/^\d{4}$/.test(v)) { localStorage.setItem('emmaParentPin', v); b('pErr').style.color = '#1a8a3a'; b('pErr').textContent = TT('pinSaved', 0, 'PIN saved!') } else b('pErr').textContent = TT('pinRule', 0, 'Please use exactly 4 numbers.') };
    b('s5priv').onclick = () => { d.remove(); go('s5privacy', { from: 'parents' }) }; b('s5prom').onclick = () => { d.remove(); go('s5promise', { from: 'parents' }) };
    b('s5mapOn') && (b('s5mapOn').onclick = () => { upd(z => { z.mapSample = !mapSampleOn(); if (z.mapSample) z.view = 'map' }); redraw(); if (screen === 'home') go('home') });
    b('s5intro') && (b('s5intro').onclick = () => { d.remove(); go('s5intro', { then: 'home' }) });
    b('s5again') && (b('s5again').onclick = () => { d.remove(); upd(z => { delete z.fl }); localStorage.setItem('emmaS5Force', '1'); go('home') }) } };
/* progress only (settings, language, PIN and comfort choices stay) */
function clearProgress() { ['emmaStars', 'emmaLevels', 'emmaWorld', 'emmaQuiz', 'emmaCtry', 'emmaBible'].forEach(k => { try { localStorage.removeItem(k) } catch (e) {} });
  upd(o => { ['act', 'lp', 'days', 'goals', 'stickers', 'badges', 'missions', 'together', 'countries', 'announce', 'checks', 'used', 'extend'].forEach(k => delete o[k]) });
  if (profilesOn()) {
    const id = activeProfile();
    try { if (G.EWQuiz && EWQuiz.clear) EWQuiz.clear(id) } catch (e) {}
    const o = profRaw(); if (o.bags) { delete o.bags[id]; profPut(o) }
  }
  if (typeof stars !== 'undefined') { stars = 0; setScore() } }

/* ---------- screens and back targets ---------- */
const backHome = () => go('home');
Object.assign(XSCREENS, { s5first, s5lands, s5treasure, s5mission, s5together, s5timeup, s5bedtime, s5privacy, s5promise, s5intro });
Object.assign(XBACK, { s5first: () => {}, s5lands: backHome, s5treasure: backHome, s5mission: () => { if (firmBlocks('home')) return; go('home') }, s5together: backHome,
  s5timeup: () => {}, s5bedtime: () => {}, s5privacy: () => { const a = (G.__lastGo || [])[1] || {}; if (a.from === 'first') _go('s5first', { i: a.i || 0 }); else if (a.from === 'promise') go('s5promise'); else go('home') }, s5promise: backHome, s5intro: () => { introTok++; stopVoice(); go('home') } });
/* the star pill in the header opens the treasure */
const pill = document.getElementById('score'); if (pill) { pill.setAttribute('role', 'button'); pill.tabIndex = 0; pill.addEventListener('click', () => { if (E() && E().treasure && E().treasure.enabled && !['s5first', 's5intro', 's5timeup'].includes(screen)) { sfx.tap(); go('s5treasure') } }) }
if (G.EWLib && EWLib.ready) EWLib.ready.then(() => applyComfort()).catch(() => {});
G.__s5 = { state: st, comfort, explorer, cotd, missionToday: () => { const r = missionToday(); return r && r.id }, bedtimeNow, timeUp, goalSize, doneToday, E };
})(window);
