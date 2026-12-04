/*
 * NFSNL 工具箱 · 跨设备同步（Cloudflare Worker + D1）
 *
 * 一个「同步码」对应一份进度。进度按条存：一条 = 一个本地存储键（或其中一辆车），值是 JSON 文本。
 * 每条记录服务器收到它的时间 t（毫秒），两台设备改同一条时，后到的为准；不同条互不影响。
 *
 *   GET  /v1/<code>?since=<t>   → { now, items: { id: { t, v } } }   只返回 t > since 的条目（v 为 null 表示已删除）
 *   POST /v1/<code>  { items: { id: v | null } }
 *                               → { now, t, items: { … } }          写入这些条目（t = 服务器时间），返回写入后的全部条目
 *
 * 同步码：16 位，字符取自 23456789ABCDEFGHJKLMNPQRSTUVWXYZ（不含 0/O/1/I），网页上显示成 XXXX-XXXX-XXXX-XXXX。
 * 存的只是游戏材料记录，没有账号和个人信息；谁拿到同步码就能读写那一份。
 *
 * 绑定：D1 数据库，变量名 DB。表在第一次请求时自动创建。
 * 可选环境变量 ALLOW_ORIGINS：允许的网页来源，逗号分隔；不设时允许 https://wl2011.github.io 和本机调试地址。
 */
const CODE = /^[2-9A-HJ-NP-Z]{16}$/;
const ID = /^[A-Za-z0-9_]{1,40}(\/[A-Za-z0-9_.:-]{1,60})?$/;
const MAX_BODY = 64 * 1024, MAX_VALUE = 16 * 1024, MAX_ITEMS = 600;
const DEFAULT_ORIGINS = ['https://wl2011.github.io'];

let ready = null;
const init = db => ready || (ready = db.prepare(
  'CREATE TABLE IF NOT EXISTS items (code TEXT NOT NULL, id TEXT NOT NULL, t INTEGER NOT NULL, v TEXT, PRIMARY KEY (code, id))'
).run().catch(e => { ready = null; throw e; }));

function cors(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allow = (env.ALLOW_ORIGINS ? env.ALLOW_ORIGINS.split(',').map(s => s.trim()) : DEFAULT_ORIGINS);
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return {
    'Access-Control-Allow-Origin': allow.includes(origin) || local ? origin : allow[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
const json = (h, status, body) => new Response(JSON.stringify(body), { status, headers: { ...h, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

async function list(db, code, since) {
  const r = await db.prepare('SELECT id, t, v FROM items WHERE code = ? AND t > ?').bind(code, since).all();
  const items = {};
  for (const x of r.results || []) items[x.id] = { t: x.t, v: x.v == null ? null : JSON.parse(x.v) };
  return items;
}

export default {
  async fetch(req, env) {
    const h = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const url = new URL(req.url), m = /^\/v1\/([^/]+)$/.exec(url.pathname);
    if (!m) return json(h, 404, { error: 'not found' });
    const code = m[1].toUpperCase();
    if (!CODE.test(code)) return json(h, 400, { error: 'bad code' });
    if (!env.DB) return json(h, 500, { error: 'D1 binding DB missing' });
    await init(env.DB);

    if (req.method === 'GET') {
      const since = Math.max(0, Number(url.searchParams.get('since')) || 0);
      return json(h, 200, { now: Date.now(), items: await list(env.DB, code, since) });
    }
    if (req.method !== 'POST') return json(h, 405, { error: 'method' });

    const text = await req.text();
    if (text.length > MAX_BODY) return json(h, 413, { error: 'too large' });
    let body; try { body = JSON.parse(text); } catch (e) { return json(h, 400, { error: 'bad json' }); }
    const items = body && typeof body.items === 'object' && body.items ? body.items : null;
    if (!items) return json(h, 400, { error: 'items missing' });
    const ids = Object.keys(items);
    if (ids.length > MAX_ITEMS || ids.some(id => !ID.test(id))) return json(h, 400, { error: 'bad items' });
    const vals = ids.map(id => (items[id] == null ? null : JSON.stringify(items[id])));
    if (vals.some(v => v && v.length > MAX_VALUE)) return json(h, 413, { error: 'item too large' });
    const have = await env.DB.prepare('SELECT COUNT(*) AS n FROM items WHERE code = ?').bind(code).first();
    if ((have ? have.n : 0) + ids.length > MAX_ITEMS * 2) return json(h, 413, { error: 'too many items' });

    const t = Date.now();
    const up = env.DB.prepare('INSERT INTO items (code, id, t, v) VALUES (?, ?, ?, ?) ON CONFLICT (code, id) DO UPDATE SET t = excluded.t, v = excluded.v');
    if (ids.length) await env.DB.batch(ids.map((id, i) => up.bind(code, id, t, vals[i])));
    return json(h, 200, { now: Date.now(), t, items: await list(env.DB, code, 0) });
  },
};
