#!/usr/bin/env python3
"""Edit the kid-safe search's blocked-word list (content/src/core/search.json, ew.searchrules.default).

The list is stored ROT13 so the content file does not show the words in plain text to someone browsing it.
  python3 tools/search_words.py --list [--lang en]          print the decoded words (for a reviewer)
  python3 tools/search_words.py --add en WORD [WORD ...]     add whole words (lower case, no accents)
  python3 tools/search_words.py --remove en WORD [...]       remove whole words
  python3 tools/search_words.py --check "some text"          would the search block this? (and the help route?)
Then: python3 tools/content_build.py (the validator refuses a list that would hide a real title, e.g. 'Nigeria')."""
import argparse, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from content.search import rot13, normalize, is_blocked, help_hit

P = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'content', 'src', 'core', 'search.json')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--list', action='store_true'); ap.add_argument('--lang')
    ap.add_argument('--add', nargs='+'); ap.add_argument('--remove', nargs='+'); ap.add_argument('--check')
    a = ap.parse_args()
    doc = json.load(open(P, encoding='utf-8'))
    rec = next(r for r in doc['records'] if r['type'] == 'search-rules')
    B = rec['payload']['blocked']
    if a.check is not None:
        print('blocked' if is_blocked(a.check, rec['payload']) else 'not blocked', '| help line' if help_hit(a.check, rec['payload']) else '')
        return
    if a.list:
        for lg, L in B['words'].items():
            if not a.lang or a.lang == lg: print(lg + ':', ' '.join(rot13(w) for w in L))
        print('parts:', ' '.join(rot13(w) for w in B.get('parts', [])))
        return
    for ws, add in ((a.add, True), (a.remove, False)):
        if not ws: continue
        lg, words = ws[0], [normalize(w).replace(' ', '') for w in ws[1:]]
        cur = B['words'].setdefault(lg, [])
        for w in words:
            e = rot13(w)
            if add and e not in cur: cur.append(e)
            if not add and e in cur: cur.remove(e)
        json.dump(doc, open(P, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(('added' if add else 'removed'), len(words), 'word(s) for', lg)


if __name__ == '__main__':
    main()
