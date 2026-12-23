// Pure render functions. Everything the user sees is built here.
const MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
];

export function monthKey(ms) {
  const d = new Date(ms);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

export function monthName(key) {
  const [y, m] = key.split('-').map(Number);
  return MONTHS[m - 1] + ' ' + y;
}

export function fmtDate(ms) {
  const d = new Date(ms);
  return d.getDate() + ' ' + MONTHS[d.getMonth()];
}

export const NAME = { anas: 'أنس', fatma: 'فاطمة' };

export function gate(error) {
  return `
  <div class="gate">
    <div class="gate-sky"><span class="d d1"></span><span class="d d2"></span><span class="d d3"></span></div>
    <div class="gate-inner">
      <div class="gate-logo">🌱</div>
      <h1 class="gate-title">شجرتنا</h1>
      <p class="gate-sub">كل حاجة بنحلها بتسقي الشجرة</p>
      <form id="gate-form" class="gate-form" autocomplete="off">
        <input id="gate-code" type="password" inputmode="text" autocapitalize="none" spellcheck="false"
               placeholder="اكتب الكود بتاعك" aria-label="الكود" />
        <button type="submit" class="btn primary">افتح</button>
      </form>
      <p class="gate-error" id="gate-error">${error ? 'الكود مش مظبوط، جرّب تاني' : ''}</p>
      <label class="gate-remember"><input type="checkbox" id="gate-remember" checked> افتكرني على الجهاز ده</label>
    </div>
  </div>`;
}

function chip(text, cls = '') {
  return `<span class="chip ${cls}">${text}</span>`;
}

export function home(ctx) {
  const { state, me, isOwner, active, queueCount, growth, stage, tab } = ctx;
  const now = Date.now();
  const season = monthName(monthKey(now));
  const myTurn = ctx.myTurn;
  const leaves = ctx.leafCount;

  let activeBlock = '';
  if (active) {
    const author = isOwner ? `<div class="who">من عند ${NAME[ctx.authorOf(active)] || 'حد'}</div>` : '';
    activeBlock = `
      <div class="drop-card" data-id="${active.id}">
        <div class="drop-card-top">
          <span class="drop-dot"></span>
          <span class="drop-label">النقطة اللي شغالة</span>
          ${chip(fmtDate(active.created), 'ghost')}
        </div>
        ${author}
        <p class="drop-text">${esc(active.text)}</p>
        <div class="drop-actions">
          <button class="btn primary" data-act="resolve" data-id="${active.id}">اتحلت ✨</button>
          ${ctx.cfg.features.defer ? `<button class="btn quiet" data-act="defer" data-id="${active.id}">أجّلها للشهر الجاي</button>` : ''}
        </div>
      </div>`;
  } else {
    activeBlock = myTurn
      ? `<div class="drop-card empty">
           <div class="drop-card-top"><span class="drop-dot"></span><span class="drop-label">دورك</span></div>
           <p class="drop-text muted">مفيش نقطة شغالة دلوقتي. اكتب اللي مضايقك وخلّي الشجرة تشرب.</p>
           <div class="drop-actions"><button class="btn primary" data-act="compose" data-kind="problem">اكتب نقطة</button></div>
         </div>`
      : `<div class="drop-card empty">
           <div class="drop-card-top"><span class="drop-dot"></span><span class="drop-label">مستنية</span></div>
           <p class="drop-text muted">الشجرة مستنية نقطة من الطرف التاني. لو عندك حاجة، اكتبها وهتستنى دورها في الطابور.</p>
           <div class="drop-actions"><button class="btn soft" data-act="compose" data-kind="problem">اكتب نقطة تستنى دورها</button></div>
         </div>`;
  }

  const queueBlock = queueCount
    ? `<div class="queue">
         <div class="queue-title">في الطابور</div>
         <div class="queue-dots">${'<span class="qdot"></span>'.repeat(Math.min(queueCount, 8))}</div>
         <div class="queue-note">${queueCount} نقطة مقفولة مستنية دورها</div>
       </div>`
    : '';

  const weekBlock = ctx.cfg.features.weekly && ctx.week ? weekCard(ctx) : '';

  return `
  <header class="top">
    <div class="top-right">
      <div class="brand">شجرتنا</div>
      <div class="season">${season}</div>
    </div>
    <div class="top-left">
      ${chip(NAME[me], 'me')}
      <button class="icon-btn" data-act="logout" aria-label="خروج">خروج</button>
    </div>
  </header>
  <main class="screen">
    <div class="tree-wrap">
      ${ctx.tree}
      <div class="tree-stage">${stage.name}</div>
    </div>
    <div class="growth-line"><span>${growthText(growth)}</span></div>
    ${weekBlock}
    ${activeBlock}
    ${queueBlock}
    <div class="quick">
      ${ctx.cfg.features.good ? `<button class="btn soft" data-act="compose" data-kind="good">🌿 حاجة حلوة</button>` : ''}
      ${!ctx.myTurn && active ? `<button class="btn ghost" data-act="compose" data-kind="problem">💧 نقطة في الطابور</button>` : ''}
    </div>
  </main>
  ${nav(tab)}`;
}

function growthText(growth) {
  const n = Math.round(growth * 2) / 2;
  if (n <= 0) return 'لسه في الأول، أول نقطة هتطلع برعم';
  return `${fmtNum(n)} سقاية في الشجرة`;
}

function fmtNum(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function weekCard(ctx) {
  const { state, me } = ctx;
  const w = state.week || {};
  const mine = w.answers && w.answers[me];
  const theirs = w.answers && w.answers[me === 'anas' ? 'fatma' : 'anas'];
  return `
  <div class="week-card">
    <div class="week-head"><span class="week-tag">سؤال الأسبوع</span></div>
    <p class="week-q">${esc(w.q || '')}</p>
    ${mine
      ? `<div class="week-answer mine">${esc(mine.t)}</div>
         ${theirs ? `<div class="week-answer theirs">${esc(theirs.t)}</div>` : `<div class="week-answer wait">مستني إجابة الطرف التاني</div>`}`
      : `<form class="week-form" id="week-form"><input id="week-input" maxlength="140" placeholder="اكتب إجابتك في سطر" aria-label="إجابة سؤال الأسبوع"><button class="btn small" type="submit">ابعتها</button></form>`}
  </div>`;
}

export function resolvedList(ctx) {
  const items = ctx.resolved;
  if (!items.length) {
    return `<main class="screen list-screen"><div class="empty-state">لسه مفيش حاجة اتحلت.<br>أول نقطة تتحل هتلاقيها هنا، والشجرة هتكبر.</div></main>${nav('resolved')}`;
  }
  const rows = items
    .sort((a, b) => (b.resolvedAt || 0) - (a.resolvedAt || 0))
    .map(it => {
      const by = ctx.isOwner ? `<div class="resolved-who">كتبها ${NAME[ctx.authorOf(it)] || 'حد'} · حلها ${NAME[ctx.resolvedByOf(it)] || 'حد'}</div>` : '';
      return `<div class="resolved-card ${it.kind === 'good' ? 'good' : ''}">
        <div class="resolved-top">
          <span class="resolved-kind">${it.kind === 'good' ? '🌿 حاجة حلوة' : '💧 نقطة'}</span>
          <span class="resolved-date">${fmtDate(it.resolvedAt || it.created)}</span>
        </div>
        <p class="resolved-text">${esc(it.text)}</p>
        ${it.note ? `<div class="resolved-note">“${esc(it.note)}”</div>` : ''}
        ${by}
      </div>`;
    })
    .join('');
  return `<main class="screen list-screen"><h2 class="screen-title">اللي اتحل</h2>${rows}</main>${nav('resolved')}`;
}

export function seasonsList(ctx) {
  const groups = {};
  for (const it of ctx.allItems) {
    if (it.status !== 'resolved' && !it.deferredTo) continue;
    const k = monthKey(it.resolvedAt || it.created);
    groups[k] = groups[k] || { resolved: 0, good: 0, closed: 0 };
    if (it.status === 'resolved') {
      if (it.kind === 'good') groups[k].good++;
      else groups[k].resolved++;
    } else groups[k].closed++;
  }
  const keys = Object.keys(groups).sort().reverse();
  const cards = keys
    .map(k => {
      const g = groups[k];
      return `<div class="season-card">
        <div class="season-name">${monthName(k)}</div>
        <div class="season-stats">
          <div><b>${g.resolved}</b><span>اتحل</span></div>
          <div><b>${g.good}</b><span>حلو</span></div>
          <div><b>${g.closed}</b><span>مقفول</span></div>
        </div>
      </div>`;
    })
    .join('');
  return `<main class="screen list-screen"><h2 class="screen-title">المواسم</h2>
    ${cards || '<div class="empty-state">لسه الموسم الأول. كل شهر هيتسجل هنا لوحده.</div>'}
  </main>${nav('seasons')}`;
}

export function nav(tab) {
  const t = (id, label) =>
    `<button class="nav-btn ${tab === id ? 'on' : ''}" data-act="tab" data-tab="${id}">${label}</button>`;
  return `<nav class="nav">${t('home', 'الشجرة')}${t('resolved', 'اللي اتحل')}${t('seasons', 'المواسم')}</nav>`;
}

export function sheet(inner, cls = '') {
  return `<div class="sheet-backdrop" data-act="close-sheet"><div class="sheet ${cls}" data-stop="1">${inner}</div></div>`;
}

export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const FLAGS = [
  ['good', 'النقط الحلوة'],
  ['defer', 'تأجيل نقطة للشهر الجاي'],
  ['weekly', 'سؤال الأسبوع'],
  ['seasons', 'المواسم'],
  ['milestones', 'احتفال المراحل']
];

export function dashboard(ctx) {
  const { state, cfg } = ctx;
  const items = Object.values(state.items || {});
  const active = items.find(i => i.status === 'active');
  const queued = items
    .filter(i => i.kind === 'problem' && i.status === 'queued')
    .sort((a, b) => a.order - b.order);
  const resolved = items
    .filter(i => i.status === 'resolved')
    .sort((a, b) => (b.resolvedAt || 0) - (a.resolvedAt || 0));
  const turnName =
    state.turn === null || state.turn === undefined ? 'محدش لسه' : state.turn === 0 ? 'أنس' : 'فاطمة';
  const who = it => NAME[ctx.authorOf(it)] || 'مش معروف';

  const row = (it, extra) => `
    <div class="dash-row">
      <div class="dash-row-top">
        <span class="dash-who">${who(it)}</span>
        <span class="dash-date">${fmtDate(it.resolvedAt || it.created)}</span>
      </div>
      <p class="dash-text">${esc(it.text)}</p>
      ${it.note ? `<div class="dash-note">“${esc(it.note)}”</div>` : ''}
      ${extra || ''}
    </div>`;

  return `
  <div class="dash">
    <div class="dash-head">
      <h2>لوحة التحكم</h2>
      <button class="icon-btn" data-act="close-sheet">قفل</button>
    </div>
    <div class="dash-stat"><span>الدور على</span><b>${turnName}</b></div>

    <h3 class="dash-h">النقطة الشغالة</h3>
    ${active ? row(active, `<div class="dash-meta">حلها: ${ctx.resolvedByOf(active) ? NAME[ctx.resolvedByOf(active)] : '—'}</div>`) : '<p class="dash-empty">مفيش</p>'}

    <h3 class="dash-h">الطابور (${queued.length})</h3>
    ${queued.length ? queued.map(it => row(it, it.deferredTo ? `<div class="dash-meta">مأجلة لشهر ${it.deferredTo}</div>` : '')).join('') : '<p class="dash-empty">مفيش</p>'}

    <h3 class="dash-h">اللي اتحل (${resolved.length})</h3>
    ${resolved.length ? resolved.map(it => row(it, `<div class="dash-meta">كتبها ${who(it)} · حلها ${ctx.resolvedByOf(it) ? NAME[ctx.resolvedByOf(it)] : '—'}</div>`)).join('') : '<p class="dash-empty">مفيش</p>'}

    <h3 class="dash-h">المفاتيح</h3>
    <div class="dash-flags">
      ${FLAGS.map(([k, label]) => `
        <button class="dash-flag ${cfg.features[k] ? 'on' : 'off'}" data-act="flag" data-flag="${k}">
          <span>${label}</span><span class="sw">${cfg.features[k] ? 'شغال' : 'مقفول'}</span>
        </button>`).join('')}
    </div>
  </div>`;
}
