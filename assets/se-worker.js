/*
 * 采购清单求解 Web Worker：在后台线程里跑 se-route.js（Codex 采购计算器 v3 的求解器，加了按 PR 公式过锁），
 * 过锁用 se-prformula.js（Codex 从 9.6.0 原生代码整理的车库 PR 公式：最终三围 → 车库 PR），
 * 返回已经整理好的显示数据。消息：{ f, last, mode, scope } → { ok, ... } 或 { error }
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

self.onmessage = async ev => {
  // scope 'last': only the target lock (all earlier rewards counted, earlier locks ignored) — the default;
  // scope 'route': every lock up to the target must be passed
  const { f, last, mode, scope = 'last' } = ev.data, single = scope !== 'route';
  try {
    if (!index) index = await getJSON('../data/seplan/index.json?v=' + VER);
    const s = await getJSON('../data/seplan/ev/' + f + '.json?v=' + VER);
    const pr = prOf(s.event.cid);
    const data = { events: { [s.k]: s.event }, nodes: s.nodes, curves: s.curves };
    const v = SERoute.solve(data, s.k, last, {}, mode, single ? { pr, single: true } : { pr });
    if (v.error) { postMessage({ error: v.error }); return; }
    // the other scope, as a reference figure (optional)
    let ref = null;
    try { const q = SERoute.solve(data, s.k, last, {}, mode, single ? { pr, timeLimit: 4000 } : { pr, single: true }); if (!q.error) ref = { shop: q.shop, total: q.total }; } catch (e) { /* optional */ }
    postMessage({ ...view(v, ref, s, data, mode, pr), scope: single ? 'last' : 'route' });
  } catch (e) {
    postMessage({ error: e && e.name === 'PREvidenceError' ? 'PR 公式不认识这张车卡（' + e.message + '），暂时算不了。' : '计算出错：' + (e && e.message || e) });
  }
};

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
  const items = Object.entries(v.items).map(([id, z]) => ({ id, name: name(id), idx: mpIdx(id), gross: z.gross, free: z.free, buy: z.buy, unit: z.unit }))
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
