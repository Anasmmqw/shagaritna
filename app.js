import { CFG } from './config.js?v=7';
import { backend } from './store.js?v=7';
import { deriveKek, unwrapBytes, importRaw, encryptJSON, decryptJSON, b64 } from './crypto.js?v=7';
import { treeSVG, stageOf, nextMilestone } from './tree.js?v=7';
import * as V from './views.js?v=7';

const QUESTIONS = [
  'إيه أكتر حاجة حبيتها في يومك الأسبوع ده؟',
  'إيه الحاجة الصغيرة اللي نفسك نعملها مع بعض قريب؟',
  'إيه أكتر حاجة بتريّحك لما تكون معايا؟',
  'لو عندك يوم كامل فاضي، هتعمله إيه؟',
  'إيه حاجة اتعلمتها مني الفترة اللي فاتت؟',
  'إيه المكان اللي نفسك نسافرله أول ما نقدر؟',
  'إيه أكتر حاجة بتضحكك فيّ؟',
  'إيه حاجة نفسك أقولها لك أكتر؟'
];

let state = null;
let me = null; // 'anas' | 'fatma'
let roomKey = null;
let metaKey = null; // only on Anas's side
let rev = null;
let tab = 'home';
let sheetHTML = '';
let busy = false;
let pollTimer = null;

const app = document.getElementById('app');
const $ = sel => document.querySelector(sel);

function uid() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

function toast(msg, big) {
  const el = document.createElement('div');
  el.className = 'toast' + (big ? ' big' : '');
  el.textContent = msg;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => {
    el.classList.remove('in');
    setTimeout(() => el.remove(), 400);
  }, big ? 3200 : 2200);
}

/* ---------- session ---------- */

function saveSession(code, id, remember) {
  const payload = JSON.stringify({ code, id });
  try {
    if (remember) localStorage.setItem('shag.s', payload);
    else sessionStorage.setItem('shag.s', payload);
  } catch (e) {}
}

function readSession() {
  try {
    const raw = localStorage.getItem('shag.s') || sessionStorage.getItem('shag.s');
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function clearSession() {
  try {
    localStorage.removeItem('shag.s');
    sessionStorage.removeItem('shag.s');
  } catch (e) {}
}

/* ---------- unlock ---------- */

async function unlock(code) {
  const remote = await backend.read();
  if (!remote || !remote.fields.w) throw new Error('empty');
  let wraps;
  try {
    wraps = JSON.parse(remote.fields.w);
  } catch (e) {
    throw new Error('bad');
  }
  for (const slot of ['a', 'b']) {
    if (!wraps[slot]) continue;
    try {
      const kek = await deriveKek(code, b64.to(wraps[slot].s));
      const raw = await unwrapBytes(kek, wraps[slot].w);
      const payload = JSON.parse(new TextDecoder().decode(raw));
      roomKey = await importRaw(b64.to(payload.room));
      metaKey = payload.meta ? await importRaw(b64.to(payload.meta)) : null;
      me = slot === 'a' ? 'anas' : 'fatma';
      rev = remote.rev;
      state = await decryptState(remote.fields);
      state.t = remote.fields.t || 0;
      rolloverDeferrals(state);
      return true;
    } catch (e) {
      /* try next slot */
    }
  }
  return false;
}

async function decryptState(fields) {
  if (!fields.d) return freshState();
  const sealed = JSON.parse(fields.d);
  const st = await decryptJSON(roomKey, sealed);
  return normalize(st);
}

function freshState() {
  return { seq: 0, turn: null, items: {}, week: null, meta: { v: 1 } };
}

function currentMonthKey() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function rolloverDeferrals(st) {
  const cur = currentMonthKey();
  for (const it of Object.values(st.items)) {
    if (it.deferredTo && it.deferredTo <= cur) delete it.deferredTo;
  }
}

function normalize(st) {
  st.items = st.items || {};
  st.seq = st.seq || 0;
  st.turn = st.turn === undefined ? null : st.turn;
  return st;
}

/* ---------- private envelopes ---------- */

async function sealPrivate(obj) {
  if (!metaKey) return null;
  return encryptJSON(metaKey, obj);
}

const authorCache = new Map();

async function openPrivate(item) {
  if (!metaKey || !item.p) return null;
  const key = item.id + ':' + (item.p.c || '').slice(0, 12);
  if (authorCache.has(key)) return authorCache.get(key);
  try {
    const v = await decryptJSON(metaKey, item.p);
    authorCache.set(key, v);
    return v;
  } catch (e) {
    return null;
  }
}

/* ---------- mutations ---------- */

async function mutate(fn) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const remote = await backend.read();
    const base = remote ? await decryptState(remote.fields) : freshState();
    const next = fn(base);
    if (!next) return false;
    const sealed = await encryptJSON(roomKey, next);
    const fields = {
      w: remote ? remote.fields.w : '',
      d: JSON.stringify(sealed),
      v: (remote ? remote.fields.v : 0) + 1,
      t: Date.now()
    };
    const res = await backend.write(fields, remote ? remote.rev : undefined);
    if (res.ok) {
      next.t = fields.t;
      state = next;
      rev = res.rev;
      render();
      return true;
    }
  }
  toast('مش عارف أحفظ دلوقتي، جرّب تاني');
  return false;
}

function activeItem(st) {
  return Object.values(st.items).find(i => i.status === 'active') || null;
}

function promote(st) {
  if (activeItem(st)) return;
  const cands = Object.values(st.items)
    .filter(i => i.kind === 'problem' && i.status === 'queued' && !i.deferredTo)
    .sort((a, b) => a.order - b.order);
  const next = cands.find(i => st.turn === null || st.turn === undefined || i.lane === st.turn) || null;
  if (next) {
    next.status = 'active';
    st.turn = 1 - next.lane;
  }
}

const myLane = () => (me === 'anas' ? 0 : 1);

async function addDrop(kind, text) {
  const privateBy = await sealPrivate({ by: me });
  return mutate(st => {
    const id = uid();
    const isProblem = kind === 'problem';
    const item = {
      id,
      kind,
      text: text.trim().slice(0, 600),
      created: Date.now(),
      order: st.seq++,
      status: isProblem ? 'queued' : 'resolved',
      lane: myLane(),
      p: privateBy
    };
    if (!isProblem) {
      item.resolvedAt = Date.now();
      item.note = '';
    } else if (!activeItem(st) && (st.turn === null || st.turn === undefined || st.turn === myLane())) {
      item.status = 'active';
      st.turn = 1 - myLane();
    }
    st.items[id] = item;
    if (isProblem) promote(st);
    return st;
  });
}

async function resolveDrop(id, note) {
  const privateBy = await sealPrivate({ by: me, resolvedBy: me });
  return mutate(st => {
    const it = st.items[id];
    if (!it) return null;
    it.status = 'resolved';
    it.resolvedAt = Date.now();
    it.note = (note || '').trim().slice(0, 300);
    it.rl = myLane(); // resolver lane: opaque, only names are private
    if (privateBy && it.p) it.p2 = privateBy; // resolver identity, encrypted
    promote(st);
    return st;
  });
}

async function deferDrop(id) {
  return mutate(st => {
    const it = st.items[id];
    if (!it) return null;
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    it.deferredTo = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    it.status = 'queued';
    promote(st);
    return st;
  });
}

async function answerWeek(text) {
  return mutate(st => {
    if (!st.week) return null;
    st.week.answers = st.week.answers || {};
    st.week.answers[me] = { t: text.trim().slice(0, 200), at: Date.now() };
    return st;
  });
}

/* ---------- derived view data ---------- */

function weekKeyNow() {
  const d = new Date();
  const start = new Date(d.getFullYear(), 0, 1);
  const week = Math.floor((d - start) / 604800000);
  return d.getFullYear() + '-W' + week;
}

async function buildCtx() {
  const items = Object.values(state.items);
  const active = items.find(i => i.status === 'active') || null;
  const resolved = items.filter(i => i.status === 'resolved');
  const growth =
    resolved.filter(i => i.kind === 'problem').length + resolved.filter(i => i.kind === 'good').length * 0.5;

  const authors = new Map();
  if (metaKey) {
    const laneName = l => (l === 0 ? 'anas' : l === 1 ? 'fatma' : null);
    for (const it of items) {
      let by = null;
      let resolvedBy = null;
      const a = await openPrivate(it);
      if (a) by = a.by || null;
      if (it.p2) {
        try {
          resolvedBy = (await decryptJSON(metaKey, it.p2)).resolvedBy || null;
        } catch (e) {}
      }
      // lanes are public ordering ids; only the owner's key turns them into names
      if (!by) by = laneName(it.lane);
      if (!resolvedBy) resolvedBy = laneName(it.rl);
      if (by || resolvedBy) authors.set(it.id, { by, resolvedBy });
    }
  }

  return {
    cfg: { ...CFG, features: { ...CFG.features, ...(state.flags || {}) } },
    state,
    me,
    isOwner: !!metaKey,
    active,
    resolved,
    allItems: items,
    growth,
    leafCount: resolved.length,
    stage: stageOf(growth),
    tree: treeSVG(growth, resolved.length, {
      blossoms: resolved.filter(i => i.note).length
    }),
    queueCount: items.filter(i => i.kind === 'problem' && i.status === 'queued').length,
    week: state.week,
    myTurn: state.turn === null || state.turn === undefined || state.turn === myLane(),
    authorOf: it => (authors.get(it.id) || {}).by || null,
    resolvedByOf: it => (authors.get(it.id) || {}).resolvedBy || null
  };
}

/* ---------- render ---------- */

async function render() {
  if (!state || !me) {
    app.innerHTML = V.gate(false) + (sheetHTML || '');
    bindGate();
    return;
  }
  const ctx = await buildCtx();
  ctxCache = ctx;
  let html;
  if (tab === 'resolved') html = V.resolvedList(ctx);
  else if (tab === 'seasons') html = V.seasonsList(ctx);
  else html = V.home(ctx);
  app.innerHTML = html + (sheetHTML || '');
}

function bindGate() {
  const form = $('#gate-form');
  if (!form) return;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const code = $('#gate-code').value;
    if (!code) return;
    const btn = form.querySelector('button');
    btn.disabled = true;
    btn.textContent = '...';
    try {
      const ok = await unlock(code);
      if (!ok) {
        app.innerHTML = V.gate(true);
        bindGate();
        return;
      }
      saveSession(code, me, $('#gate-remember') ? $('#gate-remember').checked : true);
      ensureWeek();
      startPolling();
      await render();
    } catch (err) {
      app.innerHTML = V.gate(true);
      bindGate();
    }
  });
}

function ensureWeek() {
  const key = weekKeyNow();
  if (state.week && state.week.key === key) return;
  mutate(st => {
    if (st.week && st.week.key === key) return null;
    const n = parseInt(key.split('W')[1], 10) || 0;
    st.week = { key, q: QUESTIONS[n % QUESTIONS.length], answers: {} };
    return st;
  });
}

/* ---------- sheets ---------- */

async function openCompose(kind) {
  sheetHTML = V.sheet(`
    <h3 class="sheet-title">${kind === 'good' ? 'حاجة حلوة عملها' : 'نقطة جديدة'}</h3>
    <p class="sheet-sub">${kind === 'good' ? 'اكتب حاجة حلوة حصلت من الطرف التاني. هتسقي الشجرة على طول.' : 'اكتب اللي مضايقك في سطرين. القطرة تفضل مقفولة لحد ما تتحل.'}</p>
    <form id="compose-form">
      <textarea id="compose-text" maxlength="600" rows="4" placeholder="${kind === 'good' ? 'مثلاً: فضل يستحملني وأنا متوتر' : 'مثلاً: بحس إننا مش بنتكلم في اليوم غير عن الشغل'}" required></textarea>
      <button class="btn primary wide" type="submit">${kind === 'good' ? 'اروي الشجرة' : 'حطها في الطابور'}</button>
    </form>`);
  await render();
  const form = $('#compose-form');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const text = $('#compose-text').value.trim();
    if (!text || busy) return;
    busy = true;
    sheetHTML = '';
    const before = state;
    await addDrop(kind, text);
    busy = false;
    if (kind === 'good') toast('شكراً 🌿 الشجرة شربت');
    else toast('دخلت الطابور 💧');
    celebrateIfNeeded(before);
  });
}

async function openResolve(id) {
  sheetHTML = V.sheet(`
    <h3 class="sheet-title">اتحلت خلاص؟</h3>
    <p class="sheet-sub">لو حابب، اكتب كلمة صغيرة توصل للطرف التاني مع الماية. مش شرط.</p>
    <form id="resolve-form">
      <textarea id="resolve-note" maxlength="300" rows="3" placeholder="كلمة صغيرة (اختياري)"></textarea>
      <button class="btn primary wide" type="submit">افتح القطرة واسقي الشجرة 💧</button>
      <button class="btn ghost wide" type="button" data-act="close-sheet">لسه</button>
    </form>`);
  await render();
  const form = $('#resolve-form');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    const note = $('#resolve-note').value;
    sheetHTML = '';
    const before = state;
    await resolveDrop(id, note);
    busy = false;
    toast('اتحلت ✨ الشجرة كبرت');
    celebrateIfNeeded(before);
  });
}

function celebrateIfNeeded(before) {
  if (!CFG.features.milestones) return;
  const growthOf = st => {
    const r = Object.values(st.items).filter(i => i.status === 'resolved');
    return r.filter(i => i.kind === 'problem').length + r.filter(i => i.kind === 'good').length * 0.5;
  };
  const g0 = growthOf(before);
  const g1 = growthOf(state);
  const crossed = [1, 3, 6, 10, 16].find(m => g0 < m && g1 >= m);
  if (crossed) {
    const stage = stageOf(crossed);
    setTimeout(() => toast(`🌱 الشجرة بقت ${stage.name}`, true), 600);
  }
}

/* ---------- events ---------- */

let taps = 0;
let tapTimer = null;

function countTap() {
  taps++;
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => {
    taps = 0;
  }, 6000);
  if (taps >= 30) {
    taps = 0;
    clearTimeout(tapTimer);
    if (metaKey && state) {
      sheetHTML = V.sheet(V.dashboard({ ...ctxCache, isOwner: true }), 'dash-sheet');
      render();
    }
  }
}

let ctxCache = null;

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');
  if (!el) {
    const onEmpty = !e.target.closest('button, input, textarea, a, .drop-card, .week-card, .nav, .sheet, .queue');
    if (onEmpty) countTap();
    return;
  }
  const act = el.getAttribute('data-act');
  if (act === 'close-sheet') {
    if (e.target.closest('[data-stop]') && el.classList.contains('sheet-backdrop')) return;
    sheetHTML = '';
    render();
    return;
  }
  if (act === 'tab') {
    tab = el.getAttribute('data-tab');
    await render();
    return;
  }
  if (act === 'compose') {
    if (el.disabled) return;
    await openCompose(el.getAttribute('data-kind') || 'problem');
    return;
  }
  if (act === 'resolve') {
    await openResolve(el.getAttribute('data-id'));
    return;
  }
  if (act === 'defer') {
    if (busy) return;
    busy = true;
    await deferDrop(el.getAttribute('data-id'));
    busy = false;
    toast('أجّلناها للشهر الجاي 🤍');
    return;
  }
  if (act === 'flag') {
    const f = el.getAttribute('data-flag');
    await mutate(st => {
      st.flags = st.flags || {};
      st.flags[f] = !(st.flags[f] === undefined ? CFG.features[f] : st.flags[f]);
      return st;
    });
    sheetHTML = V.sheet(V.dashboard(await buildCtx()), 'dash-sheet');
    await render();
    return;
  }
  if (act === 'logout') {
    clearSession();
    stopPolling();
    state = null;
    me = null;
    roomKey = null;
    metaKey = null;
    render();
  }
});

document.addEventListener('submit', async e => {
  e.preventDefault(); // never let a form navigate away, even if a handler failed
  if (e.target.id === 'week-form') {
    const v = $('#week-input').value.trim();
    if (!v) return;
    await answerWeek(v);
  }
});

/* ---------- polling ---------- */

function startPolling() {
  stopPolling();
  pollTimer = setInterval(async () => {
    if (document.hidden || !state) return;
    try {
      const remote = await backend.read();
      if (!remote) return;
      if ((remote.fields.t || 0) > (state.t || 0)) {
        const st = await decryptState(remote.fields);
        st.t = remote.fields.t;
        state = st;
        rev = remote.rev;
        render();
      }
    } catch (err) {}
  }, 12000);
}

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
}

/* ---------- boot ---------- */

(async function boot() {
  const saved = readSession();
  if (saved) {
    try {
      const ok = await unlock(saved.code);
      if (ok) {
        ensureWeek();
        startPolling();
        await render();
        return;
      }
    } catch (e) {}
    clearSession();
  }
  render();
})();
