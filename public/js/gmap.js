// Map view: every named place in scripture on a stylised basemap (Natural Earth
// geography via Biblia Chronos, MIT). Dots size by mentions, colour by kind.
import { DB, esc, displayName, refLink } from './data.js';

const F_LB = '600 13px "Cormorant Garamond", Georgia, serif';
const F_LB2 = '600 11px "Cormorant Garamond", Georgia, serif';
const TC = { City: '#a8852c', Region: '#7d9b6a', Water: '#5b86a8', Mountain: '#8a7355', Landmark: '#7a5a8a', Island: '#4f9a94', Valley: '#8f9455', Path: '#a4553a' };
const TNAME = { City: 'city', Region: 'region', Water: 'water', Mountain: 'mountain', Landmark: 'landmark', Island: 'island', Valley: 'valley', Path: 'route' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Gmap {
  constructor(host, hooks) {
    this.host = host; this.hooks = hooks;
    this.canvas = host.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.pop = host.querySelector('.ch-pop');
    this.eraBar = host.querySelector('.gm-eras');
    this.active = false; this.data = null;
    this.focus = null; this.place = null; this.era = -1;
    this.s = 1; this.ox = 0; this.oy = 0;
    this.bind();
  }

  async load() {
    if (this.data) return this.data;
    this.loading = this.loading || Promise.all([
      fetch('data/places.json').then(r => r.json()),
      fetch('assets/basemap.svg').then(r => r.text()),
      document.fonts ? document.fonts.load(F_LB, 'Jerusalem').catch(() => {}) : null,
    ]).then(([raw, svg]) => {
      const places = raw.p.map(([slug, name, type, vc, era, x, y, born, died, ref]) =>
        ({ slug, name, type, vc, era, x, y, born, died, ref }));
      const personPlaces = new Map();   // person idx -> [[placeIdx, 'born'|'died']]
      const link = (i, n, k) => { if (!personPlaces.has(i)) personPlaces.set(i, []); personPlaces.get(i).push([n, k]); };
      places.forEach((pl, n) => {
        pl.n = n;
        for (const i of pl.born) link(i, n, 'born');
        for (const i of pl.died) if (!pl.born.includes(i)) link(i, n, 'died');
      });
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      const layers = [...doc.querySelectorAll('rect,path')].map(el => ({
        d: el.getAttribute('d'), fill: el.getAttribute('fill'), stroke: el.getAttribute('stroke'), sw: +(el.getAttribute('stroke-width') || 0),
        rect: el.tagName === 'rect' ? [0, 0, +el.getAttribute('width'), +el.getAttribute('height')] : null,
      }));
      for (const l of layers) if (l.d) l.p2d = new Path2D(l.d);
      this.data = { places, personPlaces, layers, w: raw.w, h: raw.h };
      return this.data;
    });
    return this.loading;
  }

  // ------------------------------------------------------------ show / hide
  async show(p) {
    this.active = true; this.host.hidden = false;
    this.resize();
    await this.load();
    if (!this._framed) { this._framed = true; this.fit(); }
    this.syncEraBar();
    const ms = location.hash.match(/^#\/m\/(.+)$/);
    const pl = ms && this.data.places.find(x => x.slug === decodeURIComponent(ms[1]));
    if (pl) return this.setPlace(pl, true);
    if (p) this.setFocus(p, true); else this.draw();
  }
  hide() { this.active = false; this.host.hidden = true; this.closePop(); }
  fit() {
    const top = this.top || 74;
    this.s = Math.min((this.W - 30) / this.data.w, (this.H - top - 60) / this.data.h);
    this.ox = (this.W - this.data.w * this.s) / 2;
    this.oy = top + (this.H - top - 50 - this.data.h * this.s) / 2;
    this.draw();
  }
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    this.W = W; this.H = H; this.dpr = dpr;
    this.canvas.width = W * dpr; this.canvas.height = H * dpr;
    this.canvas.style.width = W + 'px'; this.canvas.style.height = H + 'px';
    this.top = W < 761 ? 64 : 74;
    this.draw();
  }

  // ------------------------------------------------------------ coordinates
  X(x) { return x * this.s + this.ox; }
  Y(y) { return y * this.s + this.oy; }
  clampView() {
    const minS = Math.min(this.W / this.data.w, this.H / this.data.h) * 0.8;
    this.s = clamp(this.s, minS, 14);
    const mw = this.data.w * this.s, mh = this.data.h * this.s;
    const pad = 80;
    this.ox = mw + pad >= this.W ? clamp(this.ox, this.W - mw - pad, pad) : (this.W - mw) / 2;
    this.oy = mh + pad >= this.H - this.top ? clamp(this.oy, this.H - mh - pad, this.top + pad / 2) : this.top + (this.H - this.top - mh) / 2;
  }
  zoomAt(x, y, f) {
    const wx = (x - this.ox) / this.s, wy = (y - this.oy) / this.s;
    this.s *= f; this.clampView();
    this.ox = x - wx * this.s; this.oy = y - wy * this.s;
    this.clampView(); this.draw();
  }

  // ------------------------------------------------------------ drawing
  draw() {
    if (!this.active || !this.data) return;
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.render(); });
  }
  render() {
    const c = this.ctx, W = this.W, H = this.H, d = this.data, s = this.s;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, W, H);

    // basemap (vector paths, crisp at any zoom)
    const bx = this.ox, by = this.oy, bw = d.w * s, bh = d.h * s;
    c.fillStyle = '#faf6ec';
    c.fillRect(0, 0, W, H);
    c.save();
    c.translate(bx, by); c.scale(s, s);
    for (const l of d.layers) {
      if (l.rect) { if (l.fill) { c.fillStyle = l.fill; c.fillRect(...l.rect); } continue; }
      if (l.fill && l.fill !== 'none') { c.fillStyle = l.fill; c.fill(l.p2d); }
      if (l.stroke) { c.strokeStyle = l.stroke; c.lineWidth = l.sw || 1; c.stroke(l.p2d); }
    }
    c.restore();
    c.strokeStyle = 'rgba(150, 132, 100, .4)'; c.lineWidth = 1;
    c.strokeRect(bx + .5, by + .5, bw, bh);

    // focus person's life-line (birth -> death)
    const focusSet = new Set();
    if (this.focus && d.personPlaces.has(this.focus.i)) {
      const mine = d.personPlaces.get(this.focus.i);
      mine.forEach(([n]) => focusSet.add(n));
      const pts = mine.map(([n]) => d.places[n]);
      if (pts.length > 1) {
        const a = pts[0], b = pts[pts.length - 1];
        const ax = this.X(a.x), ay = this.Y(a.y), bxx = this.X(b.x), byy = this.Y(b.y);
        c.strokeStyle = 'rgba(195, 154, 46, .75)'; c.lineWidth = 1.6; c.setLineDash([5, 4]);
        c.beginPath(); c.moveTo(ax, ay);
        c.quadraticCurveTo((ax + bxx) / 2, Math.min(ay, byy) - Math.hypot(bxx - ax, byy - ay) * 0.22 - 14, bxx, byy);
        c.stroke(); c.setLineDash([]);
      }
    }

    // places
    const eraOn = this.era >= 0;
    const labelV = 60 * Math.pow(0.85 / s, 1.35);         // fewer labels zoomed out
    const placed = [];
    this.hits = [];
    const order = d.places.slice().sort((a, b) => (focusSet.has(b.n) - focusSet.has(a.n)) || b.vc - a.vc || (a.era === this.era) - (b.era === this.era));
    const visible = p => { const x = this.X(p.x), y = this.Y(p.y); return x > -30 && x < W + 30 && y > -30 && y < H + 30; };
    for (const p of order) {
      if (!visible(p)) continue;
      const x = this.X(p.x), y = this.Y(p.y);
      const dimEra = eraOn && p.era !== this.era;
      const dimFo = this.focus && focusSet.size && !focusSet.has(p.n);
      const alpha = dimEra ? 0.1 : dimFo ? 0.28 : 1;
      const r = clamp((1.5 + Math.sqrt(p.vc) * 0.17) * Math.sqrt(s), 1.4, 11);
      const isPlace = this.place === p, isFocus = focusSet.has(p.n);
      c.globalAlpha = alpha;
      c.beginPath(); c.arc(x, y, r, 0, 7);
      c.fillStyle = isPlace ? '#8e2f1c' : TC[p.type] || '#67707e';
      c.fill();
      if (isFocus || isPlace) {
        c.beginPath(); c.arc(x, y, r + 3, 0, 7);
        c.strokeStyle = isPlace ? '#8e2f1c' : 'rgba(195, 154, 46, .9)'; c.lineWidth = 1.6; c.stroke();
      }
      this.hits.push({ p, x, y, r: Math.max(r + 5, 9) });
      // label
      if (alpha === 1 && (isFocus || isPlace || p.vc >= labelV)) {
        const f = p.vc >= 200 || isFocus || isPlace ? F_LB : F_LB2;
        c.font = f;
        const lw = c.measureText(p.name).width;
        const rect = [x + r + 3, y - 9, x + r + 3 + lw + 2, y + 8];
        const clash = placed.some(q => rect[0] < q[2] && rect[2] > q[0] && rect[1] < q[3] && rect[3] > q[1]);
        if (!clash || isFocus || isPlace) {
          placed.push(rect);
          c.lineWidth = 3; c.strokeStyle = 'rgba(248, 244, 234, .85)'; c.lineJoin = 'round';
          c.strokeText(p.name, x + r + 4, y + 4);
          c.fillStyle = '#4d4433';
          c.fillText(p.name, x + r + 4, y + 4);
        }
      }
      c.globalAlpha = 1;
    }
    this.eraBar && this.eraBar.classList.toggle('on', eraOn);
  }

  // ------------------------------------------------------------ focus + pop
  setFocus(p, fly) {
    this.focus = p; this.place = null; this.closePop();
    if (!p || !this.data) { this.draw(); return; }
    const mine = this.data.personPlaces.get(p.i) || [];
    if (fly && mine.length) {
      const pl = this.data.places[mine[0][0]];
      this.ox = this.W / 2 - pl.x * this.s; this.oy = (this.H + this.top) / 2 - pl.y * this.s;
      this.clampView();
    }
    this.draw();
  }
  setPlace(pl, fly) {
    this.place = pl; this.closePop();
    if (fly) {
      if (this.s < 2.2) this.zoomAt(this.X(pl.x), this.Y(pl.y), 2.2 / this.s);
      this.ox = this.W / 2 - pl.x * this.s; this.oy = (this.H + this.top) / 2 - pl.y * this.s;
      this.clampView();
    }
    this.draw();
    this.showPop(pl);
  }
  clear() { this.place = null; this.focus = null; this.era = -1; this.closePop(); this.draw(); this.syncEraBar(); }
  closePop() { this.pop.hidden = true; }
  showPop(pl) {
    const born = pl.born.map(i => DB.people[i]).filter(Boolean);
    const died = pl.died.filter(i => !pl.born.includes(i)).map(i => DB.people[i]).filter(Boolean);
    const era = DB.eras[pl.era];
    const row = (k, list) => list.length ? `<div class="ch-row"><span>${k}</span>${list.map(q => `<button data-p="${q.i}">${esc(displayName(q))}</button>`).join('')}</div>` : '';
    this.pop.innerHTML = `
      <button class="x" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <span class="ch-kick">${esc(TNAME[pl.type] || 'place')} · ${esc(era ? era.name : '')}</span>
      <h3>${esc(pl.name)}</h3>
      <p class="ch-when">Mentioned in <b>${pl.vc}</b> verse${pl.vc === 1 ? '' : 's'}${pl.ref ? ' · first: ' + refLink(pl.ref) : ''}</p>
      ${row('Born here', born)}${row('Died here', died)}
      <div class="ch-act"><button data-people>See everyone here</button></div>`;
    this.pop.hidden = false;
    const x = this.X(pl.x), y = this.Y(pl.y);
    const ph = this.pop.offsetHeight || 220;
    this.pop.style.left = clamp(x + 16, 8, Math.max(8, innerWidth - this.pop.offsetWidth - 8)) + 'px';
    this.pop.style.top = clamp(y - 40, this.top + 4, Math.max(this.top + 4, innerHeight - ph - 50)) + 'px';
  }

  syncEraBar() {
    if (!this.eraBar) return;
    this.eraBar.innerHTML = DB.eras.map((e, k) =>
      `<button data-era="${k}" class="${k === this.era ? 'on' : ''}">${esc(e.name)}</button>`).join('');
  }

  // ------------------------------------------------------------ input
  bind() {
    const c = this.canvas;
    let drag = null, moved = 0;
    const touches = new Map(); let pinchD = 0;
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, [e.clientX, e.clientY]);
        if (touches.size === 2) { pinchD = Math.hypot(...[...touches.values()].reduce((a, b) => [a[0] - b[0], a[1] - b[1]])); drag = null; return; }
      }
      drag = { x: e.clientX, y: e.clientY, ox: this.ox, oy: this.oy };
      moved = 0;
      c.style.cursor = 'grabbing';
    });
    c.addEventListener('pointermove', e => {
      if (touches.has(e.pointerId)) {
        touches.set(e.pointerId, [e.clientX, e.clientY]);
        if (touches.size === 2) {
          const a = [...touches.values()];
          const d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]);
          if (pinchD) this.zoomAt((a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, d / pinchD);
          pinchD = d;
        }
        return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      moved = Math.max(moved, Math.hypot(dx, dy));
      this.ox = drag.ox + dx; this.oy = drag.oy + dy;
      this.clampView(); this.draw();
    });
    const up = e => {
      c.style.cursor = 'grab';
      if (touches.has(e.pointerId)) { touches.delete(e.pointerId); pinchD = 0; return; }
      if (!drag) return;
      drag = null;
      if (moved < 6) {
        const h = this.hits && this.hits.find(h => Math.hypot(e.clientX - h.x, e.clientY - h.y) <= h.r);
        if (h) this.setPlace(h.p, false);
        else { this.place = null; this.closePop(); this.draw(); }
      }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => {
      e.preventDefault();
      this.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)));
    }, { passive: false });
    this.host.querySelector('.ch-zoom').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      this.zoomAt(this.W / 2, (this.H + this.top) / 2, b.dataset.z === 'in' ? 1.5 : 1 / 1.5);
    });
    this.eraBar.addEventListener('click', e => {
      const b = e.target.closest('[data-era]'); if (!b) return;
      const k = +b.dataset.era;
      this.era = this.era === k ? -1 : k;
      this.eraBar.querySelectorAll('button').forEach(x => x.classList.toggle('on', +x.dataset.era === this.era));
      this.draw();
    });
    this.pop.addEventListener('click', e => {
      if (e.target.closest('.x')) return this.closePop();
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.p) return this.hooks.onOpen(DB.people[+b.dataset.p]);
      if (b.dataset.people != null && this.place) {
        const set = new Set([...this.place.born, ...this.place.died]);
        const ppl = DB.people.filter(q => set.has(q.i));
        this.pop.insertAdjacentHTML('beforeend', `<div class="ch-row">${ppl.map(q => `<button data-p="${q.i}">${esc(displayName(q))}</button>`).join('') || '<em>No linked people</em>'}</div>`);
        b.remove();
      }
    });
  }
}
