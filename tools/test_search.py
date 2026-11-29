"""Kid-safe search (Stage 4) browser test:  python3 tools/test_search.py [shots_dir]
Phone portrait 390x844, preview content (the test site's library). Checks, in plain words:
 - the big Search button is on the home map, in each land and in Study Land, and NOT on the live library (draft rules)
 - search finds only the app's own content: 'lion' -> the Lion card (picture, opens it), 'Ari' -> the Lion card,
   a typo ('elefant') -> 'Did you mean Elephant?', Cameroon, a Bible story, French ('Cameroun', French labels)
 - picture buttons for children who do not type (Animals = the 10 animal cards), the six lands
 - a rude word -> 'Let's search for something else!' with no results and the word never shown back
 - 'I'm scared' -> the help line (and results are not hidden); no match -> the friendly no-match card
 - typed HTML or a web address is just letters (nothing runs, nothing opens)
 - privacy: while typing there is NO network request, nothing is written to localStorage / sessionStorage /
   IndexedDB / cookies, the address and history do not change; leaving search clears the box
 - voice: Little (5-7) hears the prompt and the first result by itself; Big (8-13) hears nothing until they tap a
   speaker or turn Read to me on; every line search can speak has a recorded clip (no text-to-speech)
 - land search starts in that land and says clearly when it shows all lands instead
 - big tap targets (>= 48 px), every button has a name, no sideways scrolling, no console errors
 - offline: with the network off (offline worker in charge) search still works
 - the Python rules (validator) and the app's engine agree on normalizing, blocked words and help words"""
import asyncio, threading, functools, http.server, sys, json, subprocess, os, re
from pathlib import Path
from playwright.async_api import async_playwright
ROOT = Path(__file__).resolve().parents[1]; OUT = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/ew-tests/search-shots'); OUT.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(ROOT / 'tools'))
from content import search as srch
RULES = next(r for r in json.load(open(ROOT / 'content/src/core/search.json'))['records'] if r['type'] == 'search-rules')['payload']
L = lambda k: RULES['lines'][k]['en']
fails = []
def ok(c, m):
    print(('OK   ' if c else 'FAIL ') + m, flush=True)
    if not c: fails.append(m)

# ---- 1. the validator's rules and the app's engine agree ----
CORPUS = ["Noah's Ark", 'Éléphant', 'lion', 'LION!!', 'big cat', 'f u c k', 'sh!t', 'Sh1t', 'Scunthorpe', 'Nigeria', 'Essex', 'class', 'peacock',
          'bite', "j'ai peur", 'help me', 'I am scared', 'hello world', 'مرحبا', '日本', 'Cameroun', 'p0rn', 'pornography', '<b>x</b>', 'https://x.com']
js = subprocess.run(['node', '-e', '''const E=require("./search.js"),fs=require("fs");const R=JSON.parse(fs.readFileSync("content/src/core/search.json","utf8")).records[0].payload;
const C=JSON.parse(process.argv[1]);console.log(JSON.stringify(C.map(q=>[E.norm(q),E.isBlocked(q,R,["en"]),E.isBlocked(q,R,["fr","en"]),E.helpHit(q,R)])))''', json.dumps(CORPUS)],
                    cwd=ROOT, capture_output=True, text=True)
J = json.loads(js.stdout)
for q, j in zip(CORPUS, J):
    py = [srch.normalize(q), srch.is_blocked(q, RULES, ['en']), srch.is_blocked(q, RULES, ['fr', 'en']), srch.help_hit(q, RULES)]
    ok(py == j, f'python and app agree on {q!r} ' + ('' if py == j else f'py={py} js={j}'))

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def handle(self):
        try: super().handle()
        except Exception: pass
HOOK = """()=>{if(window.__said)return;const o=say;window.__said=[];say=function(t,h,q){__said.push(...[].concat(t).filter(Boolean));return o(t,h,q)}}"""
BAD = 'f' + 'uck'   # the test's rude word (kept out of the page text check below by construction)
SIZES = """()=>{const out=[];document.querySelectorAll('#main button, #main input').forEach(b=>{const r=b.getBoundingClientRect();if(!r.width)return;
 const name=(b.getAttribute('aria-label')||b.textContent||'').trim();out.push({c:b.className||b.id||b.tagName,w:Math.round(r.width),h:Math.round(r.height),name:!!name})});
 return {out,sw:document.documentElement.scrollWidth,mw:main.scrollWidth,W:innerWidth}}"""

async def main():
    h = functools.partial(Q, directory=str(ROOT)); http.server.ThreadingHTTPServer.allow_reuse_address = True
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), h); threading.Thread(target=srv.serve_forever, daemon=True).start(); url = f'http://127.0.0.1:{srv.server_port}/'
    async with async_playwright() as P:
        b = await P.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        # ---- live library: no search yet (the rules record is a draft until Emmanuel approves Stage 4) ----
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); pg = await ctx.new_page()
        await ctx.add_init_script("window.EW_CHANNEL='live'")
        await pg.goto(url, wait_until='load'); await pg.wait_for_function('LANDS!==null'); await pg.wait_for_timeout(300)
        ok(await pg.query_selector('#ewsearch') is None, 'live library: no Search button (draft rules are stripped from live)')
        await ctx.close()

        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True); pg = await ctx.new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)))
        pg.on('console', lambda m: m.type == 'error' and 'favicon' not in m.text and errs.append('CONSOLE ' + m.text))
        dialogs = []; pg.on('dialog', lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.dismiss())))
        reqs = []; pg.on('request', lambda r: reqs.append(r.url)); badr = []; pg.on('response', lambda r: r.status >= 400 and badr.append((r.status, r.url)))
        await pg.goto(url, wait_until='load'); await pg.evaluate("localStorage.clear()"); await pg.reload(wait_until='load')
        await pg.wait_for_function('LANDS!==null'); await pg.wait_for_function('window.CTRY_READY===true', timeout=20000); await pg.wait_for_timeout(500)
        await pg.evaluate(HOOK)
        btn = await pg.query_selector('#ewsearch'); bb = btn and await btn.bounding_box()
        ok(bool(bb) and bb['height'] >= 56 and bb['width'] >= 56 and bb['x'] >= 0 and bb['x'] + bb['width'] <= 390 and bb['y'] + bb['height'] <= 844, f'home: big Search button on the map {bb}')
        await pg.screenshot(path=str(OUT / '01-home-search-button.png'))
        # ---- open search (Little: the prompt is read) ----
        await pg.evaluate('__said.length=0'); await pg.click('#ewsearch'); await pg.wait_for_function("screen==='search'"); await pg.wait_for_timeout(400)
        said = await pg.evaluate('__said.slice()')
        ok(L('prompt') in said, f'Little: the prompt is read on open {said}')
        inp = await pg.evaluate("(()=>{const i=document.querySelector('#sq');return {ac:i.autocomplete,sp:i.spellcheck,cap:i.getAttribute('autocapitalize'),ml:i.maxLength,form:!!i.form,name:i.name,label:i.getAttribute('aria-label')}})()")
        ok(inp['ac'] == 'off' and inp['sp'] is False and inp['cap'] == 'none' and inp['ml'] == 80 and not inp['form'] and not inp['name'] and inp['label'],
           f'search box: no autocomplete/spellcheck/form/name, 80 characters, labelled {inp}')
        n_chips = await pg.evaluate("document.querySelectorAll('.schip').length")
        ok(n_chips >= len(RULES['chips']) + 6, f'picture buttons + six lands when the box is empty ({n_chips})')
        await pg.screenshot(path=str(OUT / '02-search-empty-picture-buttons.png'))
        st = await pg.evaluate(SIZES)
        small = [x for x in st['out'] if (x['h'] < 48 or x['w'] < 48)]; noname = [x for x in st['out'] if not x['name']]
        ok(not small, f'every button >= 48 px {small[:4]}'); ok(not noname, f'every button has a name {noname[:4]}')
        ok(st['sw'] <= st['W'] + 1, f'no sideways scrolling ({st["sw"]} <= {st["W"]})')
        # ---- privacy while typing ----
        snap = "(async()=>{const dbs=indexedDB.databases?(await indexedDB.databases()).map(d=>d.name+':'+d.version):[];return {ls:JSON.stringify(Object.entries(localStorage).sort()),ss:JSON.stringify(Object.entries(sessionStorage)),ck:document.cookie,href:location.href,hl:history.length,dbs:JSON.stringify(dbs)}})()"
        await pg.evaluate("""()=>{window.__idbw=0;for(const m of ['put','add','delete','clear']){const o=IDBObjectStore.prototype[m];IDBObjectStore.prototype[m]=function(){__idbw++;return o.apply(this,arguments)}}}""")
        before = await pg.evaluate(snap); reqs.clear()
        QUERIES = ['lion', 'elefant', 'zebrq', 'my secret name is Tom', 'Tom Smith 12 Long Street', BAD, 'hippo']
        for q in QUERIES:
            await pg.fill('#sq', ''); await pg.type('#sq', q, delay=15); await pg.wait_for_timeout(450)
        await pg.wait_for_timeout(300)
        after = await pg.evaluate(snap); idbw = await pg.evaluate('__idbw')
        leaked = [u for u in reqs if any(re.sub(r'\W', '', q.lower())[:5] in re.sub(r'\W', '', u.lower()) for q in QUERIES[3:6])]
        net = [u for u in reqs if not re.search(r'/voice/|/img/', u)]
        ok(not leaked, f'nothing typed appears in any request {leaked[:3]}')
        ok(not net, f'no network request except picture/voice files of results while typing {net[:3]}')
        ok(before == after and idbw == 0, f'nothing written to localStorage/sessionStorage/IndexedDB/cookies; address and history unchanged (idb writes {idbw})')
        # ---- lion ----
        await pg.evaluate('__said.length=0'); await pg.fill('#sq', 'lion'); await pg.wait_for_timeout(1800)
        s = await pg.evaluate('__searchState()')
        ok(s['state'] == 'results' and s['results'][0] == 'card:animal.lion', f"'lion' -> the Lion card first {s['results'][:4]}")
        said = await pg.evaluate('__said.slice()')
        ok(L('found') in said and 'Lion!' in said, f'Little: hears "{L("found")}" and the first result {said}')
        img = await pg.evaluate("(()=>{const i=document.querySelector('.scard img');return i&&{w:i.naturalWidth,src:i.getAttribute('src')}})()")
        ok(bool(img) and img['w'] > 0, f'result has a picture {img}')
        await pg.screenshot(path=str(OUT / '03-search-lion.png'))
        st = await pg.evaluate(SIZES); small = [x for x in st['out'] if (x['h'] < 48 or x['w'] < 48)]
        ok(not small and st['sw'] <= st['W'] + 1, f'results: big tap targets, no sideways scroll {small[:3]}')
        await pg.click('.sopen[data-i="0"]'); await pg.wait_for_timeout(500)
        o = await pg.evaluate("({s:screen,pop:!!document.querySelector('.wpop'),w:(document.querySelector('.wpop .wword')||{}).textContent})")
        ok(o['s'] == 'wcards' and o['pop'] and 'Lion' in (o['w'] or ''), f'tapping it opens the Lion card in Animal Safari {o}')
        await pg.evaluate("go('home')"); await pg.click('#ewsearch'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("document.querySelector('#sq').value===''&&__searchState().q===''"), 'coming back: the box is empty (nothing kept)')
        for q, want, m in [('big cat', 'card:animal.lion', "'big cat' -> Lion card"), ('hippo', 'card:animal.hippopotamus', 'hippo -> Hippopotamus'),
                           ('cameroon', 'country:cameroon', 'Cameroon -> the country'), ('noah', 'bible:noah', "Noah -> Noah's Ark (Bible story)"),
                           ('animal quiz', 'place:nature.animalquiz', 'Animal Quiz'), ('a', 'card:letter.A', "'a' -> letter A"), ('3', 'card:number.3', "'3' -> number 3"),
                           ('build the flag', 'game:cameroon.P2', 'a Cameroon game by name'), ('cup', 'thing:', 'a house thing')]:
            await pg.fill('#sq', q); await pg.wait_for_timeout(450); s = await pg.evaluate('__searchState()')
            ok(bool(s['results']) and s['results'][0].startswith(want), f"{m} {s['results'][:3]}")
        await pg.fill('#sq', 'Ari'); await pg.wait_for_timeout(450); s = await pg.evaluate('__searchState()')
        ok('card:animal.lion' in s['results'][:2], f"'Ari' (the lion cub) -> the Lion card near the top {s['results'][:3]}")
        await pg.fill('#sq', 'elefant'); await pg.wait_for_timeout(450); s = await pg.evaluate('__searchState()')
        dym = await pg.evaluate("(document.querySelector('#sdym')||{}).textContent||''")
        ok(s['suggest'] == 'Elephant' and 'Elephant' in dym and s['results'][0] == 'card:animal.elephant', f'typo: "{dym}" shown, not silently replaced')
        await pg.screenshot(path=str(OUT / '04-search-did-you-mean.png'))
        await pg.click('#sdym'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("document.querySelector('#sq').value") == 'Elephant', 'tapping "Did you mean" puts the word in the box')
        # ---- blocked ----
        await pg.evaluate('__said.length=0'); await pg.fill('#sq', BAD + ' lion'); await pg.wait_for_timeout(1700)
        s = await pg.evaluate('__searchState()'); txt = await pg.evaluate('document.body.innerText.toLowerCase()')
        ok(s['state'] == 'blocked' and not s['results'], 'rude word: no results')
        ok(await pg.evaluate("document.querySelector('#sq').value") == '' and BAD not in txt, 'rude word: box cleared, the word is never shown back')
        ok(L('else') in txt.replace('’', "'") or L('else').lower() in txt, 'rude word: "Let\'s search for something else!" on screen')
        ok(L('else') in await pg.evaluate('__said.slice()'), 'Little hears it too')
        await pg.screenshot(path=str(OUT / '05-search-something-else.png'))
        # ---- help ----
        await pg.fill('#sq', "I'm scared"); await pg.wait_for_timeout(450)
        ok(await pg.evaluate("!!document.querySelector('.smsg.shelp')") and (await pg.evaluate('__searchState()'))['help'], 'help words -> the help line')
        await pg.screenshot(path=str(OUT / '06-search-help-line.png'))
        await pg.fill('#sq', 'help lion'); await pg.wait_for_timeout(450); s = await pg.evaluate('__searchState()')
        ok(s['help'] and s['results'] and s['results'][0] == 'card:animal.lion', 'the help line does not hide results')
        await pg.fill('#sq', ''); await pg.click('#shelpb'); await pg.wait_for_timeout(600)
        ok(await pg.evaluate("!!document.querySelector('.smsg.shelp')"), '"Need help staying safe?" is always there')
        await pg.type('#sq', 'zebra', delay=20); await pg.wait_for_timeout(500)
        ok(await pg.evaluate("!!document.querySelector('.smsg.shelp')"), 'once asked for, the help line stays while they keep searching')
        # ---- no match / html / url ----
        await pg.fill('#sq', 'zzqqxx'); await pg.wait_for_timeout(450)
        ok(await pg.evaluate("!!document.querySelector('.smsg.snone')&&document.querySelectorAll('.schip').length>0"), 'no match: friendly card + picture buttons')
        await pg.screenshot(path=str(OUT / '07-search-no-match.png'))
        await pg.fill('#sq', '<img src=x onerror=alert(1)>'); await pg.wait_for_timeout(450)
        ok(not dialogs and not await pg.evaluate("[...document.images].some(i=>i.getAttribute('src')==='x')"), 'typed HTML is only text (nothing runs)')
        href = await pg.evaluate('location.href'); await pg.fill('#sq', 'https://www.google.com'); await pg.press('#sq', 'Enter'); await pg.wait_for_timeout(400)
        ok(await pg.evaluate('location.href') == href and await pg.evaluate("screen") == 'search', 'a typed web address opens nothing')
        # ---- picture buttons ----
        await pg.fill('#sq', ''); await pg.wait_for_timeout(300); await pg.evaluate('__said.length=0')
        await pg.click('.schip[data-c="0"]'); await pg.wait_for_timeout(400); s = await pg.evaluate('__searchState()')
        ok(len([x for x in s['results'] if x.startswith('card:animal.')]) == 10 and len(s['results']) == 10, f'Animals picture button -> the 10 animal cards ({len(s["results"])})')
        ok(RULES['chips'][0]['label']['en'] in await pg.evaluate('__said.slice()'), 'Little hears the picture button name')
        await pg.screenshot(path=str(OUT / '08-search-animals-button.png'))
        # ---- every line search can speak has a clip ----
        texts = await pg.evaluate("""()=>{const out=new Set();__searchIndex().forEach(e=>(e.say||[]).forEach(t=>out.add(t)));return [...out]}""")
        texts += [RULES['lines'][k]['en'] for k in RULES['lines']] + [c['label']['en'] for c in RULES['chips']]
        miss = await pg.evaluate("async ts=>{const bad=[];for(const t of ts){const u=voiceUrl(t);if(!u){bad.push('none '+t);continue}const r=await fetch(u);if(!r.ok)bad.push(t)}return bad}", texts)
        ok(not miss, f'all {len(texts)} lines search can speak have a recorded clip {miss[:5]}')
        n = await pg.evaluate('__searchIndex().length'); ok(n >= 150, f'index built from the library on the phone ({n} entries)')
        # ---- Big: silent until asked ----
        await pg.evaluate("localStorage.setItem('emmaCtryPrefs',JSON.stringify({lang:'en',age:'big',guide:true}))")
        await pg.evaluate("go('home')"); await pg.evaluate('__said.length=0'); await pg.click('#ewsearch'); await pg.wait_for_timeout(400)
        await pg.fill('#sq', 'lion'); await pg.wait_for_timeout(1700)
        ok(await pg.evaluate('__said.length') == 0, f'Big: nothing read by itself {await pg.evaluate("__said.slice()")}')
        await pg.click('.ssay1[data-i="0"]'); await pg.wait_for_timeout(200)
        ok('Lion!' in await pg.evaluate('__said.slice()'), 'Big: the speaker on a card reads it')
        rd = await pg.query_selector('#qread'); ok(rd is not None, 'Big: a Read to me switch')
        await pg.screenshot(path=str(OUT / '09-search-big-explorer.png'))
        if rd:
            await rd.click(); await pg.evaluate('__said.length=0'); await pg.fill('#sq', 'zebra'); await pg.wait_for_timeout(1700)
            ok('Zebra!' in await pg.evaluate('__said.slice()'), 'Big + Read to me: results are read'); await pg.click('#qread')
        await pg.evaluate("document.querySelector('.qagebtn[data-age=little]').click()"); await pg.wait_for_timeout(200)
        ok(await pg.evaluate("JSON.parse(localStorage.emmaCtryPrefs).age") == 'little' and await pg.evaluate("document.querySelector('#sq').value") == 'zebra', 'the Little/Big switch keeps the search')
        # ---- land scope ----
        await pg.evaluate("go('land',{id:'nature'})"); await pg.wait_for_timeout(300)
        bb = await (await pg.query_selector('#ewsearch')).bounding_box()
        ok(bb['height'] >= 56 and bb['y'] + bb['height'] <= 844, f'Nature Land: Search button {bb}')
        await pg.screenshot(path=str(OUT / '10-land-search-button.png'))
        await pg.click('#ewsearch'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate("__searchState().land") == 'nature' and await pg.evaluate("!!document.querySelector('.sscb.on[data-l=nature]')"), 'from a land: starts in that land, labelled')
        await pg.fill('#sq', 'noah'); await pg.wait_for_timeout(450); s = await pg.evaluate('__searchState()')
        ok(s['results'] and s['results'][0] == 'bible:noah' and await pg.evaluate("!!document.querySelector('.snote')"), 'nothing in Nature Land -> shows all lands and says so')
        await pg.screenshot(path=str(OUT / '11-land-scope-widened.png'))
        await pg.click('#backBtn'); await pg.wait_for_timeout(300)
        ok(await pg.evaluate('screen') == 'land' and await pg.evaluate('curLand') == 'nature', 'Back returns to Nature Land')
        await pg.evaluate("go('study')"); await pg.wait_for_timeout(300)
        ok(await pg.query_selector('#ewsearch') is not None, 'Study Land: Search button')
        # ---- Cameroon opens ----
        await pg.evaluate("go('home')"); await pg.click('#ewsearch'); await pg.fill('#sq', 'cameroon'); await pg.wait_for_timeout(450)
        await pg.click('.sopen[data-i="0"]'); await pg.wait_for_timeout(800)
        ok(await pg.evaluate('screen') == 'ctry', 'Cameroon result opens the country')
        # ---- French ----
        await pg.evaluate('EWi18n.set("fr")'); await pg.wait_for_timeout(1500)
        await pg.evaluate("go('home')"); await pg.wait_for_timeout(300); await pg.click('#ewsearch'); await pg.wait_for_timeout(300)
        ph = await pg.evaluate("document.querySelector('#sq').placeholder")
        ok(ph == RULES['labels']['placeholder']['fr'], f'French labels ({ph})')
        await pg.fill('#sq', 'cameroun'); await pg.wait_for_timeout(450); s = await pg.evaluate('__searchState()')
        ok(s['results'] and s['results'][0] == 'country:cameroon', f"French: 'cameroun' -> Cameroun {s['results'][:3]}")
        await pg.fill('#sq', 'lion'); await pg.wait_for_timeout(450); s = await pg.evaluate('__searchState()')
        ok(s['results'] and s['results'][0] == 'card:animal.lion', 'French: lion')
        await pg.screenshot(path=str(OUT / '12-search-french.png'))
        texts = await pg.evaluate("""()=>{const out=new Set();__searchIndex().forEach(e=>(e.say||[]).forEach(t=>out.add(t)));return [...out]}""")
        texts += [RULES['lines'][k]['fr'] for k in RULES['lines']] + [c['label']['fr'] for c in RULES['chips']]
        miss = await pg.evaluate("async ts=>{const bad=[];for(const t of ts){const u=voiceUrl(t);if(!u){bad.push('none '+t);continue}const r=await fetch(u);if(!r.ok)bad.push(t)}return bad}", texts)
        ok(not miss, f'French: all {len(texts)} lines have a recorded clip {miss[:5]}')
        await pg.evaluate('EWi18n.set("en")'); await pg.wait_for_timeout(1200)
        # ---- offline ----
        ready = await pg.evaluate("""async()=>{await navigator.serviceWorker.ready;const t0=Date.now();
          const A=JSON.parse((await fetch('sw.js').then(r=>r.text())).match(/ASSETS=(\\[.*?\\]);/)[1]);let miss=A.length;
          for(;;){if(navigator.serviceWorker.controller){miss=0;for(const f of A)if(!(await caches.match(f,{ignoreSearch:true})))miss++;
            if(!miss)return Date.now()-t0}
           if(Date.now()-t0>300000)return -miss;await new Promise(z=>setTimeout(z,1000))}}""")
        ok(ready >= 0, f'offline worker in charge, app saved for offline ({ready} ms)')
        await ctx.set_offline(True); await pg.reload(wait_until='load'); await pg.wait_for_function('LANDS!==null', timeout=20000); await pg.wait_for_timeout(600)
        await pg.evaluate(HOOK); await pg.click('#ewsearch'); await pg.fill('#sq', 'giraffe'); await pg.wait_for_timeout(500)
        s = await pg.evaluate('__searchState()')
        ok(s['results'] and s['results'][0] == 'card:animal.giraffe', 'offline: search works (giraffe)')
        await pg.screenshot(path=str(OUT / '13-search-offline.png'))
        await pg.click('.sopen[data-i="0"]'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate('screen') == 'wcards', 'offline: the result opens')
        await ctx.set_offline(False)
        ok(not errs, f'no console errors {errs[:5]} {badr[:5]}')
        await ctx.close(); await b.close()
    srv.shutdown()
    print(('FAILED %d: ' % len(fails) + '; '.join(fails)) if fails else 'ALL OK')
    sys.exit(1 if fails else 0)
asyncio.run(main())
