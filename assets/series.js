/*
 * 系列赛页面逻辑（替换小程序 lstseries / series 两页的原逻辑）。
 *  - 每个系列赛汇总：章 / 关、PR 范围、全通金币 / 现金 / 声望、蓝图（按数量计）、零件、扫描器材料、最终奖励
 *  - 一览：封面卡片墙；搜索（系列赛名或用车，中英文）、按用车类别筛选、排序
 *  - 详情：每关奖励先整理成 { kind, img, label, sub, r, car } 再交给模板
 * 奖励格子（小程序 data/series.js 的格式）：[0, 车 ID, 数量?] 蓝图，[1, 材料 ID] 材料，[2, n] 金币，[3, n] 现金，
 * [4, [星 a, 星 b, 车类, 稀有度, 零件类型]] 零件。封面来自游戏 UI 包（overrides 的 series.covers，build 注入为 cover）。
 */
(function () {
  const LIST = 'pages/lstseries/lstseries', DETAIL = 'pages/series/series';
  // images: textures unpacked from the game (img/cars = car card renders, img/mats = materials / kits / scanners by mini program id,
  // img/parts = part icons by type and grade, img/rewards = gold / cash); no screenshots
  const PART_TEX = ['Engine', 'Turbo', 'Gearbox', 'Tyres', 'ECU', 'Nitro'], PART_GRADE = ['A', 'B', 'C', 'D', 'F', 'F'];
  const carImg = id => 'img/cars/' + id + '.webp';
  const STARS = { 24: '★★☆☆', 34: '★★★☆', 44: '★★★★', 35: '★★★☆☆', 45: '★★★★☆', 55: '★★★★★', 46: '★★★★☆☆', 56: '★★★★★☆', 66: '★★★★★★',
    57: '★★★★★☆☆', 67: '★★★★★★☆', 77: '★★★★★★★', 78: '★★★★★★★☆', 88: '★★★★★★★★' };
  const RAR = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'black'];
  const RAR_CN = ['灰', '绿', '蓝', '紫', '金', '黑'];
  const SORTS = [{ v: 'def', t: '游戏顺序' }, { v: 'pra', t: 'PR 从低到高' }, { v: 'prd', t: 'PR 从高到低' }, { v: 'stages', t: '关卡数' }, { v: 'bp', t: '蓝图数' }];
  const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const norm = s => String(s || '').toLowerCase().replace(/[\s\-_.·'’()（）]/g, '');

  let M = null; // { cars, mats, partTypes, carTypes, series }
  function mods(req) {
    if (M) return M;
    const d = req('data/data.js'), p = req('data/parts.js');
    M = { cars: d.cars, BPColors: d.BPColors, mats: p.materials, partTypes: p.PartTypes2052, carTypes: d.Types2052, series: req('data/series.js').series };
    return M;
  }
  const carName = c => (c && (c.Name2052 || c.Name)) || '';

  // one reward cell -> display info
  function cell(c) {
    const { cars, BPColors, mats, partTypes, carTypes } = M;
    if (!c) return null;
    switch (c[0]) {
      case 0: { const car = cars[c[1]] || {}; return { kind: 'bp', img: carImg(c[1]), label: car.ShortName || '?', sub: '蓝图 × ' + (c[2] || 1), r: BPColors[car.BPColor], car: c[1], n: c[2] || 1 }; }
      case 1: { const m = mats[c[1]] || {}; return { kind: 'mat', img: 'img/mats/' + c[1] + '.webp', label: m.name2052 || '材料', sub: '材料' }; }
      case 2: return { kind: 'gold', img: 'img/rewards/gold.webp', label: fmt(c[1]), sub: '金币', n: c[1] };
      case 3: return { kind: 'cash', img: 'img/rewards/cash.webp', label: fmt(c[1]), sub: '现金', n: c[1] };
      case 4: { const p = c[1]; return { kind: 'part', img: 'img/parts/' + PART_TEX[p[4] - 1] + '_' + PART_GRADE[p[3] - 1] + '.webp', label: (carTypes[p[2]] || '') + (partTypes[p[4] - 1] || '零件'), sub: RAR_CN[p[3] - 1] + ' ' + (STARS['' + p[0] + p[1]] || ''), r: RAR[p[3] - 1] }; }
    }
    return { kind: '?', label: '?', sub: '' };
  }

  // per-series summary (cached on the object)
  function sum(s, i) {
    if (s._sum) return s._sum;
    const { cars } = M;
    const all = [].concat(...s.chapters, s.chapter_reward);
    let gold = 0, cash = 0; const bps = {}, parts = [], scan = [];
    for (const c of all) {
      if (c[0] === 0) bps[c[1]] = (bps[c[1]] || 0) + (c[2] || 1);
      else if (c[0] === 1 && +c[1] > 60) scan.push(c[1]); // 61-66: scanner materials (as the mini program counts them)
      else if (c[0] === 2) gold += c[1];
      else if (c[0] === 3) cash += c[1];
      else if (c[0] === 4) parts.push(cell(c));
    }
    const prs = s.PRLimit.filter(Boolean);
    const stages = s.chapters.reduce((a, c) => a + c.length, 0);
    const rep = s.chapters.reduce((a, c, k) => a + c.length * (s.rep_reward[k] || 0), 0);
    const carList = s.cars.map(id => ({ id, name: carName(cars[id]), short: (cars[id] || {}).ShortName || '?', r: M.BPColors[(cars[id] || {}).BPColor], type: (cars[id] || {}).Type, img: carImg(id) }));
    const bpList = Object.keys(bps).map(id => ({ id: +id, short: (cars[id] || {}).ShortName || '?', n: bps[id], r: M.BPColors[(cars[id] || {}).BPColor], img: carImg(id) })).sort((a, b) => b.n - a.n);
    s._sum = {
      index: i, name: s.name2052, en: s.name1033, cover: s.cover || '', note: s.note || '',
      chapters: s.chapters.length, stages, fuel: s.fuel, fuelAll: stages * s.fuel,
      prMin: prs.length ? Math.min(...prs) : 0, prMax: prs.length ? Math.max(...prs) : 0,
      gold, cash, goldT: fmt(gold), cashT: fmt(cash), rep: fmt(rep),
      cars: carList, types: [...new Set(carList.map(c => c.type))], bps: bpList, bpTotal: bpList.reduce((a, b) => a + b.n, 0),
      parts, scan: scan.map(m => (M.mats[m] || {}).name2052 || m),
      final: cell(s.chapter_reward[s.chapter_reward.length - 1]),
      key: norm([s.name2052, s.name1033, s.name3076, ...carList.map(c => c.name + ' ' + c.short + ' ' + ((cars[c.id] || {}).Name || ''))].join(' ')),
    };
    return s._sum;
  }

  window.__pagePatches = window.__pagePatches || [];
  window.__pagePatches.push(function (defs, req) {
    // ---------------- 一览 ----------------
    if (defs[LIST]) defs[LIST] = {
      data: { items: [], shown: [], query: '', cls: -1, sortBy: 'def', sorts: SORTS, clsList: [], total: 0 },
      onLoad() {
        mods(req);
        const items = M.series.map((s, i) => sum(s, i));
        const clsList = M.carTypes.map((t, i) => ({ v: i, t, n: items.filter(x => x.types.includes(i)).length })).filter(c => c.n);
        this.setData({ items, clsList, total: items.length });
        this.run();
      },
      run() {
        const q = norm(this.data.query).split(/\s+/).filter(Boolean), cls = +this.data.cls;
        let r = this.data.items.filter(x => (cls < 0 || x.types.includes(cls)) && q.every(w => x.key.includes(w)));
        const by = this.data.sortBy;
        if (by === 'pra') r = r.slice().sort((a, b) => a.prMax - b.prMax);
        else if (by === 'prd') r = r.slice().sort((a, b) => b.prMax - a.prMax);
        else if (by === 'stages') r = r.slice().sort((a, b) => b.stages - a.stages);
        else if (by === 'bp') r = r.slice().sort((a, b) => b.bpTotal - a.bpTotal);
        this.setData({ shown: r });
      },
      onQuery(ev) { this.setData({ query: ev.detail.value }); this.run(); },
      clearQuery() { this.setData({ query: '' }); this.run(); },
      setCls(ev) { const v = +ev.currentTarget.dataset.v; this.setData({ cls: this.data.cls === v ? -1 : v }); this.run(); },
      setSort(ev) { this.setData({ sortBy: ev.currentTarget.dataset.v }); this.run(); },
      open(ev) { wx.navigateTo({ url: '../series/series?id=' + ev.currentTarget.dataset.idx }); },
      carNavi(ev) { wx.navigateTo({ url: '../car/car?id=' + ev.currentTarget.dataset.idx }); },
    };

    // ---------------- 详情 ----------------
    if (defs[DETAIL]) defs[DETAIL] = {
      data: { sr: null, chapters: [], missing: false },
      onLoad(o) {
        mods(req);
        const i = +(o && o.id), s = M.series[i];
        if (!s) { this.setData({ missing: true }); return; }
        const sr = sum(s, i);
        const last = s.chapters.length - 1;
        const chapters = s.chapters.map((evs, k) => ({
          no: k + 1, pr: s.PRLimit[k] || 0, rep: s.rep_reward[k] || 0,
          stages: evs.map((c, j) => Object.assign({ no: (k + 1) + '-' + (j + 1) }, cell(c))),
          reward: Object.assign({ no: k === last ? '系列奖励' : '章节奖励' }, cell(s.chapter_reward[k])),
          cash: evs.reduce((a, c) => a + (c[0] === 3 ? c[1] : 0), 0),
        }));
        // stages on one row up to 6, else two even rows
        chapters.forEach(c => { c.cashT = fmt(c.cash); const n = c.stages.length; c.cols = n <= 6 ? n : Math.ceil(n / 2); });
        this.setData({ sr, chapters });
        if (wx.setNavigationBarTitle) wx.setNavigationBarTitle({ title: s.name2052 });
      },
      carNavi(ev) { wx.navigateTo({ url: '../car/car?id=' + ev.currentTarget.dataset.idx }); },
      preview() { const c = this.data.sr && this.data.sr.cover; if (c) wx.previewImage({ urls: [c], current: c }); },
    };
  });
})();
