/*
 * 跨设备同步（肝它进度）：一台设备开启同步得到同步码，其他设备输入一次同步码，之后自动同步。
 *
 * 同步的本地存储：SENoteMulti（各赛事已获得材料、零件目标）、MySeRRNotes（重跑标记）、SEPlanVer（采购清单赛事版本）
 * 按车一条；MySeID、MyVaultIDs 整条。服务端：Supabase（supabase/sync.sql）或 Cloudflare Worker（cloudflare/sync-worker.js），
 * 每条记服务器收到的时间，后到的为准。
 *
 *  - 本地改动（wx.setStorageSync / removeStorageSync 改到上面的键）：找出变了的条目，停手 1.5 秒后上传
 *  - 拉取：页面打开、切回页面、联网恢复时，以及页面开着时每 15 秒一次；还没上传的本地改动不会被覆盖
 *  - 拉到新数据：写回本地存储，发出 window 事件 'nfsnl:sync'（detail.ids = 变了的条目），页面据此刷新
 * 下面 SERVICE 没填时整个功能不显示。
 */
(function () {
  // 同步服务，二选一（见 supabase/README.md 或 cloudflare/README.md）：
  //  - Supabase：项目地址 + anon / publishable key（这个 key 本来就是给网页用的，公开没问题）
  //  - Cloudflare Worker：地址
  const SERVICE = { supabaseUrl: 'https://tjxcltmnvzxamvpavvno.supabase.co', supabaseKey: 'sb_publishable_i6sSayOIoRTXS7MkjLdwLw_C2QMwVwF', workerUrl: '' };
  // local testing: localStorage 'nfsnl:sync-service' = JSON like SERVICE overrides it (tools/sync-mock.js)
  const CFG = (() => { try { return { ...SERVICE, ...JSON.parse(localStorage.getItem('nfsnl:sync-service') || '{}') }; } catch (e) { return SERVICE; } })();
  const SYNC_URL = CFG.supabaseUrl && CFG.supabaseKey ? CFG.supabaseUrl : CFG.workerUrl;
  // the two calls the service offers: read items changed since a time, write items
  const api = CFG.supabaseUrl && CFG.supabaseKey ? {
    async rpc(fn, args) {
      const h = { 'Content-Type': 'application/json', apikey: CFG.supabaseKey };
      if (/^eyJ/.test(CFG.supabaseKey)) h.Authorization = 'Bearer ' + CFG.supabaseKey; // legacy anon key (JWT)
      const r = await fetch(CFG.supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(args), cache: 'no-store' });
      if (!r.ok) throw new Error('同步服务返回 ' + r.status);
      return r.json();
    },
    get: (code, since) => api.rpc('sync_get', { p_code: code, p_since: since }),
    put: (code, items) => api.rpc('sync_put', { p_code: code, p_items: items }),
  } : {
    async req(code, method, query, body) {
      const r = await fetch(CFG.workerUrl.replace(/\/$/, '') + '/v1/' + code + (query || ''), {
        method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, cache: 'no-store',
      });
      if (!r.ok) throw new Error('同步服务返回 ' + r.status);
      return r.json();
    },
    get: (code, since) => api.req(code, 'GET', '?since=' + since),
    put: (code, items) => api.req(code, 'POST', '', { items }),
  };
  const KEYS = { SENoteMulti: 'map', MySeRRNotes: 'map', SEPlanVer: 'map', MySeID: 'one', MyVaultIDs: 'one' };
  const META = 'nfsnl:sync';
  const PUSH_DELAY = 1500, POLL = 15000, OVERLAP = 60000;
  const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

  const wx = window.wx;
  if (!wx) return;
  const raw = { get: wx.getStorageSync, set: wx.setStorageSync, remove: wx.removeStorageSync };

  // meta: { code, seen (largest server time seen), items: { id: { t, h } }, dirty: { id: 1 } }
  const load = () => { try { return JSON.parse(localStorage.getItem(META)) || {}; } catch (e) { return {}; } };
  let meta = load();
  const save = () => { try { localStorage.setItem(META, JSON.stringify(meta)); } catch (e) { /* storage full: keep going in memory */ } };
  const status = { state: 'idle', at: 0, error: '' };
  const listeners = new Set();
  const view = () => ({ enabled: !!SYNC_URL, on: !!meta.code, code: fmt(meta.code || ''), state: status.state, at: status.at, error: status.error });
  const notify = () => { const v = view(); listeners.forEach(f => { try { f(v); } catch (e) { console.warn(e); } }); };
  const setStatus = (state, error) => { status.state = state; status.error = error || ''; if (state === 'ok') status.at = Date.now(); notify(); };

  const fmt = c => c.replace(/(.{4})(?=.)/g, '$1-');
  const clean = c => String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const valid = c => c.length === 16 && [...c].every(ch => ALPHA.includes(ch));
  function newCode() {
    const b = new Uint8Array(16); crypto.getRandomValues(b);
    return [...b].map(x => ALPHA[x % 32]).join('');
  }

  // ---- local items --------------------------------------------------------------------------
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  function itemsOf(key) {
    const v = raw.get(key), out = {};
    if (KEYS[key] === 'map') { if (isObj(v)) for (const sub of Object.keys(v)) out[key + '/' + sub] = v[sub]; }
    else if (v !== '' && v != null) out[key] = v;
    return out;
  }
  function allItems() { const o = {}; for (const k of Object.keys(KEYS)) Object.assign(o, itemsOf(k)); return o; }
  const keyOf = id => id.split('/')[0];
  const hash = v => JSON.stringify(v === undefined ? null : v);

  // a synced key was written here: mark the items that changed (or disappeared) as dirty
  function localChanged(key) {
    if (!meta.code || !KEYS[key]) return;
    const now = itemsOf(key), items = meta.items || (meta.items = {}), dirty = meta.dirty || (meta.dirty = {});
    let any = false;
    for (const [id, v] of Object.entries(now)) {
      const h = hash(v);
      if (!items[id] || items[id].h !== h) { items[id] = { t: items[id] ? items[id].t : 0, h }; dirty[id] = 1; any = true; }
    }
    for (const id of Object.keys(items)) {
      if (keyOf(id) === key && !(id in now) && items[id].h !== 'null') { items[id] = { t: items[id].t, h: 'null' }; dirty[id] = 1; any = true; }
    }
    if (any) { save(); schedulePush(); }
  }
  // write one item that came from the server into local storage (without counting it as a local change)
  function writeItem(id, v) {
    const [key, sub] = [keyOf(id), id.slice(keyOf(id).length + 1)];
    if (KEYS[key] === 'map') {
      const o = isObj(raw.get(key)) ? { ...raw.get(key) } : {};
      if (v == null) delete o[sub]; else o[sub] = v;
      raw.set(key, o);
    } else if (v == null) raw.remove(key);
    else raw.set(key, v);
  }
  function apply(remote) {
    const items = meta.items || (meta.items = {}), dirty = meta.dirty || {}, changed = [];
    for (const [id, x] of Object.entries(remote || {})) {
      if (!KEYS[keyOf(id)]) continue;
      meta.seen = Math.max(meta.seen || 0, x.t);
      if (dirty[id]) continue;                       // our own change is on its way up and will win
      const mine = items[id];
      if (mine && mine.t >= x.t) continue;
      const h = hash(x.v);
      items[id] = { t: x.t, h };
      if (mine && mine.h === h) continue;
      writeItem(id, x.v); changed.push(id);
    }
    save();
    if (changed.length) window.dispatchEvent(new CustomEvent('nfsnl:sync', { detail: { ids: changed } }));
    return changed;
  }

  // ---- server -------------------------------------------------------------------------------
  let busy = null, again = false, pushT = 0;
  // one request at a time: push the dirty items (if any) or pull what changed since last time
  function run() {
    if (!meta.code || !SYNC_URL) return Promise.resolve();
    if (busy) { again = true; return busy; }
    busy = (async () => {
      setStatus('syncing');
      try {
        const ids = Object.keys(meta.dirty || {});
        if (ids.length) {
          const cur = allItems(), sent = {}, body = {};
          for (const id of ids) { body[id] = id in cur ? cur[id] : null; sent[id] = hash(body[id]); }
          const r = await api.put(meta.code, body);
          for (const id of ids) {
            if (meta.items[id] && meta.items[id].h === sent[id]) { meta.items[id].t = r.t; delete meta.dirty[id]; }
          }
          apply(r.items);
        } else {
          const r = await api.get(meta.code, Math.max(0, (meta.seen || 0) - OVERLAP));
          apply(r.items);
        }
        setStatus('ok');
      } catch (e) {
        setStatus('err', navigator.onLine === false ? '网络断开，恢复后自动同步' : '同步失败，稍后自动重试（' + (e.message || e) + '）');
      } finally {
        busy = null;
        if (again || Object.keys(meta.dirty || {}).length && status.state === 'ok') { again = false; setTimeout(run, 300); }
      }
    })();
    return busy;
  }
  function schedulePush() { clearTimeout(pushT); pushT = setTimeout(run, PUSH_DELAY); }

  // ---- watch local writes -------------------------------------------------------------------
  wx.setStorageSync = (k, v) => { raw.set(k, v); localChanged(k); };
  wx.removeStorageSync = k => { raw.remove(k); localChanged(k); };
  const setAsync = wx.setStorage, removeAsync = wx.removeStorage;
  if (setAsync) wx.setStorage = o => { const r = setAsync(o); localChanged(o.key); return r; };
  if (removeAsync) wx.removeStorage = o => { const r = removeAsync(o); localChanged(o.key); return r; };

  // ---- public API ---------------------------------------------------------------------------
  // start syncing this device's progress under a new code
  async function create() {
    const code = newCode();
    meta = { code, seen: 0, items: {}, dirty: {} };
    for (const [id, v] of Object.entries(allItems())) { meta.items[id] = { t: 0, h: hash(v) }; meta.dirty[id] = 1; }
    save(); notify();
    await run();
    return fmt(code);
  }
  // join a code from another device: what the code already has wins; progress only this device has is added to it
  async function join(input) {
    const code = clean(input);
    if (!valid(code)) throw new Error('同步码应为 16 位字母和数字（XXXX-XXXX-XXXX-XXXX）');
    const r = await api.get(code, 0);
    if (!Object.keys(r.items || {}).length) throw new Error('这个同步码还没有任何数据，请检查是否输错');
    meta = { code, seen: 0, items: {}, dirty: {} };
    const local = allItems();
    for (const [id, v] of Object.entries(local)) meta.items[id] = { t: 0, h: hash(v) };
    apply(r.items);
    for (const id of Object.keys(local)) if (!(id in r.items)) meta.dirty[id] = 1;
    save(); notify();
    await run();
    return fmt(code);
  }
  function stop() { meta = {}; save(); setStatus('idle'); }

  window.NFSNLSync = { state: view, create, join, stop, sync: run, onChange(f) { listeners.add(f); f(view()); return () => listeners.delete(f); } };

  // ---- home page: one sync bar for all special-event records (views/pages/index.html) -----------
  window.__pagePatches = window.__pagePatches || [];
  window.__pagePatches.push(function (defs) {
    const def = defs['pages/index/index'];
    if (!def) return;
    Object.assign(def.data, { sync: null, syncJoinOpen: false, syncInput: '', syncMsg: '' });
    const origLoad = def.onLoad, origUnload = def.onUnload;
    Object.assign(def, {
      onLoad() {
        const r = origLoad ? origLoad.apply(this, arguments) : undefined;
        this._syncOff = window.NFSNLSync.onChange(s => this.setData({ sync: s }));
        // records from another device: refresh 我的特殊赛 (onShow rebuilds it from SENoteMulti)
        this._syncEv = e => { if ((e.detail.ids || []).some(id => /^(SENoteMulti|MySeID|MyVaultIDs)\b/.test(id)) && this.onShow) this.onShow(); };
        window.addEventListener('nfsnl:sync', this._syncEv);
        return r;
      },
      onUnload() {
        if (this._syncOff) this._syncOff();
        if (this._syncEv) window.removeEventListener('nfsnl:sync', this._syncEv);
        if (origUnload) return origUnload.apply(this, arguments);
      },
      async syncCreate() {
        this.setData({ syncMsg: '正在开启…' });
        try {
          const code = await window.NFSNLSync.create();
          this.setData({ syncMsg: '已开启，所有特殊赛的记录都会同步。在其他设备的首页点「输入同步码」填入 ' + code + '，只需输入一次。' });
        } catch (e) { this.setData({ syncMsg: '开启失败：' + (e.message || e) }); }
      },
      syncJoinShow() { this.setData({ syncJoinOpen: true, syncMsg: '' }); },
      syncInputChange(ev) { this.setData({ syncInput: ev.detail.value }); },
      async syncJoin() {
        this.setData({ syncMsg: '正在连接…' });
        try {
          await window.NFSNLSync.join(this.data.syncInput);
          this.setData({ syncJoinOpen: false, syncInput: '', syncMsg: '已连接，所有特殊赛的记录已同步到这台设备。' });
          if (this.onShow) this.onShow();
        } catch (e) { this.setData({ syncMsg: e.message || String(e) }); }
      },
      syncCopy() {
        const code = this.data.sync && this.data.sync.code;
        if (!code) return;
        (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(
          () => wx.showToast({ title: '同步码已复制', icon: 'none' }),
          () => wx.showModal({ title: '同步码', content: code, showCancel: false }));
      },
      syncStop() {
        wx.showModal({
          title: '停止同步', content: '停止后这台设备不再和其他设备同步，本机的记录会保留。之后想恢复，重新输入同步码即可。',
          confirmText: '停止', cancelText: '取消',
          success: r => { if (r.confirm) { window.NFSNLSync.stop(); this.setData({ syncMsg: '' }); } },
        });
      },
    });
  });

  if (!SYNC_URL) return;
  setInterval(() => { if (meta.code && document.visibilityState === 'visible') run(); }, POLL);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') run(); });
  window.addEventListener('online', () => run());
  if (meta.code) setTimeout(run, 500);
})();
