// 加密与云端同步：口令只在浏览器里使用，Worker 只存密文。
(function (global) {
  'use strict';

  // 部署 Cloudflare Worker 后填入 workers.dev 地址；留空时降级为纯本地模式
  const API_BASE = '';
  const CACHE_DB = 'medtrack_cloud_cache';
  const CACHE_KEY = 'archive_cipher';

  function toHex(buf) {
    return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  function bytesToB64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function b64ToBytes(str) {
    const s = atob(str);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  async function derive(passphrase) {
    const enc = new TextEncoder();
    const accessBuf = await crypto.subtle.digest('SHA-256', enc.encode('medtrack-access:' + passphrase));
    const access = toHex(accessBuf);
    const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    const aesKey = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: enc.encode('medtrack-salt-v1'), iterations: 150000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    return { access: access, aesKey: aesKey };
  }

  async function encrypt(obj, aesKey) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = new TextEncoder().encode(JSON.stringify(obj));
    const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, aesKey, plain));
    const merged = new Uint8Array(iv.length + cipher.length);
    merged.set(iv, 0);
    merged.set(cipher, iv.length);
    return bytesToB64(merged);
  }

  async function decrypt(text, aesKey) {
    const raw = b64ToBytes(text);
    const iv = raw.slice(0, 12);
    const cipher = raw.slice(12);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, aesKey, cipher);
    return JSON.parse(new TextDecoder().decode(plain));
  }

  function configured() { return Boolean(API_BASE); }
  function apiUrl() { return API_BASE.replace(/\/$/, '') + '/api/state'; }

  async function loadRemote(access) {
    if (!configured()) return null;
    const res = await fetch(apiUrl(), { headers: { 'X-Access': access }, cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const body = await res.json();
    return body.data || null;
  }

  async function saveRemote(access, cipher) {
    if (!configured()) return false;
    const res = await fetch(apiUrl(), {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain', 'X-Access': access },
      body: cipher
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return true;
  }

  // IndexedDB 离线密文缓存（localStorage 作降级）
  function openCacheDb() {
    return new Promise(function (resolve, reject) {
      if (!('indexedDB' in global)) { reject(new Error('no idb')); return; }
      const req = indexedDB.open(CACHE_DB, 1);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains('store')) db.createObjectStore('store');
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  async function saveLocalCache(cipher) {
    try {
      const db = await openCacheDb();
      await new Promise(function (resolve, reject) {
        const tx = db.transaction('store', 'readwrite');
        tx.objectStore('store').put(cipher, CACHE_KEY);
        tx.oncomplete = resolve; tx.onerror = reject;
      });
      db.close();
      return true;
    } catch (e) {
      try { localStorage.setItem(CACHE_KEY, cipher); return true; } catch (e2) { return false; }
    }
  }
  async function loadLocalCache() {
    try {
      const db = await openCacheDb();
      const val = await new Promise(function (resolve, reject) {
        const tx = db.transaction('store', 'readonly');
        const req = tx.objectStore('store').get(CACHE_KEY);
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      });
      db.close();
      return val || null;
    } catch (e) {
      try { return localStorage.getItem(CACHE_KEY); } catch (e2) { return null; }
    }
  }

  global.MedCloud = {
    API_BASE: API_BASE,
    configured: configured,
    derive: derive,
    encrypt: encrypt,
    decrypt: decrypt,
    loadRemote: loadRemote,
    saveRemote: saveRemote,
    saveLocalCache: saveLocalCache,
    loadLocalCache: loadLocalCache
  };
})(window);
