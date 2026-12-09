/*
 * 「赛车」首页（pages/index/index）加筛选和排序：
 *  - 排序：默认（游戏顺序）/ PR 从低到高 / PR 从高到低，PR 可选满星或初始
 *  - 筛选：稀有度、特殊赛类型、标签（和搜索页同一套：有特殊赛、有系列赛、地下赛用车……），同组多选为「或」，标签之间为「且」
 *  - 作用在当前类别标签（收藏 / 全部 / 街头……）里；设置存在本地（IndexFilter），下次进来还在
 * 没有任何筛选和排序时页面照原样显示（快速定位等原功能不受影响）。
 */
(function () {
  const ROUTE = 'pages/index/index', KEY = 'IndexFilter';
  const RARITY = ['普通', '罕见', '稀有', '史诗', '传奇'];
  // index = Type in the mini program's ses / sesX data (same as assets/search.js)
  const SE_TYPES = ['剧情赛', 'XRC', '快车道', '试炼赛', '突围赛', '车队试炼', 'B.R.A.V.O.'];
  const TAGS = [
    { k: 'HasSEs', t: '有特殊赛' }, { k: 'HasSeries', t: '有系列赛' }, { k: 'HasSePartData', t: '有零件数据' }, { k: 'Under', t: '地下赛用车' },
    { k: 'inPC', t: '金箱子' }, { k: 'crew', t: '车队箱' }, { k: 'CanWasteBuy', t: '废料兑换' }, { k: 'inVault', t: '保存库' },
  ];
  const EMPTY = () => ({ r: [], s: [], g: [] });

  window.__pagePatches = window.__pagePatches || [];
  window.__pagePatches.push(function (defs, req) {
    const def = defs[ROUTE];
    if (!def) return;
    const sesMod = req('data/ses.js'), SE = {};
    for (const src of [sesMod.sesX || {}, sesMod.ses || {}]) for (const k of Object.keys(src)) SE[k] = src[k].Type;
    const seTypes = SE_TYPES.map((cn, v) => ({ v, cn, n: Object.values(SE).filter(t => t === v).length })).filter(t => t.n);

    Object.assign(def.data, {
      cf: EMPTY(), cfSort: '', cfBy: 1, cfOpen: false, cfOn: false, cfList: [], cfCount: 0,
      cfRarity: RARITY, cfSeTypes: seTypes, cfTags: TAGS,
    });
    const orig = { onLoad: def.onLoad, onShow: def.onShow, switchTab: def.switchTab };

    Object.assign(def, {
      onLoad(o) {
        const r = orig.onLoad && orig.onLoad.call(this, o);
        const saved = wx.getStorageSync(KEY);
        if (saved && typeof saved === 'object') {
          const cf = EMPTY();
          for (const g of ['r', 's', 'g']) if (Array.isArray(saved.cf && saved.cf[g])) cf[g] = saved.cf[g];
          this.setData({ cf, cfSort: ['asc', 'desc'].includes(saved.sort) ? saved.sort : '', cfBy: saved.by === 0 ? 0 : 1 });
        }
        this.cfApply();
        return r;
      },
      onShow(o) { const r = orig.onShow && orig.onShow.call(this, o); this.cfApply(); return r; },
      switchTab(ev) { const r = orig.switchTab && orig.switchTab.call(this, ev); this.cfApply(); return r; },

      cfToggleOpen() { this.setData({ cfOpen: !this.data.cfOpen }); },
      cfToggle(ev) {
        const { g, v } = ev.currentTarget.dataset, cf = { r: [...this.data.cf.r], s: [...this.data.cf.s], g: [...this.data.cf.g] };
        const at = cf[g].indexOf(v);
        if (at >= 0) cf[g].splice(at, 1); else cf[g].push(v);
        this.setData({ cf }); this.cfSave(); this.cfApply();
      },
      cfSetSort(ev) { this.setData({ cfSort: ev.currentTarget.dataset.v }); this.cfSave(); this.cfApply(); },
      cfSetBy(ev) { this.setData({ cfBy: +ev.currentTarget.dataset.v }); this.cfSave(); this.cfApply(); },
      cfClear() { this.setData({ cf: EMPTY(), cfSort: '' }); this.cfSave(); this.cfApply(); },
      cfSave() { const d = this.data; wx.setStorageSync(KEY, { cf: d.cf, sort: d.cfSort, by: d.cfBy }); },

      // the cars of the current tab that pass the filters, in the chosen order (cfOn false = show the page as it was)
      cfApply() {
        const d = this.data, f = d.cf || EMPTY(), count = f.r.length + f.s.length + f.g.length;
        if (!count && !d.cfSort) { if (d.cfOn || d.cfCount) this.setData({ cfOn: false, cfList: [], cfCount: 0 }); return; }
        const tab = d.currentNavtab;
        const base = tab == -2 ? (d.collectionlistCars || []) : (d.Cars || []).filter(c => tab == -1 || c.Type == tab);
        const list = base.map((c, i) => ({ c, i })).filter(({ c }) => c &&
          (!f.r.length || f.r.includes(c.BPColor)) &&
          (!f.s.length || (SE[c.ID] != null && f.s.includes(SE[c.ID]))) &&
          (!f.g.length || f.g.every(k => c[k])));
        if (d.cfSort) {
          const by = d.cfBy, pr = c => (c.PR && c.PR[by]) || 0, dir = d.cfSort === 'asc' ? 1 : -1;
          list.sort((a, b) => dir * (pr(a.c) - pr(b.c)) || a.i - b.i);
        }
        this.setData({ cfOn: true, cfList: list.map(x => x.c), cfCount: count });
      },
    });
  });
})();
