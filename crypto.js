// Crypto helpers for Shagaritna. All encryption happens in the browser.
const enc = new TextEncoder();
const dec = new TextDecoder();

export const b64 = {
  from(buf) {
    const b = new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  },
  to(str) {
    const bin = atob(str);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
};

export function rand(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

// A passcode becomes a key-encryption-key. 600k PBKDF2 rounds makes an
// offline guess against the stored blob cost about half a second each.
export async function deriveKek(passcode, salt, iterations = 600000) {
  const material = enc.encode(passcode.normalize('NFKC').trim().toLowerCase());
  const base = await crypto.subtle.importKey('raw', material, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function importRaw(raw) {
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt'
  ]);
}

export async function wrapBytes(kek, rawBytes) {
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, rawBytes);
  return { i: b64.from(iv), c: b64.from(ct) };
}

export async function unwrapBytes(kek, wrapped) {
  const iv = b64.to(wrapped.i);
  const ct = b64.to(wrapped.c);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, kek, ct));
}

export async function encryptJSON(key, obj) {
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
  return { i: b64.from(iv), c: b64.from(ct) };
}

export async function decryptJSON(key, sealed) {
  const iv = b64.to(sealed.i);
  const ct = b64.to(sealed.c);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return JSON.parse(dec.decode(pt));
}
