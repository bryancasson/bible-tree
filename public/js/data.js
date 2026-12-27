// Data layer: compact index + lazily loaded detail chunks.

export const DB = { people: [], bySlug: new Map(), eras: [], books: {}, edges: [], chunk: 100 };
export const DATAV = '?v=3';
const chunks = new Map();

export async function loadIndex(onProgress) {
  const res = await fetch('data/index.json'+DATAV);
  const total = +res.headers.get('content-length') || 0;
  let raw;
  if (res.body && total && onProgress) {
    const reader = res.body.getReader();
    const parts = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onProgress(Math.min(.95, got / total)); }
    raw = JSON.parse(new TextDecoder().decode(await new Blob(parts).arrayBuffer()));
  } else raw = await res.json();

  DB.eras = raw.eras; DB.books = raw.books; DB.chunk = raw.chunk;
  const F = Object.fromEntries(raw.fields.map((f, i) => [f, i]));
  DB.people = raw.p.map((a, i) => ({
    i, slug: a[F.slug], name: a[F.name], sub: a[F.sub], female: !!a[F.female], year: a[F.year], align: a[F.align],
    gold: !!a[F.gold], role: a[F.role], cat: a[F.cat], era: a[F.era], x: a[F.x], y: a[F.y], z: a[F.z],
    mentions: a[F.mentions], tier: a[F.tier], scene: a[F.scene], gen: a[F.gen],
    meet: raw.jm && raw.jm[i] !== undefined ? raw.jm[i] : a[F.year],
    tribe: raw.tr && raw.tr[i],
    paulKin: raw.pk && raw.pk[i],
    parents: [], children: [], partners: [], siblings: [], jesus: false,
  }));
  DB.people.forEach(p => DB.bySlug.set(p.slug, p));
  DB.edges = raw.e;
  const P = DB.people;
  for (const [a, b, t] of raw.e) {
    if (t === 0) { P[b].parents.push(a); P[a].children.push(b); }
    else if (t === 1) { P[a].partners.push(b); P[b].partners.push(a); }
    else if (t === 3) { P[a].siblings.push(b); P[b].siblings.push(a); }
    else if (t === 2) { P[a].jesus = true; }
  }
  for (const p of P) {
    const sib = new Set(p.siblings);
    for (const par of p.parents) for (const c of P[par].children) if (c !== p.i) sib.add(c);
    p.siblings = [...sib];
  }
  DB.jesus = DB.bySlug.get('jesus_905');
  DB.jesus.jesusLinks = raw.e.filter(e => e[2] === 2).map(e => e[0]);
  return DB;
}

export function goldEdge(a, b, t) {
  const P = DB.people;
  if (t === 2) return true;
  if (t === 0) return P[b].gold;
  if (t === 1) return P[a].gold && P[b].gold;
  return false;
}

export function detail(p) {
  const c = Math.floor(p.i / DB.chunk);
  return loadChunk(c).then(d => d[p.slug] || {});
}
export function loadChunk(c) {
  if (!chunks.has(c)) {
    const id = String(c).padStart(3, '0');
    chunks.set(c, fetch(`data/d/${id}.json`+DATAV).then(r => { if (!r.ok) throw new Error('chunk ' + id); return r.json(); }).catch(e => { chunks.delete(c); throw e; }));
  }
  return chunks.get(c);
}
export function prefetchAround(p) {
  const c = Math.floor(p.i / DB.chunk), max = Math.ceil(DB.people.length / DB.chunk) - 1;
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
  idle(() => { [c, c + 1, c - 1].filter(x => x >= 0 && x <= max).forEach(x => loadChunk(x).catch(() => {})); });
}

// ---------------------------------------------------------------- formatting
export function fmtYear(y) {
  return y < 0 ? `${-y} BC` : `AD ${Math.max(1, y)}`;
}
export function approxYear(p, d) {
  if (p.slug === 'god_1324' || p.slug === 'holy_spirit_7400') return 'Eternal';
  if (d && d.by && d.dy) return `${fmtYear(d.by)} – ${fmtYear(d.dy)}`.replace(/ BC – (.*) BC/, '–$1 BC');
  if (d && d.by) return `b. c. ${fmtYear(d.by)}`;
  return `c. ${fmtYear(p.year)}`;
}

// OSIS ("Gen.1.1", "Gen.1.1-3", "Num.16.1-16.3") -> readable + NIV link
export function refLabel(osis) {
  const [a, b] = osis.split('-');
  const [bk, c, v] = a.split('.');
  const name = DB.books[bk] || bk;
  if (!b) return `${name} ${c}:${v}`;
  const bp = b.split('.');
  if (bp.length === 1) return `${name} ${c}:${v}-${bp[0]}`;
  return bp[0] === c ? `${name} ${c}:${v}-${bp[1]}` : `${name} ${c}:${v}-${bp[0]}:${bp[1]}`;
}
export function nivUrl(osis) {
  return `https://www.biblegateway.com/passage/?search=${encodeURIComponent(refLabel(osis))}&version=NIV`;
}
export function refLink(osis, label) {
  return `<a class="ref" href="${nivUrl(osis)}" target="_blank" rel="noopener" title="Read ${esc(refLabel(osis))} in the NIV">${esc(label || refLabel(osis))}</a>`;
}
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function bioHtml(text) {
  // "[Gen. 1:26](Gen.1.26)" → NIV link; everything else escaped
  const parts = []; let last = 0;
  const re = /\[([^\]]+)\]\(([A-Za-z0-9]+\.\d+\.\d+)\)/g; let m;
  while ((m = re.exec(text))) { parts.push(esc(text.slice(last, m.index)), refLink(m[2], m[1])); last = re.lastIndex; }
  parts.push(esc(text.slice(last)));
  return parts.join('');
}

export function displayName(p) { return p.sub ? `${p.name} (${p.sub})` : p.name; }

// Ancestor path from a person down to Jesus (for the golden lineage strip).
export function pathToJesus(p) {
  if (p.gen < 0) return null;
  const P = DB.people, path = [p];
  let cur = p;
  while (cur.gen > 0) {
    const next = cur.children.map(c => P[c]).find(c => c.gen === cur.gen - 1);
    if (!next) break;
    path.push(next); cur = next;
  }
  return path;
}

export function matches(p, f) {
  switch (f) {
    case 'all': return true;
    case 'key': return p.tier >= 3;
    case 'gold': return p.gold || p.jesus;
    case 'light': return p.align === 1 || p.align === 2;
    case 'dark': return p.align === -1;
    case 'female': return p.female;
    case 'fish': return p.cat === 'fish';
    default: return p.cat === f;
  }
}
