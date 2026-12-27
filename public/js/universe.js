import * as THREE from 'three';
import { LineSegments2 } from '../vendor/LineSegments2.js';
import { LineSegmentsGeometry } from '../vendor/LineSegmentsGeometry.js';
import { LineMaterial } from '../vendor/LineMaterial.js';
import { DB, goldEdge, esc } from './data.js';
import { cardArt } from './art.js';

const BG = 0xf7f4ee;
const FOG_NEAR = 140, FOG_FAR = 560;
const SIZE = [0, 2.0, 3.0, 4.4, 6.2, 10];
const PLATE_SCALE = [0, .7, .8, .92, 1.12, 1.4];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// flat (mobile) tree: half-width of the layout and camera height limits
const HALF = 46, H_MIN = 55, H_MAX = 420, H_DEF = 240, TREE_DIST = 230;

const nodeVert = `
attribute float aSize; attribute float aKind; attribute float aGold; attribute float aDim; attribute float aHover;
uniform float uScale; uniform float uTime; uniform float uFog;
varying float vKind; varying float vGold; varying float vDim; varying float vFog; varying float vHover; varying float vSeed;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float k = aKind > 1.5 ? 6.0 : (abs(aKind) > 0.5 ? 4.2 : 2.3);
  float pulse = aKind > 0.5 ? 1.0 + 0.05 * sin(uTime * 1.6 + position.z) : 1.0;
  gl_PointSize = min(340.0, aSize * k * uScale / -mv.z * (1.0 + aHover * 0.45) * pulse);
  gl_Position = projectionMatrix * mv;
  vKind = aKind; vGold = aGold; vDim = aDim; vHover = aHover; vSeed = position.x * 0.13 + position.z * 0.07;
  vFog = uFog * smoothstep(${FOG_NEAR.toFixed(1)}, ${FOG_FAR.toFixed(1)}, -mv.z);
}`;
const nodeFrag = `
uniform float uTime;
varying float vKind; varying float vGold; varying float vDim; varying float vFog; varying float vHover; varying float vSeed;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0; uv.y = -uv.y;
  float r = length(uv); if (r > 1.0) discard;
  float k = vKind > 1.5 ? 6.0 : (abs(vKind) > 0.5 ? 4.2 : 2.3);
  float r0 = 1.0 / k;
  float a = atan(uv.y, uv.x);
  vec3 col; float alpha;
  float core = 1.0 - smoothstep(r0 * 0.86, r0, r);
  if (vKind > 0.5) {
    // walking with the Lord: radiant light
    float n = vKind > 1.5 ? 16.0 : 9.0;
    float rays = pow(0.5 + 0.5 * cos(a * n + uTime * 0.35 + vSeed), 6.0) * (1.0 - smoothstep(r0, 1.0, r));
    float glow = exp(-(r - r0) * (vKind > 1.5 ? 3.2 : 5.0)) * (1.0 - smoothstep(0.75, 1.0, r));
    vec3 warm = vec3(1.0, 0.86, 0.48);
    col = mix(warm, vec3(1.0, 0.985, 0.94), core);
    float ring = smoothstep(r0 * 0.7, r0 * 0.86, r) * core;
    col = mix(col, vec3(0.82, 0.62, 0.18), ring * 0.9);
    alpha = max(core, glow * 0.55 + rays * 0.45);
  } else if (vKind < -0.5) {
    // not walking with the Lord: drifting dark haze
    vec2 q = uv * 2.4 + vec2(uTime * 0.09 + vSeed, -uTime * 0.06);
    float smoke = noise(q) * 0.6 + noise(q * 2.1 + 3.0) * 0.4;
    float haze = (1.0 - smoothstep(r0, 1.0, r)) * (0.45 + 0.75 * smoke);
    col = mix(vec3(0.16, 0.13, 0.2), vec3(0.24, 0.2, 0.29), core);
    alpha = max(core, haze * 0.62);
  } else {
    float glow = exp(-(r - r0) * 9.0) * (1.0 - smoothstep(0.6, 1.0, r));
    col = mix(vec3(0.64, 0.68, 0.75), vec3(0.47, 0.52, 0.6), core * (1.0 - smoothstep(0.0, r0, r) * 0.5));
    alpha = max(core, glow * 0.25);
  }
  if (vGold > 0.5) {
    float g = smoothstep(r0 * 1.05, r0 * 1.2, r) * (1.0 - smoothstep(r0 * 1.32, r0 * 1.5, r));
    col = mix(col, vec3(0.86, 0.66, 0.2), g);
    alpha = max(alpha, g * 0.95);
  }
  if (vHover > 0.5) {
    float h = smoothstep(r0 * 1.55, r0 * 1.7, r) * (1.0 - smoothstep(r0 * 1.85, r0 * 2.0, r));
    col = mix(col, vec3(0.11, 0.15, 0.2), h); alpha = max(alpha, h);
  }
  alpha *= vDim * (1.0 - vFog);
  col = mix(col, vec3(0.97, 0.957, 0.933), (1.0 - vDim) * 0.6);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha);
}`;

export class Universe {
  constructor(canvas, plates, hooks) {
    this.canvas = canvas; this.plates = plates; this.hooks = hooks;
    this.P = DB.people;
    this.flat = !!hooks.flat;
    if (this.flat) flatten(this.P);
    this.vel = { x: 0, z: 0 }; this.coast = false;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setClearColor(BG, 1);
    this.scene = new THREE.Scene();
    if (!this.flat) this.scene.fog = new THREE.Fog(BG, FOG_NEAR, FOG_FAR);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1400);
    // ortho camera for the flat tree views — zero perspective
    this.camFlat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 6000);
    this.acam = this.camera;
    this.clock = new THREE.Clock();
    this.zMin = Math.min(...DB.eras.map(e => e.z1)) - 20; this.zMax = 160;
    const start = DB.people.find(p => p.slug === 'god_1324');
    this.rig = { tx: 0, ty: 0, tz: 10, dist: 150, yaw: 0.42, pitch: 0.22, h: H_DEF };
    this.goal = { ...this.rig };
    this.focus = null; this.hover = null; this.filter = null;
    this.related = new Map();
    this.platePool = new Map();
    this.visible = [];
    this.frame = 0;
    this.build();
    this.bind();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.renderer.setAnimationLoop(() => this.tick());
    void start;
  }

  build() {
    const P = this.P, n = P.length;
    const pos = new Float32Array(n * 3), size = new Float32Array(n), kind = new Float32Array(n), gold = new Float32Array(n);
    this.dim = new Float32Array(n).fill(1); this.hov = new Float32Array(n);
    P.forEach((p, i) => {
      pos.set([p.x, p.y, p.z], i * 3);
      size[i] = SIZE[p.tier] * (p.slug === 'jesus_905' ? 1.25 : 1);
      kind[i] = p.align; gold[i] = p.gold || p.jesus ? 1 : 0;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
    g.setAttribute('aGold', new THREE.BufferAttribute(gold, 1));
    g.setAttribute('aDim', new THREE.BufferAttribute(this.dim, 1));
    g.setAttribute('aHover', new THREE.BufferAttribute(this.hov, 1));
    this.nodeUniforms = { uScale: { value: 1 }, uTime: { value: 0 }, uFog: { value: this.flat ? 0 : 1 } };
    this.nodes = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: nodeVert, fragmentShader: nodeFrag, uniforms: this.nodeUniforms, transparent: true, depthWrite: false,
    }));
    this.nodes.renderOrder = 3;
    this.nodes.frustumCulled = false;
    this.scene.add(this.nodes);

    // family lines (plain) + gold lines
    const plain = [], goldPos = [];
    for (const [a, b, t] of DB.edges) {
      if (t === 3) continue;
      const A = P[a], B = P[b];
      (goldEdge(a, b, t) ? goldPos : plain).push(A.x, A.y, A.z, B.x, B.y, B.z);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(plain, 3));
    this.plainMat = new THREE.LineBasicMaterial({ color: 0x7d8799, transparent: true, opacity: 0.26, depthWrite: false });
    this.scene.add(new THREE.LineSegments(lg, this.plainMat));

    const gg = new LineSegmentsGeometry().setPositions(goldPos);
    this.goldMat = new LineMaterial({ color: 0xcfa02c, linewidth: 2.2, transparent: true, opacity: 0.85, depthWrite: false });
    this.goldMat.fog = true;
    const goldLines = new LineSegments2(gg, this.goldMat); goldLines.computeLineDistances();
    this.scene.add(goldLines);
    this.shimmerMat = new LineMaterial({ color: 0xfff2c0, linewidth: 3.4, transparent: true, opacity: 0.9, dashed: true, dashSize: 4, gapSize: 22, depthWrite: false });
    this.shimmerMat.fog = true;
    const shimmer = new LineSegments2(gg, this.shimmerMat); shimmer.computeLineDistances();
    this.scene.add(shimmer);
    this.lineMats = [this.goldMat, this.shimmerMat];

    // golden thread: the line from Adam to Jesus
    const chain = []; let cur = DB.jesus;
    while (cur) {
      chain.push(new THREE.Vector3(cur.x, cur.y, cur.z));
      const ps = cur.parents.map(i => P[i]).filter(x => x.gold && x.slug !== 'god_1324');
      cur = ps.find(x => !x.female) || ps[0];
    }
    if (chain.length > 3) {
      const curve = new THREE.CatmullRomCurve3(chain.reverse(), false, 'centripetal');
      const segs = chain.length * 8;
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 0.5, 8, false), new THREE.MeshBasicMaterial({ color: 0xe2b94a, transparent: true, opacity: 0.6, depthWrite: false }));
      const halo = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 1.6, 8, false), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.22, depthWrite: false }));
      this.scene.add(halo, tube);
      this.tubes = [halo, tube];
    }

    // era rings + labels
    this.eraEls = DB.eras.map((e, i) => {
      if (this.flat) {
        // top-down: a tinted band per era with a divider line at its start
        const W = HALF * 2 + 40, col = new THREE.Color(e.accent);
        const band = new THREE.Mesh(new THREE.PlaneGeometry(W, e.z0 - e.z1 + 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: i % 2 ? 0.07 : 0.035, depthWrite: false }));
        band.rotation.x = -Math.PI / 2; band.position.set(0, -1, (e.z0 + e.z1) / 2); band.renderOrder = -2;
        const rule = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.7), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, depthWrite: false }));
        rule.rotation.x = -Math.PI / 2; rule.position.set(0, -0.5, e.z0 + 20); rule.renderOrder = -1;
        this.scene.add(band, rule);
      } else {
        const ring = new THREE.Mesh(new THREE.RingGeometry(84, 85.2, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(e.accent), transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }));
        ring.position.z = e.z0;
        this.scene.add(ring);
        (this.eraRings || (this.eraRings = [])).push(ring);
      }
      const el = document.createElement('div');
      el.className = 'era-label';
      el.innerHTML = `<small>${esc(rangeLabel(e))}</small>${esc(e.name)}`;
      this.plates.appendChild(el);
      return { e, el, v: new THREE.Vector3(0, 98, e.z0) };
    });

    // dust motes drifting through time
    const dn = 2200, dp = new Float32Array(dn * 3);
    for (let i = 0; i < dn; i++) {
      const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 120;
      dp.set([Math.cos(a) * r, Math.sin(a) * r * .8, this.zMax - Math.random() * (this.zMax - this.zMin)], i * 3);
    }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xd9b75a, size: 0.9, transparent: true, opacity: 0.45, depthWrite: false }));
    this.scene.add(this.dust);
    this.dust.visible = !this.flat;

    // label candidates
    this.byTier = [...P].sort((a, b) => b.tier - a.tier || b.mentions - a.mentions);
    this.focusMat = new LineMaterial({ color: 0x334155, linewidth: 1.8, transparent: true, opacity: 0.9, depthWrite: false });
    this.focusGoldMat = new LineMaterial({ color: 0xd6a52a, linewidth: 4, transparent: true, opacity: 1, depthWrite: false });
    this.lineMats.push(this.focusMat, this.focusGoldMat);
  }

  // ------------------------------------------------------------ interaction
  bind() {
    if (this.flat) return this.bindFlat();
    const c = this.canvas;
    let drag = null, pinch = null;
    const pts = new Map();
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      drag = { x: e.clientX, y: e.clientY, moved: 0 };
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), y: (a.y + b.y) / 2 }; }
      this.userActive();
    });
    c.addEventListener('pointermove', e => {
      if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), y = (a.y + b.y) / 2;
        this.goal.dist = clamp(this.goal.dist * pinch.d / d, 30, 320);
        this.moveTime((y - pinch.y) * 1.2);
        pinch = { d, y }; return;
      }
      if (drag && pts.size === 1) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        if (drag.moved > 4) {
          c.classList.add('dragging');
          if (this._fctx) {
            const [lo, hi] = this.panBounds || [-90, 90];
            this.goal.tx = clamp(this.goal.tx + dx * 0.16 * (this.goal.dist / 160), lo, hi);
            this.goal.tz = clamp(this.goal.tz - dy * 0.16 * (this.goal.dist / 160), this.zMin, this.zMax);
          } else {
            this.goal.yaw -= dx * 0.005; this.goal.pitch = clamp(this.goal.pitch + dy * 0.004, -1.25, 1.25);
          }
        }
        drag.x = e.clientX; drag.y = e.clientY; return;
      }
      this.pointer = { x: e.clientX, y: e.clientY };
    });
    const end = e => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (drag && drag.moved <= 6 && e.type === 'pointerup') {
        const hit = this.pick(e.clientX, e.clientY, e.pointerType === 'touch' ? 26 : 14);
        if (hit) this.hooks.onPick(hit); else this.hooks.onEmpty && this.hooks.onEmpty();
      }
      if (!pts.size) { drag = null; c.classList.remove('dragging'); }
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => { this.pointer = null; this.setHover(null); });
    c.addEventListener('wheel', e => {
      e.preventDefault();
      this.userActive();
      if (e.ctrlKey) this.goal.dist = clamp(this.goal.dist * Math.exp(e.deltaY * 0.01), 30, 320);
      else this.moveTime(e.deltaY * (e.deltaMode === 1 ? 16 : 1) * 0.55 + e.deltaX * 0.2);
    }, { passive: false });
    this.plates.addEventListener('click', e => {
      const el = e.target.closest('.plate'); if (!el) return;
      const p = this.P[+el.dataset.i]; if (p) this.hooks.onPick(p);
    });
    this.plates.addEventListener('pointerover', e => {
      const el = e.target.closest('.plate'); if (el) this.setHover(this.P[+el.dataset.i]);
    });
  }
  // top-down tree: one finger scrolls/pans with momentum, two fingers pinch-zoom, tap selects
  bindFlat() {
    const c = this.canvas, pts = new Map();
    let drag = null, pinch = null;
    const wpp = () => this.visH(this.rig.h) / innerHeight;
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.coast = false; this.vel.x = this.vel.z = 0;
      if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, moved: 0, t: performance.now() };
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (drag) drag.moved = 99;
      }
      this.userActive();
    });
    c.addEventListener('pointermove', e => {
      if (pts.has(e.pointerId) && e.pointerType === 'mouse' && !e.buttons) { pts.delete(e.pointerId); pinch = null; drag = null; c.classList.remove('dragging'); }
      if (!pts.has(e.pointerId)) { if (e.pointerType === 'mouse') this.pointer = { x: e.clientX, y: e.clientY }; return; }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
        const k = wpp();
        this.pan((x - pinch.x) * k, (y - pinch.y) * k);
        this.goal.h = this.rig.h = clamp(this.rig.h * pinch.d / Math.max(20, d), H_MIN, H_MAX);
        pinch = { d, x, y }; return;
      }
      if (drag && pts.size === 1) {
        const now = performance.now(), dx = e.clientX - drag.x, dy = e.clientY - drag.y, dt = Math.max(8, now - drag.t) / 1000;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        const k = wpp();
        this.pan(dx * k, dy * k);
        this.vel.x = this.vel.x * 0.6 + dx * k / dt * 0.4;
        this.vel.z = this.vel.z * 0.6 + dy * k / dt * 0.4;
        drag.x = e.clientX; drag.y = e.clientY; drag.t = now;
        if (drag.moved > 6) c.classList.add('dragging');
      }
    });
    const end = e => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (drag && !pts.size) {
        if (drag.moved <= 8 && e.type === 'pointerup') {
          const hit = this.plateAt(e.clientX, e.clientY) || this.pick(e.clientX, e.clientY, e.pointerType === 'touch' ? 24 : 14);
          if (hit) this.hooks.onPick(hit); else this.hooks.onEmpty && this.hooks.onEmpty();
        } else if (performance.now() - drag.t < 90 && Math.hypot(this.vel.x, this.vel.z) > 6) this.coast = true;
        drag = null; c.classList.remove('dragging');
      }
      if (pts.size === 1) { const [p] = [...pts.values()]; drag = { x: p.x, y: p.y, moved: 99, t: performance.now() }; }
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => { this.pointer = null; this.setHover(null); });
    c.addEventListener('wheel', e => {
      e.preventDefault(); this.userActive(); this.coast = false;
      if (e.ctrlKey) this.goal.h = clamp(this.goal.h * Math.exp(e.deltaY * 0.01), H_MIN, H_MAX);
      else this.pan(-e.deltaX * wpp(), -e.deltaY * (e.deltaMode === 1 ? 16 : 1) * wpp());
    }, { passive: false });
  }
  visH(h) { return 2 * h * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)); }
  pan(dx, dz) {
    const [lo, hi] = this.panBounds || [-HALF, HALF];
    this.goal.tx = this.rig.tx = clamp(this.rig.tx + dx, lo, hi);
    this.goal.tz = this.rig.tz = clamp(this.rig.tz + dz, this.zMin, this.zMax);
  }
  plateAt(x, y) {
    for (const k of this.visible) {
      const el = this.platePool.get(k.p.i); if (!el || +el.style.opacity < 0.3) continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4) return k.p;
    }
    return null;
  }
  userActive() { this.hooks.onUser && this.hooks.onUser(); }
  moveTime(delta) {
    this.goal.tz = clamp(this.goal.tz - delta, this.zMin, this.zMax);
    if (!this.lockFocus && !this.flat && !this._fctx) { this.goal.tx *= 0.6; this.goal.ty *= 0.6; }
    this.lockFocus = false;
  }
  setTimeZ(z, instant) { this.coast = false; this.goal.tz = clamp(z, this.zMin, this.zMax); if (!this.flat && !this._fctx) { this.goal.tx = 0; this.goal.ty = 0; } if (instant) this.rig.tz = this.goal.tz; }
  get timeZ() { return this.rig.tz; }

  flyTo(p, { dist } = {}) {
    if (this.flat) {
      // frame the person and their immediate family between the top bar and the bottom sheet
      this.coast = false;
      if ((this.fam || this.conn) && this.focus === p) {
        const h = 150, topPx = 150, botPx = innerHeight - 215;
        this.goal.h = h; this.goal.tx = p.x;
        this.goal.tz = clamp(p.z + ((topPx + botPx) / 2 - innerHeight / 2) * this.visH(h) / innerHeight, this.zMin, this.zMax);
        const vh = this.visH(this.rig.h), gap = this.goal.tz - this.rig.tz;
        if (Math.abs(gap) > vh * 1.2) this.rig.tz = this.goal.tz - Math.sign(gap) * vh * 0.6;
        return;
      }
      const fam = [p, ...[...p.parents, ...p.children, ...p.partners].map(i => this.P[i])];
      const zs = fam.map(q => q.z), xs = fam.map(q => q.x);
      let z0 = Math.min(...zs), z1 = Math.max(...zs);
      const x0 = Math.min(...xs), x1 = Math.max(...xs);
      const topPx = 150, botPx = innerHeight - 215, usable = Math.max(120, botPx - topPx), t2 = this.visH(1);
      const hz = (z1 - z0 + 14) * innerHeight / usable / t2, hw = (x1 - x0 + 18) / this.camera.aspect / t2;
      const h = clamp(Math.max(hz, hw, 95), H_MIN, H_MAX);
      if (hz > H_MAX) z0 = z1 = p.z;
      this.goal.h = h;
      this.goal.tx = clamp((x0 + x1) / 2, -HALF, HALF);
      this.goal.tz = clamp((z0 + z1) / 2 + ((topPx + botPx) / 2 - innerHeight / 2) * this.visH(h) / innerHeight, this.zMin, this.zMax);
      const vh = this.visH(this.rig.h), gap = this.goal.tz - this.rig.tz;
      if (Math.abs(gap) > vh * 1.2) this.rig.tz = this.goal.tz - Math.sign(gap) * vh * 0.6;
      return;
    }
    if (this.famView === 'fam' && this.fam && this.focus === p) {
      const ppu = innerHeight / this.visH(TREE_DIST);
      this.goal.dist = TREE_DIST;
      this.goal.tx = p.x - (innerWidth * 0.5 - Math.min(innerWidth * 0.4, innerWidth - 420)) / ppu;
      this.goal.tz = p.z - 30 / ppu;
      return;
    }
    if ((this.fam || this.conn) && this.focus === p) {
      const pts = [...(this._orig ? this._orig.keys() : [p.i])].map(i => this.P[i]);
      const z0 = Math.min(...pts.map(q => q.z)), z1 = Math.max(...pts.map(q => q.z));
      const x0 = Math.min(...pts.map(q => q.x)), x1 = Math.max(...pts.map(q => q.x));
      const zSpan = z1 - z0 + 30, xSpan = x1 - x0 + 30;
      this.goal.tz = (z0 + z1) / 2;
      this.goal.dist = clamp(Math.max(zSpan, xSpan / this.camera.aspect) / this.visH(1), 120, 380);
      // camera up=+z mirrors x: anchor the focused person at ~35% of the width, left of the peek card
      const ppu = innerHeight / this.visH(this.goal.dist);
      this.goal.tx = p.x + (innerWidth * 0.35 - innerWidth / 2) / ppu;
      return;
    }
    this.goal.tx = p.x * 0.85; this.goal.ty = p.y * 0.85; this.goal.tz = p.z;
    this.goal.dist = dist || clamp(46 + p.tier * 9, 50, 110);
    const ang = Math.atan2(p.x, 60);
    this.goal.yaw = this.rig.yaw + wrapAngle(ang * 0.6 + 0.25 - this.rig.yaw) * 0.6;
    this.goal.pitch = clamp(0.16 + p.y * 0.004, -0.4, 0.6);
    this.lockFocus = true;
  }

  setFocus(p) {
    this.closeFamily();
    this.focus = p;
    this.related.clear();
    if (this.focusLines) { this.scene.remove(this.focusLines, this.focusGold); this.focusLines.geometry.dispose(); this.focusGold.geometry.dispose(); this.focusLines = null; }
    if (p) {
      const P = this.P, add = (arr, label) => arr.forEach(i => { if (!this.related.has(i)) this.related.set(i, label(P[i])); });
      add(p.parents, q => q.female ? 'Mother' : 'Father');
      add(p.partners, q => q.female ? 'Wife' : 'Husband');
      add(p.children, q => q.female ? 'Daughter' : 'Son');
      add(p.siblings, q => q.female ? 'Sister' : 'Brother');
      if (p.jesus) this.related.set(DB.jesus.i, 'Jesus');
      if (p === DB.jesus) add(DB.jesus.jesusLinks, () => 'Connected');
      this.related.delete(p.i);
      const pl = [], gl = [];
      for (const [i] of this.related) {
        const q = P[i];
        const isGold = (p === DB.jesus || q === DB.jesus) ? true : (p.parents.includes(i) ? goldEdge(i, p.i, 0) : p.children.includes(i) ? goldEdge(p.i, i, 0) : p.partners.includes(i) ? goldEdge(p.i, i, 1) : false);
        (isGold ? gl : pl).push(p.x, p.y, p.z, q.x, q.y, q.z);
      }
      const mk = (arr, mat) => { const g = new LineSegmentsGeometry(); if (arr.length) g.setPositions(arr); else g.setPositions([0, 0, 0, 0, 0, 0]); const l = new LineSegments2(g, mat); l.visible = arr.length > 0; l.renderOrder = 4; return l; };
      this.focusLines = mk(pl, this.focusMat); this.focusGold = mk(gl, this.focusGoldMat);
      this.scene.add(this.focusLines, this.focusGold);
    }
    this.applyDim();
  }
  setFilter(fn) { this.filter = fn; this.applyDim(); }
  applyDim() {
    const P = this.P, f = this.filter, foc = this.focus;
    for (let i = 0; i < P.length; i++) {
      let d = f && !f(P[i]) ? 0.1 : 1;
      const act = this.famView === 'conn' ? this.conn : this.fam;
      if (act) {
        const g = act.get(i);
        d = g === undefined ? 0 : Math.max(0.55, 1 - 0.15 * Math.abs(g));
      } else if (foc && d === 1 && i !== foc.i && !this.related.has(i)) d = 0.4;
      this.dim[i] = d;
    }
    this.nodes.geometry.attributes.aDim.needsUpdate = true;
    this.frame = 0;
  }

  // ------------------------------------------------------------ family focus (while the card is open)
  openFamily(p) {
    this.closeFamily();
    const P = this.P, fam = new Map([[p.i, 0]]);
    const dEdges = [], aEdges = [];
    let cur = [p.i];
    for (let g = -1; g >= -4 && cur.length; g--) {
      const next = [];
      for (const i of cur) for (const c of P[i].children) {
        dEdges.push([i, c, -g]);
        if (!fam.has(c)) { fam.set(c, g); next.push(c); }
      }
      if (fam.size > 140) break;
      cur = next;
    }
    cur = [p.i];
    for (let g = 1; g <= 4 && cur.length; g++) {
      const next = [];
      for (const i of cur) for (const par of P[i].parents) {
        aEdges.push([par, i, g]);
        if (!fam.has(par)) { fam.set(par, g); next.push(par); }
      }
      if (fam.size > 140) break;
      cur = next;
    }
    for (const s of p.partners) if (!fam.has(s)) fam.set(s, 0);
    for (const s of p.siblings) if (!fam.has(s)) fam.set(s, 0);
    // descendants' spouses: the other parent of each descendant, so every child shows both parents
    const inlaw = new Map();
    for (const [c, g] of [...fam]) if (g < 0) for (const q of P[c].parents) if (!fam.has(q)) {
      const partner = P[c].parents.find(x => x !== q && fam.has(x));
      if (partner !== undefined) { fam.set(q, fam.get(partner)); inlaw.set(q, partner); }
    }
    const conn = new Map();
    if (p === DB.jesus) for (const i of p.jesusLinks) if (!conn.has(i)) conn.set(i, 0);
    if (p.jesus) conn.set(DB.jesus.i, 0);
    conn.delete(p.i);
    if (fam.size < 2 && !conn.size) { this.fam = null; this.conn = null; this.famViews = []; return; }
    this.fam = fam.size > 1 ? fam : null;
    this.conn = conn.size ? conn : null;
    this.famViews = [...(this.conn ? ['conn'] : []), ...(this.fam ? ['fam'] : [])];
    this.famView = this.famViews[0];
    this._fctx = { p, aEdges, dEdges, inlaw, unknown: !!this.fam && p.children.some(c => P[c].parents.every(x => x === p.i)) };
    this.famLines = []; this.famMats = []; this.connLines = [];
    this._famRestore = [
      [this.plainMat, this.plainMat.opacity],
      [this.goldMat, this.goldMat.opacity],
      [this.shimmerMat, this.shimmerMat.opacity],
      [this.focusMat, this.focusMat.opacity],
      [this.focusGoldMat, this.focusGoldMat.opacity],
    ];
    this.plainMat.opacity = 0;
    this.goldMat.opacity = 0.15; this.shimmerMat.opacity = 0.1;
    this.focusMat.opacity = 0; this.focusGoldMat.opacity = 0.45;
    // the family gets its own tidy layout, so hide everything drawn at the old positions
    this.goldMat.opacity = 0; this.shimmerMat.opacity = 0; this.focusGoldMat.opacity = 0;
    for (const t of this.tubes || []) t.visible = false;
    this.setFamilyView(this.famView, true);
  }
  setFamilyView(v, initial) {
    if (v && (this.famViews || []).includes(v)) this.famView = v;
    if (!this._fctx) return;
    this.relayout();
    this.buildViewLines();
    this.applyDim();
    this.frame = 0;
    if (!initial && this.focus) this.flyTo(this.focus);
  }
  clearViewLines() {
    for (const l of [...(this.famLines || []), ...(this.connLines || [])]) { this.scene.remove(l); l.geometry.dispose(); }
    this.famLines = []; this.connLines = [];
    this.lineMats = this.lineMats.filter(m => !(this.famMats || []).includes(m));
    for (const m of this.famMats || []) m.dispose();
    this.famMats = [];
    if (this.famUnknownEl) { this.famUnknownEl.remove(); this.famUnknownEl = null; this.famUnknown = null; }
  }
  buildViewLines() {
    this.clearViewLines();
    const P = this.P, { p, aEdges, dEdges, unknown } = this._fctx;
    const mkLine = (arr, color, width, op, dashed = false, target) => {
      if (!arr.length) return;
      const g2 = new LineSegmentsGeometry(); g2.setPositions(arr);
      const m = new LineMaterial({ color, linewidth: width, transparent: true, opacity: op, depthWrite: false, dashed, dashSize: 3, gapSize: 4 });
      m.resolution.set(innerWidth, innerHeight);
      const l = new LineSegments2(g2, m); l.computeLineDistances(); l.renderOrder = 5;
      this.scene.add(l); (target || this.famLines).push(l); this.famMats.push(m);
    };
    const mkSeg = (list, color, width, op, dashed) => {
      const arr = [];
      for (const [a, b] of list) arr.push(P[a].x, P[a].y, P[a].z, P[b].x, P[b].y, P[b].z);
      mkLine(arr, color, width, op, dashed);
    };
    const T = this.famView === 'fam' && this._fctx.tree;
    if (T) {
      const flat2 = list => { const r = []; for (const [x1, z1, x2, z2] of list) r.push(x1, 0, z1, x2, 0, z2); return r; };
      for (let d = 1; d <= 4; d++) mkLine(flat2(T.kids.filter(q => q[4] === d)), 0x3f8f8a, 2.6 - (d - 1) * 0.3, 1 - (d - 1) * 0.15);
      mkLine(flat2(T.anc), 0xb07f3a, 2.4, 0.95);
      mkLine(flat2(T.rails), 0xc65d7b, 2.2, 0.95);
      mkLine(flat2(T.urails), 0xc65d7b, 2, 0.65, true);
      mkLine(flat2(T.gold), 0xd6a52a, 3.6, 1);
    }
    if (this.famView === 'fam' && this.fam) {
      if (!T) {
        for (let d = 1; d <= 4; d++) {
          mkSeg(aEdges.filter(e => e[2] === d), 0xc08a3e, 4.0 - d * 0.45, 1 - (d - 1) * 0.22);
          mkSeg(dEdges.filter(e => e[2] === d), 0x3f8f8a, 4.0 - d * 0.45, 1 - (d - 1) * 0.22);
        }
        mkSeg(p.siblings.map(s => [p.i, s]), 0x87909f, 1.7, 0.7);
        mkSeg(p.partners.map(s => [p.i, s]), 0xc65d7b, 4.8, 1);
      }
      // unknown spouse: child(ren) with no other parent recorded -> empty card
      if (unknown && (!T || this._fctx.uSlot)) {
        const u = this._fctx.uSlot ? { x: this._fctx.uSlot[0], y: 0, z: this._fctx.uSlot[1] } : { x: p.x + 14, y: p.y + 5, z: p.z };
        this.famUnknown = u;
        if (!T) mkLine([p.x, p.y, p.z, u.x, u.y, u.z], 0xc65d7b, 2.2, 0.55, true);
        const el = document.createElement('div');
        el.className = 'plate c unknown';
        el.innerHTML = `<div class="pa"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="8" r="3.4"/><path d="M6 20c1.2-3.4 3.4-5 6-5s4.8 1.6 6 5"/></svg></div><div class="pn"><b>Unknown spouse</b><small>Not named in scripture</small></div>`;
        this.famUnknownEl = el;
        this.plates.appendChild(el);
      }
    }
    if (this.famView === 'conn' && this.conn) {
      const arr = [];
      for (const [i] of this.conn) arr.push(p.x, p.y, p.z, P[i].x, P[i].y, P[i].z);
      mkLine(arr, 0xd6a52a, 3.6, 0.95, false, this.connLines);
      mkLine(arr, 0xfff2c0, 5.4, 0.8, true, this.connLines);
    }
    this.lineMats.push(...this.famMats);
    if (this.focusLines) { this.focusLines.visible = false; this.focusGold.visible = false; }
  }
  // mobile: lay the focused family out as a tidy tree so no two members overlap;
  // rows extend sideways and the user pans left/right to see everyone
  relayout() {
    this.restoreLayout();
    const P = this.P, { p } = this._fctx, SP = 17, ROW = 20, X0 = clamp(p.x, -HALF, HALF), place = new Map();
    // spacing per row from the widest label it holds (px at the family zoom -> world units)
    const PPU = this.flat ? innerHeight / this.visH(150) : innerHeight / this.visH(TREE_DIST), relW = [90, 90, 96, 132, 150];
    const rowSP = (ids, g) => Math.max(SP, (Math.max(...ids.map(i => P[i].name.length * 7.4 + 30), relW[Math.min(4, Math.abs(g))]) + 16) / PPU);
    place.set(p.i, [X0, p.z]);
    if (this.famView === 'fam' && this.fam) {
      const fam = this.fam, gOf = i => fam.get(i), inlaw = this._fctx.inlaw || new Map();
      const px = v => v / PPU, ROWU = px(150), GAP = px(18), BUS = px(76);
      const relTxt = i => inlaw.has(i) ? `${P[i].female ? 'Wife' : 'Husband'} of ${P[inlaw.get(i)].name}` : (famRel(gOf(i), p, P[i]) || '');
      const lw = i => px(Math.max(P[i].name.length * 7.6 + 34, relTxt(i).length * 6.2 + 30) + 6);
      const UNK_W = px(104);
      const rowZ = g => g === 0 ? p.z : g > 0 ? p.z + (g + 0.5) * ROWU : p.z + g * ROWU;
      const T = { rails: [], urails: [], kids: [], anc: [], gold: [] };
      // layout runs in screen-space u (left -> right); the top-down camera mirrors world x
      const seg = (arr, u1, z1, u2, z2, d = 0) => arr.push([X0 - u1, z1, X0 - u2, z2, d]);
      const setU = (i, u, z) => place.set(i, [X0 - u, z]);
      const claimed = new Set([p.i]);
      const kw = ks => ks.length ? ks.reduce((t, n) => t + n.w, 0) + GAP * (ks.length - 1) : 0;
      // descendants: each person carries family units (one per spouse, plus "unknown")
      const build = X => {
        const kids = P[X].children.filter(c => fam.has(c) && gOf(c) === gOf(X) - 1 && !claimed.has(c));
        kids.forEach(c => claimed.add(c));
        const m = new Map();
        for (const sp of P[X].partners) if (fam.has(sp) && gOf(sp) === gOf(X) && (X === p.i || inlaw.get(sp) === X)) m.set(sp, []);
        for (const c of kids) {
          const op = P[c].parents.find(q => q !== X && fam.has(q));
          const k = op ?? -1;
          if (!m.has(k)) m.set(k, []);
          m.get(k).push(c);
        }
        const node = { i: X, units: [], center: [] };
        for (const k of [...m.keys()].sort((x, y) => (x === -1) - (y === -1))) {
          const ks = m.get(k).map(build);
          if (k === -1 && X !== p.i) node.center = ks;
          else node.units.push({ sp: k, kids: ks });
        }
        node.cw = Math.max(lw(X), kw(node.center));
        for (const u of node.units) u.w = Math.max(u.sp === -1 ? UNK_W : lw(u.sp), kw(u.kids));
        node.w = node.cw + node.units.reduce((t, u) => t + u.w + GAP, 0);
        return node;
      };
      const layKids = (ks, a, b, g, au, az, ai) => {
        if (!ks.length) return;
        const cz = rowZ(g), busZ = cz + BUS, d = Math.min(4, -g);
        let x = (a + b) / 2 - kw(ks) / 2;
        const us = [];
        for (const n of ks) { us.push([lay(n, x, g), n.i]); x += n.w + GAP; }
        const lo = Math.min(au, ...us.map(q => q[0])), hi = Math.max(au, ...us.map(q => q[0]));
        seg(T.kids, au, az, au, busZ, d); seg(T.kids, lo, busZ, hi, busZ, d);
        for (const [cu, ci] of us) {
          seg(T.kids, cu, busZ, cu, cz, d);
          if (P[ci].gold && P[ai] && P[ai].gold) { seg(T.gold, au, az, au, busZ); seg(T.gold, au, busZ, cu, busZ); seg(T.gold, cu, busZ, cu, cz); }
        }
      };
      const placeUnit = (n, u, a, b, g, xu, k) => {
        const z = rowZ(g), su = (a + b) / 2, dz = z - px(12 + 9 * k);
        const arr = u.sp === -1 ? T.urails : T.rails;
        if (u.sp === -1) this._fctx.uSlot = [X0 - su, z]; else setU(u.sp, su, z);
        seg(arr, xu, z, xu, dz); seg(arr, xu, dz, su, dz); seg(arr, su, dz, su, z);
        layKids(u.kids, a, b, g - 1, su, z, u.sp === -1 ? n.i : u.sp);
      };
      const lay = (n, L, g) => {
        const R = n.units.filter((_, k) => k % 2 === 0), Lf = n.units.filter((_, k) => k % 2 === 1);
        const xu = L + Lf.reduce((t, u) => t + u.w + GAP, 0) + n.cw / 2, z = rowZ(g);
        setU(n.i, xu, z);
        layKids(n.center, xu - n.cw / 2, xu + n.cw / 2, g - 1, xu, z, n.i);
        let r = xu + n.cw / 2 + GAP;
        R.forEach((u, k) => { placeUnit(n, u, r, r + u.w, g, xu, k); r += u.w + GAP; });
        let l = xu - n.cw / 2 - GAP;
        Lf.forEach((u, k) => { placeUnit(n, u, l - u.w, l, g, xu, k); l -= u.w + GAP; });
        return xu;
      };
      this._fctx.uSlot = null;
      const root = build(p.i);
      lay(root, -(root.units.filter((_, k) => k % 2 === 1).reduce((t, u) => t + u.w + GAP, 0) + root.cw / 2), 0);
      // siblings share a bar under the parents, on their own row just above the person
      const sz = p.z + 0.55 * ROWU, targets = [[0, p.z]];
      let rs = lw(p.i) / 2 + GAP, ls = -rs;
      p.siblings.filter(i => fam.has(i) && !place.has(i)).forEach((sb, k) => {
        const w = lw(sb), u = k % 2 === 0 ? rs + w / 2 : ls - w / 2;
        if (k % 2 === 0) rs += w + GAP; else ls -= w + GAP;
        setU(sb, u, sz); targets.push([u, sz]);
      });
      // ancestors: each couple centred over the child they lead to
      const AW = new Map();
      const parentsOf = X => P[X].parents.filter(q => fam.has(q) && gOf(q) === gOf(X) + 1);
      const aw = X => { if (!AW.has(X)) { const ps = parentsOf(X); AW.set(X, Math.max(lw(X), ps.reduce((t, q) => t + aw(q), 0) + GAP * Math.max(0, ps.length - 1))); } return AW.get(X); };
      const layAnc = (X, xu, tg) => {
        const ps = parentsOf(X).filter(q => !place.has(q)).sort((x, y) => (P[x].female ? 1 : 0) - (P[y].female ? 1 : 0));
        if (!ps.length) return;
        const z = rowZ(gOf(ps[0]));
        let a = xu - (ps.reduce((t, q) => t + aw(q), 0) + GAP * (ps.length - 1)) / 2;
        const us = ps.map(q => { const qu = a + aw(q) / 2; a += aw(q) + GAP; setU(q, qu, z); return qu; });
        const mid = us.reduce((t, v) => t + v) / us.length;
        if (us.length > 1) seg(T.rails, us[0], z, us[us.length - 1], z);
        const busZ = Math.max(...tg.map(t => t[1])) + BUS;
        const lo = Math.min(mid, ...tg.map(t => t[0])), hi = Math.max(mid, ...tg.map(t => t[0]));
        seg(T.anc, mid, z, mid, busZ); seg(T.anc, lo, busZ, hi, busZ);
        for (const [tu, tz] of tg) seg(T.anc, tu, busZ, tu, tz);
        if (P[X].gold) { const g2 = ps.find(q => P[q].gold); if (g2 !== undefined) { seg(T.gold, mid, z, mid, busZ); seg(T.gold, mid, busZ, xu, busZ); seg(T.gold, xu, busZ, xu, tg[0][1]); } }
        ps.forEach((q, k) => layAnc(q, us[k], [[us[k], z]]));
      };
      layAnc(p.i, 0, targets);
      // anyone left over goes at the end of their row
      let maxU = Math.max(0, ...[...place.values()].map(v => X0 - v[0]));
      for (const [i, g] of fam) if (!place.has(i)) { maxU += lw(i) + GAP; setU(i, maxU, rowZ(g)); }
      this._fctx.tree = T;
    } else if (this.famView === 'conn' && this.conn) {
      // order people in the sequence Jesus met them in the gospel story
      const divine = new Set(['god_1324', 'holy_spirit_7400', 'gabriel_1261'].map(sg => DB.bySlug.get(sg)).filter(Boolean).map(q => q.i));
      const order = (a, b) => (divine.has(a) ? -1 : 0) - (divine.has(b) ? -1 : 0)
        || (P[a].meet - P[b].meet) || P[b].mentions - P[a].mentions;
      const list = [...this.conn.keys()].sort(order);
      const labelU = Math.max(...list.map(i => P[i].name.length * 7.4 + 30), 110) / PPU;
      // spread the row across the width beside the card, first-met at screen left
      const usable = Math.max(160, (this.flat ? innerWidth - 24 : innerWidth - 470) / PPU);
      const COLS = clamp(Math.floor(usable / (labelU + 4)), 2, 7), SP = usable / COLS, CROW = 78 / PPU;
      if (p === DB.jesus) list.forEach((i, j) => {
        const r = Math.floor(j / COLS), c = j % COLS, n = Math.min(COLS, list.length - r * COLS);
        place.set(i, [X0 + ((n - 1) / 2 - c) * SP, p.z - (r + 1) * CROW]);
      });
      else list.forEach((i, j) => place.set(i, [X0 + (j - (list.length - 1) / 2) * SP, p.z + ROW]));
    }
    const pos = this.nodes.geometry.attributes.position;
    let lo = -HALF, hi = HALF;
    this._orig = new Map();
    for (const [i, [x, z]] of place) {
      const q = P[i];
      this._orig.set(i, [q.x, q.z]);
      q.x = x; q.z = z; pos.setXYZ(i, x, 0, z);
      lo = Math.min(lo, x - 6); hi = Math.max(hi, x + 6);
    }
    pos.needsUpdate = true;
    this.panBounds = [lo, hi];
  }
  restoreLayout() {
    if (!this._orig) return;
    const pos = this.nodes.geometry.attributes.position;
    for (const [i, [x, z]] of this._orig) { const q = this.P[i]; q.x = x; q.z = z; pos.setXYZ(i, x, q.y, z); }
    pos.needsUpdate = true;
    this._orig = null; this.panBounds = null;
  }
  closeFamily() {
    if (!this.fam && !this.conn) return;
    this.fam = null; this.conn = null; this.famViews = []; this.famView = null;
    this.clearViewLines();
    this.restoreLayout();
    this._fctx = null;
    if (this._famRestore) { for (const [m, o] of this._famRestore) m.opacity = o; this._famRestore = null; }
    for (const t of this.tubes || []) t.visible = true;
    if (!this.flat) { this.goal.pitch = 0.22; this.goal.ty = 0; }
    this.applyDim();
  }
  setHover(p) {
    if (this.hover === p) return;
    if (this.hover) this.hov[this.hover.i] = 0;
    this.hover = p;
    if (p) this.hov[p.i] = 1;
    this.nodes.geometry.attributes.aHover.needsUpdate = true;
    this.canvas.classList.toggle('hovering', !!p);
    this.hooks.onHover && this.hooks.onHover(p);
  }

  pick(x, y, radius) {
    const v = this._v || (this._v = new THREE.Vector3());
    const w = innerWidth, h = innerHeight;
    let best = null, bd = Infinity;
    const camPos = this.acam.position;
    for (const p of this.P) {
      if (this.dim[p.i] < 0.2) continue;
      v.set(p.x, p.y, p.z);
      const dist = v.distanceTo(camPos);
      if (dist > FOG_FAR * 0.8) continue;
      v.project(this.acam);
      if (v.z > 1) continue;
      const sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h;
      const rpx = Math.max(radius, SIZE[p.tier] * this.nodeUniforms.uScale.value / dist / devicePixelRatio * 0.7);
      const d = Math.hypot(sx - x, sy - y);
      if (d < rpx && d - p.tier * 2 < bd) { bd = d - p.tier * 2; best = p; }
    }
    return best;
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.nodeUniforms.uScale.value = h * this.renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    for (const m of this.lineMats) m.resolution.set(w, h);
    this.frame = 0;
  }

  sleep(on) {
    this.renderer.setAnimationLoop(on ? null : () => this.tick());
    if (!on) this.clock.getDelta();
  }
  // ------------------------------------------------------------ loop
  tick() {
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    const r = this.rig, g = this.goal, k = 1 - Math.exp(-dt * (reduceMotion ? 20 : 3.6));
    if (this.flat || this._fctx) {
      if (this.flat && this.coast) {
        this.pan(this.vel.x * dt, this.vel.z * dt);
        const f = Math.exp(-dt * 2.4); this.vel.x *= f; this.vel.z *= f;
        if (Math.hypot(this.vel.x, this.vel.z) < 3) this.coast = false;
      }
      for (const key of this.flat ? ['tx', 'tz', 'h'] : ['tx', 'tz', 'dist']) r[key] += (g[key] - r[key]) * k;
      const hh = this.flat ? r.h : r.dist, half = this.visH(hh) / 2;
      const oc = this.camFlat;
      oc.top = half; oc.bottom = -half; oc.left = -half * this.camera.aspect; oc.right = half * this.camera.aspect;
      oc.position.set(r.tx, hh, r.tz); oc.up.set(0, 0, 1); oc.lookAt(r.tx, 0, r.tz);
      oc.updateProjectionMatrix();
      this.acam = oc;
    } else {
      this.acam = this.camera;
      for (const key of ['tx', 'ty', 'tz', 'dist', 'pitch']) r[key] += (g[key] - r[key]) * k;
      r.yaw += wrapAngle(g.yaw - r.yaw) * k;
      if (!reduceMotion && !this.focus && !this.paused) g.yaw += dt * 0.012;
      const cp = Math.cos(r.pitch);
      this.camera.position.set(r.tx + Math.sin(r.yaw) * cp * r.dist, r.ty + Math.sin(r.pitch) * r.dist, r.tz + Math.cos(r.yaw) * cp * r.dist);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(r.tx, r.ty, r.tz);
    }
    this.nodeUniforms.uTime.value = t;
    if (!reduceMotion) this.shimmerMat.dashOffset = -t * 9;
    this.dust.rotation.z = t * 0.004;
    if (this.pointer && (this.frame & 1) === 0) this.setHover(this.pick(this.pointer.x, this.pointer.y, 12));
    this.dust.visible = !this.flat && !this._fctx;
    for (const rg of this.eraRings || []) rg.visible = !this._fctx;
    this.renderer.render(this.scene, this.acam);
    this.updatePlates(this.frame % 8 === 0);
    this.hooks.onTime && this.hooks.onTime(r.tz);
    this.frame++;
  }

  updatePlates(reselect) {
    const v = this._pv || (this._pv = new THREE.Vector3());
    const cam = this.acam, w = innerWidth, h = innerHeight, cpos = cam.position;
    const proj = (x, y, z) => { v.set(x, y, z); const d = v.distanceTo(cpos); v.project(cam); return { sx: (v.x + 1) / 2 * w, sy: (1 - v.y) / 2 * h, d, behind: v.z > 1 }; };

    for (const er of this.eraEls) {
      if (this.flat || this._fctx) er.v.set(this.rig.tx, 0, er.e.z0 + 20);
      const s = proj(er.v.x, er.v.y, er.v.z);
      const o = s.behind || (this._fctx && !this.flat) ? 0 : this.flat ? 1 : clamp(1 - (s.d - 120) / 320, 0, 1) * clamp((s.d - 30) / 60, 0, 1);
      er.el.style.opacity = o.toFixed(2);
      if (o > 0) er.el.style.transform = `translate(${s.sx}px,${s.sy}px) translate(-50%,-50%) scale(${(this.flat || this._fctx) ? 0.8 : clamp(150 / s.d, .35, 1.6).toFixed(3)})`;
    }

    if (reselect) {
      const cands = [];
      const consider = (p, force) => {
        if (!force && this.dim[p.i] < 0.2) return;
        const s = proj(p.x, p.y, p.z);
        if (s.behind) return;
        if (force) { if (s.sx < -140 || s.sx > w + 140 || s.sy < -120 || s.sy > h + 120) return; }
        else if (s.sx < -80 || s.sx > w + 80 || s.sy < -60 || s.sy > h + 60) return;
        const maxD = p.tier >= 4 ? 520 : p.tier === 3 ? 360 : p.tier === 2 ? 220 : 110;
        if (!force && s.d > maxD) return;
        cands.push({ p, s, force, pri: (force ? 1e6 : 0) + p.tier * 1000 + p.mentions * 0.5 - s.d * 2 });
      };
      const act = this.famView === 'conn' ? this.conn : this.fam;
      if (this.focus) { consider(this.focus, true); for (const [i] of this.related) if (!act || act.has(i)) consider(this.P[i], true); }
      if (act) for (const [i, g] of act) if ((this.flat || this._fctx || Math.abs(g) <= 2) && !this.related.has(i)) consider(this.P[i], true);
      for (const p of this.byTier) { if (this.focus === p || this.related.has(p.i) || (act && act.has(p.i))) continue; consider(p, false); }
      if (this.hover && (!act || act.has(this.hover.i))) consider(this.hover, true);
      cands.sort((a, b) => b.pri - a.pri);
      const taken = [], keep = [];
      const maxPlates = w < 700 ? 34 : 70;
      for (const c of cands) {
        if (keep.length >= maxPlates && !c.force) break;
        const card = (this.fam || this.conn) ? this.famView !== 'fam' && c.p === this.focus && c.s.d < 260 : this.flat ? (c.p.tier >= 4 && c.s.d < 210) || (c.p.tier >= 3 && c.s.d < 120) || (c.p === this.focus && c.s.d < 260) : c.p.tier >= 3 && c.s.d < 300;
        const sc = this.plateScale(c.p, c.s.d, card);
        const pw = (card ? 132 : 9 + c.p.name.length * 7) * sc, ph = (card ? 104 : 22) * sc;
        const rect = [c.s.sx - pw / 2, c.s.sy - ph - 8, c.s.sx + pw / 2, c.s.sy - 8];
        if (!c.force && taken.some(t => rect[0] < t[2] && rect[2] > t[0] && rect[1] < t[3] && rect[3] > t[1])) continue;
        taken.push(rect); keep.push({ p: c.p, card });
      }
      const live = new Set(keep.map(k => k.p.i));
      for (const [i, el] of this.platePool) if (!live.has(i)) { el.remove(); this.platePool.delete(i); }
      for (const k of keep) {
        let el = this.platePool.get(k.p.i);
        const want = k.card ? 'c' : 't';
        if (el && el.dataset.k !== want) { el.remove(); el = null; }
        if (!el) { el = this.makePlate(k.p, k.card); this.platePool.set(k.p.i, el); this.plates.appendChild(el); }
        let rel;
        if (this.famView === 'conn') rel = this.conn && this.conn.has(k.p.i) ? connRel(this.focus, k.p) : null;
        else if (this._fctx && this._fctx.inlaw && this._fctx.inlaw.has(k.p.i)) rel = `${k.p.female ? 'Wife' : 'Husband'} of ${this.P[this._fctx.inlaw.get(k.p.i)].name}`;
        else rel = this.fam && this.focus ? famRel(this.fam.get(k.p.i), this.focus, k.p) : this.related.get(k.p.i);
        el.classList.toggle('focus', this.focus === k.p);
        el.classList.toggle('fam', !!((this.fam && this.fam.has(k.p.i)) || (this.conn && this.conn.has(k.p.i))));
        el.classList.toggle('rel', !!rel);
        const rl = el.querySelector('.rl');
        if (rel && !rl) el.insertAdjacentHTML('afterbegin', `<span class="rl">${esc(rel)}</span>`);
        else if (!rel && rl) rl.remove();
      }
      this.visible = keep;
    }

    for (const k of this.visible) {
      const el = this.platePool.get(k.p.i); if (!el) continue;
      const s = proj(k.p.x, k.p.y, k.p.z);
      if (s.behind) { el.style.opacity = 0; continue; }
      const sc = this.plateScale(k.p, s.d, k.card);
      const fade = ((this.flat || this._fctx) ? 1 : clamp(1 - (s.d - FOG_NEAR) / (FOG_FAR - FOG_NEAR), 0, 1)) * (this.dim[k.p.i] < 0.5 && this.focus !== k.p ? 0.55 : 1);
      const lift = (this.flat || this._fctx) ? 14 : SIZE[k.p.tier] * this.nodeUniforms.uScale.value / s.d / this.renderer.getPixelRatio() * (k.p.align ? 1.1 : 0.8) + 4;
      el.style.opacity = fade.toFixed(2);
      el.style.zIndex = String(Math.round(2000 - s.d));
      el.style.transform = `translate(${s.sx.toFixed(1)}px,${(s.sy - lift).toFixed(1)}px) translate(-50%,-100%) scale(${sc.toFixed(3)})`;
    }

    if (this.famUnknownEl && (this.flat || this._fctx) && this.famUnknown && this.famView === 'fam') {
      const u = this.famUnknown, s = proj(u.x, u.y, u.z), sc = 0.62;
      this.famUnknownEl.style.opacity = s.behind ? 0 : 0.95;
      this.famUnknownEl.style.zIndex = '1500';
      this.famUnknownEl.style.transform = `translate(${s.sx.toFixed(1)}px,${(s.sy - 6).toFixed(1)}px) translate(-50%,-100%) scale(${sc})`;
    } else if (this.famUnknownEl && this.focus && this.famView === 'fam') {
      const s = proj(this.focus.x, this.focus.y, this.focus.z);
      const o = s.behind ? 0 : clamp(1 - (s.d - FOG_NEAR) / (FOG_FAR - FOG_NEAR), 0, 1);
      const sc = this.plateScale({ tier: 2, align: 0 }, s.d, true);
      const off = s.sx > w - 150 ? -110 * sc : 110 * sc;
      this.famUnknownEl.style.opacity = (o * 0.95).toFixed(2);
      this.famUnknownEl.style.zIndex = String(Math.round(2000 - s.d));
      this.famUnknownEl.style.transform = `translate(${(s.sx + off).toFixed(1)}px,${(s.sy - 130 * sc).toFixed(1)}px) translate(-50%,-100%) scale(${sc.toFixed(3)})`;
    } else if (this.famUnknownEl) this.famUnknownEl.style.opacity = 0;
  }
  plateScale(p, d, card) {
    if (this.fam || this.conn) return card ? clamp(PLATE_SCALE[p.tier] * 105 / d, 0.5, 1.05) : (p.tier >= 3 ? 1 : 0.92);
    if (this.flat) return card ? clamp(PLATE_SCALE[p.tier] * 105 / d, 0.5, 1.05) : (p.tier >= 3 ? 1 : 0.92);
    const m = innerWidth < 700 ? 0.72 : 1;
    if (card) return clamp(PLATE_SCALE[p.tier] * 150 / d, 0.38, PLATE_SCALE[p.tier] * 1.25) * m;
    return clamp(90 / d, 0.72, 1.05) * (p.tier >= 3 ? 1.08 : 1);
  }
  makePlate(p, card) {
    const el = document.createElement('div');
    const cls = [p.gold || p.jesus ? 'gold' : '', p.align === 1 ? 'light' : p.align === -1 ? 'dark' : p.align === 2 ? 'divine light' : ''].join(' ');
    el.className = `plate ${card ? 'c' : 't'} ${cls}`;
    el.dataset.i = p.i; el.dataset.k = card ? 'c' : 't';
    el.innerHTML = card
      ? `<div class="pa">${cardArt(p)}</div><div class="pn"><b>${esc(p.name)}</b><small>${esc(p.role)}</small></div>`
      : esc(p.name);
    return el;
  }
}

function connRel(focus, q) { return q === DB.jesus ? 'Jesus' : 'Connected to Jesus'; }

function famRel(g, focus, q) {
  if (g === undefined || !focus || q === focus) return null;
  if (g === 0) {
    if (focus.partners.includes(q.i)) return q.female ? 'Wife' : 'Husband';
    if (focus.siblings.includes(q.i)) return q.female ? 'Sister' : 'Brother';
    return 'Family';
  }
  const names = {
    '-1': ['Son', 'Daughter'], '-2': ['Grandson', 'Granddaughter'],
    '-3': ['Great-grandson', 'Great-granddaughter'], '-4': ['2× great-grandson', '2× great-granddaughter'],
    1: ['Father', 'Mother'], 2: ['Grandfather', 'Grandmother'],
    3: ['Great-grandfather', 'Great-grandmother'], 4: ['2× great-grandfather', '2× great-grandmother'],
  };
  const n = names[g];
  return n ? n[q.female ? 1 : 0] : null;
}

// unroll the 3D cylinder into a top-down tree: the golden line runs down the middle,
// each family branch keeps its angle as a column, time runs downward
function flatten(P) {
  for (const p of P) {
    const r = Math.hypot(p.x, p.y / 0.82), a = Math.atan2(p.y / 0.82, p.x);
    p.spine = r < 7;
    p.x = p.spine ? p.x * 0.35 : Math.sign(a || 1) * (8 + Math.abs(a) / Math.PI * (HALF - 8));
    p.y = 0;
  }
  const s = [...P].sort((a, b) => a.z - b.z);
  for (let it = 0; it < 5; it++) {
    for (let i = 0; i < s.length; i++) {
      const a = s[i];
      for (let j = i + 1; j < s.length && s[j].z - a.z < 3.2; j++) {
        const b = s[j], dx = b.x - a.x, min = 2.2 + (a.tier + b.tier) * 0.4;
        if (Math.abs(dx) >= min) continue;
        const dir = dx > 0 || (dx === 0 && b.i > a.i) ? 1 : -1, push = (min - Math.abs(dx)) * dir;
        if (a.spine && !b.spine) b.x += push; else if (b.spine && !a.spine) a.x -= push;
        else { a.x -= push / 2; b.x += push / 2; }
      }
    }
  }
  for (const p of P) p.x = clamp(p.x, -HALF - 8, HALF + 8);
}

function rangeLabel(e) {
  const f = y => y < 0 ? `${-y} BC` : `AD ${Math.max(1, y)}`;
  return `${f(Math.max(e.start, -4004))} – ${f(e.end)}`;
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function wrapAngle(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
