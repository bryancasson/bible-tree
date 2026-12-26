// Procedural card art: era/place scene + character silhouette + role emblem.
// Every person gets a seeded, unique composition. Pure SVG strings, no images.

const W = 300, H = 220;

export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let a = seed || 1;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const f1 = (n) => Math.round(n * 10) / 10;

function hills(r, y, amp, n, fill, op = 1) {
  let d = `M0,${H} L0,${f1(y + (r() - .5) * amp)}`;
  const step = W / n;
  for (let i = 0; i < n; i++) {
    const x1 = step * i + step / 2, x2 = step * (i + 1);
    d += ` Q${f1(x1)},${f1(y - r() * amp)} ${f1(x2)},${f1(y + (r() - .5) * amp * .6)}`;
  }
  return `<path d="${d} L${W},${H}Z" fill="${fill}" opacity="${op}"/>`;
}
function stars(r, n, maxY, color = '#fff') {
  let s = '';
  for (let i = 0; i < n; i++) s += `<circle cx="${f1(r() * W)}" cy="${f1(r() * maxY)}" r="${f1(.4 + r() * 1.1)}" fill="${color}" opacity="${f1(.4 + r() * .6)}"/>`;
  return s;
}
function palm(x, y, s, c) {
  return `<g transform="translate(${f1(x)},${f1(y)}) scale(${f1(s)})" fill="${c}"><path d="M-1.5,0 C-1,-14 1,-26 3,-38 L5,-38 C3,-26 2,-14 2,0Z"/>` +
    `<path d="M4,-38 C-8,-44 -18,-40 -24,-32 C-14,-38 -6,-38 4,-36Z M4,-38 C14,-46 26,-42 30,-34 C20,-40 12,-39 4,-36Z M4,-39 C0,-50 -8,-54 -16,-52 C-6,-49 0,-45 4,-37Z M4,-39 C10,-52 20,-54 26,-50 C16,-49 10,-45 4,-37Z"/></g>`;
}
function cypress(x, y, s, c) { return `<path transform="translate(${f1(x)},${f1(y)}) scale(${f1(s)})" d="M0,0 C-6,-10 -7,-30 0,-52 C7,-30 6,-10 0,0Z" fill="${c}"/>`; }
function olive(x, y, s, c) { return `<g transform="translate(${f1(x)},${f1(y)}) scale(${f1(s)})" fill="${c}"><rect x="-1.5" y="-12" width="3" height="12"/><ellipse cx="0" cy="-18" rx="13" ry="9"/><ellipse cx="-7" cy="-14" rx="7" ry="5"/><ellipse cx="8" cy="-13" rx="7" ry="5"/></g>`; }
function sun(cx, cy, r, c, glow) {
  return `<circle cx="${cx}" cy="${cy}" r="${r * 3.2}" fill="url(#glow)" opacity="${glow}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}"/>`;
}
function birds(r, n, y) {
  let s = '';
  for (let i = 0; i < n; i++) { const x = 30 + r() * 240, yy = y + r() * 30, k = 3 + r() * 3; s += `<path d="M${f1(x - k)},${f1(yy)} q${f1(k / 2)},-${f1(k / 2)} ${f1(k)},0 q${f1(k / 2)},-${f1(k / 2)} ${f1(k)},0" fill="none" stroke="#5b6270" stroke-width=".8" opacity=".55"/>`; }
  return s;
}
function clouds(r, n, y, c = '#fff', op = .8) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = r() * W, yy = y + r() * 30, w = 30 + r() * 50;
    s += `<g fill="${c}" opacity="${f1(op * (.6 + r() * .4))}"><ellipse cx="${f1(x)}" cy="${f1(yy)}" rx="${f1(w)}" ry="${f1(w * .18)}"/><ellipse cx="${f1(x - w * .25)}" cy="${f1(yy - 4)}" rx="${f1(w * .4)}" ry="${f1(w * .2)}"/></g>`;
  }
  return s;
}

const SKIES = {
  eden: ['#cfe8da', '#fdf6e3', '#fff3c4'],
  flood: ['#cfdde9', '#f4f0e6', '#fff6d0'],
  tents: ['#e7c9a8', '#f8ead4', '#fff0c8'],
  egypt: ['#f3d6a6', '#fbf0da', '#fff1c0'],
  sinai: ['#e2d0c5', '#f7eee4', '#ffe9b8'],
  canaan: ['#d9e7ef', '#f8f3e8', '#fff4cc'],
  jerusalem: ['#efdcbc', '#fbf4e6', '#fff1c2'],
  babylon: ['#e4d3ec', '#f8eee8', '#ffe8c4'],
  persia: ['#dcd6ee', '#f7f1ea', '#fff0cc'],
  galilee: ['#d0e5f1', '#fbf6ea', '#fff5d0'],
  roman: ['#dbe3f2', '#f9f5ee', '#fff3cf'],
  heaven: ['#fff8e3', '#fffdf6', '#ffffff'],
};

const SCENES = {
  eden(r) {
    const sx = 60 + r() * 180;
    return sun(sx, 58, 14, '#fff6d6', .9) + clouds(r, 3, 30) + birds(r, 3, 40) +
      hills(r, 135, 26, 3, '#b8d8b5', .9) + hills(r, 158, 20, 4, '#8fc193') +
      `<path d="M${f1(80 + r() * 60)},220 C120,190 190,182 300,176 L300,190 C200,192 150,200 ${f1(150 + r() * 40)},220Z" fill="#a9d3e6" opacity=".9"/>` +
      `<g transform="translate(${f1(60 + r() * 30)},175)"><rect x="-4" y="-46" width="8" height="46" fill="#6d7f5a"/><circle cx="0" cy="-58" r="26" fill="#6fa86f"/><circle cx="-18" cy="-48" r="16" fill="#7fb67b"/><circle cx="18" cy="-46" r="17" fill="#79b072"/>` +
      `<circle cx="-8" cy="-56" r="2.6" fill="#e8a24c"/><circle cx="10" cy="-62" r="2.6" fill="#e8a24c"/><circle cx="14" cy="-46" r="2.6" fill="#e8a24c"/></g>` +
      hills(r, 192, 10, 5, '#78b07a') + Array.from({ length: 14 }, () => `<circle cx="${f1(r() * W)}" cy="${f1(196 + r() * 22)}" r="1.6" fill="${r() > .5 ? '#f6d26b' : '#f2a7b8'}"/>`).join('');
  },
  flood(r) {
    return sun(220, 50, 12, '#fff8dc', .8) +
      `<g fill="none" stroke-width="5" opacity=".45">${['#e9867c', '#f2c46d', '#a6d38f', '#7fb4e0', '#a58ad6'].map((c, i) => `<path d="M10,${170 - i * 0} A140,120 0 0 1 290,170" stroke="${c}" transform="translate(0,${-i * 5}) scale(1,${1 - i * .02})"/>`).join('')}</g>` +
      clouds(r, 3, 24, '#fff', .9) + `<path d="M190,160 L232,104 L262,160Z" fill="#9aa8b5" opacity=".7"/>` +
      `<path d="M0,170 Q40,160 80,170 T160,170 T240,170 T320,170 V220 H0Z" fill="#8fb6cf"/>` +
      `<g transform="translate(${f1(90 + r() * 60)},168)"><path d="M-50,-8 L50,-8 L40,10 L-40,10Z" fill="#7a5a3d"/><rect x="-30" y="-24" width="60" height="16" fill="#9a7550"/><path d="M-34,-24 L0,-36 L34,-24Z" fill="#6b4c33"/></g>` +
      `<path d="M0,190 Q40,180 80,190 T160,190 T240,190 T320,190 V220 H0Z" fill="#6f9fbd"/>` + birds(r, 1, 70);
  },
  tents(r) {
    return stars(r, 40, 80, '#fffaf0') + sun(70 + r() * 160, 74, 11, '#fff2cc', .7) +
      hills(r, 140, 18, 3, '#e3c29a', .8) + hills(r, 162, 14, 4, '#d8b183') +
      [0, 1, 2].map(i => { const x = 40 + i * 70 + r() * 30, s = .8 + r() * .5; return `<g transform="translate(${f1(x)},176) scale(${f1(s)})"><path d="M-26,0 L0,-30 L26,0Z" fill="#8c6646"/><path d="M-6,0 L0,-30 L6,0Z" fill="#5e432e"/><path d="M-26,0 L0,-30" stroke="#f0dcc0" stroke-width="1"/></g>`; }).join('') +
      palm(250 + r() * 30, 182, .9, '#6b5a3a') + hills(r, 192, 8, 5, '#c99f72');
  },
  egypt(r) {
    const sx = 180 + r() * 80;
    return sun(sx, 62, 17, '#fff0bf', 1) + birds(r, 3, 40) +
      `<path d="M30,160 L92,82 L154,160Z" fill="#e2b77c"/><path d="M92,82 L154,160 L120,160Z" fill="#c9995d"/>` +
      `<path d="M140,160 L184,104 L228,160Z" fill="#e7c08a"/><path d="M184,104 L228,160 L204,160Z" fill="#cfa168"/>` +
      `<path d="M220,160 L246,128 L272,160Z" fill="#e9c592"/>` + hills(r, 162, 6, 4, '#ecd3a3') +
      `<path d="M0,182 C80,174 200,190 300,178 V194 C200,204 90,190 0,198Z" fill="#8fbfd2"/>` +
      palm(30 + r() * 30, 186, 1.1, '#5f6b3e') + palm(268, 190, .9, '#5f6b3e') + hills(r, 202, 6, 5, '#d9b981');
  },
  sinai(r) {
    return clouds(r, 2, 26, '#fff') + `<circle cx="150" cy="58" r="60" fill="url(#glow)" opacity=".9"/>` +
      `<path d="M40,170 L110,92 L132,104 L150,64 L172,98 L196,86 L268,170Z" fill="#b49a8a"/><path d="M150,64 L172,98 L196,86 L268,170 L190,170Z" fill="#987e70"/>` +
      `<ellipse cx="150" cy="60" rx="46" ry="12" fill="#fff" opacity=".85"/><ellipse cx="160" cy="54" rx="30" ry="9" fill="#fff"/>` +
      `<path d="M146,62 q4,-14 8,0 q-4,-6 -8,0Z" fill="#f2a43a" opacity=".85"/>` +
      hills(r, 176, 10, 4, '#dcc3a6') +
      [0, 1, 2, 3].map(i => `<path transform="translate(${f1(30 + i * 22 + r() * 8)},196) scale(.5)" d="M-26,0 L0,-30 L26,0Z" fill="#8c6646"/>`).join('') + hills(r, 202, 6, 5, '#cfb391');
  },
  canaan(r) {
    const city = 150 + (r() - .5) * 120;
    return sun(60 + r() * 180, 52, 12, '#fff4cc', .8) + clouds(r, 3, 28) + birds(r, 2, 44) +
      hills(r, 128, 24, 3, '#c9d6b3', .85) +
      `<g transform="translate(${f1(city)},118)"><path d="M-30,10 L-30,-6 L-22,-6 L-22,-14 L-14,-14 L-14,-6 L14,-6 L14,-16 L22,-16 L22,-6 L30,-6 L30,10Z" fill="#cdbb9b"/><rect x="-6" y="-2" width="12" height="12" rx="6" fill="#8d7b5d"/></g>` +
      hills(r, 154, 18, 4, '#b5c78f') +
      `<g stroke="#9fb37a" stroke-width="1.2" opacity=".7">${Array.from({ length: 6 }, (_, i) => `<path d="M0,${170 + i * 7} Q150,${160 + i * 7 + r() * 6} 300,${168 + i * 7}" fill="none"/>`).join('')}</g>` +
      olive(30 + r() * 40, 190, 1, '#7d935d') + olive(240 + r() * 40, 196, 1.2, '#738a55') + hills(r, 200, 8, 5, '#a6b97c');
  },
  jerusalem(r) {
    return sun(230 + r() * 40, 50, 13, '#fff1c2', .9) + clouds(r, 2, 26) + birds(r, 3, 40) +
      hills(r, 140, 16, 3, '#d9c7a4', .8) +
      `<g transform="translate(150,140)"><path d="M-110,10 L-110,-14 L-98,-14 L-98,-22 L-86,-22 L-86,-14 L-40,-14 L-40,-26 L-28,-26 L-28,-14 L28,-14 L28,-26 L40,-26 L40,-14 L86,-14 L86,-22 L98,-22 L98,-14 L110,-14 L110,10Z" fill="#dccaa6"/>` +
      `<g fill="#c9b48a"><rect x="-26" y="-58" width="52" height="44"/><path d="M-32,-58 L0,-72 L32,-58Z"/></g><g fill="#a8916a">${[-18, -9, 0, 9, 18].map(x => `<rect x="${x - 2}" y="-52" width="4" height="36"/>`).join('')}</g>` +
      `<rect x="-60" y="-34" width="22" height="20" fill="#e3d3b2"/><rect x="44" y="-30" width="26" height="16" fill="#e3d3b2"/><rect x="-8" y="-6" width="16" height="16" rx="8" fill="#9c8762"/></g>` +
      cypress(30 + r() * 20, 190, 1.1, '#6c7d55') + cypress(56 + r() * 10, 194, .8, '#7a8b60') + cypress(270, 192, 1, '#6c7d55') +
      hills(r, 176, 10, 4, '#cdb98f') + hills(r, 200, 6, 5, '#bea87c');
  },
  babylon(r) {
    return sun(60 + r() * 60, 56, 14, '#ffe9c0', .9) + birds(r, 2, 40) + hills(r, 160, 6, 3, '#e6d2c2', .8) +
      `<g transform="translate(${f1(170 + r() * 40)},160)" fill="#cbb08f"><rect x="-70" y="-16" width="140" height="16"/><rect x="-52" y="-32" width="104" height="16" fill="#c2a582"/><rect x="-36" y="-48" width="72" height="16"/><rect x="-22" y="-64" width="44" height="16" fill="#c2a582"/><rect x="-10" y="-76" width="20" height="12"/><path d="M-4,-16 L4,-16 L4,-64 L-4,-64Z" fill="#a98b68"/></g>` +
      `<g transform="translate(${f1(60 + r() * 20)},176)"><rect x="-26" y="-44" width="52" height="44" fill="#5b7fb5"/><path d="M-12,0 L-12,-24 A12,12 0 0 1 12,-24 L12,0Z" fill="#2f4b78"/><g fill="#e8c76a">${[-18, -6, 6, 18].map(x => `<rect x="${x - 2}" y="-44" width="4" height="5"/>`).join('')}<rect x="-20" y="-32" width="6" height="3"/><rect x="14" y="-32" width="6" height="3"/></g></g>` +
      `<path d="M0,190 C100,182 200,196 300,186 V200 C200,208 100,196 0,204Z" fill="#9cbccc"/>` + palm(268, 196, 1, '#6b6a44') + hills(r, 206, 4, 5, '#d4bca2');
  },
  persia(r) {
    return sun(200 + r() * 60, 52, 12, '#fff0cc', .8) + clouds(r, 2, 30) + hills(r, 150, 18, 3, '#d7cfe0', .8) +
      `<g transform="translate(150,174)"><rect x="-120" y="0" width="240" height="10" fill="#c9bba5"/><rect x="-108" y="-6" width="216" height="6" fill="#d8cbb6"/>` +
      `<g fill="#cbbda6">${[-90, -60, -30, 0, 30, 60, 90].map((x, i) => `<rect x="${x - 4}" y="${-86 + (i % 2 ? 10 : 0)}" width="8" height="${80 - (i % 2 ? 10 : 0)}"/><rect x="${x - 8}" y="${-90 + (i % 2 ? 10 : 0)}" width="16" height="5"/>`).join('')}</g>` +
      `<rect x="-100" y="-94" width="80" height="6" fill="#bfae94"/></g>` +
      `<g fill="#8a6fae" opacity=".75"><path d="M40,90 L40,124 L52,118 L64,124 L64,90Z"/><path d="M236,96 L236,130 L248,124 L260,130 L260,96Z"/></g>` + hills(r, 200, 6, 5, '#c8b99f');
  },
  galilee(r) {
    const bx = 70 + r() * 150;
    return sun(bx + 40, 66, 13, '#fff5d0', .9) + clouds(r, 3, 26) + birds(r, 3, 46) +
      hills(r, 130, 18, 3, '#bfd0b9', .85) + hills(r, 146, 10, 4, '#a9c2a0', .9) +
      `<rect x="0" y="150" width="300" height="70" fill="#a7cde0"/><path d="M${bx + 40},150 l-6,70 h12Z" fill="#fff8dc" opacity=".55"/>` +
      `<g stroke="#fff" stroke-width="1" opacity=".6">${Array.from({ length: 7 }, () => { const x = r() * 280, y = 160 + r() * 50; return `<path d="M${f1(x)},${f1(y)} h${f1(8 + r() * 14)}"/>`; }).join('')}</g>` +
      `<g transform="translate(${f1(bx)},176)"><path d="M-30,0 L30,0 L22,10 L-22,10Z" fill="#7b5a3c"/><rect x="-1" y="-44" width="2" height="44" fill="#5f4630"/><path d="M1,-42 L26,-6 L1,-6Z" fill="#f3ead8"/><path d="M-1,-38 L-20,-8 L-1,-8Z" fill="#e7dcc6"/></g>` +
      `<path d="M0,204 C60,196 120,200 160,206 C220,214 260,206 300,200 V220 H0Z" fill="#c9b98f"/>`;
  },
  roman(r) {
    return sun(60 + r() * 60, 58, 12, '#fff3cf', .8) + clouds(r, 3, 28) +
      `<rect x="0" y="146" width="300" height="74" fill="#9fc3df"/>` +
      `<g transform="translate(${f1(60 + r() * 60)},150)"><path d="M-24,0 L24,0 L18,8 L-18,8Z" fill="#6f5640"/><rect x="-1" y="-34" width="2" height="34" fill="#5c4532"/><rect x="-16" y="-30" width="32" height="22" fill="#f0e3cc"/></g>` +
      `<g transform="translate(${f1(210 + r() * 30)},198)" fill="#e2d8c8"><rect x="-70" y="-8" width="140" height="8"/><rect x="-66" y="-80" width="132" height="10"/><path d="M-70,-80 L0,-104 L70,-80Z" fill="#d7cbb7"/>` +
      `${[-56, -32, -8, 16, 40].map(x => `<rect x="${x}" y="-70" width="10" height="62" fill="#ece4d6"/>`).join('')}</g>` +
      `<path d="M0,200 L150,190 L120,220 L0,220Z" fill="#cdbb9a"/><path d="M40,220 L150,190 L160,190 L110,220Z" fill="#b8a582"/>` + cypress(20, 198, 1.1, '#6c7d55');
  },
  heaven(r) {
    return `<g opacity=".9">${Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2; return `<path d="M150,96 L${f1(150 + Math.cos(a - .05) * 320)},${f1(96 + Math.sin(a - .05) * 320)} L${f1(150 + Math.cos(a + .05) * 320)},${f1(96 + Math.sin(a + .05) * 320)}Z" fill="#fff0c2" opacity="${i % 2 ? .35 : .6}"/>`; }).join('')}</g>` +
      `<circle cx="150" cy="96" r="80" fill="url(#glow)"/><circle cx="150" cy="96" r="26" fill="#fff"/>` +
      clouds(r, 5, 160, '#fff', 1) + clouds(r, 4, 186, '#fdf6e3', 1);
  },
};

// Character silhouettes. Origin at feet.
function figure(p, r, light) {
  const fem = p.female, cat = p.cat;
  if (cat === 'divine') {
    if (p.slug === 'holy_spirit_7400') return `<g transform="translate(150,104)" fill="#fff" stroke="#e2c066" stroke-width="1.2"><path d="M0,0 C-10,-6 -30,-22 -46,-18 C-30,-10 -22,-2 -12,4 C-24,8 -32,16 -30,22 C-18,14 -8,10 0,10 C8,10 18,14 30,22 C32,16 24,8 12,4 C22,-2 30,-10 46,-18 C30,-22 10,-6 0,0Z"/><circle cx="0" cy="-4" r="4"/></g>`;
    if (p.slug === 'god_1324') return `<g transform="translate(150,96)" fill="none" stroke="#c8a13a" stroke-width="1.6" opacity=".8"><circle r="36"/><circle r="44" stroke-dasharray="2 6"/></g>`;
  }
  if (cat === 'idol') return `<g transform="translate(150,200)"><rect x="-26" y="-12" width="52" height="12" fill="#6b6276"/><rect x="-18" y="-20" width="36" height="8" fill="#7a7086"/><g fill="#4b4257"><rect x="-14" y="-84" width="28" height="64" rx="4"/><circle cx="0" cy="-94" r="12"/><path d="M-12,-100 L-22,-118 L-6,-104Z M12,-100 L22,-118 L6,-104Z"/><rect x="-24" y="-74" width="10" height="26" rx="4"/><rect x="14" y="-74" width="10" height="26" rx="4"/></g></g>`;
  if (cat === 'adversary') {
    if (p.slug === 'lucifer_1832') return `<g transform="translate(120,60) rotate(35)"><path d="M0,0 L-6,-120" stroke="#5b5266" stroke-width="3" opacity=".5"/><path d="M0,-12 l4,8 9,1 -7,6 2,9 -8,-5 -8,5 2,-9 -7,-6 9,-1Z" fill="#4b4257"/></g>`;
    return `<g transform="translate(150,196)" fill="none" stroke="#3a3346" stroke-width="9" stroke-linecap="round"><path d="M-90,0 C-50,-30 -20,20 10,-10 C40,-40 70,-20 60,-50 C52,-74 20,-70 26,-92"/><circle cx="28" cy="-98" r="7" fill="#3a3346" stroke="none"/></g>`;
  }
  const x = 150 + (r() - .5) * 70, s = .95 + r() * .18;
  const ink = light === -1 ? '#221d29' : '#2e3440';
  const rim = light === 1 || light === 2 ? `<g opacity=".9" filter="url(#bl)"><use href="#fig" stroke="#fff3c4" stroke-width="7" fill="none"/></g>` : light === -1 ? `<g opacity=".55" filter="url(#bl2)"><use href="#fig" stroke="#1d1824" stroke-width="16" fill="none"/></g>` : '';
  let body = fem
    ? `<path d="M-12,-100 C-13,-117 13,-117 12,-100 L18,-70 C24,-46 28,-20 32,0 L-32,0 C-28,-20 -24,-46 -18,-70Z"/><circle cx="0" cy="-102" r="8.5"/>`
    : `<circle cx="0" cy="-103" r="9"/><path d="M-11,-100 C-12,-115 12,-115 11,-100 L14,-88 L-14,-88Z"/><path d="M-7,-96 Q0,-82 7,-96 L6,-90 Q0,-84 -6,-90Z"/><path d="M-14,-90 C-22,-82 -26,-56 -27,-30 L-31,0 L31,0 L27,-30 C26,-56 22,-82 14,-90Z"/>`;
  let prop = '';
  if (cat === 'crown') prop = `<path d="M-11,-112 L-11,-122 L-6,-116 L0,-126 L6,-116 L11,-122 L11,-112Z" fill="#e2c066" stroke="#a8821c" stroke-width=".8"/><path d="M-30,-60 C-40,-40 -42,-14 -44,0 L-32,0Z" fill="${ink}"/><path d="M30,-60 C40,-40 42,-14 44,0 L32,0Z" fill="${ink}"/>`;
  else if (cat === 'staff' || cat === 'fish') prop = `<path d="M30,0 L30,-118${cat === 'staff' ? ' C30,-130 42,-130 42,-118' : ''}" stroke="${ink}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M14,-70 L30,-66" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>`;
  else if (cat === 'scroll' || cat === 'seal') prop = `<g transform="translate(0,-62)"><rect x="-13" y="-5" width="26" height="12" rx="2" fill="#f3e6c6" stroke="#9b8352"/><circle cx="-13" cy="1" r="6" fill="#e6d3a6" stroke="#9b8352"/><circle cx="13" cy="1" r="6" fill="#e6d3a6" stroke="#9b8352"/></g>`;
  else if (cat === 'sword') prop = `<path d="M-30,-20 L-30,-96" stroke="#b8bcc6" stroke-width="3.5" stroke-linecap="round"/><path d="M-38,-30 L-22,-30" stroke="#8f6b12" stroke-width="3.5" stroke-linecap="round"/><ellipse cx="22" cy="-58" rx="13" ry="18" fill="${ink}" opacity=".9"/>`;
  else if (cat === 'lamp') prop = `<g transform="translate(0,-60)"><circle r="16" fill="url(#glow)"/><path d="M-9,0 Q0,8 9,0 L12,-2 L-12,-2Z" fill="#d4ae4c"/><path d="M8,-3 q3,-8 0,-12 q-3,6 0,12Z" fill="#f6b73c"/></g>`;
  else if (cat === 'angel') prop = '';
  const wings = cat === 'angel' ? `<g fill="#fff" stroke="#e2c066" stroke-width="1" opacity=".95"><path d="M-10,-86 C-50,-120 -86,-100 -96,-60 C-70,-76 -50,-70 -14,-60Z"/><path d="M10,-86 C50,-120 86,-100 96,-60 C70,-76 50,-70 14,-60Z"/></g>` : '';
  const halo = (light === 2 || p.slug === 'jesus_905') ? `<circle cx="0" cy="-103" r="20" fill="url(#glow)"/><circle cx="0" cy="-103" r="15" fill="none" stroke="#e2c066" stroke-width="1.6"/>` : '';
  const fill = cat === 'angel' ? '#fffaf0' : 'url(#figg)';
  return `<defs><g id="fig">${body}</g></defs><g transform="translate(${f1(x)},204) scale(${f1(s)})">${rim}${wings}${halo}<g fill="${fill}" ${cat === 'angel' ? 'stroke="#e2c066"' : ''}>${body}</g>${prop}</g>`;
}

export const EMBLEMS = {
  crown: '<path d="M4 17h16l1-10-5 4-4-7-4 7-5-4z"/><path d="M4 20h16"/>',
  scroll: '<path d="M7 4h11a2 2 0 0 1 0 4H7"/><path d="M7 4a2 2 0 0 0 0 4v10a2 2 0 0 0 2 2h9V8"/><path d="M11 12h4M11 15h4"/>',
  lamp: '<path d="M3 15c3 3 13 3 16 0H3z"/><path d="M19 15l2-2"/><path d="M11 12c-1-2 1-4 0-6 2 1 3 4 0 6z"/>',
  fish: '<path d="M3 12c4-6 11-6 15 0-4 6-11 6-15 0z"/><path d="M18 12l3-3v6z"/><circle cx="8" cy="11" r=".6"/>',
  sword: '<path d="M14 4l6 0 0 6-9 9-3-3z"/><path d="M5 15l4 4M4 20l2-2"/>',
  seal: '<circle cx="12" cy="9" r="5"/><path d="M9 13l-2 7 5-3 5 3-2-7"/>',
  staff: '<path d="M9 21V8a4 4 0 1 1 8 0"/>',
  branch: '<path d="M5 19C9 15 13 10 19 5"/><path d="M9 15c-2-1-3-3-3-5 2 0 4 2 4 4M12 12c0-2 1-4 3-5 0 2-1 4-3 5M15 9c2 0 4 1 5 2-2 1-4 0-5-2"/>',
  divine: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M5 19l3-3M16 8l3-3"/>',
  angel: '<path d="M12 9c-3-4-8-4-10-1 3 0 5 2 7 4M12 9c3-4 8-4 10-1-3 0-5 2-7 4"/><circle cx="12" cy="6" r="2"/><path d="M10 13l-1 8h6l-1-8z"/>',
  idol: '<path d="M8 20h8M10 20V9M14 20V9"/><path d="M7 9h10M9 9l1-4h4l1 4"/><path d="M5 4l3 2M19 4l-3 2"/>',
  adversary: '<path d="M4 19c4-2 2-6 6-8s6 2 9-2"/><circle cx="19" cy="8" r="1.4"/>',
};

const cache = new Map();
export function cardArt(p) {
  if (cache.has(p.slug)) return cache.get(p.slug);
  const r = rng(hash(p.slug));
  const scene = SCENES[p.scene] || SCENES.canaan;
  const sky = SKIES[p.scene] || SKIES.canaan;
  const id = 'a' + hash(p.slug).toString(36);
  const svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${p.scene} scene">
<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="${sky[2]}" stop-opacity="1"/><stop offset="1" stop-color="${sky[2]}" stop-opacity="0"/></radialGradient>
<linearGradient id="figg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.align === -1 ? '#3a3346' : '#3d4656'}"/><stop offset="1" stop-color="${p.align === -1 ? '#16121b' : '#232a35'}"/></linearGradient>
<filter id="bl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter><filter id="bl2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter></defs>
<rect width="${W}" height="${H}" fill="url(#sk)"/>${scene(r)}${figure(p, r, p.align)}
<rect width="${W}" height="${H}" fill="url(#sk)" opacity=".08"/></svg>`.replace(/id="(sk|glow|figg|bl2?|fig)"/g, `id="$1-${id}"`).replace(/url\(#(sk|glow|figg|bl2?)\)/g, `url(#$1-${id})`).replace(/href="#fig"/g, `href="#fig-${id}"`);
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  cache.set(p.slug, svg);
  return svg;
}

export function emblem(cat) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${EMBLEMS[cat] || EMBLEMS.branch}</svg>`;
}
