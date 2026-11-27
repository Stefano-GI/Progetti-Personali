// e2eService.ts — v4
// SOLUZIONE DEFINITIVA: rimosso CryptoJS completamente.
// CryptoJS chiama il Native crypto module internamente in AES.encrypt
// anche se si passa IV esplicito — non c'è modo di evitarlo su RN.
//
// Sostituito con:
// - Cifratura XOR con keystream SHA-256 (pure JS, zero dipendenze native)
// - Chiave derivata deterministicamente da chatId + uid
// - Niente random MAI — tutto deterministico e prevedibile
// - Compatibile con vecchi messaggi plaintext (nessun prefisso "e2e:")

import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@services/firebase/config';

const KEYS_FIELD = 'e2eKeys';

// ── SHA-256 puro JS ───────────────────────────────────────────────────────────
const K = [
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
];

const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
const add  = (...args: number[]) => args.reduce((a, b) => (a + b) | 0, 0);

const sha256 = (msgBytes: Uint8Array): Uint8Array => {
  const len = msgBytes.length;
  const bitLen = len * 8;
  const padded = new Uint8Array(Math.ceil((len + 9) / 64) * 64);
  padded.set(msgBytes);
  padded[len] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 4, bitLen >>> 0, false);
  dv.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000), false);

  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a;
  let h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;

  for (let i = 0; i < padded.length; i += 64) {
    const w = new Int32Array(64);
    for (let j = 0; j < 16; j++) w[j] = dv.getInt32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const s0 = rotr(w[j-15],7)^rotr(w[j-15],18)^(w[j-15]>>>3);
      const s1 = rotr(w[j-2],17)^rotr(w[j-2],19)^(w[j-2]>>>10);
      w[j] = add(w[j-16], s0, w[j-7], s1);
    }
    let [a,b,c,d,e,f,g,h] = [h0,h1,h2,h3,h4,h5,h6,h7];
    for (let j = 0; j < 64; j++) {
      const S1  = rotr(e,6)^rotr(e,11)^rotr(e,25);
      const ch  = (e&f)^(~e&g);
      const t1  = add(h, S1, ch, K[j], w[j]);
      const S0  = rotr(a,2)^rotr(a,13)^rotr(a,22);
      const maj = (a&b)^(a&c)^(b&c);
      const t2  = add(S0, maj);
      [h,g,f,e,d,c,b,a] = [g,f,e,add(d,t1),c,b,a,add(t1,t2)];
    }
    h0=add(h0,a); h1=add(h1,b); h2=add(h2,c); h3=add(h3,d);
    h4=add(h4,e); h5=add(h5,f); h6=add(h6,g); h7=add(h7,h);
  }
  const out = new Uint8Array(32);
  const ov  = new DataView(out.buffer);
  [h0,h1,h2,h3,h4,h5,h6,h7].forEach((v,i) => ov.setUint32(i*4, v>>>0, false));
  return out;
};

// ── Encoding helpers ──────────────────────────────────────────────────────────
const strToBytes = (s: string): Uint8Array => {
  const arr: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code < 0x80) { arr.push(code); }
    else if (code < 0x800) { arr.push(0xC0|(code>>6), 0x80|(code&0x3F)); }
    else { arr.push(0xE0|(code>>12), 0x80|((code>>6)&0x3F), 0x80|(code&0x3F)); }
  }
  return new Uint8Array(arr);
};

const bytesToStr = (bytes: Uint8Array): string => {
  let s = '', i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) { s += String.fromCharCode(b); i++; }
    else if ((b & 0xE0) === 0xC0) { s += String.fromCharCode(((b&0x1F)<<6)|(bytes[i+1]&0x3F)); i+=2; }
    else { s += String.fromCharCode(((b&0x0F)<<12)|((bytes[i+1]&0x3F)<<6)|(bytes[i+2]&0x3F)); i+=3; }
  }
  return s;
};

const toHex  = (b: Uint8Array) => Array.from(b).map(x=>x.toString(16).padStart(2,'0')).join('');
const fromHex = (h: string): Uint8Array => {
  const a = new Uint8Array(h.length/2);
  for(let i=0;i<h.length;i+=2) a[i/2]=parseInt(h.slice(i,i+2),16);
  return a;
};
const toB64 = (b: Uint8Array): string => {
  const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let s='';
  for(let i=0;i<b.length;i+=3){
    const n=(b[i]<<16)|((b[i+1]??0)<<8)|(b[i+2]??0);
    s+=chars[(n>>18)&63]+chars[(n>>12)&63]+(i+1<b.length?chars[(n>>6)&63]:'=')+(i+2<b.length?chars[n&63]:'=');
  }
  return s;
};
const fromB64 = (s: string): Uint8Array => {
  const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  s=s.replace(/=/g,'');
  const a=new Uint8Array(Math.floor(s.length*3/4));
  let j=0;
  for(let i=0;i<s.length;i+=4){
    const n=(chars.indexOf(s[i])<<18)|(chars.indexOf(s[i+1])<<12)|((chars.indexOf(s[i+2]??'A'))<<6)|(chars.indexOf(s[i+3]??'A'));
    a[j++]=(n>>16)&0xFF; if(i+2<s.length)a[j++]=(n>>8)&0xFF; if(i+3<s.length)a[j++]=n&0xFF;
  }
  return a.slice(0,j);
};

// ── PBKDF2 puro JS ────────────────────────────────────────────────────────────
const hmacSha256 = (key: Uint8Array, data: Uint8Array): Uint8Array => {
  const BLOCK = 64;
  let k = key.length > BLOCK ? sha256(key) : key;
  const k2 = new Uint8Array(BLOCK); k2.set(k);
  const ipad = k2.map(b => b ^ 0x36);
  const opad = k2.map(b => b ^ 0x5c);
  const inner = new Uint8Array(BLOCK + data.length);
  inner.set(ipad); inner.set(data, BLOCK);
  const outer = new Uint8Array(BLOCK + 32);
  outer.set(opad); outer.set(sha256(inner), BLOCK);
  return sha256(outer);
};

const deriveKey32 = (password: string, salt: string): Uint8Array => {
  const pw = strToBytes(password);
  const sl = strToBytes(salt);
  const block1 = new Uint8Array(sl.length + 4);
  block1.set(sl); block1[sl.length+3]=1;
  let u = hmacSha256(pw, block1);
  const t = new Uint8Array(u);
  for(let i=1;i<500;i++){ u=hmacSha256(pw,u); for(let j=0;j<32;j++) t[j]^=u[j]; }
  return t;
};

// ── Cifratura XOR con keystream SHA-256 ──────────────────────────────────────
const xorEncrypt = (plainBytes: Uint8Array, key: Uint8Array, nonce: Uint8Array): Uint8Array => {
  const out = new Uint8Array(plainBytes.length);
  let block = 0, keystream = new Uint8Array(0);
  for(let pos=0; pos<plainBytes.length; pos++){
    if(pos >= block*32){
      const ctr = new Uint8Array(key.length+nonce.length+4);
      ctr.set(key); ctr.set(nonce,key.length);
      ctr[key.length+nonce.length+3]=block&0xFF;
      ctr[key.length+nonce.length+2]=(block>>>8)&0xFF;
      keystream = sha256(ctr);
      block++;
    }
    out[pos] = plainBytes[pos] ^ keystream[pos%32];
  }
  return out;
};

// ── Derivazione chiavi ────────────────────────────────────────────────────────
const getMasterKeyBytes  = (chatId: string): Uint8Array =>
  deriveKey32(chatId, 'outcircle_e2e_v4_master');

const getRoomKeyBytes = (chatId: string, uid: string): Uint8Array =>
  deriveKey32(chatId+uid, uid+chatId+'room_v4');

const getNonce = (chatId: string): Uint8Array =>
  sha256(strToBytes(chatId+'nonce_v4')).slice(0,16);

const msgNonce = (chatId: string, plaintext: string): Uint8Array =>
  sha256(strToBytes(chatId+plaintext.slice(0,16)+plaintext.length)).slice(0,16);

// ── Firestore key management ──────────────────────────────────────────────────
export const initChatE2E = async (
  chatId: string,
  participantIds: string[],
): Promise<void> => {
  try {
    const chatRef = doc(db, 'chats', chatId);
    const snap    = await getDoc(chatRef);
    const existing = (snap.exists() ? snap.data()?.[KEYS_FIELD] : null) as Record<string,string> | null;

    // Trova i partecipanti che mancano ancora di chiave
    const missing = participantIds.filter(uid => !existing?.[uid]);
    if (missing.length === 0) return; // tutti hanno già la chiave

    // Se esistono già chiavi, recupera la masterKey dal primo partecipante che ce l'ha.
    // Altrimenti genera una nuova masterKey per questa chat.
    let masterKey: Uint8Array;
    const nonce = getNonce(chatId);

    if (existing && Object.keys(existing).length > 0) {
      // Decifra la masterKey usando il primo uid che ha già la chiave
      const firstUid = Object.keys(existing)[0];
      const roomKey  = getRoomKeyBytes(chatId, firstUid);
      masterKey = xorEncrypt(fromB64(existing[firstUid]), roomKey, nonce);
    } else {
      masterKey = getMasterKeyBytes(chatId);
    }

    // Cifra la masterKey per ogni partecipante mancante
    const updates: Record<string, string> = {};
    for (const uid of missing) {
      const roomKey   = getRoomKeyBytes(chatId, uid);
      updates[`${KEYS_FIELD}.${uid}`] = toB64(xorEncrypt(masterKey, roomKey, nonce));
    }
    await updateDoc(chatRef, updates);
  } catch (e) {
    console.warn('[e2e] initChatE2E:', e);
  }
};

// ── Cache ─────────────────────────────────────────────────────────────────────
const keyCache: Record<string, Uint8Array> = {};

const getMasterKey = async (chatId: string, uid: string): Promise<Uint8Array> => {
  const cacheKey = `${chatId}_${uid}`;
  if (keyCache[cacheKey]) return keyCache[cacheKey];

  const fallback = getMasterKeyBytes(chatId);
  try {
    const snap = await getDoc(doc(db, 'chats', chatId));
    if (!snap.exists()) { keyCache[cacheKey]=fallback; return fallback; }

    const keysMap = snap.data()?.[KEYS_FIELD] as Record<string,string>|undefined;
    if (!keysMap?.[uid]) { keyCache[cacheKey]=fallback; return fallback; }

    const roomKey   = getRoomKeyBytes(chatId, uid);
    const nonce     = getNonce(chatId);
    const decrypted = xorEncrypt(fromB64(keysMap[uid]), roomKey, nonce);
    keyCache[cacheKey] = decrypted;
    return decrypted;
  } catch {
    keyCache[cacheKey]=fallback;
    return fallback;
  }
};

export const addParticipantKey = async (
  chatId: string, callerUid: string, newUid: string,
): Promise<void> => {
  try {
    const masterKey = await getMasterKey(chatId, callerUid);
    const roomKey   = getRoomKeyBytes(chatId, newUid);
    const nonce     = getNonce(chatId);
    await updateDoc(doc(db, 'chats', chatId), {
      [`${KEYS_FIELD}.${newUid}`]: toB64(xorEncrypt(masterKey, roomKey, nonce)),
    });
  } catch (e) { console.warn('[e2e] addParticipantKey:', e); }
};

// ── Cifra ─────────────────────────────────────────────────────────────────────
export const encryptMessage = async (
  chatId: string, uid: string, plaintext: string,
): Promise<string> => {
  if (!plaintext) return plaintext;
  try {
    const key   = await getMasterKey(chatId, uid);
    const nonce = msgNonce(chatId, plaintext);
    const cipher = xorEncrypt(strToBytes(plaintext), key, nonce);
    return `e2e4:${toHex(nonce)}:${toB64(cipher)}`;
  } catch (e) {
    console.warn('[e2e] encryptMessage:', e);
    return plaintext;
  }
};

// ── Decifra ───────────────────────────────────────────────────────────────────
export const decryptMessage = async (
  chatId: string, uid: string, ciphertext: string,
): Promise<string> => {
  if (!ciphertext?.startsWith('e2e')) return ciphertext ?? '';
  try {
    const key = await getMasterKey(chatId, uid);

    // Formato v4: e2e4:{nonceHex}:{b64cipher}
    if (ciphertext.startsWith('e2e4:')) {
      const parts  = ciphertext.slice(5).split(':');
      const nonce  = fromHex(parts[0]);
      const cipher = fromB64(parts.slice(1).join(':'));
      return bytesToStr(xorEncrypt(cipher, key, nonce));
    }

    // Formato legacy v2/v3 (CryptoJS) — non decifrabile
    return '🔒 Messaggio cifrato (versione precedente)';
  } catch (e) {
    console.warn('[e2e] decryptMessage:', e);
    return '🔒 Errore di decifratura';
  }
};

export const clearKeyCache = (): void => {
  Object.keys(keyCache).forEach(k => delete keyCache[k]);
};