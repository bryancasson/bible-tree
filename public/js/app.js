import { DB, loadIndex, matches, esc, fmtYear, displayName, prefetchAround } from './data.js';
import { showPeek, showPeekMini, openSheet, closeSheet } from './card.js';
import { Chrono } from './chrono.js';
import { Gmap } from './gmap.js';
import { Journeys } from './journey.js';
import './verse.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const state = { current: null, filter: 'key', journey: null, open: false, uni: null, view: 'tree', chrono: null, gmap: null, jrn: null };
const DIM_FILTERS = new Set(['gold', 'light', 'dark', 'crown', 'scroll', 'fish', 'female']);
// phones (and small windows) get the flat top-down tree instead of the 3D universe
const FLAT_MQ = matchMedia('(max-width: 760px), (pointer: coarse) and (max-height: 500px)');
const FLAT = new URLSearchParams(location.search).has('flat') ? new URLSearchParams(location.search).get('flat') !== '0' : FLAT_MQ.matches;
document.body.classList.toggle('flat', FLAT);
FLAT_MQ.addEventListener('change', () => location.reload());
if (FLAT) $('#q').placeholder = 'Search people…';
if (FLAT) $('.intro-sub').textContent = 'Swipe to move through time, pinch to zoom, and tap anyone to see their family and story.';

boot();

async function boot() {
  const bar = $('#progress');
  try {
    await loadIndex(f => { bar.style.width = `${Math.round(f * 80)}%`; });
  } catch (e) {
    $('#enter span').textContent = 'Could not load the data. Refresh to try again.';
    return;
  }
  bar.style.width = '90%';
  try {
    const { Universe } = await import('./universe.js');
    state.uni = new Universe($('#universe'), $('#plates'), {
      onPick: p => select(p),
      onEmpty: () => { if (!state.open) clearFocus(); },
      onTime: z => updateTimeline(z),
      onUser: () => stopJourney(),
      flat: FLAT,
    });
    window._uni = state.uni;
    window._state = state;
  } catch (e) {
    console.error(e);
    document.body.classList.add('no-webgl');
  }
  bar.style.width = '100%';
  buildTimeline(); bindUI();
  const enter = $('#enter');
  enter.disabled = false; enter.querySelector('span').textContent = 'Enter the story';
  const go = () => {
    $('#intro').classList.add('gone');
    if (!state.uni) { openDrawer(); return; }
    if (!routeFromHash()) state.uni.setTimeZ(-60);
  };
  enter.addEventListener('click', go, { once: true });
  if (/^#\/([pf]\/|[tmj](\/|$))/.test(location.hash) || !state.uni) go();
}

// ---------------------------------------------------------------- selection
function select(p, { open = false, fly = true, push = true, locate = false } = {}) {
  if (!p) return;
  if (state.view === 'time' && !open) {
    state.current = p;
    state.chrono.setFocus(p, true);
    if (push) history.replaceState(null, '', `#/t/${p.slug}`);
    return;
  }
  if (state.view === 'map' && !open) {
    state.current = p;
    state.gmap.setFocus(p, true);
    if (push) history.replaceState(null, '', '#/m');
    return;
  }
  if (state.view === 'journey' && !open) {   // selecting a person here just opens their card
    state.current = p;
    if (push) history.replaceState(null, '', '#/j');
    return openCard(p, null, false);
  }
  state.current = p;
  if (state.uni) {
    const treeOpen = !!(state.uni.famViews && state.uni.famViews.length);
    state.uni.setFocus(p);
    if (!locate || treeOpen) state.uni.openFamily(p);
    if (fly) state.uni.flyTo(p);
  }
  const now = $('#now');
  now.querySelector('.now-era').textContent = `${DB.eras[p.era].name} · ${p.role}`;
  now.querySelector('.now-name').textContent = displayName(p);
  now.classList.remove('swap'); void now.offsetWidth; now.classList.add('swap');
  prefetchAround(p);
  if (open) return openCard(p, null, push);
  if (!state.open) peek(p);
  if (push) history.replaceState(null, '', `#/f/${p.slug}`);
}
function clearFocus() {
  const u = state.uni, p = state.current;
  state.current = null;
  let refocused = false;
  if (u) {
    const hadTree = !FLAT && u.famViews && u.famViews.length;
    u.setFocus(null);
    if (hadTree && p) { u.setFocus(p); u.flyTo(p); refocused = true; }
  }
  $('#peek').hidden = true;
  history.replaceState(null, '', '#/');
  if (!refocused) {
    if (state.filter !== 'all') setFilter('all');
    const now = $('#now');
    now.querySelector('.now-era').textContent = 'In the beginning';
    now.querySelector('.now-name').textContent = 'Choose anyone to begin';
    now.classList.remove('swap'); void now.offsetWidth; now.classList.add('swap');
  }
}
function openCard(p, from, push = true) {
  state.open = true;
  $('#peek').hidden = true;
  if (!from && state.uni) from = nodeRect(p);
  openSheet($('#modal'), p, {
    from,
    onNav: (dir, target) => {
      const q = target || step(dir);
      if (q) { select(q, { open: true, push: false }); history.replaceState(null, '', `#/p/${q.slug}`); }
    },
    onClose: () => closeCard(),
  });
  if (push && !location.hash.startsWith(`#/p/${p.slug}`)) history.pushState(null, '', `#/p/${p.slug}`);
}
function closeCard() {
  if (!state.open) return;
  state.open = false;
  closeSheet($('#modal'));
  const p = state.current;
  if (state.view === 'time') { if (location.hash.startsWith('#/p/')) history.replaceState(null, '', p ? `#/t/${p.slug}` : '#/t'); return; }
  if (state.view === 'map') { if (location.hash.startsWith('#/p/')) history.replaceState(null, '', '#/m'); return; }
  if (state.view === 'journey') { if (location.hash.startsWith('#/p/')) history.replaceState(null, '', state.jrn && state.jrn.j >= 0 ? `#/j/${state.jrn.journey().id}` : '#/j'); return; }
  if (location.hash.startsWith('#/p/')) history.replaceState(null, '', p ? `#/f/${p.slug}` : '#/');
  if (p) peek(p);
}
function peekRect() { return $('#peek .gcard, #peek .pk-art')?.getBoundingClientRect(); }
function peek(p) {
  const onOpen = () => openCard(p, peekRect());
  if (FLAT) showPeekMini($('#peek'), p, { onOpen, onStep: dir => select(step(dir)), onClose: clearFocus });
  else showPeek($('#peek'), p, { onOpen });
  renderConnToggle();
}
function renderConnToggle() {
  const host = $('#peek .peek-actions');
  if (!host) return;
  host.querySelector('.conn-toggle')?.remove();
  const u = state.uni, v = u && u.famViews;
  if (!v || v.length < 2) return;
  const el = document.createElement('div');
  el.className = 'conn-toggle';
  el.innerHTML = `<button data-v="conn" class="${u.famView === 'conn' ? 'on' : ''}">✦ Connected</button><button data-v="fam" class="${u.famView === 'fam' ? 'on' : ''}">Family</button>`;
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    u.setFamilyView(b.dataset.v);
    el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  });
  host.appendChild(el);
}
function nodeRect(p) {
  const el = $(`.plate[data-i="${p.i}"]`);
  if (el) return el.getBoundingClientRect();
  return null;
}
function setView(v, p) {
  if (v === state.view) return;
  state.view = v;
  document.body.classList.toggle('chrono-on', v === 'time');
  document.body.classList.toggle('maps-on', v === 'map');
  document.body.classList.toggle('jrny-on', v === 'journey');
  $('#btn-time').setAttribute('aria-pressed', String(v === 'time'));
  $('#btn-map').setAttribute('aria-pressed', String(v === 'map'));
  $('#btn-jrn').setAttribute('aria-pressed', String(v === 'journey'));
  if (v === 'tree') {
    state.chrono && state.chrono.hide();
    state.gmap && state.gmap.hide();
    state.jrn && state.jrn.hide();
    state.uni && state.uni.sleep(false);
    if (state.current && !state.open) select(state.current);
    else history.replaceState(null, '', '#/');
    return;
  }
  stopJourney();
  $('#peek').hidden = true;
  state.uni && state.uni.sleep(true);
  if (v === 'time') {
    state.gmap && state.gmap.hide();
    state.jrn && state.jrn.hide();
    if (!state.chrono) state.chrono = new Chrono($('#chrono'), {
      onOpen: q => { state.current = q; openCard(q); },
      onTree: q => { setView('tree'); select(q); },
      onYear: y => updateTimeline(zForYear(y)),
    });
    state.chrono.show(p || state.current);
    history.replaceState(null, '', (p || state.current) ? `#/t/${(p || state.current).slug}` : '#/t');
  } else if (v === 'map') {
    state.chrono && state.chrono.hide();
    state.jrn && state.jrn.hide();
    if (!state.gmap) state.gmap = new Gmap($('#gmap'), {
      onOpen: q => { state.current = q; openCard(q); },
      onTree: q => { setView('tree'); select(q); },
      onEra: k => markEra(k),
    });
    state.gmap.show(p || state.current);
    history.replaceState(null, '', '#/m');
  } else {
    state.chrono && state.chrono.hide();
    state.gmap && state.gmap.hide();
    if (!state.jrn) state.jrn = new Journeys($('#jrny'), {
      onOpen: q => { state.current = q; openCard(q); },
      onEra: k => markEra(k),
    });
    state.jrn.show();
    if (!location.hash.startsWith('#/j')) history.replaceState(null, '', '#/j');
  }
}
function routeFromHash() {
  const t = location.hash.match(/^#\/t(?:\/(.+))?$/);
  if (t) { if (state.open) closeCard(); const p = t[1] && DB.bySlug.get(decodeURIComponent(t[1])); if (state.view !== 'time') setView('time', p); else if (p) select(p, { push: false }); return true; }
  const m2 = location.hash.match(/^#\/m(?:\/(.+))?$/);
  if (m2) {
    if (state.open) closeCard();
    if (state.view !== 'map') setView('map', state.current);
    const pl = m2[1] && state.gmap && state.gmap.data && state.gmap.data.places.find(x => x.slug === decodeURIComponent(m2[1]));
    if (pl) state.gmap.setPlace(pl, true);
    return true;
  }
  const m3 = location.hash.match(/^#\/j(?:\/(.+))?$/);
  if (m3) {
    if (state.open) closeCard();
    if (state.view !== 'journey') setView('journey');
    if (m3[1] && state.jrn && state.jrn.data) {
      const jn = state.jrn.data.journeys.find(x => x.id === decodeURIComponent(m3[1]));
      if (jn) state.jrn.select(jn.i);
    }
    return true;
  }
  if (state.view !== 'tree') setView('tree');
  const m = location.hash.match(/^#\/([pf])\/(.+)$/);
  const p = m && DB.bySlug.get(decodeURIComponent(m[2]));
  if (!p) { if (state.open) closeCard(); return false; }
  if (m[1] === 'p') { if (state.uni) state.uni.setTimeZ(p.z, true); select(p, { open: true, push: false }); }
  else { if (state.open) closeCard(); select(p, { push: false }); }
  return true;
}

// ---------------------------------------------------------------- cycling
function pool() { return DB.people.filter(p => matches(p, state.filter)); }
function step(dir) {
  const list = pool();
  if (!list.length) return null;
  const cur = state.current;
  if (cur) {
    const k = list.indexOf(cur);
    if (k >= 0) return list[(k + dir + list.length) % list.length];
    const after = dir > 0 ? list.find(p => p.i > cur.i) : [...list].reverse().find(p => p.i < cur.i);
    return after || list[dir > 0 ? 0 : list.length - 1];
  }
  const z = state.uni ? state.uni.timeZ : 0;
  return dir > 0 ? (list.find(p => p.z <= z + 70) || list[0]) : ([...list].reverse().find(p => p.z >= z - 5) || list[list.length - 1]);
}
function setFilter(f) {
  state.filter = f;
  $$('.filters button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.f === f)));
  state.uni && state.uni.setFilter(DIM_FILTERS.has(f) ? p => matches(p, f) : null);
  if (state.current && !matches(state.current, f)) {
    const q = step(1); if (q) select(q);
  } else if (!state.current && DIM_FILTERS.has(f)) {
    const q = step(1); if (q) select(q);
  }
}
function startJourney() {
  stopJourney();
  const btn = $('#btn-journey');
  btn.setAttribute('aria-pressed', 'true'); btn.querySelector('span').textContent = 'Pause';
  const go = () => { const q = step(1); if (q) select(q); };
  go();
  state.journey = setInterval(go, 4800);
}
function stopJourney() {
  if (!state.journey) return;
  clearInterval(state.journey); state.journey = null;
  const btn = $('#btn-journey');
  btn.setAttribute('aria-pressed', 'false'); btn.querySelector('span').textContent = 'Journey';
}

// ---------------------------------------------------------------- timeline
let span = 1, top = 0;
function buildTimeline() {
  top = Math.max(...DB.eras.map(e => e.z0)) + 10;
  const bottom = Math.min(...DB.eras.map(e => e.z1)) - 10;
  span = top - bottom;
  const [pos, len] = FLAT ? ['top', 'height'] : ['left', 'width'];
  $('#tl-eras').innerHTML = DB.eras.map((e, i) => {
    const l = (top - e.z0) / span * 100, w = (e.z0 - e.z1) / span * 100;
    return `<button data-era="${i}" style="position:absolute;${pos}:${l}%;${len}:${w}%;--c:${e.accent}" aria-label="Jump to ${esc(e.name)}"><span>${esc(e.name)}</span></button>`;
  }).join('');
  $('#tl-marks').innerHTML = DB.people.filter(p => p.tier >= 4).map(p => `<i class="${p.gold ? 'g' : ''}" style="${pos}:${((top - p.z) / span * 100).toFixed(2)}%"></i>`).join('');
  if (FLAT) $('#tl-track').setAttribute('aria-orientation', 'vertical');
}
let lastTl = '';
function updateTimeline(z) {
  const f = Math.min(1, Math.max(0, (top - z) / span));
  const key = f.toFixed(4);
  if (key === lastTl) return; lastTl = key;
  $('#tl-head').style[FLAT ? 'top' : 'left'] = `${f * 100}%`;
  $('#tl-track').setAttribute('aria-valuenow', Math.round(f * 1000));
  let era = DB.eras.findIndex(e => z <= e.z0 + 20 && z >= e.z1 - 20);
  if (era < 0) era = DB.eras.reduce((b, e, i) => Math.abs(e.z0 - z) < Math.abs(DB.eras[b].z0 - z) ? i : b, 0);
  const e = DB.eras[era];
  const t = Math.min(1, Math.max(0, (e.z0 - z) / (e.z0 - e.z1)));
  const y = Math.round(Math.max(e.start, -4004) + t * (e.end - Math.max(e.start, -4004)));
  $('#tl-year').textContent = era === 0 && t < .03 ? 'In the beginning' : `c. ${fmtYear(y)}`;
  $('#tl-era').textContent = e.name;
  $$('#tl-eras button').forEach((b, i) => b.classList.toggle('on', i === era));
  $('#tl-track').setAttribute('aria-valuetext', `${$('#tl-year').textContent}, ${e.name}`);
}
function eraForZ(z) {
  let era = DB.eras.findIndex(e => z <= e.z0 + 20 && z >= e.z1 - 20);
  if (era < 0) era = DB.eras.reduce((b, e, i) => Math.abs(e.z0 - z) < Math.abs(DB.eras[b].z0 - z) ? i : b, 0);
  return era;
}
function yearForZ(z) {
  const e = DB.eras[eraForZ(z)];
  const t = Math.min(1, Math.max(0, (e.z0 - z) / (e.z0 - e.z1)));
  return Math.round(Math.max(e.start, -4004) + t * (e.end - Math.max(e.start, -4004)));
}
function zForYear(y) {
  const era = DB.eras.findIndex(e => y >= e.start && y <= e.end);
  const k = era < 0 ? DB.eras.reduce((b, e, i) => Math.min(Math.abs(y - e.start), Math.abs(y - e.end)) < Math.min(Math.abs(y - DB.eras[b].start), Math.abs(y - DB.eras[b].end)) ? i : b, 0) : era;
  const e = DB.eras[k];
  const t = Math.min(1, Math.max(0, (y - Math.max(e.start, -4004)) / (e.end - Math.max(e.start, -4004))));
  return e.z0 - t * (e.z0 - e.z1);
}
function markEra(k) {   // move the shared slider's head/labels to an era (or "all")
  if (k == null || k < 0) {
    $$('#tl-eras button').forEach(b => b.classList.remove('on'));
    $('#tl-head').style[FLAT ? 'top' : 'left'] = '0%';
    $('#tl-year').textContent = 'All';
    $('#tl-era').textContent = 'places';
    return;
  }
  updateTimeline((DB.eras[k].z0 + DB.eras[k].z1) / 2);
}
function scrubTo(e, instant) {
  const r = $('#tl-track').getBoundingClientRect();
  const f = Math.min(1, Math.max(0, FLAT ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width));
  const z = top - f * span;
  if (state.view === 'map') {
    updateTimeline(z);
    const k = eraForZ(z);
    if (state.gmap && state.gmap.era !== k) state.gmap.selectEra(k);
  } else if (state.view === 'journey') {
    updateTimeline(z);
    const k = eraForZ(z);
    if (state.jrn) state.jrn.gotoEra(k);
  } else if (state.view === 'time') {
    updateTimeline(z);
    state.chrono && state.chrono.jumpToYear(yearForZ(z));
  } else state.uni && state.uni.setTimeZ(z, instant);
}
function gotoEra(k) {
  if (state.view === 'map') state.gmap && state.gmap.selectEra(k);
  else if (state.view === 'journey') state.jrn && state.jrn.gotoEra(k);
  else if (state.view === 'time') state.chrono && state.chrono.jumpToYear((DB.eras[k].start + DB.eras[k].end) / 2);
  else state.uni && state.uni.setTimeZ(DB.eras[k].z0 - 30);
}

// ---------------------------------------------------------------- search
function search(q) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const out = [];
  for (const p of DB.people) {
    const n = p.name.toLowerCase(), full = displayName(p).toLowerCase();
    let s = n === q ? 4 : n.startsWith(q) ? 3 : full.includes(q) ? 2 : p.role.toLowerCase().includes(q) ? 1 : 0;
    if (s) out.push([s * 100 + p.tier * 10 + Math.log2(1 + p.mentions), p]);
  }
  const seen = new Set(out.map(x => x[1].i));
  for (const [al, idxs] of Object.entries(DB.al)) {   // spelling variants / other names
    if (!al.includes(q) || q.length < 3) continue;
    const sc = (al === q ? 3.5 : 1.5) * 100;
    for (const i of idxs) {
      const p = DB.people[i];
      if (p && !seen.has(i)) { seen.add(i); out.push([sc + p.tier * 10 + Math.log2(1 + p.mentions), p]); }
    }
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, 14).map(x => x[1]);
}
function renderResults(list) {
  const ul = $('#results');
  ul.hidden = false;
  if (!list.length) { ul.innerHTML = '<li class="r-empty">No one by that name in scripture</li>'; return; }
  ul.innerHTML = list.map((p, k) => `<li role="option" data-i="${p.i}" aria-selected="${k === 0}">
    <span class="r-dot ${p.align === 2 ? 'divine' : p.align === 1 ? 'light' : p.align === -1 ? 'dark' : ''}"></span>
    <span class="r-txt"><b>${esc(displayName(p))}</b><small>${esc(p.role)} · c. ${esc(fmtYear(p.year))}</small></span>
    ${p.gold || p.jesus ? '<span class="r-gold">✦ Line of Jesus</span>' : ''}</li>`).join('');
}

// ---------------------------------------------------------------- browse drawer
function openDrawer() {
  const d = $('#drawer'); d.hidden = false;
  const eraIdx = state.current ? state.current.era : 0;
  $('.drawer-eras', d).innerHTML = DB.eras.map((e, i) => `<button role="tab" data-era="${i}" aria-selected="${i === eraIdx}">${esc(e.name)} <small>${e.count}</small></button>`).join('');
  renderEra(eraIdx);
}
function renderEra(i) {
  const d = $('#drawer');
  $$('.drawer-eras button', d).forEach(b => b.setAttribute('aria-selected', String(+b.dataset.era === i)));
  $('.drawer-list', d).innerHTML = DB.people.filter(p => p.era === i).map(p => `<li><button data-i="${p.i}">
    <span class="r-dot ${p.align === 2 ? 'divine' : p.align === 1 ? 'light' : p.align === -1 ? 'dark' : ''}" style="width:10px;height:10px;border-radius:50%;background:${p.gold ? '#c8a13a' : p.align === -1 ? '#2a2433' : p.align >= 1 ? '#e9cd7a' : '#c9ced8'}"></span>
    <span><b>${esc(displayName(p))}</b><small>${esc(p.role)}</small></span><span class="yr">${esc(fmtYear(p.year))}</span></button></li>`).join('');
  $('.drawer-list', d).scrollTop = 0;
}

// ---------------------------------------------------------------- wiring
function bindUI() {
  $('#prev').addEventListener('click', () => { stopJourney(); select(step(-1)); });
  $('#next').addEventListener('click', () => { stopJourney(); select(step(1)); });
  $('#now').addEventListener('click', () => state.current && openCard(state.current, peekRect()));
  $$('.filters button').forEach(b => b.addEventListener('click', () => setFilter(b.dataset.f)));
  $('#btn-journey').addEventListener('click', () => state.journey ? stopJourney() : startJourney());
  $('#btn-list').addEventListener('click', openDrawer);
  $('#btn-time').addEventListener('click', () => setView(state.view === 'time' ? 'tree' : 'time'));
  $('#btn-map').addEventListener('click', () => setView(state.view === 'map' ? 'tree' : 'map'));
  $('#btn-jrn').addEventListener('click', () => setView(state.view === 'journey' ? 'tree' : 'journey'));
  $('#btn-about').addEventListener('click', () => { $('#about').hidden = false; });
  $('#about').addEventListener('click', e => { if (e.target.id === 'about' || e.target.closest('[data-close]')) $('#about').hidden = true; });
  $('.legend-toggle').addEventListener('click', e => { const l = $('.legend'); l.classList.toggle('collapsed'); e.currentTarget.setAttribute('aria-expanded', String(!l.classList.contains('collapsed'))); });

  const d = $('#drawer');
  d.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) { d.hidden = true; return; }
    const eb = e.target.closest('[data-era]'); if (eb) { renderEra(+eb.dataset.era); return; }
    const pb = e.target.closest('[data-i]'); if (pb) { select(DB.people[+pb.dataset.i]); if (innerWidth < 860) d.hidden = true; }
  });

  // timeline scrubbing
  const track = $('#tl-track');
  let scrubbing = false;
  track.addEventListener('pointerdown', e => { scrubbing = true; track.setPointerCapture(e.pointerId); stopJourney(); const eb = e.target.closest('[data-era]'); if (!eb || FLAT) scrubTo(e, FLAT); });
  track.addEventListener('pointermove', e => { if (scrubbing) scrubTo(e, FLAT); });
  track.addEventListener('pointerup', e => {
    scrubbing = false;
    const eb = e.target.closest('[data-era]');
    if (eb && !FLAT) gotoEra(+eb.dataset.era);
  });
  track.addEventListener('keydown', e => {
    if (state.view === 'map') {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const k = (state.gmap ? state.gmap.era : -1) + (e.key === 'ArrowRight' ? 1 : -1);
        state.gmap && state.gmap.selectEra(Math.min(DB.eras.length - 1, Math.max(-1, k)));
        e.preventDefault();
      }
      return;
    }
    if (state.view === 'journey') {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const jn = state.jrn && state.jrn.journey();
        const era = jn ? jn.era : -1;
        state.jrn && state.jrn.gotoEra(Math.min(DB.eras.length - 1, Math.max(0, era + (e.key === 'ArrowRight' ? 1 : -1))));
        e.preventDefault();
      }
      return;
    }
    if (state.view === 'time') {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { state.chrono && state.chrono.nudge(e.key === 'ArrowRight' ? 1 : -1); e.preventDefault(); }
      return;
    }
    if (!state.uni) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { state.uni.moveTime(60); e.preventDefault(); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { state.uni.moveTime(-60); e.preventDefault(); }
  });

  // search
  const q = $('#q'), ul = $('#results');
  let results = [], sel = 0;
  q.addEventListener('input', () => { results = search(q.value); sel = 0; if (q.value.trim()) renderResults(results); else ul.hidden = true; });
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % Math.max(1, results.length);
      $$('li', ul).forEach((li, k) => li.setAttribute('aria-selected', String(k === sel)));
    } else if (e.key === 'Enter' && results[sel]) { pick(results[sel]); }
    else if (e.key === 'Escape') { q.blur(); ul.hidden = true; }
  });
  q.addEventListener('blur', () => setTimeout(() => { ul.hidden = true; }, 160));
  q.addEventListener('focus', () => { if (q.value.trim()) renderResults(results); });
  ul.addEventListener('mousedown', e => { const li = e.target.closest('[data-i]'); if (li) pick(DB.people[+li.dataset.i]); });
  function pick(p) { stopJourney(); ul.hidden = true; q.value = ''; q.blur(); if (state.uni && state.view === 'tree') state.uni.setTimeZ(p.z); select(p, { locate: true }); }

  addEventListener('keydown', e => {
    if (e.target.matches('input, textarea')) return;
    if (e.key === '/') { e.preventDefault(); q.focus(); return; }
    if (e.key === 'Escape') {
      if (!$('#about').hidden) $('#about').hidden = true;
      else if (state.open) closeCard();
      else if (!d.hidden) d.hidden = true;
      else if (state.view === 'time') state.chrono.clear();
      else if (state.view === 'map') state.gmap.clear();
      else if (state.view === 'journey') state.jrn.clear();
      else clearFocus();
      return;
    }
    if (state.open) {
      if (e.key === 'ArrowRight') { const q2 = step(1); if (q2) { select(q2, { open: true, push: false }); history.replaceState(null, '', `#/p/${q2.slug}`); } }
      if (e.key === 'ArrowLeft') { const q2 = step(-1); if (q2) { select(q2, { open: true, push: false }); history.replaceState(null, '', `#/p/${q2.slug}`); } }
      return;
    }
    if (e.key === 'ArrowRight') { stopJourney(); select(step(1)); }
    else if (e.key === 'ArrowLeft') { stopJourney(); select(step(-1)); }
    else if (e.key === 'ArrowDown' && state.uni) { state.uni.moveTime(40); }
    else if (e.key === 'ArrowUp' && state.uni) { state.uni.moveTime(-40); }
    else if (e.key === 'Enter' && state.current) { openCard(state.current); }
    else if (e.key === ' ' && e.target === document.body) { e.preventDefault(); state.journey ? stopJourney() : startJourney(); }
  });
  addEventListener('popstate', routeFromHash);
}
