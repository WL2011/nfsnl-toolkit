/*
 * 系列赛页面逻辑（替换小程序 lstseries / series 两页的原逻辑）。
 *  - 每个系列赛汇总：章 / 关、PR 范围、全通金条 / 现金 / 声望、蓝图（按数量计）、零件、扫描器材料、最终奖励
 *  - 一览：封面卡片墙；搜索（系列赛名或用车，中英文）、按用车类别筛选、排序
 *  - 详情：每关奖励先整理成 { kind, img, label, sub, r, car } 再交给模板
 *  - 语言：跟随侧栏的 中 / EN（存为小程序的 langMode：0 简体，2 英文）；英文时名称、车名、材料、零件和页面文字都用英文
 * 奖励格子（小程序 data/series.js 的格式）：[0, 车 ID, 数量?] 蓝图，[1, 材料 ID] 材料，[2, n] 金条，[3, n] 现金，
 * [4, [星 a, 星 b, 车类, 稀有度, 零件类型]] 零件。封面来自游戏 UI 包（overrides 的 series.covers，build 注入为 cover）。
 */
(function () {
  const LIST = 'pages/lstseries/lstseries', DETAIL = 'pages/series/series';
  // images: textures unpacked from the game (img/cars = car card renders, img/mats = materials / kits / scanners by mini program id,
  // img/parts = part icons by type and grade, img/rewards = gold bars / cash); no screenshots
  const PART_TEX = ['Engine', 'Turbo', 'Gearbox', 'Tyres', 'ECU', 'Nitro'], PART_GRADE = ['A', 'B', 'C', 'D', 'F', 'F'];
  const carImg = id => 'img/cars/' + id + '.webp';
  const STARS = { 24: '★★☆☆', 34: '★★★☆', 44: '★★★★', 35: '★★★☆☆', 45: '★★★★☆', 55: '★★★★★', 46: '★★★★☆☆', 56: '★★★★★☆', 66: '★★★★★★',
    57: '★★★★★☆☆', 67: '★★★★★★☆', 77: '★★★★★★★', 78: '★★★★★★★☆', 88: '★★★★★★★★' };
  const RAR = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'black'];
  const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const norm = s => String(s || '').toLowerCase().replace(/[\s\-_.·'’()（）]/g, '');

  // UI text
  const TEXT = {
    zh: {
      rar: ['灰', '绿', '蓝', '紫', '金', '黑'], carTypes: null, partTypes: null, part: '零件', mat: '材料', bp: '蓝图', gold: '金条', cash: '现金',
      sorts: ['游戏顺序', 'PR 从低到高', 'PR 从高到低', '关卡数', '蓝图数'], search: '搜索系列赛或用车，例：AE86、Koenigsegg、法拉利',
      cls: '用车类别', count: '个系列赛', none: '没有符合条件的系列赛', missing: '找不到这个系列赛', ch: '章', st: '关', fuel: '燃油',
      final: '系列奖励', chReward: '章节奖励', kicker: '车辆系列赛', pr: 'PR 限制', sched: '赛程', fuelEach: '燃油（每关 {n}）', rep: '声望',
      parts: '零件', scan: '扫描器材料', chapter: '第 {n} 章', repEach: '每关声望 {n}', cashCh: '现金 {n}',
    },
    en: {
      rar: ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Black'], carTypes: ['Street', 'Classic', 'Muscle', 'Sports', 'Super', 'Hyper'],
      partTypes: ['Engine', 'Turbo', 'Gearbox', 'Wheels', 'ECU', 'Nitro', 'Generic'], part: 'Part', mat: 'Material', bp: 'Blueprints', gold: 'Gold', cash: 'Cash',
      sorts: ['Game order', 'PR low → high', 'PR high → low', 'Most races', 'Most blueprints'], search: 'Search series or cars, e.g. AE86, Koenigsegg, Ferrari',
      cls: 'Car class', count: 'series', none: 'No series match', missing: 'Series not found', ch: 'chapters', st: 'races', fuel: 'fuel',
      final: 'Series reward', chReward: 'Chapter reward', kicker: 'CAR SERIES', pr: 'PR limit', sched: 'Schedule', fuelEach: 'Fuel ({n} per race)', rep: 'Rep',
      parts: 'Parts', scan: 'Scanners', chapter: 'Chapter {n}', repEach: '{n} rep per race', cashCh: 'Cash {n}',
    },
  };
  const SORT_V = ['def', 'pra', 'prd', 'stages', 'bp'];
  const lang = () => (wx.getStorageSync('langMode') === 2 ? 'en' : 'zh');
  const fill = (s, n) => s.replace('{n}', n);

  let M = null, L = 'zh', T = TEXT.zh;
  function mods(req) {
    L = lang(); T = TEXT[L];
    if (!M) {
      const d = req('data/data.js'), p = req('data/parts.js');
      M = { cars: d.cars, BPColors: d.BPColors, mats: p.materials, series: req('data/series.js').series, carTypesZh: d.Types2052, partTypesZh: p.PartTypes2052 };
    }
    M.carTypes = T.carTypes || M.carTypesZh; M.partTypes = T.partTypes || M.partTypesZh;
    return M;
  }
  const carName = c => (c && (L === 'en' ? c.Name : (c.Name2052 || c.Name))) || '';
  const sName = s => (L === 'en' ? s.name1033 || s.name2052 : s.name2052);
  const sAlt = s => (L === 'en' ? s.name2052 : s.name1033);

  // one reward cell -> display info
  function cell(c) {
    const { cars, BPColors, mats, partTypes, carTypes } = M;
    if (!c) return null;
    switch (c[0]) {
      case 0: { const car = cars[c[1]] || {}; return { kind: 'bp', img: carImg(c[1]), label: car.ShortName || '?', sub: T.bp + ' × ' + (c[2] || 1), r: BPColors[car.BPColor], car: c[1], n: c[2] || 1 }; }
      case 1: { const m = mats[c[1]] || {}; return { kind: 'mat', img: 'img/mats/' + c[1] + '.webp', label: (L === 'en' ? m.name1033 : m.name2052) || T.mat, sub: T.mat }; }
      case 2: return { kind: 'gold', img: 'img/rewards/gold.webp', label: fmt(c[1]), sub: T.gold, n: c[1] };
      case 3: return { kind: 'cash', img: 'img/rewards/cash.webp', label: fmt(c[1]), sub: T.cash, n: c[1] };
      case 4: {
        const p = c[1], sep = L === 'en' ? ' ' : '';
        return { kind: 'part', img: 'img/parts/' + PART_TEX[p[4] - 1] + '_' + PART_GRADE[p[3] - 1] + '.webp',
          label: (carTypes[p[2]] || '') + sep + (partTypes[p[4] - 1] || T.part), sub: T.rar[p[3] - 1] + ' ' + (STARS['' + p[0] + p[1]] || ''), r: RAR[p[3] - 1] };
      }
    }
    return { kind: '?', label: '?', sub: '' };
  }

  // per-series summary (cached per language)
  function sum(s, i) {
    const ck = '_sum_' + L;
    if (s[ck]) return s[ck];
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
    const alt = sAlt(s);
    s[ck] = {
      index: i, name: sName(s), en: alt && alt !== sName(s) ? alt : '', cover: s.cover || '', note: L === 'en' ? '' : s.note || '',
      chapters: s.chapters.length, stages, fuel: s.fuel, fuelAll: stages * s.fuel,
      prMin: prs.length ? Math.min(...prs) : 0, prMax: prs.length ? Math.max(...prs) : 0,
      gold, cash, goldT: fmt(gold), cashT: fmt(cash), rep: fmt(rep),
      cars: carList, types: [...new Set(carList.map(c => c.type))], bps: bpList, bpTotal: bpList.reduce((a, b) => a + b.n, 0),
      parts, scan: scan.map(m => (L === 'en' ? (M.mats[m] || {}).name1033 : (M.mats[m] || {}).name2052) || m),
      final: cell(s.chapter_reward[s.chapter_reward.length - 1]),
      key: norm([s.name2052, s.name1033, s.name3076, ...s.cars.map(id => { const c = cars[id] || {}; return [c.Name2052, c.Name, c.ShortName].join(' '); })].join(' ')),
    };
    return s[ck];
  }

  window.__pagePatches = window.__pagePatches || [];
  window.__pagePatches.push(function (defs, req) {
    // ---------------- 一览 ----------------
    if (defs[LIST]) defs[LIST] = {
      data: { items: [], shown: [], query: '', cls: -1, sortBy: 'def', sorts: [], clsList: [], total: 0, T: TEXT.zh },
      onLoad() {
        mods(req);
        const items = M.series.map((s, i) => sum(s, i));
        const clsList = M.carTypes.map((t, i) => ({ v: i, t, n: items.filter(x => x.types.includes(i)).length })).filter(c => c.n);
        this.setData({ T, items, clsList, total: items.length, sorts: T.sorts.map((t, k) => ({ v: SORT_V[k], t })) });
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
      data: { sr: null, chapters: [], missing: false, T: TEXT.zh },
      onLoad(o) {
        mods(req);
        const i = +(o && o.id), s = M.series[i];
        if (!s) { this.setData({ T, missing: true }); return; }
        const sr = sum(s, i);
        const last = s.chapters.length - 1;
        const chapters = s.chapters.map((evs, k) => {
          const cash = evs.reduce((a, c) => a + (c[0] === 3 ? c[1] : 0), 0), n = evs.length;
          return {
            no: k + 1, title: fill(T.chapter, k + 1), pr: s.PRLimit[k] || 0, repT: fill(T.repEach, s.rep_reward[k] || 0), cashT: cash ? fill(T.cashCh, fmt(cash)) : '',
            stages: evs.map((c, j) => Object.assign({ no: (k + 1) + '-' + (j + 1) }, cell(c))),
            reward: Object.assign({ no: k === last ? T.final : T.chReward }, cell(s.chapter_reward[k])),
            cols: n <= 6 ? n : Math.ceil(n / 2), // stages on one row up to 6, else two even rows
          };
        });
        this.setData({ T, sr, chapters, fuelEach: fill(T.fuelEach, s.fuel) });
        if (wx.setNavigationBarTitle) wx.setNavigationBarTitle({ title: sr.name });
      },
      carNavi(ev) { wx.navigateTo({ url: '../car/car?id=' + ev.currentTarget.dataset.idx }); },
      preview() { const c = this.data.sr && this.data.sr.cover; if (c) wx.previewImage({ urls: [c], current: c }); },
    };
  });
})();
