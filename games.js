/* VA3S family games — play together from any phone or computer, live. */
'use strict';

const GAMES = {
  snakes: { name: 'game_snakes', emoji: '🐍', min: 2, max: 4 },
  connect4: { name: 'game_connect4', emoji: '🔴', min: 2, max: 2 },
  tictactoe: { name: 'game_tictactoe', emoji: '❌', min: 2, max: 2 },
};
const SNAKES = { 16: 6, 47: 26, 49: 11, 56: 53, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 78 };
const LADDERS = { 1: 38, 4: 14, 9: 31, 21: 42, 28: 84, 36: 44, 51: 67, 71: 91, 80: 100 };
const TOKENS = ['🔴', '🔵', '🟢', '🟡'];
let gameList = [], openGame = null, gameMsg = '';

async function loadGames() {
  gameList = (await select('games', 'order=updated_at.desc&limit=30').catch(() => null)) || gameList;
  if (openGame) openGame = gameList.find(g => g.id === openGame.id) || openGame;
}

function gamesView() {
  loadGames().then(() => { if (S.view?.type === 'games' && !S.sheet) { const box = document.getElementById('gamebox'); if (box) box.innerHTML = gamesInner(); } });
  return `<div class="top">${back()}<h1>🎲 ${t('games')}</h1></div><div id="gamebox">${gamesInner()}</div>`;
}
function gamesInner() {
  if (openGame) return boardHTML(openGame);
  const mine = gameList.filter(g => g.players.includes(S.me.id));
  return `<div class="card"><h3>${t('new_game')}</h3>
      <div class="chips" style="margin-bottom:10px">${Object.entries(GAMES).map(([k, g]) => `<button class="chip ${S.newGame === k ? 'on' : ''}" data-gpick="${k}">${g.emoji} ${t(g.name)} (${g.min === g.max ? g.min : g.min + '–' + g.max})</button>`).join('')}</div>
      ${S.newGame ? `<p class="muted">${t('pick_players')}</p><div class="chips">${S.members.filter(m => m.id !== S.me.id).map(m => `<button class="chip ${(S.newPlayers || []).includes(m.id) ? 'on' : ''}" data-gplayer="${m.id}">${av(m, 22)} ${esc(short(m))}</button>`).join('')}</div>
      <p><button class="btn sun" data-gstart="1">${t('start_game')}</button></p>` : ''}
      <p class="muted">${esc(gameMsg)}</p></div>
    <div class="card"><h3>${t('our_games')}</h3>${mine.length ? mine.map(g => `<div class="row" data-gopen="${g.id}" style="cursor:pointer"><span style="font-size:1.4rem">${GAMES[g.kind].emoji}</span>
      <div class="main"><div class="t">${t(GAMES[g.kind].name)}</div><div class="s">${g.players.map(p => esc(short(member(p)))).join(' · ')}</div></div>
      ${g.winner ? `🏆 ${esc(short(member(g.winner)))}` : g.players[g.turn] === S.me.id ? `<span class="badge">${t('your_turn')}</span>` : ''}</div>`).join('') : `<p class="muted">${t('nothing_yet')}</p>`}</div>`;
}

function boardHTML(g) {
  const turnId = g.players[g.turn], myTurn = turnId === S.me.id && !g.winner;
  const head = `<p><button class="btn ghost small" data-gclose="1">← ${t('our_games')}</button></p>
    <div class="card"><h3>${GAMES[g.kind].emoji} ${t(GAMES[g.kind].name)}</h3>
    <div class="chips">${g.players.map((p, n) => `<span class="chip ${n === g.turn && !g.winner ? 'on' : ''}">${g.kind === 'snakes' ? TOKENS[n] : g.kind === 'connect4' ? ['🔴', '🟡'][n] : ['❌', '⭕'][n]} ${esc(short(member(p)))}</span>`).join('')}</div>
    <p><b>${g.winner ? `🏆 ${esc(short(member(g.winner)))} ${t('wins')}!` : g.state.draw ? t('draw') : myTurn ? t('your_turn') : `${esc(short(member(turnId)))} ${t('is_playing')}…`}</b></p>`;
  if (g.kind === 'tictactoe') {
    const b = g.state.board || Array(9).fill('');
    return head + `<div style="display:grid;grid-template-columns:repeat(3,80px);gap:6px">${b.map((v, n) => `<button class="btn ghost" style="height:80px;font-size:2rem" ${myTurn && !v ? `data-gmove="${n}"` : 'disabled'}>${v === 'X' ? '❌' : v === 'O' ? '⭕' : ''}</button>`).join('')}</div>${again(g)}</div>`;
  }
  if (g.kind === 'connect4') {
    const b = g.state.board || Array(42).fill('');
    return head + `<div style="display:grid;grid-template-columns:repeat(7,minmax(34px,48px));gap:4px;background:#2F5DA8;padding:8px;border-radius:14px;width:max-content;max-width:100%">
      ${b.map((v, n) => `<button style="aspect-ratio:1;border-radius:50%;border:0;font-size:1.2rem;background:${v === 'R' ? '#E74C3C' : v === 'Y' ? '#F6B93B' : '#fff'}" ${myTurn ? `data-gmove="${n % 7}"` : 'disabled'} aria-label="column ${n % 7 + 1}"></button>`).join('')}</div>${again(g)}</div>`;
  }
  // snakes & ladders
  const pos = g.state.pos || g.players.map(() => 0);
  const cells = [];
  for (let r = 9; r >= 0; r--) {
    const row = [];
    for (let c = 0; c < 10; c++) row.push(r * 10 + (r % 2 === 0 ? c : 9 - c) + 1);
    cells.push(...row);
  }
  return head + `<div style="display:grid;grid-template-columns:repeat(10,1fr);gap:2px;max-width:460px">${cells.map(n => {
      const here = pos.map((p, i) => p === n ? TOKENS[i] : '').join('');
      const bg = SNAKES[n] ? '#FDE7E1' : LADDERS[n] ? '#DFF5E8' : (n % 2 ? 'var(--card)' : 'var(--sunsoft)');
      return `<div style="aspect-ratio:1;background:${bg};border-radius:4px;font-size:.6rem;padding:1px;position:relative">${n}${SNAKES[n] ? '🐍' : LADDERS[n] ? '🪜' : ''}<div style="font-size:.9rem;line-height:1">${here}</div></div>`;
    }).join('')}</div>
    <p class="muted">🐍 ${t('snake_hint')} · 🪜 ${t('ladder_hint')}</p>
    ${g.state.last ? `<p>🎲 ${esc(short(member(g.state.last.who)))}: <b>${g.state.last.roll}</b>${g.state.last.note ? ' — ' + esc(t(g.state.last.note)) : ''}</p>` : ''}
    ${myTurn ? `<button class="btn sun" style="font-size:1.3rem" data-groll="1">🎲 ${t('roll')}</button>` : ''}${again(g)}</div>`;
}
const again = g => g.winner || g.state.draw ? `<p><button class="btn" data-grematch="${g.id}">${t('play_again')}</button></p>` : '';

function freshState(kind, n) {
  if (kind === 'tictactoe') return { board: Array(9).fill('') };
  if (kind === 'connect4') return { board: Array(42).fill('') };
  return { pos: Array(n).fill(0) };
}
function lineWin(b, lines) { for (const l of lines) if (b[l[0]] && l.every(i => b[i] === b[l[0]])) return b[l[0]]; return null; }
const TTT = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const C4 = (() => { const L = []; for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) { const l = []; for (let k = 0; k < 4; k++) { const rr = r + dr * k, cc = c + dc * k; if (rr < 0 || rr > 5 || cc < 0 || cc > 6) break; l.push(rr * 7 + cc); } if (l.length === 4) L.push(l); } return L; })();

async function saveGame(g, state, turn, winner) {
  await update('games', g.id, { state, turn, winner: winner || null, updated_at: new Date().toISOString() });
  await loadGames();
}
async function move(g, n) {
  const st = JSON.parse(JSON.stringify(g.state)); let winner = null;
  if (g.kind === 'tictactoe') {
    if (st.board[n]) return;
    st.board[n] = g.turn === 0 ? 'X' : 'O';
    const w = lineWin(st.board, TTT); if (w) winner = g.players[w === 'X' ? 0 : 1];
    else if (st.board.every(Boolean)) st.draw = true;
  } else if (g.kind === 'connect4') {
    let cell = -1; for (let r = 5; r >= 0; r--) if (!st.board[r * 7 + n]) { cell = r * 7 + n; break; }
    if (cell < 0) return;
    st.board[cell] = g.turn === 0 ? 'R' : 'Y';
    const w = lineWin(st.board, C4); if (w) winner = g.players[w === 'R' ? 0 : 1];
    else if (st.board.every(Boolean)) st.draw = true;
  }
  await saveGame(g, st, (g.turn + 1) % g.players.length, winner);
}
async function roll(g) {
  const st = JSON.parse(JSON.stringify(g.state)); const r = 1 + Math.floor(Math.random() * 6);
  let p = st.pos[g.turn] + r, note = '';
  if (p > 100) { p = st.pos[g.turn]; note = 'need_exact'; }
  if (SNAKES[p]) { p = SNAKES[p]; note = 'snake_bite'; } else if (LADDERS[p]) { p = LADDERS[p]; note = 'ladder_up'; }
  st.pos[g.turn] = p; st.last = { who: S.me.id, roll: r, note };
  const winner = p === 100 ? S.me.id : null;
  const next = r === 6 && !winner ? g.turn : (g.turn + 1) % g.players.length; // a six = roll again
  await saveGame(g, st, next, winner);
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-gpick],[data-gplayer],[data-gstart],[data-gopen],[data-gclose],[data-gmove],[data-groll],[data-grematch]');
  if (!el) return;
  e.stopPropagation();
  const d = el.dataset;
  try {
    if (d.gpick) { S.newGame = d.gpick; S.newPlayers = []; }
    else if (d.gplayer) {
      const max = GAMES[S.newGame].max - 1; const set = new Set(S.newPlayers || []);
      set.has(d.gplayer) ? set.delete(d.gplayer) : (set.size < max && set.add(d.gplayer));
      S.newPlayers = [...set];
    } else if (d.gstart) {
      const g = GAMES[S.newGame], players = [S.me.id, ...(S.newPlayers || [])];
      if (players.length < g.min) { gameMsg = t('pick_players'); }
      else {
        await insert('games', { kind: S.newGame, players, state: freshState(S.newGame, players.length), turn: 0, created_by: S.me.id });
        await loadGames(); openGame = gameList[0]; S.newGame = null; gameMsg = '';
        const others = players.filter(p => p !== S.me.id);
        for (const o of others) { const r = await rpc('direct_with', { other: o }).catch(() => null); if (r) await refresh().then(() => sendMessage(r.id, 'text', { text: `🎲 ${t('game_invite')}: ${t(g.name)}` })).catch(() => {}); }
      }
    } else if (d.gopen) { await loadGames(); openGame = gameList.find(x => x.id === d.gopen); }
    else if (d.gclose) openGame = null;
    else if (d.gmove !== undefined) await move(openGame, +d.gmove);
    else if (d.groll) await roll(openGame);
    else if (d.grematch) {
      const old = gameList.find(x => x.id === d.grematch);
      await insert('games', { kind: old.kind, players: old.players, state: freshState(old.kind, old.players.length), turn: 0, created_by: S.me.id });
      await loadGames(); openGame = gameList[0];
    }
  } catch (err) { gameMsg = err.message; }
  const box = document.getElementById('gamebox'); if (box) box.innerHTML = gamesInner();
}, true);

// Keep the open board live while someone else plays
setInterval(async () => {
  if (S.view?.type !== 'games' || S.sheet) return;
  const before = JSON.stringify(openGame);
  await loadGames();
  if (JSON.stringify(openGame) !== before) { const box = document.getElementById('gamebox'); if (box) box.innerHTML = gamesInner(); }
}, 2500);
