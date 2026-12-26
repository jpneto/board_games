/* World Wargame II – rules engine (rules v5.1).
   No drawing here: the page (ui.js) and the computer players (ai.js) both call these functions.
   Everything about a game lives in one plain-JSON state object `G`, so it can be saved or sent.
   HOUSE lists every place where the written rules leave a choice; change a value to change the game. */
const HOUSE = {
  // two-strength pieces: [against land, sea and bases, against aircraft]
  dual: { cru: [4, 3], ac: [2, 3], bom: [4, 1] },
  // which of the two numbers they defend with: 'attacker' = the number they would use against that attacker, 'high', 'low'
  dualDefence: 'attacker',
  shipsEnterIce: false,        // grey sea cells
  advanceAfter: ['r', 'p', 'e'], // land attackers move in after the defender retreats / is captured / is eliminated
  carrierAirRA: 8,             // aircraft kept supplied by one carrier
  initialIndustryCost: 100,
  roundsPerBuild: 5,
  turnMode: 'sequential',      // 'simultaneous' is reserved: orders already pass through single functions
  fogOfWar: false,             // reserved: the page draws only what canSee() allows
};

const NATIONS = {
  GER: { name: 'Germany', adj: 'German', home: 'Kie Ber Pru EPr Sil Rhi Mun', col: 'Pra Slo Aus', cap: 'Ber' },
  ITA: { name: 'Italy', adj: 'Italian', home: 'Pie Tri Tus Rom Nap Apu Sic Sardinia', col: 'Lib Alb', cap: 'Rom' },
  ENG: { name: 'England', adj: 'English', home: 'Lon Wal Yor Liv Edi Glg Shetland Man', col: 'Egy Pal Malta Cyprus', cap: 'Lon' },
  RUS: { name: 'Soviet Union', adj: 'Soviet', home: 'Len Mos Bye Kiv Sta Sev Mol', col: '', cap: 'Mos' },
  TUR: { name: 'Turkey', adj: 'Turkish', home: 'Con Ank Smy Arm Kur', col: '', cap: 'Con' },
  FRA: { name: 'France', adj: 'French', home: 'Bre Pic Par Bur Gas Mar Corsica', col: 'Syr Alg Tun Tam', cap: 'Par' },
};
const NEUTRALS = {
  ISL: ['Iceland', 'Isl'], IRE: ['Ireland', 'Ire'], POR: ['Portugal', 'Por'], ESP: ['Spain', 'Nav Mad And Cat Balearics'],
  BEL: ['Belgium', 'Bel'], HOL: ['Netherlands', 'Hol'], DEN: ['Denmark', 'Den'], NOR: ['Norway', 'Osl Lap'],
  SWE: ['Sweden', 'Swe Gotland'], FIN: ['Finland', 'Fin'], LAT: ['Latvia', 'Lat'], LIT: ['Lithuania', 'Lit'],
  POL: ['Poland', 'Dan War Wie Kra Gal Pri'], HUN: ['Hungary', 'Hun'], ROM: ['Romania', 'Tra Buc'], BUL: ['Bulgaria', 'Bul'],
  YUG: ['Yugoslavia', 'Cro Ser'], GRE: ['Greece', 'The Ath Crete'], SWI: ['Switzerland', 'Swi'], MOR: ['Morocco', 'Mor Aga'],
  PER: ['Persia', 'Per'], IRA: ['Iraq', 'Ira'], ARA: ['Arabia', 'Hed'],
};
const PLAYERS = Object.keys(NATIONS);                    // also the first round's order of play, see rules VIII
const FIRST_ORDER = ['GER', 'ITA', 'ENG', 'RUS', 'TUR', 'FRA'];
const SETUP_ORDER = ['FRA', 'TUR', 'RUS', 'ENG', 'ITA', 'GER'];

// d: domain, s: strength, m: movement, f: fire range, c: cost, hits: what it may attack
const TYPES = {
  inf:   { name: 'Infantry', d: 'land', s: 1, m: 2, f: 1, c: 25, hits: 'land base' },
  elite: { name: 'Elite', d: 'land', s: 2, m: 3, f: 1, c: 50, hits: 'land base' },
  tank:  { name: 'Tank', d: 'land', s: 3, m: 4, f: 1, c: 50, hits: 'land base' },
  art:   { name: 'Artillery', d: 'land', s: 4, m: 1, f: 2, c: 25, hits: 'land sea base', def: 1 },
  aa:    { name: 'Anti-Aircraft', d: 'land', s: 3, m: 1, f: 2, c: 25, hits: 'air', def: 1 },
  train: { name: 'Train', d: 'land', s: 1, m: 5, f: 1, c: 25, hits: 'land base', tu: 1 },
  logi:  { name: 'Logistics', d: 'land', s: 0, m: 2, f: 0, c: 10, hits: '' },
  frig:  { name: 'Frigate', d: 'sea', s: 3, m: 3, f: 1, c: 50, hits: 'sea' },
  cru:   { name: 'Cruiser', d: 'sea', s: 4, m: 2, f: 2, c: 100, hits: 'land sea air base' },
  ac:    { name: 'Aircraft Carrier', d: 'sea', s: 2, m: 2, f: 1, c: 100, hits: 'sea air', tu: 1 },
  tship: { name: 'Transport Ship', d: 'sea', s: 0, m: 2, f: 0, c: 25, hits: '', tu: 1 },
  fig:   { name: 'Fighter', d: 'air', s: 5, m: 7, f: 1, c: 25, hits: 'air' },
  bom:   { name: 'Bomber', d: 'air', s: 4, m: 4, f: 1, c: 50, hits: 'land sea air base' },
  tpl:   { name: 'Transport Plane', d: 'air', s: 0, m: 4, f: 0, c: 25, hits: '', tu: 1 },
  ind:     { name: 'Industry', d: 'base', s: 0, m: 0, f: 0, c: 150, hits: '' },
  port:    { name: 'Port', d: 'base', s: 0, m: 0, f: 0, c: 50, hits: '' },
  airport: { name: 'Airport', d: 'base', s: 0, m: 0, f: 0, c: 50, hits: '' },
  mine:    { name: 'Mine', d: 'fort', s: 0, m: 0, f: 0, c: 10, hits: '' },
  obst:    { name: 'Obstacle', d: 'fort', s: 0, m: 0, f: 0, c: 5, hits: '' },
};
for (const k in TYPES) TYPES[k].hit = new Set(TYPES[k].hits.split(' ').filter(Boolean));
const COLS = ['1/4', '1/3', '1/2', '1/1', '2/1', '3/1', '4/1'];
const CRT = [ // rows: die 1..6
  ['Ae', 'Ae', 'Ap', 'Ap', 'Ar', '-', '-'], ['Ae', 'Ae', 'Ar', 'Ar', '-', '-', 'Dr'], ['Ae', 'Ap', 'Ar', '-', 'Dr', 'Dr', 'Dp'],
  ['Ap', 'Ar', '-', 'Dr', 'Dr', 'Dp', 'De'], ['Ar', '-', 'Dr', 'Dr', 'Dp', 'De', 'De'], ['-', 'Dr', 'Dp', 'Dp', 'De', 'De', 'De']];

/* ---------- the board (never changes) ---------- */
const ROWS = MAP.rows, NCOL = MAP.cols, N = ROWS * NCOL;
const REGION = new Array(N).fill(''), KIND = new Uint8Array(N), LANDT = [], SEAT = [], RAIL = new Uint8Array(N);
const NB = [], PASS = { land: [], sea: [], rail: [] };   // PASS.x[i][k]: can x go from i to NB[i][k]
const COUNTRY = {}; // region -> country code
for (const k in NATIONS) for (const r of (NATIONS[k].home + ' ' + NATIONS[k].col).split(' ')) if (r) COUNTRY[r] = k;
for (const k in NEUTRALS) for (const r of NEUTRALS[k][1].split(' ')) COUNTRY[r] = k;
{
  const reg = {}; MAP.regs.forEach((n, i) => reg[MAP.alpha[i]] = n);
  const e = {};
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < NCOL; c++) {
    const i = r * NCOL + c;
    REGION[i] = reg[MAP.reg[r][c]] || ''; KIND[i] = +MAP.kind[r][c]; LANDT[i] = MAP.land[r][c]; SEAT[i] = MAP.sea[r][c]; RAIL[i] = +MAP.rail[r][c];
    [[0, 1], [1, r % 2 - 1], [1, r % 2]].forEach(([dr, dc], k) => {
      const a = r + dr, b = c + dc; if (a >= ROWS || b < 0 || b >= NCOL) return;
      const j = a * NCOL + b, v = [MAP.le, MAP.se, MAP.re].map(m => (+m[r][c] >> k) & 1);
      (e[i] = e[i] || []).push([j, v]); (e[j] = e[j] || []).push([i, v]);
    });
  }
  for (let i = 0; i < N; i++) {
    NB[i] = e[i].map(x => x[0]); PASS.land[i] = e[i].map(x => x[1][0]); PASS.sea[i] = e[i].map(x => x[1][1]); PASS.rail[i] = e[i].map(x => x[1][2]);
  }
}
const CENTRES = MAP.centres.map(([r, c, k, reg], n) => ({ n, i: r * NCOL + c, rm: k === 1 ? 150 : 75, first: k === 1, reg }));
const CENTRE_AT = {}; CENTRES.forEach(c => CENTRE_AT[c.i] = c);
const TOTAL_RM = CENTRES.reduce((a, c) => a + c.rm, 0);
const XY = i => { const r = i / NCOL | 0, c = i % NCOL; return [MAP.x0 + MAP.hw * (2 * c + r % 2), MAP.y0 + MAP.rh * r]; };
const cube = i => { const r = i / NCOL | 0, c = i % NCOL, q = c - (r - r % 2) / 2; return [q, r]; };
function dist(a, b) { const [q, r] = cube(a), [s, t] = cube(b); const x = q - s, y = r - t; return (Math.abs(x) + Math.abs(y) + Math.abs(x + y)) / 2; }
const isLand = i => KIND[i] !== 0, isSea = i => KIND[i] !== 1;
const COASTAL = new Uint8Array(N), SEASIDE = new Uint8Array(N); // land cell on the coast; sea cell on the coast
for (let i = 0; i < N; i++) { COASTAL[i] = isLand(i) && (KIND[i] === 2 || NB[i].some(isSea)) ? 1 : 0; SEASIDE[i] = isSea(i) && (KIND[i] === 2 || NB[i].some(isLand)) ? 1 : 0; }
const inside2 = (i, d) => { const s = new Set([i]); let f = [i]; for (let k = 0; k < d; k++) { const g = []; for (const a of f) for (const b of NB[a]) if (!s.has(b)) { s.add(b); g.push(b); } f = g; } return [...s]; };
const GIBRALTAR = 74 * NCOL + 10, MALTA = REGION.indexOf('Malta');

/* ---------- state helpers ---------- */
let G = null, cache = {}, raCache = {};
const touch = () => { cache = {}; };
const touchRA = () => { raCache = {}; };
function setGame(g) { G = g; touch(); touchRA(); return G; }
function rnd() { G.seed = (G.seed + 0x6D2B79F5) | 0; let t = Math.imul(G.seed ^ G.seed >>> 15, 1 | G.seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const die = () => 1 + Math.floor(rnd() * 6);
const log = (n, t, i) => { G.log.push({ r: G.round, n, t, i }); if (G.log.length > 400) G.log.splice(0, 100); };
const nm = p => TYPES[p.t].name;
const natName = n => NATIONS[n] ? NATIONS[n].name : NEUTRALS[n] ? NEUTRALS[n][0] : n;
const pieces = () => cache.list || (cache.list = Object.values(G.pieces));
const layer = t => TYPES[t].d === 'air' ? 'a' : (TYPES[t].d === 'base' || TYPES[t].d === 'fort') ? 'x' : 's';
function occ() {
  if (cache.occ) return cache.occ; const o = { s: {}, a: {}, x: {} };
  for (const p of pieces()) if (p.i != null) o[layer(p.t)][p.i] = p;
  return cache.occ = o;
}
const at = (i, l) => occ()[l][i];
const cargo = p => { if (!cache.cargo) { cache.cargo = {}; for (const q of pieces()) if (q.in) (cache.cargo[q.in] = cache.cargo[q.in] || []).push(q); } return cache.cargo[p.id] || []; };
const where = p => p.i != null ? p.i : p.in ? where(G.pieces[p.in]) : null;
const active = p => p.i != null;
const boss = n => NATIONS[n] ? n : (G.war[n] && G.war[n].regent) || n;
/* a has given b permission to pass its fire and use its bases */
function allows(a, b) { a = boss(a); b = boss(b); return a === b || !!(G.grants[a] && G.grants[a][b]); }
const hostile = (a, b) => !allows(a, b);
let pretendWar = false; // lets neutralCells() ask "what if war were declared?"
const atPeace = i => { const o = G.owner[i]; return !pretendWar && !!NEUTRALS[o] && !G.war[o]; };
const inBox = i => { if (!G.box) return true; const [x, y] = XY(i), b = G.box; return x > b[0] && x < b[2] && y > b[1] && y < b[3]; };
const controls = n => [n, ...Object.keys(G.war).filter(k => G.war[k].regent === n)];
const mine = n => { const c = controls(n); return pieces().filter(p => c.includes(p.n)); };
const canSee = () => true; // Fog of War hook
const alive = n => pieces().some(p => p.n === n && !p.pris) || CENTRES.some(c => G.owner[c.i] === n);
const homeOf = n => (G.home && G.home[n]) || (NATIONS[n] ? NATIONS[n].home + ' ' + NATIONS[n].col : NEUTRALS[n][1]).split(' ');
function initial(n) { // initial territory, as a lookup
  cache.init = cache.init || {}; if (cache.init[n]) return cache.init[n];
  const h = new Set(homeOf(n)), a = new Uint8Array(N); for (let i = 0; i < N; i++) if (REGION[i] && h.has(REGION[i])) a[i] = 1;
  if (n === 'ENG') a[GIBRALTAR] = 1; if (n === 'ESP') a[GIBRALTAR] = 0; return cache.init[n] = a;
}
function add(t, n, i, extra) { const p = Object.assign({ id: 'p' + (++G.next), t, n, i, still: 0, used: 0 }, extra); if (TYPES[t].d === 'base' && !p.hp) p.hp = 2; G.pieces[p.id] = p; touch(); if (TYPES[t].d === 'base' || TYPES[t].tu) touchRA(); return p; }

/* ---------- where pieces may stand and go ---------- */
function stands(t, i) {
  const T = TYPES[t]; if (!inBox(i) || REGION[i] === 'Swi') return false;
  if (T.d === 'air') return true;
  if (T.d === 'sea') return isSea(i) && (SEAT[i] !== 'i' || HOUSE.shipsEnterIce) && !((t === 'cru' || t === 'ac') && SEAT[i] === 'h');
  if (T.d === 'land') {
    if (t === 'train') return !!RAIL[i];
    if (!isLand(i)) return false;
    return !(T.m < 2 && slow(i)); // snow, mountains and Obstacles cost two, so movement 1 cannot enter
  }
  return true;
}
const slow = i => LANDT[i] === 's' || LANDT[i] === 'm' || (at(i, 'x') && at(i, 'x').t === 'obst');
const stepCost = (t, i) => TYPES[t].d === 'land' && t !== 'train' && slow(i) ? 2 : 1;
const passes = (t, i, k) => t === 'train' ? PASS.rail[i][k] : TYPES[t].d === 'land' ? PASS.land[i][k] : TYPES[t].d === 'sea' ? PASS.sea[i][k] : 1;
function hits(p, d, i) { // may this piece attack domain d on cell i?
  if (!TYPES[p.t].hit.has(d)) return false; return !(p.t === 'cru' && d === 'land' && !COASTAL[i] && !SEASIDE[i]);
}
function inFire(from, range, i) { // fire range, stopped by mountains
  const d = dist(from, i); if (d > range) return false; if (d < 2) return true;
  return NB[from].some(a => LANDT[a] !== 'm' && NB[a].includes(i));
}
function fireCells(from, range) { return inside2(from, range).filter(i => inFire(from, range, i)); }
/* cells where pieces of domain d belonging to n are under enemy fire */
function fireMap(n, d) {
  const key = 'fr' + n + d; if (cache[key]) return cache[key]; const m = new Uint8Array(N);
  for (const p of pieces()) if (active(p) && TYPES[p.t].f && hostile(p.n, n) && TYPES[p.t].hit.has(d)) for (const i of fireCells(p.i, TYPES[p.t].f)) if (hits(p, d, i)) m[i] = 1;
  return cache[key] = m;
}
function blocked(p, i) { // cannot even pass through
  const d = TYPES[p.t].d; if (!stands(p.t, i)) return true;
  if (d === 'land' && atPeace(i) && isLand(i)) return true;
  const q = at(i, layer(p.t)); if (q && hostile(q.n, p.n)) return true;
  if (d !== 'air') { const x = at(i, 'x'); if (x && TYPES[x.t].d === 'base' && hostile(x.n, p.n)) return true; }
  return false;
}
const isMineFor = (i, p) => { const x = at(i, 'x'); return x && x.t === 'mine' && TYPES[p.t].d !== 'air' && hostile(x.n, p.n) ? x : null; };
const capacity = b => b.hp === 1 ? 2 : 4;
function canStore(p, b) { // aircraft into airports/carriers, ships into ports
  if (!b || b.i == null || hostile(b.n, p.n)) return false; const d = TYPES[p.t].d;
  if (b.t === 'airport' && d === 'air') return cargo(b).length < capacity(b);
  if (b.t === 'port' && d === 'sea') return cargo(b).length < capacity(b);
  if (b.t === 'ac' && d === 'air' && !cargo(p).length) return cargo(b).filter(q => TYPES[q.t].d === 'air').length < 3;
  return false;
}
/* every cell p can reach now: {cost, prev, mines, end} plus bases it can enter */
function reach(p) {
  const out = { cells: {}, stores: {} }, T = TYPES[p.t]; const start = where(p);
  if (start == null || !T.m || p.halt || p.oos || p.pris) return out;
  const box = p.in && G.pieces[p.in]; if (box && !['airport', 'port'].includes(box.t) && !(box.t === 'ac' && T.d === 'air')) return out;
  let budget = T.m - p.used; if (budget <= 0) return out;
  const fire = fireMap(p.n, T.d), ra = T.d === 'air' ? raMap(p.n, p.t) : null;
  if (fire[start] && p.used > 0) return out;
  const pinned = !!fire[start], best = { [start]: { cost: 0, mines: 0 } }, open = [[0, 0, start]];
  while (open.length) {
    let b = 0; for (let k = 1; k < open.length; k++) if (open[k][0] < open[b][0] || (open[k][0] === open[b][0] && open[k][1] < open[b][1])) b = k;
    const [c, mn, i] = open.splice(b, 1)[0], me = best[i]; if (me.done) continue; me.done = 1;
    if (i !== start && (fire[i] || pinned)) continue;
    NB[i].forEach((j, k) => {
      if (!(box && i === start && T.d === 'sea') && !passes(p.t, i, k)) return;
      if (blocked(p, j)) return; const nc = c + stepCost(p.t, j), m2 = mn + (isMineFor(j, p) ? 1 : 0); if (nc > budget) return;
      const o = best[j]; if (!o || (!o.done && (nc < o.cost || (nc === o.cost && m2 < o.mines)))) { best[j] = { cost: nc, mines: m2, prev: i }; open.push([nc, m2, j]); }
    });
  }
  for (const k in best) {
    const i = +k; if (!at(i, layer(p.t)) && (!ra || ra[i]) && (i !== start || box)) if (i !== start || stands(p.t, i)) out.cells[i] = best[i];
    if (T.d !== 'land') for (const j of T.d === 'sea' ? [i, ...NB[i]] : [i]) for (const l of 'xs') { const b = at(j, l); if (b && b !== box && canStore(p, b) && (!out.stores[b.id] || out.stores[b.id].cost > best[i].cost)) out.stores[b.id] = { ...best[i], from: i }; }
  }
  out.best = best; return out;
}
function pathTo(best, i) { const r = [i]; while (best[i].prev != null) r.unshift(i = best[i].prev); return r; }

function removePiece(p) { for (const q of cargo(p)) removePiece(q); delete G.pieces[p.id]; touch(); if (TYPES[p.t].d === 'base' || TYPES[p.t].tu || p.t === 'logi') touchRA(); }
/* step onto a cell: mines and conquest. Returns false if the piece was lost. */
function enter(p, i) {
  const m = isMineFor(i, p);
  if (m) {
    removePiece(m); const el = p.t === 'elite' || cargo(p).some(q => q.t === 'elite');
    if (el) log(p.n, `${nm(p)} cleared a mine`, i);
    else if (rnd() < .5) { log(p.n, `${nm(p)} was destroyed by a mine`, i); removePiece(p); return false; }
    else log(p.n, `${nm(p)} survived a mine`, i);
  }
  if (TYPES[p.t].d === 'land' && isLand(i) && !atPeace(i)) take(i, p.n);
  return true;
}
const freed = []; // prisoners set free by a capture; placed once the capturing piece has stopped
const flush = () => { while (freed.length) { const p = freed.pop(); if (G.pieces[p.id] && p.pris) release(p); } };
function take(i, n) {
  const o = G.owner[i]; if (!o || o === n || !hostile(o, n)) return; G.owner[i] = n; const c = CENTRE_AT[i];
  if (c) {
    log(n, `captured the centre in ${c.reg} from ${natName(o)}`, i);
    for (const p of pieces()) if (p.pris && p.pris.c === c.n) { if (boss(p.n) === boss(n)) freed.push(p); else p.pris.by = n; }
  }
}
function moveTo(p, i) {
  const r = reach(p), t = r.cells[i]; if (!t) return false; return walk(p, pathTo(r.best, i), t.cost);
}
function walk(p, path, cost) {
  const from = path[0]; let last = from; p.in = null; p.used += cost; p.moved = 1;
  const tr = { n: p.n, path }; G.trail.push(tr);
  for (const i of path.slice(1)) { last = i; if (!enter(p, i)) { touch(); flush(); return 'lost'; } }
  p.i = last; touch(); flush(); if (fireMap(p.n, TYPES[p.t].d)[last]) p.halt = 1;
  if (TYPES[p.t].tu || p.t === 'logi') touchRA(); return true;
}
function storeIn(p, b) {
  const r = reach(p), s = r.stores[b.id]; if (!s) return false;
  if (walk(p, pathTo(r.best, s.from), s.cost) !== true) return 'lost'; p.i = null; p.in = b.id; touch(); return true;
}

/* ---------- transport ---------- */
const nearBase = (n, i, t) => [i, ...NB[i]].some(j => { const b = at(j, 'x'); return b && b.t === t && !hostile(b.n, n); });
function trainReach(t) { // the train's cell plus a chain of up to three Logistics
  const s = [t.i]; let f = [t.i], left = 3;
  while (left && f.length) { const g = []; for (const a of f) for (const j of NB[a]) { const q = at(j, 's'); if (left && q && q.t === 'logi' && !hostile(q.n, t.n) && !s.includes(j)) { s.push(j); g.push(j); left--; } } f = g; }
  return s;
}
function roomFor(p, t) {
  const d = TYPES[p.t].d, c = cargo(t); if (p === t || cargo(p).length || d === 'sea' || d === 'base' || d === 'fort' || boss(p.n) !== boss(t.n)) return false;
  if (t.t === 'tship') return c.length < 3; if (t.t === 'tpl') return d === 'land' && p.t !== 'train' && p.t !== 'art' && c.length < 3;
  if (t.t === 'train') return p.t !== 'train' && c.length < 3;
  if (t.t === 'ac') return c.filter(q => (TYPES[q.t].d === 'air') === (d === 'air')).length < (d === 'air' ? 3 : 1); return false;
}
function gate(p, t, i) { // may p be handed between cell i and transport t here?
  const d = TYPES[p.t].d;
  if (t.t === 'train') { const s = trainReach(t); if (!s.some(a => a === i || NB[a].includes(i))) return false; return d === 'land' || nearBase(p.n, t.i, 'airport'); }
  if (dist(i, t.i) > 1) return false;
  if (t.t === 'ac') return d === 'air' || nearBase(p.n, i, 'port');
  if (t.t === 'tpl') return nearBase(p.n, i, 'airport');
  if (nearBase(p.n, i, 'port')) return true;
  return (p.t === 'inf' || p.t === 'elite') && COASTAL[i] && (SEAT[t.i] === 'h' || KIND[t.i] === 2);
}
const canLoad = (p, t) => active(p) && active(t) && TYPES[t.t].tu && !p.oos && roomFor(p, t) && gate(p, t, p.i);
function load(p, t) { if (!canLoad(p, t)) return false; p.in = t.id; p.i = null; p.moved = 1; touch(); if (TYPES[p.t].tu || p.t === 'logi') touchRA(); return true; }
function unloadCells(p) {
  const t = p.in && G.pieces[p.in]; if (!t || !active(t) || !TYPES[t.t].tu) return []; const l = layer(p.t);
  const s = new Set([t.i, ...NB[t.i]]); if (t.t === 'train') for (const a of trainReach(t)) for (const j of [a, ...NB[a]]) s.add(j);
  const ra = TYPES[p.t].d === 'air' ? raMap(p.n, p.t) : null;
  return [...s].filter(i => !at(i, l) && !blocked(p, i) && (!ra || ra[i]) && (gate(p, t, i) || (t.t === 'tpl' && i === t.i && (p.t === 'elite' || p.t === 'logi'))));
}
function unload(p, i) {
  const t = G.pieces[p.in]; if (!unloadCells(p).includes(i)) return false; const drop = t.t === 'tpl' && !gate(p, t, i);
  p.in = null; p.moved = 1; if (drop) p.used = 99; if (!enter(p, i)) { flush(); return 'lost'; } p.i = i; touch(); flush(); if (fireMap(p.n, TYPES[p.t].d)[i]) p.halt = 1;
  if (TYPES[p.t].tu || p.t === 'logi') touchRA(); return true;
}

/* cells of neutral countries that land piece p could enter this phase if war were declared: {cell: country} */
function neutralCells(p) {
  const out = {}; if (TYPES[p.t].d !== 'land' || p.pris) return out; let cells = [], best = null; const t = p.in && G.pieces[p.in];
  pretendWar = true; try { if (t && active(t) && TYPES[t.t].tu) cells = unloadCells(p); else { const r = reach(p); cells = Object.keys(r.cells).map(Number); best = r.best; } } finally { pretendWar = false; }
  for (const i of cells) { if (!atPeace(i) || !isLand(i)) continue; const k = G.owner[i]; if (!best || pathTo(best, i).every(j => !atPeace(j) || !isLand(j) || G.owner[j] === k)) out[i] = k; }
  return out;
}

/* ---------- radius of action ---------- */
function spread(src, limit, ok, cost) { // src: [[cell, startCost]]
  const d = new Uint8Array(N).fill(255), q = Array.from({ length: limit + 3 }, () => []);
  for (const [i, c] of src) if (c <= limit && c < d[i]) { d[i] = c; q[c].push(i); }
  for (let c = 0; c <= limit; c++) for (let x = 0; x < q[c].length; x++) { const i = q[c][x]; if (d[i] !== c) continue; for (let k = 0; k < NB[i].length; k++) { const j = NB[i][k]; if (d[j] <= c + 1 || !ok(i, k, j)) continue; const e = c + cost(j); if (e <= limit && e < d[j]) { d[j] = e; q[e].push(j); } } }
  return d;
}
function radius(n) {
  if (raCache[n]) return raCache[n];
  const thr = { land: new Uint8Array(N), sea: new Uint8Array(N), air: new Uint8Array(N) }, ps = pieces().filter(active);
  for (const p of ps) if (hostile(p.n, n)) for (const d in thr) if (TYPES[p.t].hit.has(d)) thr[d][p.i] = 1;
  const obst = i => { const x = at(i, 'x'); return x && x.t === 'obst'; }, mt = i => LANDT[i] === 'm' || obst(i);
  const lok = (i, k, j) => (PASS.land[i][k] || KIND[i] === 0) && isLand(j) && REGION[j] !== 'Swi', lc = j => mt(j) || thr.land[j] ? 2 : 1;
  const sok = (i, k, j) => isSea(j), sc = j => thr.sea[j] ? 2 : 1, aok = () => true, ac = j => mt(j) || thr.air[j] ? 2 : 1;
  const ini = initial(n), friends = ps.filter(p => !hostile(p.n, n));
  const bases = friends.filter(p => TYPES[p.t].d === 'base').map(p => [p.i, 0]);
  const dl = spread(bases, 9, lok, lc), land = new Uint8Array(N), far = new Uint8Array(N), sea = new Uint8Array(N);
  for (let i = 0; i < N; i++) { if (ini[i] || dl[i] <= 6) land[i] = 1; if (ini[i] || dl[i] <= 9) far[i] = 1; }
  const src = friends.filter(p => p.t === 'port').map(p => [p.i, 0]);
  for (let i = 0; i < N; i++) if (ini[i] && isLand(i) && COASTAL[i]) src.push([i, 0]);
  const ds = spread(src, 12, sok, sc); for (let i = 0; i < N; i++) if (ds[i] <= 12) sea[i] = 1;
  const links = friends.filter(p => p.t === 'train' || p.t === 'tship' || p.t === 'logi'); let more = true;
  while (more) {
    more = false;
    for (let k = links.length - 1; k >= 0; k--) {
      const p = links[k], ok = p.t === 'tship' ? sea[p.i] : p.t === 'train' ? far[p.i] : land[p.i]; if (!ok) continue; links.splice(k, 1); more = true;
      const a = spread([[p.i, 0]], 6, lok, lc); for (let i = 0; i < N; i++) { if (a[i] <= 4) land[i] = 1; if (a[i] <= 6) far[i] = 1; }
      if (p.t !== 'train') { const s = spread([[p.i, 0]], 12, sok, sc); for (let i = 0; i < N; i++) if (s[i] <= 12) sea[i] = 1; }
    }
  }
  const fields = friends.filter(p => p.t === 'airport' || p.t === 'ac'), da = spread(fields.map(p => [p.i, 0]), 12, aok, ac), fig = new Uint8Array(N), bom = new Uint8Array(N);
  for (let i = 0; i < N; i++) { if (da[i] <= 8) fig[i] = 1; if (da[i] <= 12) bom[i] = 1; }
  return raCache[n] = { land, far, sea, fig, bom, fields, each: fields.map(p => ({ p, d: spread([[p.i, 0]], 12, aok, ac) })) };
}
function raMap(n, t) { const r = radius(n), d = TYPES[t].d; return d === 'sea' ? r.sea : t === 'elite' || t === 'train' ? r.far : d === 'land' ? r.land : t === 'fig' ? r.fig : r.bom; }
const inRA = p => p.i == null || !!raMap(p.n, p.t)[p.i];
/* aircraft beyond the reach, or the capacity, of friendly airports are lost at once */
function checkAircraft() {
  touchRA(); touch();
  for (const n of new Set(pieces().filter(p => TYPES[p.t].d === 'air').map(p => p.n))) {
    const r = radius(n), left = new Map(r.fields.map(f => [f.id, f.t === 'ac' ? HOUSE.carrierAirRA : f.hp === 1 ? 4 : 8]));
    const air = pieces().filter(p => p.n === n && TYPES[p.t].d === 'air' && !p.pris);
    for (const p of air) if (p.in && left.has(p.in)) left.set(p.in, left.get(p.in) - 1);
    const list = air.filter(active).map(p => ({ p, o: r.each.filter(e => e.d[p.i] <= (p.t === 'fig' ? 8 : 12)).map(e => e.p.id) })).sort((a, b) => a.o.length - b.o.length);
    for (const { p, o } of list) { const k = o.sort((a, b) => left.get(b) - left.get(a))[0]; if (k && left.get(k) > 0) left.set(k, left.get(k) - 1); else { log(n, `${nm(p)} was lost: no friendly airport in reach`, p.i); removePiece(p); } }
  }
}

/* ---------- combat ---------- */
const isDual = p => HOUSE.dual[p.t];
function strength(p, d) { const u = HOUSE.dual[p.t], s = u ? u[d === 'air' ? 1 : 0] : TYPES[p.t].s; return p.oos ? s / 2 : s; }
function defence(p, atts) {
  const T = TYPES[p.t]; let s; if (T.d === 'base' || !T.s) s = .5; else if (T.def) s = T.def;
  else if (HOUSE.dual[p.t]) { const u = HOUSE.dual[p.t]; s = HOUSE.dualDefence === 'high' ? Math.max(...u) : HOUSE.dualDefence === 'low' ? Math.min(...u) : Math.max(...(atts.length ? atts : [p]).map(a => u[TYPES[a.t].d === 'air' ? 1 : 0])); }
  else s = T.s;
  if (p.oos) s /= 2; if (T.d !== 'base' && LANDT[p.i] === 'm' && isLand(p.i)) s += 1; return s;
}
function column(A, D) { if (A >= D) return 2 + Math.min(4, Math.floor(A / D + 1e-9)); return 4 - Math.min(4, Math.ceil(D / A - 1e-9)); }
const ready = (p, d) => active(p) && TYPES[p.t].s > 0 && !(isDual(p) ? (d === 'air' ? p.shotA : p.shotG) : p.shotA || p.shotG);
function canAttack(p, q) {
  if (!active(p) || !active(q) || !hostile(p.n, q.n) || G.owner && NEUTRALS[q.n] && !G.war[q.n]) return false; const d = TYPES[q.t].d; if (d === 'fort') return false;
  return ready(p, d) && hits(p, d, q.i) && inFire(p.i, TYPES[p.t].f, q.i);
}
const targetsOf = p => pieces().filter(q => canAttack(p, q));
const attackersOn = (n, q) => mine(n).filter(p => canAttack(p, q));
function odds(atts, q) { const A = atts.reduce((a, p) => a + strength(p, TYPES[q.t].d), 0), D = defence(q, atts); return { A, D, col: column(A, D) }; }
const unbreakable = p => p.fixed;
function canAdvance(p, i) { if (TYPES[p.t].d !== 'land' || p.oos) return false; const k = NB[p.i].indexOf(i); return k >= 0 && !!passes(p.t, p.i, k) && stands(p.t, i) && !blocked(p, i) && !at(i, 's'); }
function attack(ids, tid, advId) {
  const q = G.pieces[tid], atts = ids.map(k => G.pieces[k]).filter(p => p && q && canAttack(p, q)); if (!atts.length) return null;
  const d = TYPES[q.t].d, { A, D, col } = odds(atts, q), roll = die(); let res = CRT[roll - 1][col]; const cell = q.i;
  for (const p of atts) { if (isDual(p)) p[d === 'air' ? 'shotA' : 'shotG'] = 1; else p.shotA = p.shotG = 1; }
  const out = { A, D, col, roll, res, cell, notes: [], q: nm(q), qn: q.n, n: atts[0].n, atts: atts.map(p => p.t) }, say = t => out.notes.push(t);
  if (res[0] === 'A') {
    for (const p of atts) {
      const pd = TYPES[p.t].d, mixed = (pd === 'land') !== (d === 'land') && d !== 'base'; let r = res[1];
      if (r === 'p') r = pd === 'sea' || p.t === 'train' || (mixed) ? 'r' : pd === 'air' ? 'e' : 'p';
      hurt(p, r, q.n, say);
    }
  } else if (res[0] === 'D') {
    if (d === 'base') { if (res === 'De') hitBase(q, say); else say(`${nm(q)} holds: bases neither retreat nor surrender`); }
    else {
      const mixed = atts.every(p => (TYPES[p.t].d === 'land') !== (d === 'land')); let r = res[1];
      if (r === 'p') r = d === 'sea' || q.t === 'train' || mixed ? 'r' : d === 'air' ? 'e' : 'p';
      hurt(q, r, atts[0].n, say);
      if (d === 'land' && HOUSE.advanceAfter.includes(r) && !at(cell, 's')) {
        const c = atts.filter(p => G.pieces[p.id] && canAdvance(p, cell)), w = c.find(p => p.id === advId) || c.sort((a, b) => defence(b, []) - defence(a, []))[0];
        if (w) { const f = w.i; w.i = null; if (enter(w, cell)) { w.i = cell; touch(); say(`${nm(w)} advanced`); G.trail.push({ n: w.n, path: [f, cell] }); } touch(); flush(); if (TYPES[w.t].tu) touchRA(); }
      }
    }
  } else say('No effect');
  touch(); touchRA();
  log(out.n, `${atts.map(nm).join(', ')} attacked ${natName(out.qn)}'s ${out.q} at ${COLS[col]}, rolled ${roll}: ${out.notes.join('; ')}`, cell); return out;
}
function hurt(p, r, by, say) {
  if (r === 'e') { say(`${nm(p)} eliminated`); removePiece(p); }
  else if (r === 'p') { say(capture(p, by) ? `${nm(p)} taken prisoner` : `${nm(p)} eliminated`); }
  else say(retreat(p) ? `${nm(p)} retreated` : `${nm(p)} had no retreat and was destroyed`);
}
function hitBase(b, say) {
  if (unbreakable(b)) { const c = cargo(b).sort((x, y) => TYPES[y.t].c - TYPES[x.t].c)[0]; if (c) { say(`${nm(c)} stored there destroyed`); removePiece(c); } else say(`${b.fixed} cannot be destroyed`); return; }
  if (b.hp === 1) { say(`${nm(b)} destroyed`); removePiece(b); return; }
  b.hp = 1; say(`${nm(b)} damaged to 50%`); touchRA();
  if (b.t !== 'ind') for (const c of cargo(b).sort((x, y) => TYPES[y.t].c - TYPES[x.t].c).slice(2)) { say(`${nm(c)} stored there lost`); removePiece(c); }
}
function capture(p, by) {
  const c = CENTRES.filter(c => G.owner[c.i] === by).sort((a, b) => dist(a.i, p.i) - dist(b.i, p.i))[0]; if (!c) { removePiece(p); return false; }
  for (const q of cargo(p)) removePiece(q); p.i = null; p.pris = { by, c: c.n }; touch(); touchRA(); return true;
}
function freeCell(p, i, max = 6) { const seen = new Set([i]); let f = [i]; for (let k = 0; k <= max; k++) { for (const a of f) if (!at(a, layer(p.t)) && !blocked(p, a)) return a; const g = []; for (const a of f) for (const b of NB[a]) if (!seen.has(b)) { seen.add(b); g.push(b); } f = g; } return null; }
function release(p) {
  const c = CENTRES.filter(c => G.owner[c.i] === p.n).sort((a, b) => dist(a.i, CENTRES[p.pris.c].i) - dist(b.i, CENTRES[p.pris.c].i))[0], i = c ? freeCell(p, c.i) : null;
  delete p.pris; if (i == null) { removePiece(p); return false; } p.i = i; p.halt = 1; touch(); log(p.n, `${nm(p)} was released`, i); return true;
}
function retreat(p) {
  const T = TYPES[p.t], fire = fireMap(p.n, T.d), ra = raMap(p.n, p.t), foes = pieces().filter(q => active(q) && TYPES[q.t].s && hostile(q.n, p.n) && dist(q.i, p.i) < 5);
  const o = NB[p.i].filter((j, k) => passes(p.t, p.i, k) && !blocked(p, j) && !at(j, layer(p.t)) && !fire[j] && (T.d !== 'air' || ra[j]));
  if (o.length) {
    const sc = j => (ra[j] ? 6 : 0) + (isMineFor(j, p) ? -9 : 0) + (G.owner[j] === p.n ? 2 : 0) + foes.reduce((a, q) => a + Math.min(4, dist(q.i, j)) / foes.length, 0), i = o.sort((a, b) => sc(b) - sc(a))[0];
    if (!enter(p, i)) { flush(); return true; } p.i = i; p.moved = 1; touch(); flush(); if (T.tu || p.t === 'logi') touchRA(); return true;
  }
  const box = pieces().find(t => active(t) && dist(t.i, p.i) < 2 && (T.d === 'land' ? canLoad(p, t) : canStore(p, t))); if (box) { p.in = box.id; p.i = null; touch(); return true; }
  removePiece(p); return false;
}

/* ---------- neutral countries ---------- */
function declareWar(n, k) {
  if (!NEUTRALS[k] || G.war[k] || k === 'SWI') return false;
  const pool = G.order.filter(m => m !== n && alive(m) && !allows(m, n) && !allows(n, m)), regent = pool.length ? pool[Math.floor(rnd() * pool.length)] : null;
  G.war[k] = { by: n, regent }; touch(); touchRA(); let first = null;
  const cs = CENTRES.filter(c => G.owner[c.i] === k), foes = pieces().filter(p => active(p) && p.n === n && TYPES[p.t].d === 'land');
  const put = (t, i) => { const p = add(t, k, null); const c = [];
    for (const j of inside2(i, 5)) if (G.owner[j] === k && !at(j, layer(t)) && !blocked(p, j)) c.push(j); if (TYPES[t].d === 'sea') for (const j of inside2(i, 7)) if (isSea(j) && !at(j, 's') && !blocked(p, j)) c.push(j);
    const s = j => dist(i, j) + (foes.some(f => dist(f.i, j) < 2) ? 3 : 0); const j = c.sort((a, b) => s(a) - s(b))[0]; if (j == null) removePiece(p); else { p.i = j; touch(); first = first ?? j; } };
  for (const c of cs) for (const t of ['inf', 'inf', 'inf', 'elite', 'train']) put(t, c.i);
  const coast = cs.find(c => inside2(c.i, 1).some(isSea)); if (coast) { put('frig', coast.i); put('tship', coast.i); }
  touch(); touchRA(); log(n, `declared war on ${natName(k)}` + (regent ? `; ${natName(regent)} commands its forces` : ''), (cs[0] || {}).i ?? first); return true;
}
function setGrant(a, b, on) { G.grants[a] = G.grants[a] || {}; if (on) G.grants[a][b] = 1; else delete G.grants[a][b]; touch(); touchRA(); log(a, on ? `gave ${natName(b)} permission to pass and use its bases` : `withdrew ${natName(b)}'s permission`); }

/* ---------- order of play ---------- */
const income = n => CENTRES.reduce((a, c) => a + (G.owner[c.i] === n ? c.rm : 0), 0);
function startMove() {
  const n = G.turn; touch(); touchRA(); G.trail = [];
  for (const p of mine(n)) { p.used = 0; delete p.moved; delete p.halt; delete p.shotA; delete p.shotG; delete p.oos; }
  touch();
  for (const p of mine(n)) if (active(p) && ['land', 'sea'].includes(TYPES[p.t].d) && !inRA(p)) {
    if (die() === 1) { log(p.n, `${nm(p)} out of supply was lost`, p.i); removePiece(p); } else p.oos = 1;
  }
  touch();
}
function endMove() {
  const n = G.turn;
  for (const p of mine(n)) p.still = p.moved ? 0 : p.still + 1;
  for (const b of pieces().filter(p => active(p) && TYPES[p.t].d === 'base' && hostile(p.n, n))) {
    if (at(b.i, 's') && hostile(at(b.i, 's').n, n)) continue; if (NEUTRALS[b.n] && !G.war[b.n]) continue;
    const c = NB[b.i].map(j => at(j, 's')).find(p => p && boss(p.n) === n && TYPES[p.t].s && p.still >= 2); if (!c) continue;
    for (const q of cargo(b)) removePiece(q); log(c.n, `captured ${b.fixed ? b.fixed : 'an ' + nm(b)} from ${natName(b.n)}`.replace('an Port', 'a Port'), b.i); b.n = c.n; if (b.t === 'ind') b.idle = 1; if (isLand(b.i)) take(b.i, c.n); touch(); touchRA();
  }
  // "behind the line of attack": a region whose centres are all yours and that holds no enemy land piece is yours
  const regs = {}; for (let i = 0; i < N; i++) if (REGION[i] && isLand(i)) (regs[REGION[i]] = regs[REGION[i]] || []).push(i);
  for (const r in regs) {
    const cs = CENTRES.filter(c => c.reg === r), cells = regs[r]; if (cs.length ? !cs.every(c => G.owner[c.i] === n) : !cells.some(i => { const p = at(i, 's'); return p && p.n === n; })) continue;
    if (cells.some(i => { const p = at(i, 's'); return p && TYPES[p.t].d === 'land' && hostile(p.n, n); })) continue;
    for (const i of cells) if (G.owner[i] && !atPeace(i) && !CENTRE_AT[i]) take(i, n);
  }
  flush(); checkAircraft(); G.phase = 'attack';
}
function winner() {
  if (G.over) return G.over;
  if (G.mode === 'berlin') {
    const b = CENTRES.find(c => c.reg === 'Ber'); if (G.owner[b.i] === 'RUS') G.over = { n: 'RUS', why: 'Soviet pieces entered Berlin' };
    else if (G.round > 15) G.over = { n: 'GER', why: 'Berlin held for 15 turns' }; return G.over;
  }
  for (const n of PLAYERS) if (income(n) * 2 > TOTAL_RM) return G.over = { n, why: `${natName(n)} holds more than half of all raw materials` };
  const l = PLAYERS.filter(alive); if (l.length === 1) return G.over = { n: l[0], why: 'No other nation is left' }; return null;
}
function nextTurn() { // after a nation's attack or build phase
  let k = G.order.indexOf(G.turn) + 1; while (k < G.order.length && !alive(G.order[k])) k++;
  if (k < G.order.length) { G.turn = G.order[k]; if (G.phase === 'build') startBuild(); else { G.phase = 'move'; startMove(); } return; }
  if (G.phase !== 'build' && G.round % HOUSE.roundsPerBuild === 0) { G.phase = 'build'; G.turn = G.order.find(alive); startBuild(); return; }
  if (G.phase === 'build') for (const p of pieces()) delete p.idle;
  G.round++; if (winner()) return; G.order.unshift(G.order.pop()); G.phase = 'move'; G.turn = G.order.find(alive); startMove();
}
function endPhase() {
  if (G.over) return;
  if (G.phase === 'setup') { const k = G.setup.indexOf(G.turn) + 1; if (k < G.setup.length) G.turn = G.setup[k]; else { G.phase = 'move'; G.turn = G.order[0]; delete G.shop; checkAircraft(); startMove(); } return; }
  if (G.phase === 'move') endMove(); else { if (G.phase === 'attack') checkAircraft(); nextTurn(); } winner();
}

/* ---------- construction ---------- */
function startBuild() {
  const n = G.turn, left = {}; for (const p of pieces()) if (p.t === 'ind' && p.n === n && !p.idle) left[p.id] = p.hp === 1 ? 75 : 150;
  G.build = { left, rm: { [n]: income(n) }, first: !pieces().some(p => p.t === 'ind' && p.n === n) };
  for (const k of controls(n)) if (k !== n) G.build.rm[k] = income(k); touch();
}
const capLeft = () => Object.values(G.build.left).reduce((a, b) => a + b, 0);
const credits = n => Math.min(G.build.rm[n] || 0, capLeft());
const priceOf = t => G.phase === 'build' && t === 'ind' && G.build.first ? HOUSE.initialIndustryCost : TYPES[t].c;
function mayBuild(t, n) { // '' when allowed, otherwise the reason
  const B = G.build, c = priceOf(t); if (t === 'ind' && B.first) return (B.rm[n] || 0) >= c ? '' : 'Not enough raw materials';
  if (n !== G.turn && (TYPES[t].d === 'base' || t === 'inf' || t === 'elite')) return 'Not for foreign nations';
  if (t === 'elite') { const k = G.built[n] || { inf: 0, elite: 0 }; if ((k.elite + 1) * 3 > k.inf) return 'Needs three Infantry built first'; }
  return credits(n) >= c ? '' : 'Not enough credits';
}
function buildCells(t, n) {
  if (mayBuild(t, n)) return []; const T = TYPES[t], c = priceOf(t), out = new Set(), ghost = { t, n };
  if (n !== G.turn) { for (const k of CENTRES) if (G.owner[k.i] === n) { const i = freeCell(ghost, k.i, 3); if (i != null) out.add(i); } return [...out]; }
  if (T.d === 'air') { for (const p of pieces()) if (p.t === 'airport' && p.n === n && cargo(p).length < capacity(p)) out.add(p.i); }
  else if (T.d === 'land' || T.d === 'sea') { for (const id in G.build.left) if (G.build.left[id] >= c) { const f = G.pieces[id]; if (T.d === 'sea' && !COASTAL[f.i]) continue; for (const i of [f.i, ...NB[f.i]]) if (!at(i, 's') && !blocked(ghost, i) && !(T.d === 'land' && !isLand(i))) out.add(i); } }
  else {
    const r = radius(n); for (let i = 0; i < N; i++) {
      if (at(i, 'x') || !inBox(i) || REGION[i] === 'Swi' || atPeace(i)) continue; const s = at(i, 's'); if (s && hostile(s.n, n)) continue;
      if (t === 'mine' ? !(r.land[i] || r.sea[i]) : !(r.land[i] && isLand(i))) continue; if (T.d === 'base' && G.owner[i] !== n) continue; if (t === 'port' && !COASTAL[i]) continue; out.add(i);
    }
  }
  return [...out];
}
function build(t, n, i) {
  if (!buildCells(t, n).includes(i)) return false; const B = G.build; let c = priceOf(t); B.rm[n] -= c;
  if (t === 'ind' && B.first) B.first = false;
  else { const T = TYPES[t], near = Object.keys(B.left).filter(id => T.d === 'land' || T.d === 'sea' ? n !== G.turn || dist(G.pieces[id].i, i) < 2 && B.left[id] >= c && (T.d !== 'sea' || COASTAL[G.pieces[id].i]) : true).sort((a, b) => B.left[b] - B.left[a]); for (const id of near) { const x = Math.min(c, B.left[id]); B.left[id] -= x; c -= x; if (!c) break; } }
  const p = TYPES[t].d === 'air' ? add(t, n, null, { in: at(i, 'x') && at(i, 'x').t === 'airport' ? at(i, 'x').id : null }) : add(t, n, i); if (TYPES[t].d === 'air' && !p.in) p.i = i;
  const k = G.built[n] = G.built[n] || { inf: 0, elite: 0 }; if (k[t] != null) k[t]++; touch(); touchRA(); return p;
}
const canRepair = b => b.hp === 1 && TYPES[b.t].d === 'base' && ['elite', 'logi'].every(t => [b.i, ...NB[b.i]].some(j => { const q = at(j, 's'); return q && q.t === t && q.n === b.n; }));
function repair(b) { if (!canRepair(b)) return false; b.hp = 2; touch(); touchRA(); log(b.n, `rebuilt its ${nm(b)}`, b.i); return true; }

/* ---------- starting a game ---------- */
const ARMIES = { // Express option; "x" pieces go to the colonies
  GER: ['cru frig3 tship2 fig4 bom4 tpl2 inf6 elite2 tank6 art2 aa2 train logi2', ''],
  ENG: ['ac cru2 frig3 tship3 fig3 bom3 tpl inf elite tank aa2', 'inf2 elite art train'],
  RUS: ['cru2 frig3 tship2 fig2 bom tpl2 inf8 elite tank art3 aa train3', ''],
  FRA: ['cru2 frig2 tship3 fig2 bom2 tpl2 inf3 elite tank2 art2 aa4 train', 'inf2 elite art2 train'],
  ITA: ['cru2 frig4 tship2 fig3 bom tpl3 inf2 elite tank art2 aa2', 'inf2 tank train'],
  TUR: ['cru frig2 tship fig2 bom tpl inf4 elite2 tank art aa2 train2 logi2', ''],
};
const BERLIN = { GER: ['fig2 tpl2 inf3 elite3 tank4 art4 aa2 train2 logi3', ''], RUS: ['fig2 bom4 tpl2 inf8 elite2 tank9 art2 train4 logi9', ''] };
const KIT = 'ind2 port2 airport2 mine5 obst5';
const unpack = s => s.split(' ').filter(Boolean).flatMap(w => { const m = w.match(/^([a-z]+)(\d*)$/); return Array(+m[2] || 1).fill(m[1]); });
const isColony = (n, i) => NATIONS[n].col.split(' ').includes(REGION[i]) || i === GIBRALTAR;
function newGame({ mode = 'express', players = {}, sides = 'historical', seed = (Date.now() | 0) } = {}) {
  setGame({ v: 1, mode, seed, round: 1, phase: 'setup', turn: '', order: [...FIRST_ORDER], setup: [...SETUP_ORDER], players: {}, grants: {}, war: {}, owner: [], pieces: {}, next: 0, log: [], trail: [], built: {}, over: null });
  if (mode === 'berlin') { G.order = ['GER', 'RUS']; G.setup = ['GER', 'RUS']; const x = i => MAP.w / 3 * i, y = i => MAP.h / 3 * i; G.box = [x(1), y(1), MAP.w + 9, y(2)]; G.home = { RUS: ('Lat Lit ' + NATIONS.RUS.home).split(' ') }; }
  for (const n of G.order) G.players[n] = players[n] || 'ai';
  for (let i = 0; i < N; i++) { const r = REGION[i]; G.owner[i] = r && isLand(i) ? COUNTRY[r] : ''; if (G.owner[i] && mode === 'berlin' && (r === 'Lat' || r === 'Lit')) G.owner[i] = 'RUS'; }
  if (mode === 'berlin') G.war.POL = { by: 'RUS', regent: null }; else { G.owner[GIBRALTAR] = 'ENG'; add('airport', 'ENG', MALTA, { fixed: 'Malta' }); add('port', 'ENG', GIBRALTAR, { fixed: 'Gibraltar' }); }
  if (sides === 'historical' && mode !== 'berlin') for (const t of [['GER', 'ITA'], ['ENG', 'FRA', 'RUS']]) for (const a of t) for (const b of t) if (a !== b) (G.grants[a] = G.grants[a] || {})[b] = 1;
  G.sides = sides; touch();
  if (mode === 'berlin') { const w = CENTRES.find(c => c.reg === 'War'); add('airport', 'POL', w.i); }
  if (mode === 'custom') { G.shop = {}; for (const n of G.order) { const s = { home: 0, col: 0 }; for (const c of CENTRES) if (G.owner[c.i] === n) s[isColony(n, c.i) ? 'col' : 'home'] += 2 * c.rm; G.shop[n] = s; } }
  for (const n of G.setup) deploy(n, mode === 'custom' && G.players[n] === 'human');
  G.turn = G.setup[0]; G.log = []; return G;
}
/* a nation passes from a person to the computer or back; before its set-up in "build your own" its forces change with it */
function setPlayer(n, kind) {
  const was = G.players[n]; G.players[n] = kind; if (was === kind || G.phase !== 'setup' || !G.shop || G.setup.indexOf(n) < G.setup.indexOf(G.turn)) return;
  for (const p of pieces()) if (p.n === n && !p.fixed && G.pieces[p.id]) removePiece(p);
  const s = G.shop[n] = { home: 0, col: 0 }; for (const c of CENTRES) if (G.owner[c.i] === n) s[isColony(n, c.i) ? 'col' : 'home'] += 2 * c.rm; touch(); touchRA(); deploy(n, kind === 'human');
}
/* automatic starting positions; players can rearrange them before the first round */
function deploy(n, basesOnly) {
  const own = i => G.owner[i] === n && isLand(i) && inBox(i), cs = CENTRES.filter(c => own(c.i)), home = cs.filter(c => !isColony(n, c.i) || G.mode === 'berlin'), col = cs.filter(c => isColony(n, c.i));
  const cap = home.find(c => c.reg === NATIONS[n].cap) || home[0], foe = G.order.filter(m => hostile(n, m)), foeC = CENTRES.filter(c => foe.includes(G.owner[c.i]));
  const threat = i => Math.min(...foeC.map(c => dist(i, c.i))), front = [...home].sort((a, b) => threat(a.i) - threat(b.i));
  const cellsNear = (i, r, f) => inside2(i, r).filter(f), pick = (t, i, r, f) => { f = f || (() => true); const g = { t, n }; return cellsNear(i, r, j => (own(j) || TYPES[t].d === 'sea' || (t === 'mine' && !REGION[j])) && !at(j, layer(t)) && !blocked(g, j) && !(CENTRE_AT[j] && layer(t) === 'x') && f(j)).sort((a, b) => dist(a, i) - dist(b, i))[0]; };
  const put = (t, i, r, f, x) => { let j = pick(t, i, r, f); if (j == null) j = pick(t, i, 14, f); return j == null ? null : add(t, n, j, x); };
  const coastC = [...home].sort((a, b) => coastDist(a.i) - coastDist(b.i) || dist(a.i, cap.i) - dist(b.i, cap.i)), bases = { port: [], airport: [] };
  function coastDist(i) { for (let r = 0; r < 8; r++) if (inside2(i, r).some(j => COASTAL[j] && own(j))) return r; return 9; }
  if (G.mode === 'berlin') {
    const reg = r => CENTRES.find(c => c.reg === r).i;
    if (n === 'GER') { put('ind', reg('Kie'), 3, j => REGION[j] === 'Kie', { hp: 1 }); put('ind', reg('Kie'), 5, j => REGION[j] === 'Kie', { hp: 1 }); bases.airport.push(put('airport', cap.i, 1)); }
    else {
      const edge = (a, b) => [...Array(N).keys()].filter(j => own(j) && REGION[j] === a && NB[j].some(k => REGION[k] === b)); for (const e of [edge('Mos', 'Bye'), edge('Mos', 'Kiv')]) add('ind', n, e[e.length >> 1]);
      bases.airport.push(put('airport', reg('Kiv'), 2), put('airport', reg('Lit'), 2, null, { hp: 1 }));
    }
  } else {
    put('ind', coastC[0].i, 3, j => COASTAL[j]); put('ind', cap.i, 2);
    bases.port.push(put('port', coastC[0].i, 3, j => COASTAL[j])); const c2 = [...coastC].filter(c => coastDist(c.i) < 5).sort((a, b) => dist(b.i, coastC[0].i) - dist(a.i, coastC[0].i))[0] || coastC[0]; bases.port.push(put('port', c2.i, 4, j => COASTAL[j]));
    bases.airport.push(put('airport', cap.i, 2)); bases.airport.push(put('airport', (front.find(c => dist(c.i, cap.i) > 5) || front[0]).i, 2));
  }
  let mines = 5, ob = 5; if (G.mode === 'berlin') { mines = n === 'GER' ? 1 : 0; ob = n === 'GER' ? 8 : 0; }
  if (!basesOnly) {
    const list = (G.mode === 'berlin' ? BERLIN : ARMIES)[n], rank = { inf: 0, tank: 1, elite: 2, art: 3, aa: 4, logi: 5, train: 6 };
    const lay = (names, spots) => { const k = {}; for (const t of unpack(names).sort((a, b) => (rank[a] ?? 9) - (rank[b] ?? 9))) {
      const d = TYPES[t].d; k[t] = (k[t] || 0) + 1;
      if (d === 'land') { const s = t === 'inf' ? spots[(k[t] - 1) % spots.length] : t === 'aa' ? { i: (bases.airport[k[t] % bases.airport.length] || {}).i ?? cap.i } : spots[(k[t] - 1) % Math.min(3, spots.length)]; put(t, s.i, 4, j => t !== 'train' || isLand(j)); }
      else { const l = d === 'air' ? bases.airport : bases.port, g = { t, n }, b = l.filter(Boolean).filter(b => cargo(b).length < capacity(b)).sort((a, b) => cargo(a).length - cargo(b).length)[0]; if (b) add(t, n, null, { in: b.id }); else if (d === 'air') put(t, bases.airport[0].i, 5); else put(t, bases.port[0].i, 6, j => isSea(j)); }
    } };
    lay(list[0], front); if (list[1]) lay(list[1], col.sort((a, b) => threat(a.i) - threat(b.i)));
  }
  if (basesOnly) mines = ob = 0;
  for (let k = 0; k < mines; k++) { const b = bases.port[k % 2]; if (b) put('mine', b.i, 4, j => isSea(j) && SEASIDE[j] && dist(j, b.i) > 1); else put('mine', front[0].i, 4, j => dist(j, front[0].i) > 2); }
  for (let k = 0; k < ob; k++) { const c = front[k % Math.min(3, front.length)]; put('obst', c.i, 5, j => dist(j, c.i) > 1 && !at(j, 's') && LANDT[j] === 'p' && threat(j) < threat(c.i)); }
}
/* set-up phase: rearranging, and buying in the "build your own" option */
function setupCells(p) { // cells and stores p may be moved to
  const n = p.n, col = p.zone || (p.i != null || p.in ? (zoneOf(p) ? 'col' : 'home') : ''), g = p, d = TYPES[p.t].d, out = { cells: {}, stores: {} };
  if (p.fixed || n !== G.turn) return out; const z = i => G.owner[i] === n && isLand(i) && (G.mode === 'berlin' || !col || (isColony(n, i) ? 'col' : 'home') === col), pol = i => p.t === 'obst' && G.mode === 'berlin' && G.owner[i] === 'POL';
  for (let i = 0; i < N; i++) {
    const ok = z(i) || pol(i) || ((d === 'sea' || p.t === 'mine') && isSea(i) && inside2(i, 2).some(z)); if (!ok || at(i, layer(p.t)) || blocked(g, i)) continue; if (d === 'air' && !raMap(n, p.t)[i]) continue;
    if (p.t === 'port' && !COASTAL[i]) continue; if (d === 'base' && !isLand(i)) continue; out.cells[i] = { cost: 0, mines: 0 };
  }
  for (const b of pieces()) if (b.id !== p.in && b.n === n && canStore(p, b)) out.stores[b.id] = { cost: 0 }; return out;
}
const zoneOf = p => NATIONS[p.n] && isColony(p.n, where(p));
function setupPlace(p, i, store) { const o = setupCells(p); if (store ? !o.stores[store.id] : !o.cells[i]) return false; p.in = store ? store.id : null; p.i = store ? null : i; touch(); touchRA(); return true; }
function setupBuy(t, i) { // custom armies: credits come from where the piece is placed
  const n = G.turn, s = G.shop[n], c = TYPES[t].c, own = pieces().filter(p => p.n === n); if (t === 'elite' && (own.filter(p => p.t === 'elite').length + 1) * 3 > own.filter(p => p.t === 'inf').length) return 'One Elite per three Infantry';
  const g = { t, n, i: null }, o = setupCells(g), b = at(i, 'x'), st = b && o.stores[b.id] ? b : null; if (!st && !o.cells[i]) return 'Not allowed there';
  const land = isLand(i) && G.owner[i] === n ? i : inside2(i, 2).find(j => G.owner[j] === n && isLand(j)), z = isColony(n, land) ? 'col' : 'home'; if (s[z] < c) return z === 'col' ? 'Not enough colony credits' : 'Not enough credits';
  s[z] -= c; add(t, n, st ? null : i, { in: st ? st.id : null, paid: z }); touchRA(); return '';
}
function setupSell(p) { if (!p.paid || p.n !== G.turn || cargo(p).length) return false; G.shop[p.n][p.paid] += TYPES[p.t].c; removePiece(p); return true; }

/* saving: the owner list is packed so that a save stays small */
const CODES = ['', ...PLAYERS, ...Object.keys(NEUTRALS)];
const pack = () => JSON.stringify({ ...G, owner: G.owner.map(o => String.fromCharCode(48 + CODES.indexOf(o))).join('') });
function unpackGame(s) { const g = JSON.parse(s); if (!g || g.v !== 1 || !g.pieces || typeof g.owner !== 'string' || g.owner.length !== N) throw Error('Not a saved game'); g.owner = [...g.owner].map(c => CODES[c.charCodeAt(0) - 48]);
  // older saves: coast cells that have since become land take the owner of the land beside them
  const o = g.owner, gap = []; for (let i = 0; i < N; i++) if (!o[i] && isLand(i) && REGION[i]) gap.push(i);
  for (let k = 0; k < 3; k++) for (const i of gap) if (!o[i]) { const j = NB[i].find(j => o[j] && REGION[j] === REGION[i]); if (j != null) o[i] = o[j]; }
  for (const i of gap) if (!o[i]) o[i] = COUNTRY[REGION[i]]; return setGame(g); }
