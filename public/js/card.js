import { DB, detail, esc, approxYear, refLink, refLabel, nivUrl, bioHtml, pathToJesus, displayName, prefetchAround } from './data.js';
import { cardArt, emblem } from './art.js';

const TRIBE_COL = { Judah: '#b08d2a', Levi: '#4a8f86', Benjamin: '#7b5f8e', Joseph: '#5f8f5f', Manasseh: '#4f7d5e', Ephraim: '#3f7d6a', Reuben: '#a8553c', Simeon: '#5b7fa6', Issachar: '#b07a3a', Zebulun: '#4789a0', Dan: '#55608f', Naphtali: '#7a9464', Gad: '#8f4f63', Asher: '#8f8a3f' };
const tribeBadge = t => { const n = t.split(' & ')[0]; return `<span class="gc-tribe" title="Tribe of ${esc(t)}"><i style="--tc:${TRIBE_COL[n] || '#8a7a55'}"><b>${esc(n[0])}</b></i></span>`; };

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ACCENT = { crown: '#b8892a', scroll: '#7b6aa8', lamp: '#b56f3c', fish: '#4f86b8', sword: '#a8574a', seal: '#5d8b7a', staff: '#8d7148', branch: '#7d8f5a', divine: '#c8a13a', angel: '#b7a36a', idol: '#5b5266', adversary: '#3a3346' };
const SPARK = { 1: ['#fff6d6', '#f3d77e', '#ffffff'], 2: ['#fff6d6', '#f3d77e', '#ffffff'], '-1': ['#2a2433', '#4a4058', '#1b1720'], 0: ['#c9ced8', '#e8e2d4', '#a9b1bf'] };

const KIND = { divine: 'Eternal', angel: 'Angel', idol: 'False god', adversary: 'Spirit' };

const GEM = {
  '-1': { i: '<path d="M17.5 19H6.5a4 4 0 0 1-.9-7.9 5.5 5.5 0 0 1 10.7-1.6A3.8 3.8 0 0 1 17.5 19z"/><path d="M9 22l1-2M13.5 22l1-2M18 22l1-2"/>', t: 'Dark', h: 'Did not walk with the Lord' },
  0: { i: '<path d="M12 7c-1.6-1.2-4-1.6-6-1v11c2-.6 4.4-.2 6 1 1.6-1.2 4-1.6 6-1V6c-2-.6-4.4-.2-6 1z"/><path d="M12 7v11"/>', t: '', h: 'Named in scripture' },
  1: { i: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M5.6 18.4l1.7-1.7M16.7 7.3l1.7-1.7"/>', t: 'Light', h: 'Walked with the Lord' },
  2: { i: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M5 19l3-3M16 8l3-3"/>', t: 'Divine', h: 'Divine' },
};

export function alignClass(p) { return p.align === 2 ? 'divine' : p.align === 1 ? 'light' : p.align === -1 ? 'dark' : 'plain'; }

export function cardHtml(p, d = {}) {
  const era = DB.eras[p.era];
  const quote = d.k ? `“${esc(trim(d.k[1], 96))}” <cite>${esc(refLabel(d.k[0]))}</cite>` : '';
  const gl = p.gold && p.gen >= 0 ? `<span class="gl">${p.gen === 0 ? 'The Messiah' : `${p.gen} gen. to Jesus`}</span>` : p.jesus ? '<span class="gl">Knew Jesus</span>' : `<span>${esc(era.name)}</span>`;
  const g = GEM[p.align] || GEM[0];
  const father = fatherOf(p);
  return `
  <article class="gcard tier-${p.tier} ${alignClass(p)} ${p.gold || p.jesus ? 'gold' : ''}" style="--accent:${ACCENT[p.cat] || '#c8a13a'}" data-slug="${p.slug}">
    <div class="gc-aura"></div>
    <div class="gc-front">
      <div class="gc-frame"><div class="gc-inner">
        <header class="gc-head">
          <div class="gc-title"><h3>${esc(p.name)}</h3><p>${esc(p.sub || era.name)}</p></div>
          <div class="gc-gem" title="${esc(g.h)}"><svg viewBox="0 0 24 24">${g.i}</svg>${g.t ? `<small>${g.t}</small>` : ''}</div>
        </header>
        <div class="gc-art">${cardArt(p)}<span class="gc-emblem">${emblem(p.cat)}</span>${p.tribe ? tribeBadge(p.tribe) : ''}${d.p ? `<span class="gc-place">${esc(d.p)}</span>` : ''}</div>
        <div class="gc-ribbon">${esc(p.role)}</div>
        <div class="gc-stats">
          <div><small>Era</small><b>${esc(shortEra(era.name))}</b></div>
          <div><small>When</small><b>${esc(shortYear(p, d))}</b></div>
          <div><small>Father</small><b>${father ? esc(father.name) : '—'}</b></div>
        </div>
        <p class="gc-verse">${quote}</p>
        <footer class="gc-foot">${gl}<span>${KIND[p.cat] || (p.female ? 'Woman' : 'Man')}</span></footer>
      </div></div>
      <div class="gc-foil"></div>
    </div>
    <div class="gc-back"><svg viewBox="0 0 32 32"><path d="M16 3v26M16 11c-4 0-7-3-7-6M16 11c4 0 7-3 7-6M16 18c-5 0-9-3-9-7M16 18c5 0 9-3 9-7M16 25c-6 0-10-3-10-7M16 25c6 0 10-3 10-7"/></svg></div>
  </article>`;
}

function fatherOf(p) { return p.parents.map(i => DB.people[i]).find(q => !q.female); }
function shortEra(n) { return n.replace(/^The /, '').replace(' & the First Family', '').replace('Conquest & the ', '').replace(' & the Exodus', '').replace(' & the Nations', '').replace(' & Restoration', '').replace('Between the Testaments', 'Silent years').replace('Exile in Babylon', 'Exile').replace('Life of Jesus', 'Gospels'); }
function shortYear(p, d) { if (p.cat === 'divine' && p.slug !== 'jesus_905') return 'Eternal'; const y = d.by || p.year; return y < 0 ? `${-y} BC` : `AD ${Math.max(1, y)}`; }
function trim(s, n) { return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s; }

export function tilt(el) {
  if (reduceMotion || matchMedia('(pointer: coarse)').matches) return;
  el.addEventListener('pointermove', e => {
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.transform = `rotateY(${(x - .5) * 14}deg) rotateX(${(.5 - y) * 12}deg)`;
    el.style.setProperty('--mx', `${x * 100}%`);
  });
  el.addEventListener('pointerleave', () => { el.style.transform = ''; });
}

// ---------------------------------------------------------------- peek (focus preview)
export async function showPeek(host, p, { onOpen }) {
  host.hidden = false;
  host.innerHTML = cardHtml(p) + `<div class="peek-actions"><button class="btn goldb" data-open><svg viewBox="0 0 24 24"><path d="M4 12h16M14 6l6 6-6 6"/></svg>Open card</button></div>`;
  host.querySelector('.gcard').addEventListener('click', onOpen);
  host.querySelector('[data-open]').addEventListener('click', onOpen);
  tilt(host.querySelector('.gcard'));
  prefetchAround(p);
  const d = await detail(p).catch(() => ({}));
  if (host.querySelector('.gcard')?.dataset.slug !== p.slug) return;
  const card = host.querySelector('.gcard');
  card.outerHTML = cardHtml(p, d);
  const nc = host.querySelector('.gcard');
  nc.addEventListener('click', onOpen); tilt(nc);
}

// ---------------------------------------------------------------- mobile peek (compact bottom sheet)
export function showPeekMini(host, p, { onOpen, onStep, onClose }) {
  const era = DB.eras[p.era], g = GEM[p.align] || GEM[0], father = fatherOf(p);
  const tag = p.gold && p.gen >= 0 ? (p.gen === 0 ? 'The Messiah' : `${p.gen} gen. to Jesus`) : p.jesus ? 'Knew Jesus' : '';
  host.hidden = false;
  host.innerHTML = `<div class="pk ${alignClass(p)} ${p.gold || p.jesus ? 'gold' : ''}">
    <span class="pk-grab" aria-hidden="true"></span>
    <button class="pk-x" data-x aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    <button class="pk-main" data-open aria-label="Open ${esc(p.name)}'s card">
      <span class="pk-art">${cardArt(p)}<span class="pk-gem" title="${esc(g.h)}"><svg viewBox="0 0 24 24">${g.i}</svg></span></span>
      <span class="pk-txt">
        <small>${esc(shortEra(era.name))} · ${esc(shortYear(p, {}))}</small>
        <b>${esc(p.name)}</b>
        <span class="pk-role">${esc(p.role)}</span>
        <span class="pk-meta">${father ? `Father: ${esc(father.name)}` : esc(g.h)}${tag ? ` · <em>${esc(tag)}</em>` : ''}</span>
      </span>
    </button>
    <div class="peek-actions">
      <button class="nav-btn" data-step="-1" aria-label="Previous character"><svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg></button>
      <button class="btn goldb" data-open><svg viewBox="0 0 24 24"><path d="M4 12h16M14 6l6 6-6 6"/></svg>Open card</button>
      <button class="nav-btn" data-step="1" aria-label="Next character"><svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg></button>
    </div>
  </div>`;
  host.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', onOpen));
  host.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => onStep(+b.dataset.step)));
  host.querySelector('[data-x]').addEventListener('click', onClose);
  // swipe the sheet down to dismiss
  const pk = host.querySelector('.pk');
  let y0 = null;
  pk.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
  pk.addEventListener('touchmove', e => { if (y0 === null) return; const dy = Math.max(0, e.touches[0].clientY - y0); pk.style.transform = `translateY(${dy}px)`; }, { passive: true });
  pk.addEventListener('touchend', e => {
    if (y0 === null) return;
    const dy = e.changedTouches[0].clientY - y0; y0 = null;
    if (dy > 70) onClose(); else pk.style.transform = '';
  });
  prefetchAround(p);
}

// ---------------------------------------------------------------- exploding full card
export async function openSheet(modal, p, { from, onNav, onClose }) {
  const stage = modal.querySelector('.modal-stage');
  modal.hidden = false;
  modal.classList.toggle('dark-mode', p.align === -1);
  modal.setAttribute('aria-label', `${displayName(p)} — ${p.role}`);
  document.body.style.overflow = 'hidden';
  const d = await detail(p).catch(() => ({ failed: true }));
  stage.innerHTML = `<button class="sheet-close" data-close aria-label="Close card"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    <div class="sheet">
      <div class="sheet-card">${cardHtml(p, d)}
        <div class="sheet-nav">
          <button class="btn ghost" data-nav="-1"><svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>Previous</button>
          <button class="btn ghost" data-nav="1">Next<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg></button>
        </div>
      </div>
      <div class="panels">${panels(p, d)}</div>
    </div>`;
  stage.scrollTop = 0;
  const card = stage.querySelector('.gcard');
  tilt(card);
  stage.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => onNav(+b.dataset.nav)));
  stage.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => onNav(0, DB.people[+b.dataset.go])));
  const close = () => { onClose(); };
  modal.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
  stage.onclick = e => { if (e.target === stage) close(); };
  stage.querySelector('.sheet-close').focus({ preventScroll: true });
  if (!reduceMotion) explode(card, [...stage.querySelectorAll('.panel')], from, p);
}

export function closeSheet(modal) {
  modal.hidden = true;
  modal.querySelector('.modal-stage').innerHTML = '';
  document.body.style.overflow = '';
}

function explode(card, panelEls, from, p) {
  const end = card.getBoundingClientRect();
  const src = from || { left: innerWidth / 2 - 40, top: innerHeight / 2 - 56, width: 80, height: 112 };
  const dx = src.left + src.width / 2 - (end.left + end.width / 2), dy = src.top + src.height / 2 - (end.top + end.height / 2);
  const s = Math.max(.12, src.width / end.width);
  const flip = card.animate([
    { transform: `translate(${dx}px,${dy}px) scale(${s}) rotateY(180deg)`, opacity: .4 },
    { transform: `translate(${dx * .3}px,${dy * .3}px) scale(${(s + 1) / 2 * 1.08}) rotateY(70deg)`, opacity: 1, offset: .55 },
    { transform: 'translate(0,0) scale(1.06) rotateY(-6deg)', offset: .82 },
    { transform: 'none' },
  ], { duration: 820, easing: 'cubic-bezier(.2,.8,.2,1)' });
  const cx = end.left + end.width / 2, cy = end.top + end.height / 2;
  panelEls.forEach(el => el.style.opacity = 0);
  flip.finished.then(() => {
    burst(cx, cy, p, end.width);
    panelEls.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const ox = cx - (r.left + r.width / 2), oy = cy - (r.top + r.height / 2);
      el.style.opacity = '';
      el.animate([
        { transform: `translate(${ox}px,${oy}px) scale(.25) rotate(${(i % 2 ? 1 : -1) * 8}deg)`, opacity: 0, filter: 'blur(6px)' },
        { opacity: 1, offset: .5, filter: 'blur(0)' },
        { transform: 'none', opacity: 1 },
      ], { duration: 620, delay: 40 + i * 55, easing: 'cubic-bezier(.34,1.3,.64,1)', fill: 'backwards' });
    });
  }).catch(() => {});
}

function burst(x, y, p, w) {
  const colors = SPARK[p.align] || SPARK[0];
  const ring = document.createElement('div');
  ring.className = 'shock';
  ring.style.cssText = `left:${x}px;top:${y}px;width:10px;height:10px;margin:-5px 0 0 -5px;border-color:${p.align === -1 ? 'rgba(42,36,51,.6)' : 'rgba(233,205,122,.9)'}`;
  document.body.appendChild(ring);
  ring.animate([{ transform: 'scale(1)', opacity: .9 }, { transform: `scale(${w / 4})`, opacity: 0 }], { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.then(() => ring.remove());
  const n = p.tier >= 4 ? 46 : 30;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    s.className = 'spark';
    const c = colors[i % colors.length], sz = (p.align === -1 ? 10 : 4) + Math.random() * (p.align === -1 ? 18 : 6);
    s.style.cssText = `left:${x}px;top:${y}px;width:${sz}px;height:${sz}px;margin:${-sz / 2}px 0 0 ${-sz / 2}px;background:${c};${p.align === -1 ? 'filter:blur(4px);' : `box-shadow:0 0 10px ${c};`}`;
    document.body.appendChild(s);
    const a = Math.random() * Math.PI * 2, dist = w * (.55 + Math.random() * .9);
    s.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${Math.cos(a) * dist}px,${Math.sin(a) * dist}px) scale(${p.align === -1 ? 2.2 : .2})`, opacity: 0 },
    ], { duration: 700 + Math.random() * 600, easing: 'cubic-bezier(.1,.7,.3,1)' }).finished.then(() => s.remove());
  }
}

// ---------------------------------------------------------------- detail panels
const ICON = {
  story: '<path d="M4 5h7a3 3 0 0 1 3 3v11a2 2 0 0 0-2-2H4zM20 5h-4a3 3 0 0 0-3 3"/>',
  fam: '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3 2-5 5-5s5 2 5 5M13 20c0-2 2-4 4-4s4 2 4 4"/>',
  line: '<path d="M12 3v18M6 9l6-6 6 6"/>',
  ev: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  ref: '<path d="M6 4h12v16l-6-4-6 4z"/>',
  q: '<path d="M7 7h4v4H8c0 2 1 3 3 3v2c-3 0-5-2-5-5zM14 7h4v4h-3c0 2 1 3 3 3v2c-3 0-5-2-5-5z"/>',
};
const h4 = (icon, t) => `<h4><svg viewBox="0 0 24 24">${ICON[icon]}</svg>${t}</h4>`;

function personChip(i, extra = '') {
  const q = DB.people[i];
  const dot = q.align === 1 || q.align === 2 ? 'light' : q.align === -1 ? 'dark' : '';
  return `<button class="chip ${q.gold || q.jesus ? 'goldc' : ''} ${extra}" data-go="${i}" title="${esc(q.role)}"><i class="${dot}"></i>${esc(displayName(q))}</button>`;
}

function panels(p, d) {
  const out = [];
  const era = DB.eras[p.era];
  const facts = [
    ['When', approxYear(p, d)], ['Era', era.name], d.bp && ['Born', d.bp], d.dp && ['Died', d.dp],
    !d.bp && d.p && ['Place', d.p],
    p.tribe ? ['Tribe', p.tribe] : ['Named in', `${p.mentions.toLocaleString()} verse${p.mentions === 1 ? '' : 's'}`],
  ].filter(Boolean);
  out.push(`<section class="panel wide hero-panel">
    <div class="kicker">${esc(era.name)}${p.sub ? ' · ' + esc(p.sub) : ''}</div>
    <h2>${esc(p.name)}</h2><p class="role">${esc(p.role)}</p>
    ${d.a && d.a.length ? `<div class="chips">${d.a.slice(0, 8).map(a => `<span class="chip">Also called ${esc(a)}</span>`).join('')}</div>` : ''}
    <div class="facts">${facts.map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join('')}</div>
  </section>`);

  if (d.v) {
    const cls = p.align === 2 ? 'g' : d.m ? 'm' : p.align === 1 ? 'l' : p.align === -1 ? 'd' : 'm';
    const title = p.align === 2 ? 'Divine' : d.m ? 'A life of turning' : p.align === 1 ? 'Walking with the Lord' : 'Not walking with the Lord';
    out.push(`<section class="panel wide"><div class="verdict ${cls}"><span class="orb"></span><div><b>${title}</b><p>${esc(d.v[0])} — ${refLink(d.v[1])}</p></div></div></section>`);
  }

  if (d.k) {
    out.push(`<section class="panel wide">${h4('q', 'First mentioned')}<blockquote class="quote">“${esc(d.k[1])}”<footer><span>${esc(refLabel(d.k[0]))} · KJV</span><a class="niv-btn" href="${nivUrl(d.k[0])}" target="_blank" rel="noopener">Read in the NIV<svg viewBox="0 0 24 24"><path d="M7 17 17 7M9 7h8v8"/></svg></a></footer></blockquote></section>`);
  }

  if (d.b) out.push(`<section class="panel">${h4('story', 'Their story')}<p class="bio">${bioHtml(d.b)}</p></section>`);
  else if (d.failed) out.push(`<section class="panel">${h4('story', 'Their story')}<p class="muted">Couldn't load the details. Check your connection and open the card again.</p></section>`);

  const rows = [];
  const fathers = p.parents.filter(i => !DB.people[i].female), mothers = p.parents.filter(i => DB.people[i].female);
  if (fathers.length) rows.push(['Father', fathers]);
  if (mothers.length) rows.push(['Mother', mothers]);
  if (p.partners.length) rows.push([p.female ? 'Husband' : 'Wife', p.partners]);
  if (p.siblings.length) rows.push(['Siblings', p.siblings]);
  if (p.children.length) rows.push(['Children', p.children]);
  if (rows.length) out.push(`<section class="panel">${h4('fam', 'Family')}<div class="fam">${rows.map(([k, arr]) => `<div class="fam-row"><span>${k}</span><div class="chips">${arr.slice(0, 30).map(i => personChip(i)).join('')}${arr.length > 30 ? `<span class="chip">+${arr.length - 30} more</span>` : ''}</div></div>`).join('')}</div></section>`);
  if (p.paulKin) {
    const paul = DB.bySlug.get('paul_2479');
    out.push(`<section class="panel">${h4('fam', 'Possibly related to Paul')}<p class="bio">Paul greets ${esc(displayName(p))} as his <i>syngenēs</i> — “kinsman” — in ${refLink(p.paulKin)}. Scholars differ on whether this means a blood relative or a fellow Jew; Paul uses the same word of all his people in ${refLink('Rom.9.3')}.</p><div class="chips">${paul ? personChip(paul.i) : ''}</div></section>`);
  }

  if (p === DB.jesus) {
    out.push(`<section class="panel wide">${h4('line', 'Connected to Jesus')}<div class="chips">${DB.jesus.jesusLinks.map(i => personChip(i)).join('')}</div></section>`);
  } else if (p.gold && p.gen > 0) {
    const path = pathToJesus(p);
    if (path) {
      out.push(`<section class="panel wide">${h4('line', `The golden line · ${p.gen} generation${p.gen === 1 ? '' : 's'} to Jesus`)}<div class="lineage">${path.map((q, k) => personChip(q.i) + (k < path.length - 1 ? '<span class="arr">→</span>' : '')).join('')}</div></section>`);
    }
  }
  if (d.j) out.push(`<section class="panel wide">${h4('line', 'Connection to Jesus')}<div class="verdict g"><span class="orb"></span><div><b>${esc(d.j[0])}</b><p>${refLink(d.j[1])} · ${personChip(DB.jesus.i)}</p></div></div></section>`);

  if (d.e && d.e.length) out.push(`<section class="panel">${h4('ev', 'Key moments')}<ul class="events">${d.e.map(e => `<li>${esc(e)}</li>`).join('')}</ul></section>`);

  if (d.r && d.r.length) {
    const more = d.n - d.r.reduce((s, r) => s + spanLen(r), 0);
    out.push(`<section class="panel ${d.r.length > 30 ? 'wide' : ''}">${h4('ref', `Every mention · NIV`)}<div class="refs">${d.r.map(r => refLink(r)).join('')}${more > 0 ? `<span class="more">and ${more.toLocaleString()} more verses</span>` : ''}</div></section>`);
  }
  return out.join('');
}
function spanLen(r) { const m = r.match(/\.(\d+)-(\d+)$/); return m ? +m[2] - +m[1] + 1 : 1; }
