// Shared-state backend. Two interchangeable drivers, both are a single
// JSON document with optimistic concurrency:
//   firestore : Firebase Firestore REST (free Spark plan)
//   http      : any tiny GET/PUT endpoint (Workers/Deno/...) with a rev field
import { CFG } from './config.js?v=6';

const doc = { w: '', d: '', v: 0, t: 0 };

function fsBase() {
  const { projectId, docPath } = CFG.firebase;
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${docPath}`;
}

async function firestoreFetch() {
  const r = await fetch(`${fsBase()}?key=${CFG.firebase.apiKey}`, { cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('read failed: ' + r.status);
  const j = await r.json();
  const f = j.fields || {};
  return {
    fields: {
      w: f.w ? f.w.stringValue || '' : '',
      d: f.d ? f.d.stringValue || '' : '',
      v: f.v ? Number(f.v.integerValue || 0) : 0,
      t: f.t ? Number(f.t.integerValue || 0) : 0
    },
    rev: j.updateTime
  };
}

async function firestorePut(fields, rev) {
  const url =
    `${fsBase()}?key=${CFG.firebase.apiKey}` +
    `&currentDocument.updateTime=${encodeURIComponent(rev)}` +
    `&updateMask.fieldPaths=d&updateMask.fieldPaths=v&updateMask.fieldPaths=t`;
  const body = {
    fields: {
      d: { stringValue: fields.d },
      v: { integerValue: String(fields.v) },
      t: { integerValue: String(fields.t) }
    }
  };
  const r = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (r.status === 400 || r.status === 409 || r.status === 412) return { ok: false, conflict: true };
  if (!r.ok) throw new Error('write failed: ' + r.status);
  const j = await r.json();
  return { ok: true, rev: j.updateTime };
}

async function httpFetch() {
  const r = await fetch(CFG.http.url, { cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('read failed: ' + r.status);
  const j = await r.json();
  if (!j || !j.d) return null;
  return { fields: { w: j.w || '', d: j.d, v: Number(j.v || 0), t: Number(j.t || 0) }, rev: String(j.rev || '') };
}

async function httpPut(fields, rev) {
  const r = await fetch(CFG.http.url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...fields, rev })
  });
  if (r.status === 409) return { ok: false, conflict: true };
  if (!r.ok) throw new Error('write failed: ' + r.status);
  const j = await r.json().catch(() => ({}));
  return { ok: true, rev: String(j.rev || '') };
}

const MOCK = 'shag.mock.doc';

function mockRead() {
  try {
    const raw = localStorage.getItem(MOCK);
    if (!raw) return null;
    const j = JSON.parse(raw);
    return { fields: { w: j.w || '', d: j.d || '', v: j.v || 0, t: j.t || 0 }, rev: String(j.rev || '0') };
  } catch (e) {
    return null;
  }
}

function mockWrite(fields, rev) {
  const cur = mockRead();
  const curRev = cur ? cur.rev : '0';
  if (rev !== undefined && String(rev) !== curRev) return { ok: false, conflict: true };
  const next = { ...fields, rev: String(Number(curRev) + 1) };
  localStorage.setItem(MOCK, JSON.stringify(next));
  return { ok: true, rev: next.rev };
}

export const backend = {
  kind: CFG.backend,
  async read() {
    if (CFG.backend === 'mock') return mockRead();
    return CFG.backend === 'firestore' ? firestoreFetch() : httpFetch();
  },
  async write(fields, rev) {
    if (CFG.backend === 'mock') return mockWrite(fields, rev);
    return CFG.backend === 'firestore' ? firestorePut(fields, rev) : httpPut(fields, rev);
  }
};

export { doc };
