"""Check a deployed site:  python3 tools/verify_preview.py [URL]
Default is the old preview URL. Pass the live URL (…/emmavengers-house-game/) or the test URL
(…/emmavengers-world-test/). Live must hide Quiz Time and must not show the TEST badge or name;
preview and test must show Quiz Time (the draft sampler).
online + offline, Cameroon opens, data identical to the pre-Stage-1 files except the documented changes since then
(Stage 2 grammar fields nameDef/nameOf on deck items; French texts arrive in a language pack on the switch; Cameroon's
go-live approval on 2026-11-10: status, editorial.approvalRef, locales.en.status), the language switch (French labels +
full French pack, back to English), and the English voice: a tap plays a clip from voice/ whose bytes are exactly the
repo's (Stage 2 voice fix: af_aoede E3) clip, with no browser text-to-speech fallback."""
import asyncio,json,sys,hashlib,copy
from pathlib import Path
import sys as _sys
_sys.path.insert(0, str(Path(__file__).resolve().parent))
from hubnav import open_place, wait_land, place_visible, on_hub
from playwright.async_api import async_playwright
U=sys.argv[1] if len(sys.argv)>1 else 'https://emmavengerskidsworld-design.github.io/emmavengers-world-preview/'
import os;R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));F=os.path.join(os.path.dirname(os.path.abspath(__file__)),'fixtures','legacy-v0')+'/'
res=[]
INIT=open(os.path.join(R,'tools','test_voice_latency.py')).read().split('INIT="""')[1].split('"""')[0]
GOLIVE=('status',('editorial','approvalRef'),('locales','en','status'))   # Cameroon go-live approval (2026-11-10)
def golive(x):
  x=copy.deepcopy(x)
  for k in GOLIVE:
    k=(k,) if isinstance(k,str) else k;o=x
    for j in k[:-1]:o=o.get(j,{})
    o.pop(k[-1],None)
  return x
def no_fr(x,parent=None):   # the fixture without French texts: they now arrive in the French pack on the switch
  if isinstance(x,dict):return {k:no_fr(v,k) for k,v in x.items() if not(k=='fr' and 'en' in x and parent not in('locales','localeKeys'))}
  if isinstance(x,list):return [no_fr(v,parent) for v in x]
  return x
def no_grammar(L):   # Stage 2 grammar helper fields for question templates (docs/languages.md)
  L=copy.deepcopy(L)
  for d in L.get('decks',{}).values():
    for it in d.get('items',[]):it.pop('nameDef',None);it.pop('nameOf',None)
  return L
def no_stage3(L):   # Stage 3 quiz engine: places gain a 'quiz' link to their quiz bank (rules), new 'bank' places (docs/quiz-engine.md)
  L=copy.deepcopy(L)
  for l in L.get('lands',[]):
    l['places']=[p for p in l.get('places',[]) if p.get('type')!='bank']
    for p in l['places']:p.pop('quiz',None)
  return L
def no_stage5(L):   # Stage 5 preview: House/Bible/Mia lists and the extra Study shelves live on LANDS; whole-number map positions may be ints
  L=copy.deepcopy(L)
  L.pop('bible',None); L.pop('morning',None)
  if 'decks' in L: L['decks'].pop('house',None)
  st=L.get('study') or {}
  if 'sections' in st: st['sections']=st['sections'][:6]
  def nums(o):
    if isinstance(o,dict):
      return {k:float(v) if k in ('sx','sy','x','y') and isinstance(v,(int,float)) else nums(v) for k,v in o.items()}
    if isinstance(o,list): return [nums(v) for v in o]
    return o
  return nums(L)
# 29 Nov 2026: Cameroon end screen is praise, not a daily limit (Play again is the main button)
NEW_END={'exhausted':{'en':"Great job! You've done all the new Cameroon questions. Play again?",
                      'fr':"Bravo ! Tu as fait toutes les nouvelles questions sur le Cameroun. On rejoue ?"},
         'practise':{'en':'Play again','fr':'Rejouer'}}
# Live still has the pre-29-Nov wording; the praise rewrite is on the test site only until Emmanuel approves it.
LIVE_END={'exhausted':{'en':"You've answered every Cameroon question for today!",
                       'fr':"Tu as répondu à toutes les questions sur le Cameroun pour aujourd'hui !"},
          'practise':{'en':'Practise again (repeat questions)','fr':'Revoir (questions déjà vues)'}}
IS_LIVE='emmavengers-house-game' in U
def no_end_copy(x):
  x=copy.deepcopy(x); q=(x.get('payload') or {}).get('quiz') or {}
  for k in ('exhausted','practise'): q.pop(k, None)
  x.pop('revision', None)  # bumped by the 29 Nov wording/content build
  return x
async def voice_tap(pg,lg):
  await pg.evaluate("go('clearn',{c:'cameroon',i:0})");await pg.wait_for_timeout(1500)
  await pg.evaluate('__ev=[];stopVoice()');await pg.wait_for_timeout(200);await pg.tap('#cnext');e=None
  for _ in range(200):
    e=await pg.evaluate('__ev.find(x=>x.t>=__t0)||null')
    if e:break
    await pg.wait_for_timeout(50)
  if not e:return None
  e['ms']=round(e['t']-await pg.evaluate('__t0'));await pg.wait_for_timeout(3000)
  e['all']=await pg.evaluate('__ev.map(x=>x.src)');return e
def ok(c,m): res.append(c); print(('ok   ' if c else 'FAIL ')+m)
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']);ctx=await b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True);await ctx.add_init_script(INIT);pg=await ctx.new_page();errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:m.type=='error' and errs.append(m.text+' @ '+str((m.location or {}).get('url',''))))
    await pg.goto(U,wait_until='load');await pg.wait_for_function('typeof LANDS!=="undefined"&&LANDS!==null&&screen==="home"&&window.CTRY_READY',timeout=60000)
    st=await pg.evaluate('EWLib.status()');ok(st['ready'] and st['source']=='network',f"online first visit: release {st['sequence']}, {len(st['fetched'])} files, {st['bytes']/1024:.0f} KB, storage {st['storage']}")
    L=json.loads(await pg.evaluate('JSON.stringify(LANDS)'));fix=no_stage5(json.load(open(F+'lands.json')));ok(no_stage5(no_stage3(no_grammar(L)))==fix,'LANDS identical to the pre-Stage-1 lands.json (+ Stage 2 nameDef/nameOf, Stage 3 quiz links / Quiz Time place only, Stage 5 library lists and Study shelves)')
    ok(all('nameDef' in i for i in L['decks']['animals']['items']),'Stage 2 grammar fields present on the animal deck')
    pk=json.loads(await pg.evaluate('JSON.stringify(CT.packs.cameroon)'));ok(golive(no_end_copy(pk))==golive(no_end_copy(no_fr(json.load(open(F+'cameroon.json'))))),'Cameroon pack (English) identical to the original, except the go-live approval fields and the 29 Nov end-screen wording')
    qe=pk['payload']['quiz']
    if IS_LIVE:
      ok(qe.get('exhausted',{}).get('en')==LIVE_END['exhausted']['en'] and qe.get('practise',{}).get('en')==LIVE_END['practise']['en'],'live unchanged: Cameroon end screen still says “for today” / Practise again (praise wording is test-only until approved)')
    else:
      ok(qe.get('exhausted',{}).get('en')==NEW_END['exhausted']['en'] and qe.get('practise',{}).get('en')==NEW_END['practise']['en'] and 'for today' not in qe.get('exhausted',{}).get('en','').lower(),'Cameroon end screen: praise wording, Play again, not a daily limit')
    await pg.evaluate("go('land',{id:'world'})");await wait_land(pg)
    await open_place(pg,'cameroon');await pg.wait_for_timeout(1500)
    s=await pg.evaluate('screen');t=await pg.evaluate('document.querySelector("#main")?document.querySelector("#main").innerText.slice(0,120):document.body.innerText.slice(0,120)')
    ok(s in('ctry',) or 'Cameroon' in t,f'online: Cameroon opens (screen {s}: {t[:60]!r})');await pg.screenshot(path='/tmp/live-cameroon-online.png')
    # ---- English voice: the tapped line plays the repo's (en.voice in locales.json) clip from voice/, no text-to-speech
    await pg.evaluate("localStorage.setItem('emmaCtryPrefs',JSON.stringify({lang:'en',age:'little',guide:true}))")
    e=await voice_tap(pg,'en')
    if e:
      f=e['src'].split('?')[0].split('/')[-1];loc=os.path.join(R,'voice',f)
      site=bytes(await pg.evaluate("async u=>Array.from(new Uint8Array(await (await fetch(u,{cache:'no-store'})).arrayBuffer()))",e['src']))
      same=os.path.exists(loc) and hashlib.sha256(site).hexdigest()==hashlib.sha256(open(loc,'rb').read()).hexdigest()
      ok(e['src'].split('?')[0].split('/')[-2]=='voice' and same and 'TTS' not in e['all'],f"English tap plays voice/{f} ({e['k']}, {e['ms']} ms after the tap), bytes = repo clip: {same}, no TTS: {'TTS' not in e['all']}")
    else: ok(False,'English tap: no sound started within 10 s')
    # ---- language switch: French labels, the full French pack, French voice, back to English
    await pg.evaluate("go('ctry',{c:'cameroon'})");await pg.wait_for_timeout(1200);await pg.click('.clang[data-lang="fr"]')
    try: await pg.wait_for_function("EWi18n.lang==='fr'&&!document.querySelector('.clang[disabled]')&&(document.querySelector('.cmodes .cmode b')||{}).textContent==='Apprendre'",timeout=30000);fr=True
    except Exception: fr=False
    lab=await pg.evaluate("[...document.querySelectorAll('.cmodes .cmode b')].map(b=>b.textContent)");ok(fr and lab==['Apprendre','Jouer','Quiz','Histoires'],f'switch to French: labels {lab}')
    pk=json.loads(await pg.evaluate('JSON.stringify(CT.packs.cameroon)'));ok(golive(no_end_copy(pk))==golive(no_end_copy(json.load(open(F+'cameroon.json')))),'French: Cameroon pack with French identical to the original, except the 29 Nov end-screen wording')
    if IS_LIVE:
      ok(pk['payload']['quiz']['exhausted']['fr']==LIVE_END['exhausted']['fr'] and pk['payload']['quiz']['practise']['fr']==LIVE_END['practise']['fr'],'live unchanged: French end screen still has the original wording')
    else:
      ok(pk['payload']['quiz']['exhausted']['fr']==NEW_END['exhausted']['fr'] and pk['payload']['quiz']['practise']['fr']==NEW_END['practise']['fr'],'French end screen: praise wording (pending fluent review), Rejouer')
    e=await voice_tap(pg,'fr');ok(bool(e) and 'voice/' in e['src'] and 'TTS' not in e['all'],f"French tap plays a recorded clip ({e and e['src'].split('/')[-1]}, {e and e['ms']} ms)")
    await pg.evaluate("go('ctry',{c:'cameroon'})");await pg.wait_for_timeout(1200);await pg.click('.clang[data-lang="en"]')
    try: await pg.wait_for_function("EWi18n.lang==='en'&&(document.querySelector('.cmode[data-mode=learn] b')||{}).textContent==='Learn'",timeout=30000);en=True
    except Exception: en=False
    ok(en,'switch back to English: Learn label')
    # ---- Stage 3 quiz engine. Quiz Time is a draft sampler: preview/test only. Live must not show it,
    # and must not show the TEST badge or name (those switch on only for emmavengers-world-preview|test).
    live='emmavengers-house-game' in U
    ident=await pg.evaluate("[!!window.EW_TEST,!!document.getElementById('testBadge'),document.title,location.pathname]")
    if live:
      ok(not ident[0] and not ident[1] and 'TEST' not in ident[2],f'live identity: no TEST flag/badge/name (EW_TEST={ident[0]}, badge={ident[1]}, title={ident[2]!r})')
    ok(await pg.evaluate('!!window.EWQuiz&&!!EWLib.get("ew.quizrules.default")'),'quiz engine loaded with its rules records')
    await pg.evaluate("go('land',{id:'number'})");await wait_land(pg)
    qt=await place_visible(pg,'quiztime')
    if live:
      ok(not qt,'live: Quiz Time is hidden on Number Land')
    elif qt:
      await open_place(pg,'quiztime');await pg.wait_for_timeout(1500)
      q=await pg.evaluate("[screen,(document.querySelector('#qprompt')||{}).textContent||'',document.querySelectorAll('#qplay [data-o],[data-o]').length]")
      ok(q[0]=='qplay' and q[1].strip() and q[2]>=2,f'Quiz Time opens: {q[1].strip()[:50]!r}, {q[2]} answer buttons')
      await pg.evaluate('__ev=[];stopVoice();window.__t0=performance.now()');await pg.tap('#qsay');e=None
      for _ in range(200):
        e=await pg.evaluate('__ev.find(x=>x.t>=__t0)||null')
        if e:break
        await pg.wait_for_timeout(50)
      await pg.wait_for_timeout(2500);allv=await pg.evaluate('__ev.map(x=>x.src)')
      ok(bool(e) and 'voice/' in e['src'] and 'TTS' not in allv,f"quiz speaker plays recorded clips ({len(allv)} sounds: {[x.split('/')[-2]+'/'+x.split('/')[-1] if '/' in x else x for x in allv][:4]})")
    else: ok(False,'Quiz Time place missing on Number Land (preview/test should show the draft)')
    await pg.evaluate("go('wquiz',{l:'nature',p:'animalquiz'})");await pg.wait_for_timeout(1200)
    ok(await pg.evaluate("screen==='wquiz'&&document.querySelectorAll('[data-ok]').length>=2"),'a land quiz (Animal Quiz) still plays on the engine')
    # ---- quiz voice rule (2026-11-16): Big Explorers hear nothing automatically and get the Read to me switch
    await pg.evaluate("localStorage.setItem('emmaCtryPrefs',JSON.stringify({lang:'en',age:'big',guide:true}))")
    await pg.evaluate("__ev=[];stopVoice();window.__t0=performance.now();go('wquiz',{l:'nature',p:'animalquiz'})");await pg.wait_for_timeout(1500)
    big=await pg.evaluate("[!!document.querySelector('#qread'),__ev.filter(x=>x.t>=__t0).length]")
    ok(big[0] and big[1]==0,f'Big Explorers: Read to me switch shown, nothing read automatically ({big[1]} sounds)')
    await pg.evaluate("localStorage.setItem('emmaCtryPrefs',JSON.stringify({lang:'en',age:'little',guide:true}))")
    await pg.evaluate("__ev=[];stopVoice();window.__t0=performance.now();go('wquiz',{l:'nature',p:'animalquiz',r:1})");await pg.wait_for_timeout(4000)
    lit=await pg.evaluate("[!!document.querySelector('#qread'),__ev.filter(x=>x.t>=__t0).map(x=>x.src)]")
    ok(not lit[0] and len(lit[1])>=2 and all('voice/' in x for x in lit[1]),f'Little Explorers: question + answers read from recorded clips ({len(lit[1])} sounds), no switch')
    await pg.evaluate("go('home')");await pg.wait_for_timeout(500)
    info=await pg.evaluate("""async()=>{await navigator.serviceWorker.ready;const t0=Date.now();for(;;){const sw=await fetch('sw.js').then(r=>r.text());const want=JSON.parse(sw.match(/ASSETS=(\\[.*?\\]);/)[1]);
      /* every file of THIS build's core on the phone (the worker takes charge after the shell; the rest downloads in the background) */let have=0;for(const u of want)if(await caches.match(new URL(u,location.href).href,{ignoreSearch:true}))have++;
      if(have>=want.length&&navigator.serviceWorker.controller)return {have,want:want.length,s:(Date.now()-t0)/1000};if(Date.now()-t0>600000)return {timeout:true,have,want:want.length};await new Promise(z=>setTimeout(z,2000))}}""")
    ok(not info.get('timeout'),f'service worker precache complete {info}')
    await ctx.set_offline(True);await pg.reload(wait_until='load')
    await pg.wait_for_function('typeof LANDS!=="undefined"&&LANDS!==null&&screen==="home"&&window.CTRY_READY',timeout=30000)
    st=await pg.evaluate('EWLib.status()');ok(st['source']=='device' and not st['fetched'],f"OFFLINE reload: content from device copy, release {st['sequence']}")
    await pg.evaluate("go('land',{id:'world'})");await wait_land(pg);await open_place(pg,'cameroon');await pg.wait_for_timeout(1500)
    s=await pg.evaluate('screen');ok(s=='ctry',f'OFFLINE: Cameroon opens (screen {s})');await pg.screenshot(path='/tmp/live-cameroon-offline.png')
    # Stage 4 kid-safe search: the rules record is draft until approved, so live has no Search button; test/preview do,
    # and it works offline (only the app's own library; nothing typed is kept)
    await pg.evaluate("go('home')");await pg.wait_for_timeout(500);sb=await pg.query_selector('#ewsearch')
    if live: ok(sb is None,'live: no Search button yet (Stage 4 rules are draft)')
    else:
      ok(sb is not None and ident[1],f'test site: Search button on home, TEST badge shown (badge={ident[1]})')
      if sb:
        await sb.click();await pg.wait_for_timeout(500);await pg.fill('#sq','lion');await pg.wait_for_timeout(700)
        r=await pg.evaluate('__searchState()');ok(bool(r['results']) and r['results'][0]=='card:animal.lion',f"OFFLINE: search 'lion' -> {r['results'][:3]}")
        await pg.screenshot(path='/tmp/test-search-offline.png')
        await pg.click('.sopen[data-i="0"]');await pg.wait_for_timeout(600);ok(await pg.evaluate('screen')=='wcards','OFFLINE: the search result opens the Lion card')
    # Stage 5 family features: the experience record is draft, so live keeps the old home and Parents area;
    # test/preview show the home bar (Treasure, list), and Treasure opens OFFLINE with no star shop
    await pg.evaluate("go('home')");await pg.wait_for_timeout(500)
    s5=await pg.evaluate("[!!window.__s5,!!(window.__s5&&__s5.E()),!!document.querySelector('.s5bar')]")
    if live: ok(not s5[1] and not s5[2],f'live: no Stage 5 home bar or experience record (record={s5[1]}, bar={s5[2]})')
    else:
      ok(s5[1] and s5[2],f'test site: Stage 5 experience record loaded and home bar shown ({s5})')
      ids=[s.get('id') for s in (L.get('study') or {}).get('sections') or []]
      ok(bool(L.get('bible')) and bool(L.get('morning')) and bool((L.get('decks') or {}).get('house')),'test site: House, Bible and Mia lists are on LANDS')
      ok(ids[:6]==['animals','house','flags','letters','numbers','bible'] and ids[6:]==['prayers','morning','cameroon'],f'test site: Study Land has the extra shelves {ids}')
      await pg.evaluate("go('s5treasure')");await pg.wait_for_timeout(600)
      tr=await pg.evaluate("[screen,[...document.querySelectorAll('button,a')].some(x=>/shop|buy|spend/i.test(x.innerText))]")
      ok(tr[0]=='s5treasure' and not tr[1],f'OFFLINE: Treasure opens, no star shop ({tr})');await pg.screenshot(path='/tmp/test-stage5-treasure-offline.png')
      await pg.evaluate("go('home')")
    ok(not errs,f'no page errors {errs[:6]}')
    await b.close()
asyncio.run(main());print('LIVE VERIFY','PASSED' if all(res) else 'FAILED');sys.exit(0 if all(res) else 1)
