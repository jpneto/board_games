/* Online play for up to six people: one browser hosts, the others join it directly (WebRTC data channels).
   No server of ours takes part. Each friend needs one exchange of codes: the host sends an invitation, the friend sends
   back a reply. A public STUN server only tells each page its own internet address.

   The host's copy of the game is the one that counts. A player's page plays its own order at once and sends it to the
   host; the host checks whose turn it is, plays it by the rules, and passes it on. A fingerprint of the whole game goes
   with every order. If two copies ever differ, the host sends its copy again. The host also plays the computer nations.

   Messages (JSON): host to player  {t:'room', me, people, seats}  {t:'state', v, s}  {t:'order', v, k, a, f}  {t:'chat', who, s}
                    player to host  {t:'order', v, k, a, f}  {t:'sync'}  {t:'chat', s}        both ways {t:'bye'}
   v counts the changes made to the game since the room opened. */
const NET = (() => {
  /* If some friends cannot connect because their network blocks direct connections, add a TURN relay here:
     { urls: 'turn:relay.example.org:3478', username: '...', credential: '...' } */
  const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const PREFIX = 'WW2.', GATHER_MS = 5000, MAX_PEOPLE = 6, PART = 15000;
  const BLOCKED = 'This page is not allowed to make direct connections here (Claude blocks them). Open the game on its own website to play online.';
  let role = null, me = 0, v = 0, people = {}, seats = {}, links = {}, invites = {}, joining = null, nextId = 1, chat = [];
  // role: null, 'host', 'guest', or 'lost' (a guest whose connection ended). people: {id: {name, on}}. seats: {nation: id}
  const on = { state() {}, order() {}, room() {}, say() {}, lost() {}, busy: () => false }; // filled in by ui.js

  /* ---------- codes ---------- */
  const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
  const print = () => fnv(pack());
  const tidy = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 24);
  const b64 = b => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  async function encode(o) {
    const s = JSON.stringify(o), raw = new TextEncoder().encode(fnv(s) + ' ' + s);
    return typeof CompressionStream === 'undefined' ? PREFIX + 'j' + b64(raw) : PREFIX + 'z' + b64(await pipe(raw, new CompressionStream('deflate-raw')));
  }
  async function decode(text, want) { // text may be the code, or a link or message that contains it
    const m = /WW2\.([zj])([\w-]+)/.exec(String(text).replace(/\s+/g, '')), what = want === 'invite' ? 'invitation' : 'reply'; let o;
    if (!m) throw Error(`That is not ${want === 'invite' ? 'an' : 'a'} ${what} code. Codes start with ${PREFIX}`);
    try { let b = unb64(m[2]); if (m[1] === 'z') b = await pipe(b, new DecompressionStream('deflate-raw')); const s = new TextDecoder().decode(b), k = s.indexOf(' '); if (fnv(s.slice(k + 1)) !== s.slice(0, k)) throw 0; o = JSON.parse(s.slice(k + 1)); }
    catch (e) { throw Error(`This ${what} is damaged. Copy the whole of it again.`); }
    if (o.t !== want) throw Error(want === 'invite' ? 'This is a reply. It goes to the host of the game.' : 'This is an invitation. Paste the reply your friend sent back.');
    return o;
  }

  /* ---------- one connection ---------- */
  function connect(patient, ev) {
    if (typeof RTCPeerConnection === 'undefined') throw Error(BLOCKED);
    const pc = new RTCPeerConnection({ iceServers: ICE }); let ch = null, opened = false, closed = false, got = '';
    const c = {
      pc,
      send(o) { if (!ch || ch.readyState !== 'open') return; const s = JSON.stringify(o); for (let i = 0; i < s.length; i += PART) ch.send((i + PART < s.length ? '+' : '.') + s.slice(i, i + PART)); },
      close(why) { if (closed) return; closed = true; try { if (ch) ch.close(); pc.close(); } catch (e) { /* already gone */ } ev.close(why || 'the connection was closed', opened); },
      use(x) {
        ch = x; ch.onopen = () => { if (opened || closed) return; opened = true; ev.open(); }; // some browsers announce it twice ch.onclose = () => c.close('the other side left');
        ch.onmessage = e => {
          if (closed || typeof e.data !== 'string' || got.length > 4e6) return; got += e.data.slice(1); if (e.data[0] === '+') return;
          let m = null; try { m = JSON.parse(got); } catch (x) { /* not ours */ } got = ''; if (m && typeof m === 'object') ev.message(m);
        };
      },
    };
    pc.addEventListener('connectionstatechange', () => {
      // the friend's page waits, perhaps for minutes, until the host has pasted the reply; a failure before that is not final
      if (pc.connectionState === 'failed' && (opened || !patient)) c.close(opened ? 'the connection was lost' : 'the two pages could not reach each other. A firewall or router may block direct connections');
      if (pc.connectionState === 'disconnected' && opened) setTimeout(() => { if (pc.connectionState === 'disconnected') c.close('the connection was lost'); }, 12000);
    });
    return c;
  }
  async function describe(c, kind) { // this page's address card, once it knows all its own addresses
    const pc = c.pc; await pc.setLocalDescription(kind === 'invite' ? await pc.createOffer() : await pc.createAnswer());
    await new Promise(ok => { const t = setTimeout(ok, GATHER_MS), look = () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }; pc.addEventListener('icegatheringstatechange', look); look(); });
    const sdp = pc.localDescription && pc.localDescription.sdp; if (!sdp || !/^a=candidate/m.test(sdp)) { c.close(); throw Error(BLOCKED); } return sdp;
  }

  /* ---------- the host ---------- */
  const others = () => Object.values(links);
  const tell = (o, not) => { for (const id in links) if (+id !== not) links[id].send(o); };
  const roomMsg = id => ({ t: 'room', me: +id, people, seats });
  const room = () => { for (const id in links) links[id].send(roomMsg(id)); on.room(); };
  const stateMsg = () => ({ t: 'state', v, s: pack() });
  function host(name) {
    stop(); role = 'host'; me = 0; v = 0; people = { 0: { name: tidy(name) || 'Host', on: true } }; seats = {}; nextId = 1; chat = [];
    for (const n of G.order) if (G.players[n] === 'human') seats[n] = 0; on.room();
  }
  function push() { if (role !== 'host') return; v++; for (const n of PLAYERS) if (G.players[n] !== 'human') delete seats[n]; else if (seats[n] == null) seats[n] = 0; room(); tell(stateMsg()); }
  function seat(n, id) { // id: a person, or 'ai'
    if (role !== 'host' || !G.order.includes(n) || (id !== 'ai' && !people[id])) return;
    setPlayer(n, id === 'ai' ? 'ai' : 'human'); if (id !== 'ai') seats[n] = +id; push();
  }
  async function invite(n, back) { // an invitation to play nation n; back: the person who should get their old seat again
    if (Object.keys(links).length + 1 >= MAX_PEOPLE) throw Error('Six people are already playing.');
    const id = back || nextId++, key = id + '-' + Math.random().toString(36).slice(2, 8);
    const c = connect(false, {
      open() { delete invites[key]; if (links[id]) links[id].close('they joined again'); links[id] = c; people[id] = { name: c.name, on: true }; if (n && G.order.includes(n) && !back && !(on.busy() && G.turn === n)) { setPlayer(n, 'human'); seats[n] = id; } push(); on.say(`${c.name} is connected.`); },
      message(m) { if (links[id] === c) fromGuest(id, c, m); },
      close(why, opened) { if (invites[key] === inv) { delete invites[key]; on.room(); } if (links[id] === c) { delete links[id]; people[id].on = false; room(); on.say(`${people[id].name} is no longer connected: ${why}.`); } else if (!opened && c.name) on.say(`${c.name} could not be connected: ${why}.`); },
    });
    const inv = invites[key] = { n, id, key, c, code: '' }; c.use(c.pc.createDataChannel('game'));
    try { const sdp = await describe(c, 'invite'); if (role !== 'host') throw Error('The room was closed.'); inv.code = await encode({ t: 'invite', key, from: people[0].name, n, sdp }); return inv; } catch (e) { delete invites[key]; c.close(); throw e; }
  }
  async function reply(text) { // the host pastes what the friend sent back
    const o = await decode(text, 'reply'), inv = invites[o.key]; if (!inv) throw Error('This reply does not belong to an open invitation. Send a new invitation.');
    if (inv.used) throw Error('This reply was already used. The connection is being made.'); inv.c.name = tidy(o.name) || 'Friend';
    try { await inv.c.pc.setRemoteDescription({ type: 'answer', sdp: String(o.sdp) }); inv.used = true; } catch (e) { throw Error('This reply could not be read. Send a new invitation.'); } on.room(); return inv.c.name;
  }
  function fromGuest(id, c, m) {
    if (m.t === 'bye') return c.close('they left the game');
    if (m.t === 'sync') return c.send(stateMsg());
    if (m.t === 'chat') return typeof m.s === 'string' && m.s.trim() ? addChat(id, m.s) : undefined;
    if (m.t !== 'order') return;
    if (m.v !== v + 1 || !mineOf(id, G.turn) || on.busy() || !Array.isArray(m.a)) return c.send(stateMsg());
    let r = false; try { r = on.order(String(m.k), m.a); } catch (e) { console.error(e); }
    if (failed(r)) return c.send(stateMsg()); v++; const f = print(); tell({ t: 'order', v, k: m.k, a: m.a, f }, id); if (f !== m.f) c.send(stateMsg()); on.after(m.k);
  }
  const mineOf = (id, n) => !!G && G.players[n] === 'human' && seats[n] === id;

  /* ---------- a guest ---------- */
  /* a game that came from another page: only plain words where the page expects words */
  function safeGame(s) {
    const g = JSON.parse(s); const word = x => /^[\w -]{0,40}$/.test(x);
    const walk = (x, k) => { if (typeof x === 'string') { if (!word(x)) throw Error('bad text'); } else if (x && typeof x === 'object') for (const j in x) { if (!word(j)) throw Error('bad name'); if (!(k === 'log' && j === 't')) walk(x[j]); } };
    for (const k in g) if (k === 'log') g.log.forEach(l => walk(l, 'log')); else if (k === 'over') { if (g.over) walk(g.over.n); } else if (k !== 'owner') walk(g[k]);
    for (const id in g.pieces) if (g.pieces[id].id !== id || !own(TYPES, g.pieces[id].t)) throw Error('bad piece');
    if (![g.round, g.seed, g.next].every(Number.isFinite) || !own(NATIONS, g.turn) || !['setup', 'move', 'attack', 'build'].includes(g.phase)) throw Error('bad game'); return s;
  }
  function fromHost(c, m) {
    if (m.t === 'bye') return c.close('the host closed the room');
    if (m.t === 'room') { me = +m.me; people = {}; for (const id in m.people) people[+id] = { name: tidy(m.people[id].name), on: !!m.people[id].on }; seats = {}; for (const n in m.seats) if (own(NATIONS, n)) seats[n] = +m.seats[n]; return on.room(); }
    if (m.t === 'chat' && typeof m.s === 'string') return addChat(+m.who, m.s);
    if (m.t === 'state') { try { on.state(safeGame(m.s)); v = m.v; } catch (e) { console.error(e); c.close('the game could not be read'); } return; }
    if (m.t !== 'order') return;
    let r = false; if (m.v === v + 1) { try { r = on.order(String(m.k), m.a); } catch (e) { console.error(e); } v = m.v; }
    if (failed(r) || print() !== m.f) c.send({ t: 'sync' }); else on.after(m.k);
  }
  async function join(text, name) { // answers an invitation; gives back the reply to send to the host
    const o = await decode(text, 'invite'); if (joining) { const j = joining; joining = null; j.close(); }
    const c = connect(true, {
      open() { stop(true); role = 'guest'; links = { 0: c }; people = {}; seats = {}; chat = []; v = -1; joining = null; on.say('Connected. Loading the game.'); },
      message(m) { if (links[0] === c && role === 'guest') fromHost(c, m); },
      close(why) { if (joining === c) { joining = null; on.room(); } if (role === 'guest' && links[0] === c) { role = 'lost'; links = {}; on.lost(why); on.room(); } },
    });
    joining = c; c.pc.ondatachannel = e => c.use(e.channel);
    try { try { await c.pc.setRemoteDescription({ type: 'offer', sdp: String(o.sdp) }); } catch (e) { throw Error('This invitation could not be read. Ask for a new one.'); } const sdp = await describe(c, 'reply'); return await encode({ t: 'reply', key: String(o.key), name: tidy(name) || 'Friend', sdp }); }
    catch (e) { if (joining === c) joining = null; c.close(); throw e; }
  }

  /* ---------- both ---------- */
  function addChat(who, s) { s = s.slice(0, 400); chat.push({ who, name: (people[who] || {}).name || 'Someone', s }); if (chat.length > 100) chat.shift(); if (role === 'host') tell({ t: 'chat', who, s }); if (who !== me) on.say(`${(people[who] || {}).name}: ${s}`); on.room(); }
  function stop(keepJoining, take) { // leaves the room; take: this page then plays on alone with its copy of the game
    const l = others(); role = (role === 'guest' || role === 'lost') && !keepJoining && !take ? 'lost' : null; links = {}; for (const c of l) { c.send({ t: 'bye' }); setTimeout(() => c.close(), 400); }
    for (const k in invites) { const c = invites[k].c; delete invites[k]; c.close(); } if (joining && !keepJoining) { const j = joining; joining = null; j.close(); } seats = {}; people = {};
  }
  return {
    on, host, invite, reply, join, seat, push, decode, stop,
    get role() { return role; }, get me() { return me; }, get people() { return people; }, get seats() { return seats; }, get chat() { return chat; },
    get invites() { return Object.values(invites).filter(x => x.code); },
    mine: n => !role || (role !== 'lost' && seats[n] === me),     // does this page play nation n (when a person plays it)?
    keeper: () => !role || role === 'host',                       // does this page run the computer nations and keep the save?
    who: n => role && people[seats[n]] || null,
    sent(k, a) { if (!role || role === 'lost') return; v++; const m = { t: 'order', v, k, a, f: print() }; role === 'host' ? tell(m) : links[0].send(m); }, // after an order played on this page
    say(s) { s = String(s).trim(); if (!s || !role || role === 'lost') return; if (role === 'host') addChat(0, s); else links[0].send({ t: 'chat', s: s.slice(0, 400) }); },
    cancel(key) { const i = invites[key]; if (i) { delete invites[key]; i.c.close(); on.room(); } },
  };
})();
