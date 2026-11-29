"""Stage 5 headless test on a 390x844 phone (docs/stage5.md):  python3 tools/test_stage5.py [SHOT_DIR] [--url URL]
Walks every Stage 5 screen and checks it works: first launch (Little/Big choice is saved where the quizzes read it),
the Ari and Ezra intro SAMPLE (Skip, <= 10 s), the home bar and Country of the Day, the accessible land list, treasure
(stickers, badges, daily goal; no shop), the Parents' Corner (grown-up check, lock after wrong tries, every setting),
privacy and promise pages, a Daily Ari Mission confirmed by a grown-up (stars), Together Time, the screen limit and the
grown-up extension, bedtime (lands sleep, Bible stories stay open), comfort controls (captions, less movement, quiet
mode, effects apart from music), the new opening map SAMPLE, French texts, and that every request stays on the app's
own site (the privacy page's claim). Saves a screenshot of each screen to SHOT_DIR (default /tmp/ew-tests/stage5-shots).
Without --url it serves this folder on localhost (the preview library, drafts included)."""
import asyncio, sys, os, re, threading, functools, http.server, json
from urllib.parse import urlparse
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = [a for a in sys.argv[1:]]
URL = None
if '--url' in args: i = args.index('--url'); URL = args[i + 1]; del args[i:i + 2]
OUT = args[0] if args else '/tmp/ew-tests/stage5-shots'
os.makedirs(OUT, exist_ok=True)
ok = []
def check(c, msg):
    ok.append((bool(c), msg)); print(('PASS ' if c else 'FAIL ') + msg, flush=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def handle(self):
        try: super().handle()
        except Exception: pass

async def main():
    url = URL
    if not url:
        srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{srv.server_address[1]}/'
    host = urlparse(url).netloc
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, service_workers='block')
        pg = await ctx.new_page(); errs = []; hosts = set()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('request', lambda r: hosts.add(urlparse(r.url).netloc) if r.url.startswith('http') else None)
        shot = lambda n: pg.screenshot(path=os.path.join(OUT, n + '.png'))
        ev = pg.evaluate
        async def solve():   # the grown-up check on screen (math or PIN)
            t = await pg.text_content('.pgate .subh')
            if 'PIN' in t: await pg.fill('#pIn', '2580')
            else:
                a, c = map(int, re.findall(r'(\d+) × (\d+)', t)[0]); await pg.fill('#pIn', str(a * c))
            await pg.click('#pOk'); await pg.wait_for_timeout(300)
        await pg.goto(url, wait_until='networkidle')
        await ev("localStorage.clear();localStorage.setItem('emmaS5Force','1')"); await pg.reload(wait_until='networkidle')
        await pg.wait_for_selector('.s5first', timeout=20000); await pg.wait_for_timeout(600)
        # ---- first launch ----
        check(await ev('screen') == 's5first', 'first launch opens before the home map on a new device')
        await shot('1-first-launch-1-welcome')
        await pg.click('#s5fn'); await pg.wait_for_timeout(400)
        if await ev("document.querySelector('.s5first').dataset.step") == 'language':
            await shot('1-first-launch-2-language'); await pg.click('#s5fn'); await pg.wait_for_timeout(400)
        check(await ev("document.querySelector('.s5first').dataset.step") == 'explorer', 'first launch asks Little or Big Explorer')
        await pg.click('.s5age[data-age="big"]'); await pg.wait_for_timeout(500)
        check(await ev("JSON.parse(localStorage.emmaCtryPrefs||'{}').age") == 'big', 'Big Explorer is saved where the quizzes read it (emmaCtryPrefs.age)')
        await shot('1-first-launch-3-explorer'); await pg.click('#s5fn'); await pg.wait_for_timeout(400)
        await shot('1-first-launch-4-comfort'); await pg.click('#s5fn'); await pg.wait_for_timeout(400)
        await shot('1-first-launch-5-promise')
        await pg.click('#s5fn'); await pg.wait_for_timeout(1300)
        # ---- intro SAMPLE ----
        check(await ev('screen') == 's5intro', 'after first launch the Ari and Ezra intro SAMPLE plays (test site only)')
        check(await pg.is_visible('#s5skip') and 'SAMPLE' in (await pg.text_content('.s5sample')), 'intro has a Skip button and a SAMPLE label')
        await shot('9-intro-sample-1-ari'); await pg.wait_for_timeout(3000); await shot('9-intro-sample-2-ezra')
        await pg.wait_for_timeout(3600); await shot('9-intro-sample-3-ari-map')
        await pg.wait_for_timeout(2500)
        check(await ev('screen') in ('home', 's5mission'), f'intro ends by itself within 10 s and opens the home map ({await ev("screen")}; a mission may greet the first visit)')
        await ev("go('s5intro',{then:'home'})"); await pg.wait_for_timeout(500); await pg.click('#s5skip'); await pg.wait_for_timeout(500)
        check(await ev('screen') == 'home', 'Skip leaves the intro at once')
        # a mission may open on the first home visit of the day (settings.missions.showOnOpen): come back to the map
        await pg.wait_for_timeout(800)
        if await ev('screen') == 's5mission': await ev("go('home')"); await pg.wait_for_timeout(500)
        # ---- home bar, Country of the Day ----
        check(await pg.is_visible('#s5tre') and await pg.is_visible('#s5list'), 'home has the Treasure and List buttons')
        check(await pg.is_visible('.s5cotd'), 'home shows Country of the Day')
        await shot('2-home-bar-and-country-of-the-day')
        cname = await pg.text_content('.s5cotd b')
        await pg.click('#s5cgo'); await pg.wait_for_timeout(900)
        check(await ev('screen') in ('ctry', 'wcards'), f'Country of the Day "{cname}" opens its country ({await ev("screen")})')
        await shot('2-country-of-the-day-opened')
        await ev("go('home')"); await pg.wait_for_timeout(500); await pg.click('#s5cno'); await pg.wait_for_timeout(500)
        check(not await pg.is_visible('.s5cotd'), '"Not now" hides Country of the Day for today')
        # ---- land list (accessible) ----
        await pg.click('#s5list'); await pg.wait_for_timeout(500)
        n = await ev("document.querySelectorAll('ul.s5lands > li > button.s5land').length")
        check(n == 6, f'the land list shows all six lands as a labelled list ({n})')
        check(await ev("[...document.querySelectorAll('.s5land')].every(b=>b.getBoundingClientRect().height>=48)"), 'every land button is at least 48 px tall')
        st = await ev("(()=>{const b=document.querySelector('.s5land[data-l=\"study\"]');return [!!b.querySelector('.s5lemo'),!b.querySelector('img'),b.querySelector('small').textContent]})()")
        check(st[0] and st[1] and not st[2].startswith('0'), f'Study Land row: book sticker (not another land\'s picture) and its shelf count ({st})')
        await shot('3-land-list')
        await pg.click('.s5land[data-l="nature"]'); await pg.wait_for_timeout(500)
        check(await ev('screen') == 'land' and await ev('curLand') == 'nature', 'tapping a land in the list opens it')
        await ev("go('home')"); await pg.wait_for_timeout(400)
        check(await ev("document.querySelectorAll('.s5land').length") == 6, 'the list view stays chosen when coming back')
        await pg.click('#s5list'); await pg.wait_for_timeout(400)
        check(await ev("!!document.getElementById('wmap')"), 'Map button brings the map back')
        # ---- treasure: play a little to find a sticker and the daily goal ----
        for a in ["go('wcards',{l:'letter',p:'abc'})", "go('wquiz',{l:'letter',p:'hunt'})", "go('wcards',{l:'nature',p:'safari'})"]:
            await ev(a); await pg.wait_for_timeout(400)
        st = await ev('__s5.state()')
        check('letter' in (st.get('stickers') or {}), 'opening two Letter Land places finds the Letter Land sticker')
        check(len((st.get('act') or {}).values().__iter__().__next__()) >= 3 and st.get('goals'), 'three activities today meet the daily goal')
        check('first-steps' in (st.get('badges') or {}), 'the First steps badge is earned')
        await ev("go('s5treasure')"); await pg.wait_for_timeout(500)
        check(await ev("document.querySelectorAll('.s5st.got').length") >= 1 and await ev("document.querySelectorAll('.s5bd').length") >= 5, 'treasure shows stickers and badges')
        body = (await pg.text_content('main')).lower()
        check('buy' not in body.replace('nothing here can be bought', '') and 'shop' not in body, 'treasure has no shop and nothing to buy')
        await shot('4-treasure')
        # ---- Parents' Corner ----
        await ev("go('home')"); await pg.wait_for_timeout(400)
        if await ev('screen') != 'home': await ev("go('home')"); await pg.wait_for_timeout(400)
        await pg.click('#parentBtn'); await pg.wait_for_timeout(300)
        check(bool(re.search(r'\d+ × \d+', await pg.text_content('#ppanel .subh'))), 'Parents\' Corner starts with the grown-up check')
        await shot('5-parents-1-grown-up-check')
        for _ in range(5): await pg.fill('#pIn', '1'); await pg.click('#pOk'); await pg.wait_for_timeout(120)
        check('wait' in (await pg.text_content('#pErr')).lower(), 'five wrong answers lock the check for a while (settings.parentGate)')
        await shot('5-parents-2-locked')
        await ev("(()=>{const o=JSON.parse(localStorage.emmaS5);o.gateLock=0;localStorage.emmaS5=JSON.stringify(o)})()")
        await pg.click('#pX'); await pg.click('#parentBtn'); await pg.wait_for_timeout(300); await solve()
        check(await pg.is_visible('#s5pWho') and await pg.is_visible('#pYt'), 'inside: every family setting on one page (YouTube link kept behind the check)')
        check(await pg.is_visible('#s5pProf'), 'Parents\' Corner has children-on-this-device slots')
        check(await ev("EWProfiles.enabled() && EWProfiles.list().length===1 && EWProfiles.active()==='default'"), 'one default child slot to start')
        await ev("stars=3; setScore()")
        await ev("EWProfiles.add('Sam')")
        check(await ev("EWProfiles.list().length===2 && EWProfiles.active()!=='default' && EWProfiles.label()==='Sam' && (parseInt(localStorage.emmaStars||'0',10)||0)===0"), 'a parent can add another child with a local name and a fresh score')
        await ev("stars=7; setScore()")
        sid=await ev("EWProfiles.active()")
        await ev("EWProfiles.setActive('default')")
        check(await ev("EWProfiles.active()==='default' && (parseInt(localStorage.emmaStars||'0',10)||0)===3"), "switching back to the first child restores that child's stars")
        await ev("id=>EWProfiles.setActive(id)", sid)
        check(await ev("(parseInt(localStorage.emmaStars||'0',10)||0)===7 && EWProfiles.label()==='Sam'"), "switching to the second child restores that child's stars")
        await ev("EWProfiles.remove(EWProfiles.active())")
        check(await ev("EWProfiles.active()==='default' && EWProfiles.list().length===1 && (parseInt(localStorage.emmaStars||'0',10)||0)===3"), 'removing the second child returns to the default slot and its stars')
        await ev("stars=0; setScore()")
        await shot('5-parents-3-top')
        for sid, nm in [('s5pComfort', '5-parents-4-sound-and-comfort'), ('s5pScreen', '5-parents-5-screen-time-and-bedtime'), ('s5pMis', '5-parents-6-missions-and-together'), ('s5pProg', '5-parents-7-progress-and-pin'), ('s5pArt', '5-parents-8-about-and-art-samples')]:
            await ev(f"document.getElementById('{sid}').scrollIntoView({{block:'start'}})"); await pg.wait_for_timeout(250); await shot(nm)
        await pg.fill('#pNew', '2580'); await pg.click('#pSave')
        check(await ev('localStorage.emmaParentPin') == '2580', 'a parent PIN can be set')
        await pg.click('#s5priv'); await pg.wait_for_timeout(500)
        # ---- privacy and promise ----
        check(await ev('screen') == 's5privacy' and 'DRAFT' in await pg.text_content('.s5doc'), 'privacy page opens and says it is a draft')
        await shot('6-privacy-page'); await ev("document.querySelector('.s5doc section:nth-of-type(5)').scrollIntoView()"); await pg.wait_for_timeout(200); await shot('6-privacy-page-2')
        await ev("go('s5promise')"); await pg.wait_for_timeout(400)
        check(await ev("document.querySelectorAll('.s5prom li').length") >= 6, 'promise page lists the healthy-by-design promises')
        await shot('6-promise-page')
        # ---- Daily Ari Mission ----
        s0 = await ev('stars')
        await ev("go('s5mission',{why:'open'})"); await pg.wait_for_timeout(500)
        check(await pg.is_visible('#s5now'), 'a Daily Ari Mission shows with "I\'ll do it!"')
        await shot('7-mission-1-offered')
        await pg.click('#s5now'); await pg.wait_for_timeout(400); await shot('7-mission-2-accepted')
        await pg.click('#s5did'); await pg.wait_for_timeout(300); await solve(); await pg.wait_for_timeout(600)
        check(await ev('stars') > s0 and (await ev('__s5.state()'))['missions']['state'] == 'done', 'a grown-up confirms the mission and the child gets stars')
        await shot('7-mission-3-done')
        # ---- Together Time ----
        await ev("go('s5together')"); await pg.wait_for_timeout(500)
        check(await ev("document.querySelectorAll('.s5tog').length") >= 1, 'Together Time lists family activities')
        await shot('7-together-time')
        # ---- screen limit ----
        await ev("EWLib.setParentSetting('screenTime.enabled',true);EWLib.setParentSetting('screenTime.dailyMinutes',15)")
        await ev("(()=>{const o=JSON.parse(localStorage.emmaS5);const d=new Date(),k=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');o.used={[k]:15*60};localStorage.emmaS5=JSON.stringify(o)})()")
        await ev("go('land',{id:'number'})"); await pg.wait_for_timeout(500)
        check(await ev('screen') == 's5timeup', 'when today\'s minutes are used up, a gentle goodbye replaces play')
        await shot('8-screen-limit-reached')
        await pg.click('#s5more'); await solve(); await pg.wait_for_timeout(500)
        check(await ev('screen') == 'home', 'a grown-up can add 10 minutes')
        await ev("EWLib.setParentSetting('screenTime.enabled',false)")
        # ---- bedtime ----
        await ev("(()=>{const n=new Date(),f=x=>String(x).padStart(2,'0'),a=new Date(n-60000),b=new Date(+n+3600000);EWLib.setParentSetting('bedtime.start',f(a.getHours())+':'+f(a.getMinutes()));EWLib.setParentSetting('bedtime.end',f(b.getHours())+':'+f(b.getMinutes()));EWLib.setParentSetting('bedtime.enabled',true)})()")
        await ev("go('home')"); await pg.wait_for_timeout(500)
        check(await ev('screen') == 's5bedtime', 'at bedtime the home map becomes the calm bedtime screen')
        await shot('8-bedtime')
        await pg.click('#s5bpr'); await pg.wait_for_timeout(300); await shot('8-bedtime-prayer')
        await ev("go('land',{id:'nature'})"); await pg.wait_for_timeout(300)
        check(await ev('screen') == 's5bedtime', 'lands sleep at bedtime')
        await ev("go('bible')"); await pg.wait_for_timeout(500)
        check(await ev('screen') == 'bible', 'Bible stories stay open at bedtime')
        await ev("EWLib.setParentSetting('bedtime.enabled',false)"); await ev("go('home')"); await pg.wait_for_timeout(400)
        # ---- comfort controls ----
        await ev("(()=>{const o=JSON.parse(localStorage.emmaS5);o.comfort=Object.assign(o.comfort||{},{captions:true,reduceMotion:true});o.view='map';localStorage.emmaS5=JSON.stringify(o)})()")
        await ev("go('land',{id:'nature'})"); await pg.wait_for_timeout(200)
        await ev("document.body.classList.add('s5caps');say('Welcome to Nature Land! Let\\'s meet the animals!')"); await pg.wait_for_timeout(500)
        check(await pg.is_visible('#s5cap.on'), 'captions show the words Ari says')
        await shot('10-captions-on')
        await ev("go('home')"); await pg.wait_for_timeout(300)
        check(await ev("document.body.classList.contains('s5still')"), 'less movement switches animations off')
        mus = await ev('muted'); await ev("(()=>{const o=JSON.parse(localStorage.emmaS5);o.comfort.effects=false;localStorage.emmaS5=JSON.stringify(o)})()")
        check(await ev('fxMuted()') and await ev('muted') == mus, 'sound effects switch off on their own; music is a separate switch')
        await ev("(()=>{const o=JSON.parse(localStorage.emmaS5);o.comfort.effects=true;o.comfort.quiet=true;o.comfort.captions=false;o.comfort.reduceMotion=false;localStorage.emmaS5=JSON.stringify(o)})()")
        check(await ev('fxMuted()'), 'quiet mode silences effects (and music)')
        await ev("(()=>{const o=JSON.parse(localStorage.emmaS5);o.comfort.quiet=false;o.mapSample=true;localStorage.emmaS5=JSON.stringify(o)})()")
        await ev("document.body.classList.remove('s5still','s5caps')")
        # ---- opening map SAMPLE ----
        await ev("go('home')"); await pg.wait_for_timeout(1200)
        check(await ev("document.querySelectorAll('.s5pin').length") == 6 and await pg.is_visible('.s5sign'), 'map SAMPLE: six lands on a real world map with the wooden sign')
        check(await ev("document.querySelectorAll('.s5paths path').length") == 5 and await pg.is_visible('.s5whale') and await pg.is_visible('.s5boat'), 'map SAMPLE: glowing paths from Study Land, whale and boat')
        sp = await ev("(()=>{const b=document.querySelector('.s5bar #ewsearch');if(!b)return null;const r=b.getBoundingClientRect();return r.height})()")
        check(sp is not None and sp >= 56, f'map SAMPLE: the big Search button sits in the home bar ({sp})')
        ov = await ev("(()=>{const r=[...document.querySelectorAll('.s5pin .s5pi')].map(e=>e.getBoundingClientRect());let n=0;for(let i=0;i<r.length;i++)for(let j=i+1;j<r.length;j++){const a=r[i],b=r[j];if(a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom)n++}return n})()")
        check(ov == 0, f'map SAMPLE: no two land pictures overlap ({ov})')
        await shot('9-map-sample-1-start')
        await ev("document.getElementById('s5mapwrap').scrollLeft=0"); await pg.wait_for_timeout(400); await shot('9-map-sample-2-west')
        await ev("const w=document.getElementById('s5mapwrap');w.scrollLeft=w.scrollWidth"); await pg.wait_for_timeout(400); await shot('9-map-sample-3-east')
        await pg.click('.s5pin[data-l="faith"]', force=True); await pg.wait_for_timeout(400)
        check(await ev('screen') == 'land' and await ev('curLand') == 'faith', 'tapping a land on the SAMPLE map opens it')
        await ev("(()=>{const o=JSON.parse(localStorage.emmaS5);o.mapSample=false;localStorage.emmaS5=JSON.stringify(o)})()")
        # ---- Learn / Play / Quiz / Stories hub (data-driven, test only) ----
        await ev("go('land',{id:'letter'})"); await pg.wait_for_timeout(400)
        check(await ev("screen") == 'land' and await ev("[...document.querySelectorAll('.lmodebtn')].map(b=>b.dataset.mode).join(',')") == 'learn,play,quiz,stories', 'Letter Land opens on the Learn / Play / Quiz / Stories hub')
        await pg.click('.lmodebtn[data-mode="play"]'); await pg.wait_for_timeout(400)
        check(await ev("screen") == 'lmode' and 'ready as we add more' in (await pg.text_content('main')), 'an empty mode says this will be ready as we add more')
        await ev("go('land',{id:'letter'})"); await pg.wait_for_timeout(300)
        await pg.click('.lmodebtn[data-mode="learn"]'); await pg.wait_for_timeout(300)
        await pg.click('[data-p="abc"]'); await pg.wait_for_timeout(500)
        check(await ev("screen") == 'wcards', 'Learn still opens ABC Sounds')
        await ev("go('land',{id:'world'})"); await pg.wait_for_timeout(400)
        check(await pg.is_visible('[data-p="cameroon"]'), 'World Land still offers Cameroon on the hub')
        await ev("go('study')"); await pg.wait_for_timeout(300)
        check(await ev("screen") == 'study', 'Study Land stays the library')
        await ev("go('morning')"); await pg.wait_for_timeout(700)
        await ev("""(()=>{if(!document.querySelector('.s5toast')){const d=document.createElement('div');d.className='s5toast';d.textContent='Today\\u2019s goal';document.body.appendChild(d)}})()""")
        await pg.wait_for_timeout(200)
        ov = await ev("""(()=>{const t=document.querySelector('.s5toast');if(!t)return 'no-toast';const tr=t.getBoundingClientRect();const hits=[...document.querySelectorAll('.mopt,.mstage img,button.mopt,.prompt,button.say')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&tr.left<r.right&&r.left<tr.right&&tr.top<r.bottom&&r.top<tr.bottom});return hits.map(e=>(e.className||e.tagName)+'')})()""")
        check(ov == [] or ov == 'no-toast', f"Today's goal toast does not cover Mia's morning pictures ({ov})")
        await ev("document.querySelectorAll('.s5toast').forEach(e=>e.remove())")
        await ev("go('ssec',{s:'cameroon'})")
        await pg.wait_for_timeout(500)
        await ev("(()=>{if(!document.querySelector('.s5toast')){const d=document.createElement('div');d.className='s5toast';d.textContent='Today\u2019s goal';document.body.appendChild(d)}})()")
        await pg.wait_for_timeout(200)
        ov2 = await ev("(()=>{const t=document.querySelector('.s5toast');if(!t)return 'no-toast';const tr=t.getBoundingClientRect();const hits=[...document.querySelectorAll('.prompt,button.say,.stile')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&tr.left<r.right&&r.left<tr.right&&tr.top<r.bottom&&r.top<tr.bottom});return hits.map(e=>(e.className||e.tagName)+'')})()")
        check(ov2 == [] or ov2 == 'no-toast', f"Today's goal toast does not cover the Study shelf prompt ({ov2})")
        await ev("document.querySelectorAll('.s5toast').forEach(e=>e.remove())")
        # ---- French ----
        if 'fr' in await ev("EWi18n.offered().map(l=>l.tag)"):
            await ev("EWi18n.set ? EWi18n.set('fr') : EWLib.setLanguage('fr')"); await pg.wait_for_timeout(1500)
            await ev("go('s5treasure')"); await pg.wait_for_timeout(500)
            check('Mon trésor' in await pg.text_content('#title'), 'French: the treasure page speaks French (machine draft)')
            await shot('10-french-treasure')
            await ev("EWi18n.set ? EWi18n.set('en') : EWLib.setLanguage('en')"); await pg.wait_for_timeout(1000)
        # ---- privacy claim: every request stayed on the app's own site ----
        check(hosts <= {host}, f'every request went to the app\'s own site only ({sorted(hosts)})')
        check(not errs, f'no page errors {errs[:3]}')
        await b.close()
    bad = [m for c, m in ok if not c]
    print(f'\n{len(ok) - len(bad)}/{len(ok)} checks passed'); print('STAGE 5 TESTS PASSED' if not bad else 'STAGE 5 TESTS FAILED')
    return 1 if bad else 0
sys.exit(asyncio.run(main()))
