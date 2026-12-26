/* The page: panels, clicks, turns, saving. */
{
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const KEY = 'ww2-wargame-save', DELAY = { slow: 420, normal: 110, fast: 0 };
let sel = null, tgt = null, pick = new Set(), adv = '', shop = '', payer = '', view2 = '', tapped = null, busy = false, last = null, pending = null, speed = 'normal', runId = 0;
const human = () => G && !G.over && G.players[G.turn] === 'human' && NET.mine(G.turn); // may this page act now?
const machine = () => G && !G.over && G.players[G.turn] !== 'human' && NET.keeper();        // must this page play the computer now?
const mineNow = p => human() && controls(G.turn).includes(p.n);
const PH = { setup: 'Set-up', move: 'Movement', attack: 'Attack', build: 'Construction' };

/* ---------- saving ---------- */
let saveT = 0; const save = () => { clearTimeout(saveT); if (!NET.keeper()) { $('saved').textContent = 'Online'; return; } saveT = setTimeout(() => { try { localStorage.setItem(KEY, pack()); $('saved').textContent = 'Saved'; } catch (e) { $('saved').textContent = ''; } }, 300); };
const stored = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
const toast = (t, ms = 2600) => { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), ms); };

/* ---------- marks on the map ---------- */
function mark() {
  marks.cells = {}; marks.rings = []; const p = sel && G.pieces[sel]; if (sel && !p) sel = null;
  if (human() && shop && (G.phase === 'build' || G.phase === 'setup')) { const cs = G.phase === 'build' ? buildCells(shop, payer || G.turn) : Object.keys(setupCells({ t: shop, n: G.turn, i: null }).cells); for (const i of cs) marks.cells[i] = 'put'; if (G.phase === 'setup') for (const id in setupCells({ t: shop, n: G.turn, i: null }).stores) marks.rings.push({ p: G.pieces[id], c: '#ffd84d' }); }
  if (p) {
    const box = p.in ? G.pieces[p.in] : p; marks.rings.push({ p: box, c: '#ffffff' });
    if (mineNow(p) && G.phase === 'setup') { const o = setupCells(p); for (const i in o.cells) marks.cells[i] = 'go'; for (const id in o.stores) marks.rings.push({ p: G.pieces[id], c: '#ffd84d' }); }
    if (mineNow(p) && G.phase === 'move') { const o = options(p); for (const i in o.cells) marks.cells[i] = o.cells[i].mines ? 'mine' : TYPES[p.t].d !== 'air' && !raMap(p.n, p.t)[i] ? 'far' : 'go'; for (const i in o.war) marks.cells[i] = 'war'; for (const q of o.boxes) marks.rings.push({ p: q, c: '#ffd84d' }); }
    if (mineNow(p) && G.phase === 'attack') for (const q of targetsOf(p)) marks.rings.push({ p: q, c: '#d9402c' });
    if (view2 === 'ra') { const m = raMap(p.n, p.t); for (let i = 0; i < N; i++) if (m[i] && !marks.cells[i]) marks.cells[i] = 'ra'; }
  }
  if (G.phase === 'attack' && human()) { if (tgt && G.pieces[tgt]) { marks.cells[G.pieces[tgt].i] = 'hit'; for (const id of pick) if (G.pieces[id]) marks.rings.push({ p: G.pieces[id], c: '#ffd84d' }); } else if (!p) for (const q of pieces()) if (active(q) && attackersOn(G.turn, q).length) marks.rings.push({ p: q, c: '#d9402c' }); }
  if (tapped != null && !p && !marks.cells[tapped]) marks.cells[tapped] = 'ra';
  marks.trail = G.trail.slice(-60); draw();
}
function options(p) { // cells and carriers for the selected piece in the movement phase
  const box = p.in && G.pieces[p.in], cells = {}, boxes = []; if (p.pris) return { cells, boxes, war: {} };
  if (box && active(box) && TYPES[box.t].tu && !(box.t === 'ac' && TYPES[p.t].d === 'air')) for (const i of unloadCells(p)) cells[i] = { cost: 0, mines: isMineFor(i, p) ? 1 : 0, un: 1 };
  else { const r = reach(p); Object.assign(cells, r.cells); for (const id in r.stores) boxes.push(G.pieces[id]); }
  if (active(p)) for (const t of pieces()) if (TYPES[t.t].tu && !boxes.includes(t) && canLoad(p, t)) boxes.push(t); return { cells, boxes, war: neutralCells(p) };
}

/* ---------- panels ---------- */
function counterImg(p, z = 46) { return `<canvas width="${z * 2}" height="${z * 2}" style="width:${z}px;height:${z}px" data-c='${esc(JSON.stringify({ t: p.t, n: p.n, hp: p.hp }))}'></canvas>`; }
const paintCounters = el => el.querySelectorAll('canvas[data-c]').forEach(c => { const p = JSON.parse(c.dataset.c), k = c.width; counter(c.getContext('2d'), p, k / 2 - 1, k / 2 - 1, k * .9, true); });
const facts = p => { const T = TYPES[p.t], a = []; if (HOUSE.dual[p.t]) a.push(`Strength ${HOUSE.dual[p.t][0]} against land and sea, ${HOUSE.dual[p.t][1]} against aircraft`); else if (T.s) a.push(`Strength ${T.s}`); if (T.m) a.push(`movement ${T.m}`); if (T.f) a.push(`fire range ${T.f}`); return a.join(', '); };
function status(p) {
  const a = []; if (p.pris) return 'Prisoner'; if (p.oos) a.push('Out of supply: cannot move, half strength'); else if (p.halt && G.phase === 'move') a.push('Halted by enemy fire'); if (p.hp === 1) a.push('Damaged to 50%'); if (p.idle) a.push('Not working in the next construction phase');
  if (G.phase === 'move' && mineNow(p) && TYPES[p.t].m && !p.oos) a.push(`${Math.max(0, TYPES[p.t].m - p.used)} of ${TYPES[p.t].m} movement left`); if (p.in) a.push(`Inside ${nm(G.pieces[p.in])}`); return a.join('. ');
}
const row = (p, on, end = '', cls = '') => `<button class="row ${cls}" data-do="${on}" data-id="${esc(p.id)}">${counterImg(p, 36)}<span><b>${nm(p)}</b><small>${esc(natName(p.n))}${end ? '. ' + end : ''}</small></span></button>`;
const near = i => [...'sax'].map(l => at(i, l)).filter(Boolean);
function cellInfo(i) {
  if (i == null) return ''; const o = G.owner[i], c = CENTRE_AT[i], land = isLand(i), t = { p: 'Open ground', s: 'Snow', m: 'Mountain', '-': '' }[LANDT[i]], w = { d: 'Deep water', h: 'Shallow water', i: 'Ice', '-': '' }[SEAT[i]], b = [land ? t : '', isSea(i) ? w : ''].filter(Boolean).join(' and ').toLowerCase();
  let h = `<div><h2>${esc(REGION[i] ? REGION[i] + (o ? ', ' + natName(o) : '') : 'Open sea')}</h2><p class="dim">${b[0].toUpperCase() + b.slice(1)}${RAIL[i] ? ', on a train line' : ''}${c ? `. Centre worth ${c.rm} raw materials` : ''}</p></div>`;
  if (NEUTRALS[o] && G.war[o]) h += `<p>${G.war[o].regent ? natName(G.war[o].regent) + ' commands its forces.' : 'Nobody commands its forces.'}</p>`;
  if (atPeace(i) && o !== 'SWI' && human() && G.phase === 'move') { const k = CENTRES.filter(c => G.owner[c.i] === o).length; h += `<p>${natName(o)} is neutral. Land pieces cannot enter until you declare war${k ? `; it will then raise ${k * 5} land pieces` : ''}.</p><button class="go" data-do="war" data-id="${o}">Declare war on ${natName(o)}</button>`; } if (o === 'SWI') h += '<p>Switzerland cannot be crossed.</p>'; return h;
}
function waiting(n) { // another person's turn in an online game
  if (NET.role === 'lost') return '<h2>Connection lost</h2><p>Ask the host for a new invitation, or carry on with this copy of the game.</p><button class="go" data-do="room">Open the online room</button>';
  if (G.players[n] !== 'human') return `<h2>${natName(n)} is playing</h2><p class="dim">The computer plays this nation.</p>`;
  const w = NET.who(n), who = w ? esc(w.name) : 'Another player'; return `<h2>${natName(n)} is playing</h2><p class="dim">${w && !w.on ? `${who} is not connected.${NET.role === 'host' ? ' Invite them again, or give the nation to someone else.' : ' The host can invite them again.'}` : `${who} is making their moves. You can look at any piece meanwhile.`}</p>${w && !w.on && NET.role === 'host' ? '<button class="go" data-do="room">Open the online room</button>' : ''}`;
}
function body() {
  const n = G.turn, p = sel && G.pieces[sel]; let h = '';
  if (G.over) return `<h2>${natName(G.over.n)} wins</h2><p>${esc(G.over.why)}.</p>${standings()}<button class="go" data-do="new">New game</button>`;
  const wait = !human();
  if (wait && G.players[n] !== 'human' && NET.keeper()) return `<h2>${natName(n)} is playing</h2><p class="dim">The computer's moves are drawn as lines on the map.</p><div class="bar">${['slow', 'normal', 'fast'].map(s => `<button data-do="speed" data-id="${s}" class="${speed === s ? 'on' : ''}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div>${last ? combat(last) : ''}${recent()}`;
  if (wait) h += waiting(n);
  if (pending) return `<h2>${esc(pending.t)}</h2><p>${esc(pending.b)}</p><div class="bar"><button class="go" data-do="yes">${esc(pending.y)}</button><button data-do="no">Cancel</button></div>`;
  if (!wait && G.phase === 'attack' && tgt && G.pieces[tgt]) return attackPanel();
  if (!wait && G.phase === 'build' && !p) return buildPanel(); if (!wait && G.phase === 'setup' && G.shop && !p) return shopPanel();
  if (last && (wait || G.phase === 'attack')) h += combat(last);
  if (p) {
    const box = p.in ? G.pieces[p.in] : p, c = cargo(box), st = status(p);
    h += `<div class="unit">${counterImg(p, 62)}<div><h2>${nm(p)}${p.fixed ? ' of ' + p.fixed : ''}</h2><p class="dim">${esc(natName(p.n))}, ${esc(REGION[where(p)] || 'at sea')}</p></div></div>${facts(p) ? `<p>${facts(p)}.</p>` : ''}${st ? `<p class="dim">${st}.</p>` : ''}`;
    if (mineNow(p) && G.phase === 'move') { const o = options(p), k = Object.keys(o.cells).length; h += `<p>${k ? 'Click a yellow cell to move there.' : 'No cell to move to.'}${Object.keys(o.cells).some(i => marks.cells[i] === 'far') ? ' Orange cells are out of supply.' : ''}${Object.values(o.cells).some(x => x.mines) ? ' Red cells lie behind a mine.' : ''}${o.boxes.length ? ' Click a piece framed in yellow to go aboard.' : ''}</p>`; const w = [...new Set(Object.values(o.war))]; if (w.length) h += `<p>Cells with a dashed red edge are in neutral ${w.map(natName).join(' and ')}. Click one to declare war and move in.</p>`; }
    if (mineNow(p) && G.phase === 'setup') { h += '<p>Click a yellow cell to place it there.</p>'; if (p.paid && !c.length) h += `<button data-do="sell" data-id="${p.id}">Return it for ${TYPES[p.t].c} credits</button>`; }
    if (mineNow(p) && G.phase === 'attack') { const t = targetsOf(p); h += t.length ? `<h3>Can attack</h3><div class="list">${t.map(q => row(q, 'target')).join('')}</div>` : '<p>No target in range.</p>'; }
    if (mineNow(p) && G.phase === 'build' && canRepair(p)) h += `<button class="go" data-do="repair" data-id="${p.id}">Rebuild to full strength</button>`;
    if (c.length || p.in) h += `<h3>Inside ${nm(box)}</h3><div class="list">${c.filter(q => canSee(q) && (mineNow(q) || TYPES[box.t].d === 'base')).map(q => row(q, 'pick', TYPES[q.t].m && G.phase === 'move' && mineNow(q) ? `${Math.max(0, TYPES[q.t].m - q.used)} movement left` : '', q === p ? 'sel' : '')).join('') || '<p class="dim">Hidden cargo.</p>'}</div>`;
    const others = near(where(p)).filter(q => q !== p && q !== box); if (others.length) h += `<h3>Same cell</h3><div class="list">${others.map(q => row(q, 'pick')).join('')}</div>`;
    if (TYPES[p.t].d !== 'base' && TYPES[p.t].d !== 'fort' && !p.pris) h += `<button data-do="ra" class="${view2 === 'ra' ? 'on' : ''}">Show where it is in supply</button>`; return h + cellInfo(where(p));
  }
  if (tapped != null) return h + cellInfo(tapped) + (near(tapped).length ? `<div class="list">${near(tapped).map(q => row(q, 'pick')).join('')}</div>` : '') + standings();
  if (wait) return h + standings() + recent();
  if (G.phase === 'setup') h += `<h2>Place your forces</h2><p>Your pieces are already deployed. Click one, then a yellow cell, to move it. Colonial forces stay in the colonies.</p>`;
  if (G.phase === 'move') h += `<h2>Move your pieces</h2><p>Click one of your pieces to see where it can go, or use Next piece.</p>`;
  if (G.phase === 'attack') { const t = pieces().filter(q => active(q) && attackersOn(n, q).length); h += t.length ? `<h2>Choose a target</h2><div class="list">${t.map(q => row(q, 'target', REGION[q.i] || 'at sea')).join('')}</div>` : '<h2>Nothing in range</h2><p>None of your pieces can attack. End the phase to continue.</p>'; }
  return h + standings() + recent();
}
const standings = () => G.mode === 'berlin' ? `<p>Turn ${Math.min(15, G.round)} of 15. The Soviet Union must enter Berlin.</p>` : `<div class="list"><h3>Raw materials</h3>${PLAYERS.filter(alive).sort((a, b) => income(b) - income(a)).map(n => `<div style="display:grid;grid-template-columns:104px 1fr 44px;gap:8px;align-items:center"><span>${natName(n)}</span><span style="background:var(--p2);height:14px;border-radius:2px;position:relative"><span style="position:absolute;inset:0;width:${Math.min(100, income(n) / TOTAL_RM * 200)}%;background:${COLOR[n]};box-shadow:inset 0 0 0 1px #fff6"></span></span><b style="text-align:right">${income(n)}</b></div>`).join('')}<p class="sm">A full bar, ${Math.floor(TOTAL_RM / 2) + 1}, is more than half of the map and wins.</p></div>`;
const recent = () => { const l = G.log.slice(-5).reverse(); return l.length ? `<div id="log"><h3>Latest</h3>${l.map(line).join('')}</div>` : ''; };
const line = l => `<p><b>${esc(natName(l.n))}:</b> ${esc(l.t)}</p>`;
const WORD = { e: 'lost', p: 'captured', r: 'retreats' };
function diceRow(col, hit, base) { return `<div class="dice">${CRT.map((r, k) => { const x = r[col], a = x[0] === 'A', d = x[0] === 'D' && !(base && x !== 'De'); return `<div class="${a ? 'bad' : d ? 'good' : ''} ${hit === k + 1 ? 'hit' : ''}"><b>${k + 1}</b>${a ? 'You: ' + WORD[x[1]] : d ? (base ? 'Hit' : 'Enemy ' + WORD[x[1]]) : 'No effect'}</div>`; }).join('')}</div>`; }
const combat = o => `<div class="list"><h3>${esc(natName(o.n))} rolled ${o.roll} at ${COLS[o.col]}</h3><p>${o.notes.map(esc).join('. ')}.</p></div>`;
function attackPanel() {
  const q = G.pieces[tgt], all = attackersOn(G.turn, q), on = all.filter(p => pick.has(p.id)); let h = `<div class="unit">${counterImg(q, 62)}<div><h2>Attack ${nm(q)}</h2><p class="dim">${esc(natName(q.n))}, ${esc(REGION[q.i] || 'at sea')}</p></div></div>`;
  if (on.length) { const o = odds(on, q); h += `<div class="unit"><span class="odds">${COLS[o.col]}</span><p class="dim">Your strength ${o.A} against ${o.D}</p></div>${diceRow(o.col, 0, TYPES[q.t].d === 'base')}`; }
  h += `<div class="bar"><button class="go" data-do="fire" ${on.length ? '' : 'disabled'}>Roll the die</button><button data-do="clear">Back</button></div>`;
  const ad = TYPES[q.t].d === 'land' ? on.filter(p => TYPES[p.t].d === 'land' && NB[p.i].includes(q.i) && !p.oos && stands(p.t, q.i) && passes(p.t, p.i, NB[p.i].indexOf(q.i))) : [];
  if (ad.length > 1) h += `<label>Moves in if the cell is won<select id="adv">${ad.map(p => `<option value="${p.id}" ${adv === p.id ? 'selected' : ''}>${nm(p)} from ${REGION[p.i]}</option>`).join('')}</select></label>`;
  return h + `<h3>Your attackers</h3><p class="sm">Click to add or leave out.</p><div class="list">${all.map(p => row(p, 'toggle', `Strength ${strength(p, TYPES[q.t].d)}${pick.has(p.id) ? ', attacking' : ''}`, pick.has(p.id) ? 'sel' : '')).join('')}</div>`;
}
function shopList(price, why) { return `<div class="two">${Object.keys(TYPES).map(t => { const w = why(t); return `<button class="row ${shop === t ? 'sel' : ''}" data-do="shop" data-id="${t}" ${w ? 'disabled title="' + esc(w) + '"' : ''}>${counterImg({ t, n: payer || G.turn }, 34)}<span><b>${TYPES[t].name}</b><small>${price(t)}</small></span></button>`; }).join('')}</div>`; }
function buildPanel() {
  const n = payer || G.turn, B = G.build, nk = controls(G.turn).filter(k => k !== G.turn && B.rm[k]), pr = pieces().filter(p => p.pris && p.pris.by === G.turn), fix = pieces().filter(p => p.n === G.turn && canRepair(p));
  let h = `<div class="stats"><span><b>${B.rm[n]}</b>raw materials</span><span><b>${capLeft()}</b>industry capacity</span><span><b>${credits(n)}</b>to spend</span></div>`;
  if (nk.length) h += `<label>Build for<select id="payer">${[G.turn, ...nk].map(k => `<option value="${k}" ${k === n ? 'selected' : ''}>${natName(k)}</option>`).join('')}</select></label>`;
  h += shop ? `<p>${Object.keys(marks.cells).length ? `Click a yellow cell to place the ${TYPES[shop].name}.` : `No place for a ${TYPES[shop].name} now.`}</p>` : '<p>Choose a piece, then a cell. Unspent credits are lost.</p>'; h += shopList(priceOf, t => mayBuild(t, n));
  if (fix.length) h += `<h3>Bases to rebuild</h3><div class="list">${fix.map(p => row(p, 'repair')).join('')}</div>`; if (pr.length) h += `<h3>Prisoners you hold</h3><div class="list">${pr.map(p => row(p, 'free', 'Click to release')).join('')}</div>`; return h;
}
function shopPanel() { const s = G.shop[G.turn]; return `<div class="stats"><span><b>${s.home}</b>home credits</span>${NATIONS[G.turn].col ? `<span><b>${s.col}</b>colony credits</span>` : ''}</div><p>Choose a piece, then a yellow cell. Your bases are already placed; click a piece on the map to move or return it.</p>` + shopList(t => TYPES[t].c, t => Math.max(s.home, s.col) < TYPES[t].c ? 'Not enough credits' : ''); }
function render() {
  if (!G) return; if (tgt && !G.pieces[tgt]) tgt = null; mark(); const n = G.turn, t = $('turn'); t.style.background = colorOf(n);
  t.innerHTML = `<div class="r"><h2>${natName(n)}</h2><span>Round ${G.round}</span></div><div class="r"><span>${PH[G.phase]} phase</span><span>${G.mode === 'berlin' || G.phase === 'build' ? '' : 'Construction after round ' + Math.ceil(G.round / HOUSE.roundsPerBuild) * HOUSE.roundsPerBuild}</span></div><div id="order">${(G.phase === 'setup' ? G.setup : G.order).map(k => `<span class="${k === n ? 'now' : ''} ${alive(k) ? '' : 'out'}" style="background:${COLOR[k]}" title="${esc(natName(k) + (NET.who(k) && G.players[k] === 'human' ? ', ' + NET.who(k).name : ''))}">${k}</span>`).join('')}</div>`;
  const b = $('body'), top = b.scrollTop; b.innerHTML = body(); paintCounters(b); b.scrollTop = keep ? top : 0; keep = false;
  const h = human() && !pending; $('end').disabled = !h; $('end').textContent = { setup: 'Finish set-up', move: 'End movement', attack: 'End attacks', build: 'End construction' }[G.phase]; $('next').disabled = !h || G.phase === 'build' || G.phase === 'setup'; $('undo').disabled = !h || !past.length;
  const m = $('mNet'), nOn = NET.role && NET.role !== 'lost' ? Object.values(NET.people).filter(p => p.on).length : 0; m.textContent = nOn ? `Online ${nOn}` : 'Online'; m.classList.toggle('live', !!nOn);
}
let keep = false;

/* ---------- actions ---------- */
const settle = o => { if (o !== G.owner.join()) mapChanged(); save(); render(); };
const news = l => { if (l.length) toast(l.map(x => natName(x.n) + ': ' + x.t).join('. ')); };
/* plays one order (see orders.js), here and on the other players' pages */
function act(k, ...a) { if (!human()) return false; const o = G.owner.join(), g = G, c = G.log.length, r = perform(k, a); if (!failed(r)) NET.sent(k, a); const l = g === G ? G.log.slice(c) : []; settle(o); if (k !== 'end' && k !== 'fire') news(l); return r; }
function ask(t, b, y, f) { pending = { t, b, y, f }; render(); }
function choose(p) { shop = ''; if (G.phase === 'attack' && human() && !mineNow(p) && attackersOn(G.turn, p).length) return target(p); sel = p.id; tgt = null; tapped = where(p); render(); }
function target(q) { tgt = q.id; sel = null; const all = attackersOn(G.turn, q); let best = -1e9; const s = []; pick = new Set(all.map(p => p.id)); for (const p of [...all].sort((a, b) => strength(b, TYPES[q.t].d) - strength(a, TYPES[q.t].d))) { s.push(p); const e = expected(s, q); if (e > best) { best = e; pick = new Set(s.map(x => x.id)); } } adv = ''; last = null; showCell(q.i); render(); }
onTap = i => {
  if (!G || pending) return; if (i == null) { sel = tgt = null; tapped = null; return render(); } const here = near(i), p = sel && G.pieces[sel];
  if (human() && shop) {
    if (G.phase === 'build' && marks.cells[i] === 'put') { const s = shop, n = payer || G.turn; act('build', s, n, i); if (mayBuild(shop, n)) shop = ''; return render(); }
    if (G.phase === 'setup') { const r = act('buy', shop, i), why = failed(r) && (r.no || 'Not possible'); if (why) { toast(why); shop = here.length ? '' : shop; if (here.length) return choose(here[0]); } return; }
    shop = '';
  }
  if (human() && p && mineNow(p)) {
    if (G.phase === 'setup') { const o = setupCells(p), st = here.find(q => o.stores[q.id]); if (st || o.cells[i]) { act('place', p.id, i, st ? st.id : null); return; } }
    if (G.phase === 'move') {
      const o = options(p), box = o.boxes.find(q => q.i === i && q !== p);
      if (box && !(o.cells[i] && TYPES[p.t].d === 'land')) { act(TYPES[box.t].tu && active(p) && canLoad(p, box) ? 'load' : 'store', p.id, box.id); return after(p); }
      if (o.war[i]) return offerWar(o.war[i], p, i);
      if (o.cells[i]) { const go = () => { act(o.cells[i].un ? 'unload' : 'move', p.id, i); after(p); }; return o.cells[i].mines && p.t !== 'elite' ? ask('Cross a mine?', `Each mine has a 1 in 2 chance of destroying your ${nm(p)}.`, 'Go on', go) : go(); }
    }
  }
  if (!here.length) { sel = tgt = null; tapped = i; return render(); }
  const k = here.findIndex(q => q.id === sel || q.id === (p && p.in)); choose(tapped === i && k >= 0 ? here[(k + 1) % here.length] : here.find(q => mineNow(q)) || here[0]);
};
/* declare war on k; with a piece and a cell, that piece then moves in if the way is still open */
function offerWar(k, p, i) {
  const c = CENTRES.filter(c => G.owner[c.i] === k).length;
  ask(`Declare war on ${natName(k)}?`, `${natName(k)} is neutral, so land pieces can only enter after a declaration of war. ${c ? `It will raise ${c * 5} land pieces, commanded by a nation drawn by lot.` : 'It has no forces of its own.'} This cannot be undone.`, p ? 'Declare war and move in' : 'Declare war', () => {
    act('war', k); p = p && G.pieces[p.id]; if (!p) return; const o = options(p), way = o.cells[i]; sel = p.id;
    if (!way) toast(`War declared. ${natName(k)}'s forces now bar the way to that cell, so choose another.`, 4500);
    else if (way.mines && p.t !== 'elite') toast('War declared. A mine lies on the way to that cell, so choose again.', 4500);
    else { act(way.un ? 'unload' : 'move', p.id, i); after(p); toast(`War declared on ${natName(k)}. ${nm(p)} moved in.`, 3500); }
  });
}
function after(p) { if (!G.pieces[p.id]) sel = null; render(); }
const ACT = {
  pick: id => choose(G.pieces[id]), target: id => target(G.pieces[id]), ra: () => { view2 = view2 ? '' : 'ra'; keep = true; render(); }, speed: s => { speed = s; render(); },
  toggle: id => { pick.has(id) ? pick.delete(id) : pick.add(id); keep = true; render(); }, clear: () => { tgt = null; render(); },
  fire: () => { const ids = [...pick], a = $('adv') ? $('adv').value : ids[0], q = tgt; tgt = sel = tapped = null; last = act('fire', ids, q, a) || null; render(); if (last) toast(`Rolled ${last.roll}. ${last.notes.join('. ')}`, 4200); check(); },
  war: k => offerWar(k),
  yes: () => { const f = pending.f; pending = null; f(); render(); }, no: () => { pending = null; render(); },
  shop: t => { shop = shop === t ? '' : t; sel = null; tapped = null; keep = true; mark(); render(); }, repair: id => act('repair', id), free: id => act('free', id), sell: id => { act('sell', id); sel = null; render(); }, new: () => newDialog(), room: () => roomDialog(),
};
$('body').addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) ACT[b.dataset.do](b.dataset.id); });
$('body').addEventListener('change', e => { if (e.target.id === 'payer') { payer = e.target.value; shop = ''; render(); } if (e.target.id === 'adv') adv = e.target.value; });
$('undo').onclick = () => { act('undo'); if (sel && !G.pieces[sel]) sel = null; render(); };
$('next').onclick = () => {
  const l = pieces().filter(p => mineNow(p) && !p.pris && (G.phase === 'attack' ? targetsOf(p).length : TYPES[p.t].m && !p.moved && (() => { const o = options(p); return Object.keys(o.cells).length || o.boxes.length; })())); if (!l.length) return toast(G.phase === 'attack' ? 'No piece has a target in range' : 'Every piece has moved');
  const k = l.findIndex(p => p.id === sel), p = l[(k + 1) % l.length]; showCell(where(p)); choose(p);
};
$('end').onclick = () => { if (!human()) return; if (G.phase === 'attack' && !last && pieces().some(q => active(q) && attackersOn(G.turn, q).length) && !$('end').sure) { $('end').sure = 1; setTimeout(() => $('end').sure = 0, 4000); return toast('You still have targets in range. Press again to end your attacks.'); } $('end').sure = 0; clearSel(); last = null; act('end'); check(); announce(); run(); };
const clearSel = () => { sel = tgt = tapped = pending = null; shop = payer = view2 = ''; };
function check() { if (G.over) { clearSel(); save(); render(); } }
let told = ''; function announce() { const k = G.turn + G.phase + G.round; if (human() && k !== told) { const nu = told.slice(0, 3) !== G.turn; told = k; if (nu) { const f = pieces().find(p => p.n === G.turn && p.i != null); toast(`${natName(G.turn)}: ${PH[G.phase].toLowerCase()} phase`); const c = CENTRES.find(c => c.reg === NATIONS[G.turn].cap); if (c && G.phase !== 'attack') centreOn(G.owner[c.i] === G.turn || !f ? c.i : f.i, Math.max(view.s, .9)); } } }
async function run() { // lets the computer players act until a person is next
  const id = ++runId; if (busy) return; busy = true; let t0 = performance.now();
  while (machine()) {
    const g = G; for (const x of aiTurn()) { if (g !== G) break; if (x && x.res) last = x; const now = performance.now(); if (DELAY[speed] || now - t0 > 60) { mark(); if (x && x.res) { render(); if (speed === 'slow') showCell(x.cell); } await new Promise(r => setTimeout(r, x === 'move' && DELAY[speed] ? DELAY[speed] : x && x.res ? DELAY[speed] * 5 : 0)); t0 = performance.now(); if (g !== G) break; } }
    if (g !== G) continue; touch(); touchRA(); forget(); mapChanged(); save(); NET.push(); render(); await new Promise(r => setTimeout(r, DELAY[speed] ? 60 : 0)); t0 = performance.now();
  }
  busy = false; last = null; render(); announce();
}

/* ---------- dialogs ---------- */
const dlg = $('dlg'), show = h => { $('dlgIn').innerHTML = h; paintCounters($('dlgIn')); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
const cfg = { mode: 'express', sides: 'historical', players: { GER: 'human', ITA: 'ai', ENG: 'ai', RUS: 'ai', TUR: 'ai', FRA: 'ai' } };
const MODES = { express: ['Express armies', 'The printed starting armies, already placed. You can rearrange yours.'], custom: ['Build your own', 'Spend double your raw materials on the army you want.'], berlin: ['Attack on Berlin', 'Germany against the Soviet Union on two map sheets, 15 turns.'] }, SIDES = { historical: ['Historical sides', 'Germany and Italy against England, France and the Soviet Union. Turkey alone.'], none: ['Every nation alone', 'No one may pass until a player gives permission.'] };
function startDialog() {
  const s = G ? null : stored(), opt = (o, k) => Object.keys(o).map(m => `<button data-k="${k}" data-v="${m}" class="${cfg[k] === m ? 'on' : ''}"><b>${o[m][0]}</b><small>${o[m][1]}</small></button>`).join(''), who = cfg.mode === 'berlin' ? ['GER', 'RUS'] : FIRST_ORDER;
  show(`<h1>World Wargame II</h1>${s ? '<button class="go" data-k="cont">Continue your saved game</button>' : ''}<div class="opts">${opt(MODES, 'mode')}</div>${cfg.mode === 'berlin' ? '' : `<div class="opts">${opt(SIDES, 'sides')}</div>`}<div class="nat">${who.map(n => `<label style="background:${COLOR[n]}">${natName(n)}<select id="who${n}" data-n="${n}"><option value="human" ${cfg.players[n] === 'human' ? 'selected' : ''}>Person</option><option value="ai" ${cfg.players[n] === 'ai' ? 'selected' : ''}>Computer</option></select></label>`).join('')}</div><p class="dim">People can share this screen and take turns, or play from their own computers.</p><div class="bar"><button class="${s ? '' : 'go'}" data-k="start">Start a new game</button>${NET.role === 'host' ? '' : '<button data-k="online">Start and invite friends online</button><button data-k="netOpen">Join a friend\'s game</button>'}${G ? '<button data-k="close">Back to the game</button><button data-k="save">Save or load as text</button>' : '<button data-k="save">Load from text</button>'}</div>`);
}
function saveDialog() { show(`<h2>Save or load as text</h2><p>The game saves itself in this browser. To move it to another device, copy this text and load it there.</p><textarea id="saveText" rows="6" aria-label="Saved game">${G ? esc(pack()) : ''}</textarea><div class="bar">${G ? '<button data-k="copy">Copy</button>' : ''}<button class="go" data-k="load">Load this text</button><button data-k="close">Close</button></div>`); }
function dipDialog() {
  const n = G.turn, h = human(), l = G.order.filter(m => m !== n && alive(m)); show(`<h2>Permissions of ${natName(n)}</h2><p>A nation with your permission can pass your pieces and your fire, and its forces draw supply from your bases. You cannot attack it until you withdraw the permission. It works in one direction only.</p><div class="list">${l.map(m => `<label class="ck"><input type="checkbox" id="g${m}" data-g="${m}" ${allows(n, m) ? 'checked' : ''} ${h ? '' : 'disabled'}><span><b>${natName(m)}</b> <span class="dim">${allows(m, n) ? 'gives you permission' : 'does not give you permission'}</span></span></label>`).join('')}</div>${h ? '' : '<p class="dim">You can change these during your own turn.</p>'}<div class="bar"><button data-k="close">Close</button></div>`);
}
const rulesDialog = () => show(`<h2>How this version plays the rules</h2><p>The game follows rules v5.1: one nation moves and then attacks, then the next. Construction comes after every fifth round.</p><h3>Reading the board</h3><ul><li>Yellow cells are open to the selected piece. Orange cells are out of supply, and red cells lie behind a mine. Cells with a dashed red edge are in a neutral country: click one to declare war and move in.</li><li>Yellow squares in a counter's corner show pieces carried or stored. Click the counter to unload them.</li><li>Trains run on every cell crossed by a black line.</li><li>Where the water in a coast cell is pale, land pieces can stand there. Ships can use it too, unless almost all of the cell is land.</li></ul><h3>Choices made where the rules are open</h3><ul>
<li>Cruisers (4/3) and Carriers (2/3) use the first number against land and sea and the second against aircraft. Bombers (1/4) are the other way round.</li><li>These pieces defend with the number they would use against that attacker.</li>
<li>An attacker beside the cell moves in after a retreat, a capture or an elimination. You choose which one.</li><li>The computer chooses the cell a piece retreats to, keeping it in supply if it can.</li><li>A piece that starts its move inside enemy fire can move one cell only.</li><li>Going aboard or ashore costs no movement.</li>
<li>Bases are captured by a land piece or ship that stays beside them for two of its own movement phases, unless an enemy piece stands on the base. Pieces stored there are lost.</li><li>A region counts as behind your lines once you hold all its centres and no enemy land piece is left in it.</li>
<li>Pieces draw supply from their own bases and from bases of nations that gave them permission. An enemy piece that can attack counts as two cells.</li><li>A Carrier supplies eight aircraft.</li><li>Ships cannot enter grey ice cells. Aircraft may fly over neutral countries, but not over Switzerland.</li><li>Elites are limited to one for every three Infantry you have built during the game.</li><li>A first Industry costs 100 when you have none.</li>
<li>Prisoners can be released in the construction phase. Exchanges are made by both sides releasing.</li><li>Victory is checked at the end of each round, over the whole map including neutral countries.</li><li>Mines are visible to everyone and only disappear when crossed. Obstacles stay.</li></ul><h3>Playing online</h3><p>One person hosts and up to five friends join, each playing one nation or more. The computer plays any nation set to Computer. Press Online to start. The host's page must stay open, because it holds the game.</p><h3>Not in this version</h3><p>Simultaneous moves, Fog of War, and the variants in section IX: half-strength pieces, Generals, flanks and submarines.</p><div class="bar"><button data-k="close">Close</button></div>`);
$('dlgIn').addEventListener('change', e => { const t = e.target; if (t.dataset.n) cfg.players[t.dataset.n] = t.value; if (t.dataset.g) { if (act('grant', t.dataset.g, t.checked) === false) t.checked = !t.checked; } if (t.dataset.seat) seatChange(t.dataset.seat, t.value); });
$('dlgIn').addEventListener('click', e => {
  const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k; if (own(ROOM, k)) return ROOM[k](b);
  if (k === 'mode' || k === 'sides') { cfg[k] = b.dataset.v; return startDialog(); } if (k === 'save') return saveDialog(); if (k === 'copy') { const t = $('saveText'); t.select(); navigator.clipboard.writeText(t.value).then(() => toast('Copied')).catch(() => toast('Select the text and copy it')); return; }
  if (NET.role === 'lost' && ['start', 'online', 'cont', 'load'].includes(k)) NET.stop(false, true);
  if (k === 'start' || k === 'online') { clearSel(); const pl = { ...cfg.players }; if (NET.role === 'host') for (const n in NET.seats) if (NET.seats[n]) pl[n] = 'human'; newGame({ mode: cfg.mode, sides: cfg.sides, players: pl }); begin(); if (k === 'online') return roomDialog(); } if (k === 'cont' || k === 'load') { try { unpackGame(k === 'cont' ? stored() : $('saveText').value.trim()); clearSel(); begin(); } catch (x) { return toast('That is not a saved game'); } } dlg.close();
});
dlg.addEventListener('cancel', e => { if (!G || demo) e.preventDefault(); });
/* ---------- the online room ---------- */
const NAME = 'ww2-wargame-name', myName = () => { try { return localStorage.getItem(NAME) || ''; } catch (e) { return ''; } }, keepName = s => { try { localStorage.setItem(NAME, s.trim()); } catch (e) { /* private window */ } };
let invitation = '', myReply = '', shownInvite = '', roomErr = '', roomOpen = false;
const pageLink = () => location.href.replace(/#.*$/, '');
const field = id => { const e = $(id); return e ? e.value : ''; };
const nameField = () => `<label>Your name<input type="text" id="netName" maxlength="24" autocomplete="nickname" value="${esc(field('netName') || myName())}"></label>`;
const chatBox = () => `<h3>Messages</h3>${NET.chat.length ? `<div id="chat">${NET.chat.map(m => `<p><b>${esc(m.name)}:</b> ${esc(m.s)}</p>`).join('')}</div>` : ''}<div class="bar" style="flex-wrap:nowrap"><input type="text" id="netSay" maxlength="400" aria-label="Message to everyone" placeholder="Write to everyone"><button data-k="netSend">Send</button></div>`;
const peopleList = () => `<ul>${Object.entries(NET.people).map(([id, p]) => `<li><b>${esc(p.name)}</b>${+id === NET.me ? ' (you)' : ''}: ${G.order.filter(n => G.players[n] === 'human' && NET.seats[n] === +id).map(natName).join(', ') || 'no nation'}${p.on ? '' : ', <b>not connected</b>'}${NET.role === 'host' && +id && !p.on ? ` <button data-k="netBack" data-id="${id}">Invite again</button>` : ''}</li>`).join('')}</ul>`;
const copyBox = (id, v, label, b) => `<label>${label}<textarea id="${id}" class="code" rows="3" readonly>${esc(v)}</textarea></label><div class="bar"><button class="go" data-k="netCopy" data-id="${id}">${b}</button>`;
function roomDialog() {
  const keepIds = ['netReply', 'netSay', 'netCode'], old = roomOpen && dlg.open ? Object.fromEntries(keepIds.map(k => [k, field(k)])) : {}, at0 = roomOpen && document.activeElement && document.activeElement.id, top = dlg.scrollTop, game = G && !demo; let h = '<h1>Play online</h1>';
  if (NET.role === 'host') {
    const inv = NET.invites, cur = inv.find(x => x.key === shownInvite) || inv[inv.length - 1];
    h += `<p>Press Invite beside a nation and send the invitation to a friend. They send a reply back, and you paste it below. Keep this page open: it holds the game.</p><div class="list">${G.order.map(n => `<div class="seat" style="background:${COLOR[n]}"><span>${natName(n)}</span><select data-seat="${n}" aria-label="Who plays ${natName(n)}"><option value="ai" ${G.players[n] !== 'human' ? 'selected' : ''}>Computer</option>${Object.entries(NET.people).map(([id, p]) => `<option value="${id}" ${G.players[n] === 'human' && NET.seats[n] === +id ? 'selected' : ''}>${esc(p.name)}${+id ? '' : ' (you)'}</option>`).join('')}</select><button data-k="netInvite" data-id="${n}">Invite</button></div>`).join('')}</div>`;
    if (cur) h += `<div class="card">${copyBox('netOut', (/^https?:/.test(location.href) ? pageLink() + '#join=' : '') + cur.code, `1. Send this invitation${cur.n ? ` for ${natName(cur.n)}` : ''} to one friend, by any chat or e-mail. Each friend needs their own.`, 'Copy the invitation')}<button data-k="netCancel" data-id="${cur.key}">Cancel it</button></div><label>2. Paste the reply they send back<textarea id="netReply" class="code" rows="2"></textarea></label><div class="bar"><button class="go" data-k="netConnect">Connect</button></div></div>`;
    h += `<p class="err" id="netErr">${esc(roomErr)}</p><h3>People</h3>${peopleList()}${chatBox()}<div class="bar"><button data-k="close">Back to the game</button><button data-k="netLeave">Close the room</button></div>`;
  } else if (NET.role === 'guest') h += `<p>You are connected to ${esc((NET.people[0] || {}).name || 'the host')}, whose page holds the game.</p><h3>People</h3>${peopleList()}${chatBox()}<div class="bar"><button data-k="close">Back to the game</button><button data-k="netLeave">Leave</button></div>`;
  else if (myReply) h += `<div class="card">${copyBox('netOut', myReply, 'Send this reply to the friend who invited you. The game opens here as soon as they have pasted it. Keep this page open.', 'Copy the reply')}<button data-k="netAgain">Start over</button></div></div>`;
  else {
    if (NET.role === 'lost') h += '<div class="card"><p>The connection to the host has ended. Paste a new invitation below, or carry on alone with this copy of the game: you then play for every person.</p><div class="bar"><button data-k="netTake">Carry on with this copy</button></div></div>';
    h += `${nameField()}<div class="card"><h3>${invitation ? 'You are invited' : 'Join a friend'}</h3><label>${invitation ? 'Your invitation' : 'Paste the invitation you received'}<textarea id="netCode" class="code" rows="3">${esc(invitation)}</textarea></label><div class="bar"><button class="go" data-k="netJoin">Make my reply</button></div></div><p class="err" id="netErr">${esc(roomErr)}</p>`;
    if (!invitation && NET.role !== 'lost') h += `<div class="card"><h3>Host a game</h3><p>${game ? 'Your friends join the game on this screen.' : 'Choose a game first, then invite your friends to it.'} Up to six people can play. The computer plays the other nations.</p><div class="bar">${game ? '<button class="go" data-k="netHost">Open this game to friends</button>' : ''}<button data-k="netNew">Choose a new game</button></div></div>`;
    h += game ? '<div class="bar"><button data-k="close">Back to the game</button></div>' : '';
  }
  roomErr = ''; show(h); roomOpen = true; for (const k in old) if ($(k) && old[k] && !$(k).value) $(k).value = old[k];
  if (at0 && $(at0)) $(at0).focus({ preventScroll: true }); dlg.scrollTop = top; const c = $('chat'); if (c) c.scrollTop = 1e6;
}
dlg.addEventListener('close', () => { roomOpen = false; });
const roomAgain = () => { if (roomOpen && dlg.open) roomDialog(); };
const fail = e => { roomErr = e.message || String(e); if (roomOpen) roomDialog(); else toast(roomErr, 5000); };
const newDialog = () => NET.role === 'guest' ? roomDialog() : startDialog();
async function doInvite(b, n, back) { b.disabled = true; b.textContent = 'Preparing…'; try { const i = await NET.invite(n, back); shownInvite = i.key; roomDialog(); const o = $('netOut'); if (o) o.scrollIntoView({ block: 'center' }); } catch (e) { fail(e); } }
const ROOM = {
  netOpen: () => roomDialog(), netNew: () => startDialog(), netHost: () => { keepName(field('netName')); NET.host(myName()); roomDialog(); },
  netInvite: b => doInvite(b, b.dataset.id, 0), netBack: b => doInvite(b, '', +b.dataset.id), netCancel: b => { NET.cancel(b.dataset.id); roomDialog(); },
  netCopy: b => { const t = $(b.dataset.id); t.select(); navigator.clipboard ? navigator.clipboard.writeText(t.value).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Select the text and copy it'; }) : b.textContent = 'Select the text and copy it'; },
  netConnect: async b => { const t = field('netReply'); b.disabled = true; try { const w = await NET.reply(t); $('netReply').value = ''; b.textContent = `Connecting to ${w}…`; } catch (e) { fail(e); } },
  netJoin: async b => { keepName(field('netName')); const code = field('netCode'); b.disabled = true; b.textContent = 'Preparing…'; try { myReply = await NET.join(code, myName()); invitation = ''; $('netCode').value = ''; roomDialog(); } catch (e) { fail(e); } },
  netAgain: () => { myReply = ''; NET.stop(); roomDialog(); }, netSend: () => { const e = $('netSay'); NET.say(e.value); e.value = ''; e.focus(); },
  netLeave: () => { const guest = NET.role === 'guest'; NET.stop(); if (guest) NET.on.lost('you left it'); else { toast('The room is closed. You now play for every person.'); render(); roomDialog(); } },
  netTake: () => { NET.stop(false, true); dlg.close(); begin(); },
};
function seatChange(n, id) { if (busy && G.turn === n) { toast('Wait until the computer has finished this phase'); return roomDialog(); } clearSel(); NET.seat(n, id); save(); render(); announce(); run(); }
function readInvite() { const m = /^#join=(.+)/.exec(location.hash); if (!m) return; invitation = decodeURIComponent(m[1]); myReply = ''; window.history.replaceState(null, '', pageLink()); if (NET.role === 'host') { invitation = ''; return toast('You are hosting a game. Close the room before you join another.', 5000); } roomDialog(); NET.decode(invitation, 'invite').then(o => { const e = $('netErr'); if (e && !myReply) e.insertAdjacentHTML('beforebegin', `<p><b>${esc(String(o.from).slice(0, 24))}</b> invites you${own(NATIONS, o.n) ? ` to play ${natName(o.n)}` : ' back to the game'}.</p>`); }, fail); }
$('dlgIn').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'netSay') { e.preventDefault(); ROOM.netSend(); } });
NET.on.busy = () => busy; NET.on.room = () => { roomAgain(); if (G && !demo) render(); }; NET.on.say = s => toast(s, 4000);
/* an order that arrived from another player's page */
NET.on.order = (k, a) => { const o = G.owner.join(), g = G, c = G.log.length, r = perform(k, a); if (failed(r)) return r; if (k === 'end') last = null; if (k === 'fire') last = r; if (o !== G.owner.join()) mapChanged(); if (g === G && k !== 'fire') news(G.log.slice(c)); if (k === 'fire') { toast(`${natName(r.n)} rolled ${r.roll}. ${r.notes.join('. ')}`, 4200); showCell(r.cell); } return r; };
NET.on.after = () => { save(); render(); check(); announce(); run(); };
let fresh = true; // the first state after joining opens the game
NET.on.state = s => { const was = G && !fresh ? G.turn + G.phase : ''; unpackGame(s); forget(); if (fresh) { fresh = false; myReply = ''; clearSel(); if (dlg.open) dlg.close(); return begin(); } if (sel && !G.pieces[sel]) sel = null; if (!human() || was !== G.turn + G.phase) { pending = tgt = null; shop = ''; } mapChanged(); render(); announce(); };
NET.on.lost = why => { fresh = true; pending = tgt = null; shop = ''; toast(`The online game stopped: ${why}.`, 6000); render(); roomDialog(); };
addEventListener('beforeunload', e => { if (NET.role === 'host' && Object.values(NET.people).some((p, i) => i && p.on) || NET.role === 'guest') e.preventDefault(); });
let demo = false;
function begin() { demo = false; forget(); last = null; told = ''; mapChanged(); if (G.box) { view.s = Math.max(MINZ(), cv.clientWidth / (G.box[2] - G.box[0])); view.x = G.box[0]; view.y = G.box[1]; clampView(); } save(); NET.push(); render(); announce(); run(); }
$('mNew').onclick = newDialog; $('mNet').onclick = roomDialog; $('mDip').onclick = () => G && dipDialog(); $('mRules').onclick = rulesDialog; $('mLog').onclick = () => G && show(`<h2>Log</h2><div id="log">${[...G.log].reverse().slice(0, 150).map(l => `<p><span class="dim">Round ${l.r}</span> <b>${esc(natName(l.n))}:</b> ${esc(l.t)}</p>`).join('') || '<p>Nothing has happened yet.</p>'}</div><div class="bar"><button data-k="close">Close</button></div>`);
$('zin').onclick = () => zoomAt(1.4); $('zout').onclick = () => zoomAt(1 / 1.4); $('zfit').onclick = () => { view.s = 0; clampView(); draw(); };
addEventListener('keydown', e => {
  if (dlg.open || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey) return; const k = e.key, d = 90 / view.s; if (k === '+' || k === '=') zoomAt(1.25); else if (k === '-') zoomAt(.8); else if (k === '0') $('zfit').click(); else if (k === 'n') $('next').click(); else if (k === 'u') $('undo').click(); else if (k === 'Escape') { clearSel(); render(); }
  else if (k.startsWith('Arrow')) { if (k === 'ArrowLeft') view.x -= d; if (k === 'ArrowRight') view.x += d; if (k === 'ArrowUp') view.y -= d; if (k === 'ArrowDown') view.y += d; clampView(); draw(); e.preventDefault(); }
});

function start(d) {
  resize(); view.s = 0; clampView(); addEventListener('hashchange', readInvite); setTimeout(readInvite); if (d && d.save) { try { unpackGame(d.save); return begin(); } catch (e) { /* fall through to the start card */ } }
  const s = stored(); newGame({ mode: 'express', players: cfg.players, seed: 7 }); G.players = {}; for (const n of FIRST_ORDER) G.players[n] = 'human'; mapChanged(); render(); demo = true; const g = G; G = null; startDialog(); G = g;
}
const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => demo ? {} : { save: pack() }); if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
if (document.fonts) document.fonts.ready.then(() => { draw(); if (G) render(); });
}
