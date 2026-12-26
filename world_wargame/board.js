/* Drawing: the map, the counters, and zooming and panning. Knows nothing about whose turn it is;
   ui.js fills in `marks` to highlight cells. */
const COLOR = { GER: '#41474d', ITA: '#4a8b46', ENG: '#c27a25', RUS: '#b52d25', TUR: '#7b459b', FRA: '#2c60b4' };
const colorOf = n => COLOR[n] || '#857d68';
const cv = document.getElementById('cv'), cx2 = cv.getContext('2d'), board = document.getElementById('board'), mini = document.getElementById('mini');
const TER = { 1: '#f6f1e4', 2: '#d3d6da', 3: '#9a8a70', 4: '#a5dceb', 5: '#62c6d4', 6: '#c9dbe0' };
const view = { x: 0, y: 0, s: 1 };           // map point at the top left, and screen pixels per map unit
const marks = { cells: {}, rings: [], sel: null, trail: [] };
const MINZ = () => Math.min(cv.clientWidth / MAP.w, cv.clientHeight / MAP.h) * .96, MAXZ = 5;
// the printed hexes are slightly narrower than regular ones, so the width comes from the column spacing
const HR = 2 * MAP.rh / 3, HEX = [[0, -HR], [MAP.hw, -HR / 2], [MAP.hw, HR / 2], [0, HR], [-MAP.hw, HR / 2], [-MAP.hw, -HR / 2]];
const hexPath = (p, x, y, k = 1) => { HEX.forEach(([a, b], i) => i ? p.lineTo(x + a * k, y + b * k) : p.moveTo(x + a * k, y + b * k)); p.closePath(); };
const icon = {}; for (const k in ICONS) icon[k] = new Path2D(ICONS[k]);

/* static shapes from the original map */
const shape = { fill: {}, part: {}, grid: new Path2D(), thin: new Path2D(), thick: new Path2D(), peak: new Path2D(), peakS: new Path2D() };
for (const k in TER) { shape.fill[k] = new Path2D(); shape.part[k] = new Path2D(); }
MAP.full.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '0') return; const y = MAP.y0 + MAP.rh * (r - 1), x = MAP.x0 + MAP.hw * (2 * (c - 1) + Math.abs(r - 1) % 2); hexPath(shape.fill[ch], x, y, 1.012); hexPath(shape.grid, x, y);
  if (ch === '3') { shape.peak.moveTo(x - 9, y + 7); shape.peak.lineTo(x - 1, y - 9); shape.peak.lineTo(x + 9, y + 7); shape.peak.closePath(); shape.peakS.moveTo(x - 1, y - 9); shape.peakS.lineTo(x + 9, y + 7); shape.peakS.lineTo(x + 1, y + 7); shape.peakS.closePath(); } }));
for (const k in MAP.part) for (const a of MAP.part[k]) for (const p of [shape.part[k], shape.grid]) { for (let i = 0; i < a.length; i += 2) i ? p.lineTo(a[i] / 2, a[i + 1] / 2) : p.moveTo(a[0] / 2, a[1] / 2); p.closePath(); }
for (const w of ['thin', 'thick']) for (const a of MAP.lines[w]) { let x = a[0], y = a[1]; shape[w].moveTo(x / 4, y / 4); for (let i = 2; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; shape[w].lineTo(x / 4, y / 4); } }

/* coast cells that land pieces may use: their water is drawn pale */
const shore = new Path2D(), split = new Path2D(); for (const k of [1, 2, 3]) split.addPath(shape.part[k]);
for (let i = 0; i < N; i++) if (isLand(i) && !'123'.includes(MAP.full[(i / NCOL | 0) + 1][i % NCOL + 1])) { const [x, y] = XY(i); hexPath(shore, x, y); }
let ownerRev = 0, tint = null, tintKey = '';
function tints() { const key = ownerRev + ''; if (tint && tintKey === key) return tint; tint = {}; for (let i = 0; i < N; i++) { const o = G && G.owner[i]; if (!o || !COLOR[o]) continue; const [x, y] = XY(i); hexPath(tint[o] = tint[o] || new Path2D(), x, y, 1.012); } tintKey = key; return tint; }
function paintMap(c, s) { // c is already transformed to map units
  c.save(); c.beginPath(); c.rect(0, 0, MAP.w, MAP.h); c.clip();
  c.fillStyle = TER[4]; c.fillRect(0, 0, MAP.w, MAP.h);
  // as on the printed map: whole hexes first, then the land part of each coast hex on top of its water
  const own = () => { const t = tints(); for (const n in t) { c.globalAlpha = n === 'GER' ? .34 : .3; c.fillStyle = COLOR[n]; c.fill(t[n]); } c.globalAlpha = 1; };
  for (const k of [1, 2, 3]) { c.fillStyle = TER[k]; c.fill(shape.fill[k]); }
  own(); if (s > .3) { c.fillStyle = '#0000001c'; c.fill(shape.peak); c.fillStyle = '#00000030'; c.fill(shape.peakS); }
  for (const k of [4, 5, 6]) { c.fillStyle = TER[k]; c.fill(shape.fill[k]); c.fill(shape.part[k]); }
  c.globalAlpha = .5; c.fillStyle = '#f3e3b8'; c.fill(shore); c.globalAlpha = 1;
  for (const k of [1, 2, 3]) { c.fillStyle = TER[k]; c.fill(shape.part[k]); }
  c.save(); c.clip(split); own(); c.restore();
  if (s > .42) { c.strokeStyle = '#17323a'; c.globalAlpha = Math.min(.42, (s - .3) * .45); c.lineWidth = Math.min(.8, .9 / s); c.stroke(shape.grid); c.globalAlpha = 1; }
  c.lineJoin = c.lineCap = 'round'; c.strokeStyle = '#1c2325'; c.lineWidth = Math.max(1.7, 1 / s); c.stroke(shape.thin); c.lineWidth = Math.max(3.4, 1.5 / s); c.stroke(shape.thick);
  if (G && G.box) { c.fillStyle = '#12313cb8'; const b = G.box; c.fillRect(0, 0, MAP.w, b[1]); c.fillRect(0, b[3], MAP.w, MAP.h); c.fillRect(0, b[1], b[0], b[3] - b[1]); }
  c.restore();
}
/* overview kept at half size: fills the edges while a sharp copy is being drawn, and feeds the mini map */
const over = document.createElement('canvas'); over.width = MAP.w / 2; over.height = MAP.h / 2;
const sharp = document.createElement('canvas'), sv = { x: 0, y: 0, s: 0, w: 0, h: 0 }; let sharpT = 0;
function mapChanged() { ownerRev++; const c = over.getContext('2d'); c.setTransform(.5, 0, 0, .5, 0, 0); paintMap(c, .5); sv.s = 0; draw(); }
const dpr = () => Math.min(2, window.devicePixelRatio || 1);
function sharpen() {
  sharpT = 0; const m = 160, w = cv.clientWidth + 2 * m, h = cv.clientHeight + 2 * m, d = dpr(); if (sharp.width !== w * d || sharp.height !== h * d) { sharp.width = w * d; sharp.height = h * d; }
  Object.assign(sv, { x: view.x - m / view.s, y: view.y - m / view.s, s: view.s, w, h }); const c = sharp.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#12313c'; c.fillRect(0, 0, sharp.width, sharp.height);
  c.setTransform(d * sv.s, 0, 0, d * sv.s, -sv.x * sv.s * d, -sv.y * sv.s * d); paintMap(c, sv.s); draw();
}
function resize() { const d = dpr(); cv.width = cv.clientWidth * d; cv.height = cv.clientHeight * d; mini.width = 190; mini.height = Math.round(190 * MAP.h / MAP.w); clampView(); draw(); }
function clampView() {
  const w = cv.clientWidth, h = cv.clientHeight; view.s = Math.max(MINZ(), Math.min(MAXZ, view.s)); const px = 60 / view.s, vw = w / view.s, vh = h / view.s;
  view.x = vw > MAP.w ? (MAP.w - vw) / 2 : Math.max(-px, Math.min(MAP.w + px - vw, view.x)); view.y = vh > MAP.h ? (MAP.h - vh) / 2 : Math.max(-px, Math.min(MAP.h + px - vh, view.y));
}
function zoomAt(k, X = cv.clientWidth / 2, Y = cv.clientHeight / 2) { const mx = view.x + X / view.s, my = view.y + Y / view.s; view.s = Math.max(MINZ(), Math.min(MAXZ, view.s * k)); view.x = mx - X / view.s; view.y = my - Y / view.s; clampView(); draw(); }
function centreOn(i, s) { if (i == null) return; const [x, y] = XY(i); if (s) view.s = s; view.x = x - cv.clientWidth / 2 / view.s; view.y = y - cv.clientHeight / 2 / view.s; clampView(); draw(); }
function showCell(i) { if (i == null) return; const [x, y] = XY(i), X = (x - view.x) * view.s, Y = (y - view.y) * view.s; if (X < 50 || Y < 60 || X > cv.clientWidth - 70 || Y > cv.clientHeight - 50 || view.s < .7) centreOn(i, Math.max(view.s, 1.1)); }
function cellAt(X, Y) { const x = view.x + X / view.s, y = view.y + Y / view.s; let b = null, bd = HR * HR * 1.1; const r0 = Math.round((y - MAP.y0) / MAP.rh); for (let r = Math.max(0, r0 - 1); r <= Math.min(ROWS - 1, r0 + 1); r++) { const c = Math.round(((x - MAP.x0) / MAP.hw - r % 2) / 2); if (c < 0 || c >= NCOL) continue; const i = r * NCOL + c, [a, q] = XY(i), d = (a - x) ** 2 + (q - y) ** 2; if (d < bd) { bd = d; b = i; } } return b; }

const FACE = { cru: '4/3', ac: '2/3', bom: '1/4' };
/* one counter, laid out like the printed pieces: strength top left, movement bottom left, fire range bottom right */
function counter(c, p, x, y, z, detail) {
  const T = TYPES[p.t], h = z / 2; c.fillStyle = '#0005'; c.fillRect(x - h + z * .05, y - h + z * .07, z, z);
  c.fillStyle = colorOf(p.n); c.fillRect(x - h, y - h, z, z); c.fillStyle = '#ffffff24'; c.fillRect(x - h, y - h, z, z * .07); c.fillStyle = '#0000002e'; c.fillRect(x - h, y + h - z * .07, z, z * .07);
  c.strokeStyle = '#fffc'; c.lineWidth = z * .035; c.strokeRect(x - h, y - h, z, z);
  const wide = T.d === 'sea' || p.t === 'port', k = detail ? (wide ? .82 : .6) : .8, oy = detail && T.d !== 'base' && T.d !== 'fort' ? (wide ? 0 : -.02) : 0; c.save(); c.translate(x - z * k / 2, y - z * k / 2 + oy * z); c.scale(z * k / 100, z * k / 100); c.fillStyle = '#fff'; c.fill(icon[p.t], p.t === 'ind' || p.t === 'logi' ? 'evenodd' : 'nonzero'); c.restore();
  if (detail) {
    c.fillStyle = '#fff'; c.font = `700 ${z * .25}px Barlow,sans-serif`; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    if (T.s) c.fillText(FACE[p.t] || T.s, x - h + z * .06, y - h + z * .27); if (T.m) c.fillText(T.m, x - h + z * .06, y + h - z * .08); c.textAlign = 'right'; if (T.f) c.fillText(T.f, x + h - z * .06, y + h - z * .08);
    if (p.hp === 1) c.fillText('1/2', x + h - z * .06, y + h - z * .08);
  }
  if (p.id) { const k = cargo(p).length; for (let j = 0; j < k; j++) { c.fillStyle = '#ffd84d'; c.fillRect(x + h - z * .14 - j * z * .16, y - h + z * .06, z * .11, z * .11); } if (p.oos) { c.fillStyle = '#ffd84d'; c.beginPath(); c.arc(x + h, y - h, z * .16, 0, 7); c.fill(); c.fillStyle = '#222'; c.font = `700 ${z * .26}px Barlow`; c.textAlign = 'center'; c.fillText('!', x + h, y - h + z * .09); } }
}
const spot = p => { const [x, y] = XY(where(p)), l = layer(p.t), s = at(p.i, 's'), a = at(p.i, 'a'), b = at(p.i, 'x'); let ox = 0, oy = 0; if (l === 'x' && (s || a)) { ox = -3.5; oy = 3.5; } if (l === 's' && b) { ox = 2; oy = -1.5; } if (l === 'a' && (s || b)) { ox = 4.5; oy = -6; } return [x + ox, y + oy]; };
let raf = 0; const draw = () => { if (!raf) raf = requestAnimationFrame(paint); };
function paint() {
  raf = 0; const c = cx2, d = dpr(), s = view.s, W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
  c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = '#12313c'; c.fillRect(0, 0, W, H);
  c.drawImage(over, -view.x * s, -view.y * s, MAP.w * s, MAP.h * s);
  if (sv.s) { const k = s / sv.s; c.drawImage(sharp, (sv.x - view.x) * s, (sv.y - view.y) * s, sv.w * k, sv.h * k); }
  if (sv.s !== s || view.x < sv.x || view.y < sv.y || view.x + W / s > sv.x + sv.w / sv.s || view.y + H / s > sv.y + sv.h / sv.s) { clearTimeout(sharpT); sharpT = setTimeout(sharpen, 110); }
  c.setTransform(d * s, 0, 0, d * s, -view.x * s * d, -view.y * s * d); if (!G) return;
  const vis = (x, y) => x > view.x - 30 && y > view.y - 30 && x < view.x + W / s + 30 && y < view.y + H / s + 30;
  // region names
  const big = s < .55; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const [t, x, y, land] of MAP.labels) if (vis(x, y) && (land || s > .5)) { c.font = `${land ? '700' : 'italic 500'} ${land ? (big ? Math.min(34, 13 / s) : 20) : 17}px Barlow,sans-serif`; c.lineWidth = 4; c.strokeStyle = land ? '#fffb' : '#fff6'; if (land) c.strokeText(t, x, y); c.fillStyle = land ? '#1c2325' : '#1d5a6b'; c.fillText(t, x, y); }
  // centres: double ring for first class
  for (const k of CENTRES) { const [x, y] = XY(k.i); if (!vis(x, y)) continue; c.lineWidth = 3; c.strokeStyle = '#111'; c.fillStyle = colorOf(G.owner[k.i]); c.beginPath(); c.arc(x, y, k.first ? 10 : 8, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.arc(x, y, k.first ? 5.5 : 3, 0, 7); c.fillStyle = '#fff'; c.fill(); if (k.first) { c.lineWidth = 2; c.stroke(); } }
  // highlighted cells
  const groups = {}; for (const i in marks.cells) { const [x, y] = XY(+i); if (vis(x, y)) hexPath(groups[marks.cells[i]] = groups[marks.cells[i]] || new Path2D(), x, y, .97); }
  const style = { go: ['#ffd84d88', '#b98a00'], far: ['#e0702c66', '#a33c10'], mine: ['#d9402c88', '#7a160b'], put: ['#ffd84d77', '#b98a00'], hit: ['#d9402c77', '#8a1a0e'], ra: ['#ffffff66', '#ffffff00'], war: ['#d9402c2e', '#b3261a'] };
  for (const g in groups) { c.fillStyle = style[g][0]; c.fill(groups[g]); c.lineWidth = Math.max(.8, 1 / s); c.strokeStyle = style[g][1]; if (g === 'war') { c.lineWidth = Math.max(1.6, 1.4 / s); c.setLineDash([4, 3]); } c.stroke(groups[g]); c.setLineDash([]); }
  // last moves
  for (const t of marks.trail) { c.strokeStyle = colorOf(t.n); c.globalAlpha = .8; c.lineWidth = Math.max(3, 2.5 / s); c.beginPath(); t.path.forEach((i, k) => { const [x, y] = XY(i); k ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); c.globalAlpha = 1; const [x, y] = XY(t.path[0]); c.fillStyle = colorOf(t.n); c.beginPath(); c.arc(x, y, Math.max(3, 2.5 / s), 0, 7); c.fill(); }
  // counters
  const base = s < .55 ? Math.min(36, 21 * .55 / s) : 21, det = base * s > 26;
  for (const l of ['x', 's', 'a']) for (const p of pieces()) { if (p.i == null || layer(p.t) !== l || !canSee(p)) continue; const [x, y] = spot(p); if (vis(x, y)) counter(c, p, x, y, l === 'a' ? base * .86 : TYPES[p.t].d === 'fort' ? base * .8 : base, det); }
  for (const r of marks.rings) { const p = r.p; if (p.i == null) continue; const [x, y] = spot(p), z = base * .62; c.lineWidth = Math.max(2.4, 3 / s); c.strokeStyle = r.c; c.strokeRect(x - z, y - z, 2 * z, 2 * z); }
  // mini map, hidden while the whole map is in view
  mini.style.visibility = W / s > MAP.w && H / s > MAP.h ? 'hidden' : '';   const m = mini.getContext('2d'), k = mini.width / MAP.w; m.drawImage(over, 0, 0, mini.width, mini.height); for (const p of pieces()) if (p.i != null && TYPES[p.t].d !== 'fort') { const [x, y] = XY(p.i); m.fillStyle = colorOf(p.n); m.fillRect(x * k - 1, y * k - 1, 2.5, 2.5); }
  m.strokeStyle = '#d9402c'; m.lineWidth = 2; m.strokeRect(view.x * k, view.y * k, W / s * k, H / s * k);
}

/* pan, wheel, pinch, tap */
const ptr = new Map(); let moved = 0, pinch = 0, onTap = () => {};
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.offsetX, e.offsetY]); if (ptr.size === 1) moved = 0; else { moved = 99; const [a, b] = [...ptr.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
cv.addEventListener('pointermove', e => {
  const o = ptr.get(e.pointerId); if (!o) return; const n = [e.offsetX, e.offsetY], dx = n[0] - o[0], dy = n[1] - o[1]; moved += Math.abs(dx) + Math.abs(dy); if (moved < 6) return; ptr.set(e.pointerId, n); cv.classList.add('drag');
  view.x -= dx / view.s / ptr.size; view.y -= dy / view.s / ptr.size;
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoomAt(q / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = q; } clampView(); draw();
});
const lift = e => { if (!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); pinch = 0; if (!ptr.size) { cv.classList.remove('drag'); if (moved < 6 && e.type === 'pointerup') onTap(cellAt(e.offsetX, e.offsetY)); } };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 20 : 1))) * (e.ctrlKey ? .012 : .0045)), e.offsetX, e.offsetY); }, { passive: false });
let mdrag = 0; const mgo = e => { const k = MAP.w / mini.clientWidth; view.x = e.offsetX * k - cv.clientWidth / 2 / view.s; view.y = e.offsetY * k - cv.clientHeight / 2 / view.s; clampView(); draw(); };
mini.addEventListener('pointerdown', e => { mdrag = 1; mini.setPointerCapture(e.pointerId); mgo(e); }); mini.addEventListener('pointermove', e => mdrag && mgo(e)); mini.addEventListener('pointerup', () => mdrag = 0);
const boardRO = new ResizeObserver(resize); boardRO.observe(board);
