"""Helpers so tests can open a land place whether the Stage 5 hub is on (preview/test) or the old place map is showing (live)."""
MODE_OF = {
    'house': 'play', 'mia': 'play', 'bible': 'stories', 'prayer': 'learn',
    'abc': 'learn', 'hunt': 'quiz',
    'numbers': 'learn', 'count': 'quiz', 'quiztime': 'quiz',
    'safari': 'learn', 'animalquiz': 'quiz',
    'countries': 'learn', 'flagquiz': 'quiz', 'cameroon': 'visit',
}

async def wait_land(pg, timeout=8000):
    await pg.wait_for_function("['lhub','land','study'].includes(screen)", timeout=timeout)
    return await pg.evaluate('screen')

async def on_hub(pg):
    return await pg.evaluate("!!document.querySelector('.lmodebtn')")

async def open_place(pg, place, timeout=8000):
    """Click a place from a land hub, a mode list, or the live place map."""
    mode = MODE_OF.get(place)
    if await pg.query_selector('.lmodebtn') and mode and mode != 'visit':
        await pg.click(f'.lmodebtn[data-mode="{mode}"]')
        await pg.wait_for_function("screen==='lmode'", timeout=timeout)
    elif await pg.query_selector('.lmodebtn') and mode == 'visit':
        pass
    elif await pg.evaluate('screen') == 'lmode' and not await pg.query_selector(f'[data-p="{place}"]'):
        await pg.evaluate("go('land',{id:curLand})")
        await wait_land(pg, timeout)
        return await open_place(pg, place, timeout)
    loc = pg.locator(f'[data-p="{place}"]')
    await loc.first.wait_for(state='visible', timeout=timeout)
    await loc.first.click()

async def place_visible(pg, place, timeout=4000):
    """True if the place can be reached from the current land hub or map without leaving the land."""
    if await pg.is_visible(f'[data-p="{place}"]'):
        return True
    mode = MODE_OF.get(place)
    if await pg.query_selector('.lmodebtn') and mode and mode != 'visit':
        await pg.click(f'.lmodebtn[data-mode="{mode}"]')
        await pg.wait_for_function("screen==='lmode'", timeout=timeout)
        ok = await pg.is_visible(f'[data-p="{place}"]')
        await pg.evaluate("go('land',{id:curLand})")
        await wait_land(pg, timeout)
        return ok
    return False
