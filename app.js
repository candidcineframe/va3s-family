/* VA3S Family — web version (Windows, Android, any browser). Same family database as the iPhone app. */
'use strict';

const SUPA_URL = 'https://rreyljdrwgfvdoofmzet.supabase.co';
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJyZXlsamRyd2dmdmRvb2ZtemV0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMTY0NzksImV4cCI6MjExMTg5MjQ3OX0.3uwYnV80pKNfT1jBNgRrgLzL40mYkdFQQckbALa3CLg';

// ---------- small helpers ----------
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const shortDate = s => s ? new Date((s.length === 10 ? s + 'T00:00:00' : s)).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
const timeOf = s => new Date(s).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const money = v => 'Rs ' + Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const uuid = () => crypto.randomUUID();

const S = {
  session: ls.get('va3s.session', null), me: null, members: [], conversations: [], unseen: [], items: [], votes: [], deviceKeys: [],
  lang: ls.get('va3s.lang', 'en'), logo: ls.get('va3s.logo', 'bridge'), tab: 'home', view: null, openConv: null, knownUnseen: new Set(), err: '',
};
const t = k => (S.lang === 'ta' && STRINGS.ta[k]) || STRINGS.en[k] || k;
const member = id => S.members.find(m => m.id === id);
const short = m => m ? m.name.split(' (')[0] : '';
const isParent = () => S.me?.role === 'parent';
const av = (m, size = 36) => `<span class="av" style="width:${size}px;height:${size}px;background:${esc(m?.color || '#5C6E6A')}" title="${esc(short(m))}">${esc(m?.initials || '?')}</span>`;

// ---------- database ----------
async function api(path, { method = 'GET', query = '', json, body, type, prefer, auth = true } = {}) {
  if (auth) await refreshIfNeeded();
  const headers = { apikey: ANON, Authorization: 'Bearer ' + (auth ? S.session?.access_token : ANON) };
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  else if (body) headers['Content-Type'] = type || 'application/octet-stream';
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${SUPA_URL}/${path}${query ? '?' + query : ''}`, { method, headers, body });
  if (!r.ok) {
    let msg = `Something went wrong (${r.status})`;
    try { const j = await r.json(); msg = j.msg || j.message || j.error_description || j.error || msg; } catch {}
    if (r.status === 401 && auth) { signOut(); }
    throw new Error(msg);
  }
  const text = await r.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return r.headers.get('content-type')?.includes('json') ? null : text; }
}
async function apiBlob(path) {
  await refreshIfNeeded();
  const r = await fetch(`${SUPA_URL}/${path}`, { headers: { apikey: ANON, Authorization: 'Bearer ' + S.session?.access_token } });
  if (!r.ok) throw new Error('download failed');
  return new Uint8Array(await r.arrayBuffer());
}
function storeSession(s) {
  if (s && !s.expires_at && s.expires_in) s.expires_at = Date.now() / 1000 + s.expires_in;
  S.session = s; s ? ls.set('va3s.session', s) : ls.del('va3s.session');
}
async function refreshIfNeeded() {
  if (!S.session) throw new Error('Please sign in');
  if (S.session.expires_at && S.session.expires_at > Date.now() / 1000 + 60) return;
  const s = await api('auth/v1/token', { method: 'POST', query: 'grant_type=refresh_token', json: { refresh_token: S.session.refresh_token }, auth: false });
  storeSession(s);
}
const rpc = (name, args = {}) => api('rest/v1/rpc/' + name, { method: 'POST', json: args });
const select = (table, query) => api('rest/v1/' + table, { query });
const insert = (table, row) => api('rest/v1/' + table, { method: 'POST', json: [row], prefer: 'return=minimal' });
const update = (table, id, vals) => api('rest/v1/' + table, { method: 'PATCH', query: 'id=eq.' + id, json: vals, prefer: 'return=minimal' });
const del = (table, id) => api('rest/v1/' + table, { method: 'DELETE', query: 'id=eq.' + id, prefer: 'return=minimal' });
const upload = (bucket, path, data, type) => api(`storage/v1/object/${bucket}/${path}`, { method: 'POST', body: data, type });
const download = (bucket, path) => apiBlob(`storage/v1/object/authenticated/${bucket}/${path}`);

// ---------- locked chat (same as the iPhone app) ----------
const DEVICE = ls.get('va3s.device', null) || (() => { const d = 'web-' + uuid().slice(0, 8); ls.set('va3s.device', d); return d; })();
const MARKER = 'e2e:';
const enc = new TextEncoder(), dec = new TextDecoder();
let myKeys = null;
async function keyPair() {
  if (myKeys) return myKeys;
  const saved = ls.get('va3s.e2e.' + S.session?.user?.id, null);
  if (saved) {
    const priv = await crypto.subtle.importKey('jwk', saved.priv, { name: 'X25519' }, true, ['deriveBits']);
    myKeys = { priv, pub: saved.pub };
  } else {
    const kp = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']);
    const pub = b64(await crypto.subtle.exportKey('raw', kp.publicKey));
    ls.set('va3s.e2e.' + S.session?.user?.id, { priv: await crypto.subtle.exportKey('jwk', kp.privateKey), pub });
    myKeys = { priv: kp.privateKey, pub };
  }
  return myKeys;
}
async function pairKey(theirPub) {
  const { priv } = await keyPair();
  const pub = await crypto.subtle.importKey('raw', unb64(theirPub), { name: 'X25519' }, false, []);
  const bits = await crypto.subtle.deriveBits({ name: 'X25519', public: pub }, priv, 256);
  const hk = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('va3s-family'), info: new Uint8Array() }, hk, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}
async function seal(data, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
}
async function openBox(data, key) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12)));
}
const aesFromRaw = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
const msgKeyCache = new Map(), textCache = new Map();
async function messageKey(m) {
  if (!m.encrypted || !S.me) return null;
  if (msgKeyCache.has(m.id)) return msgKeyCache.get(m.id);
  try {
    const mine = S.me.id.toLowerCase();
    const w = m.keys?.[`${mine}:${DEVICE}`] || m.keys?.[mine];
    const from = m.keys?._from;
    const senderPub = S.deviceKeys.find(k => k.member_id === m.sender_id && k.device_id === from)?.public_key || member(m.sender_id)?.public_key;
    if (!w || !senderPub) return null;
    const raw = await openBox(unb64(w), await pairKey(senderPub));
    const k = await aesFromRaw(raw);
    msgKeyCache.set(m.id, k);
    return k;
  } catch { return null; }
}
async function textOf(m) {
  if (!m.encrypted || !m.body?.startsWith(MARKER)) return m.body || '';
  if (textCache.has(m.id)) return textCache.get(m.id);
  const k = await messageKey(m);
  if (!k) return '🔒';
  try { const s = dec.decode(await openBox(unb64(m.body.slice(MARKER.length)), k)); textCache.set(m.id, s); return s; } catch { return '🔒'; }
}
async function fileOf(m, path) {
  const data = await download('voice', path);
  if (!m.encrypted) return data;
  const k = await messageKey(m);
  return k ? openBox(data, k) : null;
}
async function sendMessage(conv, kind, { text, file, ext = 'bin', type, seconds, important = false } = {}) {
  await loadDeviceKeys();
  const ids = S.conversations.find(c => c.id === conv)?.member_ids || [];
  const row = { conversation_id: conv, sender_id: S.me.id, kind, important };
  if (seconds) row.duration_sec = seconds;
  let lock = null;
  try {
    const raw = crypto.getRandomValues(new Uint8Array(32));
    const wrapped = { _from: DEVICE };
    let ok = true;
    for (const id of ids) {
      const theirs = S.deviceKeys.filter(k => k.member_id === id);
      if (!theirs.length) { ok = false; break; }
      for (const k of theirs) wrapped[`${id.toLowerCase()}:${k.device_id}`] = b64(await seal(raw, await pairKey(k.public_key)));
    }
    if (ok) lock = { key: await aesFromRaw(raw), wrapped };
  } catch { lock = null; }
  const field = kind === 'voice' ? 'audio_path' : 'media_path';
  if (lock) {
    row.encrypted = true; row.keys = lock.wrapped;
    if (text) row.body = MARKER + b64(await seal(enc.encode(text), lock.key));
    if (file) { const p = `${conv}/${uuid()}.lock`; await upload('voice', p, await seal(file, lock.key), 'application/octet-stream'); row[field] = p; }
  } else {
    if (text) row.body = text;
    if (file) { const p = `${conv}/${uuid()}.${ext}`; await upload('voice', p, file, type); row[field] = p; }
  }
  await insert('messages', row);
}
async function loadDeviceKeys() { S.deviceKeys = (await select('member_keys', 'limit=100').catch(() => null)) || S.deviceKeys; }

// ---------- session ----------
async function signIn(email, password, creating) {
  if (creating) {
    const r = await api('auth/v1/signup', { method: 'POST', json: { email, password }, auth: false });
    if (r?.access_token) { storeSession(r); return true; }
    return false;
  }
  storeSession(await api('auth/v1/token', { method: 'POST', query: 'grant_type=password', json: { email, password }, auth: false }));
  return true;
}
function signOut() { storeSession(null); S.me = null; myKeys = null; render(); }

async function start() {
  if (!S.session) return render();
  try {
    await rpc('claim_me');
    S.members = await select('members', 'order=sort');
    S.me = S.members.find(m => m.user_id === S.session.user.id) || null;
    if (S.me) {
      const { pub } = await keyPair().catch(() => ({}));
      if (pub) await api('rest/v1/member_keys', { method: 'POST', query: 'on_conflict=member_id,device_id', json: [{ member_id: S.me.id, device_id: DEVICE, public_key: pub }], prefer: 'resolution=merge-duplicates,return=minimal' }).catch(() => {});
      await loadDeviceKeys();
      document.body.classList.toggle('kid', !!S.me.kid_mode);
      await Promise.all([refresh(), loadItems()]);
      poll();
    }
  } catch (e) { S.err = e.message; }
  render();
}
let pollTimer, tick = 0;
function poll() {
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    tick++;
    await refresh();
    if (tick % 5 === 0) await loadItems();
    if (!S.sheet && !document.activeElement?.matches('input,textarea,select')) render();
  }, 3000);
}
async function refresh() {
  try {
    S.conversations = await rpc('my_conversations');
    const all = await rpc('unseen_messages');
    const waiting = all.filter(m => m.conversation_id !== S.openConv);
    const ids = new Set(waiting.map(m => m.id));
    if ([...ids].some(id => !S.knownUnseen.has(id))) ping();
    S.knownUnseen = ids; S.unseen = waiting;
  } catch (e) { S.err = e.message; }
}
async function loadItems() {
  try {
    S.items = await select('items', 'order=due_date.asc.nullslast,created_at.desc&limit=3000');
    S.votes = await select('opinions', 'body=in.(' + encodeURIComponent('👍,rsvp:yes,rsvp:maybe,rsvp:no') + ')&limit=5000');
  } catch (e) { S.err = e.message; }
}
function ping() {
  try { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.connect(g); g.connect(a.destination); o.frequency.value = 880; g.gain.value = .08; o.start(); o.stop(a.currentTime + .18); } catch {}
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('VA3S', { body: t('new_message_from'), icon: 'icon-192.png' });
}

// ---------- sections ----------
const SECTIONS = {
  events: { icon: '💌', kinds: ['family_function', 'birthday_party', 'wedding_event', 'temple_event', 'school_event', 'outing_event', 'other_event'], date: 'date', person: true, time: true },
  appreciation: { icon: '👏', kinds: ['thank_you', 'proud_of_you', 'kindness', 'sorry_make_up'], person: true },
  memories: { icon: '🖼️', kinds: ['photo_memory', 'video_memory', 'story', 'grandparent_story', 'trip_memory', 'on_this_day'], date: 'date', person: true, file: true },
  rituals: { icon: '🕯️', kinds: ['family_meeting', 'family_dinner', 'outing', 'prayer', 'game_night', 'bedtime_story', 'call_grandparents'], person: true },
  tasks: { icon: '✅', kinds: [], date: 'due', person: true, done: true },
  rules: { icon: '📋', kinds: ['home_rule', 'screen_rule', 'study_rule', 'respect', 'safety', 'money_rule'], parentsWrite: true },
  aboutme: { icon: '🙂', kinds: ['feeling', 'interest', 'dream', 'expectation', 'disappointment', 'proud_of', 'worry'], date: 'date', person: true, done: true, doneKey: 'fulfilled', file: true },
  health: { icon: '❤️', kinds: ['wellbeing', 'medicine', 'appointment', 'condition', 'allergy', 'blood_group', 'doctor', 'record'], date: 'date', person: true, file: true },
  habits: { icon: '😴', kinds: ['sleep', 'screen_time', 'exercise', 'water', 'reading'], date: 'date', person: true, qty: true },
  documents: { icon: '📁', kinds: ['identity', 'certificate', 'property', 'insurance', 'loan', 'school', 'vehicle', 'other'], date: 'expiry', person: true, file: true, parentsOnly: true },
  money: { icon: '💰', kinds: ['own', 'owe', 'owed', 'bank', 'investment'], date: 'due', amount: true, file: true, parentsOnly: true },
  spending: { icon: '💳', kinds: ['groceries_spend', 'eating_out', 'fuel', 'fares', 'school', 'medical', 'utilities', 'home_items', 'clothes', 'fun', 'gifts', 'other'], date: 'date', person: true, amount: true, file: true },
  studies: { icon: '📚', kinds: ['marks', 'test', 'exam', 'homework', 'class', 'fees', 'activity'], date: 'date', person: true, amount: true, done: true, file: true },
  milestones: { icon: '⭐', kinds: ['birthday', 'school_milestone', 'achievement', 'first_time', 'anniversary'], date: 'date', person: true, file: true },
  plans: { icon: '🎯', kinds: ['discussion', 'opinion', 'advice', 'goal', 'plan', 'decision'], date: 'date', person: true, done: true, file: true },
  food: { icon: '🍛', kinds: ['dish', 'request', 'recipe', 'favourite', 'dislike', 'meal_idea'], person: true, file: true },
  groceries: { icon: '🧺', kinds: [], done: true },
  stock: { icon: '📦', kinds: ['kitchen', 'pantry', 'cleaning', 'toiletries', 'medicine_stock', 'other'], date: 'expiry', qty: true },
  bills: { icon: '🧾', kinds: ['electricity', 'water', 'phone', 'internet', 'school_fees', 'loan', 'insurance', 'rent', 'other'], date: 'due', person: true, amount: true, done: true, doneKey: 'paid', file: true },
  maintenance: { icon: '🔧', kinds: ['home_repair', 'vehicle', 'appliance', 'ac_service', 'plumbing', 'electrical', 'cleaning', 'other'], date: 'date', person: true, amount: true, done: true, file: true },
  gadgets: { icon: '💻', kinds: ['phone_device', 'laptop', 'tablet', 'tv', 'camera', 'appliance', 'other'], date: 'warranty', person: true, amount: true, file: true },
  transport: { icon: '🚗', kinds: ['school_run', 'trip', 'vehicle_service', 'renewal'], date: 'date', person: true, done: true, file: true },
  complaints: { icon: '💬', kinds: ['chores', 'fairness', 'behaviour', 'noise', 'sharing', 'school', 'other'], date: 'date', person: true, done: true, doneKey: 'resolved', file: true },
  guide: { icon: '🛡️', kinds: ['call_first', 'handbook', 'money_info', 'passwords_where', 'where_kept', 'message'], parentsWrite: true, file: true },
};
const visibleSections = () => Object.keys(SECTIONS).filter(k => isParent() || !SECTIONS[k].parentsOnly);
const items = sec => S.items.filter(i => i.section === sec);
const isMine = i => !i.person_id || i.person_id === S.me?.id;
const canEdit = i => SECTIONS[i.section]?.parentsWrite ? isParent() : (isParent() || i.created_by === S.me?.id || i.person_id === S.me?.id);
const upcoming = (sec, days = 30, mine = false) => {
  const end = addDays(todayStr(), days);
  return items(sec).filter(i => !i.done && i.due_date && i.due_date <= end && (!mine || isMine(i)));
};
const lockedNote = i => i.private && /^enc1w?:/.test(i.title);

async function saveItem(d, file) {
  let path = d.attachment_path || null;
  if (file) {
    const isVid = file.type.startsWith('video');
    const data = isVid ? new Uint8Array(await file.arrayBuffer()) : await shrinkImage(file);
    path = `${d.section}/${uuid()}.${isVid ? 'mov' : 'jpg'}`;
    await upload('files', path, data, isVid ? 'video/quicktime' : 'image/jpeg');
  }
  const row = {
    section: d.section, kind: d.kind || null, title: d.title.trim(), notes: d.notes || null,
    amount: d.amount === '' || d.amount == null ? null : Number(d.amount), due_date: d.due_date || null,
    person_id: d.person_id || null, done: !!d.done, private: !!d.private, attachment_path: path,
    quantity: d.quantity === '' || d.quantity == null ? null : Number(d.quantity),
    min_quantity: d.min_quantity === '' || d.min_quantity == null ? null : Number(d.min_quantity),
    remind_times: d.remind_times || null, link_url: d.link_url ? (/^https?:/i.test(d.link_url) ? d.link_url : 'https://' + d.link_url) : null,
  };
  if (d.id) await update('items', d.id, row);
  else await insert('items', { ...row, created_by: S.me.id });
  await loadItems();
}
async function shrinkImage(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = img.width * scale; c.height = img.height * scale;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .7));
  return new Uint8Array(await blob.arrayBuffer());
}
async function toggleDone(id) {
  const i = S.items.find(x => x.id === id); if (!i) return;
  i.done = !i.done; render();
  await update('items', id, { done: i.done }).catch(e => { i.done = !i.done; alert(e.message); });
}
const mediaUrls = new Map();
async function mediaURL(bucket, path, opener) {
  const key = bucket + path;
  if (mediaUrls.has(key)) return mediaUrls.get(key);
  const data = opener ? await opener() : await download(bucket, path);
  if (!data) return null;
  const type = path.endsWith('.mov') ? 'video/quicktime' : path.endsWith('.m4a') ? 'audio/mp4' : path.endsWith('.webm') ? 'audio/webm' : 'image/jpeg';
  const url = URL.createObjectURL(new Blob([data], { type }));
  mediaUrls.set(key, url);
  return url;
}
async function fillMedia(root = document) {
  for (const el of root.querySelectorAll('[data-file]:not([data-done])')) {
    el.dataset.done = '1';
    const path = el.dataset.file;
    mediaURL('files', path).then(url => {
      if (!url) return;
      if (path.endsWith('.mov')) el.outerHTML = `<video class="att" src="${url}" controls playsinline></video>`;
      else el.outerHTML = `<img class="${el.dataset.cls || 'att'}" src="${url}" alt="">`;
    }).catch(() => {});
  }
}

// ---------- moods, votes, invites ----------
const MOODS = [['good', '😀'], ['okay', '🙂'], ['tired', '😴'], ['upset', '😢'], ['need_talk', '🗣️']];
function todaysMoods() {
  const latest = {};
  for (const i of items('mood')) if (i.due_date === todayStr() && (!latest[i.created_by] || latest[i.created_by].created_at < i.created_at)) latest[i.created_by] = i;
  return S.members.filter(m => latest[m.id]).map(m => [m, latest[m.id].kind]);
}
async function setMood(k) { await insert('items', { section: 'mood', kind: k, title: k, due_date: todayStr(), created_by: S.me.id }); await loadItems(); render(); }
const votesFor = (id, body) => S.votes.filter(v => v.item_id === id && v.body === body);
async function toggleVote(id) {
  const mine = S.votes.find(v => v.item_id === id && v.member_id === S.me.id && v.body === '👍');
  if (mine) await del('opinions', mine.id); else await insert('opinions', { item_id: id, member_id: S.me.id, body: '👍' });
  await loadItems(); render();
}
const rsvpOf = (ev, m) => S.votes.filter(v => v.item_id === ev && v.member_id === m && v.body.startsWith('rsvp:')).sort((a, b) => a.created_at < b.created_at ? 1 : -1)[0]?.body.slice(5);
async function setRSVP(ev, a) {
  for (const v of S.votes.filter(v => v.item_id === ev && v.member_id === S.me.id && v.body.startsWith('rsvp:'))) await del('opinions', v.id);
  await insert('opinions', { item_id: ev, member_id: S.me.id, body: 'rsvp:' + a });
  await loadItems(); render();
}

// ---------- AI + WhatsApp ----------
function aiIntro() { return "I'm using our family app (a Sri Lankan Tamil family of five in Colombo: Appa, Amma and three children). " + (S.lang === 'ta' ? 'Please reply in simple Tamil. ' : '') + 'Keep it short, kind and practical, with numbered steps.\n\n'; }
function itemLine(i) { return '- ' + [i.title, i.kind && t('kind_' + i.kind), short(member(i.person_id)), i.quantity != null && 'qty ' + i.quantity, i.amount != null && money(i.amount), i.due_date && shortDate(i.due_date), !i.private && i.notes].filter(Boolean).join(' | '); }
function askAI(prompt, app) {
  navigator.clipboard?.writeText(prompt).catch(() => {});
  const q = encodeURIComponent(prompt);
  window.open(app === 'claude' ? 'https://claude.ai/new?q=' + q : 'https://chatgpt.com/?q=' + q, '_blank');
}
function sectionPrompt(sec) {
  const list = items(sec).filter(i => !i.private).slice(0, 40).map(itemLine).join('\n') || '(nothing yet)';
  return aiIntro() + t(sec) + ':\n' + list + '\n\nGive practical suggestions for our family about this list.';
}
function whatsapp(text) { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); }
const aiButtons = id => `<button class="btn small soft" data-ai="${id}" data-app="chatgpt">✨ ChatGPT</button> <button class="btn small soft" data-ai="${id}" data-app="claude">✨ Claude</button>`;

// ---------- render ----------
function render() {
  const root = $('#root');
  document.documentElement.lang = S.lang === 'ta' ? 'ta' : 'en';
  if (!S.session) { root.innerHTML = signInView(); return; }
  if (!S.me) {
    root.innerHTML = `<div class="center" style="padding:40px 10px"><img src="icon-192.png" width="120" style="border-radius:28px" alt="VA3S">
      <p>${esc(S.err || t('not_family'))}</p><button class="btn" data-act="retry">${t('try_again')}</button>
      <p><button class="btn ghost" data-act="signout">${t('sign_out')}</button></p></div>`;
    return;
  }
  let body = '';
  if (S.view?.type === 'chat') body = chatView(S.view.id);
  else if (S.view?.type === 'section') body = sectionView(S.view.sec);
  else if (S.view?.type === 'person') body = personView(S.view.id);
  else if (S.view?.type === 'emergency') body = emergencyView(S.view.id);
  else if (S.view?.type === 'gallery') body = galleryView();
  else if (S.view?.type === 'games') body = typeof gamesView === 'function' ? gamesView() : '';
  else if (S.tab === 'home') body = S.me.kid_mode ? kidHome() : dashboard();
  else if (S.tab === 'talk') body = talkView();
  else body = familyView();
  const unseenCount = S.unseen.length;
  root.innerHTML = body + `
    <nav class="tabs" aria-label="Main">
      <button class="${S.tab === 'home' && !S.view ? 'on' : ''}" data-tab="home">🏠 ${t('home')}</button>
      <button class="${S.tab === 'talk' && !S.view ? 'on' : ''}" data-tab="talk">💬 ${t('talk')}${unseenCount ? `<span class="badge">${unseenCount}</span>` : ''}</button>
      <button class="${S.tab === 'family' && !S.view ? 'on' : ''}" data-tab="family">👨‍👩‍👧‍👦 ${t('family')}</button>
    </nav>` + seenPopup();
  fillMedia(root);
  if (S.view?.type === 'chat') fillChat();
  if (S.sheet) renderSheet();
}
const header = (title, sub) => `<div class="top"><img src="logo-${S.logo}-192.png" alt="VA3S"><div><h1>${esc(title)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div><div class="spacer"></div>
  <div class="pill"><button class="${S.lang === 'en' ? 'on' : ''}" data-lang="en">EN</button><button class="${S.lang === 'ta' ? 'on' : ''}" data-lang="ta">தமிழ்</button></div>
  <button class="btn ghost small" data-act="settings" aria-label="${t('settings')}">⚙️</button></div>`;
const back = () => `<button class="btn ghost small" data-act="back">← ${t('home')}</button>`;

function signInView() {
  const creating = S.creating;
  return `<div style="max-width:420px;margin:30px auto" class="center">
    <div class="pill" style="float:right"><button class="${S.lang === 'en' ? 'on' : ''}" data-lang="en">EN</button><button class="${S.lang === 'ta' ? 'on' : ''}" data-lang="ta">தமிழ்</button></div>
    <img src="logo-${S.logo}-512.png" width="190" style="border-radius:40px;margin:20px 0" alt="VA3S">
    <form id="signin" class="card" style="text-align:left">
      <label class="f" for="em">${t('email')}</label><input id="em" type="email" autocomplete="email" required>
      <label class="f" for="pw">${t('password')}</label><input id="pw" type="password" minlength="6" autocomplete="${creating ? 'new-password' : 'current-password'}" required>
      <p class="muted" id="info">${esc(S.info || '')}</p>
      <button class="btn" style="width:100%">${t(creating ? 'create' : 'sign_in')}</button>
    </form>
    <button class="btn ghost" data-act="toggle-create">${t(creating ? 'have_account' : 'create_account')}</button></div>`;
}

// Dashboard with widgets you can add / remove
const WIDGETS = ['today', 'messages', 'events', 'games', 'appreciation', 'meeting', 'ai', 'menu', 'mood', 'memories', 'dreams', 'spending', 'money', 'bills', 'birthdays', 'health', 'studies', 'stock', 'habits', 'plans', 'rules', 'emergency'];
const widgetKey = () => 'va3s.web.widgets.' + S.me.id;
function myWidgets() {
  const def = isParent() ? ['today', 'messages', 'events', 'appreciation', 'meeting', 'mood', 'spending', 'money', 'bills', 'menu', 'games', 'emergency'] : ['today', 'messages', 'events', 'mood', 'appreciation', 'menu', 'games', 'dreams', 'studies', 'emergency'];
  return ls.get(widgetKey(), def).filter(w => WIDGETS.includes(w) && (isParent() || (w !== 'money')));
}
function dashboard() {
  const ws = myWidgets();
  return header(`${t('hello')}, ${short(S.me)}`, new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })) +
    `<div class="dash">${ws.map(w => `<section class="card">${widget(w)}</section>`).join('')}</div>
    <p class="center"><button class="btn soft" data-act="customise">🧩 ${t('customise')}</button></p>`;
}
const wTitle = (w, link) => `<h3>${esc(t('w_' + w))}${link ? `<button class="link" data-sec="${link}">${t('see_all')}</button>` : ''}</h3>`;
const empty = () => `<p class="muted">${t('nothing_yet')}</p>`;
function rowHTML(i, { check = true } = {}) {
  const cfg = SECTIONS[i.section] || {};
  const late = i.due_date && !i.done && i.due_date < todayStr();
  const title = lockedNote(i) ? '🔒 ' + t('private_note') : i.title;
  const sub = [i.kind && t('kind_' + i.kind), short(member(i.person_id)), i.quantity != null && `× ${i.quantity}`, i.due_date && shortDate(i.due_date) + (late ? ' · ' + t('overdue') : ''), i.remind_times && '⏰ ' + i.remind_times].filter(Boolean).join(' · ');
  return `<div class="row ${i.done ? 'done' : ''}">
    ${cfg.done && check ? `<button class="check ${i.done ? 'on' : ''}" data-done="${i.id}" aria-label="${t(cfg.doneKey || 'done')}"></button>` : `<span aria-hidden="true">${cfg.icon || '•'}</span>`}
    <div class="main" ${canEdit(i) ? `data-edit="${i.id}" style="cursor:pointer"` : ''}><div class="t">${esc(title)}</div>${sub ? `<div class="s ${late ? 'late' : ''}">${esc(sub)}</div>` : ''}
      ${cfg.parentsWrite && i.notes ? `<div>${esc(i.notes)}</div>` : ''}</div>
    ${i.amount != null ? `<b>${money(i.amount)}</b>` : ''}${i.link_url ? `<a href="${esc(i.link_url)}" target="_blank" rel="noopener" aria-label="${t('open_link')}">🔗</a>` : ''}${i.attachment_path ? '📎' : ''}
  </div>`;
}
function widget(w) {
  const today = todayStr();
  switch (w) {
    case 'today': {
      const list = S.items.filter(i => ['tasks', 'bills', 'studies', 'transport', 'health', 'plans', 'events'].includes(i.section) && !i.done && isMine(i) && (i.due_date ? i.due_date <= today : i.section === 'tasks'));
      return wTitle(w, 'tasks') + (list.length ? list.slice(0, 6).map(i => rowHTML(i)).join('') : `<p class="muted">${t('all_clear')}</p>`);
    }
    case 'messages': {
      const m = S.unseen[0];
      return wTitle(w) + (m ? `<div class="row" data-tab="talk" style="cursor:pointer">${av(member(m.sender_id))}<div class="main"><div class="t">${S.unseen.length} ${t('new_messages')}</div><div class="s">${short(member(m.sender_id))}</div></div>›</div>` : `<p class="muted">${t('no_unread')}</p>`);
    }
    case 'events': {
      const evs = items('events').filter(e => (e.due_date || '') >= today).sort((a, b) => a.due_date < b.due_date ? -1 : 1);
      return wTitle(w, 'events') + (evs.length ? evs.slice(0, 3).map(e => `<div class="row"><div class="main"><div class="t">${esc(e.title)}</div><div class="s">${esc([shortDate(e.due_date), e.remind_times, e.notes].filter(Boolean).join(' · '))}</div>${rsvpHTML(e)}</div></div>`).join('') : empty());
    }
    case 'games': return `<h3>🎲 ${t('games')}</h3><p class="muted">${t('games_hint')}</p><button class="btn sun" data-act="games">${t('play_now')}</button>`;
    case 'appreciation': {
      const recent = items('appreciation').sort((a, b) => a.created_at < b.created_at ? 1 : -1).slice(0, 3);
      return wTitle(w, 'appreciation') + recent.map(i => `<div class="row">${av(member(i.created_by), 26)}→${av(member(i.person_id), 26)}<div class="main"><div class="t">${esc(i.title)}</div><div class="s">${t('kind_' + i.kind)}</div></div></div>`).join('') +
        `<form class="appreciate" style="margin-top:8px"><select name="to" required><option value="">${t('person')}…</option>${S.members.filter(m => m.id !== S.me.id).map(m => `<option value="${m.id}">${esc(short(m))}</option>`).join('')}</select>
        <select name="kind" style="margin-top:6px">${SECTIONS.appreciation.kinds.map(k => `<option value="${k}">${t('kind_' + k)}</option>`).join('')}</select>
        <div style="display:flex;gap:6px;margin-top:6px"><input type="text" name="text" placeholder="${t('say_something_kind')}" required><button class="btn">💛</button></div></form>`;
    }
    case 'meeting': {
      const wk = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 1)) / 6048e5);
      const chair = S.members[wk % Math.max(1, S.members.length)];
      const agenda = items('plans').filter(i => !i.done && ['discussion', 'opinion', 'decision'].includes(i.kind));
      return wTitle(w, 'plans') + `<div class="row">${av(chair, 30)}<div class="main"><div class="t">${t('leads_this_week')}: ${esc(short(chair))}</div><div class="s">${t('meeting_hint')}</div></div></div>
        <ol><li>${t('agenda_thanks')}</li><li>${t('agenda_discuss')} (${agenda.length})${agenda.slice(0, 3).map(a => `<div class="s muted">• ${esc(a.title)}</div>`).join('')}</li><li>${t('agenda_plan_fun')}</li></ol>`;
    }
    case 'ai': return `<h3>✨ ${t('w_ai')}</h3><p class="muted">${t('ai_hint')}</p><div class="chips">${['ai_idea_meals', 'ai_idea_weekend', 'ai_idea_talk_child', 'ai_idea_calm', 'ai_idea_budget', 'ai_idea_study'].map(k => `<button class="chip" data-idea="${k}">${t(k)}</button>`).join('')}</div>`;
    case 'menu': return wTitle(w, 'food') + menuHTML(true);
    case 'mood': {
      const moods = todaysMoods(); const mine = moods.find(([m]) => m.id === S.me.id)?.[1];
      return wTitle(w) + `<div class="chips">${MOODS.map(([k, e]) => `<button class="chip ${mine === k ? 'on' : ''}" data-mood="${k}">${e} ${t('mood_' + k)}</button>`).join('')}</div>` +
        moods.map(([m, k]) => `<div class="row">${av(m, 26)}<b>${esc(short(m))}</b><span class="${k === 'need_talk' ? '' : 'muted'}">${t('mood_' + k)}</span></div>`).join('');
    }
    case 'memories': {
      const media = S.items.filter(i => i.attachment_path && !i.private && !i.attachment_path.endsWith('.mov')).slice(0, 6);
      return wTitle(w, 'memories') + (media.length ? `<div class="gallery">${media.map(i => `<span data-file="${esc(i.attachment_path)}" data-cls="" class="vid"></span>`).join('')}</div>` : `<p class="muted">${t('memories_hint')}</p>`) + `<p><button class="btn small soft" data-act="gallery">${t('open_gallery')}</button></p>`;
    }
    case 'dreams': {
      const open = items('aboutme').filter(i => ['dream', 'expectation'].includes(i.kind) && !i.done && !i.private);
      return wTitle(w, 'aboutme') + (open.length ? open.slice(0, 6).map(i => rowHTML(i)).join('') : `<p class="muted">${t('add_dream_hint')}</p>`);
    }
    case 'spending': return wTitle(w, 'spending') + spendingHTML(true);
    case 'money': return wTitle(w, 'money') + moneyHTML();
    case 'bills': { const l = upcoming('bills', 45); return wTitle(w, 'bills') + (l.length ? `<b>${t('total')}: ${money(l.reduce((s, i) => s + (Number(i.amount) || 0), 0))}</b>` + l.slice(0, 5).map(i => rowHTML(i)).join('') : empty()); }
    case 'birthdays': {
      const list = items('milestones').filter(i => i.kind === 'birthday' && i.due_date).map(i => { const d = new Date(i.due_date + 'T00:00:00'); const n = new Date(new Date().getFullYear(), d.getMonth(), d.getDate()); if (n < new Date(today + 'T00:00:00')) n.setFullYear(n.getFullYear() + 1); return [i, n, n.getFullYear() - d.getFullYear()]; }).sort((a, b) => a[1] - b[1]);
      return wTitle(w, 'milestones') + (list.length ? list.slice(0, 5).map(([i, n, age]) => `<div class="row">${av(member(i.person_id), 28)}<div class="main"><div class="t">${esc(i.title)}</div><div class="s">${n.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${t('turning')} ${age}</div></div></div>`).join('') : empty());
    }
    case 'health': return wTitle(w, 'health') + (upcoming('health', 60).slice(0, 5).map(i => rowHTML(i)).join('') || empty());
    case 'studies': return wTitle(w, 'studies') + (upcoming('studies', 30).slice(0, 5).map(i => rowHTML(i)).join('') || empty());
    case 'stock': {
      const low = items('stock').filter(i => i.quantity != null && i.min_quantity != null && Number(i.quantity) <= Number(i.min_quantity));
      return wTitle(w, 'stock') + (low.length ? low.map(i => `<div class="row"><div class="main"><div class="t">⚠️ ${esc(i.title)}</div><div class="s">${t('low_stock')}</div></div><button class="btn small soft" data-togroc="${esc(i.title)}">${t('to_groceries')}</button></div>`).join('') : `<p class="muted">${t('stock_ok')}</p>`);
    }
    case 'habits': return wTitle(w, 'habits') + S.members.map(m => { const v = k => items('habits').filter(i => i.kind === k && i.person_id === m.id).sort((a, b) => a.created_at < b.created_at ? 1 : -1)[0]?.quantity; return `<div class="row">${av(m, 24)}<span class="main">${esc(short(m))}</span><span>😴 ${v('sleep') ?? '—'} h</span><span>📱 ${v('screen_time') ?? '—'} h</span></div>`; }).join('');
    case 'plans': return wTitle(w, 'plans') + (items('plans').filter(i => !i.done).slice(0, 5).map(i => rowHTML(i)).join('') || empty());
    case 'rules': return wTitle(w, 'rules') + (items('rules').slice(0, 6).map(i => rowHTML(i)).join('') || empty());
    case 'emergency': return `<h3>🚑 ${t('emergency_card')}</h3><p class="muted">${t('emergency_hint')}</p><button class="btn danger" data-act="emergency">${t('emergency_card')}</button>`;
  }
  return '';
}
function rsvpHTML(e) {
  const mine = rsvpOf(e.id, S.me.id);
  return `<div class="chips" style="margin-top:6px">${[['yes', '✅', 'coming'], ['maybe', '🤔', 'maybe'], ['no', '❌', 'not_coming']].map(([k, em, l]) => `<button class="chip ${mine === k ? 'on' : ''}" data-rsvp="${e.id}" data-a="${k}">${em} ${t(l)}</button>`).join('')}</div>
    <div style="margin-top:4px">${S.members.map(m => { const a = rsvpOf(e.id, m.id); return a ? `${av(m, 22)}${a === 'yes' ? '✓' : a === 'no' ? '✕' : '?'} ` : ''; }).join('')}</div>`;
}
function menuHTML(compact) {
  const dishes = items('food').filter(i => i.kind === 'dish').sort((a, b) => votesFor(b.id, '👍').length - votesFor(a.id, '👍').length);
  const reqs = items('food').filter(i => i.kind === 'request' && !i.done);
  return `<p class="muted">${t('menu_vote_hint')}</p>` + (dishes.length ? '' : `<p class="muted">${t('menu_empty')}</p>`) +
    dishes.slice(0, compact ? 5 : 50).map((d, n) => { const mine = votesFor(d.id, '👍').some(v => v.member_id === S.me.id); return `<div class="row"><span>${['🥇', '🥈', '🥉'][n] || '•'}</span><span class="main">${esc(d.title)}</span><button class="chip ${mine ? 'on' : ''}" data-vote="${d.id}">👍 ${votesFor(d.id, '👍').length}</button></div>`; }).join('') +
    (compact ? '' : `<form class="quick" data-quick="dish" style="display:flex;gap:6px;margin:8px 0"><input type="text" name="t" placeholder="${t('add_dish')}"><button class="btn">+</button></form>`) +
    `<p class="muted" style="margin-bottom:4px"><b>${t('requests')}</b></p>` + reqs.slice(0, compact ? 3 : 30).map(r => `<div class="row">${av(member(r.person_id || r.created_by), 24)}<span class="main">${esc(r.title)}</span>${isParent() ? `<button class="btn small soft" data-done="${r.id}">${t('made_it')}</button>` : ''}</div>`).join('') +
    `<form class="quick" data-quick="request" style="display:flex;gap:6px;margin-top:6px"><input type="text" name="t" placeholder="${t('request_hint')}"><button class="btn">➤</button></form>`;
}
function spendingHTML(compact) {
  const now = new Date(), ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = items('spending').filter(i => (i.due_date || '').startsWith(ym));
  const total = month.reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const by = {}; month.forEach(i => by[i.kind || 'other'] = (by[i.kind || 'other'] || 0) + (Number(i.amount) || 0));
  return `<div class="row"><span class="main muted">${t('this_month')}</span><b style="font-size:1.2rem">${money(total)}</b></div>` +
    Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, compact ? 4 : 12).map(([k, v]) => `<div style="margin:6px 0"><div style="display:flex"><span class="main" style="flex:1">${t('kind_' + k)}</span><b>${money(v)}</b></div><div class="bar"><i style="width:${total ? v / total * 100 : 0}%"></i></div></div>`).join('') +
    `<p><button class="btn small soft" data-ai-sec="spending" data-app="chatgpt">✨ ${t('ai_spending')}</button></p>`;
}
function moneyHTML() {
  const open = items('money').filter(i => !i.done), sum = ks => open.filter(i => ks.includes(i.kind)).reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const own = sum(['own', 'bank', 'investment']), owe = sum(['owe']), owed = sum(['owed']);
  return `<div class="grid" style="grid-template-columns:repeat(3,1fr)"><div><small class="muted">${t('kind_own')}</small><br><b style="color:#2E8B57">${money(own)}</b></div><div><small class="muted">${t('kind_owe')}</small><br><b style="color:var(--danger)">${money(owe)}</b></div><div><small class="muted">${t('kind_owed')}</small><br><b>${money(owed)}</b></div></div>
    <p><small class="muted">${t('net_position')}</small><br><b style="font-size:1.2rem">${money(own + owed - owe)}</b></p>`;
}
function kidHome() {
  const mine = todaysMoods().find(([m]) => m.id === S.me.id)?.[1];
  const jobs = items('tasks').filter(i => i.person_id === S.me.id);
  const stars = jobs.filter(i => i.done).length + items('appreciation').filter(i => i.person_id === S.me.id).length;
  return `<div class="top">${av(S.me, 64)}<div><h1>${t('hello')} ${esc(short(S.me))}! 👋</h1><div style="font-size:1.3rem;font-weight:700;color:#E8962E">⭐ ${stars} ${t('stars')}</div></div><div class="spacer"></div>
    <div class="pill"><button class="${S.lang === 'en' ? 'on' : ''}" data-lang="en">EN</button><button class="${S.lang === 'ta' ? 'on' : ''}" data-lang="ta">தமிழ்</button></div></div>
    <div class="kidcard" style="background:#FFE7A8"><h2>${t('kid_feel')}</h2><div class="chips">${MOODS.map(([k, e]) => `<button class="big-emoji ${mine === k ? 'on' : ''}" data-mood="${k}" aria-label="${t('mood_' + k)}">${e}</button>`).join('')}</div></div>
    <div class="kidcard" style="background:#C8F0DC"><h2>${t('kid_jobs')} ⭐</h2>${jobs.length ? jobs.slice(0, 8).map(j => `<div class="row" style="border:0"><button class="btn ghost" data-done="${j.id}" style="font-size:1.6rem">${j.done ? '⭐' : '⬜️'}</button><span style="font-size:1.2rem">${esc(j.title)}</span></div>`).join('') : `<p>${t('kid_no_jobs')}</p>`}</div>
    <div class="kidcard" style="background:#D9E8FF"><h2>${t('kid_dinner')} 🍛</h2>${menuHTML(true)}</div>
    <div class="kidcard" style="background:#FFD9CC"><h2>${t('kid_thanks')} 💛</h2>${widget('appreciation').replace(/<h3>[\s\S]*?<\/h3>/, '')}</div>
    <div class="grid" style="grid-template-columns:1fr 1fr 1fr"><button class="kidcard btn" style="background:#FFC9DE;color:#1E2B2A;font-size:1.2rem" data-act="help">🙋<br>${t('ask_help')}</button>
    <button class="kidcard btn" style="background:#BDEBFF;color:#1E2B2A;font-size:1.2rem" data-tab="talk">💬<br>${t('talk')}</button>
    <button class="kidcard btn" style="background:#EADCFF;color:#1E2B2A;font-size:1.2rem" data-act="games">🎲<br>${t('games')}</button></div>`;
}

// Talk
function talkView() {
  return header(t('talk')) + `<button class="btn sun" style="width:100%;margin-bottom:14px" data-act="help">🙋 ${t('ask_help')} — ${t('ask_help_hint')}</button>
    <div class="card">${S.conversations.map(c => {
      const other = member(c.member_ids.find(id => id !== S.me.id));
      const name = c.kind === 'group' ? (c.title || 'VA3S family') : short(other);
      const prev = c.last_kind === 'voice' ? '🎤 ' + t('voice_message') : c.last_kind === 'image' ? '📷 ' + t('photo_msg') : c.last_kind === 'video' ? '🎬 ' + t('video_msg') : (c.last_body || '').startsWith(MARKER) ? '🔒 ' + t('locked_message') : (c.last_body || t('no_messages'));
      return `<div class="row" data-chat="${c.id}" style="cursor:pointer">${c.kind === 'group' ? '<img src="icon-192.png" width="40" style="border-radius:50%" alt="">' : av(other, 40)}<div class="main"><div class="t">${esc(name)}</div><div class="s">${esc(prev)}</div></div>${c.unseen ? `<span class="badge">${c.unseen}</span>` : ''}</div>`;
    }).join('')}</div>
    <p class="muted">${t('message_someone')}</p><div class="chips">${S.members.filter(m => m.id !== S.me.id).map(m => `<button class="chip" data-direct="${m.id}">${av(m, 24)} ${esc(short(m))}</button>`).join('')}</div>
    <div class="card" style="background:var(--sunsoft);margin-top:14px"><b>💛 ${t('promise_title')}</b><p>${t('promise_body')}</p></div>`;
}
let chatMsgs = [], chatReads = [];
function chatView(id) {
  const c = S.conversations.find(x => x.id === id);
  const name = c?.kind === 'group' ? (c.title || 'VA3S family') : short(member(c?.member_ids.find(i => i !== S.me.id)));
  return `<div class="top">${back()}<h1 style="font-size:1.2rem">${esc(name)}</h1></div><div id="msgs"><p class="muted">…</p></div>
    <form id="chatform" class="chatbox">
      <label class="iconbtn soft" style="display:flex;align-items:center;justify-content:center;cursor:pointer" title="${t('send_photo')}">📷<input type="file" id="media" accept="image/*,video/*" class="hidden"></label>
      <button type="button" class="iconbtn soft" id="imp" title="${t('important')}">❗</button>
      <textarea id="msgtext" rows="1" placeholder="${t('type_message')}"></textarea>
      <button type="button" class="iconbtn" id="rec" title="${t('hold_to_speak')}">🎤</button>
      <button class="iconbtn" title="Send">➤</button>
    </form><p id="chaterr" class="muted"></p>`;
}
async function fillChat() {
  const id = S.view.id;
  try {
    chatMsgs = await select('messages', `conversation_id=eq.${id}&order=created_at.asc&limit=500`);
    chatReads = await rpc('reads_for', { conv: id });
    if (chatMsgs.some(m => m.sender_id !== S.me.id && !chatReads.some(r => r.message_id === m.id && r.member_id === S.me.id))) { rpc('mark_seen', { conv: id }); S.unseen = S.unseen.filter(m => m.conversation_id !== id); }
  } catch (e) { $('#chaterr') && ($('#chaterr').textContent = e.message); return; }
  const box = $('#msgs'); if (!box || S.view?.id !== id) return;
  const html = [];
  for (const m of chatMsgs) {
    const mine = m.sender_id === S.me.id;
    const text = await textOf(m);
    const seen = mine ? chatReads.filter(r => r.message_id === m.id && r.member_id !== S.me.id).map(r => short(member(r.member_id))) : [];
    let content = esc(text);
    if (m.kind === 'voice' && m.audio_path) content = `<span data-voice="${m.id}">🎤 …</span>`;
    else if ((m.kind === 'image' || m.kind === 'video') && m.media_path) content = `<span data-media="${m.id}">${m.kind === 'video' ? '🎬' : '📷'} …</span>${text && text !== '🔒' ? '<div>' + esc(text) + '</div>' : ''}`;
    html.push(`<div class="msg ${mine ? 'mine' : ''}">${mine ? '' : av(member(m.sender_id), 28)}<div><div class="bubble">${mine ? '' : `<b style="font-size:.8rem">${esc(short(member(m.sender_id)))}</b><br>`}${m.important ? '❗ ' : ''}${content}</div>
      <div class="meta">${m.encrypted ? '🔒 ' : ''}${timeOf(m.created_at)}${seen.length ? ' · ' + t('seen_by') + ' ' + esc(seen.join(', ')) : ''}</div></div></div>`);
  }
  const atBottom = box.dataset.count !== String(chatMsgs.length);
  box.innerHTML = html.join('') || `<p class="muted">${t('no_messages')}</p>`;
  box.dataset.count = String(chatMsgs.length);
  for (const el of box.querySelectorAll('[data-voice],[data-media]')) {
    const m = chatMsgs.find(x => x.id === (el.dataset.voice || el.dataset.media));
    const path = m.kind === 'voice' ? m.audio_path : m.media_path;
    mediaURL('voice', path, () => fileOf(m, path)).then(url => {
      if (!url) { el.textContent = '🔒 ' + t('cant_open'); return; }
      el.outerHTML = m.kind === 'voice' ? `<audio controls src="${url}"></audio>` : m.kind === 'video' ? `<video class="att" controls playsinline src="${url}"></video>` : `<img class="att" src="${url}" alt="">`;
    }).catch(() => { el.textContent = '🔒'; });
  }
  if (atBottom) window.scrollTo(0, document.body.scrollHeight);
}
function seenPopup() {
  const m = S.unseen[0]; if (!m || S.view?.type === 'chat') return '';
  const s = member(m.sender_id);
  return `${m.important ? '<div class="shade"></div>' : ''}<div class="popup ${m.important ? 'important' : ''}" role="alert">
    <div class="row" style="border:0">${av(s)}<div class="main"><b>${m.important ? '❗ ' : ''}${t('new_message_from')} ${esc(short(s))}</b><div class="s" style="color:#cfd">${m.kind === 'voice' ? '🎤 ' + t('voice_message') : m.kind === 'image' ? '📷 ' + t('photo_msg') : m.kind === 'video' ? '🎬 ' + t('video_msg') : '<span data-poptext></span>'}</div></div>${S.unseen.length > 1 ? `+${S.unseen.length - 1}` : ''}</div>
    <div style="display:flex;gap:8px"><button class="btn ghost" style="flex:1;color:#fff" data-reply="${m.id}">${t('reply')}</button><button class="btn sun" style="flex:1" data-seen="${m.id}">${t('seen')}</button></div></div>`;
}

// Family
function familyView() {
  return header(t('family')) + `<div class="chips" style="margin-bottom:14px">${S.members.map(m => `<button class="chip" data-person="${m.id}">${av(m, 28)} ${esc(short(m))}</button>`).join('')}</div>
    <div class="grid" style="margin-bottom:14px"><button class="tile" style="background:#C0392B;color:#fff" data-act="emergency"><span class="ico">🚑</span><b>${t('emergency_card')}</b></button>
    <button class="tile" style="background:var(--sunsoft)" data-act="gallery"><span class="ico">🖼️</span><b>${t('gallery')}</b></button>
    <button class="tile" style="background:var(--sunsoft)" data-act="games"><span class="ico">🎲</span><b>${t('games')}</b></button></div>
    <div class="grid">${visibleSections().map(k => `<button class="tile" data-sec="${k}"><span class="ico">${SECTIONS[k].icon}</span><b>${t(k)}</b><small>${items(k).filter(i => !i.done).length}${SECTIONS[k].parentsOnly ? ' · 🔒' : ''}</small></button>`).join('')}</div>`;
}
function sectionView(sec) {
  const cfg = SECTIONS[sec];
  const pf = S.personFilter || '';
  const list = items(sec).filter(i => !pf || i.person_id === pf);
  const open = list.filter(i => !i.done), done = list.filter(i => i.done);
  const canAdd = !cfg.parentsWrite || isParent();
  return `<div class="top">${back()}<h1 style="font-size:1.3rem">${cfg.icon} ${esc(t(sec))}</h1><div class="spacer"></div>
      ${canAdd ? `<button class="btn" data-new="${sec}">+ ${t('add')}</button>` : ''}</div>
    <p>${sec !== 'money' && sec !== 'documents' ? `<button class="btn small soft" data-wa-sec="${sec}">🟢 ${t('share_whatsapp')}</button> ` : ''}<button class="btn small soft" data-ai-sec="${sec}" data-app="chatgpt">✨ ChatGPT</button> <button class="btn small soft" data-ai-sec="${sec}" data-app="claude">✨ Claude</button></p>
    ${cfg.parentsOnly ? `<p style="color:var(--teal)">🔒 ${t('parents_only')}</p>` : ''}${sec === 'complaints' ? `<p style="color:var(--teal)">🔒 ${t('complaints_private')}</p>` : ''}
    ${sec === 'money' ? `<div class="card">${moneyHTML()}</div>` : ''}${sec === 'spending' ? `<div class="card">${spendingHTML(false)}</div>` : ''}${sec === 'food' ? `<div class="card">${menuHTML(false)}</div>` : ''}
    ${sec === 'groceries' ? `<form class="quick" data-quick="groceries" style="display:flex;gap:6px;margin-bottom:10px"><input type="text" name="t" placeholder="${t('quick_add')}"><button class="btn">+</button></form>` : ''}
    ${cfg.person ? `<div class="chips" style="margin-bottom:10px"><button class="chip ${!pf ? 'on' : ''}" data-pf="">${t('everyone')}</button>${S.members.map(m => `<button class="chip ${pf === m.id ? 'on' : ''}" data-pf="${m.id}">${esc(short(m))}</button>`).join('')}</div>` : ''}
    <div class="card">${open.length ? open.map(i => rowHTML(i) + (sec === 'events' ? rsvpHTML(i) : '')).join('') : empty()}</div>
    ${done.length ? `<div class="card"><h3>${t(cfg.doneKey || 'done')}</h3>${done.map(i => rowHTML(i)).join('')}</div>` : ''}`;
}
function personView(id) {
  const m = member(id);
  const secs = ['appreciation', 'aboutme', 'health', 'habits', 'studies', 'milestones', 'food', 'documents', 'plans', 'tasks', 'transport'].filter(s => isParent() || !SECTIONS[s].parentsOnly);
  return `<div class="top">${back()}${av(m, 56)}<h1>${esc(m.name)}</h1></div>` + secs.map(s => {
    const l = items(s).filter(i => i.person_id === id);
    return `<div class="card"><h3>${SECTIONS[s].icon} ${t(s)}<button class="link" data-new="${s}" data-for="${id}">+ ${t('add')}</button></h3>${l.length ? l.map(i => rowHTML(i)).join('') : empty()}</div>`;
  }).join('');
}
function emergencyView(id) {
  const p = member(id || S.me.id);
  const h = k => items('health').filter(i => i.kind === k && i.person_id === p.id);
  const block = (k, l) => `<div class="card"><small class="muted"><b>${t(k)}</b></small>${l.length ? l.map(i => `<div><b>${esc(i.title)}</b>${i.notes ? '<br>' + esc(i.notes) : ''}</div>`).join('') : '<div>—</div>'}</div>`;
  return `<div class="top">${back()}</div><div class="chips" style="margin-bottom:10px">${S.members.map(m => `<button class="chip ${m.id === p.id ? 'on' : ''}" data-emerg="${m.id}">${esc(short(m))}</button>`).join('')}</div>
    <div class="card" style="background:#C0392B;color:#fff;border:0"><small>${t('emergency_card')}</small><h1 style="margin:0">${esc(p.name)}</h1></div>
    ${block('kind_blood_group', h('blood_group'))}${block('kind_allergy', h('allergy'))}${block('kind_condition', h('condition'))}${block('kind_medicine', h('medicine'))}${block('kind_doctor', h('doctor'))}${block('kind_call_first', items('guide').filter(i => i.kind === 'call_first'))}`;
}
function galleryView() {
  const media = S.items.filter(i => i.attachment_path && !i.private).sort((a, b) => (b.due_date || b.created_at) > (a.due_date || a.created_at) ? 1 : -1);
  return `<div class="top">${back()}<h1>${t('gallery')}</h1><div class="spacer"></div><button class="btn" data-new="memories">+ ${t('add')}</button></div>
    <div class="gallery">${media.map(i => i.attachment_path.endsWith('.mov') ? `<span class="vid" style="background:var(--teal)" data-edit="${i.id}">▶</span>` : `<span data-file="${esc(i.attachment_path)}" data-cls="" class="vid" data-edit="${i.id}"></span>`).join('') || empty()}</div>`;
}

// ---------- sheets (editor, settings, help, customise) ----------
function openSheet(kind, data) { S.sheet = { kind, ...data }; renderSheet(); }
function closeSheet() { S.sheet = null; document.querySelector('.sheet')?.remove(); render(); }
function renderSheet() {
  document.querySelector('.sheet')?.remove();
  const sh = S.sheet; if (!sh) return;
  let html = '';
  if (sh.kind === 'edit') html = editorHTML(sh);
  if (sh.kind === 'settings') html = settingsHTML();
  if (sh.kind === 'help') html = helpHTML();
  if (sh.kind === 'customise') html = customiseHTML();
  const el = document.createElement('div');
  el.className = 'sheet'; el.setAttribute('role', 'dialog');
  el.innerHTML = `<div class="panel">${html}</div>`;
  el.addEventListener('click', e => { if (e.target === el) closeSheet(); });
  document.body.appendChild(el);
  fillMedia(el);
  if (sh.kind === 'edit' && sh.item) loadOpinions(sh.item.id);
}
function editorHTML(sh) {
  const sec = sh.sec, cfg = SECTIONS[sec], i = sh.item || {};
  const sel = (n, opts, v) => `<select name="${n}">${opts.map(([val, lab]) => `<option value="${esc(val)}" ${val === (v ?? '') ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
  const title = lockedNote(i) ? '' : (i.title || '');
  return `<form id="editor"><div class="top"><h1 style="font-size:1.2rem">${cfg.icon} ${t(sec)}</h1><div class="spacer"></div><button type="button" class="btn ghost small" data-act="close">${t('cancel')}</button></div>
    ${sec === 'habits' ? '' : `<label class="f">${t('title')}</label><input type="text" name="title" value="${esc(title)}" required>`}
    ${cfg.kinds.length ? `<label class="f">${t('kind')}</label>${sel('kind', cfg.kinds.map(k => [k, t('kind_' + k)]), i.kind || cfg.kinds[0])}` : ''}
    ${cfg.person ? `<label class="f">${t('person')}</label>${sel('person_id', [['', t('everyone')], ...S.members.map(m => [m.id, short(m)])], i.person_id ?? sh.forPerson ?? '')}` : ''}
    ${cfg.date ? `<label class="f">${t(cfg.date)}</label><input type="date" name="due_date" value="${esc(i.due_date || (['spending', 'habits'].includes(sec) ? todayStr() : ''))}">` : ''}
    ${cfg.time ? `<label class="f">${t('time')}</label><input type="time" name="remind_times" value="${esc(i.remind_times || '')}">` : ''}
    ${sec === 'rituals' || (sec === 'health') ? `<label class="f">${t('reminders')} (HH:MM, HH:MM)</label><input type="text" name="remind_times" value="${esc(i.remind_times || '')}" placeholder="08:00, 20:00">` : ''}
    ${cfg.amount ? `<label class="f">${t('amount')} (Rs)</label><input type="number" step="0.01" name="amount" value="${esc(i.amount ?? '')}">` : ''}
    ${cfg.qty ? `<label class="f">${sec === 'habits' ? t('value') : t('quantity')}</label><input type="number" step="0.1" name="quantity" value="${esc(i.quantity ?? '')}">` : ''}
    ${sec === 'stock' ? `<label class="f">${t('min_quantity')}</label><input type="number" step="0.1" name="min_quantity" value="${esc(i.min_quantity ?? '')}">` : ''}
    ${cfg.done ? `<label class="f"><input type="checkbox" name="done" ${i.done ? 'checked' : ''}> ${t(cfg.doneKey || 'done')}</label>` : ''}
    <label class="f">${t('notes')}</label><textarea name="notes" rows="4">${esc(lockedNote(i) ? '' : (i.notes || ''))}</textarea>
    <label class="f">${t('link')}</label><input type="url" name="link_url" value="${esc(i.link_url || '')}" placeholder="${t('link_hint')}">
    ${cfg.file ? `<label class="f">${t('add_photo')}</label><input type="file" name="file" accept="image/*,video/*">${i.attachment_path ? `<span data-file="${esc(i.attachment_path)}"></span>` : ''}` : ''}
    ${cfg.parentsWrite ? '' : `<label class="f"><input type="checkbox" name="private" ${i.private ? 'checked' : ''}> ${t('private_note')}</label>`}
    <p id="editerr" style="color:var(--danger)"></p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn">${t('save')}</button>
      ${i.id ? `<button type="button" class="btn ghost" data-wa-item="${i.id}">🟢 WhatsApp</button>${aiButtons(i.id)}<button type="button" class="btn danger" data-del="${i.id}">${t('delete')}</button>` : ''}</div>
    ${i.id && ['plans', 'aboutme', 'rules'].includes(sec) ? `<div class="card" style="margin-top:14px"><h3>${t('opinions')}</h3><div id="opinions"></div>
      <div style="display:flex;gap:6px"><input type="text" id="opin" placeholder="${t('my_opinion')}"><button type="button" class="btn" data-opin="${i.id}">➤</button></div>
      ${sec === 'rules' ? `<p><button type="button" class="btn sun" data-agree="${i.id}">${t('i_agree')}</button></p>` : ''}</div>` : ''}
    ${i.id && sec === 'events' ? `<div class="card" style="margin-top:14px"><h3>${t('rsvp')}</h3>${rsvpHTML(i)}</div>` : ''}
    ${lockedNote(i) ? `<p class="muted">🔒 ${t('private_note')} — open on the phone that wrote it.</p>` : ''}
  </form>`;
}
async function loadOpinions(id) {
  const box = document.getElementById('opinions'); if (!box) return;
  const list = await select('opinions', `item_id=eq.${id}&order=created_at.asc`).catch(() => []);
  box.innerHTML = list.filter(o => !o.body.startsWith('rsvp:') && o.body !== '👍').map(o => `<div class="row">${av(member(o.member_id), 26)}<div class="main"><b>${esc(short(member(o.member_id)))}</b><div>${esc(o.body)}</div></div></div>`).join('') || `<p class="muted">${t('no_opinions')}</p>`;
}
function settingsHTML() {
  return `<div class="top"><h1 style="font-size:1.2rem">⚙️ ${t('settings')}</h1><div class="spacer"></div><button class="btn ghost small" data-act="close">OK</button></div>
    <label class="f">${t('app_logo')}</label><div class="chips">${['bridge', 'family', 'gold', 'home'].map(l => `<button class="chip ${S.logo === l ? 'on' : ''}" data-logo="${l}" style="padding:3px"><img src="logo-${l}-192.png" width="56" style="border-radius:12px;display:block" alt="${l}"></button>`).join('')}</div>
    <label class="f">${t('language')}</label><div class="pill"><button class="${S.lang === 'en' ? 'on' : ''}" data-lang="en">English</button><button class="${S.lang === 'ta' ? 'on' : ''}" data-lang="ta">தமிழ்</button></div>
    ${isParent() ? `<h3>${t('members')}</h3>${S.members.map(m => `<form class="emailform row" data-id="${m.id}">${av(m, 30)}<div class="main"><b>${esc(m.name)}</b><input type="email" name="email" value="${esc(m.email || '')}" placeholder="${t('email')}"></div><button class="btn small">${t('save')}</button></form>`).join('')}
      <h3>${t('kid_mode')}</h3>${S.members.filter(m => m.role !== 'parent').map(m => `<label class="row"><input type="checkbox" data-kid="${m.id}" ${m.kid_mode ? 'checked' : ''}> ${esc(short(m))}</label>`).join('')}<p class="muted">${t('kid_mode_hint')}</p>` : ''}
    <p><button class="btn ghost" data-act="notify">🔔 Allow notifications</button></p>
    <p><button class="btn danger" data-act="signout">${t('sign_out')}</button></p>`;
}
function helpHTML() {
  return `<form id="helpform"><div class="top"><h1 style="font-size:1.2rem">🙋 ${t('ask_help')}</h1><div class="spacer"></div><button type="button" class="btn ghost small" data-act="close">${t('cancel')}</button></div>
    <label class="f">${t('help_who')}</label><select name="who" required>${S.members.filter(m => m.id !== S.me.id).map(m => `<option value="${m.id}">${esc(short(m))}</option>`).join('')}</select>
    <label class="f">${t('help_about')}</label><select name="topic">${['feelings', 'school', 'health', 'friends', 'money', 'family', 'other'].map(k => `<option value="${k}">${t('topic_' + k)}</option>`).join('')}</select>
    <label class="f">${t('help_more')}</label><textarea name="more" rows="3"></textarea>
    <p class="muted">${t('help_private')}</p><button class="btn">${t('send')}</button></form>`;
}
function customiseHTML() {
  const ws = myWidgets();
  return `<div class="top"><h1 style="font-size:1.2rem">🧩 ${t('customise')}</h1><div class="spacer"></div><button class="btn ghost small" data-act="close">OK</button></div>
    <h3>${t('on_home')}</h3>${ws.map((w, n) => `<div class="row"><span class="main">${t('w_' + w) === 'w_' + w ? t(w) : t('w_' + w)}</span><button class="btn small ghost" data-wup="${n}" aria-label="up">↑</button><button class="btn small ghost" data-wdown="${n}" aria-label="down">↓</button><button class="btn small danger" data-wdel="${w}">−</button></div>`).join('')}
    <h3>${t('add_widget')}</h3>${WIDGETS.filter(w => !ws.includes(w) && (isParent() || w !== 'money')).map(w => `<div class="row"><span class="main">${t('w_' + w) === 'w_' + w ? t(w) : t('w_' + w)}</span><button class="btn small" data-wadd="${w}">+</button></div>`).join('')}`;
}

// ---------- events ----------
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-tab],[data-lang],[data-act],[data-sec],[data-chat],[data-direct],[data-done],[data-edit],[data-new],[data-del],[data-pf],[data-person],[data-emerg],[data-mood],[data-vote],[data-rsvp],[data-seen],[data-reply],[data-ai],[data-ai-sec],[data-idea],[data-wa-item],[data-wa-sec],[data-togroc],[data-opin],[data-agree],[data-kid],[data-logo],[data-wadd],[data-wdel],[data-wup],[data-wdown]');
  if (!el) return;
  const d = el.dataset;
  try {
    if (d.tab) { S.tab = d.tab; S.view = null; S.openConv = null; closeSheetSilently(); }
    else if (d.lang) { S.lang = d.lang; ls.set('va3s.lang', d.lang); if (S.sheet) { render(); return; } }
    else if (d.act === 'back') { S.view = null; S.openConv = null; }
    else if (d.act === 'retry') return start();
    else if (d.act === 'signout') { closeSheetSilently(); return signOut(); }
    else if (d.act === 'toggle-create') { S.creating = !S.creating; S.info = ''; }
    else if (d.act === 'settings') return openSheet('settings');
    else if (d.act === 'help') return openSheet('help');
    else if (d.act === 'customise') return openSheet('customise');
    else if (d.act === 'close') return closeSheet();
    else if (d.act === 'emergency') S.view = { type: 'emergency' };
    else if (d.act === 'gallery') S.view = { type: 'gallery' };
    else if (d.act === 'games') S.view = { type: 'games' };
    else if (d.act === 'notify') { if ('Notification' in window) await Notification.requestPermission(); return; }
    else if (d.sec) { S.view = { type: 'section', sec: d.sec }; S.personFilter = ''; closeSheetSilently(); }
    else if (d.chat) { S.view = { type: 'chat', id: d.chat }; S.openConv = d.chat; }
    else if (d.direct) { const r = await rpc('direct_with', { other: d.direct }); await refresh(); S.tab = 'talk'; S.view = { type: 'chat', id: r.id }; S.openConv = r.id; }
    else if (d.done) { await toggleDone(d.done); return; }
    else if (d.edit) { const it = S.items.find(i => i.id === d.edit); if (it) return openSheet('edit', { sec: it.section, item: it }); return; }
    else if (d.new) return openSheet('edit', { sec: d.new, forPerson: d.for });
    else if (d.del) { if (!confirm(t('delete') + '?')) return; await del('items', d.del); await loadItems(); return closeSheet(); }
    else if (d.pf !== undefined) S.personFilter = d.pf;
    else if (d.person) S.view = { type: 'person', id: d.person };
    else if (d.emerg) S.view = { type: 'emergency', id: d.emerg };
    else if (d.mood) await setMood(d.mood);
    else if (d.vote) await toggleVote(d.vote);
    else if (d.rsvp) await setRSVP(d.rsvp, d.a);
    else if (d.seen) { S.unseen = S.unseen.filter(m => m.id !== d.seen); rpc('mark_message_seen', { mid: d.seen }); }
    else if (d.reply) { const m = S.unseen.find(x => x.id === d.reply); S.unseen = S.unseen.filter(x => x.id !== d.reply); rpc('mark_message_seen', { mid: d.reply }); S.tab = 'talk'; S.view = { type: 'chat', id: m.conversation_id }; S.openConv = m.conversation_id; }
    else if (d.ai) { const i = S.items.find(x => x.id === d.ai); return askAI(aiIntro() + 'About this:\n' + itemLine(i) + '\n\nGive kind, practical help with this.', d.app); }
    else if (d.aiSec) return askAI(sectionPrompt(d.aiSec), d.app);
    else if (d.idea) return askAI(aiIntro() + t(d.idea + '_q'), confirm('Claude? (Cancel = ChatGPT)') ? 'claude' : 'chatgpt');
    else if (d.waItem) { const i = S.items.find(x => x.id === d.waItem); return whatsapp([`*${i.title}*`, i.kind && t('kind_' + i.kind), i.due_date && '📅 ' + shortDate(i.due_date), i.amount != null && '💰 ' + money(i.amount), i.notes, i.link_url, '— VA3S'].filter(Boolean).join('\n')); }
    else if (d.waSec) return whatsapp(`*${t(d.waSec)}*\n` + items(d.waSec).filter(i => !i.done && !i.private).map(i => '• ' + i.title + (i.due_date ? ` (${shortDate(i.due_date)})` : '') + (i.amount != null ? ' ' + money(i.amount) : '')).join('\n') + '\n— VA3S');
    else if (d.togroc) { await insert('items', { section: 'groceries', title: d.togroc, created_by: S.me.id }); await loadItems(); }
    else if (d.opin) { const v = document.getElementById('opin').value.trim(); if (!v) return; await insert('opinions', { item_id: d.opin, member_id: S.me.id, body: v }); document.getElementById('opin').value = ''; return loadOpinions(d.opin); }
    else if (d.agree) { await insert('opinions', { item_id: d.agree, member_id: S.me.id, body: '✓ agreed' }); return loadOpinions(d.agree); }
    else if (d.logo) { S.logo = d.logo; ls.set('va3s.logo', d.logo); document.querySelector('link[rel=icon]').href = `logo-${d.logo}-192.png`; renderSheet(); render(); return; }
    else if (d.kid) { await update('members', d.kid, { kid_mode: el.checked }); S.members = await select('members', 'order=sort'); return; }
    else if (d.wadd || d.wdel || d.wup || d.wdown) {
      let ws = myWidgets();
      if (d.wadd) ws.push(d.wadd);
      if (d.wdel) ws = ws.filter(w => w !== d.wdel);
      if (d.wup && +d.wup > 0) { const n = +d.wup; [ws[n - 1], ws[n]] = [ws[n], ws[n - 1]]; }
      if (d.wdown && +d.wdown < ws.length - 1) { const n = +d.wdown; [ws[n + 1], ws[n]] = [ws[n], ws[n + 1]]; }
      ls.set(widgetKey(), ws); renderSheet(); render(); return;
    }
  } catch (err) { alert(err.message); }
  render();
});
function closeSheetSilently() { S.sheet = null; document.querySelector('.sheet')?.remove(); }

document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  try {
    if (f.id === 'signin') {
      const ok = await signIn(f.em.value.trim().toLowerCase(), f.pw.value, S.creating);
      if (!ok) { S.info = t('check_email'); S.creating = false; return render(); }
      return start();
    }
    if (f.id === 'editor') {
      const fd = new FormData(f), sh = S.sheet, cfg = SECTIONS[sh.sec];
      const d = { id: sh.item?.id, section: sh.sec, attachment_path: sh.item?.attachment_path };
      for (const k of ['title', 'kind', 'person_id', 'due_date', 'remind_times', 'amount', 'quantity', 'min_quantity', 'notes', 'link_url']) if (fd.has(k)) d[k] = fd.get(k);
      d.done = fd.get('done') === 'on'; d.private = fd.get('private') === 'on';
      if (sh.sec === 'habits') d.title = t('kind_' + (d.kind || 'sleep'));
      if (d.private) { d.title = 'enc1w:' + d.title; } // web private notes stay on this device's list only
      const file = fd.get('file');
      if (file && file.size > 45e6) { document.getElementById('editerr').textContent = t('video_too_big'); return; }
      f.querySelector('button.btn').disabled = true;
      await saveItem(d, file && file.size ? file : null);
      return closeSheet();
    }
    if (f.id === 'helpform') {
      const r = await rpc('direct_with', { other: f.who.value }); await refresh();
      let text = `${t('help_opener')} ${t('topic_' + f.topic.value)}.`; if (f.more.value.trim()) text += '\n\n' + f.more.value.trim(); text += '\n\n' + t('help_closing');
      await sendMessage(r.id, 'text', { text, important: true });
      closeSheetSilently(); S.tab = 'talk'; S.view = { type: 'chat', id: r.id }; S.openConv = r.id; return render();
    }
    if (f.classList.contains('emailform')) { await update('members', f.dataset.id, { email: f.email.value.trim().toLowerCase() || null }); S.members = await select('members', 'order=sort'); f.querySelector('button').textContent = t('saved'); return; }
    if (f.classList.contains('appreciate')) {
      await insert('items', { section: 'appreciation', kind: f.kind.value, person_id: f.to.value, title: f.text.value.trim(), created_by: S.me.id });
      await loadItems(); return render();
    }
    if (f.classList.contains('quick')) {
      const v = f.t.value.trim(); if (!v) return;
      const q = f.dataset.quick;
      const row = q === 'groceries' ? { section: 'groceries' } : { section: 'food', kind: q, person_id: q === 'request' ? S.me.id : null };
      await insert('items', { ...row, title: v, created_by: S.me.id }); await loadItems(); return render();
    }
    if (f.id === 'chatform') {
      const txt = $('#msgtext').value.trim(); if (!txt) return;
      $('#msgtext').value = '';
      await sendMessage(S.view.id, 'text', { text: txt, important: S.important });
      S.important = false; return fillChat();
    }
  } catch (err) { const box = document.getElementById('editerr') || document.getElementById('chaterr'); if (box) box.textContent = err.message; else alert(err.message); }
});

document.addEventListener('change', async e => {
  if (e.target.id === 'media') {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 45e6) return alert(t('video_too_big'));
    const isVid = file.type.startsWith('video');
    const data = isVid ? new Uint8Array(await file.arrayBuffer()) : await shrinkImage(file);
    const cap = $('#msgtext').value.trim(); $('#msgtext').value = '';
    try { await sendMessage(S.view.id, isVid ? 'video' : 'image', { text: cap || null, file: data, ext: isVid ? 'mov' : 'jpg', type: isVid ? 'video/quicktime' : 'image/jpeg' }); fillChat(); }
    catch (err) { alert(err.message); }
  }
  if (e.target.dataset?.kid) e.target.dispatchEvent(new Event('click', { bubbles: true }));
});

// Hold to record a voice message
let recorder, chunks = [], recStart = 0;
document.addEventListener('pointerdown', async e => {
  if (e.target.id === 'imp') { S.important = !S.important; e.target.style.background = S.important ? 'var(--sun)' : ''; return; }
  if (e.target.id !== 'rec') return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const type = MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : 'audio/webm';
    recorder = new MediaRecorder(stream, { mimeType: type }); chunks = []; recStart = Date.now();
    recorder.ondataavailable = ev => chunks.push(ev.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach(tr => tr.stop());
      const secs = Math.round((Date.now() - recStart) / 1000);
      if (secs < 1) return;
      const data = new Uint8Array(await new Blob(chunks).arrayBuffer());
      await sendMessage(S.view.id, 'voice', { file: data, ext: type === 'audio/mp4' ? 'm4a' : 'webm', type, seconds: secs }).catch(err => alert(err.message));
      fillChat();
    };
    recorder.start(); e.target.style.background = '#C0392B'; e.target.textContent = '⏺';
  } catch { alert(t('mic_denied')); }
});
document.addEventListener('pointerup', e => {
  if (recorder && recorder.state === 'recording') { recorder.stop(); const b = $('#rec'); if (b) { b.style.background = ''; b.textContent = '🎤'; } }
});

// Seen popup text (locked messages are opened here, not in the HTML string)
const popObs = new MutationObserver(async () => {
  const el = document.querySelector('[data-poptext]'); if (!el || el.dataset.filled) return;
  el.dataset.filled = '1'; const m = S.unseen[0]; if (m) el.textContent = (await textOf(m)).slice(0, 140);
});
popObs.observe(document.body, { childList: true, subtree: true });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
start();
