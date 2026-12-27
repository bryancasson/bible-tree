// Map view: every named place in scripture on a stylised basemap (Natural Earth
// geography via Biblia Chronos, MIT). Eras are editorial chapters — curated key
// places, named journeys and lede text — modelled on Biblia Chronos's StoryMap.
import { DB, esc, fmtYear, displayName, refLink } from './data.js';

const F_LB = '600 15px "Cormorant Garamond", Georgia, serif';   // key-place labels
const F_LB2 = '12px Inter, system-ui, sans-serif';               // era-place labels
const TC = { City: '#a8852c', Region: '#7d9b6a', Water: '#5b86a8', Mountain: '#8a7355', Landmark: '#7a5a8a', Island: '#4f9a94', Valley: '#8f9455', Path: '#a4553a' };
const TNAME = { City: 'city', Region: 'region', Water: 'water', Mountain: 'mountain', Landmark: 'landmark', Island: 'island', Valley: 'valley', Path: 'route' };
const INK = '#4d4433';
const JOURNEY = '#b3893a';            // dashed gold for journeys
const RAD = [5.5, 3, 1.9];            // key / era / other — constant screen px
const MAX_LB = 60;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Gmap {
  constructor(host, hooks) {
    this.host = host; this.hooks = hooks;
    this.canvas = host.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.pop = host.querySelector('.ch-pop');
    this.panel = host.querySelector('.gm-panel');
    this.eraBar = host.querySelector('.gm-eras');
    this.tip = document.createElement('div');
    this.tip.className = 'gm-tip'; this.tip.hidden = true;
    host.appendChild(this.tip);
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
      const places = raw.p.map(([slug, name, type, vc, era, x, y, born, died, ref, eas]) =>
        ({ slug, name, type, vc, era, x, y, born, died, ref, eas: eas || [era] }));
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
      const att = places.filter(p => p.vc >= 3);
      const xs = att.map(p => p.x).sort((a, b) => a - b), ys = att.map(p => p.y).sort((a, b) => a - b);
      const q = (a, f) => a[Math.floor(a.length * f)];
      const core = [q(xs, 0.02), q(ys, 0.02), q(xs, 0.98), q(ys, 0.98)];
      this.data = { places, personPlaces, layers, w: raw.w, h: raw.h, ev: raw.ev || {}, ch: raw.ch || {}, core };
      return this.data;
    });
    return this.loading;
  }

  chapter() { return this.era >= 0 ? (this.data.ch[this.era] || {}) : null; }

  // ------------------------------------------------------------ show / hide
  async show(p) {
    this.active = true; this.host.hidden = false;
    this.resize();
    await this.load();
    this.renderPanel();
    if (!this._framed) { this._framed = true; this.fit(); } else this.draw();
    this.syncEraBar();
    const ms = location.hash.match(/^#\/m\/(.+)$/);
    const pl = ms && this.data.places.find(x => x.slug === decodeURIComponent(ms[1]));
    if (pl) return this.setPlace(pl, true);
    if (p) this.setFocus(p, true); else this.draw();
  }
  hide() { this.active = false; this.host.hidden = true; this.closePop(); this.tip.hidden = true; this._stopMarch(); }

  // Map content frames inside the "stage" — the viewport minus the panel column
  // (desktop) or the bottom sheet (mobile). Cached; invalidated on resize/panel.
  stage() {
    if (this._stage) return this._stage;
    const mob = this.W < 761;
    if (mob) {
      const ph = this.panel && !this.panel.hidden ? Math.min(this.panel.offsetHeight + 26, this.H * 0.52) : this.H * 0.3;
      this._stage = [24, this.top + 20, this.W - 24, this.H - ph];
      return this._stage;
    }
    const pw = this.panel && !this.panel.hidden ? Math.min(this.panel.offsetWidth - 60, this.W * 0.46) : 0;
    this._stage = [pw + 30, this.top + 30, this.W - 40, this.H - 80];
    return this._stage;
  }
  boxFit(x0, y0, x1, y1) {
    const pad = Math.max((x1 - x0), (y1 - y0)) * 0.14 + 40;
    const [l, t, r, b] = this.stage();
    return { s: Math.min((r - l) / (x1 - x0 + pad * 2), (b - t) / (y1 - y0 + pad * 2)), x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
  }
  applyBox(b) {
    const [l, t, r, bt] = this.stage();
    this.s = b.s;
    this.ox = l + (r - l - (b.x1 - b.x0) * this.s) / 2 - b.x0 * this.s;
    this.oy = t + (bt - t - (b.y1 - b.y0) * this.s) / 2 - b.y0 * this.s;
    this.clampView();
  }
  boxTo(b) {
    const [l, t, r, bt] = this.stage();
    return { s: b.s, ox: l + (r - l - (b.x1 - b.x0) * b.s) / 2 - b.x0 * b.s, oy: t + (bt - t - (b.y1 - b.y0) * b.s) / 2 - b.y0 * b.s };
  }
  coreBox() {   // the biblical heartland: dense region, far outliers trimmed
    if (!this.data) return { s: this.s, x0: 0, y0: 0, x1: 1, y1: 1 };
    return this.boxFit(...this.data.core);
  }
  eraBox(k) {   // frame the chapter's key places + journey waypoints
    const ch = this.data.ch[k];
    const d = this.data;
    let pts = [];
    if (ch) {
      pts = [...(ch.key || []), ...(ch.journeys || []).flatMap(j => j[1])].map(n => d.places[n]).filter(Boolean);
    }
    if (pts.length < 2) pts = d.places.filter(p => p.eas.includes(k));
    if (!pts.length) return this.coreBox();
    return this.boxFit(Math.min(...pts.map(p => p.x)), Math.min(...pts.map(p => p.y)),
                       Math.max(...pts.map(p => p.x)), Math.max(...pts.map(p => p.y)));
  }
  fit() {
    this.applyBox(this.coreBox());
    this.draw();
  }
  flyTo(b, ms = 700) {
    const t0 = performance.now(), s0 = this.s, ox0 = this.ox, oy0 = this.oy;
    const tgt = this.boxTo(b);
    if (this._fly) cancelAnimationFrame(this._fly);
    const land = () => { this.s = tgt.s; this.ox = tgt.ox; this.oy = tgt.oy; this.clampView(); this.render(); };
    const step = t => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      this.s = s0 + (tgt.s - s0) * e; this.ox = ox0 + (tgt.ox - ox0) * e; this.oy = oy0 + (tgt.oy - oy0) * e;
      this.render();
      if (k < 1) this._fly = requestAnimationFrame(step);
    };
    this._fly = requestAnimationFrame(step);
    clearTimeout(this._flyT); this._flyT = setTimeout(land, ms + 80);
  }
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    this.W = W; this.H = H; this.dpr = dpr;
    this.canvas.width = W * dpr; this.canvas.height = H * dpr;
    this.canvas.style.width = W + 'px'; this.canvas.style.height = H + 'px';
    this.top = W < 761 ? 64 : 74;
    this._stage = null;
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
    c.fillStyle = '#faf6ec'; c.fillRect(0, 0, W, H);

    // basemap (vector paths; strokes stay hairline-thin at any zoom)
    const bx = this.ox, by = this.oy, bw = d.w * s, bh = d.h * s;
    c.save();
    c.translate(bx, by); c.scale(s, s);
    for (const l of d.layers) {
      if (l.rect) { if (l.fill) { c.fillStyle = l.fill; c.fillRect(...l.rect); } continue; }
      if (l.fill && l.fill !== 'none') { c.fillStyle = l.fill; c.fill(l.p2d); }
      if (l.stroke) { c.strokeStyle = l.stroke; c.lineWidth = Math.max(0.4, (l.sw || 1) / s); c.stroke(l.p2d); }
    }
    c.restore();

    const eraOn = this.era >= 0;
    const accent = eraOn ? (DB.eras[this.era] || {}).accent || '#a4553a' : null;
    const ch = eraOn ? d.ch[this.era] || {} : {};
    const keySet = new Set(ch.key || []);
    const jSet = new Set((ch.journeys || []).flatMap(j => j[1]));
    for (const n of jSet) keySet.add(n);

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

    // era journeys — dashed gold, draw-once reveal then gentle flow
    if (eraOn && (ch.journeys || []).length) {
      const now = performance.now();
      const prog = Math.min(1, (now - (this._eraAt || now)) / 1600);
      c.strokeStyle = JOURNEY; c.globalAlpha = 0.85; c.lineWidth = 2.1;
      c.lineCap = 'round'; c.lineJoin = 'round';
      c.setLineDash([7, 7]); c.lineDashOffset = -((now / 90) % 14);
      for (const [, pts] of ch.journeys) {
        const xy = pts.map(n => d.places[n]).filter(Boolean).map(p => [this.X(p.x), this.Y(p.y)]);
        if (xy.length < 2) continue;
        let total = 0;
        const seg = [];
        for (let i = 1; i < xy.length; i++) {
          const dl = Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]);
          seg.push(dl); total += dl;
        }
        if (!total) continue;
        let rem = prog * total;
        c.beginPath(); c.moveTo(xy[0][0], xy[0][1]);
        for (let i = 1; i < xy.length; i++) {
          const dl = seg[i - 1]; if (rem <= 0) break;
          const f = Math.min(1, rem / dl);
          c.lineTo(xy[i - 1][0] + (xy[i][0] - xy[i - 1][0]) * f, xy[i - 1][1] + (xy[i][1] - xy[i - 1][1]) * f);
          rem -= dl;
        }
        c.stroke();
        // journey waypoint ticks
        c.setLineDash([]);
        c.fillStyle = JOURNEY;
        for (const [qx, qy] of xy.slice(0, Math.ceil(xy.length * prog))) { c.beginPath(); c.arc(qx, qy, 1.6, 0, 7); c.fill(); }
        c.setLineDash([7, 7]);
      }
      c.setLineDash([]); c.lineDashOffset = 0; c.globalAlpha = 1; c.lineCap = 'butt';
    }

    // tiered dots: 0 key places (glow + accent), 1 era members (accent), 2 faint
    const [sl, st, sr, sb] = this.stage();
    const panelBox = this.W < 761
      ? [0, sb, W, H]
      : [0, 0, sl - 10, H];
    this.hits = [];
    const placed = [];
    let labeled = 0;
    const tierOf = p => eraOn ? (keySet.has(p.n) ? 0 : p.eas.includes(this.era) ? 1 : 2) : 1;
    const order = d.places.slice().sort((a, b) => tierOf(a) - tierOf(b) || b.vc - a.vc);
    const visible = p => { const x = this.X(p.x), y = this.Y(p.y); return x > -30 && x < W + 30 && y > -30 && y < H + 30; };
    for (const p of order) {
      if (!visible(p)) continue;
      const x = this.X(p.x), y = this.Y(p.y);
      const tier = tierOf(p);
      const isPlace = this.place === p, isFocus = focusSet.has(p.n);
      const dimFo = this.focus && focusSet.size && !focusSet.has(p.n);
      const alpha = dimFo && tier === 2 ? 0.1 : dimFo ? 0.3 : tier === 2 ? (eraOn ? 0.35 : 1) : 1;
      const r = tier === 0 ? RAD[0] : !eraOn ? clamp((1.5 + Math.sqrt(p.vc) * 0.17) * Math.sqrt(s), 1.4, 11) : RAD[tier];
      c.globalAlpha = alpha;
      if (tier === 0) {
        c.beginPath(); c.arc(x, y, r + 4.5, 0, 7);
        c.strokeStyle = accent; c.globalAlpha = alpha * 0.45; c.lineWidth = 1.5; c.stroke();
        c.globalAlpha = alpha;
      }
      c.beginPath(); c.arc(x, y, r, 0, 7);
      c.fillStyle = isPlace ? '#8e2f1c' : eraOn ? (tier === 2 ? INK : accent) : TC[p.type] || '#67707e';
      c.fill();
      if (isFocus || isPlace) {
        c.beginPath(); c.arc(x, y, r + 3, 0, 7);
        c.strokeStyle = isPlace ? '#8e2f1c' : 'rgba(195, 154, 46, .9)'; c.lineWidth = 1.6; c.stroke();
      }
      this.hits.push({ p, x, y, r: Math.max(r + 5, 9), tier });
      // labels: busiest first, skip collisions and the panel/sheet area
      const wantLb = eraOn ? tier < 2 : p.vc >= 60 * Math.pow(0.85 / s, 1.35) || isFocus || isPlace;
      if (wantLb && labeled < MAX_LB) {
        c.font = (eraOn && tier === 0) || isFocus || isPlace ? F_LB : F_LB2;
        const lw = c.measureText(p.name).width;
        const rect = [x + r + 3, y - 9, x + r + 3 + lw + 4, y + 8];
        const onPanel = rect[0] < panelBox[2] && rect[2] > panelBox[0] && rect[1] < panelBox[3] && rect[3] > panelBox[1];
        const clash = placed.some(q => rect[0] < q[2] && rect[2] > q[0] && rect[1] < q[3] && rect[3] > q[1]);
        if ((!clash && !onPanel) || isFocus || isPlace) {
          placed.push(rect); labeled++;
          c.lineWidth = 3; c.strokeStyle = 'rgba(248, 244, 234, .85)'; c.lineJoin = 'round';
          c.strokeText(p.name, x + r + 4, y + 4);
          c.fillStyle = eraOn && tier === 0 ? accent : INK;
          c.fillText(p.name, x + r + 4, y + 4);
        }
      }
      c.globalAlpha = 1;
    }

    // feather the map's edges into the page — no visible border, ever
    const FD = Math.min(bw, bh) * 0.14;
    const bg = '#faf6ec', tr = 'rgba(250,246,236,0)';
    const grad = (x0, y0, x1, y1, rx, ry, rw, rh) => {
      const g = c.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, bg); g.addColorStop(1, tr);
      c.fillStyle = g; c.fillRect(rx, ry, rw, rh);
    };
    grad(bx, by, bx, by + FD, bx, by, bw, FD);
    grad(bx, by + bh, bx, by + bh - FD, bx, by + bh - FD, bw, FD);
    grad(bx, by, bx + FD, by, bx, by, FD, bh);
    grad(bx + bw, by, bx + bw - FD, by, bx + bw - FD, by, FD, bh);
    this.eraBar && this.eraBar.classList.toggle('on', eraOn);
  }

  // ------------------------------------------------------------ focus + pop
  setFocus(p, fly) {
    this.focus = p; this.place = null; this.closePop();
    if (!p || !this.data) { this.draw(); return; }
    const mine = this.data.personPlaces.get(p.i) || [];
    if (fly && mine.length) {
      const pl = this.data.places[mine[0][0]];
      const [l, t, r, b] = this.stage();
      this.ox = (l + r) / 2 - pl.x * this.s; this.oy = (t + b) / 2 - pl.y * this.s;
      this.clampView();
    }
    this.draw();
  }
  setPlace(pl, fly) {
    this.place = pl; this.closePop();
    if (fly) {
      if (this.s < 2.2) this.zoomAt(this.X(pl.x), this.Y(pl.y), 2.2 / this.s);
      const [l, t, r, b] = this.stage();
      this.ox = (l + r) / 2 - pl.x * this.s; this.oy = (t + b) / 2 - pl.y * this.s;
      this.clampView();
    }
    this.draw();
    this.showPop(pl);
  }
  clear() { this.place = null; this.focus = null; this.era = -1; this.closePop(); this.flyTo(this.coreBox()); this.renderPanel(); this.syncEraBar(); }

  selectEra(k) {
    if (!this.data) return;
    this.era = k; this._eraAt = performance.now();
    this.place = null; this.focus = null; this.closePop();
    this.renderPanel();
    this.flyTo(k < 0 ? this.coreBox() : this.eraBox(k));
    if (k >= 0) this._startMarch(); else this._stopMarch();
    this.syncEraBar(); this.draw();
  }
  _startMarch() {
    this._stopMarch();
    const loop = () => { if (this.era < 0 || !this.active) return; this.render(); this._march = requestAnimationFrame(loop); };
    this._march = requestAnimationFrame(loop);
  }
  _stopMarch() { if (this._march) { cancelAnimationFrame(this._march); this._march = 0; } }

  renderPanel() {
    if (!this.panel) return;
    this.panel.hidden = false;
    this._stage = null;
    const eraSpan = e => e.start < 0 && e.end < 0 ? `${-e.start}–${-e.end} BC` : e.start < 0 ? `${-e.start} BC – AD ${Math.max(1, e.end)}` : `AD ${Math.max(1, e.start)}–${e.end}`;
    if (this.era < 0) {   // overview lede
      this.panel.innerHTML = `
        <span class="ch-kick">The story's stage</span>
        <h3>Every named place</h3>
        <p class="gm-lede">From Eden's rivers to the Rome of Paul — ${this.data ? this.data.places.length.toLocaleString() : '…'} places scripture names, drawn where they sit on the earth. Dots size by how often a place appears; colour tells its kind.</p>
        <p class="gm-note">Choose an era below to walk its chapter — key places glow, and journeys trace the road.</p>
        <div class="gm-turn"><span></span><button data-go="0">Begin · ${esc(DB.eras[0].name)} →</button></div>`;
      return;
    }
    const k = this.era, e = DB.eras[k], ch = this.data.ch[k] || {};
    const moms = (this.data.ev[k] || []).slice(0, 6).sort((a, b) => a[1] - b[1]);
    const ppl = (ch.people || []).map(i => DB.people[i]).filter(Boolean);
    const nPl = this.data.places.filter(p => p.eas.includes(k)).length;
    const journeys = (ch.journeys || []).map(([n]) => n);
    this.panel.innerHTML = `
      <button class="x" aria-label="Back to all places"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <span class="ch-kick">Era · ${eraSpan(e)}</span>
      <h3>${esc(e.name)}</h3>
      ${ch.lede ? `<p class="gm-lede">${esc(ch.lede)}</p>` : ''}
      <p class="ch-when"><i>${nPl} places on the map</i></p>
      ${moms.length ? `<div class="gm-sec"><span>Key moments</span>${moms.map(([t, y, ref]) => `<div class="gm-mom"><b>${esc(fmtYear(y))}</b> ${ref ? refLink(ref, t) : esc(t)}</div>`).join('')}</div>` : ''}
      ${ppl.length ? `<div class="gm-sec"><span>Who's here</span><div class="gm-ppl">${ppl.map(q => `<button data-p="${q.i}"><b>${esc((displayName(q) || '?')[0])}</b>${esc(displayName(q))}</button>`).join('')}</div></div>` : ''}
      <div class="gm-sec gm-legend">
        <div class="gm-lg"><i class="gm-lg-dot" style="background:${esc(e.accent || '#a4553a')}"></i> Places of this era glow${keyLen(ch) ? ' · larger dots mark the chapter' : ''}</div>
        ${journeys.map(n => `<div class="gm-lg"><i class="gm-lg-dash"></i> ${esc(n)}</div>`).join('')}
      </div>
      <div class="gm-turn">
        ${k > 0 ? `<button data-go="${k - 1}">← ${esc(DB.eras[k - 1].name)}</button>` : '<span></span>'}
        ${k < DB.eras.length - 1 ? `<button data-go="${k + 1}">${esc(DB.eras[k + 1].name)} →</button>` : `<button data-go="-1">All places</button>`}
      </div>`;
    function keyLen(c) { return (c.key || []).length > 0; }
  }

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
    const yrs = DB.eras.map(e => Math.max(8, e.end - e.start));
    const sum = yrs.reduce((a, b) => a + b, 0);
    this.eraBar.innerHTML =
      `<button data-era="-1" class="gm-all ${this.era < 0 ? 'on' : ''}">All</button>` +
      DB.eras.map((e, k) =>
        `<button data-era="${k}" class="${k === this.era ? 'on' : ''}" style="flex-grow:${(yrs[k] / sum * 60).toFixed(1)}">${esc(e.name)}</button>`).join('');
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
      this.tip.hidden = true;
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
      if (!drag) { this.hover(e); return; }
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
        const h = this.nearest(e.clientX, e.clientY);
        if (h) this.setPlace(h.p, false);
        else { this.place = null; this.closePop(); this.draw(); }
      }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => { this.tip.hidden = true; });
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
      this.selectEra(k === this.era ? -1 : k);
    });
    this.panel.addEventListener('click', e => {
      if (e.target.closest('.x')) { this.selectEra(-1); return; }
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.go != null) return this.selectEra(+b.dataset.go);
      if (b.dataset.p) return this.hooks.onOpen(DB.people[+b.dataset.p]);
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

  // nearest dot within 14px, preferring the higher tier
  nearest(x, y) {
    if (!this.hits) return null;
    let best = null;
    for (const h of this.hits) {
      const d = Math.hypot(x - h.x, y - h.y);
      if (d <= Math.max(h.r, 14)) {
        if (!best || h.tier < best.tier || (h.tier === best.tier && d < best.d)) best = { ...h, d };
      }
    }
    return best;
  }
  hover(e) {
    const h = this.nearest(e.clientX, e.clientY);
    if (!h) { this.tip.hidden = true; this.canvas.style.cursor = 'grab'; return; }
    this.canvas.style.cursor = 'pointer';
    this.tip.innerHTML = `<b>${esc(h.p.name)}</b><span>${esc(TNAME[h.p.type] || 'place')} · ${h.p.vc} verse${h.p.vc === 1 ? '' : 's'}</span>`;
    this.tip.hidden = false;
    this.tip.style.left = clamp(e.clientX + 12, 8, this.W - this.tip.offsetWidth - 8) + 'px';
    this.tip.style.top = clamp(e.clientY - 38, this.top + 2, this.H - 40) + 'px';
  }
}
