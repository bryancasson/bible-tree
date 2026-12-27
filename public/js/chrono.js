// Lifespan timeline: every person as a bar across the years they lived, with key moments above the axis.
import { DB, DATAV, detail, esc, fmtYear, displayName, refLink } from './data.js';

const Y_MIN = -4150, Y_MAX = 140;
const ROWH = 26, LANE_EV = 20, MINI = 46;
const COL = { base: '#3f6f9e', gold: '#c39a2e', dark: '#5d4570', reignBase: '#1f4a75', reignGold: '#8f6b12', reignDark: '#3c2a4a' };
const F_KEY = '600 15px "Cormorant Garamond", Georgia, serif';
const F_MID = '600 11.5px Inter, system-ui, sans-serif';
const F_LOW = '400 11px Inter, system-ui, sans-serif';
const F_EV = '500 11px Inter, system-ui, sans-serif';
const F_EVB = '600 11.5px Inter, system-ui, sans-serif';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const span = (a, b) => a < 0 && b < 0 ? `${-a}–${-b} BC` : a < 0 ? `${-a} BC – AD ${Math.max(1, b)}` : `AD ${Math.max(1, a)}–${b}`;

export class Chrono {
  constructor(host, hooks) {
    this.host = host; this.hooks = hooks;
    this.canvas = host.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.pop = host.querySelector('.ch-pop');
    this.active = false; this.data = null;
    this.focus = null; this.focusEv = null; this.hover = null;
    this.sy = 0; this.y0 = Y_MIN; this.ppy = 0.3;
    this.bind();
  }

  async load() {
    if (this.data) return this.data;
    const fonts = document.fonts ? Promise.all([document.fonts.load(F_KEY, 'Abraham'), document.fonts.load(F_MID, 'Abraham'), document.fonts.load(F_LOW, 'Abraham')]).catch(() => {}) : null;
    this.loading = this.loading || Promise.all([fetch('data/chrono.json'+DATAV).then(r => r.json()), fonts]).then(([raw]) => {
      const P = DB.people, by = new Map();
      const items = raw.s.map(([i, a, b, k]) => { const it = { p: P[i], a, b: Math.max(b, a + 1), k, reigns: [], ev: [] }; by.set(i, it); return it; });
      for (const [i, a, b] of raw.r) if (by.has(i)) by.get(i).reigns.push([a, b]);
      const moments = raw.m.map(([t, a, y, ppl, ref, w]) => ({ t, a, b: a + y, y, ppl: ppl.map(i => P[i]), ref, w }));
      moments.forEach((m, n) => m.ppl.forEach(p => by.has(p.i) && by.get(p.i).ev.push(n)));
      // key figures take the top lanes, then everyone by date (densest packing)
      items.sort((x, y) => (y.p.tier >= 3) - (x.p.tier >= 3) || x.a - y.a || y.p.mentions - x.p.mentions);
      const hist = new Array(Math.ceil((Y_MAX - Y_MIN) / 50)).fill(0);
      for (const it of items) hist[clamp(Math.floor((it.a - Y_MIN) / 50), 0, hist.length - 1)]++;
      this.data = { items, by, moments, hist, maxH: Math.max(...hist) };
      this.measure();
      if (document.fonts) document.fonts.addEventListener('loadingdone', () => { this.measure(); this._packedAt = 0; this.pack(); this.draw(); });
      return this.data;
    });
    return this.loading;
  }
  measure() {
    const c = this.ctx;
    for (const it of this.data.items) {
      it.font = it.p.tier >= 4 ? F_KEY : it.p.tier >= 3 ? F_MID : F_LOW;
      c.font = it.font; it.lw = c.measureText(displayName(it.p)).width;
    }
    for (const m of this.data.moments) { m.font = m.w > 60 ? F_EVB : F_EV; c.font = m.font; m.lw = c.measureText(m.t).width; }
  }

  // ------------------------------------------------------------ show / hide
  async show(p) {
    this.active = true; this.host.hidden = false;
    this.resize();
    await this.load();
    if (!this._framed) { this._framed = true; this.fit(); }
    if (p) this.setFocus(p, true); else this.draw();
  }
  hide() { this.active = false; this.host.hidden = true; this.closePop(); }
  fit() {
    this.ppy = this.W / (Y_MAX - Y_MIN);
    this.y0 = Y_MIN; this.sy = 0; this.pack();
  }
  resize() {
    const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    this.W = W; this.H = H; this.dpr = dpr;
    this.canvas.width = W * dpr; this.canvas.height = H * dpr;
    this.canvas.style.width = W + 'px'; this.canvas.style.height = H + 'px';
    this.top = W < 761 ? 64 : 74;
    this.axisY = Math.round(this.top + (H - this.top - MINI) * (W < 761 ? 0.3 : 0.36));
    this.peopleTop = this.axisY + 34;
    if (this.data) { this.measure(); this.pack(); }
    this.draw();
  }

  // ------------------------------------------------------------ coordinates
  X(y) { return (y - this.y0) * this.ppy; }
  Yr(x) { return this.y0 + x / this.ppy; }
  clampView() {
    const minP = this.W / (Y_MAX - Y_MIN + 200), maxP = 90;
    this.ppy = clamp(this.ppy, minP, maxP);
    const s = this.W / this.ppy;
    this.y0 = clamp(this.y0, Y_MIN - 100, Math.max(Y_MIN - 100, Y_MAX + 100 - s));
    this.pack();
    this.rows();
    const maxSy = Math.max(0, (this.rowLane ? this.rowLane.length : 0) * ROWH + 20 - (this.H - MINI - this.peopleTop));
    this.sy = clamp(this.sy, 0, maxSy);
  }
  zoomAt(x, f) {
    const yr = this.Yr(x);
    this.ppy *= f;
    this.clampView();
    this.y0 = yr - x / this.ppy;
    this.clampView();
    this.draw();
  }

  // pack people into lanes for the current zoom (labels take room too)
  pack() {
    if (!this.data) return;
    if (this._packedAt && Math.abs(this.ppy / this._packedAt - 1) < 0.06) return;
    this._packedAt = this.ppy;
    const lanes = [], pad = 5 / this.ppy;
    const fits = (L, s, e) => {
      let lo = 0, hi = L.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (L[m][1] <= s) lo = m + 1; else hi = m; }
      return lo === L.length || L[lo][0] >= e;
    };
    for (const it of this.data.items) {
      it.named = this.named(it);
      const s = it.a - pad * 0.3, e = Math.max(it.b, it.a + (it.named ? (it.lw + 10) / this.ppy : 0)) + pad;
      let n = 0;
      while (n < lanes.length && !fits(lanes[n], s, e)) n++;
      if (n === lanes.length) lanes.push([]);
      const L = lanes[n];
      let k = 0; while (k < L.length && L[k][0] < s) k++;
      L.splice(k, 0, [s, e]);
      it.lane = n;
    }
    this.lanes = lanes.length;
    this.byLane = Array.from({ length: lanes.length }, () => []);
    for (const it of this.data.items) this.byLane[it.lane].push(it);
    for (const l of this.byLane) l.sort((x, y) => x.a - y.a);
  }
  // minor names appear as you zoom in; their bars are always there
  named(it) {
    const t = it.p.tier, z = this.ppy;
    return t >= 4 || (t === 3 && z > 0.22) || (t === 2 && z > 0.5) || z > 1.4 || (it.lw / z) < (it.b - it.a) * 1.2;
  }
  // only lanes with someone near the view get a row, so zoomed-in views stay dense
  rows() {
    if (!this.data) return;
    const span = this.W / this.ppy, q = span / 3, lo = Math.floor(this.y0 / q) * q - span * 0.4, hi = lo + span * 1.8, key = `${lo | 0}:${hi | 0}:${this._packedAt}`;
    if (key === this._rowKey) return;
    this._rowKey = key;
    const has = new Uint8Array(this.lanes);
    for (const it of this.data.items) if (it.b >= lo && it.a <= hi) has[it.lane] = 1;
    this.rowOf = new Int32Array(this.lanes).fill(-1); this.rowLane = [];
    for (let n = 0; n < this.lanes; n++) if (has[n]) { this.rowOf[n] = this.rowLane.length; this.rowLane.push(n); }
  }
  laneY(n) { const r = this.rowOf && this.rowOf[n] >= 0 ? this.rowOf[n] : this.rowLane ? this.rowLane.length + 2 : n; return this.peopleTop + r * ROWH - this.sy; }

  // ------------------------------------------------------------ drawing
  draw() {
    if (!this.active || !this.data) return;
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.render(); });
  }
  render() {
    const c = this.ctx, W = this.W, H = this.H, d = this.data;
    if (this.hooks.onYear) this.hooks.onYear(this.Yr(W / 2));
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const rel = this.relSet();
    const y1 = this.Yr(W);

    // era bands
    DB.eras.forEach((e, k) => {
      const x0 = this.X(e.start), x1 = this.X(e.end + 1);
      if (x1 < 0 || x0 > W) return;
      c.fillStyle = k % 2 ? 'rgba(232, 222, 202, .32)' : 'rgba(255, 252, 244, .25)';
      c.fillRect(x0, 0, x1 - x0, H);
      const w = x1 - x0;
      if (w > 90) {
        const lx = Math.max(x0 + 10, 10), room = Math.min(x1, W) - lx - 10;
        const size = clamp(w / 14, 15, 34);
        c.font = `600 ${size}px "Cormorant Garamond", Georgia, serif`;
        c.fillStyle = 'rgba(120, 104, 78, .26)';
        const name = e.name.toUpperCase();
        if (c.measureText(name).width < room) {
          c.fillText(name, lx, this.top + size * 0.9);
          c.font = '500 10.5px Inter, system-ui, sans-serif'; c.fillStyle = 'rgba(120, 104, 78, .5)';
          c.fillText(span(e.start, e.end), lx, this.top + size * 0.9 + 15);
        }
      }
    });

    // key moments above the axis
    const evTop = this.top + 56, maxLanes = Math.max(1, Math.floor((this.axisY - 14 - evTop) / LANE_EV));
    const evL = Array.from({ length: maxLanes }, () => []);
    this.evHits = [];
    const order = d.moments.map((m, n) => n).filter(n => { const m = d.moments[n]; return m.b >= this.y0 - 5 && m.a <= y1 + 5; })
      .sort((a, b) => (this.isEvFocus(b) - this.isEvFocus(a)) || d.moments[b].w - d.moments[a].w);
    const dots = [];
    for (const n of order) {
      const m = d.moments[n], x = this.X(m.a), xe = Math.max(this.X(m.b), x + 3), e = (xe - x > 4 ? xe : x) + 7 + m.lw + 10;
      let lane = -1;
      for (let k = 0; k < maxLanes; k++) if (!evL[k].some(([s, t]) => s < e && t > x - 4)) { lane = k; break; }
      if (lane < 0) { dots.push(m); continue; }
      evL[lane].push([x - 4, e]);
      const y = this.axisY - 16 - lane * LANE_EV;
      const on = this.isEvFocus(n) || (rel && m.ppl.some(p => rel.has(p.i)));
      const fade = (rel || this.focusEv != null) && !on ? 0.28 : 1;
      c.globalAlpha = fade;
      c.strokeStyle = 'rgba(193, 80, 54, .18)'; c.lineWidth = 1;
      if (on) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, this.axisY); c.stroke(); }
      c.fillStyle = '#c4553a';
      if (xe - x > 4) { roundRect(c, x, y - 2.5, xe - x, 5, 2.5); c.fill(); }
      else { c.beginPath(); c.arc(x, y, on ? 4 : 3, 0, 7); c.fill(); }
      c.font = m.font; c.fillStyle = on ? '#8e2f1c' : '#4b5565';
      c.fillText(m.t, (xe - x > 4 ? xe : x) + 7, y + 4);
      c.globalAlpha = 1;
      this.evHits.push({ n, x0: x - 5, x1: e - 8, y0: y - 9, y1: y + 8 });
    }
    c.fillStyle = 'rgba(196, 85, 58, .38)';
    for (const m of dots) { c.beginPath(); c.arc(this.X(m.a), this.axisY - 4, 1.6, 0, 7); c.fill(); }

    // axis
    c.strokeStyle = '#b9ab90'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(0, this.axisY + .5); c.lineTo(W, this.axisY + .5); c.stroke();
    const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
    const st = steps.find(s => s * this.ppy >= 86) || 1000;
    c.font = '500 10.5px Inter, system-ui, sans-serif'; c.fillStyle = '#7d7462'; c.textAlign = 'center';
    for (let y = Math.ceil(this.y0 / st) * st; y <= y1; y += st) {
      const x = this.X(y);
      c.fillRect(x, this.axisY - 3, 1, 7);
      c.fillText(y === 0 ? 'AD 1' : fmtYear(y), x, this.axisY + 19);
    }
    c.textAlign = 'left';

    // people
    c.save();
    c.beginPath(); c.rect(0, this.peopleTop - 18, W, H - MINI - this.peopleTop + 18); c.clip();
    this.rows();
    const l0 = Math.max(0, Math.floor((this.sy - 30) / ROWH)), l1 = Math.min(this.rowLane.length - 1, Math.ceil((this.sy + H) / ROWH));
    this.drawLinks(rel);
    for (let r = l0; r <= l1; r++) {
      const n = this.rowLane[r], yb = this.laneY(n) + 6;
      for (const it of this.byLane[n]) {
        const x0 = this.X(it.a), x1 = this.X(it.b);
        if (x1 < -4 || x0 - 4 > W) { if (x0 > W) break; if (x0 + it.lw + 10 < 0) continue; }
        const on = !rel || rel.has(it.p.i);
        c.globalAlpha = on ? 1 : 0.18;
        this.bar(it, x0, x1, yb);
        if (!it.named && it !== this.hover && this.focus !== it.p) continue;
        const lx = Math.max(x0, Math.min(4, x1 - it.lw - 4));
        c.font = it.font;
        c.fillStyle = it === this.hover ? '#8f6b12' : it.p.tier >= 4 ? '#1d2533' : it.p.tier >= 3 ? '#2d3645' : '#5b6474';
        c.fillText(displayName(it.p), lx, yb - 5);
        if (this.focus === it.p) {
          c.strokeStyle = '#c8a13a'; c.lineWidth = 2;
          roundRect(c, x0 - 4, yb - 18, Math.max(x1 - x0, it.lw + 4) + 8, 28, 8); c.stroke();
        }
      }
    }
    c.globalAlpha = 1;
    c.restore();

    // fade under the minimap
    this.mini();
  }
  bar(it, x0, x1, y) {
    const c = this.ctx, p = it.p;
    const col = p.gold ? COL.gold : p.align === -1 ? COL.dark : COL.base;
    const w = Math.max(2, x1 - x0);
    if (it.k === 0) c.fillStyle = col;
    else {
      const g = c.createLinearGradient(x0, 0, x0 + w, 0), a = it.k === 1 ? 'ff' : '88', f = Math.min(0.35, 40 / w);
      g.addColorStop(0, col + '00'); g.addColorStop(f, col + a); g.addColorStop(1 - f, col + a); g.addColorStop(1, col + '00');
      c.fillStyle = g;
    }
    roundRect(c, x0, y - 2.5, w, 5, 2.5); c.fill();
    for (const [a, b] of it.reigns) {
      c.fillStyle = p.gold ? COL.reignGold : p.align === -1 ? COL.reignDark : COL.reignBase;
      const ra = this.X(a), rb = Math.max(this.X(b), ra + 3);
      roundRect(c, ra, y - 4, rb - ra, 8, 4); c.fill();
    }
    if (it.k === 0) {
      c.fillStyle = col;
      c.beginPath(); c.arc(x0, y, 3.2, 0, 7); c.arc(x0 + w, y, 3.2, 0, 7); c.fill();
    }
  }
  drawLinks(rel) {
    if (!rel || !this.focus) return;
    const c = this.ctx, d = this.data, f = d.by.get(this.focus.i);
    if (!f) return;
    const fy = this.laneY(f.lane) + 6;
    const link = (from, to, col) => {
      const x0 = clamp(this.X(to.a), this.X(from.a), this.X(from.b)), y0 = this.laneY(from.lane) + 6;
      const x1 = this.X(to.a), y1 = this.laneY(to.lane) + 6;
      c.strokeStyle = col; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(x0, y0); c.bezierCurveTo(x0, (y0 + y1) / 2, x1, (y0 + y1) / 2, x1, y1); c.stroke();
    };
    const p = this.focus;
    for (const i of p.parents) { const it = d.by.get(i); if (it) link(it, f, 'rgba(176, 127, 58, .75)'); }
    for (const i of p.children) { const it = d.by.get(i); if (it) link(f, it, 'rgba(63, 143, 138, .75)'); }
    for (const i of p.partners) {
      const it = d.by.get(i); if (!it) continue;
      const x = clamp(this.X(it.a), this.X(f.a), this.X(f.b)), y1 = this.laneY(it.lane) + 6;
      c.strokeStyle = 'rgba(198, 93, 123, .7)'; c.setLineDash([4, 4]); c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(x, fy); c.lineTo(x, y1); c.stroke(); c.setLineDash([]);
    }
  }
  mini() {
    const c = this.ctx, W = this.W, H = this.H, d = this.data;
    const y = H - MINI, w = Math.min(560, W - 120), x = (W - w) / 2, h = 22, top = y + 8;
    c.fillStyle = 'rgba(247, 244, 238, .92)'; c.fillRect(0, y, W, MINI);
    c.strokeStyle = '#e6dfd2'; c.beginPath(); c.moveTo(0, y + .5); c.lineTo(W, y + .5); c.stroke();
    const bw = w / d.hist.length;
    d.hist.forEach((v, k) => {
      const hh = Math.max(1, (v / d.maxH) ** 0.5 * h);
      c.fillStyle = 'rgba(196, 85, 58, .55)'; c.fillRect(x + k * bw, top + h - hh, Math.max(1, bw - 1), hh);
    });
    const vx0 = x + (this.y0 - Y_MIN) / (Y_MAX - Y_MIN) * w, vx1 = x + (this.Yr(W) - Y_MIN) / (Y_MAX - Y_MIN) * w;
    c.strokeStyle = '#c8a13a'; c.lineWidth = 1.5; c.fillStyle = 'rgba(233, 205, 122, .22)';
    roundRect(c, clamp(vx0, x - 2, x + w), top - 3, Math.max(6, Math.min(vx1, x + w + 2) - Math.max(vx0, x - 2)), h + 6, 5); c.fill(); c.stroke();
    c.font = '500 10px Inter, system-ui, sans-serif'; c.fillStyle = '#8a93a3';
    c.fillText('Creation', x, top + h + 12); c.textAlign = 'right'; c.fillText('Early church', x + w, top + h + 12); c.textAlign = 'left';
    this.miniBox = { x, w, y: top - 6, h: h + 18 };
    if (W > 760) { c.fillStyle = '#8a93a3'; c.fillText('Scroll to zoom · drag to move · click anyone', 16, y + 28); }
  }

  // ------------------------------------------------------------ focus + popover
  relSet() {
    if (this.focusEv != null) return new Set(this.data.moments[this.focusEv].ppl.map(p => p.i));
    if (!this.focus) return null;
    const p = this.focus;
    return new Set([p.i, ...p.parents, ...p.children, ...p.partners]);
  }
  isEvFocus(n) { return this.focusEv === n ? 1 : 0; }
  setFocus(p, center) {
    this.focusEv = null; this.focus = p;
    const it = p && this.data && this.data.by.get(p.i);
    if (it && center) {
      const mid = (it.a + it.b) / 2, want = Math.max(this.ppy, Math.min(12, this.W * 0.45 / Math.max(20, it.b - it.a)));
      this.ppy = want; this.clampView();
      this.y0 = mid - this.W / 2 / this.ppy; this.clampView();
      this.pack(); this.rows();
      this.sy = Math.max(0, this.rowOf[it.lane] * ROWH - (this.H - MINI - this.peopleTop) * 0.3); this.clampView();
    }
    if (it) this.openPersonPop(it); else this.closePop();
    this.draw();
  }
  setFocusEv(n) {
    this.focus = null; this.focusEv = n;
    this.openEventPop(this.data.moments[n]);
    this.draw();
  }
  clear() { this.focus = null; this.focusEv = null; this.closePop(); this.draw(); }
  jumpToYear(y) {
    this.focus = null; this.focusEv = null; this.closePop();
    this.ppy = Math.max(this.ppy, this.W / 900);   // zoom in enough to read names
    this.clampView();
    this.y0 = y - this.W / 2 / this.ppy; this.clampView();
    this.pack(); this.draw();
  }
  nudge(dir) { this.y0 += dir * (this.W / this.ppy) * 0.25; this.clampView(); this.draw(); }
  closePop() { this.pop.hidden = true; this.pop.innerHTML = ''; }
  placePop(x, y) {
    const pop = this.pop; pop.hidden = false;
    const r = pop.getBoundingClientRect(), W = this.W;
    const left = clamp(x + 16, 10, W - r.width - 10);
    let top = y + 16; if (top + r.height > this.H - MINI - 8) top = Math.max(this.top + 6, y - r.height - 16);
    pop.style.left = left + 'px'; pop.style.top = top + 'px';
  }
  openPersonPop(it) {
    const p = it.p, d = this.data;
    const life = it.k === 0 ? `${span(it.a, it.b)} · ${it.b - it.a} years` : `c. ${span(it.a, it.b)} <i>(approximate)</i>`;
    const chip = i => { const q = DB.people[i]; return q ? `<button data-p="${q.i}">${esc(displayName(q))}</button>` : ''; };
    const fam = [...p.parents, ...p.partners, ...p.children];
    const evs = it.ev.slice(0, 4).map(n => `<button class="ev" data-e="${n}">${esc(d.moments[n].t)}</button>`).join('');
    this.pop.innerHTML = `
      <button class="x" data-close aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <small class="ch-kick">Person${p.role ? ' · ' + esc(p.role) : ''}</small>
      <h3>${esc(displayName(p))}</h3>
      <p class="ch-when">${life} · ${esc(DB.eras[p.era].name)}</p>
      <p class="ch-bio"></p>
      ${it.reigns.length ? `<p class="ch-when">Reigned ${it.reigns.map(([a, b]) => span(Math.round(a), Math.round(b))).join(', ')}</p>` : ''}
      ${fam.length ? `<div class="ch-row"><span>Family</span>${fam.slice(0, 10).map(chip).join('')}${fam.length > 10 ? `<em>+${fam.length - 10}</em>` : ''}</div>` : ''}
      ${evs ? `<div class="ch-row"><span>Moments</span>${evs}</div>` : ''}
      <div class="ch-act"><button class="ch-open" data-open>Open card →</button><button class="ch-tree" data-tree>See family tree</button></div>`;
    const r = this.itemRect(it);
    this.placePop(r.x, r.y);
    detail(p).then(dd => {
      if (this.focus !== p || !dd.b) return;
      const t = dd.b.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s*[([][^)\]]*\d[^)\]]*[)\]]/g, '').replace(/\s+([,.;])/g, '$1').replace(/\s+/g, ' ');
      const el = this.pop.querySelector('.ch-bio');
      if (el) { el.textContent = t.length > 230 ? t.slice(0, 230).replace(/\s\S*$/, '') + '…' : t; this.placePop(r.x, r.y); }
    }).catch(() => {});
  }
  openEventPop(m) {
    const when = m.y >= 1 ? `${span(m.a, Math.round(m.b))} · ${Math.round(m.y)} year${Math.round(m.y) === 1 ? '' : 's'}` : `c. ${fmtYear(m.a)}`;
    this.pop.innerHTML = `
      <button class="x" data-close aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <small class="ch-kick ev">Key moment</small>
      <h3>${esc(m.t)}</h3>
      <p class="ch-when">${when}${m.ref ? ' · ' + refLink(m.ref) : ''}</p>
      ${m.ppl.length ? `<div class="ch-row"><span>People</span>${m.ppl.map(q => `<button data-p="${q.i}">${esc(displayName(q))}</button>`).join('')}</div>` : ''}`;
    const x = this.X(m.a), h = this.evHits && this.evHits.find(e => this.data.moments[e.n] === m);
    this.placePop(clamp(x, 10, this.W - 10), h ? h.y1 : this.axisY);
  }
  itemRect(it) {
    const x = clamp(this.X(it.a), 10, this.W - 10), y = this.laneY(it.lane) + 8;
    return { x, y };
  }

  // ------------------------------------------------------------ hit testing
  hit(x, y) {
    if (!this.data) return null;
    if (y > this.H - MINI) return { mini: true };
    if (y < this.axisY + 4) {
      const e = (this.evHits || []).find(h => x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1);
      return e ? { ev: e.n } : null;
    }
    const row = Math.floor((y - this.peopleTop + this.sy + 14) / ROWH);
    if (!this.rowLane || row < 0 || row >= this.rowLane.length) return null;
    const n = this.rowLane[row];
    for (const it of this.byLane[n]) {
      const x0 = this.X(it.a), x1 = Math.max(this.X(it.b), x0 + (it.named ? it.lw : 0));
      if (x >= x0 - 4 && x <= x1 + 4) return { it };
    }
    return null;
  }

  // ------------------------------------------------------------ input
  bind() {
    const c = this.canvas, pts = new Map();
    let drag = null, pinch = null;
    c.addEventListener('pointerdown', e => {
      try { c.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        const h = this.hit(e.clientX, e.clientY);
        drag = { x: e.clientX, y: e.clientY, moved: 0, mini: h && h.mini };
        if (drag.mini) this.miniJump(e.clientX);
      }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; if (drag) drag.moved = 99; }
    });
    c.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) {
        const h = this.hit(e.clientX, e.clientY), it = h && h.it;
        c.style.cursor = h && (h.it || h.ev != null || h.mini) ? 'pointer' : 'grab';
        if (it !== this.hover) { this.hover = it || null; this.draw(); }
        return;
      }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        this.zoomAt((a.x + b.x) / 2, d / Math.max(10, pinch.d)); pinch.d = d; return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
      if (drag.mini) { this.miniJump(e.clientX); return; }
      if (drag.moved > 4) {
        c.style.cursor = 'grabbing';
        this.y0 -= dx / this.ppy; this.sy -= dy; this.clampView(); this.draw();
        if (this.pop && !this.pop.hidden) this.closePop();
      }
    });
    const end = e => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (drag && !pts.size) {
        if (drag.moved <= 6 && !drag.mini && e.type === 'pointerup') {
          const h = this.hit(e.clientX, e.clientY);
          if (h && h.it) this.setFocus(h.it.p);
          else if (h && h.ev != null) this.setFocusEv(h.ev);
          else this.clear();
        }
        drag = null; c.style.cursor = 'grab';
      }
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => { if (this.hover) { this.hover = null; this.draw(); } });
    c.addEventListener('wheel', e => {
      e.preventDefault();
      const k = e.deltaMode === 1 ? 16 : 1;
      if (e.shiftKey) { this.sy += e.deltaY * k; this.clampView(); this.draw(); return; }
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { this.y0 += e.deltaX * k / this.ppy; this.clampView(); this.draw(); return; }
      this.zoomAt(e.clientX, Math.exp(-e.deltaY * k * (e.ctrlKey ? 0.01 : 0.0022)));
      if (!this.pop.hidden) this.closePop();
    }, { passive: false });
    this.host.querySelector('.ch-zoom').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      this.zoomAt(this.W / 2, b.dataset.z === 'in' ? 1.6 : 1 / 1.6);
    });
    this.pop.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.close != null) return this.clear();
      if (b.dataset.p) return this.setFocus(DB.people[+b.dataset.p], true);
      if (b.dataset.e) { const m = this.data.moments[+b.dataset.e]; this.y0 = m.a - this.W / 2 / this.ppy; this.clampView(); this.render(); return this.setFocusEv(+b.dataset.e); }
      if (b.dataset.open != null && this.focus) return this.hooks.onOpen(this.focus);
      if (b.dataset.tree != null && this.focus) return this.hooks.onTree(this.focus);
    });
    addEventListener('resize', () => { if (this.active) this.resize(); });
  }
  miniJump(x) {
    const b = this.miniBox; if (!b) return;
    const yr = Y_MIN + clamp((x - b.x) / b.w, 0, 1) * (Y_MAX - Y_MIN);
    this.y0 = yr - this.W / 2 / this.ppy; this.clampView(); this.draw();
  }
}

function roundRect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
