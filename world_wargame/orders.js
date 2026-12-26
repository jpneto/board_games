/* Orders: every change a person makes to the game is one of these, named by a word and plain values.
   The page calls perform(); online, the same words travel between the players' pages, and each page plays them
   on its own copy of the game. All dice come from G.seed, so equal games stay equal.
   Orders from another page are not trusted: each one checks the phase and who owns the piece. */
const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const pieceOf = id => own(G.pieces, id) ? G.pieces[id] : null;
const yours = id => { const p = pieceOf(id); return p && controls(G.turn).includes(p.n) ? p : null; };
const cellOk = i => Number.isInteger(i) && i >= 0 && i < N;
const ORDERS = {
  move: (id, i) => { const p = yours(id); return G.phase === 'move' && !!p && cellOk(i) && moveTo(p, i); },
  load: (id, t) => { const p = yours(id), b = pieceOf(t); return G.phase === 'move' && !!p && !!b && load(p, b); },
  store: (id, t) => { const p = yours(id), b = pieceOf(t); return G.phase === 'move' && !!p && !!b && storeIn(p, b); },
  unload: (id, i) => { const p = yours(id); return G.phase === 'move' && !!p && cellOk(i) && unload(p, i); },
  war: k => G.phase === 'move' && own(NEUTRALS, k) && k !== 'SWI' && !G.war[k] && G.owner.includes(k) && declareWar(G.turn, k),
  fire: (ids, target, adv) => {
    if (G.phase !== 'attack' || !Array.isArray(ids) || !pieceOf(target)) return false;
    const r = attack([...new Set(ids)].filter(yours), target, adv); if (r) winner(); return r || false;
  },
  build: (t, n, i) => G.phase === 'build' && own(TYPES, t) && controls(G.turn).includes(n) && cellOk(i) && build(t, n, i),
  repair: id => { const p = yours(id); return G.phase === 'build' && !!p && p.n === G.turn && repair(p); },
  free: id => { const p = pieceOf(id); if (G.phase !== 'build' || !p || !p.pris || p.pris.by !== G.turn) return false; release(p); return true; },
  place: (id, i, store) => { const p = yours(id), b = store ? pieceOf(store) : null; return G.phase === 'setup' && !!p && cellOk(i) && !(store && !b) && setupPlace(p, i, b); },
  buy: (t, i) => { if (G.phase !== 'setup' || !G.shop || !own(TYPES, t) || !cellOk(i)) return false; const no = setupBuy(t, i); return no ? { no } : true; },
  sell: id => { const p = yours(id); return G.phase === 'setup' && !!p && setupSell(p); },
  grant: (b, on) => { if (!G.order.includes(b) || b === G.turn) return false; setGrant(G.turn, b, !!on); checkAircraft(); return true; },
  end: () => { endPhase(); return true; },
};
const FINAL = ['fire', 'war', 'grant', 'end']; // these cannot be undone, nor can anything that rolled a die
let past = []; // earlier states of this phase, for Undo
const forget = () => { past = []; };
const failed = r => !r || r.no;
function perform(k, args) { // plays one order; the result is false, or {no: reason}, when the rules do not allow it
  if (G.over) return false;
  if (k === 'undo') { if (!past.length) return false; unpackGame(past.pop()); return true; }
  if (!own(ORDERS, k)) return false;
  const before = pack(), seed = G.seed, r = ORDERS[k](...args); touch(); touchRA(); // no page keeps old supply maps
  if (failed(r)) return r;
  if (FINAL.includes(k) || G.seed !== seed) past = []; else { past.push(before); if (past.length > 40) past.shift(); }
  return r;
}
