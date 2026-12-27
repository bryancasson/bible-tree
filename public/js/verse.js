// In-app scripture reader. Verse references open on-domain: the chapter is
// fetched from the free HelloAO Bible API (https://bible.helloao.org, BSB)
// and shown in a side sheet with the referenced verses highlighted.
import { DB, esc, refLabel } from './data.js';

const TRANS = 'BSB';
const API = `https://bible.helloao.org/api/${TRANS}`;
const USFM = {
  Gen: 'GEN', Exod: 'EXO', Lev: 'LEV', Num: 'NUM', Deut: 'DEU', Josh: 'JOS', Judg: 'JDG', Ruth: 'RUT',
  '1Sam': '1SA', '2Sam': '2SA', '1Kgs': '1KI', '2Kgs': '2KI', '1Chr': '1CH', '2Chr': '2CH',
  Ezra: 'EZR', Neh: 'NEH', Esth: 'EST', Job: 'JOB', Ps: 'PSA', Prov: 'PRO', Eccl: 'ECC', Song: 'SNG',
  Isa: 'ISA', Jer: 'JER', Lam: 'LAM', Ezek: 'EZK', Dan: 'DAN', Hos: 'HOS', Joel: 'JOL', Amos: 'AMO',
  Obad: 'OBA', Jonah: 'JON', Mic: 'MIC', Nah: 'NAM', Hab: 'HAB', Zeph: 'ZEP', Hag: 'HAG', Zech: 'ZEC', Mal: 'MAL',
  Matt: 'MAT', Mark: 'MRK', Luke: 'LUK', John: 'JHN', Acts: 'ACT', Rom: 'ROM',
  '1Cor': '1CO', '2Cor': '2CO', Gal: 'GAL', Eph: 'EPH', Phil: 'PHP', Col: 'COL',
  '1Thess': '1TH', '2Thess': '2TH', '1Tim': '1TI', '2Tim': '2TI', Titus: 'TIT', Phlm: 'PHM',
  Heb: 'HEB', Jas: 'JAS', '1Pet': '1PE', '2Pet': '2PE', '1John': '1JN', '2John': '2JN', '3John': '3JN',
  Jude: 'JUD', Rev: 'REV',
};
const chapCache = new Map();   // "GEN.1" -> Promise<json>

function parseOsis(osis) {
  const [a, b] = String(osis).split('-');
  const [bk, c, v] = a.split('.');
  if (!USFM[bk] || !c || !v) return null;
  let end = null;
  if (b) {
    const bp = b.split('.');
    end = bp.length === 1 ? { ch: +c, v: +bp[0] }
      : bp.length === 2 ? { ch: +bp[0], v: +bp[1] }
      : { ch: +bp[1], v: +bp[2] };                 // full osis: -Exod.1.1
  }
  return { book: USFM[bk], ch: +c, v: +v, end };
}

function chapter(book, ch) {
  const key = `${book}.${ch}`;
  if (!chapCache.has(key)) {
    chapCache.set(key, fetch(`${API}/${book}/${ch}.json`).then(r => {
      if (!r.ok) throw new Error('chapter ' + key);
      return r.json();
    }).catch(e => { chapCache.delete(key); throw e; }));
  }
  return chapCache.get(key);
}

// chapter.content -> paragraph HTML; target verses get class "on"
function renderChapter(data, inRange) {
  let html = '', open = false;
  const seg = c => {
    if (typeof c === 'string') return esc(c);
    if (c && c.text != null) return c.wordsOfJesus ? `<i class="wj">${esc(c.text)}</i>` : esc(c.text);
    return '';                                    // {noteId} footnote refs: skip
  };
  for (const it of data.chapter.content || []) {
    if (it.type === 'verse') {
      if (!open) { html += '<p>'; open = true; }
      const on = inRange(it.number) ? ' on' : '';
      html += `<span class="v${on}"><b>${it.number}</b> ${(it.content || []).map(seg).join('')}</span> `;
    } else if (it.type === 'heading') {
      if (open) { html += '</p>'; open = false; }
      html += `<h5>${(it.content || []).map(seg).join(' ')}</h5>`;
    } else if (it.type === 'line_break' || it.type === 'hebrew_subtitle') {
      if (open) { html += '</p>'; open = false; }
      if (it.type === 'hebrew_subtitle') html += `<p class="v-sub">${(it.content || []).map(seg).join(' ')}</p>`;
    }
  }
  if (open) html += '</p>';
  return html;
}

let sheet = null;
function ensureSheet() {
  if (sheet) return sheet;
  sheet = document.createElement('div');
  sheet.className = 'vread';
  sheet.innerHTML = `<div class="vread-card" role="dialog" aria-label="Scripture">
    <button class="x" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    <span class="ch-kick">${TRANS} · Berean Standard Bible</span>
    <h3 class="vread-ref"></h3>
    <div class="vread-body"></div>
    <p class="vread-credit">Text: Berean Standard Bible via <a href="https://bible.helloao.org" target="_blank" rel="noopener">bible.helloao.org</a></p>
  </div>`;
  sheet.hidden = true;
  document.body.appendChild(sheet);
  sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('.x')) closeVerse(); });
  return sheet;
}
export function closeVerse() { if (sheet) sheet.hidden = true; }

export async function openVerse(osis) {
  const r = parseOsis(osis);
  if (!r) return;
  const sh = ensureSheet();
  sh.hidden = false;
  sh.querySelector('.vread-ref').textContent = refLabel(osis);
  const body = sh.querySelector('.vread-body');
  body.innerHTML = '<p class="v-load">Opening scripture…</p>';
  try {
    const chapters = [r.ch];
    if (r.end && r.end.ch !== r.ch) chapters.push(Math.min(r.end.ch, r.ch + 1));   // cap at one extra chapter
    const datas = await Promise.all(chapters.map(c => chapter(r.book, c)));
    body.innerHTML = datas.map((d, i) => {
      const ch = chapters[i];
      const inRange = n => ch === r.ch
        ? (!r.end ? n === r.v : r.end.ch === ch ? n >= r.v && n <= r.end.v : n >= r.v)
        : !!r.end && n <= r.end.v;
      return `<div class="v-ch">${renderChapter(d, inRange)}</div>`;
    }).join('');
    const first = body.querySelector('.v.on');
    if (first) first.scrollIntoView({ block: 'center' });
  } catch (e) {
    body.innerHTML = '<p class="v-load">Could not reach the scripture library — check your connection and try again.</p>';
  }
}

// delegated: every .ref[data-v] anchor opens the reader instead of navigating
document.addEventListener('click', e => {
  const a = e.target.closest('[data-v]');
  if (!a) return;
  e.preventDefault(); e.stopPropagation();
  openVerse(a.dataset.v);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeVerse(); });
