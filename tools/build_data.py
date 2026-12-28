"""Build the chunked data files for the Bible Tree site.

Source: Theographic Bible Metadata (CC BY-SA 4.0) — people, verses, places,
events and Easton's Bible Dictionary (public domain) extracts.

Usage: python3 tools/build_data.py   (raw JSON cached in $BT_RAW or /tmp/bt)
Outputs: public/data/index.json and public/data/d/NNN.json detail chunks.
"""
import json, math, os, re, random, statistics, sys, urllib.request
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(__file__))
from curation import LIGHT, DARK, MIXED, DIVINE, JESUS_LINKS, ROLES, YEAR_OVERRIDES, TRIBE_EXTRA, PAUL_KIN, MAP_ERAS, TITLES, ALIASES

RAW = os.environ.get('BT_RAW', '/tmp/bt')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'data')
SRC = 'https://raw.githubusercontent.com/robertrouse/theographic-bible-metadata/master/json/'
CHUNK = 100


def load(name):
    path = os.path.join(RAW, name + '.json')
    if not os.path.exists(path):
        os.makedirs(RAW, exist_ok=True)
        print('downloading', name)
        urllib.request.urlretrieve(SRC + name + '.json', path)
    return json.load(open(path))


people = {r['id']: r['fields'] for r in load('people')}
verses = {r['id']: r['fields'] for r in load('verses')}
places = {r['id']: r['fields'] for r in load('places')}
events = {r['id']: r['fields'] for r in load('events')}
groups = [r['fields'] for r in load('peopleGroups')]
books = sorted((r['fields'] for r in load('books')), key=lambda b: b['bookOrder'])
BOOK_ORDER = {b['osisName']: b['bookOrder'] for b in books}
BOOK_NAME = {b['osisName']: b['bookName'] for b in books}
BY_SLUG = {f['personLookup']: rid for rid, f in people.items()}

for table in (LIGHT, DARK, MIXED, DIVINE, JESUS_LINKS, ROLES):
    for slug in table:
        if slug not in BY_SLUG:
            print('WARNING curated slug not found:', slug)

GENEALOGY_CH = {('1Chr', c) for c in range(1, 10)} | {('Luke', 3), ('Matt', 1), ('Gen', 5), ('Gen', 10), ('Gen', 11), ('Gen', 36), ('Gen', 46), ('Num', 26), ('Ezra', 2), ('Neh', 7)}


def osis_key(ref):
    b, c, v = ref.split('.')
    return (BOOK_ORDER.get(b, 99), int(c), int(v))


# ---------------------------------------------------------------- relations
rid_list = list(people)
parents = defaultdict(set)
children = defaultdict(set)
partners = defaultdict(set)
siblings = defaultdict(set)
for rid, f in people.items():
    for k in ('father', 'mother'):
        for p in f.get(k, []):
            if p in people and p != rid:
                parents[rid].add(p); children[p].add(rid)
    for c in f.get('children', []):
        if c in people and c != rid:
            parents[c].add(rid); children[rid].add(c)
    for s in f.get('partners', []):
        if s in people and s != rid:
            partners[rid].add(s); partners[s].add(rid)
    for k in ('siblings', 'halfSiblingsSameFather', 'halfSiblingsSameMother'):
        for s in f.get(k, []):
            if s in people and s != rid:
                siblings[rid].add(s); siblings[s].add(rid)

GOD = BY_SLUG['god_1324']
JESUS = BY_SLUG['jesus_905']
SPIRITS = {BY_SLUG[s] for s in ('god_1324', 'holy_spirit_7400', 'satan_2476', 'gabriel_1261', 'michael_2068', 'lucifer_1832') if s in BY_SLUG}

# ---------------------------------------------------------------- gold line
gold = {JESUS}
stack = [JESUS]
while stack:
    c = stack.pop()
    for p in parents[c]:
        if p not in gold:
            gold.add(p); stack.append(p)
for g in groups:
    if g.get('groupName') == 'Genealogy of Jesus':
        gold |= {m for m in g.get('members', []) if m in people}
# generations above Jesus (paternal/maternal shortest path)
gen = {JESUS: 0}
frontier = [JESUS]
while frontier:
    nxt = []
    for c in frontier:
        for p in parents[c]:
            if p not in gen:
                gen[p] = gen[c] + 1; nxt.append(p)
    frontier = nxt

# ---------------------------------------------------------------- years
def verse_years(f, skip_genealogy):
    ys = []
    for vid in f.get('verses', []):
        v = verses.get(vid)
        if not v or 'yearNum' not in v:
            continue
        b, c, _ = v['osisRef'].split('.')
        if skip_genealogy and (b, int(c)) in GENEALOGY_CH:
            continue
        ys.append(v['yearNum'])
    return ys


def first_appearance(ys):
    """Earliest narrative year, ignoring outliers (prophetic or retrospective mentions)."""
    med = statistics.median(ys)
    core = [y for y in ys if abs(y - med) <= 300] or ys
    return min(core)


anchor, wanchor = {}, {}
for rid, f in people.items():
    if f.get('birthYear'):
        anchor[rid], wanchor[rid] = int(f['birthYear']), 20.0
        continue
    ys = verse_years(f, True)
    if ys:
        anchor[rid], wanchor[rid] = first_appearance(ys), min(8.0, 1 + 0.5 * len(ys))
    else:
        ys = verse_years(f, False) or [f.get('minYear') or 0]
        anchor[rid], wanchor[rid] = statistics.median(ys), 0.05
    if not f.get('verses'):
        wanchor[rid] = 0.01
for slug, y in YEAR_OVERRIDES.items():
    anchor[BY_SLUG[slug]], wanchor[BY_SLUG[slug]] = y, 50.0

# Parents precede children: soft 30-year preference, hard-ish 18..90 year window.
year = dict(anchor)
edges_pc = [(p, c) for c in parents for p in parents[c] if p not in SPIRITS and c not in SPIRITS]
for _ in range(50000):
    acc = {r: [wanchor[r] * anchor[r], wanchor[r]] for r in people}
    for p, c in edges_pc:
        gap = year[c] - year[p]
        w = 4.0 if gap < 18 or gap > 90 else 0.2
        acc[c][0] += w * (year[p] + 30); acc[c][1] += w
        acc[p][0] += w * (year[c] - 30); acc[p][1] += w
    delta = 0.0
    for r in people:
        a, w = acc[r]
        nv = a / w if w else year[r]
        nv = year[r] + 0.45 * (nv - year[r])
        delta = max(delta, abs(nv - year[r]))
        year[r] = nv
    if delta < 0.05:
        break
for r, f in people.items():
    if r in SPIRITS and f.get('birthYear') is None:
        year[r] = anchor[r]
year[GOD] = -4004
year[BY_SLUG['holy_spirit_7400']] = -4003.5
year[JESUS] = -3
for r in people:
    year[r] = int(round(year[r]))

ERAS = [
    # id, name, start, end, default scene, accent
    ('eden', 'Creation & the First Family', -4005, -2349, 'eden', '#7fb58a'),
    ('nations', 'The Flood & the Nations', -2348, -2001, 'flood', '#6aa6c9'),
    ('patriarchs', 'The Patriarchs', -2000, -1707, 'tents', '#d4a25f'),
    ('egypt', 'Egypt & the Exodus', -1706, -1451, 'egypt', '#d9894e'),
    ('judges', 'Conquest & the Judges', -1450, -1096, 'canaan', '#a5a35c'),
    ('kingdom', 'The United Kingdom', -1095, -976, 'jerusalem', '#c9a43c'),
    ('divided', 'The Divided Kingdom', -975, -587, 'canaan', '#b07a6a'),
    ('exile', 'Exile in Babylon', -586, -537, 'babylon', '#8e7fb8'),
    ('return', 'Return & Restoration', -536, -400, 'jerusalem', '#7c9fb0'),
    ('silent', 'Between the Testaments', -399, -6, 'jerusalem', '#a0a0a0'),
    ('jesus', 'The Life of Jesus', -5, 33, 'galilee', '#d9b44a'),
    ('church', 'The Early Church', 34, 100, 'roman', '#6f9fd0'),
]


def era_of(y):
    for i, e in enumerate(ERAS):
        if y <= e[3]:
            return i
    return len(ERAS) - 1


# ---------------------------------------------------------------- impact
def impact(rid, f):
    vc = f.get('verseCount', 0)
    s = math.log2(1 + vc)  # 0 .. ~13
    slug = f['personLookup']
    if slug in ROLES: s += 2.5
    if slug in LIGHT or slug in DARK or slug in MIXED: s += 1.5
    if slug in JESUS_LINKS: s += 1.5
    if rid in gold: s += 1
    if f.get('chaptersWritten'): s += 1.5
    if slug in DIVINE: s = 99
    return s


scores = {r: impact(r, f) for r, f in people.items()}


def tier(s):
    if s >= 99: return 5
    if s >= 9: return 4
    if s >= 6: return 3
    if s >= 3.5: return 2
    return 1


# ---------------------------------------------------------------- text
KJV_WORDS = set()
for v in verses.values():
    KJV_WORDS.update(w.lower() for w in re.findall(r"[A-Za-z]+", v['verseText']))
ALLOW = set('''jewish jews christian christians christianity israelite israelites israelitish egyptian egyptians babylonian babylonians
assyrian assyrians persian persians philistine philistines edomite edomites moabite moabites canaanite canaanites ammonite ammonites
levitical messianic old new testament scripture scriptures book books gospel gospels psalm psalms church exodus exile captivity
passover pentecost sabbath temple tabernacle ark sea lake mount river valley king queen prince high priest judge judges apostle apostles
epistle epistles revelation acts chronicles kings samuel lord god he she his her it they the a an in on of after when this these that
there then thus being his its at by as from to with for during upon some one two three four five six seven eight nine ten first second
third last other another many all both each either here we our who whom whose which what where while although though however also
hence messiah saviour savior spirit holy son daughter heb gr comp see heathen deuteronomy genesis leviticus numbers joshua ruth ezra
nehemiah esther job proverbs ecclesiastes song solomon isaiah jeremiah lamentations ezekiel daniel hosea joel amos obadiah jonah micah
nahum habakkuk zephaniah haggai zechariah malachi matthew mark luke john romans corinthians galatians ephesians philippians colossians
thessalonians timothy titus philemon hebrews james peter jude his_'''.split())
BANNED = re.compile(r"josephus|tradition|legend|talmud|rabbi|monument|inscription|histor|mohammed|moslem|arab|modern|septuagint|vulgate|"
                    r"cuneiform|tablet|herodotus|eusebius|jerome|origen|apocrypha|maccab|according to some|some think|some suppose|"
                    r"it is said|q\.v\.|r\.v\.|a\.v\.|lxx|probably|perhaps|conjecture|doubtless|seems|apparently|supposed|"
                    r"universit|reputation|education|believed to|said to|is thought|identified with|version|records|papyrus|"
                    r"dynasty|scholar|critic|commentat|writers|authorities|hieroglyph|excavat|explor|travell|traveller|"
                    r"hyksos|greek name|latin|derived from|name means|signifies|in the text", re.I)
LINK = re.compile(r"\[([^\]]+)\]\(/[a-z0-9]+#([A-Za-z0-9]+\.\d+\.\d+)\)")


def clean_sentence_ok(s):
    plain = LINK.sub('', s)
    if BANNED.search(plain):
        return False
    for w in re.findall(r"\b[A-Z][a-z]+\b", plain):
        lw = w.lower()
        if lw in KJV_WORDS or lw in ALLOW or lw.rstrip('s') in KJV_WORDS:
            continue
        return False
    return True


def person_chapters(f):
    out = set()
    for vid in f.get('verses', []):
        v = verses.get(vid)
        if v:
            b, c, _ = v['osisRef'].split('.')
            out.add((b, int(c)))
    return out


def bio_for(f, limit):
    texts = f.get('dictText') or []
    if not texts:
        return ''
    chs = person_chapters(f)
    paras = [p.strip() for t in texts for p in t.split('\n\n') if p.strip()]
    chosen = []
    for p in paras:
        cites = {(m.group(2).split('.')[0], int(m.group(2).split('.')[1])) for m in LINK.finditer(p)}
        if cites & chs:
            chosen.append(p)
    if not chosen and not f.get('ambiguous'):
        chosen = paras[:2]
    out = ''
    for p in chosen:
        p = re.sub(r"\((?:B\.C\.|A\.D\.)[^)]*\)", '', p)
        p = re.sub(r"\s*\((?:Heb\.|Gr\.)[^)]*\)", '', p)
        for s in re.split(r'(?<=[.!?”])\s+(?=[A-Z“])', p):
            s = s.strip()
            if not s or not clean_sentence_ok(s) or re.search(r'B\.C\.|A\.D\.', s):
                continue
            s = LINK.sub(lambda m: '[' + m.group(1) + '](' + m.group(2) + ')', s)
            s = re.sub(r'\s+([.,;:])', r'\1', s)
            if len(out) + len(s) > limit:
                return out.strip()
            out += s + ' '
        if out:
            out += '\n'
    return out.strip()


ROLE_PATTERNS = [
    (r"throne of (?:the kingdom of )?(Judah|Israel)", lambda m: 'King of ' + m.group(1)),
    (r"\bking of (Judah|Israel|Babylon|Assyria|Persia|Egypt|Tyre|Moab|Syria|Edom|Gerar|Hazor|Bashan|Salem|the Amorites|Ammon|Midian|Gath|Sodom|Elam|Jericho|Ai|Jerusalem)", lambda m: 'King of ' + m.group(1)),
    (r"false prophet", lambda m: 'False prophet'),
    (r"\bhigh priest", lambda m: 'High Priest'),
    (r"\bqueen\b", lambda m: 'Queen'),
    (r"\bprophetess\b", lambda m: 'Prophet'),
    (r"\bprophet\b", lambda m: 'Prophet'),
    (r"\bapostle", lambda m: 'Apostle'),
    (r"\bjudge", lambda m: 'Judge of Israel'),
    (r"mighty men|heroes", lambda m: 'One of David\'s mighty warriors'),
    (r"\bgovernor\b", lambda m: 'Governor'),
    (r"\b(captain|commander|general)\b", lambda m: 'Military commander'),
    (r"\bscribe\b", lambda m: 'Scribe'),
    (r"\b(porter|porters|gatekeeper|doorkeeper)", lambda m: 'Temple gatekeeper'),
    (r"\b(singer|singers|musician|musicians)\b", lambda m: 'Temple musician'),
    (r"\bpriests?\b", lambda m: 'Priest'),
    (r"\bLevites?\b", lambda m: 'Levite'),
    (r"\b(disciple|Christian)\b", lambda m: 'Disciple'),
    (r"\b(chief|head|prince) of", lambda m: 'Clan leader'),
]


def role_for(rid, f, bio):
    slug = f['personLookup']
    if slug in ROLES:
        return ROLES[slug]
    m = re.search(r"\(([^)]+)\)", f['displayTitle'])
    if m and not m.group(1).lower().startswith(('son', 'daughter', 'father', 'mother', 'wife', 'husband', 'brother', 'sister')):
        t = m.group(1)
        return t[0].upper() + t[1:]
    first = re.split(r'(?<=[.;])\s', LINK.sub(r'\1', bio))[0] if bio else ''
    for pat, fn in ROLE_PATTERNS:
        mm = re.search(pat, first, re.I)
        if mm:
            return fn(mm)
    fs = sorted((people[p] for p in parents[rid] if p not in SPIRITS), key=lambda p: p['gender'] != 'Male')
    if fs:
        rel = 'Daughter' if f['gender'] == 'Female' else 'Son'
        return f"{rel} of {fs[0]['displayTitle'].split(' (')[0]}"
    for g in groups:
        if rid in g.get('members', []) and g['groupName'].startswith('Tribe'):
            return g['groupName']
    refs = sorted((verses[v]['osisRef'] for v in f.get('verses', []) if v in verses), key=osis_key)
    return f"Named in {BOOK_NAME[refs[0].split('.')[0]]}" if refs else 'Named in scripture'


def role_cat(role, slug):
    r = role.lower()
    if slug in DIVINE: return 'divine'
    if 'angel' in r: return 'angel'
    if 'false god' in r or 'goddess' in r: return 'idol'
    if 'adversary' in r or slug == 'lucifer_1832': return 'adversary'
    if re.search(r'king|queen|prince|pharaoh|tetrarch|ruler', r): return 'crown'
    if 'prophet' in r or 'seer' in r: return 'scroll'
    if re.search(r'priest|levite|gatekeeper|musician|temple', r): return 'lamp'
    if re.search(r'apostle|disciple|evangelist|missionary|pastor|deacon|teacher|friend of jesus', r): return 'fish'
    if re.search(r'judge|warrior|commander|captain|champion|soldier|centurion|hunter', r): return 'sword'
    if re.search(r'governor|official|scribe|steward|tax|lawgiver|physician', r): return 'seal'
    if re.search(r'patriarch|matriarch|shepherd|father of|nephew|first man|mother of all|ark|walked', r): return 'staff'
    return 'branch'


REGION_SCENE = [
    # (lat_min, lat_max, lon_min, lon_max, scene)
    (29.0, 31.6, 29.0, 32.6, 'egypt'),
    (22.0, 31.6, 24.0, 33.6, 'egypt'),
    (27.0, 31.0, 32.6, 35.2, 'sinai'),
    (29.0, 37.5, 40.0, 48.0, 'babylon'),
    (27.0, 38.0, 48.0, 60.0, 'persia'),
    (32.55, 33.35, 35.2, 35.75, 'galilee'),
    (31.6, 31.95, 35.05, 35.35, 'jerusalem'),
    (34.5, 46.0, 10.0, 36.0, 'roman'),
    (36.5, 42.0, 19.0, 30.0, 'roman'),
    (29.5, 34.0, 34.2, 37.0, 'canaan'),
]


def scene_for(lat, lon):
    for a, b, c, d, s in REGION_SCENE:
        if a <= lat <= b and c <= lon <= d:
            return s
    return None


def place_info(pid):
    p = places.get(pid)
    if not p:
        return None
    try:
        lat, lon = float(p.get('latitude') or p.get('openBibleLat')), float(p.get('longitude') or p.get('openBibleLong'))
    except (TypeError, ValueError):
        lat = lon = None
    return p.get('displayTitle') or p.get('kjvName'), lat, lon


def compress_refs(refs):
    refs = sorted(set(refs), key=osis_key)
    out, i = [], 0
    while i < len(refs):
        b, c, v = refs[i].split('.')
        j = i
        while j + 1 < len(refs):
            b2, c2, v2 = refs[j + 1].split('.')
            if b2 == b and c2 == c and int(v2) == int(refs[j].split('.')[2]) + 1:
                j += 1
            else:
                break
        out.append(refs[i] if j == i else f"{refs[i]}-{refs[j].split('.')[2]}")
        i = j + 1
    return out


# ---------------------------------------------------------------- order + layout
order = sorted(people, key=lambda r: (year[r], -scores[r], people[r]['personLookup']))
idx = {r: i for i, r in enumerate(order)}

era_counts = Counter(era_of(year[r]) for r in order)
era_len = [max(60.0, 9.0 * math.sqrt(era_counts.get(i, 0)) * 3.2) for i in range(len(ERAS))]
era_z0 = []
z = 0.0
for L in era_len:
    era_z0.append(z); z += L + 40
TOTAL_Z = z


def z_of(y):
    e = era_of(y)
    s, en = ERAS[e][2], ERAS[e][3]
    t = min(1, max(0, (y - s) / max(1, en - s)))
    return -(era_z0[e] + t * era_len[e])


TRIBES = ['Reuben', 'Simeon', 'Levi', 'Judah', 'Issachar', 'Zebulun', 'Joseph', 'Benjamin', 'Dan', 'Naphtali', 'Gad', 'Asher']
tribe_angle = {}
person_tribe = {}
for g in groups:
    n = g.get('groupName', '')
    if n.startswith('Tribe of '):
        for m in g.get('members', []):
            person_tribe.setdefault(m, set()).add(n[9:])
    for i, t in enumerate(TRIBES):
        if n == 'Tribe of ' + t:
            for m in g.get('members', []):
                tribe_angle[m] = i / 12 * math.tau
for _slug, _tn in TRIBE_EXTRA.items():
    _rid = BY_SLUG.get(_slug)
    if _rid: person_tribe.setdefault(_rid, set()).add(_tn)
rng = random.Random(7)
angle, radius = {}, {}
for r in order:
    s = scores[r]
    imp = min(1.0, s / 12)
    if r in gold:
        angle[r] = year[r] * 0.0035
        radius[r] = 2.5 + rng.random() * 2.5
        continue
    ps = [p for p in parents[r] if p in angle and p not in gold]
    if r in tribe_angle:
        a = tribe_angle[r] + rng.gauss(0, 0.18)
    elif ps:
        a = angle[ps[0]] + rng.gauss(0, 0.22)
    elif any(p in gold for p in parents[r]):
        a = rng.random() * math.tau
    else:
        f = people[r]
        first = min((verses[v]['osisRef'] for v in f.get('verses', []) if v in verses), key=osis_key, default='Gen.1.1')
        a = BOOK_ORDER.get(first.split('.')[0], 1) / 66 * math.tau * 3 + rng.gauss(0, 0.5)
    angle[r] = a
    radius[r] = 12 + (1 - imp) * 46 + rng.random() * 14

pos = {}
for r in order:
    zz = z_of(year[r]) + rng.uniform(-2.5, 2.5)
    pos[r] = [math.cos(angle[r]) * radius[r], math.sin(angle[r]) * radius[r] * 0.82, zz]
# light repulsion so cards don't overlap
for _ in range(6):
    grid = defaultdict(list)
    for r in order:
        x, y_, z_ = pos[r]
        grid[(int(x // 6), int(y_ // 6), int(z_ // 6))].append(r)
    for r in order:
        if r in gold:
            continue
        x, y_, z_ = pos[r]
        gx, gy, gz = int(x // 6), int(y_ // 6), int(z_ // 6)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    for o in grid.get((gx + dx, gy + dy, gz + dz), ()):
                        if o is r:
                            continue
                        ox, oy, oz = pos[o]
                        d = math.dist((x, y_, z_), (ox, oy, oz)) or 0.01
                        need = 3.2 + 0.6 * (tier(scores[r]) + tier(scores[o]))
                        if d < need:
                            push = (need - d) / d * 0.5
                            pos[r][0] += (x - ox) * push
                            pos[r][1] += (y_ - oy) * push

# God and the Holy Spirit precede the timeline itself — no one is before God.
# The golden line therefore literally begins at God, ahead of creation's band.
for sl, p3 in {'god_1324': (0, 7, 118), 'holy_spirit_7400': (21, -7, 82)}.items():
    pos[BY_SLUG[sl]] = list(p3)

# ---------------------------------------------------------------- emit
os.makedirs(os.path.join(OUT, 'd'), exist_ok=True)
for fn in os.listdir(os.path.join(OUT, 'd')):
    os.remove(os.path.join(OUT, 'd', fn))

align_of = {}
for r, f in people.items():
    s = f['personLookup']
    align_of[r] = 2 if s in DIVINE else 1 if s in LIGHT else -1 if s in DARK else 0

index_people, details, alias_idx = [], defaultdict(dict), {}
stats = Counter()
for r in order:
    f = people[r]
    slug = f['personLookup']
    t = tier(scores[r])
    bio = bio_for(f, 1400 if t >= 4 else 900 if t >= 3 else 600)
    role = role_for(r, f, bio)
    cat = role_cat(role, slug)
    title = TITLES.get(slug, f['displayTitle'])
    name, sub = (title.split(' (', 1) + [''])[:2]
    sub = sub.rstrip(')')
    vrefs = [verses[v]['osisRef'] for v in f.get('verses', []) if v in verses]
    vrefs.sort(key=osis_key)
    # associated place: birth place, else most frequent place in their verses
    pc = Counter()
    for vid in f.get('verses', []):
        for pid in verses.get(vid, {}).get('places', []):
            pc[pid] += 1
    place = None
    for pid in (f.get('birthPlace') or []) + [p for p, _ in pc.most_common(3)]:
        pi = place_info(pid)
        if pi and pi[0]:
            place = pi; break
    scene = ERAS[era_of(year[r])][4]
    if place and place[1] is not None:
        scene = scene_for(place[1], place[2]) or scene
    if slug in ('god_1324', 'holy_spirit_7400') or cat == 'angel':
        scene = 'heaven'
    elif slug == 'jesus_905':
        scene = 'galilee'
    ec = Counter()
    for vid in f.get('verses', []):
        for eid in verses.get(vid, {}).get('event', []):
            ec[eid] += 1
    evs = [events[e]['title'] for e, _ in ec.most_common(4) if e in events and events[e].get('title')]
    verdict = LIGHT.get(slug) or DARK.get(slug) or MIXED.get(slug) or DIVINE.get(slug)
    by, dy = f.get('birthYear'), f.get('deathYear')
    flag = (1 if r in gold else 0)
    x, y_, z_ = pos[r]
    index_people.append([
        slug, name, sub, 1 if f['gender'] == 'Female' else 0, year[r],
        align_of[r], flag, role, cat, era_of(year[r]),
        round(x, 1), round(y_, 1), round(z_, 1), f.get('verseCount', 0), t, scene,
        gen.get(r, -1),
    ])
    d = {'r': compress_refs(vrefs)[:120], 'n': len(vrefs)}
    if bio: d['b'] = bio
    if vrefs:
        first = next(v for v in f.get('verses', []) if v in verses and verses[v]['osisRef'] == vrefs[0])
        d['k'] = [vrefs[0], verses[first]['verseText']]
    if place: d['p'] = place[0]
    bp = place_info((f.get('birthPlace') or [None])[0])
    dp = place_info((f.get('deathPlace') or [None])[0])
    if bp: d['bp'] = bp[0]
    if dp: d['dp'] = dp[0]
    if by: d['by'] = int(by)
    if dy: d['dy'] = int(dy)
    if evs: d['e'] = evs
    if verdict: d['v'] = list(verdict)
    if slug in MIXED: d['m'] = 1
    if slug in JESUS_LINKS: d['j'] = list(JESUS_LINKS[slug])
    aka = ([x.strip() for x in f['alsoCalled'].split(',') if x.strip()] if f.get('alsoCalled') else []) + ALIASES.get(slug, [])
    if aka: d['a'] = aka[:12]
    for aka_ in aka:
        alias_idx.setdefault(aka_.lower(), []).append(len(index_people) - 1)
    details[idx[r] // CHUNK][slug] = d
    stats[('tier', t)] += 1; stats[('align', align_of[r])] += 1; stats['gold'] += flag

edges = []
seen = set()
for c in parents:
    for p in parents[c]:
        edges.append([idx[p], idx[c], 0])
for a in partners:
    for b in partners[a]:
        k = tuple(sorted((idx[a], idx[b])))
        if k not in seen:
            seen.add(k); edges.append([k[0], k[1], 1])
for a in siblings:
    for b in siblings[a]:
        k = tuple(sorted((idx[a], idx[b])))
        if k not in seen and not (parents[a] & parents[b]):
            seen.add(k); edges.append([k[0], k[1], 3])
for slug in JESUS_LINKS:
    if slug in BY_SLUG:
        edges.append([idx[BY_SLUG[slug]], idx[JESUS], 2])

# earliest year each person appears in the gospel story -> the order Jesus met them
GOSPELS = ('Matt', 'Mark', 'Luke', 'John')
met_year = {}
for rid, f in people.items():
    ys = []
    for vid in f.get('verses', []):
        v = verses.get(vid)
        if v and 'yearNum' in v and v['osisRef'].split('.')[0] in GOSPELS:
            ys.append(v['yearNum'])
    if ys:
        met_year[idx[rid]] = int(round(statistics.median(sorted(ys)[:max(1, len(ys) // 5)])))

eras_out = []
for i, e in enumerate(ERAS):
    eras_out.append({'id': e[0], 'name': e[1], 'start': e[2], 'end': e[3], 'scene': e[4], 'accent': e[5],
                     'z0': round(-era_z0[i], 1), 'z1': round(-(era_z0[i] + era_len[i]), 1), 'count': era_counts.get(i, 0)})

index = {
    'v': 1,
    'source': 'Theographic Bible Metadata (CC BY-SA 4.0); Easton\'s Bible Dictionary (public domain); KJV text (public domain)',
    'chunk': CHUNK,
    'fields': ['slug', 'name', 'sub', 'female', 'year', 'align', 'gold', 'role', 'cat', 'era', 'x', 'y', 'z', 'mentions', 'tier', 'scene', 'gen'],
    'eras': eras_out,
    'books': {k: BOOK_NAME[k] for k in BOOK_NAME},
    'jm': met_year,
    'tr': {str(idx[r]): ' & '.join(sorted(ts)) for r, ts in person_tribe.items() if r in idx},
    'pk': {str(idx[BY_SLUG[sg]]): osis for sg, osis in PAUL_KIN.items() if BY_SLUG.get(sg) in idx},
    'p': index_people, 'al': alias_idx,
    'e': edges,
}
with open(os.path.join(OUT, 'index.json'), 'w') as fh:
    json.dump(index, fh, ensure_ascii=False, separators=(',', ':'))
for c, d in details.items():
    with open(os.path.join(OUT, 'd', f'{c:03d}.json'), 'w') as fh:
        json.dump(d, fh, ensure_ascii=False, separators=(',', ':'))


# ---------------------------------------------------------------- places map
MAP_W = 1600
_MR = MAP_W / math.radians(92)                      # Mercator extent: lng -12..80
_MT = _MR * math.log(math.tan(math.pi / 4 + math.radians(50) / 2))
def mproject(lat, lng):
    return (round(_MR * math.radians(lng + 12), 1),
            round(_MT - _MR * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)), 1))
MAP_H = _MT - _MR * math.log(math.tan(math.pi / 4 + math.radians(4) / 2))

place_rows = []
for pid, f in places.items():
    try:
        lat, lng = float(f.get('latitude') or ''), float(f.get('longitude') or '')
    except ValueError:
        continue
    if not (-12 <= lng <= 80 and 4 <= lat <= 50):
        continue
    x, y = mproject(lat, lng)
    vys = sorted(verses[v]['yearNum'] for v in f.get('verses', []) if v in verses and 'yearNum' in verses[v])
    era = era_of(vys[len(vys) // 2]) if vys else 10
    eas = sorted({era_of(y) for y in vys} | ({i for i, e in enumerate(ERAS) if e[2] <= vys[-1] and vys[0] <= e[3]} if vys else set()) | {era})
    born = sorted((idx[r] for r in f.get('peopleBorn', []) if r in idx), key=lambda i: -scores[order[i]])[:12]
    died = sorted((idx[r] for r in f.get('peopleDied', []) if r in idx), key=lambda i: -scores[order[i]])[:12]
    refs = sorted((verses[v]['osisRef'] for v in f.get('verses', []) if v in verses), key=osis_key)
    place_rows.append([pid, f['placeLookup'], f.get('displayTitle') or f['placeLookup'], f.get('featureType') or '',
                       f.get('verseCount') or len(refs), era, x, y, born, died, refs[0] if refs else '', eas])
place_rows.sort(key=lambda r: -r[4])
PID_IDX = {r[0]: n for n, r in enumerate(place_rows)}
for r in place_rows:
    del r[0]

# ---------------------------------------------------------------- lifespan timeline + key moments
def dur_years(d):
    """Theographic durations: '930Y', '2.5Y', '7D', '3M', '1Y6M', '2W'."""
    tot = 0.0
    for n, u in re.findall(r'([\d.]+)([YMWD])', d or ''):
        tot += float(n) * {'Y': 1, 'M': 1 / 12, 'W': 1 / 52, 'D': 1 / 365}[u]
    return tot


life_ev, reigns, moments = {}, [], []
for eid, e in events.items():
    t, st = e.get('title') or '', e.get('startDate')
    if st is None:
        continue
    st, du = int(re.match(r'-?\d+', st).group()), dur_years(e.get('duration'))
    who = [idx[p] for p in e.get('participants', []) if p in idx]
    if t.startswith('Lifetime of'):
        for p in e.get('participants', []):
            if p in idx: life_ev[p] = (st, st + round(du))
        continue
    if t.startswith('Reign of') and who:
        reigns.append([who[0], st, round(st + max(du, 0.5), 1)])
        continue
    vs = [verses[v]['osisRef'] for v in e.get('verses', []) if v in verses]
    vs.sort(key=osis_key)
    weight = sum(scores[p] for p in e.get('participants', []) if p in scores and p not in SPIRITS) + 2 * len(vs) ** .5
    moments.append([t, st, round(du, 2), who[:12], vs[0] if vs else '', round(weight, 1), float(e.get('sortKey') or st)])
moments.sort(key=lambda m: m[6])
for m in moments: m.pop()

spans = []
for r in order:
    f = people[r]
    if r in SPIRITS or r == GOD:
        continue
    by, dy = f.get('birthYear'), f.get('deathYear')
    if r in life_ev:
        a, b, k = *life_ev[r], 0
    elif by and dy:
        a, b, k = int(by), int(dy), 0
    else:
        core = verse_years(f, True)
        if core:
            med = statistics.median(core)
            core = [y for y in core if abs(y - med) <= 300] or core
        if by:
            a = int(by); b = max(max(core) if core else a, a + 40); k = 1
        elif dy:
            b = int(dy); a = b - 60; k = 1
        elif core:
            a = min(year[r], min(core)) - 5; b = max(max(core), a + 30); k = 1
        else:
            a = year[r]; b = a + 40; k = 2
        b = min(b, a + 130)
    spans.append([idx[r], a, b, k])

with open(os.path.join(OUT, 'chrono.json'), 'w') as fh:
    json.dump({'v': 1, 'fields': {'s': ['i', 'start', 'end', 'kind(0 recorded,1 estimated,2 genealogy only)'],
                                  'r': ['i', 'start', 'end'], 'm': ['title', 'start', 'years', 'people', 'ref', 'weight']},
               's': spans, 'r': reigns, 'm': moments}, fh, ensure_ascii=False, separators=(',', ':'))
print('chrono spans', len(spans), 'recorded', sum(1 for x in spans if x[3] == 0), 'reigns', len(reigns), 'moments', len(moments))

sz = os.path.getsize(os.path.join(OUT, 'index.json'))
# era chapters for the map: top key moments + journey trails per era
era_ev = defaultdict(list)
for t, a, y, ppl, ref, w in moments:
    era_ev[era_of(round(a))].append([t, round(a), ref, w])
era_ev = {k: [[t, a, ref] for t, a, ref, w in sorted(v, key=lambda x: -x[3])[:8]] for k, v in era_ev.items()}

# curated era chapters (Biblia Chronos editorial periods -> our eras)
SLUG_IDX = {r[0]: n for n, r in enumerate(place_rows)}
chapters = {}
for k, e in MAP_ERAS.items():
    chapters[k] = {
        'lede': e['lede'],
        'key': [SLUG_IDX[sg] for sg in e['key'] if sg in SLUG_IDX],
        'journeys': [[n, [SLUG_IDX[sg] for sg in pts if sg in SLUG_IDX]] for n, pts in e['journeys']],
        'people': [idx[BY_SLUG[sg]] for sg in e['people'] if sg in BY_SLUG and BY_SLUG[sg] in idx],
    }

json.dump({'w': MAP_W, 'h': round(MAP_H), 'p': place_rows, 'ev': era_ev, 'ch': chapters},
          open(os.path.join(OUT, 'places.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print('places', len(place_rows), 'journeys', sum(len(c['journeys']) for c in chapters.values()))

print('people', len(index_people), 'edges', len(edges), 'chunks', len(details), 'index KB', sz // 1024)
print(sorted(stats.items(), key=str))
