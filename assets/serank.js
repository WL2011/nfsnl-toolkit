/*
 * 特殊赛提车排行（pages/serank/serank，网站自己加的页面，模板 views/pages/serank.html）：
 * 每个特殊赛过最后一道锁最少要花多少商店采购积分 / 总积分，数据 data/seplan/rank.json（tools/seplan-rank.js，采购清单
 * 同一个求解器），赛事天数和保存库分组 data/seplan/meta.json（游戏数据）。
 *  - 筛选：版本（保存库 / 限时赛 = 保存库里没有的车 / 全部）、分类（剧情 / 赏金）、赏金档位 1–5、天数、类别、稀有度、快车道、废料车、有系列赛
 *  - 每辆车默认只算一个版本：所选范围里最新的那个
 *  - 赛事类型、名称按各版本自己的（meta.json：游戏里的赛事标题），「快车道」「废料车」「系列赛」标签按车
 *  - 设置存在本地（SERankSet）；点一行打开该特殊赛
 */
(function () {
  const ROUTE = 'pages/serank/serank', KEY = 'SERankSet';
  const RARITY = ['普通', '罕见', '稀有', '史诗', '传奇'];
  const SE_TYPES = ['剧情赛', 'XRC', '快车道', '试炼赛', '突围赛', '车队试炼', 'B.R.A.V.O.'];
  const DEF = { by: 'shop', kind: 'vault', one: true, cat: '', tiers: [], days: [], types: [], rar: [], fast: 'show', waste: 'show', series: 'all', all: false };
  const LIMIT = 50;
  let dataP = null;
  const load = () => dataP || (dataP = Promise.all(['data/seplan/rank.json', 'data/seplan/meta.json'].map(u => fetch(u, { cache: 'no-cache' }).then(r => {
    if (!r.ok) throw new Error(r.status); return r.json();
  }))).catch(e => { dataP = null; throw e; }));

  window.__pagePatches = window.__pagePatches || [];
  window.__pagePatches.push(function (defs, req) {
    const data = req('data/data.js'), sesM = req('data/ses.js'), seriesM = req('data/series.js');
    const cars = data.cars, ses = { ...(sesM.sesX || {}), ...(sesM.ses || {}) };
    const seriesOf = {};
    for (const s of seriesM.series || []) for (const c of s.cars || []) (seriesOf[c] = seriesOf[c] || []).push(s.name2052 || s.name1033 || '');

    defs[ROUTE] = {
      data: {
        state: 'busy', error: '', set: { ...DEF }, rows: [], total: 0, shown: 0, lang: 0,
        rarityNames: RARITY, typeNames: data.Types2052 || [], BPColors: data.BPColors || [], dayList: [], tierList: [1, 2, 3, 4, 5],
      },
      onLoad() {
        const saved = wx.getStorageSync(KEY), set = { ...DEF };
        if (saved && typeof saved === 'object') for (const k of Object.keys(DEF)) if (saved[k] !== undefined && typeof saved[k] === typeof DEF[k]) set[k] = saved[k];
        const lm = wx.getStorageSync('langMode');
        this.setData({ set, lang: typeof lm === 'number' ? lm : 0 });
        load().then(([rank, meta]) => {
          this.rank = rank; this.meta = meta; this.inVault = new Set(rank.rows.filter(r => r.kind === 'vault').map(r => r.id));
          const days = [...new Set(rank.rows.map(r => (meta.events[r.f] || {}).days).filter(Boolean))].sort((a, b) => a - b);
          this.setData({ state: 'ok', dayList: days });
          this.apply();
        }, () => this.setData({ state: 'err', error: '排行数据加载失败，请检查网络后刷新。' }));
      },
      // ---- settings ----
      setOpt(ev) { const { k, v } = ev.currentTarget.dataset; this.update({ [k]: v }); },
      toggleOpt(ev) {
        const { k, v } = ev.currentTarget.dataset, list = [...this.data.set[k]], at = list.indexOf(v);
        if (at >= 0) list.splice(at, 1); else list.push(v);
        this.update({ [k]: list });
      },
      toggleOne() { this.update({ one: !this.data.set.one }); },
      showAll() { this.update({ all: !this.data.set.all }); },
      reset() { this.update({ ...DEF }); },
      update(patch) {
        const set = { ...this.data.set, ...patch };
        if (patch.cat !== undefined && patch.cat !== 'bounty') set.tiers = [];
        this.setData({ set }); wx.setStorageSync(KEY, set); this.apply();
      },
      open(ev) {
        const id = ev.currentTarget.dataset.id;
        wx.navigateTo({ url: ((sesM.ses || {})[id] ? '../se/se?id=' : '../car/car?id=') + id });
      },
      // ---- the list ----
      apply() {
        if (!this.rank) return;
        const s = this.data.set, meta = this.meta, G = meta.groups, lm = this.data.lang;
        const nameOf = c => String((lm == 0 ? c.Name2052 : lm == 1 ? c.Name3076 : lm == 3 ? c.Name1041 : c.Name) || c.Name || '');
        const seen = new Set(), list = [];
        for (const r of this.rank.rows) {
          if (r.shop == null) continue;
          if (s.kind !== 'all' && r.kind !== s.kind) continue;
          if (s.kind === 'live' && this.inVault.has(r.id)) continue;   // 限时赛 = cars the vault does not have
          if (s.one && seen.has(r.id)) continue;           // rows are newest first per car
          const c = cars[r.id]; if (!c) continue;
          const m = meta.events[r.f] || {}, g = m.group && G[m.group], se = ses[r.id] || {};
          const fast = se.Type === 2, waste = !!c.CanWasteBuy, series = seriesOf[r.id] || null;
          if (s.cat && (!g || g.cat !== s.cat)) continue;
          if (s.tiers.length && !(g && g.cat === 'bounty' && s.tiers.includes(g.n))) continue;
          if (s.days.length && !s.days.includes(m.days)) continue;
          if (s.types.length && !s.types.includes(c.Type)) continue;
          if (s.rar.length && !s.rar.includes(c.BPColor)) continue;
          if ((s.fast === 'hide' && fast) || (s.fast === 'only' && !fast)) continue;
          if ((s.waste === 'hide' && waste) || (s.waste === 'only' && !waste)) continue;
          if (s.series === 'only' && !series) continue;
          seen.add(r.id);
          const n = nameOf(c), sp = n.indexOf(' ');
          list.push({
            id: r.id, f: r.f, brand: sp > 0 ? n.slice(0, sp) : '', name: sp > 0 ? n.slice(sp + 1) : n, BPColor: c.BPColor,
            // the version's own event: title from the game (story / XRC / B.R.A.V.O. names; Proving Grounds etc. are just "type: car")
            type: SE_TYPES[m.type ?? se.Type] || '', kind: r.kind,
            ev: [0, 1, 6].includes(m.type ?? se.Type) ? ((lm == 2 ? m.en : m.zh) || m.en || se.Name || '') : '',
            group: g ? (g.cat === 'bounty' ? '赏金 ' + g.n : (lm == 2 ? g.en : g.zh)) : (r.kind === 'vault' ? '保存库' : '限时赛'),
            days: m.days || null, wall: r.wall, star: r.star, shop: r.shop, totalCost: r.total ?? null,
            fast, waste, series, cost: s.by === 'total' ? (r.total ?? Infinity) : r.shop,
          });
        }
        list.sort((a, b) => a.cost - b.cost || a.shop - b.shop || a.id - b.id);
        list.forEach((x, i) => { x.rank = i + 1; });
        this.setData({ rows: s.all ? list : list.slice(0, LIMIT), total: list.length, shown: Math.min(list.length, s.all ? list.length : LIMIT) });
      },
    };
  });
})();
