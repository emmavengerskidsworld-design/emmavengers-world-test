"""Kid-safe search (Stage 4, docs/search.md): the text rules shared by the validator and the tests.

search.js does the same in the app (normalize / blocked / help / the words each result is found by); the tests
compare both on the same inputs, so a word the validator says is safe is treated the same way on the phone."""
import codecs, re, unicodedata

_SPLIT_KEEP = ('L', 'N', 'M')


def normalize(s):
    """Lower case, Latin accents removed (an extra lookup key; other scripts keep their marks), apostrophes joined
    ("Noah's" -> "noahs"), everything that is not a letter, digit or mark becomes one space."""
    s = unicodedata.normalize('NFKD', str(s or ''))
    s = ''.join(ch for ch in s if not ('\u0300' <= ch <= '\u036f'))
    s = s.lower()
    s = re.sub(r"['\u2019\u02bc`]", '', s)
    s = ''.join(ch if unicodedata.category(ch)[0] in _SPLIT_KEEP else ' ' for ch in s)
    return ' '.join(s.split())


def tokens(s):
    return normalize(s).split()


def rot13(s):
    return codecs.decode(s, 'rot13')


LEET = str.maketrans({'0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't'})


def _squash(t):
    return re.sub(r'(.)\1+', r'\1', t)


def blocked_words(rules, langs):
    """{whole words}, [parts] for the given languages, decoded."""
    b = (rules or {}).get('blocked') or {}
    dec = rot13 if b.get('encoding') == 'rot13' else (lambda x: x)
    words = set()
    for lg, L in (b.get('words') or {}).items():
        if langs is None or lg in langs:
            words |= {_squash(normalize(dec(w))) for w in L}
    parts = [_squash(normalize(dec(p))) for p in b.get('parts') or []]
    return words, parts


def is_blocked(text, rules, langs=None):
    """A query (or a content word) that the search answers with "Let's search for something else!"."""
    words, parts = blocked_words(rules, langs)
    raw = str(text or '').replace('@', 'a').replace('$', 's').replace('!', 'i').replace('|', 'i')
    toks = normalize(raw).split()
    toks = [t.translate(LEET) if re.search(r'[^\W\d_]', t) else t for t in toks]
    sq = [_squash(t) for t in toks]
    if any(t in words for t in sq): return True
    # strong words inside a word, and spelled out one letter at a time ("f u c k")
    runs, cur = [], ''
    for t in sq:
        if len(t) == 1: cur += t
        else:
            if cur: runs.append(cur); cur = ''
    if cur: runs.append(cur)
    for t in sq + [_squash(r) for r in runs]:
        if any(p and p in t for p in parts): return True
    return False


def help_hit(text, rules, langs=None):
    """True when the query contains one of the help words / phrases (shows the help line; nothing is logged)."""
    q = normalize(text).split()
    for lg, L in (((rules or {}).get('help') or {}).get('words') or {}).items():
        if langs is not None and lg not in langs: continue
        for ph in L:
            p = normalize(ph).split()
            if p and any(q[i:i + len(p)] == p for i in range(len(q) - len(p) + 1)): return True
    return False
