/* Computer players. aiTurn() is a generator: it plays the current phase one action at a time and
   yields after each, so the page can show the moves. It uses only the public engine functions. */
const VAL = p => TYPES[p.t].d === 'base' ? (p.fixed ? 10 : TYPES[p.t].c * .5) : TYPES[p.t].c + (p.t === 'logi' ? 15 : 0) + cargo(p).reduce((a, q) => a + TYPES[q.t].c, 0);
function expected(atts, q) { // average gain of an attack, in construction credits
  const { col } = odds(atts, q), av = atts.reduce((a, p) => a + VAL(p), 0), centre = CENTRE_AT[q.i] && TYPES[q.t].d === 'land' ? 50 : 0; let s = 0;
  for (const row of CRT) { const r = row[col]; s += r === 'De' ? VAL(q) + centre : r === 'Dp' ? (TYPES[q.t].d === 'base' ? 0 : VAL(q) + centre) : r === 'Dr' ? (TYPES[q.t].d === 'base' ? 0 : 8 + VAL(q) * .15 + centre) : r === 'Ar' ? -4 * atts.length : r[0] === 'A' ? -av : 0; } return s / 6;
}
function landField(goals, n) { // walking distance from every land cell to the nearest goal: [[cell, handicap]]
  const d = new Float32Array(N).fill(999), q = Array.from({ length: 260 }, () => []); for (const [i, h] of goals) if (h < d[i]) { d[i] = h; q[h].push(i); }
  for (let c = 0; c < 256; c++) for (const i of q[c]) { if (d[i] !== c) continue; NB[i].forEach((j, k) => { if (!PASS.land[i][k] || !isLand(j) || atPeace(j) || REGION[j] === 'Swi' || !inBox(j)) return; const e = c + (LANDT[j] === 's' || LANDT[j] === 'm' ? 2 : 1); if (e < d[j] && e < 256) { d[j] = e; q[e].push(j); } }); }
  return d;
}
function seaField(goals, t) {
  const d = new Float32Array(N).fill(999); let f = goals.filter(i => isSea(i)); for (const i of f) d[i] = 0;
  while (f.length) { const g = []; for (const i of f) NB[i].forEach((j, k) => { if (d[j] === 999 && PASS.sea[i][k] && stands(t, j)) { d[j] = d[i] + 1; g.push(j); } }); f = g; } return d;
}
const nearSum = (list, i, r) => { let s = 0; for (const p of list) if (dist(p.i, i) <= r) s += TYPES[p.t].s; return s; };
const step = (p, i) => { const r = moveTo(p, i); return r; };

function* aiTurn() {
  const n = G.turn;
  if (G.phase === 'setup') { endPhase(); yield 'phase'; return; }
  if (G.phase === 'move') { yield* aiMove(n); endPhase(); yield 'phase'; return; }
  if (G.phase === 'attack') { yield* aiAttack(n); endPhase(); yield 'phase'; return; }
  if (G.phase === 'build') { yield* aiBuild(n); endPhase(); yield 'phase'; }
}

function* aiMove(n) {
  const foes = () => pieces().filter(p => active(p) && hostile(p.n, n) && !(NEUTRALS[p.n] && !G.war[p.n])), sorted = d => mine(n).filter(p => active(p) && TYPES[p.t].d === d);
  // 1. a neutral neighbour that can be beaten is worth a declaration of war
  const wars = Object.keys(G.war).filter(k => G.war[k].by === n && CENTRES.some(c => G.owner[c.i] === k));
  if (G.mode !== 'berlin' && wars.length < (G.round < 3 ? 1 : 2)) {
    const army = sorted('land').filter(p => p.n === n), cand = [];
    for (const k in NEUTRALS) {
      if (G.war[k] || k === 'SWI') continue; const cs = CENTRES.filter(c => G.owner[c.i] === k); if (!cs.length) continue;
      const cells = []; for (let i = 0; i < N; i++) if (G.owner[i] === k && NB[i].some((j, q) => PASS.land[i][q] && G.owner[j] === n)) cells.push(i); if (!cells.length) continue;
      const pow = army.filter(p => cells.some(i => dist(i, p.i) <= 7)).reduce((a, p) => a + TYPES[p.t].s, 0), need = cs.length * 6 + 2, danger = nearSum(foes().filter(p => TYPES[p.t].d === 'land'), cells[0], 9);
      if (pow > need * 1.2 + danger * .5) cand.push([pow / need * Math.min(2, cs.length), k]);
    }
    cand.sort((a, b) => b[0] - a[0]); if (cand.length) { declareWar(n, cand[0][1]); yield 'war'; }
  }
  // 2. land pieces walk to the nearest worthwhile centre, defending their own on the way
  const goals = []; for (const c of CENTRES) if (inBox(c.i)) {
    const o = G.owner[c.i]; if (hostile(o, n) && !atPeace(c.i)) goals.push([c.i, G.mode === 'berlin' ? (n === 'RUS' && c.reg === 'Ber' ? 0 : 30) : c.first ? 0 : 3]);
    else if (o === n && nearSum(foes().filter(p => TYPES[p.t].d === 'land'), c.i, 5) > 0) goals.push([c.i, 2]);
  }
  const field = landField(goals, n), holds = {};
  for (const c of CENTRES) if (G.owner[c.i] === n) { const g = sorted('land').filter(p => ['inf', 'elite', 'aa'].includes(p.t)).sort((a, b) => dist(a.i, c.i) - dist(b.i, c.i))[0]; if (g && dist(g.i, c.i) < 5 && !holds[g.id] && nearSum(foes().filter(p => TYPES[p.t].d === 'land'), c.i, 9) > 0) holds[g.id] = c.i; }
  yield* amphibious(n, field, holds);
  const fight = sorted('land').filter(p => TYPES[p.t].s && p.t !== 'train').sort((a, b) => field[a.i] - field[b.i]);
  for (const p of fight) {
    if (!G.pieces[p.id] || !active(p) || p.loaded) continue; const r = reach(p), ra = raMap(p.n, p.t), F = foes().filter(q => ['land', 'base'].includes(TYPES[q.t].d) || p.t === 'aa'), pals = sorted('land').filter(q => q !== p), T = TYPES[p.t];
    const near = F.filter(q => dist(q.i, p.i) < 12), post = holds[p.id];
    const score = (i, o) => {
      let s = post != null ? -dist(i, post) * 2 : -Math.min(field[i], 200); if (!ra[i]) s -= 60; if (o && o.mines) s -= 25; const c = CENTRE_AT[i]; if (c && hostile(G.owner[i], n)) s += 25;
      let best = 0, risk = 0; for (const q of near) { const d = dist(q.i, i); if (d <= T.f && T.hit.has(TYPES[q.t].d)) { const e = 2 + 3 * Math.min(2, (T.s + nearSum(pals, q.i, 2) * .6) / Math.max(.5, defence(q, [p]))); if (e > best) best = e; } if (TYPES[q.t].d === 'land' && d <= 2) risk += TYPES[q.t].s; }
      const sup = nearSum(pals, i, 2); s += best - Math.max(0, risk - sup - defenceAt(p, i)) * .8; if (p.t === 'art' || p.t === 'aa') s -= near.some(q => dist(q.i, i) < 2 && TYPES[q.t].s) ? 2 : 0; if (LANDT[i] === 'm') s += .5; return s;
    };
    let bi = null, bs = score(p.i) + .01; for (const k in r.cells) { const s = score(+k, r.cells[k]); if (s > bs) { bs = s; bi = +k; } } if (bi != null) { step(p, bi); yield 'move'; }
  }
  // 3. supply follows the army
  const front = sorted('land').filter(p => TYPES[p.t].s && p.t !== 'train').sort((a, b) => field[a.i] - field[b.i]).slice(0, 6);
  for (const p of [...sorted('land').filter(p => p.t === 'train' || p.t === 'logi')]) {
    if (!front.length || !active(p)) break; const r = reach(p), ra = raMap(p.n, p.t), F = foes().filter(q => TYPES[q.t].s && TYPES[q.t].d === 'land'), lead = front[parseInt(p.id.slice(1)) % front.length];
    const score = i => -Math.abs(dist(i, lead.i) - 2) - (ra[i] ? 0 : 50) - F.reduce((a, q) => a + (dist(q.i, i) < 4 ? 3 : 0), 0) - (CENTRE_AT[i] ? 1 : 0);
    let bi = null, bs = score(p.i) + .01; for (const k in r.cells) { const s = score(+k) - (r.cells[k].mines ? 20 : 0); if (s > bs) { bs = s; bi = +k; } } if (bi != null) { step(p, bi); yield 'move'; }
  }
  // 4. ships close with weaker enemies and leave stronger ones alone
  const fleet = () => mine(n).filter(p => TYPES[p.t].d === 'sea' && p.t !== 'tship' && where(p) != null);
  const foeSea = foes().filter(q => TYPES[q.t].d === 'sea'), sf = seaField(foeSea.map(q => q.i), 'frig'), power = fleet().reduce((a, p) => a + TYPES[p.t].s, 0);
  for (const p of fleet()) {
    const F = foes(), r = reach(p), pals = fleet().filter(q => q !== p && active(q)), here = where(p); if (p.in && nearSum(F.filter(q => TYPES[q.t].d === 'sea'), here, 9) === 0 && G.round < 3) continue;
    const score = (i, o) => { let s = o && o.mines ? -30 : 0; const foeNear = nearSum(F.filter(q => TYPES[q.t].hit.has('sea')), i, 3), sup = nearSum(pals, i, 3) + TYPES[p.t].s; s += sup >= foeNear ? -Math.min(sf[i], 40) * .6 : -(foeNear - sup) * 3; if (!raMap(p.n, p.t)[i]) s -= 80;
      for (const q of F) if (dist(q.i, i) <= TYPES[p.t].f && hits(p, TYPES[q.t].d, q.i)) s += 2; return s; };
    let bi = null, bs = p.in ? -999 : score(p.i) + .01; for (const k in r.cells) { const s = score(+k, r.cells[k]); if (s > bs) { bs = s; bi = +k; } } if (bi != null) { step(p, bi); yield 'move'; }
  }
  // 5. aircraft look for one good attack within supply, otherwise go home
  for (const p of mine(n).filter(p => TYPES[p.t].d === 'air' && where(p) != null && (!p.in || G.pieces[p.in].t === 'airport' || G.pieces[p.in].t === 'ac')).sort((a, b) => (a.t === 'bom') - (b.t === 'bom'))) {
    if (!G.pieces[p.id]) continue; const r = reach(p), F = foes(), here = where(p), near = F.filter(q => dist(q.i, here) <= TYPES[p.t].m + 2 && TYPES[p.t].hit.has(TYPES[q.t].d)), aaF = F.filter(q => TYPES[q.t].hit.has('air') && active(q)); let bi = null, bs = 2;
    if (TYPES[p.t].s) for (const k in r.cells) {
      const i = +k; let g = 0; for (const q of near) if (dist(q.i, i) <= 1) { const pals = mine(n).filter(a => a !== p && active(a) && canAttack(a, q)); g = Math.max(g, expected([p, ...pals.slice(0, 3)], Object.assign(q))); } if (g <= 0) continue;
      const s = g - aaF.reduce((a, q) => a + (dist(q.i, i) <= TYPES[q.t].f ? 4 : 0), 0); if (s > bs) { bs = s; bi = i; }
    }
    if (bi != null) { step(p, bi); yield 'move'; }
    else if (!p.in) { const st = Object.keys(r.stores)[0]; if (st) { storeIn(p, G.pieces[st]); yield 'move'; } }
  }
}
const defenceAt = (p, i) => (TYPES[p.t].def || TYPES[p.t].s) + (LANDT[i] === 'm' ? 1 : 0);

/* infantry that cannot walk to a target take a transport ship to a weakly held beach */
function* amphibious(n, field, holds) {
  if (G.mode === 'berlin') return; const all = mine(n).filter(p => p.n === n), ships = all.filter(p => p.t === 'tship' && where(p) != null);
  const foesL = pieces().filter(p => active(p) && hostile(p.n, n) && TYPES[p.t].d === 'land'), ra = radius(n).sea, beaches = [];
  for (const c of CENTRES) if (hostile(G.owner[c.i], n) && !atPeace(c.i)) for (const i of inside2(c.i, 3)) if (COASTAL[i] && isLand(i) && hostile(G.owner[i] || '?', n) && !at(i, 's')) for (const j of [i, ...NB[i]]) if (isSea(j) && ra[j] && (SEAT[j] === 'h' || KIND[j] === 2) && stands('tship', j)) beaches.push([j, i, nearSum(foesL, i, 3) + dist(i, c.i)]);
  if (!beaches.length) return; const m = Math.min(...beaches.map(b => b[2])), good = beaches.filter(b => b[2] <= Math.max(3, m + 1)), to = seaField(good.map(b => b[0]), 'tship');
  for (const s of ships) {
    if (!G.pieces[s.id]) continue; let c = cargo(s);
    const idle = all.filter(p => (p.t === 'inf' || p.t === 'elite') && active(p) && !holds[p.id] && field[p.i] > 25);
    if (!c.length || (c.length < 2 && idle.some(p => dist(p.i, where(s)) < 4))) {
      if (!idle.length) continue; const q = idle.sort((a, b) => dist(a.i, where(s)) - dist(b.i, where(s)))[0];
      if (dist(q.i, where(s)) > 1 || !active(s)) { const r = reach(s); let b = null, bs = active(s) ? dist(where(s), q.i) + (SEASIDE[where(s)] ? 0 : 2) : 999; for (const k in r.cells) { const d = dist(+k, q.i) + (SEAT[+k] === 'h' || KIND[+k] === 2 ? 0 : 1); if (d < bs && !r.cells[k].mines) { bs = d; b = +k; } } if (b != null) { step(s, b); yield 'move'; } }
      for (const p of idle.sort((a, b) => dist(a.i, where(s)) - dist(b.i, where(s))).slice(0, 3)) {
        if (!active(s) || !active(p)) continue; if (!canLoad(p, s)) { const r = reach(p); let b = null, bs = dist(p.i, s.i); for (const k in r.cells) if (dist(+k, s.i) < bs || (dist(+k, s.i) === bs && COASTAL[+k])) { bs = dist(+k, s.i); b = +k; } if (b != null) { step(p, b); yield 'move'; } }
        if (G.pieces[p.id] && canLoad(p, s)) { load(p, s); yield 'move'; }
      }
      c = cargo(s);
    }
    if (!c.length || !active(s)) continue;
    const r = reach(s); let b = null, bs = to[s.i]; for (const k in r.cells) if (to[+k] < bs && !r.cells[k].mines && ra[+k]) { bs = to[+k]; b = +k; } if (b != null) { step(s, b); yield 'move'; }
    if (!G.pieces[s.id]) continue;
    for (const p of cargo(s)) { const cells = unloadCells(p).filter(i => hostile(G.owner[i] || n, n) && isLand(i)); if (!cells.length || to[s.i] > 1) continue; const f = i => field[i] + nearSum(foesL, i, 2) * 2; unload(p, cells.sort((a, b) => f(a) - f(b))[0]); yield 'move'; }
  }
}

function* aiAttack(n) {
  for (let k = 0; k < 60; k++) {
    let best = null;
    for (const q of pieces().filter(q => active(q) && hostile(q.n, n))) {
      const c = attackersOn(n, q).sort((a, b) => strength(b, TYPES[q.t].d) - strength(a, TYPES[q.t].d) || VAL(a) - VAL(b)); if (!c.length) continue;
      const set = []; for (const p of c) { set.push(p); const e = expected(set, q); if (e > 3 && (!best || e - set.length * .5 > best.e)) best = { e: e - set.length * .5, ids: set.map(p => p.id), q: q.id }; if (odds(set, q).col === 6) break; }
    }
    if (!best) return; const r = attack(best.ids, best.q); if (!r) return; yield r;
  }
}

function* aiBuild(n) {
  for (const b of pieces().filter(b => b.n === n && canRepair(b))) { repair(b); yield 'build'; }
  const F = pieces().filter(p => active(p) && hostile(p.n, n) && TYPES[p.t].d === 'land'), k = G.built[n] || { inf: 0, elite: 0 }, count = t => pieces().filter(p => p.n === n && p.t === t).length;
  const place = t => { const c = buildCells(t, n); if (!c.length) return false; const s = i => F.reduce((a, q) => Math.min(a, dist(q.i, i)), 99); let i = c.sort((a, b) => s(a) - s(b))[0]; if (TYPES[t].d === 'base') i = c.filter(i => G.owner[i] === n && s(i) > 6).sort((a, b) => dist(a, home) - dist(b, home))[0] ?? null; return i != null && !!build(t, n, i); };
  const own = CENTRES.filter(c => G.owner[c.i] === n), home = (own.find(c => c.reg === NATIONS[n].cap) || own[0] || CENTRES[0]).i;
  const island = n === 'ENG', wish = ['inf', 'tank', 'tank', 'inf', 'art', 'inf', 'elite', 'fig', 'tank', 'bom', island ? 'tship' : 'logi', island ? 'frig' : 'aa', 'tank'];
  if (G.build.first && place('ind')) yield 'build'; if (income(n) > capLeft() + 100 && place('ind')) yield 'build'; if (!count('airport') && place('airport')) yield 'build';
  for (let r = 0, miss = 0; r < 60 && miss < wish.length; r++) { const t = wish[r % wish.length]; if (place(t)) { miss = 0; yield 'build'; } else miss++; }
}
