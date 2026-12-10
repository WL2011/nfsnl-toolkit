/*
 * 肝它（特殊赛零件计算器）升级：
 *  - 零件目标去掉最左侧的配置，新增「最省钱方案」：目标 = 全程最省积分路线（Codex 采购计算器 v3 求解器）所需的材料
 *  - 新增「采购清单」：每道 PR 锁前要买什么、累计花费、六件最终状态；可选赛事版本、目标锁、优先省总积分 / 商店采购
 *  - 「计入已获得」：把材料记录里已获得（已买）的材料当作手里已有。买的是方案里本来要买的：数字立刻更新、不重算；
 *    买多了、买了方案外的、撤销或重置：停止点击 1.2 秒后零件目标（最省钱方案）和采购清单一起重算
 *  - 零件目标：最省钱方案 / 智能配置 / 全紫 4（全紫 5 不再显示）。智能配置 = 比最省钱至多贵 5%、但每种材料买得最少
 *    的方案（商店每次刷新只有 2 个灰、2 个绿、1 个套件格子，随机六种之一，同一种买太多很难刷到），见 se-worker.js
 *    smartPlan；选它时下方采购清单也按智能方案算
 *  - 「不买」：材料格上可以把某种材料标成不买（比如商店刷不出、不想花金条），零件目标和采购清单都按这种材料限购 0
 *    重算；按赛事存在 SENoteMulti[id].nb（跟着跨设备同步）
 *  - 顶部「套件掉落」：列出第二次掉落的是哪几种套件、在第几天第几场（第一次每个赛事六种都各掉 1 个，不显示；有的赛事没有第二次）
 * 求解在 Web Worker（assets/se-worker.js）里跑，结果按参数缓存在浏览器里（localStorage，按最近使用保留约 200 个）：
 *    重进网站、参数没变就直接用存着的；记录材料后就地更新的方案也按新参数存下来；算不出的结果也存（换数据或求解器版本
 *    才失效，旧版本的结果在写入时清掉）。数据：data/seplan/（tools/seplan.js 生成）
 */
(function () {
  const ROUTE = 'pages/separtsnotes/separtsnotes';
  const SLOTS = [11, 12, 13, 14, 15, 16, 21, 22, 23, 24, 25, 26, 101, 102, 103, 104, 105, 106];
  const cls = i => (i < 20 ? 0 : i < 30 ? 1 : 2);
  const OLD_PRICE = [4000, 6000, 12500];
  const CACHE_KEY = 'nfsnl:seplan:cache';

  let indexP = null;
  const loadIndex = () => indexP || (indexP = fetch('data/seplan/index.json', { cache: 'no-cache' }).then(r => r.json()).catch(e => { indexP = null; throw e; }));

  // ---- result cache (localStorage, LRU) ----
  // key = data+solver version | event | lock | mode | scope | owned | smart | tier | 不买 (cacheKey). Entries of another
  // version can never be hit again, so they are dropped on every write; the rest are kept by last use.
  const CACHE_MAX = 200, CACHE_BYTES = 2e6;
  const cacheKey = (ver, msg) => {
    const own = msg.owned ? Object.entries(msg.owned).filter(([, n]) => n > 0).sort().map(([k, n]) => k + ':' + n).join(',') : '';
    const nb = msg.nobuy && msg.nobuy.length ? 'nb' + msg.nobuy.join('.') : '';
    return [ver, msg.f, msg.last, msg.mode, msg.scope, own, msg.smart ? 'smart' : '', msg.tier ? 'tier' + msg.tier.join('.') : '', nb].join('|');
  };
  const cacheRead = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch (e) { return {}; } };
  const cacheWrite = (c, ver) => {
    for (const k of Object.keys(c)) if (ver && !k.startsWith(ver + '|')) delete c[k];
    let keys = Object.keys(c).sort((a, b) => c[b].t - c[a].t);
    for (const k of keys.slice(CACHE_MAX)) delete c[k];
    keys = keys.slice(0, CACHE_MAX);
    for (;;) {
      const s = JSON.stringify(c);
      if (s.length <= CACHE_BYTES || keys.length <= 1) {
        try { localStorage.setItem(CACHE_KEY, s); return; } catch (e) { if (keys.length <= 1) return; } // quota: drop more
      }
      for (const k of keys.splice(Math.ceil(keys.length * 0.75))) delete c[k]; // the least recently used quarter
    }
  };
  const verOf = key => key.slice(0, key.indexOf('|'));
  const cacheGet = key => {
    const c = cacheRead(), e = c[key];
    if (!e) return null;
    // mark it used (at most once a minute, to keep page loads light)
    if (Date.now() - e.t > 60000) { e.t = Date.now(); try { cacheWrite(c, verOf(key)); } catch (x) { /* ignore */ } }
    return e.v;
  };
  const cachePut = (key, v) => {
    try { const c = cacheRead(); c[key] = { v, t: Date.now() }; cacheWrite(c, verOf(key)); } catch (e) { /* private mode: just don't cache */ }
  };
  // results worth keeping: a plan, or the solver's own "can't be done" answer (not a network / worker failure)
  const keepable = r => r && (r.ok || (r.error && !['计算出错：', '数据下载失败（'].some(x => String(r.error).startsWith(x))));
  // one worker per job, so a stale job can be cancelled by terminating it
  const jobs = {};
  function solve(tag, ver, msg) {
    const key = cacheKey(ver, msg);
    const hit = cacheGet(key); if (hit) return Promise.resolve(hit);
    if (jobs[tag]) { jobs[tag].w.terminate(); jobs[tag].reject(new Error('cancelled')); }
    return new Promise((resolve, reject) => {
      const w = new Worker('assets/se-worker.js?v=' + ver);
      jobs[tag] = { w, reject };
      w.onmessage = e => { w.terminate(); delete jobs[tag]; if (keepable(e.data)) cachePut(key, e.data); resolve(e.data); };
      w.onerror = e => { w.terminate(); delete jobs[tag]; resolve({ error: '计算出错：' + (e.message || '后台线程失败') }); };
      try { w.postMessage(msg); } catch (e) { w.terminate(); delete jobs[tag]; resolve({ error: '计算出错：' + (e.message || e) }); }
    });
  }
  // known special case (integration notes §7): the engine shard is neither sold nor a first-clear reward here
  const NOTES = { 'vault_drift_king/vault_drift_king_v1': '这一版的电机碎片商店不卖、首通也不给，只能靠重赛刷，所以算不出采购路线。' };
  const withNote = (k, r) => (r.error && NOTES[k] ? { ...r, error: r.error + ' ' + NOTES[k] } : r);
  const fmtDate = t => { if (!t) return ''; const d = new Date(t * 1000); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };

  // kits dropped a second time (every event drops each of the six kits once): se_item.drops[day][race] = material slot,
  // 101-106 = the kits. [] = none, null = no drop data. Shared by the parts planner and the SE page (掉落套件).
  function kitDropsOf(d) {
    const drops = d.se_item && d.se_item.drops;
    if (!Array.isArray(drops)) return null;
    const names = (d.materials || [])[d.newOldMode] || {}, key = 'name' + ((d.langIDs || [])[d.langMode] ?? '');
    const seen = {}, out = [];
    drops.forEach((day, di) => (day || []).forEach((x, ri) => {
      if (!(x > 100 && x < 107)) return;
      seen[x] = (seen[x] || 0) + 1;
      if (seen[x] === 2) out.push({ idx: x, day: di + 1, race: ri + 1, name: (names[x] && names[x][key]) || '' });
    }));
    return out.sort((a, b) => a.idx - b.idx);
  }

  window.__pagePatches = window.__pagePatches || [];
  // 特殊赛信息: 掉落套件 (replaces the mini program's 购买套件 row)
  window.__pagePatches.push(function (defs) {
    const def = defs['pages/se/se'];
    if (!def) return;
    def.data.kitDrops = null;
    const onLoad = def.onLoad, newOld = def.ToggleNewOld;
    def.onLoad = function (o) { const r = onLoad && onLoad.call(this, o); this.setData({ kitDrops: kitDropsOf(this.data) }); return r; };
    if (newOld) def.ToggleNewOld = function (e) { const r = newOld.call(this, e); this.setData({ kitDrops: kitDropsOf(this.data) }); return r; };
  });
  window.__pagePatches.push(function (defs) {
    const def = defs[ROUTE];
    if (!def) return;
    const orig = { onLoad: def.onLoad };
    Object.assign(def.data, {
      planOn: false, planVers: [], planVer: 0, planGates: [], planGate: 0, planMode: 'shop', planScope: 'route', planOwned: true, planSmart: false, planBusy: false, plan: null,
      kitDrops: null, aimState: '', aimPlan: null, smartState: '', aimSmart: null, tierPR: null, need: {}, dropOf: {}, boardExtra: [], nobuy: {}, nobuyText: '',
    });
    const origUnload = def.onUnload;
    def.onUnload = function () {
      if (this._syncEv) window.removeEventListener('nfsnl:sync', this._syncEv);
      if (origUnload) return origUnload.apply(this, arguments);
    };

    Object.assign(def, {
      onLoad(o) {
        const id = o && o.id, notes = wx.getStorageSync('SENoteMulti') || {}, savedAim = id && notes[id] && notes[id].aim;
        orig.onLoad.call(this, o);
        if (!this.data.se_item) return;
        this.loadNobuy(id && notes[id] && notes[id].nb);
        this.kitDropsInit();
        this.fixAim();
        // of the mini program's aims only 全紫 4 (second to last) is shown; a saved 全紫 5 or older aim becomes the smart plan
        if (savedAim === 'cheap' || savedAim === 'smart') this.setAim(savedAim, true); // the original onLoad resets unknown aims and saves that, so save it back
        else if (this.data.SESelectedPartMode !== this.purpleAim()) this.setAim('smart', true);
        else this.refreshNeed();
        this.planInit();
        if (window.NFSNLSync) {
          this._syncEv = e => this.syncApplied(e.detail.ids || []);
          window.addEventListener('nfsnl:sync', this._syncEv);
        }
      },
      // ---- cross-device sync (assets/sync.js; the controls are on the home page) -------------
      // another device's record arrived: show this car's materials, target and event version from it
      syncApplied(ids) {
        const id = this.data.cur_id;
        if (ids.includes('SENoteMulti/' + id)) {
          const note = (wx.getStorageSync('SENoteMulti') || {})[id];
          if (note) {
            this.setData({ OwnedSEMaterials: { ...(note.m || {}) } });
            const nbChanged = (note.nb || []).map(Number).sort((a, b) => a - b).join() !== this.nobuyMsg().join();
            if (nbChanged) this.loadNobuy(note.nb);
            if (note.aim && note.aim !== this.data.SESelectedPartMode) this.setAim(note.aim, false); else this.refreshNeed();
            const scope = note.scope === 'last' ? 'last' : 'route';
            if (this.data.planOn && scope !== this.data.planScope) { this.setData({ planScope: scope }); this.runAim(); this.runPlan(); }
            else if (nbChanged && this.data.planOn) { this.runAim(true); this.runPlan(); }
            else this.ownedChanged(null, -1);
          }
        }
        if (ids.includes('SEPlanVer/' + id) && this.data.planOn) {
          const k = (wx.getStorageSync('SEPlanVer') || {})[id], v = (this.vers || []).findIndex(x => x.k === k);
          if (v >= 0 && v !== this.data.planVer) this.useVersion(v);
        }
      },
      // ---- kit drops ------------------------------------------------------------------------
      // se_item.drops[day][race] = material slot of that race's drop (101-106 = the six upgrade kits). Every event drops
      // each kit once; kitDrops = the kits dropped a second time, with the race of that second drop ([] = none)
      kitDropsInit() { this.setData({ kitDrops: kitDropsOf(this.data) }); },
      // ---- 不买 -----------------------------------------------------------------------------
      // slots marked 不买 (never bought in the shop): { slot: true } on the page, [slot…] in SENoteMulti[id].nb
      loadNobuy(list) {
        const nobuy = {}; for (const i of list || []) if (SLOTS.includes(+i)) nobuy[+i] = true;
        this.setData({ nobuy }); this.nobuyLabel();
      },
      nobuyMsg() { return Object.keys(this.data.nobuy || {}).filter(i => this.data.nobuy[i]).map(Number).sort((a, b) => a - b); },
      // names of the 不买 materials, as the board shows them
      nobuyLabel() {
        const d = this.data, names = (d.materials || [])[d.newOldMode] || {}, key = 'name' + ((d.langIDs || [])[d.langMode] ?? '');
        this.setData({ nobuyText: this.nobuyMsg().map(i => (names[i] && names[i][key]) || String(i)).join('、') });
      },
      toggleNobuy(ev) {
        const i = +ev.currentTarget.dataset.idx, nobuy = { ...this.data.nobuy };
        if (nobuy[i]) delete nobuy[i]; else nobuy[i] = true;
        this.setData({ nobuy }); this.nobuyLabel();
        const m = wx.getStorageSync('SENoteMulti') || {}, id = this.data.cur_id, nb = this.nobuyMsg();
        m[id] ? (m[id].nb = nb) : (m[id] = { aim: this.data.SESelectedPartMode, m: this.data.OwnedSEMaterials, d: new Date(), nb });
        wx.setStorageSync('SENoteMulti', m);
        if (!this.data.planOn) return;
        // re-plan once the taps stop (several materials are often marked in a row)
        this._stale = { aimPlan: true, aimSmart: true, plan: true };
        clearTimeout(this._ownedT);
        this._ownedT = setTimeout(() => { this._stale = {}; this.runAim(true, 'cheap'); this.runAim(true, 'smart'); this.runPlan(); }, 700);
      },
      // ---- aims ---------------------------------------------------------------------------
      selectMode(ev) { this.setAim(ev.currentTarget.dataset.idx, true); },
      // the fixed target on the right: 跑车 / 超跑 / 终极 → 全紫 4, 街头 / 经典 / 肌肉 → 全蓝 3 (the mini program's own
      // list is not always right, e.g. 911 RSR 全蓝 4 with 10/7/2). Materials per part: 13 grey, 8 green, 2 kits for both
      // on the standard ladders; replaced by the event's own ladder once the purchase-list data is in (runTierPR)
      fixAim(mats) {
        const d = this.data, id = this.purpleAim();
        if (!id || !d.aims) return;
        const purple = ((d.caritem || {}).Type ?? 3) >= 3, sum = mats || this._fixedMats || [13, 8, 2];
        const aims = d.aims.map(a => (a.id === id ? { ...a, name: purple ? '全紫4配置' : '全蓝3配置', colorIndex: purple ? 'epic' : 'rare', desc: sum[0] + '灰' + sum[1] + '绿' + sum[2] + '套件' } : a));
        const upd = { aims, partModeSumObj: { ...d.partModeSumObj, [id]: sum } };
        if (d.SESelectedPartMode === id) upd.partModeSum = sum;
        this.setData(upd);
        if (d.SESelectedPartMode === id) this.refreshNeed();
      },
      purpleAim() { const a = this.data.aims || []; return a.length > 1 ? a[a.length - 2].id : a.length ? a[0].id : null; },
      setAim(aim, save) {
        const upd = { SESelectedPartMode: aim }, smart = aim === 'smart';
        if (aim !== 'cheap' && !smart) upd.partModeSum = this.data.partModeSumObj[aim];
        // the purchase list follows the chosen target: smart target -> smart list, cheapest -> cheapest list
        const relist = (smart || aim === 'cheap') && smart !== this.data.planSmart;
        if (relist) upd.planSmart = smart;
        this.setData(upd);
        if (relist && this.data.planOn) this.runPlan();
        if (save) {
          const m = wx.getStorageSync('SENoteMulti') || {}, id = this.data.cur_id;
          m[id] ? (m[id].aim = aim) : (m[id] = { aim, m: this.data.OwnedSEMaterials, d: new Date() });
          wx.setStorageSync('SENoteMulti', m);
        }
        this.refreshNeed();
      },
      // per-slot target (need), the free drops counted against it (dropOf) and the totals line (sumcredit)
      refreshNeed() {
        const d = this.data, owned = d.OwnedSEMaterials || {}, need = {}, drop = {}, extra = [];
        let rest = [0, 0, 0], credit = 0;
        if (d.SESelectedPartMode === 'cheap' || d.SESelectedPartMode === 'smart') {
          const p0 = d.SESelectedPartMode === 'smart' ? d.aimSmart : d.aimPlan, p = p0 && p0.ok ? p0 : null;
          for (const i of SLOTS) { need[i] = 0; drop[i] = 0; }
          const used = {};
          if (p) for (const it of p.items) {
            if (it.idx == null) { if (it.buy) extra.push(it.name + ' ×' + it.buy); continue; }
            need[it.idx] += it.gross; drop[it.idx] += it.free; used[it.idx] = (used[it.idx] || 0) + (it.used || 0);
          }
          // plan made with the recorded material: owned material it does not use still counts as "got", so the
          // target grows by that much and the remaining number per slot is exactly what is left to buy
          if (p && p.withOwned) for (const i of SLOTS) need[i] += Math.max(0, (owned[i] || 0) - (used[i] || 0));
          for (const i of SLOTS) {
            const r = Math.max(0, need[i] - drop[i] - (owned[i] || 0)); rest[cls(i)] += r;
            const it = p && p.items.find(x => x.idx === i && x.unit != null);
            credit += r * (it ? it.unit : OLD_PRICE[cls(i)]);
          }
          if (!p) rest = ['–', '–', '–'], credit = '–';
        } else {
          const sum = d.partModeSum || [0, 0, 0];
          for (const i of SLOTS) {
            need[i] = sum[cls(i)]; drop[i] = (d.materialsCount || {})[i] || 0;
            const r = Math.max(0, need[i] - drop[i] - (owned[i] || 0)); rest[cls(i)] += r; credit += r * OLD_PRICE[cls(i)];
          }
        }
        this.setData({ need, dropOf: drop, boardExtra: extra, sumcredit: [...rest, credit] });
      },
      saveOwned(owned) {
        const m = wx.getStorageSync('SENoteMulti') || {}, id = this.data.cur_id;
        m[id] ? (m[id].m = owned) : (m[id] = { aim: this.data.SESelectedPartMode, m: owned, d: new Date() });
        wx.setStorageSync('SENoteMulti', m);
      },
      add(ev) {
        // no cap at the target: a material bought beyond the plan (or not in it) is recorded too, so the purchase list
        // can re-plan around it
        const i = ev.currentTarget.dataset.idx, owned = { ...this.data.OwnedSEMaterials };
        const wasDone = this.data.sumcredit[3] === 0;
        owned[i] = (owned[i] || 0) + 1;
        this.setData({ OwnedSEMaterials: owned }); this.saveOwned(owned); this.ownedChanged(i, 1); this.refreshNeed();
        if (!wasDone && this.data.sumcredit[3] === 0) {
          const self = this;
          wx.showModal({
            title: '完美提车', content: '恭喜您已经达到预定目标，完美提车！是否结束正在跑的[' + (this.data.carname || '') + ']赛事（点“取消”后仍可以手动结束赛事）？',
            confirmText: '结束', cancelText: '取消', success(r) { if (r.confirm) self.finishRace(); },
          });
        }
      },
      sub(ev) {
        const i = ev.currentTarget.dataset.idx, owned = { ...this.data.OwnedSEMaterials };
        if (!(owned[i] > 0)) return;
        owned[i]--; this.setData({ OwnedSEMaterials: owned }); this.saveOwned(owned); this.ownedChanged(i, -1); this.refreshNeed();
      },
      reset() {
        const self = this;
        wx.showModal({
          title: '是否重置', content: '是否重置正在跑的[' + (this.data.carname || '') + ']赛事？【注意】重置后所有记录的材料数据将被清空。',
          confirmText: '重置', confirmColor: '#ff0000', cancelText: '取消',
          success(r) { if (!r.confirm) return; const z = {}; for (const i of SLOTS) z[i] = 0; self.setData({ OwnedSEMaterials: z }); self.saveOwned(z); self.ownedChanged(null, -1); self.refreshNeed(); },
        });
      },
      finishRace() {
        const id = this.data.cur_id;
        if ((wx.getStorageSync('MySeID') || '') == id) wx.setStorageSync('MySeID', '');
        else { const v = wx.getStorageSync('MyVaultIDs') || []; const k = v.findIndex(x => '' + x == id); if (k >= 0) { v.splice(k, 1); wx.setStorageSync('MyVaultIDs', v); } }
        const m = wx.getStorageSync('SENoteMulti') || {}; delete m[id]; wx.setStorageSync('SENoteMulti', m);
        wx.navigateBack();
      },
      // ---- purchase plan ------------------------------------------------------------------
      async planInit() {
        let idx;
        try { idx = await loadIndex(); } catch (e) { this.setData({ aimState: 'err', plan: { error: '采购清单数据加载失败，请检查网络后刷新。' } }); return; }
        const vers = idx.cars[this.data.cur_id] || [];
        // data version + solver code version (generated/config.js): a new solver must not reuse old workers or old cached results
        this.ver = idx.ver + '.' + ((window.__APPCFG__ || {}).seplanCode || ''); this.vers = vers;
        if (!vers.length) { this.setData({ planOn: false, aimState: 'none', smartState: 'none' }); if (['cheap', 'smart'].includes(this.data.SESelectedPartMode)) this.setAim(this.purpleAim(), true); return; }
        const saved = (wx.getStorageSync('SEPlanVer') || {})[this.data.cur_id];
        const v = Math.max(0, vers.findIndex(x => x.k === saved));
        this.setData({
          planOn: true,
          planVers: vers.map((x, i) => ({ label: (x.kind === 'vault' ? '保存库' : '限时赛') + (fmtDate(x.t) ? ' · ' + fmtDate(x.t) : '') + (i === 0 ? '（最新）' : '') })),
        });
        this.useVersion(v);
      },
      useVersion(v) {
        const x = this.vers[v];
        this.setData({
          planVer: v, planGate: x.gates.length - 1, planMode: 'shop', planScope: this.savedScope(),
          planGates: x.gates.map((g, i) => ({ label: '第 ' + g[0] + ' 天 · 第 ' + g[1] + ' 场 · ' + g[2] + ' PR' + (i === x.gates.length - 1 ? '（最后一道锁）' : '') })),
        });
        this.runAim(); this.runPlan(); this.runTierPR();
      },
      // garage PR of the fixed target shown on the right (全紫 4 …), at the event's last lock star
      runTierPR() {
        const x = this.vers[this.data.planVer], id = this.purpleAim(), aim = (this.data.aims || []).find(a => a.id === id);
        const m = aim && /^全(灰|绿|蓝|紫|金)(\d+)配置$/.exec(aim.name);
        this.setData({ tierPR: null });
        if (!m) return;
        const tier = ['灰', '绿', '蓝', '紫', '金'].indexOf(m[1]) + 1, q = +m[2];
        solve('tier:' + this.__key, this.ver, { f: x.f, tier: [tier, q] }).then(r => {
          this.setData({ tierPR: r && r.ok ? r : null });
          if (r && r.mats && r.mats.join() !== (this.data.partModeSumObj[id] || []).join()) { this._fixedMats = r.mats; this.fixAim(r.mats); }
        }, () => {});
      },
      planPickVer(ev) {
        const v = Number(ev.detail.value), all = wx.getStorageSync('SEPlanVer') || {};
        all[this.data.cur_id] = this.vers[v].k; wx.setStorageSync('SEPlanVer', all);
        this.useVersion(v);
      },
      planPickGate(ev) { this.setData({ planGate: Number(ev.detail.value) }); this.runPlan(); },
      // the scope drives the parts target too (最省钱 / 智能 above follow it) and is saved with this car's record
      planPickScope(ev) {
        const scope = ev.currentTarget.dataset.v;
        if (scope === this.data.planScope) return;
        this.setData({ planScope: scope });
        const m = wx.getStorageSync('SENoteMulti') || {}, id = this.data.cur_id;
        m[id] ? (m[id].scope = scope) : (m[id] = { aim: this.data.SESelectedPartMode, m: this.data.OwnedSEMaterials, d: new Date(), scope });
        wx.setStorageSync('SENoteMulti', m);
        this.runAim(); this.runPlan();
      },
      // default 每道锁都要过; 只看这道锁 only when chosen for this car
      savedScope() { const n = (wx.getStorageSync('SENoteMulti') || {})[this.data.cur_id]; return n && n.scope === 'last' ? 'last' : 'route'; },
      planPickMode(ev) { this.setData({ planMode: ev.currentTarget.dataset.v }); this.runPlan(); },
      planPickOwned(ev) { this.setData({ planOwned: ev.currentTarget.dataset.v === 'on' }); this.runAim(true); this.runPlan(); },
      planPickSmart(ev) { this.setData({ planSmart: ev.currentTarget.dataset.v === 'smart' }); this.runPlan(); },
      // the material record changed (slot i, +1 got / -1 undo). A material the plan was going to buy anyway leaves
      // that plan the cheapest one, so it is just moved from "to buy" to "got" at once, with no re-plan. Anything else
      // (bought beyond the plan or outside it, undo, reset) re-plans once the taps stop.
      ownedChanged(i, delta) {
        if (!this.data.planOn || !this.data.planOwned) return;
        const stale = this._stale || (this._stale = {});
        for (const k of ['aimPlan', 'aimSmart', 'plan']) {
          const p = this.data[k];
          if (delta > 0 && p && p.ok && this.takeFromPlan(k, p, i)) continue;
          stale[k] = true;
        }
        clearTimeout(this._ownedT);
        if (stale.aimPlan || stale.aimSmart || stale.plan) this._ownedT = setTimeout(() => {
          const s = this._stale; this._stale = {};
          if (s.aimPlan) this.runAim(true, 'cheap');
          if (s.aimSmart) this.runAim(true, 'smart');
          if (s.plan) this.runPlan();
        }, 1200);
      },
      // one more of slot i is in hand: if plan k still had it to buy, update k in place and return true
      takeFromPlan(k, p, i) {
        const it = p.items.find(x => x.idx == i);
        if (!it) return false;
        // a plan made without the record subtracts 已获得 itself when it is shown: only check it is still within the plan
        if (!p.withOwned) return (this.data.OwnedSEMaterials[i] || 0) <= it.buy;
        if (!(it.buy > 0)) return false;
        const unit = it.unit || 0;
        const items = p.items.map(x => (x === it ? { ...x, buy: x.buy - 1, used: (x.used || 0) + 1 } : x));
        // the first lock that buys it now buys one less; that lock and every later one cost one unit less in total
        let from = -1;
        const locks = (p.locks || []).map((l, j) => {
          let buys = l.buys, shop = l.shop;
          if (from < 0) {
            const parts = l.buys === '无' ? [] : l.buys.split('、'), at = parts.findIndex(x => x.startsWith(it.name + ' ×'));
            if (at >= 0) {
              from = j; const n = +parts[at].slice(it.name.length + 2) - 1;
              if (n > 0) parts[at] = it.name + ' ×' + n; else parts.splice(at, 1);
              buys = parts.join('、') || '无'; shop -= unit;
            }
          }
          return from >= 0 ? { ...l, buys, shop, cum: l.cum - unit } : l;
        });
        const tier = (p.tier || [0, 0, 0]).slice(); tier[cls(i)] = Math.max(0, tier[cls(i)] - 1);
        const np = { ...p, items, locks, tier, shop: p.shop - unit, total: p.total - unit };
        this.setData({ [k]: np });
        // keep it under the new material record too, so the next visit does not solve it again
        // (not while a re-plan of it is pending or running: what is shown is then older than the record)
        const m = this._msg && this._msg[k], tag = { aimPlan: 'aim:', aimSmart: 'smart:', plan: 'plan:' }[k] + this.__key;
        if (m && !jobs[tag] && !(this._stale && this._stale[k])) { const nm = { ...m, owned: this.ownedMsg() }; this._msg[k] = nm; cachePut(cacheKey(this.ver, nm), JSON.parse(JSON.stringify(np))); }
        return true;
      },
      // recorded material (已获得) as a plain object for the worker — the page data is a reactive proxy
      ownedMsg() { return this.data.planOwned ? Object.fromEntries(Object.entries(this.data.OwnedSEMaterials || {}).filter(([, n]) => n > 0)) : null; },
      // aim = the last lock, fewest shop credits, with the recorded material counted as in hand; the scope follows the
      // purchase list's 只看这道锁 / 每道锁都要过 switch; keep = leave the current target on screen until the new one is ready
      // which: 'cheap' / 'smart' / both (default)
      runAim(keep, which) {
        const x = this.vers[this.data.planVer];
        for (const kind of which ? [which] : ['cheap', 'smart']) {
          const smart = kind === 'smart', pk = smart ? 'aimSmart' : 'aimPlan', sk = smart ? 'smartState' : 'aimState';
          if (!keep) { this.setData({ [sk]: 'busy', [pk]: null }); this.refreshNeed(); }
          const msg = { f: x.f, last: x.gates.length - 1, mode: 'shop', scope: this.data.planScope, owned: this.ownedMsg(), smart, nobuy: this.nobuyMsg() };
          solve((smart ? 'smart:' : 'aim:') + this.__key, this.ver, msg).then(r => {
            (this._msg || (this._msg = {}))[pk] = msg;
            r = withNote(x.k, r);
            this.setData({ [pk]: r, [sk]: r.ok ? 'ok' : 'err' }); this.refreshNeed(); this.reconcileRoute();
          }, () => {});
        }
      },
      // 每道锁都要过: the full-route search is cut off at a node / time limit on big events, and the smart plan (a
      // capped search: fewer choices, so it can finish) sometimes comes out cheaper. It passes every lock too, so the
      // cheapest shown is the lower of the two — for the parts target and for the purchase list at the last lock.
      reconcileRoute() {
        const d = this.data, x = this.vers && this.vers[d.planVer];
        if (d.planScope !== 'route' || !x) return;
        const a = d.aimPlan, sm = d.aimSmart, upd = {}, isRoute = r => r && r.ok && r.scope === 'route';
        let best = isRoute(a) ? a : null;
        if (best && isRoute(sm) && sm.withOwned === best.withOwned && sm.shop < best.shop) {
          best = { ...sm, ref: best.ref }; delete best.smart; upd.aimPlan = best;
        }
        const p = d.plan;
        if (best && isRoute(p) && !d.planSmart && d.planMode === 'shop' && d.planGate === x.gates.length - 1 && p.withOwned === best.withOwned && best.shop < p.shop)
          upd.plan = { ...best, ref: p.ref };
        if (Object.keys(upd).length) { this.setData(upd); this.refreshNeed(); }
      },
      runPlan() {
        const x = this.vers[this.data.planVer];
        this.setData({ planBusy: true });
        const msg = { f: x.f, last: this.data.planGate, mode: this.data.planMode, scope: this.data.planScope, owned: this.ownedMsg(), smart: this.data.planSmart, nobuy: this.nobuyMsg() };
        solve('plan:' + this.__key, this.ver, msg).then(r => {
          (this._msg || (this._msg = {})).plan = msg;
          r = withNote(x.k, r);
          this.setData({ plan: r, planBusy: false }); this.reconcileRoute();
        }, () => {});
      },
    });
  });
})();
