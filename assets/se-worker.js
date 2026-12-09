/*
 * 采购清单求解 Web Worker：在后台线程里跑 se-route.js（Codex 采购计算器 v3 的求解器，加了按 PR 公式过锁），
 * 过锁用 se-prformula.js（Codex 从 9.6.0 原生代码整理的车库 PR 公式：最终三围 → 车库 PR），
 * 返回已经整理好的显示数据。消息：{ f, last, mode, scope, owned } → { ok, ... } 或 { error }
 * owned（可选）= 肝它里记录的已获得材料 { 槽位: 数量 }，算作每道锁前都已在手、不用再买
 * nobuy（可选）= 标了「不买」的材料槽位 [槽位…]：这些材料商店一个都不买（限购 0），只用掉落和已获得的
 */
const VER = new URLSearchParams(self.location.search).get('v') || '';
importScripts('se-route.js?v=' + VER, 'se-prformula.js?v=' + VER);

const TYPES = ['电机', '涡轮', '变速箱', '车轮', '电控单元', '氮气'];
const COLORS = ['', '灰', '绿', '蓝', '紫', '金', '黑'];
// mini program material slot (11-16 碎片, 21-26 组件, 101-106 升级套件 1) for a game material id
function mpIdx(id) {
  const m = /^(?:LTS\d*_)?MATERIAL_(CONV_)?(\d+)$/.exec(id); if (!m) return null;
  const n = +m[2]; if (n < 1 || n > 30) return null;
  const p = Math.floor((n - 1) / 5) + 1, t = (n - 1) % 5;
  if (m[1]) return t === 0 ? 100 + p : null;
  return t === 0 ? 10 + p : t === 1 ? 20 + p : null;
}

let index = null;
const getJSON = url => fetch(url).then(r => { if (!r.ok) throw new Error('数据下载失败（' + r.status + '）'); return r.json(); });

// game material id of a mini program slot (inverse of mpIdx), with the event's own id prefix (e.g. "LTS_")
function slotId(slot, prefix) {
  const p = slot % 10; if (p < 1 || p > 6) return null;
  if (slot > 100) return prefix + 'MATERIAL_CONV_' + ((p - 1) * 5 + 1);
  if (slot > 20 && slot < 30) return prefix + 'MATERIAL_' + ((p - 1) * 5 + 2);
  if (slot > 10 && slot < 20) return prefix + 'MATERIAL_' + ((p - 1) * 5 + 1);
  return null;
}
// the event's material id prefix (e.g. "LTS_"), from its shop
function idPrefix(event) {
  const m = Object.keys(event.prices || {}).map(id => /^(.*?)MATERIAL_(?:CONV_)?\d+$/.exec(id)).find(Boolean);
  return m ? m[1] : '';
}
// materials the player already has (the 肝它 board's 已获得: bought so far) -> { game id: count }
function ownedExtra(owned, event) {
  const ids = Object.keys(event.prices || {}), prefix = idPrefix(event), out = {};
  for (const [slot, n] of Object.entries(owned || {})) {
    const id = slotId(+slot, prefix);
    if (id && n > 0 && ids.includes(id)) out[id] = (out[id] || 0) + n;
  }
  return out;
}
// materials marked 不买 on the board -> shop cap 0 { game id: 0 } (only ones the shop sells)
function nobuyCaps(nobuy, event) {
  const ids = Object.keys(event.prices || {}), prefix = idPrefix(event), out = {};
  for (const slot of nobuy || []) { const id = slotId(+slot, prefix); if (id && ids.includes(id)) out[id] = 0; }
  return out;
}
// two sets of caps together: the lower one wins
function mergeCaps(a, b) {
  if (!b) return a;
  const out = { ...a };
  for (const [id, n] of Object.entries(b)) out[id] = out[id] == null ? n : Math.min(out[id], n);
  return out;
}

/* ---------- smart plan ----------
 * The event shop shows 2 grey-material slots, 2 green and 1 upgrade-kit slot per refresh, each a random one of the
 * six part types with equal odds (marketdata + reward_distributions). Buying n of one grey type therefore takes about
 * 3n refreshes, n of one kit type about 6n, however many other types are bought. The smart plan is the one that needs
 * the fewest refreshes (R) while costing at most SMART_TOL more than the cheapest: each material is capped at what R
 * refreshes offer of it, and R is the smallest multiple of 3 whose capped cheapest plan is within the tolerance. */
const SMART_TOL = 0.05;
const slotsOf = id => (/CONV_/.test(id) ? 1 : 2);
const refreshesOf = v => Math.max(0, ...Object.entries(v.items).map(([id, z]) => Math.ceil((z.buy || 0) * 6 / slotsOf(id))));
const capsFor = (prices, R) => Object.fromEntries(Object.keys(prices).map(id => [id, Math.floor(R * slotsOf(id) / 6)]));
function smartPlan(data, k, last, extra, mode, opts, prices) {
  const cost = v => (mode === 'shop' ? v.shop : v.total);
  // the refresh budget is chosen on the target lock alone (fast); the requested scope then uses those caps
  const one = { ...opts, single: true }, base = SERoute.solve(data, k, last, extra, mode, one);
  if (base.error) return base;
  const R0 = refreshesOf(base), want = cost(base) * (1 + SMART_TOL);
  let lo = 1, hi = Math.ceil(R0 / 3), best = null; // R = 3 * step; step hi is the cheapest plan itself
  while (lo < hi) {
    const mid = (lo + hi) >> 1, v = SERoute.solve(data, k, last, extra, mode, { ...one, maxBuy: mergeCaps(capsFor(prices, mid * 3), opts.maxBuy) });
    if (!v.error && cost(v) <= want + 1e-6) { hi = mid; best = v; } else lo = mid + 1;
  }
  const R = hi * 3;
  let v = opts.single ? best || base : SERoute.solve(data, k, last, extra, mode, { ...opts, maxBuy: mergeCaps(capsFor(prices, R), opts.maxBuy) });
  if (v.error) v = SERoute.solve(data, k, last, extra, mode, opts); // route scope: the caps may not fit earlier locks
  if (v.error) return v;
  // compared with the cheapest only for one lock: the full-route search is time-limited, so its "cheapest" is not
  // always below a capped route
  const most = p => Math.max(0, ...Object.values(p.items).map(z => z.buy || 0));
  v.smart = opts.single ? { refreshes: refreshesOf(v), cheapRefreshes: R0, cheap: cost(base), cheapMost: most(base) } : { refreshes: refreshesOf(v) };
  return v;
}

self.onmessage = async ev => {
  // scope 'last': only the target lock (all earlier rewards counted, earlier locks ignored) — the default;
  // scope 'route': every lock up to the target must be passed
  // owned: material the player already has (counted as free at every lock), to re-plan after buying
  // smart: the smart plan (see smartPlan) instead of the cheapest one
  // nobuy: board slots marked 不买 — the shop never buys those (cap 0)
  const { f, last, mode, scope = 'last', owned, smart, nobuy } = ev.data, single = scope !== 'route';
  try {
    if (!index) index = await getJSON('../data/seplan/index.json?v=' + VER);
    const s = await getJSON('../data/seplan/ev/' + f + '.json?v=' + VER);
    const pr = prOf(s.event.cid);
    if (ev.data.tier) { postMessage(tierPR(s, pr, ev.data.tier)); return; }
    const data = { events: { [s.k]: s.event }, nodes: s.nodes, curves: s.curves };
    const extra = ownedExtra(owned, s.event), withOwned = Object.keys(extra).length > 0;
    const caps = nobuyCaps(nobuy, s.event), capped = Object.keys(caps).length > 0, maxBuy = capped ? caps : undefined;
    const opts = single ? { pr, single: true, extraAll: true, maxBuy } : { pr, extraAll: true, maxBuy };
    const name = id => String(index.names[id] || id).replace(/^限时\s*/, '');
    const v = smart ? smartPlan(data, s.k, last, extra, mode, opts, s.event.prices) : SERoute.solve(data, s.k, last, extra, mode, opts);
    if (v.error) { postMessage({ error: capped ? '标了「不买」的材料一个都不买的话，凑不出能过这道锁的升级。取消其中一项再试。' : v.error, nobuy: capped }); return; }
    // the other scope, as a reference figure (optional; not for the smart plan)
    let ref = null;
    if (!smart) try { const q = SERoute.solve(data, s.k, last, extra, mode, single ? { pr, timeLimit: 4000, extraAll: true, maxBuy } : { pr, single: true, extraAll: true, maxBuy }); if (!q.error) ref = { shop: q.shop, total: q.total }; } catch (e) { /* optional */ }
    const out = view(v, ref, s, data, mode, pr);
    if (v.smart) out.smart = { ...v.smart, most: Math.max(0, ...out.items.map(it => it.buy)) };
    // owned material this plan does not use (bought too many, or not needed)
    const spare = withOwned ? Object.entries(extra).map(([id, n]) => [id, n - ((v.items[id] || {}).bonus || 0)]).filter(([, n]) => n > 0).map(([id, n]) => name(id) + ' ×' + n) : [];
    postMessage({ ...out, scope: single ? 'last' : 'route', withOwned, spare, nobuy: capped });
  } catch (e) {
    postMessage({ error: e && e.name === 'PREvidenceError' ? 'PR 公式不认识这张车卡（' + e.message + '），暂时算不了。' : '计算出错：' + (e && e.message || e) });
  }
};

// Garage PR of one of the mini program's fixed targets (全紫 4 etc.): every part just upgraded to that level (its
// slots still empty), at the event's last lock star. tier = [rarity, part star]: 紫 4 = rarity 4 (epic), q 4. The name
// is matched, not the target's material count: that count is wrong for some older events (RSR 全蓝 4: 10/7/2 in the
// mini program, 17/12/2 in the game data). ok false when a part never reaches that level.
function tierPR(s, pr, tier) {
  const e = s.event, L = e.stock.map(id => SERoute._internal.chain(s.nodes, id, e.currency)), AX = ['Speed', 'Acceleration', 'Nitro'];
  let needStar = 0;
  const kind = m => { const x = /MATERIAL_(CONV_)?(\d+)$/.exec(m); if (!x) return 3; if (x[1]) return 2; const t = (+x[2] - 1) % 5; return t === 0 ? 0 : t === 1 ? 1 : 3; };
  const mats = [];
  const val = L.map(l => {
    const k = l.findIndex(x => s.nodes[x.id].rarity === tier[0] && s.nodes[x.id].q === tier[1]);
    if (k < 0) return null;
    for (let x = 0; x < k; x++) needStar = Math.max(needStar, l[x].star); // upgrading past a level needs the car's star
    const c = [0, 0, 0, 0]; for (const [m, n] of Object.entries(l[k].base)) c[kind(m)] += n; mats.push(c);
    return l[k].lo;
  });
  if (val.some(v => v == null)) return { ok: false };
  // material per part to reach the level (grey / green / kit), when all six parts need the same
  const same = mats.every(c => !c[3] && c.slice(0, 3).join() === mats[0].slice(0, 3).join()), m3 = same ? mats[0].slice(0, 3) : null;
  // at the last lock's star; a level that needs more stars than the event gives is shown at that star when the data
  // has its curve (after the event), else only the star it needs
  const g = e.gates[e.gates.length - 1], star = Math.max(g.star, needStar);
  const cs = star === g.star ? s.curves[g.ck] : s.curves[String(g.ck).replace(/#\d+$/, '#' + star)];
  if (!cs) return star > g.star ? { ok: true, pr: null, star, after: true, lastStar: g.star, wall: g.wall, mats: m3 } : { ok: false, mats: m3 };
  const stats = AX.map((a, j) => SERoute.project(cs[j], L.reduce((t, l, i) => t + (l[0].attr === a ? val[i] : 0), 0)));
  return { ok: true, pr: pr(stats), star, after: star > g.star, wall: g.wall, stats: stats.map(x => Math.floor(x - 1e-3)), mats: m3 };
}

// Garage PR of final stats. The stats are rounded down first, so a fraction of a stat point never decides a lock.
function prOf(cid) {
  NFSNLPR.prOf(cid, [5000, 5000, 5000]); // throws early for a card the formula does not cover
  return st => NFSNLPR.prOf(cid, st.map(x => Math.max(1, Math.floor(x - 1e-3))));
}

function view(v, ref, s, data, mode, pr) {
  const names = index.names, name = id => String(names[id] || id).replace(/^限时\s*/, '');
  const desc = (id, mask) => {
    const n = data.nodes[id]; if (!n) return id;
    const ls = n.slots.filter((x, i) => mask & (1 << i)), cnt = {};
    for (const [m, c] of ls) cnt[m] = (cnt[m] || 0) + c;
    return (COLORS[n.rarity] || '品质' + n.rarity) + ' ' + n.q + '★ · ' + ls.length + '/' + n.slots.length + ' 槽' +
      (ls.length ? '（' + Object.entries(cnt).map(([m, c]) => name(m) + '×' + c).join('、') + '）' : '');
  };
  const buys = p => Object.entries(p).map(([id, n]) => name(id) + ' ×' + n).join('、') || '无';
  const prices = s.event.prices;
  const locks = v.history.map((h, i) => {
    const prev = v.history[i - 1];
    const change = h.states.map((st, j) => !prev || st.lv !== prev.states[j].lv || st.mask !== prev.states[j].mask ? TYPES[j] + '：' + desc(h.ids[j], st.mask) : null).filter(Boolean);
    return { day: h.day, race: h.race, wall: h.wall, star: h.star, pr: pr(h.stats), stats: h.stats.map(x => Math.floor(x - 1e-3)), buys: buys(h.purchases), shop: h.shop, cum: mode === 'shop' ? h.paid : h.total, change };
  });
  const items = Object.entries(v.items).map(([id, z]) => ({ id, name: name(id), idx: mpIdx(id), gross: z.gross, free: z.free, used: z.bonus || 0, buy: z.buy, unit: z.unit }))
    .sort((a, b) => (a.idx ?? 999) - (b.idx ?? 999) || b.buy - a.buy);
  const tier = [0, 0, 0]; for (const it of items) if (it.idx != null) tier[it.idx < 20 ? 0 : it.idx < 30 ? 1 : 2] += it.buy;
  const last = v.history[v.history.length - 1];
  return {
    ok: true, k: s.k, mode, last: { day: last.day, race: last.race, wall: last.wall },
    total: v.total, shop: v.shop, fit: v.fit, rebuild: v.rebuild, tier,
    optimal: !!v.optimal, why: v.optimal ? '' : v.shared && v.shared.length ? '部件共用材料，可能不是最低' : v.approx ? '前面各锁只试了部分三围组合，可能不是最低' : '赛事较复杂，限时内找到的最低，未完全证明',
    ref, locks, items, prices: Object.fromEntries(Object.entries(prices).map(([id, p]) => [id, p])),
    final: v.final.map((o, i) => ({ part: TYPES[i], desc: desc(o.id, o.mask) })),
  };
}
