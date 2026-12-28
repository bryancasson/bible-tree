// Journeys view: prominent biblical journeys as animated routes on the same
// stylised basemap. Itinerary facts from the Biblical Atlas public data
// (GeiserX/biblical-atlas, GPL-3.0) — English titles/ledes are our own.
import { DB, DATAV, esc, fmtYear, displayName, refLink } from './data.js';

const F_LB = '600 15px "Cormorant Garamond", Georgia, serif';
const F_LB2 = '12px Inter, system-ui, sans-serif';
const INK = '#4d4433';
const GOLD = '#b3893a';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Deep-zoom detail: real street tiles (Carto Positron / OpenStreetMap) fade in
// past the parchment basemap's useful range. Same Web Mercator as the build:
// x = R*rad(lon-WEST), y = TOP - R*merc(lat); tile space is EPSG:3857 XYZ.
const R_W = 1600 / (92 * Math.PI / 180);                    // world px / radian
const TOP_W = R_W * Math.log(Math.tan(Math.PI / 4 + 50 * Math.PI / 360));
const RAD = Math.PI / 180, MAX_S = 1600;
const TILE_SRC = {
  topo: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/'],
  hybrid: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/',
           'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/'],
};

export class Journeys {
  constructor(host, hooks) {
    this.host = host; this.hooks = hooks;
    this.canvas = host.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.pop = host.querySelector('.ch-pop');
    this.panel = host.querySelector('.gm-panel');
    this.tip = document.createElement('div');
    this.tip.className = 'gm-tip'; this.tip.hidden = true;
    host.appendChild(this.tip);
    this.active = false; this.data = null;
    this.tiles = new Map();
    this.base = localStorage.getItem('jrn-base') || 'topo';
    this.rate = +(localStorage.getItem('jrn-rate') || 1);
    this._playK = 0;
    this.j = -1; this.stop = -1; this.playing = false;
    this.s = 1; this.ox = 0; this.oy = 0;
    this.bind();
  }

  async load() {
    if (this.data) return this.data;
    this.loading = this.loading || Promise.all([
      fetch('data/journeys.json' + DATAV).then(r => r.json()),
      fetch('data/places.json' + DATAV).then(r => r.json()),
      fetch('assets/basemap.svg' + DATAV).then(r => r.text()),
      document.fonts ? document.fonts.load(F_LB, 'Jerusalem').catch(() => {}) : null,
    ]).then(([raw, places, svg]) => {
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      const layers = [...doc.querySelectorAll('rect,path')].map(el => ({
        d: el.getAttribute('d'), fill: el.getAttribute('fill'), stroke: el.getAttribute('stroke'), sw: +(el.getAttribute('stroke-width') || 0),
        rect: el.tagName === 'rect' ? [0, 0, +el.getAttribute('width'), +el.getAttribute('height')] : null,
      }));
      for (const l of layers) if (l.d) l.p2d = new Path2D(l.d);
      const eraOf = y => {
        const k = DB.eras.findIndex(e => y >= e.start && y <= e.end);
        return k >= 0 ? k : DB.eras.reduce((b, e, i) => Math.min(Math.abs(y - e.start), Math.abs(y - e.end)) < Math.min(Math.abs(y - DB.eras[b].start), Math.abs(y - DB.eras[b].end)) ? i : b, 0);
      };
      const journeys = raw.j.map(([id, title, lede, pi, ya, yb, ref, stops], i) => ({
        i, id, title, lede, pi, ya, yb, ref, era: eraOf(Math.round((ya + yb) / 2)),
        stops: stops.map(([x, y, pl, name, sa, sb, sref, osis, pb], k) => ({ k, x, y, pl, name, sa, sb, ref: sref, osis, pb })),
      }));
      const att = places.p.filter(p => p[3] >= 3);
      const xs = att.map(p => p[5]).sort((a, b) => a - b), ys = att.map(p => p[6]).sort((a, b) => a - b);
      const q = (a, f) => a[Math.floor(a.length * f)];
      const core = [q(xs, 0.02), q(ys, 0.02), q(xs, 0.98), q(ys, 0.98)];
      this.data = { journeys, layers, w: raw.w, h: raw.h, core, places: places.p, aliases: raw.a || {} };
      return this.data;
    });
    return this.loading;
  }

  journey() { return this.j >= 0 ? this.data.journeys[this.j] : null; }

  // ------------------------------------------------------------ show / hide
  async show() {
    this.active = true; this.host.hidden = false;
    this.resize();
    await this.load();
    this.renderPanel();
    if (!this._framed) { this._framed = true; this.fit(); } else this.draw();
    const m = location.hash.match(/^#\/j\/(.+)$/);
    let want = m && decodeURIComponent(m[1]);
    if (want && this.data.aliases[want]) want = this.data.aliases[want];   // old Spanish slug -> English
    const jn = m && this.data.journeys.find(x => x.id === want);
    if (jn) this.select(jn.i, true);
  }
  hide() { this.active = false; this.host.hidden = true; this.closePop(); this.tip.hidden = true; this._stopMarch(); this._stopPlay(); }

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
    const pad = Math.max(x1 - x0, y1 - y0) * 0.16 + 46;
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
  coreBox() {
    if (!this.data) return { s: this.s, x0: 0, y0: 0, x1: 1, y1: 1 };
    return this.boxFit(...this.data.core);
  }
  jspan(jn) {
    return Math.max(Math.max(...jn.stops.map(q => q.x)) - Math.min(...jn.stops.map(q => q.x)),
                    Math.max(...jn.stops.map(q => q.y)) - Math.min(...jn.stops.map(q => q.y)));
  }
  stopBox(p) {   // street-level frame — the deepest useful detail
    const [l, t, r, b] = this.stage(), mn = Math.min(r - l, b - t);
    const s = 640, w = mn / s / 2;
    return { s, x0: p.x - w, y0: p.y - w, x1: p.x + w, y1: p.y + w };
  }
  journeyBox(jn) {
    const pts = jn.stops;
    const x0 = Math.min(...pts.map(p => p.x)), y0 = Math.min(...pts.map(p => p.y));
    const x1 = Math.max(...pts.map(p => p.x)), y1 = Math.max(...pts.map(p => p.y));
    if (this.jspan(jn) < 30) {   // fills ~60% of the stage at street zoom
      const [l, t, r, b] = this.stage(), mn = Math.min(r - l, b - t);
      const s = clamp(mn * 0.6 / Math.max(this.jspan(jn), 0.4), 12, 520);
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = mn / s / 2;
      return { s, x0: cx - w, y0: cy - w, x1: cx + w, y1: cy + w };
    }
    return this.boxFit(x0, y0, x1, y1);
  }
  fit() { this.applyBox(this.coreBox()); this.draw(); }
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
    this.s = clamp(this.s, minS, MAX_S);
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

  tile(src, z, i, j) {
    const k = src + z + '/' + i + '/' + j;
    let t = this.tiles.get(k);
    if (t === undefined) {
      if (this.tiles.size > 500) this.tiles.clear();
      t = new Image(); t.crossOrigin = 'anonymous';
      t.onload = () => this.draw();
      t.onerror = () => { this.tiles.set(k, null); };
      t.src = src + z + '/' + j + '/' + i;
      this.tiles.set(k, t);
    }
    return t && t.complete && t.naturalWidth ? t : null;
  }
  drawTiles(c, W, H) {
    const s = this.s, d = this.data;
    const a = clamp((s - (this.base === 'hybrid' ? 4 : 10)) / 6, 0, 1);
    if (!a) return 0;
    const z = clamp(Math.round(Math.log2(24.46 * s)), 6, 17), n = 2 ** z;
    const wx0 = Math.max(0, (0 - this.ox) / s), wy0 = Math.max(0, (0 - this.oy) / s);
    const wx1 = Math.min(d.w, (W - this.ox) / s), wy1 = Math.min(d.h, (H - this.oy) / s);
    if (wx1 <= wx0 || wy1 <= wy0) return 0;
    const i0 = Math.max(0, Math.floor((wx0 / (R_W * RAD) - 12 + 180) / 360 * n));
    const i1 = Math.min(n - 1, Math.floor((wx1 / (R_W * RAD) - 12 + 180) / 360 * n));
    const j0 = Math.max(0, Math.floor((Math.PI - (TOP_W - wy0) / R_W) / (2 * Math.PI) * n));
    const j1 = Math.min(n - 1, Math.floor((Math.PI - (TOP_W - wy1) / R_W) / (2 * Math.PI) * n));
    const ww = R_W * RAD * 360 / n, hw = R_W * 2 * Math.PI / n;
    const alpha = a * (this.base === 'hybrid' ? 0.97 : 0.94);
    c.globalAlpha = alpha;
    for (const src of TILE_SRC[this.base]) {
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const img = this.tile(src, z, i, j);
        if (!img) continue;
        const xw = R_W * RAD * (i / n * 360 - 180 + 12), yw = TOP_W - R_W * (Math.PI - j * 2 * Math.PI / n);
        c.drawImage(img, xw * s + this.ox, yw * s + this.oy, ww * s, hw * s);
      }
    }
    c.globalAlpha = 1;
    return a;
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

    const bx = this.ox, by = this.oy, bw = d.w * s, bh = d.h * s;
    c.save();
    c.translate(bx, by); c.scale(s, s);
    for (const l of d.layers) {
      if (l.rect) { if (l.fill) { c.fillStyle = l.fill; c.fillRect(...l.rect); } continue; }
      if (l.fill && l.fill !== 'none') { c.fillStyle = l.fill; c.fill(l.p2d); }
      if (l.stroke) { c.strokeStyle = l.stroke; c.lineWidth = Math.max(0.4, (l.sw || 1) / s); c.stroke(l.p2d); }
    }
    c.restore();

    const tileA = this.drawTiles(c, W, H);
    this.host.classList.toggle('deep', tileA > 0.3);
    if (tileA > 0.3) {
      c.fillStyle = 'rgba(77,68,51,.55)'; c.font = '10px Inter, system-ui, sans-serif';
      c.textAlign = 'right'; c.fillText('Esri, Maxar, Earthstar Geographics, GIS User Community', W - 10, H - 8);
      c.textAlign = 'left';
    }

    // faint context dots: every named place
    c.fillStyle = INK; c.globalAlpha = 0.22;
    for (const p of d.places) {
      const x = this.X(p[5]), y = this.Y(p[6]);
      if (x < -10 || x > W + 10 || y < -10 || y > H + 10) continue;
      c.beginPath(); c.arc(x, y, 1.4, 0, 7); c.fill();
    }
    c.globalAlpha = 1;

    const jn = this.journey();
    this.hits = [];
    if (jn) {
      const accent = (DB.eras[jn.era] || {}).accent || GOLD;
      const now = performance.now();
      const prog = Math.min(1, (now - (this._selAt || now)) / 1500);
      const xy = jn.stops.map(p => [this.X(p.x), this.Y(p.y)]);

      // route: dashed accent line, progressive reveal then march
      const seg = []; let total = 0;
      for (let i = 1; i < xy.length; i++) { const dl = Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]); seg.push(dl); total += dl; }
      if (total) {
        c.strokeStyle = accent; c.globalAlpha = 0.9; c.lineWidth = 2.4;
        c.lineCap = 'round'; c.lineJoin = 'round';
        c.setLineDash([8, 7]); c.lineDashOffset = -((now / 90) % 15);
        let rem = prog * total;
        c.beginPath(); c.moveTo(xy[0][0], xy[0][1]);
        for (let i = 1; i < xy.length; i++) {
          const dl = seg[i - 1]; if (rem <= 0) break;
          const f = Math.min(1, rem / dl);
          c.lineTo(xy[i - 1][0] + (xy[i][0] - xy[i - 1][0]) * f, xy[i - 1][1] + (xy[i][1] - xy[i - 1][1]) * f);
          rem -= dl;
        }
        c.stroke();
        c.setLineDash([]); c.lineDashOffset = 0; c.globalAlpha = 1; c.lineCap = 'butt';
      }

      // numbered stop markers (pass-by stops hollow), names collision-aware
      const same = new Map();   // repeated sites -> ring offsets
      jn.stops.forEach((p, k) => { const key = p.x + ',' + p.y; (same.get(key) || same.set(key, []).get(key)).push(k); });
      const [sl, , sr] = this.stage();
      const panelBox = this.W < 761 ? [0, this.stage()[3], W, H] : [0, 0, sl - 10, H];
      const placed = []; let labeled = 0;
      const nShown = Math.ceil(jn.stops.length * Math.max(prog, this.playing ? 1 : 0));
      jn.stops.forEach((p, k) => {
        if (k >= nShown) return;
        let x = this.X(p.x), y = this.Y(p.y);
        const g = same.get(p.x + ',' + p.y);
        if (g && g.length > 1) {
          const gi = g.indexOf(k);
          const an = gi * (Math.PI * 2 / g.length) - Math.PI / 2, rr = 10 + 5 * Math.floor(gi / 7);
          x += Math.cos(an) * rr; y += Math.sin(an) * rr;
        }
        if (x < -30 || x > W + 30 || y < -30 || y > H + 30) return;
        const sel = k === this.stop;
        const r = p.pb ? 5 : 8.5;
        if (!p.pb) {
          c.beginPath(); c.arc(x, y, r + 3.4, 0, 7);
          c.strokeStyle = accent; c.globalAlpha = 0.4; c.lineWidth = 1.6; c.stroke(); c.globalAlpha = 1;
        }
        c.beginPath(); c.arc(x, y, r, 0, 7);
        if (p.pb) { c.strokeStyle = accent; c.lineWidth = 1.8; c.stroke(); }
        else {
          c.fillStyle = sel ? '#8e2f1c' : accent; c.fill();
          c.fillStyle = '#fdfaf2'; c.font = '700 10px Inter, system-ui, sans-serif';
          c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText(String(k + 1), x, y + 0.5);
          c.textAlign = 'left'; c.textBaseline = 'alphabetic';
        }
        if (sel) {
          c.beginPath(); c.arc(x, y, r + 6, 0, 7);
          c.strokeStyle = '#8e2f1c'; c.lineWidth = 1.7; c.stroke();
        }
        this.hits.push({ p, x, y, r: Math.max(r + 6, 12), k });
        if (!p.pb && labeled < 18) {
          c.font = sel ? F_LB : F_LB2;
          const lw = c.measureText(p.name).width;
          const rect = [x + r + 4, y - 9, x + r + 8 + lw + 4, y + 8];
          const onPanel = rect[0] < panelBox[2] && rect[2] > panelBox[0] && rect[1] < panelBox[3] && rect[3] > panelBox[1];
          const clash = placed.some(q => rect[0] < q[2] && rect[2] > q[0] && rect[1] < q[3] && rect[3] > q[1]);
          if ((!clash && !onPanel) || sel) {
            placed.push(rect); labeled++;
            c.lineWidth = 3; c.strokeStyle = 'rgba(248, 244, 234, .85)'; c.lineJoin = 'round';
            c.strokeText(p.name, x + r + 6, y + 4);
            c.fillStyle = sel ? '#8e2f1c' : INK;
            c.fillText(p.name, x + r + 6, y + 4);
          }
        }
      });
    }

    // feather map edges into the page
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
  }

  // ------------------------------------------------------------ selection
  select(i, fly = true) {
    this._stopPlay();
    this.j = i; this.stop = -1; this.closePop();
    this._selAt = performance.now();
    this.renderPanel();
    const jn = this.journey();
    if (jn) {
      if (this.hooks.onEra) this.hooks.onEra(jn.era);
      history.replaceState(null, '', `#/j/${jn.id}`);
      if (fly) this.flyTo(this.journeyBox(jn));
      this._startMarch();
    }
    this.draw();
  }
  clear() {
    this._stopPlay(); this.j = -1; this.stop = -1; this.closePop();
    this.flyTo(this.coreBox()); this.renderPanel();
    if (this.hooks.onEra) this.hooks.onEra(-1);
    history.replaceState(null, '', '#/j');
  }
  gotoEra(k) {
    const jn = this.data && this.data.journeys.filter(j => j.era === k)[0];
    if (jn && this.j !== jn.i) this.select(jn.i);
    else if (this.hooks.onEra) this.hooks.onEra(k);
  }
  _startMarch() {
    this._stopMarch();
    const loop = () => { if (this.j < 0 || !this.active) return; this.render(); this._march = requestAnimationFrame(loop); };
    this._march = requestAnimationFrame(loop);
  }
  _stopMarch() { if (this._march) { cancelAnimationFrame(this._march); this._march = 0; } }

  // walk the route: fly stop-to-stop, highlight as it goes
  _stopPlay() {
    this.playing = false; this._playK = 0; clearTimeout(this._playT);
    if (this.panel) { const b = this.panel.querySelector('[data-play]'); if (b) b.innerHTML = '▶ Walk the journey'; }
  }
  play() {
    const jn = this.journey(); if (!jn) return;
    const b = this.panel.querySelector('[data-play]');
    if (this.playing) {   // pause — camera stays on the current stop
      this.playing = false; clearTimeout(this._playT);
      if (b) b.innerHTML = '▶ Resume the walk';
      return;
    }
    this.playing = true;
    if (b) b.innerHTML = '❚❚ Pause the walk';
    let k = this._playK || 0;
    const stepFn = () => {
      if (!this.playing || !jn) return;
      if (k >= jn.stops.length) { this._stopPlay(); this.stop = -1; this.draw(); this.renderPanel(); return; }
      this.stop = k;
      const p = jn.stops[k];
      this.flyTo(this.stopBox(p), 900 / this.rate);
      const row = this.panel.querySelector(`[data-stop="${k}"]`);
      if (row) { this.panel.querySelectorAll('[data-stop].on').forEach(x => x.classList.remove('on')); row.classList.add('on'); row.scrollIntoView({ block: 'nearest' }); }
      this.draw();
      this._playK = ++k;
      this._playT = setTimeout(stepFn, 2000 / this.rate);
    };
    stepFn();
  }

  dateText(p) {
    const f = y => y == null ? '' : y < 0 ? `${-y} BC` : `AD ${y}`;
    if (p.sa == null) return '';
    return p.sb != null && p.sb !== p.sa ? `c. ${f(p.sa)} – ${f(p.sb)}` : `c. ${f(p.sa)}`;
  }

  renderPanel() {
    if (!this.panel) return;
    this.panel.hidden = false;
    this._stage = null;
    if (this.j < 0) {   // overview: the journey list, grouped by era
      const groups = [];
      (this.data ? this.data.journeys : []).forEach(jn => {
        (groups[jn.era] = groups[jn.era] || []).push(jn);
      });
      const rows = [];
      groups.forEach((g, k) => {
        if (!g) return;
        const e = DB.eras[k];
        rows.push(`<div class="jr-era" data-era="${k}"><i style="background:${esc(e.accent)}"></i>${esc(e.name)}</div>`);
        for (const jn of g) {
          const who = jn.pi >= 0 ? displayName(DB.people[jn.pi]) : '';
          rows.push(`<button class="jr-row" data-j="${jn.i}">
            <b>${esc(jn.title)}</b>
            <span>${who ? esc(who) + ' · ' : ''}${esc(this.yrText(jn))} · ${jn.stops.length} stops</span>
          </button>`);
        }
      });
      this.panel.innerHTML = `
        <span class="ch-kick">Journeys</span>
        <h3>The great treks of scripture</h3>
        <p class="gm-lede">From Abraham leaving Ur to Paul shipwrecked on Malta — the journeys that carried the story, traced stop by stop. Pick one below, or scrub the eras along the bottom.</p>
        <div class="jr-list">${rows.join('')}</div>`;
      return;
    }
    const jn = this.journey(), e = DB.eras[jn.era];
    const who = jn.pi >= 0 ? DB.people[jn.pi] : null;
    const prev = this.data.journeys[jn.i - 1], next = this.data.journeys[jn.i + 1];
    this.panel.innerHTML = `
      <button class="x" aria-label="Back to all journeys"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <span class="ch-kick">Journey · ${esc(e.name)} · ${esc(this.yrText(jn))}</span>
      <h3>${esc(jn.title)}</h3>
      ${jn.lede ? `<p class="gm-lede">${esc(jn.lede)}</p>` : ''}
      ${jn.ref ? `<p class="ch-when"><i>${esc(jn.ref)}</i></p>` : ''}
      ${who ? `<div class="gm-ppl"><button data-p="${who.i}"><b>${esc((displayName(who) || '?')[0])}</b>${esc(displayName(who))}</button></div>` : ''}
      <div class="jr-ctl">
        <button class="jr-play" data-play>${this.playing ? '❚❚ Pause the walk' : this._playK ? '▶ Resume the walk' : '▶ Walk the journey'}</button>
        <div class="jr-speed" title="Walk speed"><span>Speed</span>${[0.5, 1, 2].map(r => `<button data-r="${r}"${this.rate === r ? ' class="on"' : ''}>${r === 0.5 ? '½' : r}×</button>`).join('')}</div>
      </div>
      <div class="jr-stops">${jn.stops.map((p, k) => `
        <button class="jr-stop${k === this.stop ? ' on' : ''}" data-stop="${k}">
          <i>${p.pb ? '·' : k + 1}</i>
          <span><b>${esc(p.name)}</b>${p.pb ? ' <em>passed by</em>' : ''}<small>${esc(this.dateText(p))}${p.ref ? ' · ' + esc(p.ref) : ''}</small></span>
        </button>`).join('')}</div>
      <div class="gm-turn">
        ${prev ? `<button data-go="${prev.i}">← ${esc(prev.title)}</button>` : '<span></span>'}
        ${next ? `<button data-go="${next.i}">${esc(next.title)} →</button>` : '<span></span>'}
      </div>`;
  }
  yrText(jn) {
    const f = y => y < 0 ? `${-y} BC` : `AD ${y}`;
    return jn.ya === jn.yb ? f(jn.ya) : `${f(jn.ya)} – ${f(jn.yb)}`;
  }

  closePop() { this.pop.hidden = true; }
  showPop(p, k) {
    const jn = this.journey();
    const born = p.pl >= 0 ? (this.data.places[p.pl] || []) : [];
    this.pop.innerHTML = `
      <button class="x" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <span class="ch-kick">stop ${k + 1} of ${jn.stops.length}${p.pb ? ' · passed by' : ''}</span>
      <h3>${esc(p.name)}</h3>
      <p class="ch-when"><b>${esc(this.dateText(p))}</b>${p.osis ? ' · ' + refLink(p.osis) : p.ref ? ' · ' + esc(p.ref) : ''}</p>
      ${jn ? `<p class="ch-when"><i>${esc(jn.title)}</i></p>` : ''}`;
    this.pop.hidden = false;
    const x = this.X(p.x), y = this.Y(p.y);
    const ph = this.pop.offsetHeight || 220;
    this.pop.style.left = clamp(x + 16, 8, Math.max(8, innerWidth - this.pop.offsetWidth - 8)) + 'px';
    this.pop.style.top = clamp(y - 40, this.top + 4, Math.max(this.top + 4, innerHeight - ph - 50)) + 'px';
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
          const dd = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]);
          if (pinchD) this.zoomAt((a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, dd / pinchD);
          pinchD = dd;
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
        if (h) { this.stop = h.k; this.renderPanel(); this.showPop(h.p, h.k); this.draw(); }
        else { this.stop = -1; this.closePop(); this.draw(); }
      }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => { this.tip.hidden = true; });
    c.addEventListener('wheel', e => {
      e.preventDefault();
      this.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)));
    }, { passive: false });
    this.host.querySelector('.jr-base').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      this.base = b.dataset.b; localStorage.setItem('jrn-base', this.base);
      this.host.querySelectorAll('.jr-base button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
      this.draw();
    });
    this.host.querySelector('.ch-zoom').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      this.zoomAt(this.W / 2, (this.H + this.top) / 2, b.dataset.z === 'in' ? 1.5 : 1 / 1.5);
    });
    this.panel.addEventListener('click', e => {
      if (e.target.closest('.x')) { this.clear(); return; }
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.j != null) return this.select(+b.dataset.j);
      if (b.dataset.go != null) return this.select(+b.dataset.go);
      if (b.dataset.p != null) return this.hooks.onOpen(DB.people[+b.dataset.p]);
      if (b.dataset.play != null) return this.play();
      if (b.dataset.r != null) {
        this.rate = +b.dataset.r; localStorage.setItem('jrn-rate', this.rate);
        this.panel.querySelectorAll('[data-r].on').forEach(x => x.classList.remove('on'));
        b.classList.add('on');
        return;
      }
      if (b.dataset.stop != null) {
        const jn = this.journey(); if (!jn) return;
        const k = +b.dataset.stop, p = jn.stops[k];
        this.stop = k;
        if (this._playK && !this.playing) this._playK = k + 1;   // paused walk resumes from here
        this.panel.querySelectorAll('[data-stop].on').forEach(x => x.classList.remove('on'));
        b.classList.add('on');
        this.flyTo(this.stopBox(p), 700);
        this.showPop(p, k);
        this.draw();
      }
    });
    this.pop.addEventListener('click', e => {
      if (e.target.closest('.x')) return this.closePop();
    });
  }

  nearest(x, y) {
    if (!this.hits) return null;
    let best = null;
    for (const h of this.hits) {
      const d = Math.hypot(x - h.x, y - h.y);
      if (d <= Math.max(h.r, 14) && (!best || d < best.d)) best = { ...h, d };
    }
    return best;
  }
  hover(e) {
    const h = this.nearest(e.clientX, e.clientY);
    if (!h) { this.tip.hidden = true; this.canvas.style.cursor = 'grab'; return; }
    this.canvas.style.cursor = 'pointer';
    this.tip.innerHTML = `<b>${esc(h.p.name)}</b><span>${esc(this.dateText(h.p))}${h.p.ref ? ' · ' + esc(h.p.ref) : ''}</span>`;
    this.tip.hidden = false;
    this.tip.style.left = clamp(e.clientX + 12, 8, this.W - this.tip.offsetWidth - 8) + 'px';
    this.tip.style.top = clamp(e.clientY - 38, this.top + 2, this.H - 40) + 'px';
  }
}
