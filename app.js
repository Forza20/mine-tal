// Mine tal: unlocks data.enc.json and runs the dashboard script on a small copy of the
// artifact's `dash` API (data, calc, draw, onData). The password never leaves the phone:
// it becomes an AES key (PBKDF2-SHA256), kept non-extractable in IndexedDB.
(() => {
  const DATA_URL = 'data.enc.json';
  const SALT = new TextEncoder().encode('mine-tal/v1'); // same as build_app.py
  const DONE_KEY = 'mine-tal:ai-done';

  // ---------- dash shim ----------
  const sources = {}; // id -> {status, data, message}
  const calcs = {};   // id -> {inputs, fn}
  const draws = new Map();
  const listeners = [];
  let cache = new Map();

  const notReady = (status, message) => ({status, data: [], message: message || '', refreshing: false, truncated: false, meta: null});

  function data(id) {
    if (calcs[id]) return calc(id);
    return sources[id] || notReady('loading');
  }
  function calc(id) {
    if (cache.has(id)) return cache.get(id);
    const {inputs, fn} = calcs[id];
    const ins = inputs.map(data);
    const bad = ins.find((d) => d.status !== 'ok');
    let out;
    if (bad) out = {...notReady(bad.status, bad.message), data: null};
    else {
      try { out = {status: 'ok', data: fn(...ins.map((d) => d.data)), message: '', refreshing: false, truncated: false, meta: null}; }
      catch (e) { console.error(id, e); out = {...notReady('error', String(e)), data: null}; }
    }
    if (out.status === 'ok' && Array.isArray(out.data)) out.columns = out.data[0] ? Object.keys(out.data[0]) : [];
    cache.set(id, out);
    return out;
  }
  function runDraw(name) {
    const fn = draws.get(name);
    if (!fn) return;
    document.querySelectorAll(`[data-draw="${name}"]`).forEach((el) => {
      try { fn(el); } catch (e) { console.error('draw', name, e); }
    });
  }
  function render() {
    cache = new Map();
    draws.forEach((fn, name) => runDraw(name));
    listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  }
  window.dash = {
    data,
    calc: (id, def) => { calcs[id] = def; },
    loader: () => {},
    draw: (name, fn) => { if (fn) { draws.set(name, fn); runDraw(name); } else runDraw(name); },
    onData: (fn) => { listeners.push(fn); fn(); },
    setLink: (name) => { history.replaceState(null, '', '#' + name); },
    params: () => ({}), setParams: () => {}, resetParams: () => {}, refresh: () => {},
    colors: ['#338ced', '#d28e05', '#9887ef', '#eb6263', '#00a888', '#e76624'],
  };
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 150); });

  // ---------- ticks on the AI tab, kept on this phone ----------
  const readDone = () => { try { return JSON.parse(localStorage.getItem(DONE_KEY)) || {}; } catch (e) { return {}; } };
  const doneRows = () => Object.entries(readDone()).map(([id, r]) => ({id, ...r}));
  window.app = {
    saveDone(id, done) {
      const all = readDone();
      all[id] = {done, at: new Date().toISOString()};
      localStorage.setItem(DONE_KEY, JSON.stringify(all));
      sources.ai_done = {status: 'ok', data: doneRows()};
      render();
    },
  };

  // ---------- key storage ----------
  const idb = () => new Promise((ok, fail) => {
    const req = indexedDB.open('mine-tal', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('keys');
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
  async function keyStore(mode, fn) {
    const db = await idb();
    return new Promise((ok, fail) => {
      const tx = db.transaction('keys', mode), req = fn(tx.objectStore('keys'));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = () => fail(tx.error);
    });
  }
  const loadKey = () => keyStore('readonly', (s) => s.get('aes')).catch(() => null);
  const saveKey = (key) => keyStore('readwrite', (s) => s.put(key, 'aes')).catch(() => {});
  const dropKey = () => keyStore('readwrite', (s) => s.delete('aes')).catch(() => {});

  async function deriveKey(password, iterations) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({name: 'PBKDF2', salt: SALT, iterations, hash: 'SHA-256'}, base, {name: 'AES-GCM', length: 256}, false, ['decrypt']);
  }
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function decrypt(box, key) {
    const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: b64(box.iv)}, key, b64(box.ct));
    return JSON.parse(new TextDecoder().decode(plain));
  }

  // ---------- data ----------
  async function fetchBox() {
    const res = await fetch(DATA_URL, {cache: 'no-cache'});
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }
  function parseCsv(text) {
    const [head, ...lines] = text.trim().split(/\r?\n/);
    const cols = head.split(',');
    return lines.filter(Boolean).map((line) => {
      const cells = [], re = /("(?:[^"]|"")*"|[^,]*)(,|$)/g;
      let m;
      while ((m = re.exec(line)) && cells.length < cols.length) {
        cells.push(m[1].startsWith('"') ? m[1].slice(1, -1).replace(/""/g, '"') : m[1]);
        if (!m[2]) break;
      }
      return Object.fromEntries(cols.map((c, i) => [c, cells[i] === '' || cells[i] == null ? null : cells[i]]));
    });
  }
  function apply(payload) {
    const daily = parseCsv(payload.daily_csv);
    sources.daily = {status: 'ok', data: daily};
    ['game_daily', 'game_quality', 'game_topics'].forEach((id) => {
      sources[id] = Array.isArray(payload[id]) ? {status: 'ok', data: payload[id]} : notReady('error', payload.errors && payload.errors[id]);
    });
    sources.ai_photos = {status: 'ok', data: payload.ai_photos || []};
    sources.ai_recs = {status: 'ok', data: payload.ai_recs || []};
    sources.ai_done = {status: 'ok', data: doneRows()};
    document.querySelectorAll('[data-album]').forEach((a) => {
      if (/^https:\/\//.test(payload.album || '')) a.href = payload.album;
    });
    document.querySelectorAll('[data-built]').forEach((el) => {
      el.textContent = new Date(payload.built).toLocaleString('da-DK', {dateStyle: 'medium', timeStyle: 'short'});
    });
    render();
    proeveToken = payload.proeve_token || '';
    loadProeve();
  }

  // ---------- live number from the manager game ----------
  // The token comes from the encrypted data. The answer is three counts, no names.
  const PROEVE_URL = 'https://spihvuokluprvafmchvn.supabase.co/rest/v1/rpc/managerproeve_antal';
  const PROEVE_KEY = 'sb_publishable_fM3h4M39GRMD7ZpA0x7XWQ_tdsOjxii'; // publishable, also in the game itself
  let proeveToken = '';
  async function loadProeve() {
    if (!proeveToken) { sources.proevespil = notReady('error', 'Koden mangler i data'); render(); return; }
    try {
      const res = await fetch(PROEVE_URL, {method: 'POST', headers: {'Content-Type': 'application/json', apikey: PROEVE_KEY},
        body: JSON.stringify({p_token: proeveToken}), signal: AbortSignal.timeout(10000)});
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const row = await res.json();
      if (!row) throw new Error('Koden blev afvist');
      sources.proevespil = {status: 'ok', data: [row]};
    } catch (e) {
      console.error('proevespil', e);
      // Keep the last number if a later refresh fails.
      if (!sources.proevespil || sources.proevespil.status !== 'ok') sources.proevespil = notReady('error', String(e));
    }
    render();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && proeveToken) loadProeve(); });

  // ---------- unlock flow ----------
  const lock = document.getElementById('lock'), form = document.getElementById('lock-form');
  const input = document.getElementById('lock-pw'), msg = document.getElementById('lock-msg');
  const showLock = (text) => { lock.hidden = false; msg.textContent = text || ''; input.focus(); };
  const hideLock = () => { lock.hidden = true; };

  async function start() {
    let box;
    try { box = await fetchBox(); }
    catch (e) { showLock('Kunne ikke hente data: ' + e.message); return; }
    const key = await loadKey();
    if (key) {
      try { apply(await decrypt(box, key)); hideLock(); return; }
      catch (e) { await dropKey(); }
    }
    showLock();
    form.onsubmit = async (e) => {
      e.preventDefault();
      msg.textContent = 'Låser op …';
      try {
        const k = await deriveKey(input.value, box.iter);
        const payload = await decrypt(box, k);
        await saveKey(k);
        input.value = '';
        apply(payload);
        hideLock();
      } catch (err) { msg.textContent = 'Forkert adgangskode.'; }
    };
  }
  document.getElementById('lock-out').addEventListener('click', async () => {
    await dropKey();
    location.reload();
  });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
  start();
})();
