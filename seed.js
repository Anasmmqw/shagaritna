// One-time setup: makes the two passcodes, wraps the room key with each,
// and produces the first (empty) encrypted document.
//   node seed.js            -> prints passcodes, writes /tmp/seed.json
import { webcrypto } from 'node:crypto';
import { writeFileSync } from 'node:fs';
if (!globalThis.crypto) globalThis.crypto = webcrypto;

const { deriveKek, wrapBytes, importRaw, encryptJSON, b64, rand } = await import('./crypto.js');

const WORDS = [
  'ward', 'bahr', 'tuta', 'nada', 'qalb', 'nour', 'sama', 'hob', 'sabr', 'hana',
  'zahr', 'tayr', 'qamar', 'shams', 'matar', 'ruh', 'amal', 'sala', 'hilm', 'wafa',
  'yasmin', 'layl', 'fajr', 'nahla', 'ghaim', 'rimal', 'sana', 'kitab', 'bostan', 'lulu'
];

function pick(n, used) {
  const out = [];
  while (out.length < n) {
    const w = WORDS[Math.floor(Math.random() * WORDS.length)];
    if (!used.has(w)) {
      used.add(w);
      out.push(w);
    }
  }
  return out;
}

function makePass() {
  const used = new Set();
  const words = pick(4, used);
  const digits = String(Math.floor(10 + Math.random() * 89));
  return words.join('-') + '-' + digits;
}

const passA = makePass();
const passB = makePass();

const room = rand(32);
const meta = rand(32);

const saltA = rand(16);
const saltB = rand(16);
const kekA = await deriveKek(passA, saltA);
const kekB = await deriveKek(passB, saltB);

const payloadA = JSON.stringify({ room: b64.from(room), meta: b64.from(meta) });
const payloadB = JSON.stringify({ room: b64.from(room) });

const wraps = {
  a: { s: b64.from(saltA), w: await wrapBytes(kekA, new TextEncoder().encode(payloadA)) },
  b: { s: b64.from(saltB), w: await wrapBytes(kekB, new TextEncoder().encode(payloadB)) }
};

const roomKey = await importRaw(room);
const state = { seq: 0, turn: null, items: {}, week: null, meta: { v: 1 }, t: Date.now() };
const sealed = await encryptJSON(roomKey, state);

const doc = {
  w: JSON.stringify(wraps),
  d: JSON.stringify(sealed),
  v: 1,
  t: Date.now()
};

writeFileSync('/tmp/seed.json', JSON.stringify(doc, null, 2));

// self-check: each passcode unlocks the same room key, only A gets meta
for (const [slot, pass] of [['a', passA], ['b', passB]]) {
  const kek = await deriveKek(pass, b64.to(wraps[slot].s));
  const raw = new Uint8Array(await webcrypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64.to(wraps[slot].w.i) },
    kek,
    b64.to(wraps[slot].w.c)
  ));
  const p = JSON.parse(new TextDecoder().decode(raw));
  const okRoom = b64.to(p.room).every((x, i) => x === room[i]);
  console.log(`slot ${slot}: room ok=${okRoom} meta=${!!p.meta}`);
}

console.log('\nANAS_PASS=' + passA);
console.log('FATMA_PASS=' + passB);
